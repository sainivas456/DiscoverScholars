.PHONY: help setup-py migrate dev-db dev-api dev-web ingest graph-layout evaluate test-backend test-frontend lint docker-up docker-down

VENV_PY := backend/.venv/bin/python
VENV_ALEMBIC := backend/.venv/bin/alembic
VENV_UVICORN := backend/.venv/bin/uvicorn
VENV_PYTEST := backend/.venv/bin/pytest
VENV_RUFF := backend/.venv/bin/ruff

help:
	@echo "DiscoverScholars v1.0 Developer Commands:"
	@echo "  make setup-py       Create Python 3.12 virtualenv via uv & install backend deps"
	@echo "  make dev-db         Start PostgreSQL + pgvector via Docker Compose"
	@echo "  make migrate        Run Alembic migrations to head"
	@echo "  make ingest         Ingest fresh 8-domain OpenAlex corpus + embed + genomes + graph"
	@echo "  make graph-layout   Recompute ForceAtlas2 layout, Louvain communities & graph metrics"
	@echo "  make evaluate       Run offline ML recommendation evaluation (Precision/Recall/NDCG)"
	@echo "  make dev-api        Run FastAPI locally with hot-reload (port 8000)"
	@echo "  make dev-web        Run Vite frontend locally with hot-reload (port 8080)"
	@echo "  make test-backend   Run pytest suite"
	@echo "  make lint           Run ruff + eslint + tsc --noEmit"
	@echo "  make docker-up      Start full Docker Compose stack (db + backend + frontend)"
	@echo "  make docker-down    Stop Docker Compose stack"

setup-py:
	cd backend && uv venv --python 3.12 .venv && uv pip install --python .venv/bin/python -e ".[dev]"

dev-db:
	docker compose up -d db

migrate:
	cd backend && .venv/bin/alembic upgrade head

ingest:
	cd backend && .venv/bin/python -m ml.pipeline --per-domain $${PER_DOMAIN:-300}

graph-layout:
	cd backend && .venv/bin/python -m ml.graph_analytics

evaluate:
	cd backend && .venv/bin/python -m ml.evaluate

dev-api:
	cd backend && .venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload

dev-web:
	npm run dev

test-backend:
	cd backend && .venv/bin/pytest -v

test-frontend:
	npm run test

lint:
	cd backend && .venv/bin/ruff check app ml tests
	npx tsc -p tsconfig.app.json --noEmit
	npm run lint

docker-up:
	docker compose up --build

docker-down:
	docker compose down
