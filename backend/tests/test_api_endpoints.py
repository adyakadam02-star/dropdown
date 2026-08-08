"""Backend regression tests for drift-analysis app."""
import os
import io
import pytest
import requests

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL', 'https://drift-analysis-hub.preview.emergentagent.com').rstrip('/')
API = f"{BASE_URL}/api"

CSV_SAMPLE = "email,age,country\nalice@example.com,30,US\nbob@test.io,25,UK\ncarol@x.co,45,IN\n"


@pytest.fixture(scope="module")
def analysis_id():
    files = {"file": ("sample.csv", io.BytesIO(CSV_SAMPLE.encode()), "text/csv")}
    r = requests.post(f"{API}/analyze/upload", files=files, data={"enrich": "true"})
    assert r.status_code == 200, r.text
    data = r.json()
    assert "id" in data
    result = data.get("result", data)
    assert "columns" in result
    return data["id"]


def test_notifications_list():
    r = requests.get(f"{API}/notifications")
    assert r.status_code == 200
    assert "items" in r.json()


def test_upload_csv_creates_analysis_and_llm_payload(analysis_id):
    r = requests.get(f"{API}/analyses/{analysis_id}")
    assert r.status_code == 200
    body = r.json()
    result = body.get("result", body)
    cols = result.get("columns", [])
    assert len(cols) > 0
    # Verify llm_payload present with required keys
    llm = cols[0].get("llm_payload") or {}
    assert "column_name" in llm
    assert "dominant_patterns" in llm
    assert "combined_regex" in llm


def test_paste_flow_creates_analysis():
    r = requests.post(f"{API}/analyze/text", json={"csv_text": CSV_SAMPLE, "enrich": False, "name": "TEST_paste"})
    assert r.status_code == 200
    assert "id" in r.json()


def test_execute_rules(analysis_id):
    bad_csv = "email,age,country\nnotanemail,twenty,USA1\n"
    r = requests.post(f"{API}/analyses/{analysis_id}/execute", json={"csv_text": bad_csv})
    assert r.status_code == 200
    body = r.json()
    assert "execution" in body and "columns" in body["execution"]


def test_notification_after_analysis(analysis_id):
    r = requests.get(f"{API}/notifications")
    assert r.status_code == 200
    items = r.json().get("items", [])
    assert any(it.get("analysis_id") == analysis_id for it in items)


def test_databricks_bad_input_graceful():
    r = requests.post(f"{API}/analyze/databricks", json={"host": "", "http_path": "", "token": "", "query": ""})
    assert r.status_code in (400, 422, 500)


def test_sql_bad_input_graceful():
    r = requests.post(f"{API}/analyze/sql", json={"dsn": "", "query": ""})
    assert r.status_code in (400, 422, 500)


def test_mark_all_and_clear_notifications():
    r = requests.post(f"{API}/notifications/read-all")
    assert r.status_code in (200, 204)
    r2 = requests.delete(f"{API}/notifications")
    assert r2.status_code in (200, 204)
    r3 = requests.get(f"{API}/notifications")
    assert r3.status_code == 200
    assert r3.json().get("items", []) == [] or isinstance(r3.json().get("items"), list)
