import asyncio
import logging
import os
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from fastapi import APIRouter, FastAPI, File, HTTPException, UploadFile
from fastapi.responses import Response
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field
from starlette.middleware.cors import CORSMiddleware

from pipeline import execute_rules, load_csv, run_pipeline
from llm_service import enrich_column, build_llm_payload
from sql_source import SqlSourceError, load_from_sql
from exporters import to_dbt_tests, to_great_expectations, to_plain_json
from databricks_source import (
    DatabricksError,
    load_from_databricks,
    test_connection as dbx_test,
    list_catalogs as dbx_catalogs,
    list_schemas as dbx_schemas,
    list_tables as dbx_tables,
    list_columns as dbx_columns,
)


ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

MONGO_URL = os.environ["MONGO_URL"]
DB_NAME = os.environ["DB_NAME"]

client = AsyncIOMotorClient(MONGO_URL)
db = client[DB_NAME]

app = FastAPI(title="Privacy-Preserving Pattern Recognition API")
api = APIRouter(prefix="/api")


# ---------- Models ----------

class AnalyzeTextRequest(BaseModel):
    name: str = Field(default="Pasted data")
    csv_text: str
    columns: list[str] | None = None
    enrich: bool = True


class AnalyzeSqlRequest(BaseModel):
    name: str = Field(default="SQL query")
    connection_string: str
    query: str
    columns: list[str] | None = None
    enrich: bool = True


class DatabricksCreds(BaseModel):
    server_hostname: str
    http_path: str
    access_token: str


class DatabricksConnectionCreate(BaseModel):
    name: str
    server_hostname: str
    http_path: str
    access_token: str
    catalog: str | None = None
    db_schema: str | None = Field(default=None, alias="schema")

    model_config = {"populate_by_name": True}


class DatabricksBrowseRequest(BaseModel):
    connection_id: str | None = None
    server_hostname: str | None = None
    http_path: str | None = None
    access_token: str | None = None
    catalog: str | None = None
    db_schema: str | None = Field(default=None, alias="schema")
    table: str | None = None

    model_config = {"populate_by_name": True}


class AnalyzeDatabricksRequest(BaseModel):
    name: str = Field(default="Databricks query")
    connection_id: str | None = None
    server_hostname: str | None = None
    http_path: str | None = None
    access_token: str | None = None
    catalog: str | None = None
    db_schema: str | None = Field(default=None, alias="schema")
    query: str
    columns: list[str] | None = None
    enrich: bool = True

    model_config = {"populate_by_name": True}


class ExecuteRulesRequest(BaseModel):
    csv_text: str


class DqRuleUpdate(BaseModel):
    id: str
    column: str | None = None
    type: str
    description: str | None = None
    severity: str | None = "warning"
    enabled: bool | None = True
    regex: str | None = None
    min: int | None = None
    max: int | None = None


class UpdateRulesRequest(BaseModel):
    column: str
    rules: list[DqRuleUpdate]


# ---------- Notifications (pipeline status bell) ----------

