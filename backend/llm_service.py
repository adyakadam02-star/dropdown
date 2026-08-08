"""LLM enrichment service using Groq's llama-3.3-70b-versatile.

Raw column values are NEVER included in the prompt. We forward only structural
metadata (signatures, regex, statistics).
"""
from __future__ import annotations

import json
import os
from typing import Any

from groq import AsyncGroq


MODEL = os.environ.get("GROQ_MODEL", "llama-3.3-70b-versatile")

SYSTEM_PROMPT = (
    "You are a data quality expert helping engineers understand tabular data columns. "
    "You will be given ONLY metadata about a column (structural signatures, regex, statistics). "
    "You will never see raw values. Based on the metadata, return a JSON object with these keys:\n"
    "  - business_description: 1-2 sentence plain-English description of what this column likely represents.\n"
    "  - semantic_type: a short guess of the semantic type (e.g. 'US Phone Number', 'ISO Date', 'Email Address', "
    "'UUID', 'Vehicle Plate', 'Alphanumeric Code', 'Free Text'). If unsure, say 'Unknown'.\n"
    "  - pattern_explanation: 1-2 sentence human-readable explanation of the dominant structural pattern(s).\n"
    "  - quality_notes: 1 sentence noting any concerns (high null rate, multiple competing patterns, low coverage, etc.).\n"
    "Return ONLY valid JSON, no markdown, no code fences."
)


def build_llm_payload(column_name: str, profile: dict[str, Any]) -> dict[str, Any]:
    """The EXACT metadata object that is serialized and sent to the LLM.

    Contains only structural metadata — never raw values.
    """
    return {
        "column_name": column_name,
        "null_pct": profile.get("null_pct"),
        "unique_count": profile.get("unique_count"),
        "sample_size": profile.get("sample_size"),
        "distinct_signatures": profile.get("distinct_signatures"),
        "length_stats": profile.get("length_stats"),
        "coverage": profile.get("coverage"),
        "confidence": profile.get("confidence"),
        "dominant_patterns": [
            {"signature": p["signature"], "compressed": p["compressed"], "share": p["share"]}
            for p in profile.get("dominant_patterns", [])
        ],
        "combined_regex": profile.get("combined_regex"),
    }


def _build_prompt(column_name: str, profile: dict[str, Any]) -> str:
    payload = build_llm_payload(column_name, profile)
    return (
        "Analyze this column metadata and respond with the required JSON object.\n\n"
        + json.dumps(payload, indent=2)
    )


async def enrich_column(column_name: str, profile: dict[str, Any]) -> dict[str, Any]:
    """Send metadata to Groq (llama-3.3-70b-versatile) and parse the JSON response."""
    api_key = os.environ.get("GROQ_API_KEY")
    if not api_key:
        return {
            "business_description": "LLM enrichment unavailable (no GROQ_API_KEY configured).",
            "semantic_type": "Unknown",
            "pattern_explanation": "N/A",
            "quality_notes": "N/A",
            "llm_used": None,
        }

    client = AsyncGroq(api_key=api_key)
    prompt = _build_prompt(column_name, profile)

    try:
        completion = await client.chat.completions.create(
            model=MODEL,
            messages=[
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": prompt},
            ],
            temperature=0.2,
            response_format={"type": "json_object"},
            max_tokens=800,
        )
    except Exception as e:  # noqa: BLE001
        return {
            "business_description": f"LLM call failed: {e}",
            "semantic_type": "Unknown",
            "pattern_explanation": "N/A",
            "quality_notes": "N/A",
            "llm_used": MODEL,
        }

    text = (completion.choices[0].message.content or "").strip()
    # Strip accidental code fences even though json_object mode is on
    if text.startswith("```"):
        text = text.strip("`")
        if text.startswith("json"):
            text = text[4:]
        text = text.strip("`").strip()

    try:
        parsed = json.loads(text)
    except json.JSONDecodeError:
        return {
            "business_description": text[:400],
            "semantic_type": "Unknown",
            "pattern_explanation": "",
            "quality_notes": "LLM returned non-JSON output.",
            "llm_used": MODEL,
        }

    parsed["llm_used"] = MODEL
    return parsed
