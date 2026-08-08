"""Round-2 regression tests: robust CSV parsing, SQL/Databricks graceful 400, Slack fully removed."""
import io
import os
import requests

BASE_URL = os.environ["REACT_APP_BACKEND_URL"].rstrip("/")
API = f"{BASE_URL}/api"


# ---------- Robust CSV parsing ----------

def test_upload_semicolon_delimited_csv_parses_multi_columns():
    csv_bytes = b"name;age;country\nalice;30;US\nbob;25;UK\ncarol;45;IN\n"
    files = {"file": ("semi.csv", io.BytesIO(csv_bytes), "text/csv")}
    r = requests.post(f"{API}/analyze/upload", files=files, data={"enrich": "false"})
    assert r.status_code == 200, r.text
    cols = r.json()["result"]["columns"]
    names = [c["name"] for c in cols]
    assert len(cols) == 3, f"expected 3 cols, got {names}"
    assert "name" in names and "age" in names and "country" in names


def test_upload_latin1_encoded_csv_parses():
    # 'Céline' encoded in latin-1 (contains 0xE9)
    txt = "name,city\nCéline,Zürich\nJose,Málaga\n".encode("latin-1")
    files = {"file": ("latin.csv", io.BytesIO(txt), "text/csv")}
    r = requests.post(f"{API}/analyze/upload", files=files, data={"enrich": "false"})
    assert r.status_code == 200, r.text
    cols = r.json()["result"]["columns"]
    assert len(cols) == 2
    assert {c["name"] for c in cols} == {"name", "city"}


def test_upload_empty_file_returns_400():
    files = {"file": ("empty.csv", io.BytesIO(b""), "text/csv")}
    r = requests.post(f"{API}/analyze/upload", files=files, data={"enrich": "false"})
    assert r.status_code == 400
    assert "detail" in r.json()


def test_upload_tab_delimited_csv():
    csv_bytes = b"col1\tcol2\tcol3\nA\tB\tC\nD\tE\tF\n"
    files = {"file": ("tab.csv", io.BytesIO(csv_bytes), "text/csv")}
    r = requests.post(f"{API}/analyze/upload", files=files, data={"enrich": "false"})
    assert r.status_code == 200
    assert len(r.json()["result"]["columns"]) == 3


# ---------- SQL graceful error ----------

def test_sql_bad_connection_returns_400_not_500():
    payload = {
        "name": "TEST_bad_sql",
        "connection_string": "postgresql+psycopg2://u:p@nonexistent-host-xyz:5432/db",
        "query": "SELECT 1",
        "enrich": False,
    }
    r = requests.post(f"{API}/analyze/sql", json=payload, timeout=60)
    assert r.status_code == 400, f"expected 400, got {r.status_code}: {r.text}"
    assert "detail" in r.json()


# ---------- Databricks graceful error ----------

def test_databricks_test_empty_returns_400():
    r = requests.post(f"{API}/databricks/test", json={
        "server_hostname": "", "http_path": "", "access_token": ""
    })
    assert r.status_code in (400, 422)


def test_databricks_analyze_empty_returns_400_or_422():
    r = requests.post(f"{API}/analyze/databricks", json={
        "server_hostname": "", "http_path": "", "access_token": "", "query": ""
    })
    assert r.status_code in (400, 422)


# ---------- Slack fully removed ----------

def test_settings_endpoint_removed():
    r = requests.get(f"{API}/settings")
    assert r.status_code == 404


def test_settings_slack_test_endpoint_removed():
    r = requests.post(f"{API}/settings/slack/test")
    assert r.status_code == 404


def test_execute_response_has_no_slack_alert():
    # create a quick analysis then execute
    csv = "email,age\nx@y.com,20\n"
    files = {"file": ("s.csv", io.BytesIO(csv.encode()), "text/csv")}
    r = requests.post(f"{API}/analyze/upload", files=files, data={"enrich": "false"})
    aid = r.json()["id"]
    r2 = requests.post(f"{API}/analyses/{aid}/execute", json={"csv_text": csv})
    assert r2.status_code == 200
    body = r2.json()
    assert "slack_alert" not in body
    assert "slack" not in str(body).lower()
