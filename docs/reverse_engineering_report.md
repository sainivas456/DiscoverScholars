# Reverse-Engineering & Engineering Audit: DiscoverScholars (`Major_Local`)

## 1. Executive Summary & Overall Verdict

**What this project is:** **DiscoverScholars** is an AI-powered academic research paper discovery platform built around May 2025 (with minor local patches in April 2026). Its goal is to let researchers and general users search academic papers semantically, receive personalized recommendations, inspect a paper's "Research Genome" (methodology/applications/evaluation/innovation breakdown), track topic trends, and explore citation and co-authorship graphs.

**How good is it today?**

| Dimension | Score | Verdict |
| :--- | :---: | :--- |
| **Product Vision & UX Concept** | **7.5 / 10** | Compelling academic discovery concept (semantic search, citation/co-authorship graphs, topic stations, Paper Genome, researcher vs. general personas). |
| **ML & Data Pipeline (Notebooks)** | **6.5 / 10** | Real work was done: ~11.4k–15.4k academic papers harvested from OpenAlex, ArXiv & Semantic Scholar; SentenceTransformers (`all-MiniLM-L6-v2`), KeyBERT, TF-IDF, NetworkX graphs (33k–49k authors), Node2Vec embeddings, FAISS indexing, and offline Precision@K/Recall@K evaluation. Almost none of it is connected to the live app. |
| **Frontend Engineering (`src/`)** | **5.0 / 10** | Clean React/Vite/Tailwind/shadcn UI (scaffolded via Lovable) with D3 visualizations, but heavily mock-driven (~80% of displayed data is hardcoded or falls back silently to `mockData.ts`) with multiple API contract mismatches and 49 ESLint errors. |
| **Backend Engineering (`backend/app/`)** | **3.0 / 10** | FastAPI skeleton with critical runtime bugs (shadowed routes, broken SQL filters, missing ORM columns, missing `PyJWT` dependency), conflicting database schemas, mocked graph/analytics endpoints, security flaws, and **zero automated tests**. |
| **Repo Hygiene & DevOps** | **2.0 / 10** | No Git repository, full backend duplicated at repo root vs. `backend/` with divergent edits, unrelated Java homework committed inside `./app/`, plaintext `.env` credentials, corrupted/duplicate `.pkl` artifacts, no CI/CD or container orchestration. |
| **Overall Readiness** | **4.5 / 10** | **Strong prototype with genuinely salvageable bones, not yet a working integrated system.** Ideal candidate to reset onto a clean ADLC rather than patching ad hoc. |

