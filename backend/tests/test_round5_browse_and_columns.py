"""Round 5 tests: databricks browse endpoints validation + column selection filter."""
import os
import time
import pytest
import requests

BASE_URL = os.environ["REACT_APP_BACKEND_URL"].rstrip("/") if os.environ.get("REACT_APP_BACKEND_URL") else None
if not BASE_URL:
    # fallback: read /app/frontend/.env
    with open("/app/frontend/.env") as f:
        for line in f:
            if line.startswith("REACT_APP_BACKEND_URL="):
                BASE_URL = line.split("=", 1)[1].strip().rstrip("/")
                break

API = f"{BASE_URL}/api"

BAD_CREDS = {
    "server_hostname": "does-not-exist-xyz.invalid.example",
    "http_path": "/sql/protocolv1/o/0/none",
    "access_token": "dapifake",
}


# ---------- Databricks browse endpoints: validation ----------

class TestDatabricksBrowseValidation:
    def test_catalogs_bad_host_returns_400_fast(self):
        t0 = time.time()
        r = requests.post(f"{API}/databricks/catalogs", json=BAD_CREDS, timeout=90)
        dur = time.time() - t0
        assert r.status_code == 400, f"expected 400, got {r.status_code}: {r.text[:200]}"
        assert dur < 90, f"took too long: {dur}s"
        assert "detail" in r.json()

    def test_schemas_missing_catalog(self):
        r = requests.post(f"{API}/databricks/schemas", json=BAD_CREDS, timeout=30)
        assert r.status_code == 400
        assert "catalog" in r.json()["detail"].lower()

    def test_tables_missing_catalog_and_schema(self):
        r = requests.post(f"{API}/databricks/tables", json=BAD_CREDS, timeout=30)
        assert r.status_code == 400
        detail = r.json()["detail"].lower()
        assert "catalog" in detail and "schema" in detail

    def test_columns_missing_all(self):
        r = requests.post(f"{API}/databricks/columns", json=BAD_CREDS, timeout=30)
        assert r.status_code == 400
        detail = r.json()["detail"].lower()
        assert "table" in detail

    def test_catalogs_unknown_connection_id_returns_404(self):
        r = requests.post(f"{API}/databricks/catalogs", json={"connection_id": "TEST_no_such_conn_xyz"}, timeout=30)
        assert r.status_code == 404

    def test_schemas_unknown_connection_id_returns_404(self):
        # Note: server checks catalog first (400); provide catalog to reach 404 path
        r = requests.post(f"{API}/databricks/schemas", json={"connection_id": "TEST_missing", "catalog": "c"}, timeout=30)
        assert r.status_code == 404

    def test_catalogs_no_creds_no_id_returns_400(self):
        r = requests.post(f"{API}/databricks/catalogs", json={}, timeout=30)
        assert r.status_code == 400


# ---------- Column selection still respected ----------

SAMPLE = "order_id,phone,email,zip\nORD-001,415-555-0132,jane@acme.io,94107\nORD-002,415-555-9012,anita@acme.io,94112\n"


class TestColumnSelection:
    def test_analyze_text_only_phone(self):
        r = requests.post(f"{API}/analyze/text", json={
            "name": "TEST_only_phone",
            "csv_text": SAMPLE,
            "columns": ["phone"],
            "enrich": False,
        }, timeout=60)
        assert r.status_code == 200, r.text[:300]
        result = r.json()["result"]
        assert result["columns_analyzed"] == 1
        names = [c["name"] for c in result["columns"]]
        assert names == ["phone"], names

    def test_analyze_text_omitted_profiles_all(self):
        r = requests.post(f"{API}/analyze/text", json={
            "name": "TEST_all_cols",
            "csv_text": SAMPLE,
            "enrich": False,
        }, timeout=60)
        assert r.status_code == 200
        result = r.json()["result"]
        assert result["columns_analyzed"] == 4

    def test_analyze_upload_only_email(self):
        files = {"file": ("TEST_upload.csv", SAMPLE.encode("utf-8"), "text/csv")}
        r = requests.post(
            f"{API}/analyze/upload",
            params={"columns": "email", "enrich": "false"},
            files=files,
            timeout=60,
        )
        assert r.status_code == 200, r.text[:300]
        result = r.json()["result"]
        assert result["columns_analyzed"] == 1
        assert result["columns"][0]["name"] == "email"


# ---------- Regression basics ----------

class TestRegressionBasics:
    def test_settings_absent(self):
        r = requests.get(f"{API}/settings", timeout=15)
        assert r.status_code == 404

    def test_list_connections(self):
        r = requests.get(f"{API}/connections/databricks", timeout=15)
        assert r.status_code == 200
        assert isinstance(r.json(), list)

    def test_create_and_delete_saved_connection_no_token_returned(self):
        payload = {
            "name": "TEST_round5_conn",
            "server_hostname": "adb-fake.azuredatabricks.net",
            "http_path": "/sql/protocolv1/o/0/x",
            "access_token": "dapifakeXYZ_secret",
        }
        r = requests.post(f"{API}/connections/databricks", json=payload, timeout=15)
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["name"] == "TEST_round5_conn"
        assert "access_token" not in body
        assert body.get("has_token") is True
        cid = body["id"]

        # unknown connection_id gives 404 via browse
        r2 = requests.post(f"{API}/databricks/catalogs", json={"connection_id": cid}, timeout=60)
        # This should attempt to connect and fail with 400 (fake creds), not 404
        assert r2.status_code == 400, r2.text[:200]

        d = requests.delete(f"{API}/connections/databricks/{cid}", timeout=15)
        assert d.status_code == 200
        assert d.json().get("deleted") is True
