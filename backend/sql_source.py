"""SQL source loader. Executes a user-provided query against a user-provided
connection string and returns a pandas DataFrame.

MVP guardrails:
- LIMIT the number of rows we load into the profiler (default 100_000).
- Only allow SELECT statements (very light check).
"""
from __future__ import annotations

import re

import pandas as pd
from sqlalchemy import create_engine, text


MAX_ROWS = 100_000
_SELECT_RE = re.compile(r"^\s*SELECT\b", re.IGNORECASE)


class SqlSourceError(RuntimeError):
    pass


def load_from_sql(connection_string: str, query: str, max_rows: int = MAX_ROWS) -> pd.DataFrame:
    if not connection_string or not query:
        raise SqlSourceError("connection_string and query are required.")
    if not _SELECT_RE.match(query.strip()):
        raise SqlSourceError("Only SELECT queries are supported.")

    try:
        engine = create_engine(
            connection_string,
            pool_pre_ping=True,
            connect_args={"connect_timeout": 10},
        )
    except Exception as e:  # noqa: BLE001
        raise SqlSourceError(f"Invalid connection string: {e}") from e

    try:
        with engine.connect() as conn:
            df = pd.read_sql(text(query), conn)
    except Exception as e:  # noqa: BLE001
        raise SqlSourceError(f"Query failed: {e}") from e

    if len(df) > max_rows:
        df = df.head(max_rows)
    return df