> [!IMPORTANT]
> The single biggest architectural trap in the current codebase is `callWithFallback` in [api.ts](file:///Users/sainivasgandham/Documents/Major_Local/src/services/api.ts#L277-L284): because almost every frontend hook silently swallows backend 404/401/500 errors and falls back to [mockData.ts](file:///Users/sainivasgandham/Documents/Major_Local/src/services/mockData.ts), the UI *looks* functional while most backend endpoints are either broken, misrouted, or completely disconnected from the ML models.

---

## 2. Reverse-Engineered System Architecture

```mermaid
flowchart LR
    subgraph Notebooks["Offline ML Pipeline (notebooks/)"]
        NB1["Data_Extraction\nOpenAlex + ArXiv + S2\n(11.4k-15.4k papers)"]
        NB2["Feature_Extraction\nKeyBERT + TF-IDF +\nall-MiniLM-L6-v2"]
        NB3["Graph_Construction\nCitation + Co-authorship\n(49.6k authors, 231k edges)"]
        NB4["Graph_Embeddings\nNode2Vec (64-dim)"]
        NB5["Recommendation_Engine\nCosine k-NN + FAISS"]
        NB1 --> NB2 --> NB3 --> NB4
        NB2 --> NB5
    end

    subgraph Artifacts["Serialized Artifacts (backend/models/)"]
        PKL1["clean_papers.pkl (17MB)\npaper_recs_bert.pkl (1MB)\ncitation_graph.gpickle (3MB)\ncoauthorship_graph.gpickle (8MB)\nauthor_embeddings.pkl (12MB)"]
        PKL2["BROKEN / MISSING:\nbert_embeddings.pkl (0 bytes!)\nfaiss_index.bin (missing)\n6x subdirs (100B text stubs)"]
    end

    subgraph Backend["FastAPI Backend (DUPLICATED: ./app vs ./backend/app)"]
        API["FastAPI Routers\nauth | orcid | users\npapers | graph | analytics"]
        SVC["search_service.py\n(SQL ILIKE + only uses\npaper_recs_bert.pkl)"]
        MOCK_BE["Hardcoded / Random Data\n(graph.py, analytics.py,\npaper downloads)"]
        PG[("PostgreSQL\n3 conflicting schemas +\nempty Alembic migration")]
        API --> SVC --> PG
        API --> MOCK_BE
    end

    subgraph Frontend["React + Vite + shadcn/ui (src/)"]
        UI["Pages: Index, Auth, Onboarding,\nTopicSelection, Dashboard, Search,\nPaperDetails, Profile, Notifications"]
        HOOKS["Hooks: useAuth, usePapers,\nuseProfile, useAnalytics,\nuseNotifications"]
        FALLBACK["mockData.ts\n(silent fallback + direct calls)"]
        UI --> HOOKS
        HOOKS -- "Broken routes /\ncasing mismatches" --> API
        HOOKS -- "Silent fallback &\ndirect mock imports" --> FALLBACK
    end

    Notebooks --> Artifacts
    PKL1 -. "Only paper_recs_bert.pkl\nis read at runtime" .-> SVC
```

---

## 3. Component-by-Component Audit

### 3.1 Repository Structure & Hygiene
1. **No version control:** There is no `.git` directory anywhere in `Major_Local`.
2. **Duplicated & diverged backend:** Nearly the entire backend (`app/`, `alembic/`, `models/`, `scripts/`, `db.sql`, `requirements.txt`, `Dockerfile`, `run_backend.py`, etc.) exists **both at the repository root and inside `backend/`**—and both copies were edited independently at different times:
   - [db.sql](file:///Users/sainivasgandham/Documents/Major_Local/db.sql#L20-L26) (root, Apr 2026) added `has_completed_onboarding` / `has_selected_topics`, while [backend/db.sql](file:///Users/sainivasgandham/Documents/Major_Local/backend/db.sql#L11-L28) (May 2025) does not have them.
   - [backend/app/routers/auth.py](file:///Users/sainivasgandham/Documents/Major_Local/backend/app/routers/auth.py#L56-L61) (Apr 2026) has the 72-byte bcrypt truncation patch; [app/routers/auth.py](file:///Users/sainivasgandham/Documents/Major_Local/app/routers/auth.py) does not.
   - [backend/app/routers/papers.py](file:///Users/sainivasgandham/Documents/Major_Local/backend/app/routers/papers.py#L134-L201) has `POST /save-mock-paper`; [app/routers/papers.py](file:///Users/sainivasgandham/Documents/Major_Local/app/routers/papers.py) does not.
   - Root [models/](file:///Users/sainivasgandham/Documents/Major_Local/models) holds tiny 5-paper synthetic pickles generated by [init_model_files.py](file:///Users/sainivasgandham/Documents/Major_Local/init_model_files.py), whereas [backend/models/](file:///Users/sainivasgandham/Documents/Major_Local/backend/models) holds the real multi-megabyte ML artifacts.
   - Worse, [backend/run.sh](file:///Users/sainivasgandham/Documents/Major_Local/backend/run.sh#L13-L14) runs `cd .. && uvicorn backend.app.main:app`, while `main.py` imports `from app.routers import ...`, meaning launching from root silently mixes `./app` with `./backend/app`!
3. **Unrelated coursework mixed into `./app/`:** Java files (`HW3.java`, `HW3.class`, `HW_5/`, `HW_5.zip`, `InvoiceApp/`, `InvoiceApp.zip`) are sitting inside the Python `./app/` package.
4. **Secrets in plaintext files:** Both [.env](file:///Users/sainivasgandham/Documents/Major_Local/.env) and [backend/.env](file:///Users/sainivasgandham/Documents/Major_Local/backend/.env) contain local DB credentials, JWT secret, and a live-looking GitHub OAuth Client ID/Secret with no `.gitignore`.

---

### 3.2 Machine Learning Pipeline & Saved Artifacts (`notebooks/` & `backend/models/`)
**What is genuinely good:**
- [Data_Extraction.ipynb](file:///Users/sainivasgandham/Documents/Major_Local/notebooks/Data_Extraction.ipynb) implements retry/backoff scrapers for **OpenAlex, ArXiv, and Semantic Scholar** across 5 CS/science domains (*machine learning, quantum computing, graph neural networks, computer vision, natural language processing*), collecting **11,430 papers** in the logged run (and **15,369 papers** in the latest saved pickle).
- [Feature_Extraction.ipynb](file:///Users/sainivasgandham/Documents/Major_Local/notebooks/Feature_Extraction.ipynb) runs **KeyBERT** keyword extraction, **5,000-dim TF-IDF**, and **SentenceTransformers (`all-MiniLM-L6-v2`, 384-dim)** embeddings.
- [Graph_Construction.ipynb](file:///Users/sainivasgandham/Documents/Major_Local/notebooks/Graph_Construction.ipynb) and [Graph_Embeddings.ipynb](file:///Users/sainivasgandham/Documents/Major_Local/notebooks/Graph_Embeddings.ipynb) build real directed citation and undirected co-authorship graphs (**33,759–49,608 authors**, **231,804 edges**) and train **64-dim Node2Vec** author embeddings.
- [Recommendation_Engine.ipynb](file:///Users/sainivasgandham/Documents/Major_Local/notebooks/Recommendation_Engine.ipynb) and [API_Integration.ipynb](file:///Users/sainivasgandham/Documents/Major_Local/notebooks/API_Integration.ipynb) build cosine k-NN and a **FAISS** inner-product semantic search index (`faiss_index.bin`) with clean query relevance (`0.887` cosine score on GNN queries).
- [Evaluation_and_Monitoring-Copy1.ipynb](file:///Users/sainivasgandham/Documents/Major_Local/notebooks/Evaluation_and_Monitoring-Copy1.ipynb) evaluates recommendations against real paper reference lists (`Precision@1 = 0.101`, `Precision@5 = 0.066`, `Precision@10 = 0.050`).

**What is broken or disconnected:**
- **Zero-byte embeddings:** `backend/models/bert_embeddings.pkl` is **0 bytes** (`EOFError` on load).
- **Missing FAISS index:** `faiss_index.bin` created in `API_Integration.ipynb` is not present in `models/` or `backend/models/`, and `faiss` / `sentence-transformers` are not in [requirements.txt](file:///Users/sainivasgandham/Documents/Major_Local/backend/requirements.txt).
- **Duplicate/misnamed pickles (verified via MD5):**
  - `bert_nn.pkl` === `paper_recs_bert.pkl` (both are a `dict` of 15,369 recommendation lists, *not* a fitted `NearestNeighbors` model).
  - `clean_papers.pkl` === `paper_df.pkl` (17.5 MB exact duplicate).
  - `tfidf_matrix.pkl` === `tfidf_vectorizer.pkl` (188 KB exact duplicate—one overwrote the other).
- **Fake subdirectory models:** All 6 files under `backend/models/{classification,recommendation,visualization}/*.pkl` (100 bytes each) are plain-text comments (`# This is a placeholder file`), not pickles.
- **Unconnected to backend:** Of ~75 MB of real ML artifacts, the running FastAPI backend **only ever reads `paper_recs_bert.pkl`** inside `find_similar_papers()`. Live search is plain SQL `ILIKE`, recommendations ignore embeddings/Node2Vec, and graph routes return hardcoded lists.
- **Three redundant model loaders:** [model_loader.py](file:///Users/sainivasgandham/Documents/Major_Local/backend/app/services/model_loader.py), unused dead code [data_loader.py](file:///Users/sainivasgandham/Documents/Major_Local/backend/app/services/data_loader.py), and module globals in [search_service.py](file:///Users/sainivasgandham/Documents/Major_Local/backend/app/services/search_service.py#L33-L88) all load pickles independently with mismatched filenames (`papers_df.pkl` vs `paper_df.pkl`, `tfidf_nn.pkl` which doesn't exist).

---

### 3.3 Backend API, Database & Security (`backend/app/`)

#### Critical Functional Bugs
1. **Route shadowing kills `/api/papers/recommend`:** In [papers.py](file:///Users/sainivasgandham/Documents/Major_Local/backend/app/routers/papers.py#L78-L245), `@router.get("/{paper_id}")` (line 78) is registered *before* `@router.get("/recommend")` (line 241). FastAPI matches `/api/papers/recommend` as `paper_id="recommend"` and returns `404`.
2. **Broken "optional" auth on public paper routes:** [papers.py](file:///Users/sainivasgandham/Documents/Major_Local/backend/app/routers/papers.py#L52) declares `current_user: Optional[User] = Depends(get_current_user)`, but `oauth2_scheme` defaults to `auto_error=True`, causing unauthenticated requests to fail with `401`.
3. **Broken multi-topic & recommendation SQL filters:**
   - [search_service.py](file:///Users/sainivasgandham/Documents/Major_Local/backend/app/services/search_service.py#L143-L144) joins topics with `" | "` and runs a single `Paper.topics.ilike("%A% | %B%")`, which searches for the literal pipe substring and returns 0 rows whenever ≥2 topics are chosen.
   - [search_service.py](file:///Users/sainivasgandham/Documents/Major_Local/backend/app/services/search_service.py#L178-L179) chains `.filter()` in a loop over user interests, creating an `AND` across all interests instead of `OR`.
   - `sort_by` in [papers.py](file:///Users/sainivasgandham/Documents/Major_Local/backend/app/routers/papers.py#L48-L67) is accepted and silently ignored.
4. **ORCID auth crashes on execution:** [orcid.py](file:///Users/sainivasgandham/Documents/Major_Local/backend/app/routers/orcid.py#L105-L123) queries and writes `User.orcid_id`, which **does not exist** on the SQLAlchemy [User](file:///Users/sainivasgandham/Documents/Major_Local/backend/app/db/models.py#L12-L33) model. Also mounted at `/api/auth/orcid` with route `/orcid` → `/api/auth/orcid/orcid`.
5. **Broken paper similarity graph endpoint:** [graph.py](file:///Users/sainivasgandham/Documents/Major_Local/backend/app/routers/graph.py#L173) executes `json.loads(paper.title)` on a plain string title (guaranteed `JSONDecodeError` → 500) and passes float `size` to `GraphNode.size: int`.
6. **Three conflicting database schemas + no real migrations:**
   - [database-schema.sql](file:///Users/sainivasgandham/Documents/Major_Local/database-schema.sql) (normalized UUID schema: `users`, `user_profiles`, `oauth_accounts`, `user_topics`, `user_sessions` — completely unused).
   - [db.sql](file:///Users/sainivasgandham/Documents/Major_Local/db.sql) / [backend/db.sql](file:///Users/sainivasgandham/Documents/Major_Local/backend/db.sql) (has `orcid_id`, `github_id`, `updated_at`, lacks `journal`, `doi`, `url`, `pdf_url`, `is_active`, `last_login`, `profile_image`, `notes`).
   - [backend/app/db/models.py](file:///Users/sainivasgandham/Documents/Major_Local/backend/app/db/models.py) (opposite set of columns—lacks `orcid_id`/`updated_at`, adds `doi`/`pdf_url`/`notes`). Running `db.sql` before `Base.metadata.create_all()` leaves missing columns in Postgres.
   - [initial_migration.py](file:///Users/sainivasgandham/Documents/Major_Local/backend/alembic/versions/initial_migration.py#L20-L28) is an empty `pass` stub.
7. **Missing runtime dependency:** [auth.py](file:///Users/sainivasgandham/Documents/Major_Local/backend/app/routers/auth.py#L8) imports `jwt` (PyJWT) and catches `jwt.PyJWTError`, while [requirements.txt](file:///Users/sainivasgandham/Documents/Major_Local/backend/requirements.txt#L7) installs `python-jose` instead of `PyJWT` (and omits `bcrypt`).
8. **Stubbed routers:** All 4 routes in [graph.py](file:///Users/sainivasgandham/Documents/Major_Local/backend/app/routers/graph.py), all 4 routes in [analytics.py](file:///Users/sainivasgandham/Documents/Major_Local/backend/app/routers/analytics.py), and both download routes in [papers.py](file:///Users/sainivasgandham/Documents/Major_Local/backend/app/routers/papers.py#L289) and [users.py](file:///Users/sainivasgandham/Documents/Major_Local/backend/app/routers/users.py#L140) return hardcoded or randomized placeholder responses.

#### Security Findings
> [!WARNING]
> Before any deployment or sharing, address these security defects:
> - **Invalid/insecure CORS:** [main.py](file:///Users/sainivasgandham/Documents/Major_Local/backend/app/main.py#L32-L38) sets `allow_origins=["*"]` with `allow_credentials=True`.
> - **Hardcoded fallback secrets:** Default `JWT_SECRET_KEY='your_secret_key_here'` in [auth.py](file:///Users/sainivasgandham/Documents/Major_Local/backend/app/routers/auth.py#L35) and `postgres:123` in [database.py](file:///Users/sainivasgandham/Documents/Major_Local/backend/app/db/database.py#L14).
> - **IDOR on user profiles:** `GET /api/users/{user_id}` in [users.py](file:///Users/sainivasgandham/Documents/Major_Local/backend/app/routers/users.py#L15-L32) exposes any user's email and full profile to any logged-in user.
> - **Unvalidated DB write endpoint:** `POST /api/papers/save-mock-paper` in [papers.py](file:///Users/sainivasgandham/Documents/Major_Local/backend/app/routers/papers.py#L134-L201) lets any authenticated user insert arbitrary rows into the shared `papers` table.
> - **Auth hygiene gaps:** JWT stored in `localStorage` (XSS-exposed), no refresh tokens, no rate limiting, `User.is_active` never checked, `pickle.load` used for model deserialization.

---

### 3.4 Frontend Engineering & Contract Mismatches (`src/`)

#### Frontend ↔ Backend Contract Drift
| Frontend Call ([api.ts](file:///Users/sainivasgandham/Documents/Major_Local/src/services/api.ts)) | Backend Reality | Impact |
| :--- | :--- | :--- |
| `GET /papers/trending` (L160) | Does not exist (hits `/{paper_id}`) | 404 → silent fallback to mock data |
| `GET /analytics/topics` (L224) | `GET /api/analytics/topic-trends` | 404 (and `useAnalytics.ts` bypasses API entirely) |
| `GET /analytics/citations` (L229) | `GET /api/analytics/citation-growth` | 404 |
| `GET /analytics/activity` (L234) | `GET /api/analytics/research-activity` | 404 |
| `GET /users/{id}/papers` (L253) | Does not exist | 404 → researcher profile falls back to mock |
| `POST /auth/github` (L96) | Does not exist | 404 |
| `bookmarks.data` expected as `string[]` in [usePapers.ts](file:///Users/sainivasgandham/Documents/Major_Local/src/hooks/usePapers.ts#L171-L172) | `GET /api/users/{id}/bookmarks` returns `PaperResponse[]` | `.includes(paperId)` always `false` against real API |
| `profile.userType`, `profile.joinDate` in [useProfile.ts](file:///Users/sainivasgandham/Documents/Major_Local/src/hooks/useProfile.ts#L37) & [Profile.tsx](file:///Users/sainivasgandham/Documents/Major_Local/src/pages/Profile.tsx#L96-L109) | Backend returns snake_case `user_type`, `join_date` | Researcher badge, stats, and papers query break on real API |

#### UI / State Defects & Incomplete Features
- **No Auth Context:** [useAuth.tsx](file:///Users/sainivasgandham/Documents/Major_Local/src/hooks/useAuth.tsx) is a standalone hook rather than a React Context provider; every mounted component creates independent auth state and triggers its own `/api/auth/verify` network request.
- **Auth redirect bug:** [Auth.tsx](file:///Users/sainivasgandham/Documents/Major_Local/src/pages/Auth.tsx#L57-L62) unconditionally navigates authenticated users to `/onboarding`, even if onboarding is already finished.
- **Redundant onboarding:** [Onboarding.tsx](file:///Users/sainivasgandham/Documents/Major_Local/src/pages/Onboarding.tsx) and [TopicSelection.tsx](file:///Users/sainivasgandham/Documents/Major_Local/src/pages/TopicSelection.tsx) prompt the user with the exact same 6 hardcoded topic cards back-to-back, saving short IDs (`ml`, `bio`) that don't match real topic names in the database.
- **Non-functional / static UI widgets:**
  - [Dashboard.tsx](file:///Users/sainivasgandham/Documents/Major_Local/src/pages/Dashboard.tsx) hardcodes all Research Stations, Trending Topics, and fetches `mockApi.getTrendingPapers()` directly.
  - [ResearchFeed.tsx](file:///Users/sainivasgandham/Documents/Major_Local/src/components/dashboard/ResearchFeed.tsx#L29-L35) tabs (`Trending`, `Recent`, `Saved`) and [PapersList.tsx](file:///Users/sainivasgandham/Documents/Major_Local/src/components/profile/PapersList.tsx#L58) filter dropdown (`All`, `Saved`, `Recent`) have no wired filtering logic.
  - [PaperGenomeViz.tsx](file:///Users/sainivasgandham/Documents/Major_Local/src/components/PaperGenomeViz.tsx) accepts **zero props** and renders identical hardcoded Transformer/NLP metrics for every paper.
  - [PaperDetails.tsx](file:///Users/sainivasgandham/Documents/Major_Local/src/pages/PaperDetails.tsx#L225-L234) renders empty placeholder divs for Citation & Collaboration Networks—even though a D3 [CitationNetwork.tsx](file:///Users/sainivasgandham/Documents/Major_Local/src/components/CitationNetwork.tsx) component already exists unused—and fetches "Related Papers" via naive 3-word title search instead of `GET /api/papers/similar/{id}`.
  - Duplicate unused 453-line [ResearchHeatmap.tsx](file:///Users/sainivasgandham/Documents/Major_Local/src/components/ResearchHeatmap.tsx) alongside [dashboard/ResearchHeatmap.tsx](file:///Users/sainivasgandham/Documents/Major_Local/src/components/dashboard/ResearchHeatmap.tsx).
  - [useNotifications.ts](file:///Users/sainivasgandham/Documents/Major_Local/src/hooks/useNotifications.ts) is 100% mocked with no backend model/router.
- **Code quality tooling:** TypeScript passes only because [tsconfig.json](file:///Users/sainivasgandham/Documents/Major_Local/tsconfig.json#L12-L17) disables `strictNullChecks` and `noImplicitAny`. ESLint currently reports **56 problems (49 errors, 7 warnings)**, mostly `@typescript-eslint/no-explicit-any`.

---

## 4. What to Keep vs. Rebuild

| Asset | Decision | Rationale |
| :--- | :--- | :--- |
| **Product concept, routes & shadcn/Tailwind UI** | **Keep & Refactor** | Visual design, routing structure, and UI component library are clean and save weeks of work. |
| **ML pipeline (`Data_Extraction`, `Feature_Extraction`, `Graph_Construction`, `Graph_Embeddings`, `API_Integration`)** | **Keep & Productize** | Real 15k-paper corpus, SentenceTransformers + FAISS semantic search, citation/co-authorship graphs, and Node2Vec are the true differentiators of this project. Promote from notebooks to reproducible Python pipeline scripts + `pgvector` (or FAISS) + safe formats (Parquet/NumPy/JSON instead of pickle). |
| **FastAPI backend (`backend/app/`)** | **Consolidate & Rebuild Core** | Keep FastAPI + SQLAlchemy 2 + Alembic, delete the root `./app` duplicate & Java homework, unify to a single DB schema with real Alembic migrations, fix API contracts, and replace mocked services with real DB/ML queries. |
| **Frontend data layer (`src/services/`, `src/hooks/`)** | **Refactor** | Replace `callWithFallback` masking with explicit API contracts (shared OpenAPI-generated TypeScript types), convert `useAuth` to Context, enable TS strictness, and wire real visualizations (`CitationNetwork`, dynamic Paper Genome, real analytics). |

---

## 5. Proposed ADLC (Agentic Development Life Cycle) Roadmap

```mermaid
flowchart LR
    P0["Phase 0\nRepo Reset &\nProduct Spec"] --> P1["Phase 1\nArchitecture &\nAPI/DB Contracts"]
    P1 --> P2["Phase 2\nData & ML\nPipeline"]
    P2 --> P3["Phase 3\nBackend Core\n& Security"]
    P3 --> P4["Phase 4\nFrontend Wiring\n& Visualizations"]
    P4 --> P5["Phase 5\nTesting, Eval\n& Deployment"]
```

1. **Phase 0 — Discovery, Repo Hygiene & PRD:**
   - Initialize Git + `.gitignore`, remove duplicated root backend & Java homework (`HW3`, `HW_5`, `InvoiceApp`), rotate/scrub `.env` secrets.
   - Define the **PRD & MVP scope** (exact v1 features, user personas, non-goals, acceptance criteria).
2. **Phase 1 — Architecture & Contract Design:**
   - Single canonical PostgreSQL schema (+ `pgvector` for semantic embeddings if desired) managed solely by Alembic migrations.
   - OpenAPI spec defining exact REST endpoints and typed DTOs shared between FastAPI and React.
   - Architecture Decision Records (ADRs) for search/retrieval (FAISS vs. `pgvector`), graph queries (Postgres adjacency/CTE vs. NetworkX in-memory vs. Neo4j), Paper Genome computation (real NLP/LLM extraction vs. keyword/topic taxonomy), and auth (JWT + refresh cookies vs. OAuth/ORCID).
3. **Phase 2 — Reproducible Data & ML Pipeline:**
   - Convert notebooks into clean, runnable CLI pipeline under `ml/` (ingest → clean → embed with `all-MiniLM-L6-v2` → build vector index & graphs → load into DB), regenerate corrupted `bert_embeddings.pkl` / vector index, remove placeholder `.pkl` files.
   - Preserve offline evaluation harness (`Precision@K`, `Recall@K`, NDCG, search latency).
4. **Phase 3 — Backend Implementation & Verification:**
   - Rebuild/fix routers (`auth`, `users`, `papers`, `recommendations`, `graph`, `analytics`, `notifications`), fix security vulnerabilities, add `pytest` unit + integration test suite.
5. **Phase 4 — Frontend Integration & Polish:**
   - Remove silent mock fallbacks, unify `AuthContext`, generate strict TS types from OpenAPI, wire real semantic search, similar papers, personalized stations, interactive D3 citation & collaboration graphs, and real Paper Genome analysis.
   - Fix all ESLint/TS strict-mode errors and add component + Playwright E2E tests.
6. **Phase 5 — Observability, Containerization & Release:**
   - `docker-compose.yml` (Postgres/pgvector + FastAPI + Vite/Nginx), structured logging, health checks, GitHub Actions CI (lint, typecheck, pytest, build).
