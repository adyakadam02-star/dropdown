"""Phase 2 backend tests: rule editor, executions history, exports, SQL source."""
import os
import time
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://drift-analysis-hub.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"

CSV_TEXT = """code,email
ABC123,jane@acme.io
DEF456,john@acme.io
GHI789,foo@acme.io
JKL012,bar@acme.io
"""


@pytest.fixture(scope="module")
def analysis_id():
    """Create an analysis without enrichment (fast) and return its id."""
    r = requests.post(
        f"{API}/analyze/text",
        json={"name": "TEST_phase2", "csv_text": CSV_TEXT, "enrich": False},
        timeout=60,
    )
    assert r.status_code == 200, r.text
    aid = r.json()["id"]
    yield aid
    # cleanup
    requests.delete(f"{API}/analyses/{aid}", timeout=30)


# ---------- Rule editor ----------

class TestRuleEditor:
    def test_update_rules_preserves_enabled_flag(self, analysis_id):
        rules = [
            {"id": "code_regex", "type": "regex_match", "description": "match code",
             "regex": "^[A-Z]{3}[0-9]{3}$", "enabled": True, "severity": "warning"},
            {"id": "code_notnull", "type": "not_null", "description": "no nulls",
             "enabled": False, "severity": "warning"},
        ]
        r = requests.put(f"{API}/analyses/{analysis_id}/rules",
                         json={"column": "code", "rules": rules}, timeout=30)
        assert r.status_code == 200, r.text
        # GET and verify persistence
        g = requests.get(f"{API}/analyses/{analysis_id}", timeout=30).json()
        cols = {c["name"]: c for c in g["result"]["columns"]}
        code_rules = cols["code"]["dq_rules"]
        assert len(code_rules) == 2
        by_id = {r["id"]: r for r in code_rules}
        assert by_id["code_regex"]["enabled"] is True
        assert by_id["code_notnull"]["enabled"] is False

    def test_regex_rule_requires_regex(self, analysis_id):
        r = requests.put(f"{API}/analyses/{analysis_id}/rules",
                         json={"column": "code", "rules": [
                             {"id": "bad_regex", "type": "regex_match", "description": "x"}
                         ]}, timeout=30)
        assert r.status_code == 400
        assert "regex" in r.text.lower()

    def test_length_range_requires_min_max(self, analysis_id):
        r = requests.put(f"{API}/analyses/{analysis_id}/rules",
                         json={"column": "code", "rules": [
                             {"id": "bad_len", "type": "length_range", "description": "x"}
                         ]}, timeout=30)
        assert r.status_code == 400
        assert "min" in r.text.lower() or "max" in r.text.lower()


# ---------- Executions ----------

class TestExecutions:
    def test_execute_twice_and_list(self, analysis_id):
        # First reset rules to a known enabled state
        rules = [
            {"id": "code_regex", "type": "regex_match", "description": "match code",
             "regex": "^[A-Z]{3}[0-9]{3}$", "enabled": True},
            {"id": "code_notnull", "type": "not_null", "description": "no nulls",
             "enabled": True},
        ]
        requests.put(f"{API}/analyses/{analysis_id}/rules",
                     json={"column": "code", "rules": rules}, timeout=30)

        e1 = requests.post(f"{API}/analyses/{analysis_id}/execute",
                           json={"csv_text": CSV_TEXT}, timeout=30)
        assert e1.status_code == 200, e1.text
        total1 = e1.json()["execution"]["total_checks"]

        time.sleep(1.1)  # ensure created_at ordering
        e2 = requests.post(f"{API}/analyses/{analysis_id}/execute",
                           json={"csv_text": CSV_TEXT}, timeout=30)
        assert e2.status_code == 200

        lst = requests.get(f"{API}/analyses/{analysis_id}/executions", timeout=30).json()
        assert isinstance(lst, list)
        assert len(lst) >= 2
        # Ascending by created_at
        ts = [x["created_at"] for x in lst]
        assert ts == sorted(ts)
        # per-column fields
        for x in lst:
            assert "columns" in x
            for c in x["columns"]:
                assert "fail_rate" in c
                assert "drift_detected" in c

        # Disable a rule and confirm total_checks decreases on next execute
        rules_disable = [
            {"id": "code_regex", "type": "regex_match", "description": "match code",
             "regex": "^[A-Z]{3}[0-9]{3}$", "enabled": True},
            {"id": "code_notnull", "type": "not_null", "description": "no nulls",
             "enabled": False},
        ]
        requests.put(f"{API}/analyses/{analysis_id}/rules",
                     json={"column": "code", "rules": rules_disable}, timeout=30)
        e3 = requests.post(f"{API}/analyses/{analysis_id}/execute",
                           json={"csv_text": CSV_TEXT}, timeout=30)
        assert e3.status_code == 200
        total3 = e3.json()["execution"]["total_checks"]
        assert total3 < total1, f"expected fewer checks after disabling rule ({total3} < {total1})"


# ---------- Exports ----------

class TestExports:
    def test_export_json_only_enabled(self, analysis_id):
        # ensure one rule disabled
        rules = [
            {"id": "code_regex", "type": "regex_match", "description": "match code",
             "regex": "^[A-Z]{3}[0-9]{3}$", "enabled": True},
            {"id": "code_notnull", "type": "not_null", "description": "no nulls",
             "enabled": False},
        ]
        requests.put(f"{API}/analyses/{analysis_id}/rules",
                     json={"column": "code", "rules": rules}, timeout=30)

        r = requests.get(f"{API}/analyses/{analysis_id}/export/json", timeout=30)
        assert r.status_code == 200
        assert r.headers["content-type"].startswith("application/json")
        cd = r.headers.get("content-disposition", "")
        assert "attachment" in cd and cd.endswith('.json"')
        data = r.json()
        assert "rules" in data
        rule_ids = [x["id"] for x in data["rules"]]
        assert "code_regex" in rule_ids
        assert "code_notnull" not in rule_ids  # disabled excluded

    def test_export_great_expectations(self, analysis_id):
        r = requests.get(f"{API}/analyses/{analysis_id}/export/great_expectations", timeout=30)
        assert r.status_code == 200
        d = r.json()
        assert "expectation_suite_name" in d
        assert "expectations" in d
        types = {e["expectation_type"] for e in d["expectations"]}
        # At least regex_match mapping present
        assert "expect_column_values_to_match_regex" in types

    def test_export_dbt_yaml(self, analysis_id):
        r = requests.get(f"{API}/analyses/{analysis_id}/export/dbt", timeout=30)
        assert r.status_code == 200
        text = r.text
        assert text.startswith("version: 2")
        assert "dbt_expectations.expect_column_values_to_match_regex" in text


# ---------- SQL Source negative tests ----------

class TestSqlSource:
    def test_invalid_connection_returns_400(self):
        r = requests.post(f"{API}/analyze/sql", json={
            "name": "TEST_sql_bad",
            "connection_string": "postgresql+psycopg2://bad:bad@127.0.0.1:1/none",
            "query": "SELECT 1",
            "enrich": False,
        }, timeout=60)
        assert r.status_code == 400, f"expected 400, got {r.status_code}: {r.text}"
        assert len(r.json().get("detail", "")) > 0

    def test_non_select_rejected(self):
        r = requests.post(f"{API}/analyze/sql", json={
            "name": "TEST_sql_drop",
            "connection_string": "postgresql+psycopg2://bad:bad@127.0.0.1:1/none",
            "query": "DROP TABLE foo",
            "enrich": False,
        }, timeout=30)
        assert r.status_code == 400
        assert "select" in r.text.lower()
