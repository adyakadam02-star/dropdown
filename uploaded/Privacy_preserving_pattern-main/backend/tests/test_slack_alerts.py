"""Tests for Slack drift alerts feature (Settings + /execute integration)."""
import os
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://drift-analysis-hub.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"

FAKE_URL = "https://hooks.slack.com/services/T00/B00/FAKE"


@pytest.fixture(autouse=True)
def reset_settings():
    # Always leave settings clean before AND after each test
    requests.put(f"{API}/settings", json={"slack_webhook_url": "", "slack_enabled": False}, timeout=15)
    yield
    requests.put(f"{API}/settings", json={"slack_webhook_url": "", "slack_enabled": False}, timeout=15)


# ---------- Settings CRUD ----------

def test_get_settings_defaults():
    r = requests.get(f"{API}/settings", timeout=15)
    assert r.status_code == 200
    data = r.json()
    assert data["id"] == "global"
    assert data["slack_webhook_url"] == ""
    assert data["slack_enabled"] is False


def test_put_settings_rejects_bad_host():
    r = requests.put(f"{API}/settings", json={
        "slack_webhook_url": "https://evil.example.com/hook",
        "slack_enabled": True,
    }, timeout=15)
    assert r.status_code == 400
    assert "hooks.slack.com" in r.json().get("detail", "")


def test_put_settings_persists_valid_url():
    r = requests.put(f"{API}/settings", json={
        "slack_webhook_url": FAKE_URL,
        "slack_enabled": True,
    }, timeout=15)
    assert r.status_code == 200
    got = requests.get(f"{API}/settings", timeout=15).json()
    assert got["slack_webhook_url"] == FAKE_URL
    assert got["slack_enabled"] is True


def test_put_settings_forces_disabled_when_url_empty():
    r = requests.put(f"{API}/settings", json={
        "slack_webhook_url": "",
        "slack_enabled": True,
    }, timeout=15)
    assert r.status_code == 200
    data = r.json()
    assert data["slack_webhook_url"] == ""
    assert data["slack_enabled"] is False


# ---------- Slack test endpoint ----------

def test_slack_test_no_url_400():
    r = requests.post(f"{API}/settings/slack/test", timeout=15)
    assert r.status_code == 400
    assert "No Slack webhook URL configured" in r.json()["detail"]


def test_slack_test_fake_url_returns_clean_400():
    requests.put(f"{API}/settings", json={
        "slack_webhook_url": FAKE_URL,
        "slack_enabled": True,
    }, timeout=15)
    r = requests.post(f"{API}/settings/slack/test", timeout=30)
    assert r.status_code == 400, f"expected 400, got {r.status_code}: {r.text[:300]}"
    detail = r.json().get("detail", "")
    assert "Slack rejected the message" in detail or "Invalid Slack" in detail


# ---------- Execute integration ----------

def _seed_drift_analysis():
    seed = "code,phone\nABC-123,415-555-0132\nXYZ-999,415-555-9012\nABC-777,415-555-0000"
    r = requests.post(f"{API}/analyze/text", json={
        "name": "TEST_slack_drift",
        "csv_text": seed,
        "enrich": False,
    }, timeout=90)
    assert r.status_code == 200, r.text
    return r.json()["id"]


DRIFT_CSV = "code,phone\nBAD,not-a-phone\nZZZ,also-bad\nMORE-BAD,def"


def test_execute_no_slack_when_disabled():
    aid = _seed_drift_analysis()
    try:
        r = requests.post(f"{API}/analyses/{aid}/execute", json={"csv_text": DRIFT_CSV}, timeout=60)
        assert r.status_code == 200, r.text
        sa = r.json()["slack_alert"]
        assert sa["attempted"] is False
        assert sa["sent"] is False
    finally:
        requests.delete(f"{API}/analyses/{aid}", timeout=15)


def test_execute_no_slack_when_no_drift():
    # Empty rules → no drift on any column
    seed = "code,phone\nABC-123,415-555-0132"
    aid = requests.post(f"{API}/analyze/text", json={
        "name": "TEST_no_drift", "csv_text": seed, "enrich": False,
    }, timeout=90).json()["id"]
    try:
        requests.put(f"{API}/settings", json={
            "slack_webhook_url": FAKE_URL, "slack_enabled": True,
        }, timeout=15)
        # Execute on same-shape clean CSV
        clean = "code,phone\nABC-123,415-555-0132\nXYZ-456,415-555-9999"
        r = requests.post(f"{API}/analyses/{aid}/execute", json={"csv_text": clean}, timeout=60)
        assert r.status_code == 200, r.text
        body = r.json()
        drift_any = any(c.get("drift_detected") for c in body["execution"].get("columns", []))
        sa = body["slack_alert"]
        if not drift_any:
            assert sa["attempted"] is False, f"attempted should be false w/o drift; got {sa}"
    finally:
        requests.delete(f"{API}/analyses/{aid}", timeout=15)


def test_execute_triggers_slack_on_drift_with_fake_url():
    aid = _seed_drift_analysis()
    try:
        requests.put(f"{API}/settings", json={
            "slack_webhook_url": FAKE_URL, "slack_enabled": True,
        }, timeout=15)
        r = requests.post(f"{API}/analyses/{aid}/execute", json={"csv_text": DRIFT_CSV}, timeout=60)
        assert r.status_code == 200, r.text
        body = r.json()
        # At least one drifted column expected
        drifted = [c for c in body["execution"]["columns"] if c.get("drift_detected")]
        assert drifted, f"expected drift, got columns={body['execution']['columns']}"
        sa = body["slack_alert"]
        assert sa["attempted"] is True
        assert sa["sent"] is False
        assert sa["error"] and ("Slack rejected" in sa["error"] or "Invalid" in sa["error"])
    finally:
        requests.delete(f"{API}/analyses/{aid}", timeout=15)
