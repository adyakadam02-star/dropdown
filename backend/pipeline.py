"""
Privacy-Preserving Pattern Recognition Pipeline.

Stages: Profiler -> Tokenizer -> Signature Generator -> Clusterer -> Regex Generator
        -> Statistics -> Privacy Filter -> DQ Rule Publisher.

The output is metadata-only. Raw column values NEVER leave this module.
"""
from __future__ import annotations

import io
import re
import math
from collections import Counter
from typing import Any

import pandas as pd


# ---------- Tokenizer ----------

def tokenize_value(value: str) -> str:
    """Tokenize a single string into a structural signature.

    Rules:
      uppercase A-Z  -> 'A'
      lowercase a-z  -> 'a'
      digit 0-9      -> '9'
      whitespace     -> '_'
      other symbol   -> kept as literal (., -, /, @, etc.)
    """
    out = []
    for ch in value:
        if "A" <= ch <= "Z":
            out.append("A")
        elif "a" <= ch <= "z":
            out.append("a")
        elif "0" <= ch <= "9":
            out.append("9")
        elif ch.isspace():
            out.append("_")
        else:
            out.append(ch)
    return "".join(out)


def compress_signature(sig: str) -> str:
    """Compress runs of identical tokens: 'AAAA9999' -> 'A{4}9{4}'."""
    if not sig:
        return sig
    parts = []
    prev = sig[0]
    count = 1
    for ch in sig[1:]:
        if ch == prev:
            count += 1
        else:
            parts.append(prev if count == 1 else f"{prev}{{{count}}}")
            prev = ch
            count = 1
    parts.append(prev if count == 1 else f"{prev}{{{count}}}")
    return "".join(parts)


# ---------- Regex Generator ----------

_TOKEN_TO_CLASS = {
    "A": "[A-Z]",
    "a": "[a-z]",
    "9": "[0-9]",
    "_": r"\s",
}


def signature_to_regex(sig: str) -> str:
    """Convert a structural signature to a strict regex."""
    if not sig:
        return "^$"
    out = ["^"]
    i = 0
    while i < len(sig):
        ch = sig[i]
        # count run length
        j = i
        while j < len(sig) and sig[j] == ch:
            j += 1
        run = j - i
        if ch in _TOKEN_TO_CLASS:
            piece = _TOKEN_TO_CLASS[ch]
        else:
            piece = re.escape(ch)
        out.append(piece if run == 1 else f"{piece}{{{run}}}")
        i = j
    out.append("$")
    return "".join(out)


def combined_regex(signatures: list[str]) -> str:
    """Combine multiple dominant signatures into a single alternation regex."""
    if not signatures:
        return "^$"
    parts = [signature_to_regex(s)[1:-1] for s in signatures]  # strip ^ $
    return "^(?:" + "|".join(parts) + ")$"


# ---------- Profiler / Clusterer / Stats ----------

def _profile_column(series: pd.Series, sample_limit: int = 5000) -> dict[str, Any]:
    total = int(len(series))
    nulls = int(series.isna().sum())
    non_null = series.dropna().astype(str)
    unique_count = int(non_null.nunique())

    # cap for speed
    if len(non_null) > sample_limit:
        non_null = non_null.sample(sample_limit, random_state=42)

    signatures = [tokenize_value(v) for v in non_null]
    sig_counter = Counter(signatures)

    sample_count = len(non_null)
    lengths = [len(v) for v in non_null]
    length_stats = {
        "min": int(min(lengths)) if lengths else 0,
        "max": int(max(lengths)) if lengths else 0,
        "avg": round(sum(lengths) / len(lengths), 2) if lengths else 0.0,
    }

    # Cluster: dominant = signatures whose share >= 5% AND top 5 max
    ranked = sig_counter.most_common()
    dominant: list[dict[str, Any]] = []
    minority: list[dict[str, Any]] = []
    for sig, count in ranked:
        share = count / sample_count if sample_count else 0
        entry = {
            "signature": sig,
            "compressed": compress_signature(sig),
            "count": count,
            "share": round(share, 4),
            "regex": signature_to_regex(sig),
        }
        if share >= 0.05 and len(dominant) < 5:
            dominant.append(entry)
        else:
            minority.append(entry)

    # Fallback: if no dominant met the threshold, take top 1
    if not dominant and ranked:
        sig, count = ranked[0]
        share = count / sample_count if sample_count else 0
        dominant.append({
            "signature": sig,
            "compressed": compress_signature(sig),
            "count": count,
            "share": round(share, 4),
            "regex": signature_to_regex(sig),
        })
        minority = [m for m in minority if m["signature"] != sig]

    coverage = round(sum(d["count"] for d in dominant) / sample_count, 4) if sample_count else 0.0
    # confidence = how concentrated the top signature is
    top_share = ranked[0][1] / sample_count if ranked and sample_count else 0
    confidence = round(top_share, 4)

    combined = combined_regex([d["signature"] for d in dominant])

    return {
        "total_rows": total,
        "null_count": nulls,
        "null_pct": round(nulls / total, 4) if total else 0.0,
        "unique_count": unique_count,
        "sample_size": sample_count,
        "distinct_signatures": len(sig_counter),
        "dominant_patterns": dominant,
        "minority_patterns": minority[:10],  # cap for UI
        "minority_total": len(minority),
        "length_stats": length_stats,
        "coverage": coverage,
        "confidence": confidence,
        "combined_regex": combined,
    }


