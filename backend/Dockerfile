# Backend Dockerfile — FastAPI + pandas + databricks-sql-connector
FROM python:3.11-slim-bookworm

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

# Build deps for psycopg2 / pyarrow / etc.
RUN apt-get update && apt-get install -y --no-install-recommends \
        build-essential \
        libpq-dev \
        gcc \
    && rm -rf /var/lib/apt/lists/*

# Install python deps first for better layer caching.
# Uses the curated requirements.docker.txt (minimal, clean build).
COPY requirements.docker.txt ./
RUN pip install --upgrade pip \
    && pip install -r requirements.docker.txt

# App source
COPY . .

EXPOSE 8001

CMD ["uvicorn", "server:app", "--host", "0.0.0.0", "--port", "8001"]
