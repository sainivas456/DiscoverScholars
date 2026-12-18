# Architecture Decision Records (ADRs) & Technical Design: DiscoverScholars v1.0

- **Status:** Draft — Pending Approval
- **Companion Document:** [PRD.md](file:///Users/sainivasgandham/.gemini/antigravity/brain/3ccb16ac-2d43-47f8-9a9c-c7bf47c970c6/PRD.md)

---

## System Architecture Overview

```mermaid
flowchart TB
    subgraph Client["React 18 + Vite + TypeScript (Strict)"]
        UI["Pages: Dashboard, Search, PaperDetails,\nExplore (Sigma.js WebGL), Profile, Updates"]
        AUTH_CTX["AuthContext + Axios Client\n(Access Token in Memory + HttpOnly Refresh)"]
        RQ["TanStack Query v5\n(Typed OpenAPI DTOs, Zero Mock Fallback)"]
        UI --> RQ --> AUTH_CTX
    end

    subgraph Backend["FastAPI Application (Python 3.12)"]
        ROUTERS["Routers (/api/v1)\nauth | users | papers | recommendations\ngraph | genome | analytics | notifications | sync"]
        EMBED["Embedding Service\nall-MiniLM-L6-v2 (384-dim, CPU/MPS)"]
        GENOME_SVC["Hybrid Genome Engine\nLayer 1: Local Embedding Taxonomy\nLayer 2: Pluggable LLM (Gemini/OpenAI/Ollama)"]
        SYNC_SVC["OpenAlex Sync Service\nWorks + References + Authors"]
        GRAPH_SVC["Graph & Community Service\nEgo Queries + Louvain/FA2 Refresh"]
        ROUTERS --> EMBED
        ROUTERS --> GENOME_SVC
        ROUTERS --> SYNC_SVC
        ROUTERS --> GRAPH_SVC
    end

    subgraph Data["PostgreSQL 16 + pgvector (Single Source of Truth)"]
        PG_META[("Relational Tables\nusers, papers, authors, paper_authors,\nbookmarks, user_events, notifications")]
        PG_VEC[("pgvector HNSW Index\npapers.embedding vector(384)\nconcepts.embedding vector(384)")]
        PG_GRAPH[("Graph Tables\ncitation_edges, coauthorship_edges,\npaper_graph_layout (x, y, community, centrality)")]
        PG_GENOME[("Cached Genomes\npaper_genomes (JSONB + source + model)")]
    end

    subgraph External["External APIs (Optional / On-Demand)"]
        OPENALEX["OpenAlex REST API\n(Public, No Key Required)"]
        LLM["Optional LLM Provider\n(Gemini / OpenAI / Local Ollama)"]
    end

    AUTH_CTX -- "REST JSON" --> ROUTERS
    ROUTERS --> PG_META
    EMBED --> PG_VEC
    GRAPH_SVC --> PG_GRAPH
    GENOME_SVC --> PG_GENOME
    GENOME_SVC -. "Optional Layer 2" .-> LLM
    SYNC_SVC -- "Seed & On-Demand Sync" --> OPENALEX
```

---

## ADR-001: Unified Datastore — PostgreSQL 16 + `pgvector`

- **Status:** Accepted (Pending Sign-off)
- **Context:** The legacy prototype scattered state across PostgreSQL (with 3 conflicting schemas), raw `.pkl`/`.gpickle` files, and an unsaved FAISS index, causing schema drift, `0B` corrupted pickles, version-coupled deserialization crashes, and `pickle.load` security exposure.
- **Decision:** Use **PostgreSQL 16 with `pgvector`** as the **single unified datastore** for relational metadata, 384-dim dense embeddings, full-text search (`tsvector`), citation/co-authorship adjacency lists, precomputed ForceAtlas2/Louvain graph layouts, cached Paper Genomes (`JSONB`), user events, and notifications. Manage 100% of schema evolution exclusively through **Alembic** migrations (eliminate raw `db.sql` + `create_all()` drift). Eliminate all runtime `pickle.load` calls.
- **Consequences:**
  - *Pros:* Single Docker container (`pgvector/pgvector:pg16`), ACID transactions joining vector similarity with relational filters (domains, year range, excluding bookmarked IDs) in one SQL query, zero sync lag between DB and vector index.
  - *Cons:* Very large graph layout recomputations (ForceAtlas2 + Louvain over 10k nodes) run in Python (NetworkX/igraph/fa2) as a batch step and persist coordinates/metrics back to `paper_graph_layout`.

### Canonical Database Schema (ER Diagram)

```mermaid
erDiagram
    users ||--o{ bookmarks : saves
    users ||--o{ user_events : generates
    users ||--o{ notifications : receives
    users ||--o{ refresh_tokens : holds
    papers ||--o{ bookmarks : bookmarked_in
    papers ||--o{ paper_authors : written_by
    authors ||--o{ paper_authors : authors
    papers ||--o| paper_genomes : has_genome
    papers ||--o| paper_graph_layout : has_layout
    papers ||--o{ citation_edges : cites
    authors ||--o{ coauthorship_edges : collaborates
    sync_jobs }o--o| users : triggered_by

    users {
        uuid id PK
        string email UK
        string name
        string hashed_password
        string user_type "general | researcher"
        string title
        string institution
        string openalex_author_id "nullable, v1 researcher link"
        string orcid_id "nullable, reserved for v1.1"
        jsonb stations "array of canonical domain names"
        jsonb focus_tags "array of concept tags"
        jsonb researcher_stats "citations, works_count, h_index"
        boolean has_completed_onboarding
        boolean has_selected_topics
        boolean is_active
        timestamp last_login
        timestamp created_at
        timestamp updated_at
    }

    papers {
        string id PK "OpenAlex Work ID e.g. W2101234009"
        string title
        text abstract
        integer year
        date publication_date
        integer citations_count
        string primary_domain "one of 8 canonical domains"
        jsonb topics "array of OpenAlex concepts/keywords"
        string venue
        string doi
        string landing_url
        string pdf_url "real OA PDF URL if available"
        vector_384 embedding "pgvector HNSW cosine"
        tsvector search_tsv "PostgreSQL full-text index"
        timestamp created_at
        timestamp updated_at
    }

    authors {
        string id PK "OpenAlex Author ID"
        string name
        string institution
        integer works_count
        integer citations_count
        integer h_index
    }

    paper_authors {
        string paper_id PK,FK
        string author_id PK,FK
        integer author_position
    }

    citation_edges {
        string source_paper_id PK,FK "citing paper"
        string target_paper_id PK,FK "cited paper"
    }

    coauthorship_edges {
        string author_a_id PK,FK
        string author_b_id PK,FK
        integer weight "shared paper count"
    }

    paper_graph_layout {
        string paper_id PK,FK
        float x "ForceAtlas2 X"
        float y "ForceAtlas2 Y"
        integer community_id "Louvain modularity class"
        integer in_degree
        integer out_degree
        float pagerank
        boolean in_giant_component
        timestamp computed_at
    }

    paper_genomes {
        string paper_id PK,FK
        jsonb categories "Methodology, Applications, Evaluation, Innovation"
        text summary
        string source "local_nlp | llm"
        string model_name
        timestamp generated_at
    }

    bookmarks {
        serial id PK
        uuid user_id FK
        string paper_id FK
        text notes
        timestamp created_at
    }

    user_events {
        bigserial id PK
        uuid user_id FK
        string event_type "view | search | bookmark | pdf_open"
        string paper_id "nullable"
        jsonb metadata "query, domain, etc."
        timestamp created_at
    }

    notifications {
        bigserial id PK
        uuid user_id FK
        string type "trending | station_digest | citation"
        string title
        text description
        string paper_id "nullable"
        jsonb metrics "citation_count, velocity_pct"
        boolean is_read
        timestamp created_at
    }

    sync_jobs {
        uuid id PK
        uuid user_id FK
        string query
        string domain
        string status "queued | running | completed | failed"
        integer fetched_count
        integer inserted_count
        integer edges_added
        text error_message
        timestamp created_at
        timestamp completed_at
    }

    refresh_tokens {
        uuid id PK
        uuid user_id FK
        string token_hash UK
        timestamp expires_at
        boolean revoked
        timestamp created_at
    }
```

---

## ADR-002: Corpus Ingestion, Hybrid Semantic Search & Bookmark-Driven Recommendations

- **Status:** Accepted (Pending Sign-off)
- **Context:** The legacy corpus covered only 5 topics (missing Bioinformatics, Neuroscience, Climate Science), lost `bert_embeddings.pkl` (0 bytes), never wired semantic search into the API, and filtered topics with broken SQL `ILIKE` logic.
- **Decision:**
  1. **Reproducible OpenAlex Pipeline (`backend/ml/`):**
     - `ml/ingest.py` fetches top cited & recent works with abstracts across all **8 canonical domains** from OpenAlex (using polite-pool `mailto` header + exponential backoff), reconstructs abstracts from `abstract_inverted_index`, normalizes authors, concepts, venues, DOIs, OA PDF URLs, and citation references (retaining in-corpus citation edges).
     - Default seed target: **1,000–1,500 papers per domain (~8,000–12,000 total)**—large enough for rich Louvain citation communities and high-quality semantic recall, fast enough to ingest and embed in ~2–5 minutes locally.
  2. **Embedding Model:** `sentence-transformers/all-MiniLM-L6-v2` (384-dim, L2-normalized, auto-selects Apple Silicon `mps` / CUDA / CPU). Stored in `papers.embedding vector(384)` with an HNSW index (`vector_cosine_ops`).
  3. **Hybrid Search (`GET /api/v1/papers`):**
     - When `query` is provided and `sort_by == "relevance"`: compute Reciprocal Rank Fusion (RRF) combining `pgvector` cosine rank (`1 - (embedding <=> query_vec)`) and Postgres `ts_rank_cd(search_tsv, websearch_to_tsquery(query))`.
     - Domain/topic filters use SQL `ANY`/`JSONB ?|` (`OR` across selected domains/tags), fixing the legacy `AND`/`" | "` bug.
     - Explicit `sort_by` support: `relevance` (RRF), `citations` (`citations_count DESC`), `date` (`year DESC, publication_date DESC`).
  4. **Taste-Vector Personalized Recommendations (`GET /api/v1/papers/recommend`):**
     - Compute user profile vector `u`:
       - If user has bookmarks: `u = normalize(0.7 * mean(bookmark_embeddings) + 0.3 * mean(station_and_tag_embeddings))`
       - Cold-start (no bookmarks yet): `u = normalize(mean(station_and_tag_embeddings))`
     - Query `pgvector` HNSW for top-K nearest neighbors excluding `bookmarks` (and optionally boosting recent/well-cited papers slightly).
     - Return structured explanation citing the actual count of bookmarks and matched domains/tags.
  5. **On-Demand Sync (`POST /api/v1/sync/openalex`):**
     - Runs as a FastAPI `BackgroundTask` tracked in `sync_jobs`, fetching up to `limit` papers for any query/domain, embedding them in-batch, generating local Paper Genomes, inserting citation/co-authorship edges, and generating Station Digest notifications for matching users.
  6. **Offline Evaluation (`ml/evaluate.py`):** Evaluates `Precision@1/5/10`, `Recall@1/5/10`, `NDCG@10`, and search latency on held-out citation references so model changes are quantitatively measured.

---

## ADR-003: Two-Tier Interactive Web Graph Architecture (`Sigma.js` + `Graphology`)

- **Status:** Accepted (Pending Sign-off)
- **Context:** In the May 2025 demo, citation community analysis (11.4k nodes, 59k edges, ForceAtlas2, Louvain Modularity, Giant Component, Degree filters, Homophily) had to be demonstrated externally in desktop Gephi because SVG D3 cannot smoothly render thousands of nodes and the backend `graph.py` returned hardcoded 8-node samples.
- **Decision:** Implement a **two-tier web-native graph architecture** backed by real PostgreSQL graph tables:
  1. **Offline/Refresh Graph Analytics Job (`ml/graph_analytics.py`):**
     - Loads `citation_edges` from Postgres into `networkx` / `python-louvain` (`community_louvain`) or `igraph`.
     - Computes: Louvain modularity communities + global modularity `Q`, Giant Connected Component membership, in/out degree, PageRank, global avg clustering & homophily (share of edges within same community / domain), and 2D ForceAtlas2 coordinates (via `fa2-modified` or deterministic spring/Fruchterman-Reingold fallback if C-extension unavailable on platform).
     - Persists node coordinates and metrics into `paper_graph_layout` and aggregate metrics into a `graph_stats` summary table.
  2. **Tier A — Global Citation Landscape (`/explore`):**
     - Uses **`sigma` (Sigma.js v3 WebGL)** + **`graphology`** on the frontend to render up to 10,000+ nodes & 50,000+ edges at 60 FPS.
     - Served via compact endpoint `GET /api/v1/graph/landscape` (with query params `min_degree`, `giant_component_only`, `domain`, `community_id`, `max_nodes`).
     - Supports community color legend, domain color mode toggle, degree slider, search-to-focus, hover highlight of 1-hop neighbors, and network stats drawer (Modularity, Avg Degree, Homophily, Top Hubs).
  3. **Tier B — Paper Ego-Network & Co-authorship Explorer (`/paper/:id` tabs):**
     - `GET /api/v1/graph/paper/{paper_id}/citations?depth=1|2` queries 1–2 hop incoming/outgoing citation edges from Postgres using recursive CTEs + degree caps (max 80 nodes for instant clarity).
     - `GET /api/v1/graph/paper/{paper_id}/coauthors?depth=1|2` queries authors of the paper and their top co-author collaborators from `coauthorship_edges`.
     - Rendered interactively with `Sigma.js` / Canvas (consistent styling, click-to-open paper, zoom/pan, node centrality tooltips).

---

## ADR-004: Hybrid Dynamic Paper Genome ("Research DNA") Engine

- **Status:** Accepted (Pending Sign-off)
- **Context:** `PaperGenomeViz.tsx` previously rendered identical hardcoded Transformer/NLP/GLUE bars on every paper (even Quantum Computing). Pure LLM extraction for 10,000 papers upfront would be slow and costly; pure static rules lack nuance.
- **Decision:** Implement a **two-layer Hybrid Paper Genome Engine** (`backend/app/services/genome_service.py`) cached in `paper_genomes`:
  1. **Layer 1 — Local Semantic Taxonomy Scorer (`source="local_nlp"`):**
     - Maintains a curated, multi-domain taxonomy YAML/JSON covering all 8 canonical domains across the 4 pillars (**Methodology**, **Applications**, **Evaluation**, **Innovation**) — ~25–30 candidate attributes per pillar with descriptive anchor phrases, pre-embedded once with `all-MiniLM-L6-v2`.
     - For any paper, computes cosine similarity between sentence-level/abstract embeddings (+ concept tags) and taxonomy anchors, selects the **top 4 most relevant attributes per pillar** with calibrated `0.0–1.0` scores, derives each pillar's aggregate score, and constructs a concise, grounded extractive `summary` from the abstract's key sentences + detected methodology/application signals.
     - Runs locally in milliseconds per paper with zero external API keys.
  2. **Layer 2 — Pluggable On-Demand LLM Synthesizer (`source="llm"`):**
     - Clean `GenomeLLMProvider` interface configured via `.env`:
       - `LLM_PROVIDER=gemini` → Google Gemini API (`GEMINI_API_KEY`, default `gemini-2.5-flash`)
       - `LLM_PROVIDER=openai` → OpenAI API (`OPENAI_API_KEY`, default `gpt-4o-mini`)
       - `LLM_PROVIDER=ollama` → Local Ollama OpenAI-compatible endpoint (`OLLAMA_BASE_URL=http://localhost:11434/v1`, e.g. `llama3.2` / `qwen2.5`)
       - `LLM_PROVIDER=none` (default) → Layer 1 only.
     - Endpoint `POST /api/v1/papers/{paper_id}/genome/enhance` prompts the configured provider with structured JSON output validated by Pydantic `PaperGenomeSchema`, upserts into `paper_genomes`, and returns the upgraded genome.
     - Endpoint `GET /api/v1/papers/{paper_id}/genome` always returns immediately from Postgres cache (generating Layer 1 on the fly if missing).

---

## ADR-005: Authentication, Authorization & Security Hardening

- **Status:** Accepted (Pending Sign-off)
- **Context:** Legacy auth suffered from missing `PyJWT` in `requirements.txt`, hardcoded fallback secret keys, wildcard CORS with credentials, IDOR on `GET /api/users/{id}`, broken `Optional[User]` dependencies, non-Context `useAuth` hook causing redundant `/verify` calls, and XSS-exposed tokens in `localStorage`.
- **Decision:**
  1. **Password Hashing:** Use `argon2-cffi` / `pwdlib` (Argon2id — no 72-byte bcrypt limit, modern OWASP recommendation).
  2. **Token Flow:**
     - Short-lived JWT access token (15 min, signed with `PyJWT` HS256; app **refuses to start** in non-dev mode if `JWT_SECRET_KEY` is missing/default, auto-generates dev warning if weak).
     - Rotating opaque refresh token stored hashed (SHA-256) in `refresh_tokens` table and delivered via `HttpOnly; SameSite=Lax` cookie (`POST /api/v1/auth/refresh`, `POST /api/v1/auth/logout`).
     - Frontend holds access token **in memory** inside a single `AuthProvider` React Context and silently calls `/auth/refresh` on app boot.
  3. **Strict Authorization & CORS:**
     - Explicit `CORS_ORIGINS` allowlist (`http://localhost:8080`, `http://localhost:5173`) with `allow_credentials=True`.
     - Replace `/api/users/{user_id}` with `/api/users/me` for self profile, bookmarks, and preferences (eliminating IDOR completely); public researcher profiles (if ever viewed) expose only non-PII fields.
     - Separate `get_current_user` (strict `401`) and `get_optional_user` (`auto_error=False`) dependencies cleanly.
  4. **v1 Researcher Verification without OAuth:**
     - `GET /api/v1/users/me/openalex-author/search?q=...` proxies OpenAlex Authors search; `POST /api/v1/users/me/openalex-author/link` saves `openalex_author_id`, syncs real `h_index`/`cited_by_count`/`works_count`, and fetches authored papers.
     - Reserve `orcid_id` column on `users` for clean **v1.1 ORCID OAuth** rollout.

---

## ADR-006: Repository Restructure, Hybrid/Docker Local Dev & ADLC Quality Gates

- **Status:** Accepted (Pending Sign-off)
- **Context:** Local toolchain audit on this Apple Silicon (`arm64`) macOS host found `git`, `node v26.15.0`, `npm`, `brew`, and `python 3.9.6 / 3.15` (note: Python 3.15 lacks ML wheels for PyTorch/SentenceTransformers), while `docker` and `psql` are not currently installed in standard paths. The repo also has no `.git`, duplicated root vs. `backend/` files, plaintext `.env` secrets, and unrelated Java homework inside `./app/`.
- **Decision:**
  1. **Clean Monorepo Structure (after Git init & cleanup):**
     ```text
     Major_Local/
     ├── .gitignore
     ├── .env.example
     ├── docker-compose.yml          # Full stack (db + backend + frontend)
     ├── docker-compose.dev.yml      # DB-only / hot-reload override
     ├── Makefile                    # Unified commands: dev-db, dev-api, dev-web, ingest, test, lint
     ├── docs/                       # Copy finalized PRD.md & ADRs.md into repo
     ├── backend/
     │   ├── pyproject.toml          # uv / pip deps pinned for Python 3.12 + ruff + pytest
     │   ├── Dockerfile              # python:3.12-slim
     │   ├── alembic.ini
     │   ├── alembic/versions/       # Real schema migrations
     │   ├── app/
     │   │   ├── core/               # config.py, security.py, logging.py
     │   │   ├── db/                 # session.py, models.py
     │   │   ├── schemas/            # Pydantic v2 domain DTOs
     │   │   ├── services/           # search, recommend, graph, genome, openalex, analytics
     │   │   ├── routers/            # /api/v1/*
     │   │   └── main.py
     │   ├── ml/                     # ingest.py, embed.py, graph_analytics.py, evaluate.py, taxonomy.yaml
     │   └── tests/                  # pytest unit + integration tests
     ├── frontend/ (or keep src/ at root for minimal Vite disruption — see note below)
     └── notebooks/                  # Archived reference notebooks (read-only historical record)
     ```
     *(Keeping `package.json`, `vite.config.ts`, `index.html`, and `src/` at repo root avoids breaking existing editor/Vite configs while removing every stray root Python/SQL/Java file.)*
  2. **Python 3.12 Pinning & Dual Runtime Support:**
     - Pin Python `>=3.12,<3.13` via `uv` (`pyproject.toml`) and Docker (`python:3.12-slim`) so PyTorch (with Apple Silicon MPS), `sentence-transformers`, `pgvector`, and `psycopg` install binary wheels smoothly.
     - Support **both** full Docker Compose (`docker compose up --build`) AND hybrid native dev (Postgres/pgvector in Docker or Homebrew `postgresql@16` + `pgvector`, FastAPI in `.venv` via `uv`, Vite via `npm run dev`).
     - *(Phase 0 prerequisite check will verify or guide installing `uv` + either OrbStack/Docker Desktop or Homebrew `postgresql@16` + `pgvector` so nothing blocks local execution.)*
  3. **Canonical REST API Contract Matrix (`/api/v1`):**

| Area | Endpoint | Method | Auth | Purpose |
| :--- | :--- | :---: | :---: | :--- |
| **System** | `/health` | `GET` | Public | DB + `pgvector` + model status |
| **Auth** | `/api/v1/auth/signup` | `POST` | Public | Register user + set refresh cookie |
| | `/api/v1/auth/login` | `POST` | Public | Email/password login + refresh cookie |
| | `/api/v1/auth/refresh` | `POST` | Cookie | Rotate refresh cookie, issue access JWT |
| | `/api/v1/auth/logout` | `POST` | Cookie | Revoke refresh token + clear cookie |
| | `/api/v1/auth/me` | `GET` | Bearer | Current user profile & onboarding state |
| | `/api/v1/auth/onboarding` | `POST` | Bearer | Save Step 1 stations & Step 2 focus tags |
| **Users** | `/api/v1/users/me` | `PUT` | Bearer | Update profile, stations & focus tags |
| | `/api/v1/users/me/bookmarks` | `GET` | Bearer | List user's bookmarked papers |
| | `/api/v1/users/me/papers` | `GET` | Bearer | Authored papers (for linked OpenAlex author) |
| | `/api/v1/users/me/openalex-author/search` | `GET` | Bearer | Search OpenAlex authors to claim |
| | `/api/v1/users/me/openalex-author/link` | `POST` | Bearer | Link OpenAlex Author ID & sync stats/papers |
| **Papers & ML** | `/api/v1/papers` | `GET` | Optional | Hybrid semantic + lexical search, domain/year filters, sorting, pagination |
| | `/api/v1/papers/recommend` | `GET` | Bearer | Taste-vector personalized recommendations (registered BEFORE `/{paper_id}`!) |
| | `/api/v1/papers/trending` | `GET` | Optional | Top high-citation/recent papers from corpus |
| | `/api/v1/papers/stations` | `GET` | Bearer | Personalized Dashboard Research Stations per user domain |
| | `/api/v1/papers/topics` | `GET` | Public | Canonical domains + granular corpus concepts (for Step 2 onboarding & filters) |
| | `/api/v1/papers/{paper_id}` | `GET` | Optional | Paper details + bookmark status (records `view` event if authed) |
| | `/api/v1/papers/{paper_id}/similar` | `GET` | Optional | `pgvector` cosine nearest neighbors + citation overlap |
| | `/api/v1/papers/{paper_id}/bookmark` | `POST` | Bearer | Toggle bookmark (and record event) |
| | `/api/v1/papers/{paper_id}/genome` | `GET` | Optional | Get cached/local Paper Genome |
| | `/api/v1/papers/{paper_id}/genome/enhance` | `POST` | Bearer | On-demand LLM genome synthesis (cached) |
| **Graph** | `/api/v1/graph/landscape` | `GET` | Optional | Global ForceAtlas2 + Louvain citation network + stats (for Sigma.js `/explore`) |
| | `/api/v1/graph/paper/{paper_id}/citations` | `GET` | Optional | 1–2 hop citation ego-network + centrality stats |
| | `/api/v1/graph/paper/{paper_id}/coauthors` | `GET` | Optional | Co-authorship collaboration subgraph |
| **Analytics** | `/api/v1/analytics/topic-trends` | `GET` | Optional | Real domain/topic paper counts & period growth |
| | `/api/v1/analytics/citation-growth` | `GET` | Optional | Real yearly citation & publication totals |
| | `/api/v1/analytics/research-activity` | `GET` | Bearer | Real daily `user_events` (or corpus) activity heatmap |
| **Updates** | `/api/v1/notifications` | `GET` | Bearer | Real DB-backed station digest, trending & citation alerts |
| | `/api/v1/notifications/{id}/read` | `PATCH` | Bearer | Mark one notification read |
| | `/api/v1/notifications/read-all` | `PATCH` | Bearer | Mark all notifications read |
| **Sync** | `/api/v1/sync/openalex` | `POST` | Bearer | Trigger background OpenAlex ingest/embed/graph update |
| | `/api/v1/sync/jobs/{job_id}` | `GET` | Bearer | Poll sync job progress & counts |

  4. **ADLC Quality Gates (Every Phase Must Pass Before Advancing):**
     - `ruff check backend/` = 0 errors
     - `pytest backend/tests` = 100% pass
     - `npx tsc --noEmit` (strict mode) = 0 errors
     - `npm run lint` = 0 errors
     - `npm run build` = clean bundle
     - Browser verification of core end-to-end flows against real backend + Postgres.

---

## Phased ADLC Implementation Plan

| Phase | Goal | Key Deliverables | Exit Gate |
| :--- | :--- | :--- | :--- |
| **Phase 0: Repo Reset & Toolchain** | Clean foundation & environment readiness | `git init`, `.gitignore`, scrub `.env` secrets, delete root backend duplicate & Java homework, save `docs/PRD.md` & `docs/ADRs.md`, `docker-compose.yml` + `Makefile`, verify Python 3.12 (`uv`) + Postgres/`pgvector` | Clean Git tree, Postgres 16 + `pgvector` running locally, clean initial commit |
| **Phase 1: Core Schema & Auth** | Single source of truth DB + hardened auth | SQLAlchemy 2 models + initial Alembic migration, `core/config.py`, Argon2id + PyJWT + HttpOnly refresh cookies, `/api/v1/auth/*` & `/api/v1/users/me*` (incl. OpenAlex Author link), `pytest` auth suite | `alembic upgrade head` passes; all auth/security tests pass |
| **Phase 2: Reproducible ML & OpenAlex Pipeline** | Real multi-domain corpus, vectors, graphs & baseline genomes | `backend/ml/ingest.py` (8 domains from OpenAlex), `embed.py` (`all-MiniLM-L6-v2` → `pgvector` HNSW), `graph_analytics.py` (Louvain + ForceAtlas2 + PageRank + Homophily), `genome_service.py` (Layer 1 local + Layer 2 pluggable LLM), `evaluate.py` | 8-domain real corpus in Postgres, HNSW search <150ms, Louvain layout persisted, offline eval metrics logged |
| **Phase 3: Complete Backend APIs** | Zero-mock FastAPI routers | `/papers` (hybrid RRF search, stations, bookmark taste-vector recs, similar, real PDF URLs), `/genome`, `/graph` (landscape + ego + co-authors), `/analytics` (real SQL trends & activity), `/notifications`, `/sync/openalex` | Full `pytest` unit + integration test suite passing, OpenAPI schema verified |
| **Phase 4: Frontend Refactor & Visualizations** | Strict TS, zero mock fallback, Sigma.js graphs, dynamic Genome | Delete `mockData.ts` & `callWithFallback`; `AuthContext`; strict `tsconfig`; fix all 49 ESLint errors; 2-step real Onboarding; Dashboard Stations + real Analytics + working Research Feed tabs; Search + OpenAlex Sync modal; `/explore` WebGL Sigma.js Global Landscape; Paper Details (Dynamic Genome + "Enhance with AI" + Ego Citation & Co-author Graphs + Similar Papers); real Updates & Profile OpenAlex Author Link | `tsc --noEmit` (strict) 0 errors, `eslint` 0 errors, `vite build` clean, Vitest tests pass |
| **Phase 5: E2E Verification & Packaging** | Ship a rock-solid Dockerized + hybrid research tool | Playwright/browser end-to-end verification across all 4 flagship pillars, final `README.md` quickstart, full Docker Compose smoke check, ML evaluation benchmark summary | All PRD Acceptance Criteria verified with zero mock data |
