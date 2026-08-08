# Privacy-Preserving Pattern Recognition Engine — PRD

## Problem Statement
Build an end-to-end app based on the "Privacy-Preserving Pattern Recognition Architecture" document. Pipeline: Data Source → Pattern Profiler → Tokenizer → Signature Generator → Pattern Clusterer → Regex Generator → Pattern Statistics → Privacy Filter → LLM Enrichment → DQ Rule Publisher → Rule Execution → Dashboard & Drift Detection. Focus on MVP first.

## User Choices
- Data source (MVP): CSV upload + paste sample. SQL/ADLS/Delta placeholders shown as "coming soon".
- LLM: Claude Sonnet 4.6 via Emergent Universal LLM key (EMERGENT_LLM_KEY).
- Auth: none for MVP.
- Design: agent's choice → Swiss / Brutalist high-contrast (light theme, JetBrains Mono for data, International Klein Blue accent).

## Architecture
- FastAPI backend (server.py) + MongoDB persistence via motor.
- Pipeline logic in `/app/backend/pipeline.py` (pandas-based).
- LLM enrichment in `/app/backend/llm_service.py` using emergentintegrations LlmChat + claude-sonnet-4-6.
- React frontend with react-router-dom v7, Phosphor icons, Recharts, sonner toasts.

## API Endpoints
- POST /api/analyze/text — analyze pasted CSV (metadata-only response)
- POST /api/analyze/upload — analyze uploaded CSV file
- GET  /api/analyses — list persisted analyses
- GET  /api/analyses/{id} — full pipeline output
- DELETE /api/analyses/{id}
- POST /api/analyses/{id}/execute — run DQ rules on new CSV (drift check)

## Frontend Routes
- `/` Dashboard (hero + pipeline sidebar + stats + analyses list)
- `/new` New Analysis (upload / paste / disabled coming-soon tiles)
- `/analysis/:id` Detail (per-column tokens, regex, chart, enrichment, DQ rules)
- `/analysis/:id/execute` Execute rules against new sample; STABLE/DRIFT badges

## What's Been Implemented (2026-02-05)
- Full pipeline: tokenizer (A/a/9/_/sym), signature generator, run-length compression, clusterer (dominant ≥5% share, fallback to top-1), regex generator with alternation, statistics (coverage/confidence/null%/length), privacy filter (whitelist keys), DQ rule publisher (regex_match, length_range, not_null).
- Rule executor with per-column drift heuristic (fail_rate > 10%).
- LLM enrichment sequential with 3-retry backoff for rate limits.
- Privacy verified: raw values never appear in API responses or LLM prompts.
- Dashboard, New Analysis (upload + paste + coming-soon SQL/ADLS), Detail (token chips, terminal regex block, cluster bar chart, DQ rules), Execute Rules with drift.

## Phase 2 Added (2026-02-05)
- **Historical Drift**: rule executions persisted to `rule_executions`; new `DriftHistory` component renders a Recharts line chart of per-column fail-rate across every run with a 10% drift threshold reference line.
- **Rule Editor**: PUT /api/analyses/{id}/rules with per-rule enable toggle, add/edit/remove; frontend RuleEditor supports on/off, type, severity, description, regex, min/max.
- **Export Rules**: GET /api/analyses/{id}/export/{json|great_expectations|dbt} returns downloadable files (only enabled rules); dropdown wired into AnalysisDetail.
- **SQL Connector**: POST /api/analyze/sql uses SQLAlchemy (Postgres + MySQL); SELECT-only guard; row cap 100k; frontend SQL source tile activated.

## Phase 3 Added (2026-02-05)
- **Slack Drift Alerts**: global settings singleton in `settings` collection; GET/PUT /api/settings; POST /api/settings/slack/test. /execute now returns `slack_alert:{attempted, sent, error}` and posts a Block Kit alert (dataset, drift columns, fail rates, deep link) via Incoming Webhook when any column crosses 10% drift. New /settings page with URL validation, enable toggle, and Test alert button. Header exposes Settings nav.

## Phase 4 Added (2026-02-05)
- **Databricks Connector**: new `databricks_source.py` using `databricks-sql-connector==4.4.0`. Endpoints: `POST /api/databricks/test` (probes and returns available catalogs) and `POST /api/analyze/databricks`. Credentials (server_hostname, http_path, access_token, catalog, schema) accepted per-request and NEVER persisted — the analysis document only records `source="databricks"`. New Databricks tile in the source picker with a full form, password-masked token, optional catalog/schema, and a "Test connection" button that surfaces the discovered catalogs as a badge. Verified end-to-end against a real Azure Databricks workspace using `samples.nyctaxi.trips`.

## Phase 5 Added (2026-02-05) — Local Docker + Groq migration
- `docker-compose.yml` with three services: `mongo` (with volume + healthcheck), `backend` (FastAPI, port 8001 internal), `frontend` (nginx serving the React build on host port 3000, reverse-proxying `/api` to backend so no CORS needed). Every value read from `/app/.env`.
- Backend `Dockerfile` uses `python:3.11-slim-bookworm`, installs system build deps (`libpq-dev`, `build-essential`) so `psycopg2` and `pyarrow` compile cleanly.
- Frontend `Dockerfile` is a two-stage node → nginx image. `REACT_APP_BACKEND_URL` is passed as build ARG (empty by default → same-origin `/api` via nginx).
- **LLM provider swapped from Emergent Universal to Groq.** `llm_service.py` now uses `AsyncGroq` with model `llama-3.3-70b-versatile` and native `response_format={"type": "json_object"}`. `.env` uses `GROQ_API_KEY` + `GROQ_MODEL` — no reference to Emergent key anywhere.
- `DOCKER.md` has step-by-step run/stop instructions and points at https://console.groq.com/keys for a free key.

## Verified Tests (iteration_1)
- Backend 100%, Frontend 95% (only browser-permission clipboard edge case, now caught).

## Backlog / Next Phase (P1)
- Real SQL/ADLS/Delta source connectors.
- Historical drift chart over time (Recharts area gradient) — currently single-run comparison.
- Rule editor UI (edit/disable/tune published rules before executing).
- Export DQ rules as JSON / Great Expectations / dbt tests.
- Multi-user workspaces + auth (Emergent Google OAuth suggested).
