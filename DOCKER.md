# Run SIGNAL/DQ locally with Docker

Run the whole stack — MongoDB + FastAPI backend + React/nginx frontend — with one command. All secrets and config live in a single `.env` file.

## 1. Prerequisites
- Docker Desktop, or Docker Engine + Compose v2 (`docker compose version`)

## 2. Create your `.env`

```bash
cp .env.example .env
```

Then open `.env` and add your secrets. The only real secret is the Groq key
(optional):

```env
GROQ_API_KEY=gsk_your_key_here
```

Get a **free** Groq key at <https://console.groq.com/keys>. If you leave it
blank the app still runs — LLM enrichment just shows "unavailable", while the
exact metadata payload and all drift analysis keep working.

Every other value already has a sensible default:

| Variable             | Default                     | What it does                                   |
| -------------------- | --------------------------- | ---------------------------------------------- |
| `GROQ_API_KEY`       | *(empty)*                   | LLM enrichment key (optional)                  |
| `GROQ_MODEL`         | `llama-3.3-70b-versatile`   | Any Groq model id                              |
| `MONGO_URL`          | `mongodb://mongo:27017`     | Mongo connection (compose service name)        |
| `DB_NAME`            | `signal_dq`                 | Database name                                  |
| `MONGO_IMAGE`        | `mongo:7`                   | Mongo image/version                            |
| `CORS_ORIGINS`       | `*`                         | Allowed CORS origins                           |
| `DATABRICKS_TIMEOUT` | `45`                        | Seconds before a Databricks/SQL connect aborts |
| `FRONTEND_HOST_PORT` | `3000`                      | Host port the app opens on                     |
| `REACT_APP_BACKEND_URL` | *(empty)*                | Keep empty — nginx proxies `/api` same-origin  |

## 3. Build and start

```bash
docker compose up --build
```

- **App:** <http://localhost:3000>  (change with `FRONTEND_HOST_PORT`)
- **Backend:** served under `/api/*` on the same origin (nginx proxies it → no CORS)
- **MongoDB:** internal only, data persisted in the `mongo_data` volume

## 4. Stop

```bash
docker compose down        # stop, keep the database
docker compose down -v     # stop and wipe the MongoDB volume
```

## 5. Common tweaks (edit `.env`, not the compose file)

| I want to…                              | Change this in `.env`                                        |
| --------------------------------------- | ------------------------------------------------------------ |
| Serve on a different host port          | `FRONTEND_HOST_PORT=8080`                                    |
| Rename the database                     | `DB_NAME=my_dq_db`                                           |
| Point at an existing Mongo              | `MONGO_URL=mongodb://user:pass@host:27017`                   |
| Use a different Mongo version           | `MONGO_IMAGE=mongo:6`                                        |
| Reach the backend directly (no nginx)   | Set `REACT_APP_BACKEND_URL=http://localhost:8001` and uncomment the `ports:` block for `backend` in `docker-compose.yml` |

## 6. Notes
- **Secrets never get baked into images** — `.env` is git-ignored and `.dockerignore` excludes it from the build context. Compose injects the values at runtime.
- **Databricks** credentials are entered from the UI at runtime and are never persisted with the analysis.
- **SQL / Databricks** connections must be reachable from inside the Docker network; unreachable hosts fast-fail with a clear error after `DATABRICKS_TIMEOUT` seconds.
- The backend image installs from `backend/requirements.docker.txt` (a clean, minimal pin) for fast, reliable builds.