# ---------- Tokenization Preview (privacy-safe) ----------

def _tokenization_preview(series: pd.Series, k: int = 3) -> list[dict[str, str]]:
    """Return a tiny list of {sig, compressed} entries for the top-k patterns.

    Does NOT return raw values. Uses tokenized signature only.
    """
    non_null = series.dropna().astype(str)
    if non_null.empty:
        return []
    counter: Counter[str] = Counter()
    for v in non_null.head(2000):
        counter[tokenize_value(v)] += 1
    return [
        {"signature": s, "compressed": compress_signature(s), "count": c}
        for s, c in counter.most_common(k)
    ]


# ---------- Privacy Filter ----------

def _privacy_filter(profile: dict[str, Any]) -> dict[str, Any]:
    """Strip anything that could contain raw values. Metadata only."""
    ALLOWED = {
        "total_rows", "null_count", "null_pct", "unique_count", "sample_size",
        "distinct_signatures", "dominant_patterns", "minority_patterns",
        "minority_total", "length_stats", "coverage", "confidence",
        "combined_regex", "tokenization_preview",
    }
    return {k: v for k, v in profile.items() if k in ALLOWED}


# ---------- DQ Rule Publisher ----------

def build_dq_rules(column: str, profile: dict[str, Any]) -> list[dict[str, Any]]:
    rules = []
    # 1. Regex rule from dominant patterns
    if profile.get("combined_regex") and profile["combined_regex"] != "^$":
        rules.append({
            "id": f"{column}_regex",
            "column": column,
            "type": "regex_match",
            "regex": profile["combined_regex"],
            "description": "Value must match one of the dominant structural patterns.",
            "severity": "error",
        })
    # 2. Length range
    if profile.get("length_stats"):
        rules.append({
            "id": f"{column}_length",
            "column": column,
            "type": "length_range",
            "min": profile["length_stats"]["min"],
            "max": profile["length_stats"]["max"],
            "description": "Value length must be within observed baseline range.",
            "severity": "warning",
        })
    # 3. Null rule
    if profile.get("null_pct", 0) < 0.05:
        rules.append({
            "id": f"{column}_not_null",
            "column": column,
            "type": "not_null",
            "description": "Value must not be null (baseline null rate < 5%).",
            "severity": "warning",
        })
    return rules


# ---------- Main pipeline ----------

