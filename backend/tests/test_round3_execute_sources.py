"""Round-3 regression: execute-rules across upload/paste/sql/databricks sources."""
import io
import os
import time
import requests

BASE_URL = os.environ["REACT_APP_BACKEND_URL"].rstrip("/")
API = f"{BASE_URL}/api"

BASELINE_CSV = (
    "order_id,phone\n"
    "ORD-001,415-555-0132\n"
    "ORD-002,415-555-0987\n"
    "ORD-003,415-555-1122\n"
)

# Values that will break the baseline phone pattern (no dashes / letters)
DRIFT_CSV = (
    "order_id,phone\n"
    "ORD-100,abcdefghij\n"
    "ORD-101,not-a-phone\n"
    "ORD-102,999\n"
    "ORD-103,zzzzzzzzz\n"
)


def _create_analysis():
    r = requests.post(f"{API}/analyze/text", json={
        "name": "TEST_round3_baseline",
        "csv_text": BASELINE_CSV,
        "enrich": False,
    }, timeout=30)
    assert r.status_code == 200, r.text
    return r.json()["id"]


# ---------- Execute via UPLOAD ----------

def test_execute_upload_returns_execution_and_flags_drift():
    aid = _create_analysis()
    files = {"file": ("drift.csv", io.BytesIO(DRIFT_CSV.encode()), "text/csv")}
    r = requests.post(f"{API}/analyses/{aid}/execute/upload", files=files, timeout=60)
    assert r.status_code == 200, r.text
    body = r.json()
    assert "execution" in body
    ex = body["execution"]
    assert "overall_pass_rate" in ex
    assert "columns" in ex
    # phone column should show drift given break pattern
    phone_col = next((c for c in ex["columns"] if c["column"] == "phone"), None)
    assert phone_col is not None, ex
    assert phone_col.get("drift_detected") is True, phone_col


# ---------- Execute via PASTE ----------

def test_execute_paste_still_works():
    aid = _create_analysis()
    r = requests.post(f"{API}/analyses/{aid}/execute",
                      json={"csv_text": BASELINE_CSV}, timeout=60)
    assert r.status_code == 200, r.text
    ex = r.json()["execution"]
    assert "overall_pass_rate" in ex
    assert "columns" in ex


# ---------- Execute via SQL (graceful 400, fast) ----------

def test_execute_sql_bad_connection_returns_400_fast():
    aid = _create_analysis()
    payload = {
        "name": "TEST_bad_sql",
        "connection_string": "postgresql+psycopg2://u:p@nonexistent-host-xyz-abc:5432/db",
        "query": "SELECT 1",
    }
    t0 = time.time()
    r = requests.post(f"{API}/analyses/{aid}/execute/sql", json=payload, timeout=30)
    elapsed = time.time() - t0
    assert r.status_code == 400, f"{r.status_code} {r.text}"
    assert elapsed < 20, f"took too long: {elapsed}s"
    assert "detail" in r.json()


# ---------- Execute via DATABRICKS (graceful 400, <~50s) ----------

def test_execute_databricks_unreachable_returns_400_within_50s():
    aid = _create_analysis()
    payload = {
        "name": "TEST_bad_dbx",
        "server_hostname": "nonexistent-databricks-xyz.cloud.databricks.com",
        "http_path": "sql/protocolv1/o/000/fake",
        "access_token": "dapifake000000000000000000000000",
        "query": "SELECT 1",
    }
    t0 = time.time()
    r = requests.post(f"{API}/analyses/{aid}/execute/databricks", json=payload, timeout=90)
    elapsed = time.time() - t0
    assert r.status_code == 400, f"{r.status_code} {r.text}"
    assert elapsed < 60, f"took too long: {elapsed}s"
    detail = r.json().get("detail", "").lower()
    assert any(k in detail for k in ["databricks", "connect", "timed out", "timeout", "resolve", "host"]), detail


# ---------- Regression: Slack fully absent ----------

def test_settings_endpoint_still_404():
    r = requests.get(f"{API}/settings")
    assert r.status_code == 404
