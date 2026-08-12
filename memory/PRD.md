# SIGNAL/DQ — Privacy-Preserving Pattern Recognition & Drift Analysis

## Original Problem Statement
User's existing "drift analysis" project (Privacy_preserving_pattern) could not upload CSV or connect to Databricks/MySQL (project was never deployed into the live workspace). Requests:
1. Fix CSV upload + Databricks + SQL (MySQL) connectivity for drift analysis.
2. Remove the DELTA/ADLS part from the UI completely.
3. Add a bell icon on the dashboard to receive pipeline status (success/failed).
4. Show the metadata that is sent as input to the LLM, on screen.

## Architecture
- Backend: FastAPI + MongoDB (motor). Pipeline: profile → tokenize → signature → cluster → regex → stats → privacy-filter → LLM enrich → DQ publish → execute.
- Frontend: React (CRA + craco), Tailwind, phosphor-icons, recharts, sonner.
- LLM: Groq (llama-3.3-70b-versatile) — enrichment gated on GROQ_API_KEY (user-provided). Metadata-only, never raw values.

## Implemented (2026-06)
- Migrated uploaded project into live workspace; installed backend deps (groq, databricks-sql-connector, SQLAlchemy, psycopg2-binary, PyMySQL, pandas) and frontend deps (@phosphor-icons/react, recharts, framer-motion).
- CSV upload (`POST /api/analyze/upload`), paste (`/analyze/text`), SQL (`/analyze/sql`), Databricks (`/analyze/databricks` + `/databricks/test`) all functional.
- Removed ADLS/Delta source card from NewAnalysis UI (now 4 sources).
- Notifications (bell): `notifications` collection + `GET /api/notifications`, `POST /notifications/{id}/read`, `POST /notifications/read-all`, `DELETE /notifications`. Success on analysis complete; success/failed on drift execution; failed on parse/connection errors. Bell in header with unread badge, polls every 15s.
- Exact per-column LLM payload attached to every analysis (`llm_payload`) and rendered as JSON on AnalysisDetail ("Metadata sent to LLM").
- Fixed UI labels Claude Sonnet → Groq to match backend.

## Notes
- SQL/Databricks require real user credentials (user will test). Endpoints validate & error gracefully.
- LLM enrichment shows "unavailable" until a GROQ_API_KEY is set in backend/.env; metadata payload still displays regardless.

## Backlog
- P1: Persist/display drift trend charts over time (DriftHistory already present).
- P2: Split server.py into models/ + routers/ modules.

## Round 5 (2026-06) — Databricks metadata browser + column dropdown
- **Databricks browser**: after "Connect & browse", cascading dropdowns list Catalogs → Schemas → Tables using the connection (saved or inline). Picking a table auto-fills the SELECT query and loads its columns. New endpoints: `POST /api/databricks/catalogs|schemas|tables|columns` (accept `connection_id` or inline creds; identifiers backtick-escaped; graceful 400 on unreachable host).
- **Column selection is now a dropdown multi-select** (replaced the old chips/free-text). Options come from the CSV header (paste/upload) or the chosen Databricks table's columns; SQL keeps a comma-separated fallback. Empty = all columns. Testids: `column-select-trigger`, `column-select-panel`, `column-option-<name>`, `col-select-all`, `col-clear`.
- Verified: testing agent 100% backend (13/13) + 100% of testable frontend flows (iteration 5). Live catalog browsing needs real Databricks creds.

## Round 4 (2026-06) — saved Databricks connections + column selection
- **Saved Databricks connections**: `connections` collection + `POST/GET/DELETE /api/connections/databricks` and `POST /api/connections/databricks/{id}/test`. Access token is stored but NEVER returned by the API (`_sanitize_connection`, `has_token` flag only).
- Both `POST /api/analyze/databricks` and `POST /api/analyses/{id}/execute/databricks` now accept `connection_id` (resolves saved creds via `_resolve_dbx_creds`) OR inline credentials. Unknown id → 404, missing creds → 400.
- Reusable `DatabricksConnectionPicker.jsx` (Saved/New toggle, save, test, delete, dropdown) used on BOTH New Analysis and Drift Check pages — no more re-entering credentials.
- **Column selection for profiling**: `columns` supported on all analyze endpoints (`analyze_upload` query param, sql/text/databricks body list). New Analysis UI shows column chips (paste/upload, parsed client-side) and a comma-separated input (sql/databricks). Empty = all columns.
- Verified: testing agent 100% backend (11/11) + 100% frontend (iteration 4).

## Round 3 (2026-06) — drift-check sources + fully async
- Drift check (Execute Rules) now supports 4 sources like New Analysis: Upload CSV, Paste, SQL, Databricks. New endpoints: `POST /api/analyses/{id}/execute/upload|sql|databricks` (paste stays at `/execute`). ExecuteRules.jsx rebuilt with a source selector.
- **Fully async backend**: all blocking CPU/DB work (`load_csv`, `run_pipeline`, `execute_rules`, `load_from_sql`) runs via `asyncio.to_thread`; Databricks runs via `asyncio.wait_for(to_thread(...), timeout=DATABRICKS_TIMEOUT=45s)`.
- **Fast-fail on unreachable hosts** (was causing 502/hang): Databricks connector now uses `_retry_stop_after_attempts_count=2` + `_socket_timeout=20`; SQL engine uses `connect_timeout=10`. Bad/unreachable connections now return a graceful 400 within seconds.
- Verified: testing agent 100% backend + 100% frontend (iterations 1–3).

## Round 2 (2026-06) — bug fixes
- Robust `load_csv`: auto-detects encoding (UTF-8/UTF-16-BOM/Latin-1) and delimiter (`, ; \t |`), skips malformed lines, rejects empty files with a clear 400. Fixes real-world "unable to upload CSV" for non-comma / non-UTF-8 files. (Fixed a latent UTF-16-before-Latin-1 mis-decode.)
- SQL & Databricks endpoints validate and return graceful 400 on bad/unreachable input (need real user creds to fully connect — user tests those).
- **Slack removed completely**: deleted slack_service.py, removed /settings + /settings/slack/test endpoints, SettingsUpdate model, Settings page + nav link, and all slack_alert code from execute + ExecuteRules.jsx.
- Verified: testing agent 100% backend (18/18) + 100% frontend (20/20).
