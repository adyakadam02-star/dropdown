# Local Docker deployment

Run the entire SIGNAL/DQ stack (MongoDB + FastAPI backend + React/nginx frontend) with a single command.

## 1. Prerequisites
- Docker Desktop (or Docker Engine + Compose v2)

## 2. Edit the .env file

Every configurable value lives in `.env` at the project root. Nothing is hardcoded in `docker-compose.yml`.

```bash
# open .env and paste your key
GROQ_API_KEY=gsk_...
```

Get a **free** Groq API key at <https://console.groq.com/keys>. All other values have sensible defaults.

## 3. Build and start

```bash
docker compose up --build
```

- Frontend: <http://localhost:3000> (or whatever `FRONTEND_HOST_PORT` you set)
- Backend: reachable at `/api/*` on the same origin (nginx proxies it)
- MongoDB: internal only

Because nginx serves the SPA and reverse-proxies `/api/*` to the backend, there is **no CORS** to worry about.

## 4. Stop

```bash
docker compose down            # keep the database
docker compose down -v         # also wipe the MongoDB volume
```

## 5. Common tweaks (edit `.env`, not compose)

| I want to…                             | Change this in `.env`                     |
| -------------------------------------- | ----------------------------------------- |
| Serve on a different host port         | `FRONTEND_HOST_PORT=8080`                 |
| Rename the database                    | `DB_NAME=my_dq_db`                        |
| Point at an existing Mongo             | `MONGO_URL=mongodb://user:pass@host:27017` |
| Use a different Mongo version          | `MONGO_IMAGE=mongo:6`                     |
| Change the Slack deep-link base URL    | `PUBLIC_APP_URL=https://my.host`          |
| Talk to the backend directly (no nginx)| Set `REACT_APP_BACKEND_URL=http://localhost:8001` and uncomment the `ports` block for `backend` in compose |

## 6. Notes

- Groq offers a **generous free tier** on `llama-3.3-70b-versatile`. Model can be changed in `.env` (`GROQ_MODEL`). Any Groq-hosted model id works (e.g. `llama-3.1-8b-instant`, `deepseek-r1-distill-llama-70b`, `qwen-2.5-72b`).
- Databricks credentials are entered from the UI at runtime and never persisted.
- The Slack webhook URL is stored in MongoDB (`settings` collection) once you save it via the Settings page.
