"""Databricks SQL source loader.

Uses the official `databricks-sql-connector`. Credentials are supplied per
request and NEVER persisted (analysis document stores only the query name and
the fact that the source was `databricks`).
"""
from __future__ import annotations

import re
from typing import Any

import pandas as pd
from databricks import sql as dbx_sql


MAX_ROWS = 100_000
_SELECT_RE = re.compile(r"^\s*(SELECT|WITH|SHOW|DESCRIBE)\b", re.IGNORECASE)


class DatabricksError(RuntimeError):
    pass


def _validate(server_hostname: str, http_path: str, access_token: str, query: str) -> None:
    if not server_hostname or not http_path or not access_token:
        raise DatabricksError(
            "server_hostname, http_path and access_token are required."
        )
    if not query or not _SELECT_RE.match(query.strip()):
        raise DatabricksError(
            "Only SELECT / WITH / SHOW / DESCRIBE queries are supported."
        )


def _connect(connect_kwargs: dict[str, Any]):
    """Connect with fast-fail retry/timeout settings; fall back if the
    connector version doesn't accept the tuning kwargs."""
    tuned = {
        **connect_kwargs,
        "_retry_stop_after_attempts_count": 2,
        "_socket_timeout": 20,
    }
    try:
        return dbx_sql.connect(**tuned)
    except TypeError:
        return dbx_sql.connect(**connect_kwargs)


def load_from_databricks(
    *,
    server_hostname: str,
    http_path: str,
    access_token: str,
    query: str,
    catalog: str | None = None,
    schema: str | None = None,
    max_rows: int = MAX_ROWS,
) -> pd.DataFrame:
    _validate(server_hostname, http_path, access_token, query)

    connect_kwargs: dict[str, Any] = {
        "server_hostname": server_hostname.strip(),
        "http_path": http_path.strip(),
        "access_token": access_token.strip(),
    }
    if catalog:
        connect_kwargs["catalog"] = catalog.strip()
    if schema:
        connect_kwargs["schema"] = schema.strip()

    try:
        with _connect(connect_kwargs) as conn:
            with conn.cursor() as cur:
                cur.execute(query)
                columns = [d[0] for d in cur.description] if cur.description else []
                rows = cur.fetchmany(max_rows) if columns else []
    except DatabricksError:
        raise
    except Exception as e:  # noqa: BLE001
        raise DatabricksError(f"Databricks error: {type(e).__name__}: {e}") from e

    return pd.DataFrame(rows, columns=columns)


def test_connection(server_hostname: str, http_path: str, access_token: str) -> dict[str, Any]:
    """Lightweight connectivity probe — returns list of catalogs."""
    if not server_hostname or not http_path or not access_token:
        raise DatabricksError("All three credential fields are required.")
    try:
        with _connect({
            "server_hostname": server_hostname.strip(),
            "http_path": http_path.strip(),
            "access_token": access_token.strip(),
        }) as conn:
            with conn.cursor() as cur:
                cur.execute("SHOW CATALOGS")
                catalogs = [r[0] for r in cur.fetchall()]
    except Exception as e:  # noqa: BLE001
        raise DatabricksError(f"{type(e).__name__}: {e}") from e
    return {"ok": True, "catalogs": catalogs}


_IDENT_RE = re.compile(r"^[A-Za-z0-9_\- ]+$")


def _ident(name: str) -> str:
    name = (name or "").strip()
    if not name or not _IDENT_RE.match(name):
        raise DatabricksError(f"Invalid identifier: {name!r}")
    return "`" + name.replace("`", "") + "`"


def _query_rows(server_hostname: str, http_path: str, access_token: str, sql: str) -> list[tuple]:
    if not server_hostname or not http_path or not access_token:
        raise DatabricksError("All three credential fields are required.")
    try:
        with _connect({
            "server_hostname": server_hostname.strip(),
            "http_path": http_path.strip(),
            "access_token": access_token.strip(),
        }) as conn:
            with conn.cursor() as cur:
                cur.execute(sql)
                return cur.fetchall()
    except Exception as e:  # noqa: BLE001
        raise DatabricksError(f"{type(e).__name__}: {e}") from e


def list_catalogs(server_hostname: str, http_path: str, access_token: str) -> list[str]:
    return [r[0] for r in _query_rows(server_hostname, http_path, access_token, "SHOW CATALOGS")]


def list_schemas(server_hostname: str, http_path: str, access_token: str, catalog: str) -> list[str]:
    rows = _query_rows(
        server_hostname, http_path, access_token, f"SHOW SCHEMAS IN {_ident(catalog)}"
    )
    return [r[0] for r in rows]


def list_tables(
    server_hostname: str, http_path: str, access_token: str, catalog: str, schema: str
) -> list[str]:
    rows = _query_rows(
        server_hostname,
        http_path,
        access_token,
        f"SHOW TABLES IN {_ident(catalog)}.{_ident(schema)}",
    )
    # SHOW TABLES rows: (database, tableName, isTemporary)
    out = []
    for r in rows:
        name = r[1] if len(r) > 1 else r[0]
        out.append(name)
    return out


def list_columns(
    server_hostname: str,
    http_path: str,
    access_token: str,
    catalog: str,
    schema: str,
    table: str,
) -> list[dict[str, str]]:
    rows = _query_rows(
        server_hostname,
        http_path,
        access_token,
        f"DESCRIBE TABLE {_ident(catalog)}.{_ident(schema)}.{_ident(table)}",
    )
    cols: list[dict[str, str]] = []
    for r in rows:
        col_name = (r[0] or "").strip()
        # DESCRIBE output ends with partition info / blank separators
        if not col_name or col_name.startswith("#"):
            break
        data_type = (r[1] if len(r) > 1 and r[1] else "").strip()
        cols.append({"name": col_name, "type": data_type})
    return cols