def load_csv(content: bytes | str) -> pd.DataFrame:
    """Robustly parse CSV content.

    Handles: UTF-8 / Latin-1 / UTF-16 encodings, comma / semicolon / tab / pipe
    delimiters (auto-sniffed), and skips malformed lines instead of failing.
    """
    if isinstance(content, str):
        content = content.encode("utf-8")

    text: str | None = None
    # Only try UTF-16 if a BOM is present, else it happily decodes arbitrary
    # byte pairs into garbage Chinese/Korean text.
    encodings = ["utf-8-sig", "utf-8"]
    if content[:2] in (b"\xff\xfe", b"\xfe\xff"):
        encodings.append("utf-16")
    encodings.append("latin-1")
    for enc in encodings:
        try:
            text = content.decode(enc)
            break
        except (UnicodeDecodeError, LookupError):
            continue
    if text is None:
        text = content.decode("latin-1", errors="replace")

    if not text.strip():
        raise ValueError("The file is empty.")

    # Sniff the delimiter from the first non-empty line.
    first_line = next((ln for ln in text.splitlines() if ln.strip()), "")
    counts = {d: first_line.count(d) for d in [",", ";", "\t", "|"]}
    sep = max(counts, key=counts.get)
    if counts[sep] == 0:
        sep = ","

    last_err: Exception | None = None
    for kwargs in (
        {"sep": sep, "engine": "python", "on_bad_lines": "skip", "skipinitialspace": True},
        {"sep": None, "engine": "python", "on_bad_lines": "skip"},  # full auto-sniff
        {"engine": "python", "on_bad_lines": "skip"},               # default comma
    ):
        try:
            df = pd.read_csv(io.StringIO(text), **kwargs)
            if df.shape[1] >= 1 and df.shape[0] >= 0:
                return df
        except Exception as e:  # noqa: BLE001
            last_err = e
            continue
    raise ValueError(f"Could not parse CSV: {last_err}")


def run_pipeline(df: pd.DataFrame, columns: list[str] | None = None) -> dict[str, Any]:
    """Run the full privacy-preserving pattern recognition pipeline.

    Returns metadata-only output. Raw values are never included.
    """
    if columns:
        selected = [c for c in columns if c in df.columns]
    else:
        selected = list(df.columns)

    columns_out = []
    for col in selected:
        series = df[col]
        profile = _profile_column(series)
        profile["tokenization_preview"] = _tokenization_preview(series)
        profile = _privacy_filter(profile)
        rules = build_dq_rules(col, profile)
        columns_out.append({
            "name": col,
            "inferred_dtype": str(series.dtype),
            "profile": profile,
            "dq_rules": rules,
        })

    return {
        "row_count": int(len(df)),
        "column_count": int(len(df.columns)),
        "columns_analyzed": len(columns_out),
        "columns": columns_out,
        "privacy_filter": {
            "active": True,
            "note": "All raw values stripped. Only signatures, counts and statistics retained.",
        },
    }


# ---------- Rule Execution (for drift / validation) ----------

def execute_rules(df: pd.DataFrame, rules_by_column: dict[str, list[dict[str, Any]]]) -> dict[str, Any]:
    """Run published DQ rules against a new dataframe. Returns pass/fail counts only."""
    results = []
    total_checks = 0
    total_failures = 0
    for column, rules in rules_by_column.items():
        if column not in df.columns:
            results.append({"column": column, "missing": True, "checks": []})
            continue
        series = df[column]
        col_results = []
        for rule in rules:
            checks_run = 0
            fails = 0
            values = series.dropna().astype(str)
            if rule["type"] == "regex_match":
                pattern = re.compile(rule["regex"])
                checks_run = len(values)
                fails = int(sum(1 for v in values if not pattern.match(v)))
            elif rule["type"] == "length_range":
                checks_run = len(values)
                mn, mx = rule["min"], rule["max"]
                fails = int(sum(1 for v in values if not (mn <= len(v) <= mx)))
            elif rule["type"] == "not_null":
                checks_run = len(series)
                fails = int(series.isna().sum())
            pass_rate = round((checks_run - fails) / checks_run, 4) if checks_run else 1.0
            col_results.append({
                "rule_id": rule["id"],
                "type": rule["type"],
                "severity": rule.get("severity", "warning"),
                "checks_run": checks_run,
                "failures": fails,
                "pass_rate": pass_rate,
            })
            total_checks += checks_run
            total_failures += fails
        # drift score: share of failed rows vs share of dominant patterns baseline (heuristic)
        col_fail_rate = round(
            sum(r["failures"] for r in col_results)
            / max(sum(r["checks_run"] for r in col_results), 1),
            4,
        )
        drift_flag = col_fail_rate > 0.1
        results.append({
            "column": column,
            "checks": col_results,
            "fail_rate": col_fail_rate,
            "drift_detected": drift_flag,
        })

    overall_pass = round((total_checks - total_failures) / total_checks, 4) if total_checks else 1.0
    return {
        "total_checks": total_checks,
        "total_failures": total_failures,
        "overall_pass_rate": overall_pass,
        "columns": results,
    }
