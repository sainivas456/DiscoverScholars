# DiscoverScholars v1.0

**DiscoverScholars** is a local-first, Docker-ready AI research discovery platform built for Master's/PhD students, researchers, and science enthusiasts. It unifies **PostgreSQL + `pgvector` hybrid semantic search**, **bookmark-driven recommendations**, **dynamic Paper Genome ("Research DNA") analysis**, **on-demand OpenAlex sync**, and **interactive WebGL citation & co-authorship graph exploration** — with **zero mock data**.

---

## Core Capabilities

1. **Hybrid Semantic Search & Bookmark-Driven Recommendations**
   - Encodes titles, abstracts, domains, and concepts with `sentence-transformers/all-MiniLM-L6-v2` (384-dim, Apple Silicon MPS / CUDA / CPU) into PostgreSQL `pgvector` HNSW cosine indexes, combined with PostgreSQL full-text search (`tsvector`).
   - User taste profiles blend bookmarked paper vectors (`0.7`) with selected Research Stations and Focus Tags (`0.3`) to continuously re-rank recommendations and Dashboard stations.
2. **Two-Tier Interactive Citation & Co-authorship Graphs (Replacing Desktop Gephi)**
   - **Global Citation Landscape (`/explore`):** WebGL-rendered (`Sigma.js` + `Graphology`) full-corpus citation map with precomputed ForceAtlas2 coordinates, Louvain modularity clusters, Giant Component toggle, degree filter, domain/community coloring, and live network stats (Modularity `Q`, Homophily, Avg Degree, Clustering).
   - **Paper Ego-Network & Co-authorship Explorer (`/paper/:id`):** Interactive 1–2 hop directed citation ego-networks and author collaboration graphs with click-to-navigate paper nodes.
3. **Hybrid Dynamic Paper Genome ("Research DNA")**
   - **Layer 1 (Local NLP — Always On, Zero Cost):** Scores every paper across 4 pillars (**Methodology, Applications, Evaluation, Innovation**) via semantic alignment against an 8-domain research taxonomy (`backend/ml/taxonomy.yaml`) plus grounded extractive synthesis.
   - **Layer 2 (Optional On-Demand LLM Synthesis):** Pluggable provider (`LLM_PROVIDER=gemini|openai|ollama`) upgrades any paper's genome into bespoke JSON + synthesis and caches it permanently in Postgres (`paper_genomes`).
4. **Live OpenAlex Sync, Real Analytics & Researcher Author Linking**
   - Seed fresh multi-domain papers across all 8 canonical domains via CLI (`make ingest`) or pull new topics anytime directly from the **OpenAlex Sync** modal in the top bar.
   - Real SQL corpus trends, real daily `user_events` / corpus publication activity heatmap, DB-backed Station Digest & Trending Updates, and optional OpenAlex Author ID claiming (syncs real `h_index`, citations, and authored works without OAuth).

---

## Architecture & Docs

- [Product Requirements Document (PRD)](docs/PRD.md)
- [Architecture Decision Records (ADRs 001–006) & API Contract](docs/ADRs.md)
- [Original Prototype Reverse-Engineering Audit](docs/reverse_engineering_report.md)

### ML Evaluation Benchmark (8-Domain OpenAlex Seed Corpus)

Evaluated via `make evaluate` against real held-out in-corpus citation references (`n = 250` papers, `1,943` papers / `6,335` directed citation edges, Louvain modularity `Q = 0.667`, domain homophily `54.7%`):

| Metric | `k = 1` | `k = 5` | `k = 10` |
| :--- | :---: | :---: | :---: |
| **Precision@K** | `0.336` | `0.207` | `0.168` |
| **Recall@K** | `0.056` | `0.161` | `0.248` |
| **NDCG@K** | `0.336` | `0.256` | `0.262` |
| **`pgvector` HNSW Latency** | **p50:** `4.46 ms` | **p95:** `5.32 ms` | — |

---

## Quickstart

### Option A — Full Docker Compose Stack

```bash
cp .env.example .env
# Edit .env to set a strong JWT_SECRET_KEY (e.g. `openssl rand -hex 32`)
docker compose up --build -d

# Ingest the 8-domain OpenAlex corpus, embeddings, genomes, and graph layout:
docker compose exec backend python -m ml.pipeline --per-domain 300
```

Open **http://localhost:8080** (API docs at **http://localhost:8000/docs**).

### Option B — Hybrid Local Development (Recommended on Apple Silicon macOS)

Uses native Python 3.12 (`uv`) for Apple Silicon MPS embedding acceleration alongside PostgreSQL + `pgvector` (via Homebrew or Docker `make dev-db`):

```bash
# 1. Copy environment config
cp .env.example .env

# 2. Start PostgreSQL + pgvector (Docker OR Homebrew postgresql@18 + pgvector)
make dev-db
# Or with Homebrew: brew services start postgresql@18 && createdb discoverscholars

# 3. Install Python 3.12 backend deps & Node frontend deps
make setup-py
npm install

# 4. Run Alembic migrations & seed the 8-domain OpenAlex corpus
make migrate
make ingest PER_DOMAIN=300

# 5. Start backend (port 8000) and frontend (port 8080) in two terminals
make dev-api
make dev-web
```

### Enabling Optional AI Paper Genome Synthesis

Update `.env` and restart the backend:

- **Google Gemini:** `LLM_PROVIDER=gemini`, `GEMINI_API_KEY=...`, `GEMINI_MODEL=gemini-2.5-flash`
- **OpenAI:** `LLM_PROVIDER=openai`, `OPENAI_API_KEY=...`, `OPENAI_MODEL=gpt-4o-mini`
- **Local Ollama (100% offline):** `LLM_PROVIDER=ollama`, `OLLAMA_BASE_URL=http://localhost:11434/v1`, `OLLAMA_MODEL=llama3.2`

---

## Testing & Quality Gates

```bash
make test-backend   # pytest unit + Postgres/pgvector API integration tests
make test-frontend  # Vitest component tests
make lint           # ruff check + tsc --noEmit (strict) + eslint
make evaluate       # offline Precision@K / Recall@K / NDCG@K & latency report
```
