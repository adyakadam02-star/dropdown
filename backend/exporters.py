"""Export helpers: turn a persisted analysis into downloadable formats."""
from __future__ import annotations

import json
from typing import Any


def to_plain_json(analysis: dict[str, Any]) -> str:
    """Compact JSON of all DQ rules across columns."""
    rules_out = []
    for col in analysis.get("result", {}).get("columns", []):
        for r in col.get("dq_rules", []):
            if r.get("enabled") is False:
                continue
            rules_out.append({**r, "column": col["name"]})
    payload = {
        "analysis_id": analysis.get("id"),
        "name": analysis.get("name"),
        "generated_at": analysis.get("created_at"),
        "rules": rules_out,
    }
    return json.dumps(payload, indent=2)


def to_great_expectations(analysis: dict[str, Any]) -> str:
    """Convert to a minimal Great Expectations ExpectationSuite JSON."""
    expectations = []
    for col in analysis.get("result", {}).get("columns", []):
        for r in col.get("dq_rules", []):
            if r.get("enabled") is False:
                continue
            if r["type"] == "regex_match":
                expectations.append({
                    "expectation_type": "expect_column_values_to_match_regex",
                    "kwargs": {"column": col["name"], "regex": r["regex"]},
                    "meta": {"rule_id": r["id"], "severity": r.get("severity")},
                })
            elif r["type"] == "length_range":
                expectations.append({
                    "expectation_type": "expect_column_value_lengths_to_be_between",
                    "kwargs": {
                        "column": col["name"],
                        "min_value": r["min"],
                        "max_value": r["max"],
                    },
                    "meta": {"rule_id": r["id"], "severity": r.get("severity")},
                })
            elif r["type"] == "not_null":
                expectations.append({
                    "expectation_type": "expect_column_values_to_not_be_null",
                    "kwargs": {"column": col["name"]},
                    "meta": {"rule_id": r["id"], "severity": r.get("severity")},
                })
    suite = {
        "expectation_suite_name": f"signal_dq_{analysis.get('id', 'suite')}",
        "meta": {
            "great_expectations_version": "0.18.x",
            "source": "signal-dq-engine",
            "analysis_name": analysis.get("name"),
        },
        "expectations": expectations,
        "data_asset_type": None,
    }
    return json.dumps(suite, indent=2)


def to_dbt_tests(analysis: dict[str, Any], model_name: str = "your_model") -> str:
    """Emit a dbt schema.yml block using standard + dbt-expectations tests."""
    lines = ["version: 2", "", "models:", f"  - name: {model_name}", "    columns:"]
    for col in analysis.get("result", {}).get("columns", []):
        rules = [r for r in col.get("dq_rules", []) if r.get("enabled") is not False]
        if not rules:
            continue
        lines.append(f"      - name: {col['name']}")
        lines.append("        tests:")
        for r in rules:
            if r["type"] == "not_null":
                lines.append("          - not_null")
            elif r["type"] == "regex_match":
                # dbt-expectations
                escaped = r["regex"].replace('"', '\\"')
                lines.append("          - dbt_expectations.expect_column_values_to_match_regex:")
                lines.append(f'              regex: "{escaped}"')
            elif r["type"] == "length_range":
                lines.append(
                    "          - dbt_expectations.expect_column_value_lengths_to_be_between:"
                )
                lines.append(f"              min_value: {r['min']}")
                lines.append(f"              max_value: {r['max']}")
    return "\n".join(lines) + "\n"
