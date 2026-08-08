"""Slack Incoming Webhook client. No bot token / event handling — just a POST.

The webhook URL comes from Slack:
  Slack workspace → Apps → Incoming Webhooks → Add to Slack → pick channel
  → copy the URL of the form https://hooks.slack.com/services/T.../B.../xxx
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

import httpx


class SlackError(RuntimeError):
    pass


async def _post(webhook_url: str, payload: dict[str, Any]) -> None:
    if not webhook_url or not webhook_url.startswith("https://hooks.slack.com/"):
        raise SlackError("Invalid Slack Incoming Webhook URL.")
    async with httpx.AsyncClient(timeout=5) as client:
        resp = await client.post(webhook_url, json=payload)
    if resp.status_code >= 400:
        raise SlackError(f"Slack rejected the message ({resp.status_code}): {resp.text[:200]}")


async def send_test(webhook_url: str) -> None:
    payload = {
        "text": "SIGNAL/DQ · test alert",
        "blocks": [
            {"type": "header", "text": {"type": "plain_text", "text": "✅ SIGNAL/DQ test alert"}},
            {
                "type": "section",
                "text": {
                    "type": "mrkdwn",
                    "text": "This is a test message from your Privacy-Preserving Pattern Recognition engine. Drift alerts will look richer than this.",
                },
            },
            {
                "type": "context",
                "elements": [
                    {"type": "mrkdwn", "text": f"Sent at {datetime.now(timezone.utc).isoformat()}"}
                ],
            },
        ],
    }
    await _post(webhook_url, payload)


async def send_drift_alert(
    webhook_url: str,
    *,
    analysis_id: str,
    analysis_name: str,
    execution_id: str,
    drift_columns: list[dict[str, Any]],
    overall_pass_rate: float,
    total_failures: int,
    dashboard_url: str | None = None,
) -> None:
    """Fired when at least one column crosses the 10% drift threshold."""
    lines = [
        f"*{c['column']}* — fail rate `{(c['fail_rate'] * 100):.1f}%`" for c in drift_columns
    ]
    detail = "\n".join(lines) if lines else "_no columns_"

    blocks: list[dict[str, Any]] = [
        {
            "type": "header",
            "text": {"type": "plain_text", "text": "🚨 Pattern drift detected"},
        },
        {
            "type": "section",
            "fields": [
                {"type": "mrkdwn", "text": f"*Dataset*\n{analysis_name}"},
                {
                    "type": "mrkdwn",
                    "text": f"*Overall pass rate*\n{overall_pass_rate * 100:.1f}%",
                },
                {"type": "mrkdwn", "text": f"*Total failures*\n{total_failures}"},
                {
                    "type": "mrkdwn",
                    "text": f"*Drift columns*\n{len(drift_columns)}",
                },
            ],
        },
        {"type": "section", "text": {"type": "mrkdwn", "text": detail}},
    ]
    if dashboard_url:
        blocks.append({
            "type": "actions",
            "elements": [{
                "type": "button",
                "text": {"type": "plain_text", "text": "Open analysis"},
                "url": f"{dashboard_url}/analysis/{analysis_id}",
                "style": "primary",
            }],
        })
    blocks.append({
        "type": "context",
        "elements": [{
            "type": "mrkdwn",
            "text": f"Execution `{execution_id}` · {datetime.now(timezone.utc).isoformat()}",
        }],
    })

    payload = {"text": f"Pattern drift detected on {analysis_name}", "blocks": blocks}
    await _post(webhook_url, payload)
