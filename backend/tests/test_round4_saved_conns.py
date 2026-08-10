"""Round-4 tests: saved Databricks connections + column selection."""
import os
import time
import uuid
import pytest
import requests

BASE = os.environ["REACT_APP_BACKEND_URL"].rstrip("/") + "/api"

CSV = "order_id,phone,email,zip\nA,415-555-0132,a@x.io,94107\nB,415-555-0987,b@x.io,94108\n"


@pytest.fixture(scope="module")
def session():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


# ---------- Saved connections CRUD ----------

class TestSavedConnections:
    created_id = None

    def test_create_sanitized(self, session):
        payload = {
            "name": f"TEST_r4_{uuid.uuid4().hex[:6]}",
            "server_hostname": "adb-fake-1234.azuredatabricks.net",
            "http_path": "/sql/1.0/warehouses/fake",
            "access_token": "dapiFAKESECRETTOKEN123456",
            "catalog": "samples",
            "schema": "nyctaxi",
        }
        r = session.post(f"{BASE}/connections/databricks", json=payload)
        assert r.status_code in (200, 201), r.text
        body = r.json()
        assert "access_token" not in body
        assert body["has_token"] is True
        assert body["name"] == payload["name"]
        assert body["server_hostname"] == payload["server_hostname"]
        assert body["catalog"] == "samples"
        assert body["schema"] == "nyctaxi"
        assert "id" in body
        TestSavedConnections.created_id = body["id"]

    def test_list_no_token(self, session):
        r = session.get(f"{BASE}/connections/databricks")
        assert r.status_code == 200
        items = r.json()
        assert isinstance(items, list)
        for it in items:
            assert "access_token" not in it
            assert "has_token" in it

    def test_analyze_with_saved_bad_host_graceful(self, session):
        assert TestSavedConnections.created_id
        t0 = time.time()
        r = session.post(
            f"{BASE}/analyze/databricks",
            json={"connection_id": TestSavedConnections.created_id, "query": "SELECT 1"},
            timeout=90,
        )
        dt = time.time() - t0
        assert r.status_code == 400, f"expected 400 got {r.status_code}: {r.text[:200]}"
        assert dt < 90, f"took too long: {dt}"

    def test_analyze_unknown_conn_id_404(self, session):
        r = session.post(
            f"{BASE}/analyze/databricks",
            json={"connection_id": "does-not-exist-xxx", "query": "SELECT 1"},
        )
        assert r.status_code == 404

    def test_analyze_missing_creds_400(self, session):
        r = session.post(
            f"{BASE}/analyze/databricks",
            json={"query": "SELECT 1"},
        )
        assert r.status_code == 400

    def test_execute_with_saved_bad_host_graceful(self, session):
        # Need an analysis id
        a = session.post(f"{BASE}/analyze/text", json={"name": "TEST_r4_base", "csv_text": CSV, "enrich": False})
        assert a.status_code == 200, a.text
        aid = a.json()["id"]
        t0 = time.time()
        r = session.post(
            f"{BASE}/analyses/{aid}/execute/databricks",
            json={"connection_id": TestSavedConnections.created_id, "query": "SELECT 1"},
            timeout=90,
        )
        dt = time.time() - t0
        assert r.status_code == 400, f"got {r.status_code}: {r.text[:200]}"
        assert dt < 90
        # Unknown conn id
        r2 = session.post(
            f"{BASE}/analyses/{aid}/execute/databricks",
            json={"connection_id": "unknown-id", "query": "SELECT 1"},
        )
        assert r2.status_code == 404
        # cleanup analysis
        session.delete(f"{BASE}/analyses/{aid}")

    def test_delete_saved(self, session):
        assert TestSavedConnections.created_id
        r = session.delete(f"{BASE}/connections/databricks/{TestSavedConnections.created_id}")
        assert r.status_code == 200
        # second delete -> 404
        r2 = session.delete(f"{BASE}/connections/databricks/{TestSavedConnections.created_id}")
        assert r2.status_code == 404


# ---------- Column selection ----------

class TestColumnSelection:
    def test_paste_single_column(self, session):
        r = session.post(
            f"{BASE}/analyze/text",
            json={"name": "TEST_r4_cols", "csv_text": CSV, "columns": ["phone"], "enrich": False},
        )
        assert r.status_code == 200, r.text
        body = r.json()
        result = body["result"]
        assert result["columns_analyzed"] == 1
        assert result["columns"][0]["name"] == "phone"
        session.delete(f"{BASE}/analyses/{body['id']}")

    def test_upload_single_column(self, session):
        files = {"file": ("data.csv", CSV, "text/csv")}
        r = requests.post(
            f"{BASE}/analyze/upload?columns=email&enrich=false",
            files=files,
        )
        assert r.status_code == 200, r.text
        body = r.json()
        result = body["result"]
        assert result["columns_analyzed"] == 1
        assert result["columns"][0]["name"] == "email"
        session.delete(f"{BASE}/analyses/{body['id']}")

    def test_omitted_columns_profiles_all(self, session):
        r = session.post(
            f"{BASE}/analyze/text",
            json={"name": "TEST_r4_all", "csv_text": CSV, "enrich": False},
        )
        assert r.status_code == 200
        body = r.json()
        assert body["result"]["columns_analyzed"] == body["result"]["column_count"]
        session.delete(f"{BASE}/analyses/{body['id']}")


# ---------- Regression: /api/settings 404 ----------

def test_settings_still_404(session):
    r = session.get(f"{BASE}/settings")
    assert r.status_code == 404