async def _add_notification(
    *,
    status: str,
    event: str,
    title: str,
    message: str,
    analysis_id: str | None = None,
    meta: dict[str, Any] | None = None,
) -> dict[str, Any]:
    doc = {
        "id": str(uuid.uuid4()),
        "status": status,           # "success" | "failed"
        "event": event,             # "analysis" | "execution"
        "title": title,
        "message": message,
        "analysis_id": analysis_id,
        "meta": meta or {},
        "read": False,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.notifications.insert_one({**doc})
    return doc


# ---------- Helpers ----------

async def _persist_analysis(name: str, source: str, result: dict[str, Any]) -> str:
    analysis_id = str(uuid.uuid4())
    # Ensure every rule has `enabled` field (defaults True) and attach LLM payload preview
    for col in result.get("columns", []):
        for r in col.get("dq_rules", []):
            r.setdefault("enabled", True)
        col["llm_payload"] = build_llm_payload(col["name"], col.get("profile", {}))
    doc = {
        "id": analysis_id,
        "name": name,
        "source": source,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "result": result,
    }
    await db.analyses.insert_one(doc)
    await _add_notification(
        status="success",
        event="analysis",
        title=f"Analysis complete · {name}",
        message=(
            f"Pipeline succeeded via {source}. "
            f"{result.get('columns_analyzed', 0)} of {result.get('column_count', 0)} "
            f"columns profiled across {result.get('row_count', 0)} rows."
        ),
        analysis_id=analysis_id,
        meta={"source": source, "row_count": result.get("row_count", 0)},
    )
    return analysis_id


async def _notify_failure(event: str, source: str, name: str, detail: str) -> None:
    await _add_notification(
        status="failed",
        event=event,
        title=f"{event.capitalize()} failed · {name}",
        message=f"{source}: {detail}",
        meta={"source": source},
    )


# ---------- Async wrappers (keep the event loop unblocked) ----------

DBX_TIMEOUT = int(os.environ.get("DATABRICKS_TIMEOUT", "60"))


async def _load_csv_async(content):
    return await asyncio.to_thread(load_csv, content)


async def _run_pipeline_async(df, columns=None):
    return await asyncio.to_thread(run_pipeline, df, columns)


async def _load_from_sql_async(connection_string: str, query: str):
    return await asyncio.to_thread(load_from_sql, connection_string, query)


async def _execute_rules_async(df, rules_by_column):
    return await asyncio.to_thread(execute_rules, df, rules_by_column)


async def _load_from_databricks_async(**kwargs):
    try:
        return await asyncio.wait_for(
            asyncio.to_thread(load_from_databricks, **kwargs), timeout=DBX_TIMEOUT
        )
    except asyncio.TimeoutError:
        raise DatabricksError(
            f"Connection timed out after {DBX_TIMEOUT}s. Check hostname, HTTP path, token and network access."
        )


# ---------- Databricks saved connections ----------

def _sanitize_connection(doc: dict[str, Any]) -> dict[str, Any]:
    """Never expose the access token in API responses."""
    return {
        "id": doc["id"],
        "name": doc["name"],
        "server_hostname": doc["server_hostname"],
        "http_path": doc["http_path"],
        "catalog": doc.get("catalog"),
        "schema": doc.get("schema"),
        "created_at": doc.get("created_at"),
        "has_token": bool(doc.get("access_token")),
    }


async def _resolve_dbx_creds(req: "AnalyzeDatabricksRequest") -> dict[str, Any]:
    """Return connection args from a saved connection_id or inline credentials."""
    if req.connection_id:
        conn = await db.connections.find_one(
            {"id": req.connection_id, "kind": "databricks"}, {"_id": 0}
        )
        if not conn:
            raise HTTPException(status_code=404, detail="Saved connection not found.")
        return {
            "server_hostname": conn["server_hostname"],
            "http_path": conn["http_path"],
            "access_token": conn["access_token"],
            "catalog": req.catalog or conn.get("catalog"),
            "schema": req.db_schema or conn.get("schema"),
        }
    if not (req.server_hostname and req.http_path and req.access_token):
        raise HTTPException(
            status_code=400,
            detail="Provide a saved connection or full Databricks credentials.",
        )
    return {
        "server_hostname": req.server_hostname,
        "http_path": req.http_path,
        "access_token": req.access_token,
        "catalog": req.catalog,
        "schema": req.db_schema,
    }


async def _resolve_dbx_conn(req: "DatabricksBrowseRequest") -> tuple[str, str, str]:
    """Return (server_hostname, http_path, access_token) from a saved connection or inline creds."""
    if req.connection_id:
        conn = await db.connections.find_one(
            {"id": req.connection_id, "kind": "databricks"}, {"_id": 0}
        )
        if not conn:
            raise HTTPException(status_code=404, detail="Saved connection not found.")
        return conn["server_hostname"], conn["http_path"], conn["access_token"]
    if not (req.server_hostname and req.http_path and req.access_token):
        raise HTTPException(
            status_code=400,
            detail="Provide a saved connection or full Databricks credentials.",
        )
    return req.server_hostname, req.http_path, req.access_token


async def _dbx_browse(fn, *args):
    try:
        return await asyncio.wait_for(asyncio.to_thread(fn, *args), timeout=DBX_TIMEOUT)
    except asyncio.TimeoutError:
        raise HTTPException(status_code=400, detail=f"Connection timed out after {DBX_TIMEOUT}s.")
    except DatabricksError as e:
        raise HTTPException(status_code=400, detail=str(e))


async def _enrich_one(col: dict[str, Any]) -> None:
    """Enrich a single column with retry-on-rate-limit."""
    enr = None
    last_err: Exception | None = None
    for attempt in range(3):
        try:
            enr = await enrich_column(col["name"], col["profile"])
            desc = (enr or {}).get("business_description", "") if isinstance(enr, dict) else ""
            if "RateLimit" in desc or "rate limit" in desc.lower():
                raise RuntimeError("rate_limited")
            break
        except Exception as e:  # noqa: BLE001
            last_err = e
            await asyncio.sleep(0.6 * (attempt + 1))
    if not isinstance(enr, dict) or (
        "RateLimit" in enr.get("business_description", "")
        or "rate limit" in enr.get("business_description", "").lower()
    ):
        col["enrichment"] = {
            "business_description": f"Enrichment unavailable ({last_err})" if last_err else "Enrichment unavailable",
            "semantic_type": "Unknown",
            "pattern_explanation": "",
            "quality_notes": "LLM temporarily unavailable.",
            "llm_used": None,
        }
    else:
        col["enrichment"] = enr


async def _enrich_all(result: dict[str, Any]) -> None:
    """Enrich all columns concurrently (bounded) to keep responses fast."""
    sem = asyncio.Semaphore(int(os.environ.get("ENRICH_CONCURRENCY", "6")))

    async def _worker(col: dict[str, Any]) -> None:
        async with sem:
            await _enrich_one(col)

    await asyncio.gather(*(_worker(col) for col in result["columns"]))


# ---------- Routes ----------

@api.get("/")
async def root():
    return {"status": "ok", "service": "pattern-recognition"}


@api.post("/analyze/upload")
async def analyze_upload(file: UploadFile = File(...), enrich: bool = True, columns: str | None = None):
    if not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only CSV files are supported.")
    content = await file.read()
    try:
        df = await _load_csv_async(content)
    except Exception as e:
        await _notify_failure("analysis", "upload", file.filename, f"Failed to parse CSV: {e}")
        raise HTTPException(status_code=400, detail=f"Failed to parse CSV: {e}")

    selected = [c.strip() for c in columns.split(",") if c.strip()] if columns else None
    result = await _run_pipeline_async(df, selected)
    if enrich:
        await _enrich_all(result)

    analysis_id = await _persist_analysis(
        name=file.filename, source="upload", result=result
    )
    return {"id": analysis_id, "result": result}


@api.post("/analyze/text")
async def analyze_text(req: AnalyzeTextRequest):
    if not req.csv_text.strip():
        raise HTTPException(status_code=400, detail="csv_text is empty.")
    try:
        df = await _load_csv_async(req.csv_text)
    except Exception as e:
        await _notify_failure("analysis", "paste", req.name, f"Failed to parse CSV: {e}")
        raise HTTPException(status_code=400, detail=f"Failed to parse CSV: {e}")

    result = await _run_pipeline_async(df, req.columns)
    if req.enrich:
        await _enrich_all(result)

    analysis_id = await _persist_analysis(
        name=req.name, source="paste", result=result
    )
    return {"id": analysis_id, "result": result}


@api.post("/analyze/sql")
async def analyze_sql(req: AnalyzeSqlRequest):
    try:
        df = await _load_from_sql_async(req.connection_string, req.query)
    except SqlSourceError as e:
        await _notify_failure("analysis", "sql", req.name, str(e))
        raise HTTPException(status_code=400, detail=str(e))
    result = await _run_pipeline_async(df, req.columns)
    if req.enrich:
        await _enrich_all(result)
    analysis_id = await _persist_analysis(name=req.name, source="sql", result=result)
    return {"id": analysis_id, "result": result}


@api.post("/connections/databricks")
async def create_databricks_connection(req: DatabricksConnectionCreate):
    doc = {
        "id": str(uuid.uuid4()),
        "kind": "databricks",
        "name": req.name.strip() or "Databricks connection",
        "server_hostname": req.server_hostname.strip(),
        "http_path": req.http_path.strip(),
        "access_token": req.access_token.strip(),
        "catalog": (req.catalog or "").strip() or None,
        "schema": (req.db_schema or "").strip() or None,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.connections.insert_one({**doc})
    return _sanitize_connection(doc)


@api.get("/connections/databricks")
async def list_databricks_connections():
    cursor = db.connections.find({"kind": "databricks"}, {"_id": 0}).sort("created_at", -1)
    docs = await cursor.to_list(200)
    return [_sanitize_connection(d) for d in docs]


@api.delete("/connections/databricks/{connection_id}")
async def delete_databricks_connection(connection_id: str):
    r = await db.connections.delete_one({"id": connection_id, "kind": "databricks"})
    if r.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Connection not found.")
    return {"deleted": True}


@api.post("/connections/databricks/{connection_id}/test")
async def test_saved_databricks_connection(connection_id: str):
    conn = await db.connections.find_one({"id": connection_id, "kind": "databricks"}, {"_id": 0})
    if not conn:
        raise HTTPException(status_code=404, detail="Connection not found.")
    try:
        info = await asyncio.wait_for(
            asyncio.to_thread(
                dbx_test, conn["server_hostname"], conn["http_path"], conn["access_token"]
            ),
            timeout=DBX_TIMEOUT,
        )
    except asyncio.TimeoutError:
        raise HTTPException(
            status_code=400,
            detail=f"Connection timed out after {DBX_TIMEOUT}s.",
        )
    except DatabricksError as e:
        raise HTTPException(status_code=400, detail=str(e))
    return info


@api.post("/databricks/test")
async def databricks_test_conn(req: DatabricksCreds):
    try:
        info = await asyncio.wait_for(
            asyncio.to_thread(
                dbx_test, req.server_hostname, req.http_path, req.access_token
            ),
            timeout=DBX_TIMEOUT,
        )
    except asyncio.TimeoutError:
        raise HTTPException(
            status_code=400,
            detail=f"Connection timed out after {DBX_TIMEOUT}s. Check hostname, HTTP path, token and network access.",
        )
    except DatabricksError as e:
        raise HTTPException(status_code=400, detail=str(e))
    return info


@api.post("/databricks/catalogs")
async def dbx_browse_catalogs(req: DatabricksBrowseRequest):
    host, path, token = await _resolve_dbx_conn(req)
    catalogs = await _dbx_browse(dbx_catalogs, host, path, token)
    return {"catalogs": catalogs}


@api.post("/databricks/schemas")
async def dbx_browse_schemas(req: DatabricksBrowseRequest):
    if not req.catalog:
        raise HTTPException(status_code=400, detail="catalog is required.")
    host, path, token = await _resolve_dbx_conn(req)
    schemas = await _dbx_browse(dbx_schemas, host, path, token, req.catalog)
    return {"schemas": schemas}


@api.post("/databricks/tables")
async def dbx_browse_tables(req: DatabricksBrowseRequest):
    if not req.catalog or not req.db_schema:
        raise HTTPException(status_code=400, detail="catalog and schema are required.")
    host, path, token = await _resolve_dbx_conn(req)
    tables = await _dbx_browse(dbx_tables, host, path, token, req.catalog, req.db_schema)
    return {"tables": tables}


@api.post("/databricks/columns")
async def dbx_browse_columns(req: DatabricksBrowseRequest):
    if not req.catalog or not req.db_schema or not req.table:
        raise HTTPException(status_code=400, detail="catalog, schema and table are required.")
    host, path, token = await _resolve_dbx_conn(req)
    columns = await _dbx_browse(
        dbx_columns, host, path, token, req.catalog, req.db_schema, req.table
    )
    return {"columns": columns}


@api.post("/analyze/databricks")
async def analyze_databricks(req: AnalyzeDatabricksRequest):
    creds = await _resolve_dbx_creds(req)
    try:
        df = await _load_from_databricks_async(query=req.query, **creds)
    except DatabricksError as e:
        await _notify_failure("analysis", "databricks", req.name, str(e))
        raise HTTPException(status_code=400, detail=str(e))
    if df.empty:
        await _notify_failure("analysis", "databricks", req.name, "Query returned no rows.")
        raise HTTPException(status_code=400, detail="Query returned no rows.")

    result = await _run_pipeline_async(df, req.columns)
    if req.enrich:
        await _enrich_all(result)

    # NEVER persist credentials — only the fact that this came from databricks.
    analysis_id = await _persist_analysis(
        name=req.name, source="databricks", result=result
    )
    return {"id": analysis_id, "result": result}


@api.get("/analyses")
async def list_analyses():
    cursor = db.analyses.find({}, {"_id": 0}).sort("created_at", -1).limit(100)
    docs = await cursor.to_list(100)
    out = []
    for d in docs:
        r = d.get("result", {})
        out.append({
            "id": d["id"],
            "name": d["name"],
            "created_at": d["created_at"],
            "row_count": r.get("row_count", 0),
            "column_count": r.get("column_count", 0),
            "columns_analyzed": r.get("columns_analyzed", 0),
        })
    return out


@api.get("/analyses/{analysis_id}")
async def get_analysis(analysis_id: str):
    doc = await db.analyses.find_one({"id": analysis_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Analysis not found.")
    return doc


@api.delete("/analyses/{analysis_id}")
async def delete_analysis(analysis_id: str):
    r = await db.analyses.delete_one({"id": analysis_id})
    await db.rule_executions.delete_many({"analysis_id": analysis_id})
    if r.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Analysis not found.")
    return {"deleted": True}


@api.put("/analyses/{analysis_id}/rules")
async def update_rules(analysis_id: str, req: UpdateRulesRequest):
    doc = await db.analyses.find_one({"id": analysis_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Analysis not found.")
    columns = doc.get("result", {}).get("columns", [])
    target = next((c for c in columns if c["name"] == req.column), None)
    if target is None:
        raise HTTPException(status_code=404, detail="Column not found.")

    cleaned: list[dict[str, Any]] = []
    for r in req.rules:
        d = r.model_dump(exclude_none=True)
        d["column"] = req.column
        d.setdefault("enabled", True)
        d.setdefault("severity", "warning")
        # Validate per-type
        if d["type"] == "regex_match" and not d.get("regex"):
            raise HTTPException(status_code=400, detail=f"regex is required for {d['id']}")
        if d["type"] == "length_range" and ("min" not in d or "max" not in d):
            raise HTTPException(
                status_code=400, detail=f"min/max required for length_range rule {d['id']}"
            )
        cleaned.append(d)

    await db.analyses.update_one(
        {"id": analysis_id, "result.columns.name": req.column},
        {"$set": {"result.columns.$.dq_rules": cleaned}},
    )
    return {"analysis_id": analysis_id, "column": req.column, "rules": cleaned}


async def _run_execution(doc: dict[str, Any], df, source: str) -> dict[str, Any]:
    analysis_id = doc["id"]
    # Only enabled rules
    rules_by_column: dict[str, list[dict[str, Any]]] = {}
    for c in doc["result"].get("columns", []):
        rules_by_column[c["name"]] = [
            r for r in c.get("dq_rules", []) if r.get("enabled") is not False
        ]

    execution = await _execute_rules_async(df, rules_by_column)

    exec_doc = {
        "id": str(uuid.uuid4()),
        "analysis_id": analysis_id,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "source": source,
        "row_count": int(len(df)),
        "total_checks": execution["total_checks"],
        "total_failures": execution["total_failures"],
        "overall_pass_rate": execution["overall_pass_rate"],
        "columns": [
            {
                "column": c["column"],
                "fail_rate": c.get("fail_rate", 0),
                "drift_detected": c.get("drift_detected", False),
            }
            for c in execution.get("columns", [])
        ],
    }
    await db.rule_executions.insert_one(exec_doc)

    drift_cols = [c for c in exec_doc["columns"] if c["drift_detected"]]
    exec_failed = bool(drift_cols)
    await _add_notification(
        status="failed" if exec_failed else "success",
        event="execution",
        title=(
            f"Drift detected · {doc.get('name', 'unnamed')}"
            if exec_failed
            else f"Drift check passed · {doc.get('name', 'unnamed')}"
        ),
        message=(
            f"{len(drift_cols)} column(s) drifted "
            f"({', '.join(c['column'] for c in drift_cols)}) via {source}. "
            f"Pass rate {round(execution['overall_pass_rate'] * 100, 1)}%, "
            f"{execution['total_failures']} failures."
            if exec_failed
            else (
                f"All rules passed via {source}. Pass rate "
                f"{round(execution['overall_pass_rate'] * 100, 1)}% across "
                f"{execution['total_checks']} checks."
            )
        ),
        analysis_id=analysis_id,
        meta={
            "execution_id": exec_doc["id"],
            "overall_pass_rate": execution["overall_pass_rate"],
            "total_failures": execution["total_failures"],
            "drift_columns": [c["column"] for c in drift_cols],
        },
    )

    return {
        "analysis_id": analysis_id,
        "execution": execution,
        "execution_id": exec_doc["id"],
    }


async def _require_analysis(analysis_id: str) -> dict[str, Any]:
    doc = await db.analyses.find_one({"id": analysis_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Analysis not found.")
    return doc


@api.post("/analyses/{analysis_id}/execute")
async def execute_analysis_rules(analysis_id: str, req: ExecuteRulesRequest):
    doc = await _require_analysis(analysis_id)
    try:
        df = await _load_csv_async(req.csv_text)
    except Exception as e:
        await _notify_failure("execution", "paste", doc.get("name", "unnamed"), f"Failed to parse CSV: {e}")
        raise HTTPException(status_code=400, detail=f"Failed to parse CSV: {e}")
    return await _run_execution(doc, df, source="paste")


@api.post("/analyses/{analysis_id}/execute/upload")
async def execute_rules_upload(analysis_id: str, file: UploadFile = File(...)):
    doc = await _require_analysis(analysis_id)
    if not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only CSV files are supported.")
    content = await file.read()
    try:
        df = await _load_csv_async(content)
    except Exception as e:
        await _notify_failure("execution", "upload", doc.get("name", "unnamed"), f"Failed to parse CSV: {e}")
        raise HTTPException(status_code=400, detail=f"Failed to parse CSV: {e}")
    return await _run_execution(doc, df, source="upload")


@api.post("/analyses/{analysis_id}/execute/sql")
async def execute_rules_sql(analysis_id: str, req: AnalyzeSqlRequest):
    doc = await _require_analysis(analysis_id)
    try:
        df = await _load_from_sql_async(req.connection_string, req.query)
    except SqlSourceError as e:
        await _notify_failure("execution", "sql", doc.get("name", "unnamed"), str(e))
        raise HTTPException(status_code=400, detail=str(e))
    return await _run_execution(doc, df, source="sql")


@api.post("/analyses/{analysis_id}/execute/databricks")
async def execute_rules_databricks(analysis_id: str, req: AnalyzeDatabricksRequest):
    doc = await _require_analysis(analysis_id)
    creds = await _resolve_dbx_creds(req)
    try:
        df = await _load_from_databricks_async(query=req.query, **creds)
    except DatabricksError as e:
        await _notify_failure("execution", "databricks", doc.get("name", "unnamed"), str(e))
        raise HTTPException(status_code=400, detail=str(e))
    if df.empty:
        await _notify_failure("execution", "databricks", doc.get("name", "unnamed"), "Query returned no rows.")
        raise HTTPException(status_code=400, detail="Query returned no rows.")
    return await _run_execution(doc, df, source="databricks")


@api.get("/analyses/{analysis_id}/executions")
async def list_executions(analysis_id: str):
    cursor = db.rule_executions.find({"analysis_id": analysis_id}, {"_id": 0}).sort("created_at", 1)
    return await cursor.to_list(500)


@api.get("/analyses/{analysis_id}/export/{fmt}")
async def export_rules(analysis_id: str, fmt: str):
    doc = await db.analyses.find_one({"id": analysis_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Analysis not found.")

    fmt = fmt.lower()
    if fmt == "json":
        body = to_plain_json(doc)
        media = "application/json"
        ext = "json"
    elif fmt in ("ge", "great_expectations"):
        body = to_great_expectations(doc)
        media = "application/json"
        ext = "ge.json"
    elif fmt == "dbt":
        body = to_dbt_tests(doc, model_name=(doc.get("name") or "your_model").replace(".csv", "").replace(" ", "_").lower())
        media = "application/x-yaml"
        ext = "yml"
    else:
        raise HTTPException(status_code=400, detail=f"Unsupported format: {fmt}")

    filename = f"dq_rules_{analysis_id}.{ext}"
    return Response(
        content=body,
        media_type=media,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@api.get("/notifications")
async def list_notifications(limit: int = 50):
    cursor = db.notifications.find({}, {"_id": 0}).sort("created_at", -1).limit(limit)
    items = await cursor.to_list(limit)
    unread = await db.notifications.count_documents({"read": False})
    return {"items": items, "unread": unread}


@api.post("/notifications/{notification_id}/read")
async def mark_notification_read(notification_id: str):
    r = await db.notifications.update_one({"id": notification_id}, {"$set": {"read": True}})
    if r.matched_count == 0:
        raise HTTPException(status_code=404, detail="Notification not found.")
    return {"read": True}


@api.post("/notifications/read-all")
async def mark_all_read():
    r = await db.notifications.update_many({"read": False}, {"$set": {"read": True}})
    return {"updated": r.modified_count}


@api.delete("/notifications")
async def clear_notifications():
    r = await db.notifications.delete_many({})
    return {"deleted": r.deleted_count}


# Register router and middleware
app.include_router(api)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get("CORS_ORIGINS", "*").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)
logger = logging.getLogger(__name__)


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
