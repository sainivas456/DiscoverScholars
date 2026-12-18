# DiscoverScholars — Application Development Life Cycle (ADLC)

| Field | Value |
|---|---|
| Product | DiscoverScholars — AI-powered academic paper discovery and recommendation platform |
| Author / presenter | Sainivas Gandham (video walkthrough, `Video #1`) |
| Document type | Reverse-engineered ADLC: as-built record plus the proper gated life cycle to run the project forward |
| Version | 1.0 — 17 December 2026 |
| Evidence base | Source tree at workspace root (`app/`, `backend/`, `src/`, `notebooks/`, `scripts/`, `models/`), database scripts, and the recorded product walkthrough |
| Status key | **[BUILT]** = seen in code or video · **[PARTIAL]** = built with mock or fallback data · **[DESIGNED]** = written in design docs but not wired · **[MISSING]** = proper ADLC gate with no evidence |

> **How to read this document.** Sections 1–5 record what exists today, with proof. Section 6 is the proper ADLC: for each phase it gives the purpose, the work actually done, the deliverable, and the exit gate that must pass before the next phase starts. Sections 7–14 turn the gaps into a controlled plan. A claim marked **[INFERRED]** is a reconstruction from file names, notebook order, or narration, and is labelled as such.

---

## 1. Executive summary

DiscoverScholars helps researchers, PhD and master's students, and general readers find papers they should read next. A user registers, picks at least three research topics, and then gets a personal feed shaped like music "stations" — one station per topic. Each paper is broken into a **Paper Genome**: its methodology, applications, evaluation, and innovation "DNA", shown as scored bars. Around that core sit citation and co-authorship graphs, trending topics, a research-activity heatmap, citation alerts, bookmarks, and profile interest tags that re-personalise the feed.

The system has four layers:

1. **Offline data and ML pipeline (Jupyter notebooks).** Papers are pulled from OpenAlex and arXiv, cleaned, embedded with BERT and TF-IDF, turned into citation and co-authorship graphs, embedded with Node2Vec, and pre-computed into top-K recommendation tables. The narrator states the corpus is about **11,000–15,000 papers**.
2. **Model artefact store (pickle files).** Embeddings, nearest-neighbour models, graphs, and recommendation tables are saved as `.pkl` / `.gpickle` files under `models/` and `backend/models/`.
3. **Backend API (FastAPI + PostgreSQL).** Auth (password plus ORCID), papers, bookmarks, recommendations, graph, and analytics endpoints serve the app. ML files are loaded lazily or through a singleton `ModelLoader`.
4. **Frontend (React + Vite + TypeScript).** A landing page, auth, onboarding, dashboard, search, paper details, notifications, and profile pages call the API through Axios, with a full mock layer (`src/services/mockData.ts`) as fallback.

**Honest state of the build.** The happy path in the video works end to end: register → pick topics → dashboard → browse a station → search → open a paper → read its Genome → follow a citation alert → save papers → edit profile tags → log out. But several visible features run on mock, random, or hard-coded data (Section 13). The proper ADLC in Section 6 keeps the working path and closes those gaps with gates, so the same demo can become a defensible production release.

---

## 2. Reverse-engineering scope and method

### 2.1 Sources inspected

| Source | What it proved |
|---|---|
| `app/` and `backend/app/` (duplicate FastAPI trees) | Routes, schemas, DB models, services, auth rules |
| `app/main.py` | App wiring, CORS, middleware, startup health and model preload, `/health` |
| `notebooks/*.ipynb` (9 notebooks) | The offline ML pipeline order and outputs |
| `models/`, `backend/models/` | Artefact names, sizes, and which models the backend can load |
| `scripts/data_ingest.py`, `scripts/generate_mock_data.py` | How pickles become database rows; mock-data fallback |
| `database-schema.sql`, `db.sql`, `alembic/` | Intended vs. actual database schema |
| `src/` (pages, components, hooks, services) | Routes, UI states, real-API vs. mock-API use |
| `src/docs/DataArchitecture.md`, `auth-implementation-plan.md`, `README.md` | Design intent; used only where code confirms it |
| Video walkthrough (`Video #1`) | Real user journeys, live data volumes, Gephi graph analysis |

### 2.2 Method

1. Map the tree and read every router, service, schema, and DB model.
2. Read each notebook's cells to rebuild the pipeline order from inputs and outputs, not from file names alone.
3. List every HTTP endpoint from `@router` decorators and match it to the frontend callers in `src/services/api.ts`, `authApi.ts`, and the hooks.
4. Watch the walkthrough and map each visible screen and claim (for example "based on OpenAlex API", "BERT transformers", "FAISS vector database") to the code that does or does not implement it.
5. Mark every mismatch as a finding in Section 13 instead of copying the claim into the design.

### 2.3 Out of scope

Unrelated homework files under `app/InvoiceApp/`, `app/HW_5/`, and `app/HW3.java` are not part of the product and are excluded. `node_modules/` is a build dependency and was not audited.

---

## 3. As-built system architecture

```text
  OpenAlex API ──┐
  arXiv API ─────┤  (1) EXTRACT        notebooks/Data_Extraction.ipynb
                 ▼
        raw_papers.pkl ──► clean / dedupe / standardise
                 │         (2) FEATURES   Feature_Extraction.ipynb
                 │            BERT embeddings · TF-IDF · KeyBERT keywords
                 ├────────► (3) GRAPHS    Graph_Construction.ipynb
                 │            citation_graph.gpickle · coauthorship_graph.gpickle
                 ├────────► (4) GRAPH EMB. Graph_Embeddings.ipynb (Node2Vec)
                 │            author_embeddings.pkl · author_list.pkl
                 ├────────► (5) RECOMMEND  Recommendation_Engine.ipynb
                 │            bert_nn.pkl · paper_recs_bert.pkl (top-K tables)
                 └────────► (6) SEARCH     Seacrh_and_Similarity.ipynb
                              API_Integration.ipynb (FAISS + SentenceTransformer)
                                          │
        models/*.pkl ──► scripts/data_ingest.py ──► PostgreSQL (papers, topics)
                                          │
  React SPA (Vite, port 8080) ──/api proxy──► FastAPI (port 8000)
     src/pages/*                              app/routers/{auth,orcid,users,
     src/hooks/* (React Query)                papers,graph,analytics}.py
     mockData.ts fallback                     app/services/{model_loader,
                                              search_service,data_loader}.py
                                          │
                              Gephi 0.10.1 (offline, manual)
                              citation_graph_annotated.gexf — community
                              detection, modularity, ego networks (video)
```

### 3.1 Technology stack

| Layer | Technology | Evidence |
|---|---|---|
| Frontend | React 18, TypeScript 5.5, Vite 5.4, React Router 6, TanStack React Query 5, Axios, Tailwind CSS 3.4, shadcn/ui (Radix), Recharts, D3 7 | `package.json`, `vite.config.ts`, `src/App.tsx` |
| Backend | Python, FastAPI 0.104, Uvicorn, Pydantic 2.4, SQLAlchemy 2.0, Alembic, python-jose / PyJWT, passlib (bcrypt), Authlib, httpx | `requirements.txt`, `app/main.py` |
| Database | PostgreSQL (`postgresql://…/discoverdb`), connection pool 10 + 20 overflow, `pool_pre_ping` | `app/db/database.py` |
| ML / data | pandas, NumPy, scikit-learn (`NearestNeighbors`, TF-IDF), NetworkX, sentence-transformers, FAISS (notebook only), KeyBERT, PecanPy Node2Vec | `notebooks/`, `requirements.txt` |
| Graph analysis | Gephi 0.10.1, ForceAtlas 2, modularity community detection (offline, manual) | Video: Gephi workspace `citation_graph_annotated` |
| Packaging | `Dockerfile` (python:3.11-slim, Uvicorn on 8000), `run.sh`, `setup_backend.py`, `verify_system.py` | Repo root |

### 3.2 Runtime topology

- Frontend dev server: Vite on **port 8080**, proxying `/api` to `http://localhost:8000` (`vite.config.ts`). The video address bar shows `localhost:8080`.
- Backend: `uvicorn app.main:app --host 0.0.0.0 --port 8000`; Swagger at `/docs`, ReDoc at `/redoc`.
- Startup sequence in `app/main.py`: configure logging → add CORS (`allow_origins=["*"]`) → request-timing middleware → global and validation exception handlers → on startup, check DB health, then preload models through the singleton `ModelLoader` → serve routers under `/api/auth`, `/api/auth/orcid`, `/api/users`, `/api/papers`, `/api/graph`, `/api/analytics`.
- Health contract: `GET /health` returns `healthy` only when the DB is healthy and at least one model is loaded; `degraded` still returns HTTP 200; unhealthy DB returns 500.

---

## 4. Data and ML artefact inventory

The pipeline is file-based. Notebooks write pickles; the backend and ingest script read them. There is no model registry, so the file name plus `MODELS_DIR` is the contract.

| Artefact | Producer | Consumer | State |
|---|---|---|---|
| `raw_papers.pkl` (13 MB, `backend/models/`) | `Data_Extraction.ipynb` | Cleaning step | **[BUILT]** |
| `clean_papers.pkl` / `paper_df.pkl` (17 MB) | Cleaning + `Feature_Extraction.ipynb` | Graphs, recommender, ingest | **[BUILT]** |
| `bert_embeddings.pkl` | BERT encoding of title + abstract | FAISS search, similarity, recommender | **[PARTIAL]** — 0 bytes in `backend/models/`, 31 KB stub in `models/`; `search_service.py` degrades to topic matching |
| `tfidf_matrix.pkl`, `tfidf_vectorizer.pkl`, `tfidf_features.pkl` | TF-IDF vectoriser | Keyword search, TF-IDF recommender | **[BUILT]** |
| `keywords.pkl` | KeyBERT extraction | Paper topics / Genome features **[INFERRED]** | **[BUILT]** |
| `citation_graph.gpickle` (3 MB), `coauthorship_graph.gpickle` (8 MB) | `Graph_Construction.ipynb` | Gephi export, graph endpoints (intended) | **[BUILT]** offline; API serves sample data instead |
| `author_embeddings.pkl` (12 MB), `author_list.pkl` | Node2Vec (`Graph_Embeddings.ipynb`) | Author similarity **[INFERRED]** | **[BUILT]** offline; no live endpoint reads it |
| `bert_nn.pkl`, `paper_recs_bert.pkl`, `paper_id_to_index.pkl` | `Recommendation_Engine.ipynb` (sklearn `NearestNeighbors`, top-K tables) | `search_service.find_similar_papers()` | **[BUILT]** — primary path, with DB topic fallback |
| `classification/topic_classifier.pkl`, `researcher_relevance.pkl` | Not traceable to a committed notebook **[INFERRED]** | Named in `models/README.md` only | **[DESIGNED]** |
| `recommendation/collaborative_filtering.pkl`, `content_based.pkl` | Not traceable to a committed notebook **[INFERRED]** | Named in `models/README.md` only | **[DESIGNED]** |
| `citation_graph_annotated.gexf` | `Model_Visualization.ipynb` (adds `year`, `degree` node attributes) | Gephi 0.10.1 analysis in the video | **[BUILT]** offline, manual |

**Corpus scale.** The narrator gives 11,000–15,000 papers in the live feed. The Gephi view in the video shows a directed citation graph with **39,053 edges** and modularity classes 1089 (15.91%), 513 (14.92%), 2388 (12.59%), and 1909 (10.53%), with Statistics panel entries for modularity **0.674**, giant component, degree range, average path length, and clustering. Treat those as the recorded analysis run, not as a reproducible metric, until the notebook exports them to a file (Section 6, Phase 4 gate).

**Storage reality vs. design.** `src/docs/DataArchitecture.md` describes a relational DB plus a vector DB, a graph DB, and a document store. The build uses **one** PostgreSQL database plus pickle files. FAISS exists only inside `API_Integration.ipynb`; NetworkX graphs live on disk, not in a graph database. The ADLC below records the design as target architecture and the pickles-plus-Postgres as the as-built baseline.

---

## 5. User journeys (video walkthrough mapped to code)

| # | Journey in the video | Frontend | Backend / data | State |
|---|---|---|---|---|
| J1 | Landing: "Discover the Future of Research", Paper Genome / Interactive Exploration / Future Predictions cards, Get Started | `src/pages/Index.tsx` | None (static) | **[BUILT]** |
| J2 | Sign up as `test11`: name, email, strong-password meter (8+ chars, upper, lower, number, special), Account Type General vs. Researcher; "Registration successful" toast | `src/pages/Auth.tsx`, `useAuth.tsx` | `POST /api/auth/signup`; `validate_password()` in `app/routers/auth.py` enforces the same five rules; bcrypt hash; JWT returned | **[BUILT]** |
| J3 | Onboarding: Welcome → pick topics (Machine Learning, Quantum Computing, Bioinformatics chosen) → at least 3 required before Continue enables | `src/pages/Onboarding.tsx`, `TopicSelection.tsx` | `POST /api/auth/onboarding` stores `interests` JSON and onboarding flags | **[BUILT]** |
| J4 | Dashboard "Your Research Stations": one station per chosen topic, 3 papers each, Browse buttons; Research Activity heatmap (Week/Month/Year); Trending Topics (ML 1250 +15%, Quantum 850 +25%, Climate 720 +10%, Bioinformatics 680 +18%); Research Feed tabs Trending / Recent / Saved | `src/pages/Dashboard.tsx`, `components/dashboard/*`, `ResearchHeatmap.tsx`, `TrendingTopics.tsx` | Papers via `usePapers` → `mockApi` first with API fallback; analytics via `useAnalytics` → mock; narrator attributes trending data to the OpenAlex API | **[PARTIAL]** — layout and flow real, numbers largely mock |
| J5 | Browse a station → Search page: 20 results, topic radio filters, year slider 2000–2025, text search, Read More | `src/pages/Search.tsx` | `GET /api/papers?query&topic&year_from&year_to&sort_by` → `search_papers()` does `ILIKE` on title/abstract/topics, sorted by citations | **[BUILT]** with mock fallback |
| J6 | Paper details: abstract, topic chips, Save and PDF buttons, Paper Genome tabs (Paper Genome / Citation Network / Collaboration Network), DNA bars — Methodology 89% (Deep Learning 95%, Transformer Models 92%, Self-Attention 88%, Fine-tuning 76%), Applications 72%, Evaluation 81%, Innovation 77% — Genome Summary, Related Papers | `src/pages/PaperDetails.tsx`, `PaperGenomeViz.tsx`, `CitationNetwork.tsx` (D3 force layout) | `GET /api/papers/{id}`, `GET /api/papers/similar/{id}`; Genome bars and summary are client-side data today — no genome endpoint exists | **[PARTIAL]** |
| J7 | Notifications: Research Updates with Citation Alerts ("cited in a new publication… Total citations: 156") and Trending Paper Alerts ("+28% more citations this week"), filters All / Citations / Trending Papers, Mark as read, View Paper | `src/pages/Notifications.tsx`, `useNotifications.ts` | No notifications router exists; `mockNotificationApi` supplies all data. Narrator attributes alerts to OpenAlex | **[PARTIAL]** — UI built, source is mock |
| J8 | Profile: tags saved from onboarding (`ml, neuro, climate`), Saved Papers list, Edit Profile adds `ai` tag → "Profile refreshed" → feed re-personalises; bookmark from feed → "Paper added to bookmarks" → papers appear under Saved Papers | `src/pages/Profile.tsx`, `components/profile/*`, `useProfile.ts` | `GET/PUT /api/users/{user_id}`, `GET /api/users/{user_id}/bookmarks`, `POST /api/papers/{paper_id}/bookmark` | **[BUILT]** |
| J9 | Logout → back to landing with "Logged out" toast | `useAuth.tsx` clears `auth_token`, `user_id`, flags from `localStorage` | Stateless JWT; no server logout endpoint | **[BUILT]** |
| J10 | Offline graph science: Gephi citation graph coloured by modularity class, ForceAtlas 2, giant-component and degree-range filters, modularity and statistical inference, homophily and ego-network discussion | Gephi 0.10.1 (desktop, not in repo) | `citation_graph_annotated.gexf` from `Model_Visualization.ipynb` | **[BUILT]** offline, manual, not reproducible from repo alone |

**Access control that the journeys depend on.** `ProtectedRoute` gates `/onboarding` (no flags required), `/topic-selection` (onboarding required), and `/dashboard`, `/paper/:id`, `/search`, `/profile`, `/notifications` (both flags required). The backend repeats the check with `get_current_user` (JWT `sub` → user row) and per-route ownership checks (a user may edit or read bookmarks only for their own ID, HTTP 403 otherwise).

---


## 6. The proper ADLC (gated life cycle)

The project was built in the order below, but without written gates. This section keeps the same order and adds the gate that makes each phase repeatable. **Rule: a phase starts only when the previous gate passes, and every gate produces a file in the repo.** Time boxes are for a small team (1–3 people) and scale with team size.

```text
P0 Initiation ─► P1 Requirements ─► P2 Design ─► P3 Data & ML ─► P4 Backend
      ▲                                                              │
      │                                                              ▼
P9 Retire ◄─ P8 Operate & Improve ◄─ P7 Release ◄─ P6 Verify ◄─ P5 Frontend
```

### Phase 0 — Initiation and feasibility

- **Purpose.** Prove the problem is real and the data exists before any model is trained.
- **As built [INFERRED].** The narrator frames the problem from personal experience: starting a research paper is hard because you cannot see what is relevant to your topic. The fix is a recommender that reads a paper's "genome structure" and suggests the next papers to read.
- **Key questions.** Can OpenAlex / arXiv supply title, abstract, authors, year, citations, topics, and references at 10k+ scale? Can BERT embeddings separate topics well enough to form stations? Is a web app the right surface?
- **Deliverables.** One-page problem brief; data-source licence and rate-limit note (OpenAlex and arXiv terms); corpus feasibility spike (one extraction run saved as `raw_papers.pkl` with row count logged).
- **Exit gate G0.** Brief signed off; a sample extraction of at least 1,000 papers with references succeeds; decision recorded: web app, BERT + TF-IDF, citation graph.

### Phase 1 — Requirements analysis

- **Purpose.** Turn the idea into testable requirements with IDs. Every later test traces to one ID (Section 7).
- **As built.** Requirements live implicitly in the UI and in `auth-implementation-plan.md` (phased auth: password first, then ORCID and GitHub OAuth, then hardening). The video adds rules the code enforces: at least three topics before Continue; a password needs length, upper, lower, number, and special character; a Researcher account differs from a General account.
- **Functional scope (as built).** FR-AUTH (register, login, verify, ORCID), FR-ONB (onboarding and topic selection), FR-DASH (stations, feed, heatmap, trending), FR-SEARCH (text, topic, year, sort), FR-PAPER (details, Genome, related, bookmark, download stub), FR-PROFILE (view, edit tags, saved papers), FR-NOTIF (citation and trending alerts), FR-GRAPH (citation, collaboration, topic-cluster views).
- **Non-functional scope.** See Section 10. The binding ones today are startup model preload, `/health` semantics, and password policy.
- **Deliverables.** Requirements register with IDs and acceptance criteria; user-journey map (Section 5); glossary (Paper Genome, Station, Genome DNA bar).
- **Exit gate G1.** Every journey J1–J10 maps to at least one requirement; every requirement has an acceptance test idea; open questions logged (for example: is ORCID verification required for the Researcher badge?).

### Phase 2 — System and data design

- **Purpose.** Fix the architecture, contracts, and schemas so frontend, backend, and notebooks can be built in parallel.
- **As built.** `src/docs/DataArchitecture.md` defines six entities (Users, Papers, Citation Networks, Co-authorship Graphs, Topic Models, User Interactions) and a four-store target (relational, vector, graph, document). The implemented contract is narrower: PostgreSQL tables `users`, `papers`, `bookmarks`, `topics` (`app/db/models.py`), Pydantic schemas in `app/schemas.py`, and pickle artefacts (Section 4). API prefixes are fixed in `app/main.py`.
- **Design decisions to record.** (1) Pre-compute recommendations offline into `paper_recs_bert.pkl`; the API never trains at request time. (2) Keep authors, topics, and interests as JSON strings in text columns for the prototype; normalise later. (3) JWT bearer tokens in `localStorage`, 30-minute expiry (`ACCESS_TOKEN_EXPIRE_MINUTES`). (4) Frontend falls back to `mockData.ts` so UI work never blocks on the backend.
- **Deliverables.** Architecture diagram (Section 3); ER diagram from `db.sql`; API contract (Section 8); artefact contract (Section 4); target-vs-baseline note for the vector and graph stores.
- **Exit gate G2.** Schema migration runs clean (`alembic/versions/initial_migration.py`); every endpoint in Section 8 has a request and response schema; every artefact has one producer and named consumers.

### Phase 3 — Data and ML development (offline pipeline)

- **Purpose.** Build the corpus and models as a repeatable pipeline, not as one-off notebook runs.
- **As built — the nine-notebook chain.**

  | Step | Notebook | Input → Output | Method |
  |---|---|---|---|
  | 1 | `Data_Extraction.ipynb` | OpenAlex + arXiv APIs → `raw_papers.pkl` | `requests`, `arxiv`, `feedparser`, tqdm; narrator confirms OpenAlex as the trending and citation source |
  | 2 | Cleaning (inside extraction / feature notebooks) | `raw_papers.pkl` → `clean_papers.pkl` | Dedupe, metadata standardisation **[INFERRED from DataArchitecture pipeline]** |
  | 3 | `Feature_Extraction.ipynb` | Clean text → `bert_embeddings.pkl`, `tfidf_matrix.pkl`, `keywords.pkl` | BERT transformers, TF-IDF, KeyBERT (`pip install keybert sentence-transformers`) |
  | 4 | `Graph_Construction.ipynb` | `clean_papers.pkl` → `citation_graph.gpickle`, `coauthorship_graph.gpickle` | NetworkX directed citation graph (paper → references) and author ↔ author graph |
  | 5 | `Graph_Embeddings.ipynb` | Co-authorship graph → `author_embeddings.pkl`, `author_list.pkl` | Node2Vec via PecanPy |
  | 6 | `Recommendation_Engine.ipynb` | Embeddings → `bert_nn.pkl`, `paper_recs_bert.pkl` | sklearn `NearestNeighbors` on BERT vectors; optional TF-IDF twin; top-K lookup tables |
  | 7 | `Seacrh_and_Similarity.ipynb` | Embeddings → `bert_nn.pkl` / `tfidf_nn.pkl`, `paper_id_to_index.pkl` | Nearest-neighbour indices for paper-to-paper similarity |
  | 8 | `API_Integration.ipynb` | Embeddings → FAISS index (in-notebook only) | `faiss-cpu` + sentence-transformers; free-text query is embedded and matched |
  | 9 | `Model_Visualization.ipynb` | Graphs → `citation_graph_annotated.gexf` | Adds `year` and `degree` node attributes for Gephi |
  | — | `Evaluation_and_Monitoring-Copy1.ipynb` | Held-out references → Precision@K and Recall@K; live API → latency plots | References used as a proxy for relevance; `requests` timing against `http://localhost:8000` |

- **Then:** `scripts/data_ingest.py` loads `clean_papers.pkl` into PostgreSQL (and skips work if papers already exist); `scripts/generate_mock_data.py` creates 100 papers, 20 topics, and 5 users when real data is absent.
- **Proper controls.** Pin notebook dependencies; set and log random seeds; write a `models/manifest.json` on every run with corpus row count, embedding dimension, graph node and edge counts, K value, and Precision@K / Recall@K; never let a 0-byte artefact pass the gate.
- **Exit gate G3.** One clean run from raw extraction to `data_ingest.py` with no manual steps; manifest committed; evaluation notebook reports Precision@K and Recall@K above the agreed baseline; Gephi statistics (modularity, components, path length) exported to a file, not only seen on screen.

### Phase 4 — Backend development

- **Purpose.** Serve the artefacts and user data through a secure, documented API.
- **As built.** FastAPI app in `app/main.py` with six routers (Section 8), Pydantic schemas in `app/schemas.py`, SQLAlchemy models in `app/db/models.py`, health and retry logic in `app/db/manager.py` (`init_database` retries 5 times; `check_database_health` checks the four tables), singleton `ModelLoader` with a one-hour cache in `app/services/model_loader.py`, and lazy pickle loading plus DB fallbacks in `app/services/search_service.py`. Auth uses bcrypt hashing, a five-rule password validator, JWT creation and decode in `app/routers/auth.py`, and an ORCID code-exchange flow in `app/routers/orcid.py` (sandbox or production base URL from `ORCID_SANDBOX`).
- **Build order that the code implies.** DB and models → auth and user routers → papers and search service → recommendations → graph and analytics → ORCID → middleware, exception handlers, and `/health`.
- **Exit gate G4.** `python setup_backend.py` (or `create_tables.py` plus `data_ingest.py`) builds a fresh database; `GET /health` returns healthy; every Section 8 endpoint answers its schema on the seeded data; 401, 403, 404, and 422 paths return the documented bodies.

### Phase 5 — Frontend development

- **Purpose.** Deliver journeys J1–J9 as a responsive single-page app that works against the real API and degrades to mock data.
- **As built.** React Router map in `src/App.tsx` (public `/`, `/auth`, `/auth/:provider`; gated `/onboarding`, `/topic-selection`, `/dashboard`, `/paper/:id`, `/search`, `/profile`, `/notifications`). State and cache use React Query (`staleTime` 60 s, one retry). All network code sits behind `src/services/api.ts` (Axios with auth and 401 interceptors), `authApi.ts`, and hooks `useAuth`, `usePapers`, `useProfile`, `useAnalytics`, `useNotifications`. Every hook calls `mockApi` from `src/services/mockData.ts` first or as fallback, and `callWithFallback` wraps paper loading — this is why the demo never shows an empty screen.
- **Component inventory.** Dashboard: `ResearchFeed`, `ResearchStations`, `ResearchHeatmap` (453 lines), `VisualizationGrid`. Paper: `PaperGenomeViz`, `CitationNetwork` (D3 force simulation with drag). Shared: `Header`, `TopicStation`, `TrendingTopics`, `ResearchCard`, `ProtectedRoute`, plus the full shadcn/ui set under `src/components/ui/`.
- **Exit gate G5.** Every route renders against the real API with mock fallback disabled in a test profile; the J2 password meter and the server validator agree on all five rules; the three-topic rule blocks Continue in both onboarding screens; no route is reachable while logged out.

### Phase 6 — Integration and system testing

- **Purpose.** Prove the layers agree: notebook artefact → database → API → UI.
- **As built.** Integration is manual: `verify_system.py` checks Python version, dependencies, DB connection, model files, and core API calls; the video is the system test — one continuous run through J1–J10 plus the Gephi analysis. Vite proxies `/api` so the same build works in dev without CORS changes.
- **Known integration seams to test first.** Section 13 lists the endpoint-name mismatches between `api.ts` and the routers (for example the frontend asks for `/analytics/topics` while the backend serves `/analytics/topic-trends`). Each seam gets one contract test.
- **Exit gate G6.** `verify_system.py` passes on a clean machine; one automated contract test per endpoint in Section 8; the full J1–J10 run passes with mock fallback disabled and then again with the backend stopped (mock mode) with no crash.

### Phase 7 — Deployment and release

- **Purpose.** Ship the same artefact that passed G6, with a rollback path.
- **As built.** Backend container: `Dockerfile` (python:3.11-slim, PostgreSQL client, `uvicorn app.main:app` on 8000). Local run: `run.sh` creates tables then starts Uvicorn; frontend runs with `npm run dev` (Vite, 8080) and builds with `npm run build`. Configuration comes from `.env`: `DATABASE_URL`, `JWT_SECRET_KEY`, `ALGORITHM`, `ACCESS_TOKEN_EXPIRE_MINUTES`, `MODELS_DIR`, `VITE_API_URL`, ORCID client credentials.
- **Release checklist (proper).** Freeze `requirements.txt` and `package.json` versions; run Alembic migration; load the G3 manifest artefacts; set `allow_origins` to the real frontend origin (today it is `["*"]`); set a non-default `JWT_SECRET_KEY`; smoke-test `/health`, signup, login, and one recommendation; tag the release.
- **Exit gate G7.** Clean-environment deploy from the tag succeeds; smoke tests pass; rollback is one step (previous tag plus previous manifest).

### Phase 8 — Operation, evaluation, and maintenance

- **Purpose.** Keep recommendations fresh and measurably good after release.
- **As built.** Request-timing middleware logs method, path, status, and seconds for every call and sets `X-Process-Time`. `Evaluation_and_Monitoring-Copy1.ipynb` measures Precision@K and Recall@K (references as relevance proxy) and plots API latency and error rates. The narrator's operating idea is a living feed: new papers and citation changes from OpenAlex update stations, trending topics, and alerts.
- **Proper cadence.** Re-run Phase 3 on a schedule (weekly or per corpus growth threshold); compare the new manifest metrics with the last release and block promotion if Precision@K drops; watch `/health`, 5xx rate, and p95 latency; rotate `JWT_SECRET_KEY` and review ORCID sandbox vs. production settings.
- **Exit gate G8 (per cycle).** New manifest reviewed; metric regression check passed; changelog entry written; old artefacts kept for one rollback cycle.

### Phase 9 — Retirement and archival

- **Purpose.** End the service without losing the science.
- **Proper steps.** Export users, papers, bookmarks, and topics from PostgreSQL; archive the final `models/manifest.json`, the annotated GEXF, and the evaluation results; revoke ORCID and GitHub client secrets; keep this ADLC and the notebooks as the reproducibility record.
- **Exit gate G9.** Archive verified by restoring the database and loading one model artefact on a clean machine.


---

## 7. Requirement traceability matrix

| Req. ID | Requirement (acceptance in plain words) | Built by | Served by | Shown in video | Gate |
|---|---|---|---|---|---|
| FR-AUTH-01 | Register with name, email, password, account type; duplicate email rejected; weak password rejected with reasons | `app/routers/auth.py:signup`, `validate_password()` | `POST /api/auth/signup` | J2: strong meter turns "Very Strong", success toast | G4, G5 |
| FR-AUTH-02 | Login returns a JWT; bad credentials return 401 | `auth.py:login`, `create_access_token()` | `POST /api/auth/login` (form fields `username`, `password`) | J2 sign-in screen | G4 |
| FR-AUTH-03 | Token verify returns onboarding and topic flags so the UI can route the user | `auth.py:verify_token`, `get_current_user()` | `GET /api/auth/verify` | Silent on every app load (`useAuth`) | G4, G6 |
| FR-AUTH-04 | ORCID code exchange creates or finds the researcher and returns a JWT | `app/routers/orcid.py:orcid_login_code` | `POST /api/auth/orcid/orcid`, `POST /api/auth/orcid` (alias in `auth.py`) | Not shown; code present | G4 — blocked by Finding F1 |
| FR-ONB-01 | New user must pick at least three topics; choices are saved as interests | `Onboarding.tsx`, `TopicSelection.tsx` | `POST /api/auth/onboarding` | J3: Continue stays disabled until three picks | G5 |
| FR-DASH-01 | Dashboard shows one station per interest, with papers from that topic | `Dashboard.tsx`, `ResearchStations.tsx` | `GET /api/papers?topic=…`; `GET /api/papers/recommend` | J4: ML, Quantum, Bioinformatics stations | G6 |
| FR-DASH-02 | Trending topics show paper counts and trend percentages | `TrendingTopics.tsx`, `useAnalytics.ts` | `GET /api/analytics/topic-trends`; `GET /api/papers/trending/topics` | J4: ML 1250 +15% and peers | G6 — mock today (F4) |
| FR-DASH-03 | Research activity heatmap switches Week / Month / Year | `ResearchHeatmap.tsx` | `GET /api/analytics/research-activity` | J4: heatmap toggles in the video | G6 — random data today (F4) |
| FR-SEARCH-01 | Search by text, topic, and year range; sorted results; 20 per page in the UI | `Search.tsx`, `usePapers.ts` | `GET /api/papers` → `search_papers()` | J5: filters, 2000–2025 slider, 20 results | G4, G5 |
| FR-PAPER-01 | Paper page shows abstract, topics, save, PDF, and related papers | `PaperDetails.tsx` | `GET /api/papers/{id}`, `GET /api/papers/similar/{id}` | J6 | G6 |
| FR-PAPER-02 | Paper Genome shows Methodology, Applications, Evaluation, and Innovation scores with sub-bars and a summary | `PaperGenomeViz.tsx` (static categories) | No endpoint — needs a new `GET /api/papers/{id}/genome` | J6: 89 / 72 / 81 / 77 scores | G2 — designed, not built (F5) |
| FR-PAPER-03 | Bookmark toggles and persists; saved papers list under Profile | `papers.py:toggle_bookmark`, `users.py:get_user_bookmarks` | `POST /api/papers/{paper_id}/bookmark`, `GET /api/users/{user_id}/bookmarks` | J8: "Paper added to bookmarks" toast | G4 |
| FR-PROFILE-01 | User can edit name, title, institution, and interest tags; new tags change the feed | `Profile.tsx`, `EditProfileDialog.tsx` | `PUT /api/users/{user_id}` | J8: adding `ai` refreshes the profile | G4 — blocked in part by F2 |
| FR-NOTIF-01 | Citation and trending alerts can be listed, filtered, marked read, and opened | `Notifications.tsx`, `useNotifications.ts` | No endpoint — needs a notifications router | J7 | G2 — UI only (F6) |
| FR-GRAPH-01 | Citation, collaboration, and topic-cluster graphs return nodes and links for D3 rendering | `app/routers/graph.py`, `CitationNetwork.tsx` | `GET /api/graph/citation-network`, `/author-collaboration`, `/topic-clusters`, `/paper-similarity/{id}` | J6 tabs; J10 in Gephi | G4 — sample data today (F3) |
| NFR-SEC-01 | Passwords are bcrypt-hashed; JWT expires in 30 minutes; own-data checks return 403 | `auth.py`, `users.py` ownership checks | All protected routes | J2, J8 | G4 |
| NFR-OPS-01 | `/health` reports DB and model status; degraded still answers 200 | `app/main.py:health_check`, `manager.py` | `GET /health`, `GET /` | Not shown; startup logs in VS Code terminal | G4, G7 |

---

## 8. API contract inventory (as built)

Base URL in development: `http://localhost:8000`, all product routes under `/api`. Interactive docs: `/docs` and `/redoc`.

### 8.1 Authentication and ORCID — `app/routers/auth.py`, `app/routers/orcid.py`

| Method and path | Auth | Success | Main errors |
|---|---|---|---|
| `POST /api/auth/signup` | Public | `Token {access_token, token_type, user_id}` | 400 duplicate email; 400 weak password with per-rule errors |
| `POST /api/auth/login` | Public, form-encoded | `Token` | 401 bad credentials |
| `GET /api/auth/verify` | Bearer | `TokenVerify {isValid, userId, has_completed_onboarding, has_selected_topics, user_type}` | 401 |
| `GET /api/auth/user` | Bearer | `UserResponse` | 401 |
| `POST /api/auth/onboarding` | Bearer | `UserResponse` | 404 user missing |
| `POST /api/auth/orcid/orcid` | Public, JSON `{code, redirect_uri}` | `Token` plus `is_new_user` | 400 missing code; 400 ORCID errors; 500 on failure |
| `GET /api/auth/orcid/orcid/verify?orcid_id=` | Public | `{is_verified, publications_count, verification_date}` | 500 on ORCID failure |

### 8.2 Papers — `app/routers/papers.py`

| Method and path | Auth | Notes |
|---|---|---|
| `GET /api/papers?query&topic&year_from&year_to&sort_by&limit&offset` | Bearer (required by `get_current_user` dependency today) | `search_papers()`; limit max 100; sorted by citations |
| `GET /api/papers/{paper_id}` | Bearer | 404 when missing |
| `POST /api/papers/{paper_id}/bookmark` | Bearer | Toggle; returns `{isBookmarked}` |
| `GET /api/papers/similar/{paper_id}` | Bearer | `find_similar_papers()`: pre-computed table first, topic fallback |
| `GET /api/papers/trending/topics?timeframe=week\|month\|year` | Public | `get_trending_topics()` counts topics in stored papers |
| `GET /api/papers/recommend` | Bearer | Interest match on topics, excludes bookmarks, tops up with most-cited |
| `POST /api/papers/{paper_id}/download` | Bearer | Stub: returns a mock `download_url` and filename; no file is served |

Route-order note: `/similar/{paper_id}`, `/trending/topics`, and `/recommend` are declared after `/{paper_id}`. FastAPI matches in declaration order per path shape, so keep literal segments declared before parameterised ones when this router changes.

### 8.3 Users — `app/routers/users.py`

| Method and path | Auth | Notes |
|---|---|---|
| `GET /api/users/{user_id}` | Bearer | Any signed-in user may view a profile |
| `PUT /api/users/{user_id}` | Bearer, owner only | 403 for another user; updates name, title, institution, interests |
| `GET /api/users/{user_id}/bookmarks` | Bearer, owner only | 403 for another user |
| `POST /api/users/{user_id}/papers/{paper_id}/download` | Bearer, owner only | Stub download URL (duplicates the papers stub) |

### 8.4 Graph and analytics — `app/routers/graph.py`, `app/routers/analytics.py`

| Method and path | Auth | Notes |
|---|---|---|
| `GET /api/graph/citation-network?paper_id&depth=1..3` | Public | Sample nodes and links today (F3) |
| `GET /api/graph/author-collaboration?author_name` | Public | Sample data today |
| `GET /api/graph/topic-clusters` | Public | Sample data today |
| `GET /api/graph/paper-similarity/{paper_id}?limit=5..50` | Public | 404 when the paper is missing; then sample neighbours |
| `GET /api/analytics/topic-trends?timeframe=week\|month\|quarter\|year` | Public | Real topic names, random trend series (F4) |
| `GET /api/analytics/citation-growth` | Public | Fixed base values by year |
| `GET /api/analytics/research-activity?timeframe` | Public | Random daily series with a weekend dip |
| `GET /api/analytics/status` | Public | Static feature list |
| `GET /health`, `GET /` | Public | See Section 3.2 |

### 8.5 Schemas (`app/schemas.py`)

`UserCreate`, `UserResponse`, `UserUpdateRequest`, `Token`, `TokenVerify`, `OnboardingUpdate`, `PaperFilters`, `PaperResponse`, `SimilarPapersResponse`, `BookmarkResponse`, `RecommendationResponse`, `GraphNode`, `GraphLink`, `GraphData`, `TopicTrend`, `CitationGrowth` (a `RootModel` of year → count), `ResearchActivity`, `ResearchActivityData`, and the `TimeRange` enum (`week`, `month`, `quarter`, `year`).

---

## 9. Data model (as built)

### 9.1 Live ORM model — `app/db/models.py`

| Table | Key fields | Notes |
|---|---|---|
| `users` | `id` (UUID string PK), `email` unique, `name`, `hashed_password` (nullable for OAuth), `title`, `institution`, `user_type`, `interests` (JSON string), `is_active`, `has_completed_onboarding`, `has_selected_topics`, `created_at`, `last_login`, `profile_image`, `join_date`, `stats` (JSON string) | One row per account; researcher stats start at `{citations: 0, papers: 0, hIndex: 0}` |
| `papers` | `id` (string PK, source ID), `title`, `abstract`, `authors` (JSON string), `year`, `citations`, `topics` (JSON string), `journal`, `doi`, `url`, `pdf_url`, timestamps | Indexed on title, year, DOI |
| `bookmarks` | `id` (int PK), `user_id` FK, `paper_id` FK, `created_at`, `notes` | Join table for saved papers |
| `topics` | `id` (int PK), `name` unique, `description`, `parent_id` (self FK), `popularity_score`, `paper_count`, `monthly_trend`, `yearly_trend` (JSON strings) | Supports a topic hierarchy that the UI does not yet use |

### 9.2 SQL baselines (design history)

- `db.sql` is the closest SQL twin of the ORM: `users` with `github_id` and `orcid_id`, `papers`, `bookmarks`, `topics`, indexes, and `updated_at` triggers.
- `database-schema.sql` is the earlier auth-only design: `users`, `user_profiles`, `oauth_accounts`, `user_topics`, `user_sessions`. It is **not** created by the current code. Keep it as history; do not run both baselines on one database.
- Alembic holds one `initial_migration.py` under `alembic/versions/` (duplicated under `backend/`). The ORM in `app/db/models.py` plus `db.sql` is the effective schema until migrations become the single source.

### 9.3 Designed entities not yet stored

From `src/docs/DataArchitecture.md`: citation edges with context and sentiment, co-authorship edges with frequency, topic distribution vectors per paper, and user interaction events (views, downloads, shares). Today, edges live only in the Gpickle files, and interactions reduce to bookmarks. Phase 3 and Phase 4 extensions should add `citations`, `coauthorships`, and `interactions` tables before any new analytics promise is made.


---

## 10. Non-functional requirements

| ID | Requirement | As built | Proper target and gate |
|---|---|---|---|
| NFR-PERF-01 | Paper search and recommendation stay interactive on a 15k-paper corpus | Pre-computed `paper_recs_bert.pkl`; DB `ILIKE` scans with citation sort; model cache of one hour | p95 search under 800 ms on the seeded corpus; log timings through the existing middleware; gate at G6 |
| NFR-PERF-02 | Startup loads models once | Singleton `ModelLoader`; lazy loaders in `search_service.py` | Startup report lists loaded vs. missing models; a missing required model fails G4 |
| NFR-SEC-01 | Passwords never stored in plain text; policy enforced on server | bcrypt via passlib; five-rule validator on signup | Add rate limiting and password reset (auth plan Phase 3); gate at G4 |
| NFR-SEC-02 | Tokens expire and are checked on every protected route | JWT, 30 minutes, `get_current_user` dependency | Move off the default `JWT_SECRET_KEY`; restrict CORS origins; consider `httpOnly` cookies; gate at G7 |
| NFR-SEC-03 | Users touch only their own profile and bookmarks | 403 checks in `users.py` | Add tests for cross-user access on every route; gate at G6 |
| NFR-AVAIL-01 | Health is observable | `/health` with DB and model status; `X-Process-Time` header; structured request logs | Alert on unhealthy; keep degraded vs. unhealthy split; gate at G8 |
| NFR-DATA-01 | The pipeline is reproducible | Notebooks plus pickles; `data_ingest.py` is idempotent when papers exist | Manifest per run (G3); seeds pinned; no 0-byte artefacts |
| NFR-UX-01 | The UI never blocks on a dead backend | `mockData.ts` fallback and `callWithFallback` | Label mock mode in the UI so users and testers know the source; gate at G5 |
| NFR-PRIV-01 | ORCID data is minimised | Only name, email (or a generated fallback), and institution are stored; verification checks the public works record | Publish a privacy note; never store the ORCID access token; gate at G4 |

---

## 11. Testing and quality strategy

### 11.1 What exists today

| Level | Evidence | Coverage |
|---|---|---|
| Manual system test | Video walkthrough J1–J10 plus Gephi J10 | Full happy path, recorded once |
| Setup verification | `verify_system.py`: Python version, packages, DB, model files, API smoke checks | Environment only |
| ML evaluation | `Evaluation_and_Monitoring-Copy1.ipynb`: Precision@K and Recall@K with references as relevance proxy; API latency and error plots | Recommender quality, offline |
| Backend unit tests | `pytest` is in `requirements.txt`; the README names a `tests/` folder that is not in the tree | **[MISSING]** |
| Frontend tests | No test runner in `package.json`; ESLint only (`npm run lint`) | **[MISSING]** |

### 11.2 Proper test plan (mapped to gates)

| Level | Tests to add | Gate |
|---|---|---|
| Unit (backend) | Password validator (each rule alone), JWT create and decode, `paper_to_response` JSON parsing, `find_similar_papers` fallback order, trending-topic counting | G4 |
| Contract (API) | One test per Section 8 row: status, schema, and the listed error case; cross-user 403 cases; 422 on bad bodies | G4, G6 |
| Pipeline | Golden small corpus: extraction → features → graphs → recommender → ingest; assert row counts, embedding shape, graph counts, and manifest fields | G3 |
| ML quality | Precision@K and Recall@K on a fixed split; fail the run when K metrics drop below the last manifest | G3, G8 |
| Frontend | Route-guard tests (logged out, onboarding incomplete, complete); three-topic rule; password meter vs. server rules; bookmark toggle | G5 |
| End to end | Scripted J1–J10 with mock disabled, then with the backend stopped (mock mode); compare the two runs | G6 |
| Performance | Search and recommend latency on the full corpus; startup time with all models present | G6 |

**Definition of done for any change.** Code merged, contract tests green, manifest or docs updated when an artefact or endpoint changes, and the traceability row in Section 7 still true.

---

## 12. Deployment and operations runbook

### 12.1 Environments and configuration

| Variable | Used by | Note |
|---|---|---|
| `DATABASE_URL` | Backend, ingest, Alembic | Default in code points at local `discoverdb`; always set it outside local dev |
| `JWT_SECRET_KEY`, `ALGORITHM`, `ACCESS_TOKEN_EXPIRE_MINUTES` | `app/routers/auth.py` | Change the secret before any shared deploy |
| `MODELS_DIR` | `model_loader.py`, `search_service.py` | Points at `models/` or `backend/models/`; must match the G3 manifest |
| `ORCID_CLIENT_ID`, `ORCID_CLIENT_SECRET`, `ORCID_SANDBOX` | `app/routers/orcid.py` | Sandbox defaults to true; production needs real credentials |
| `VITE_API_URL`, `VITE_GITHUB_CLIENT_ID` | Frontend build | `VITE_API_URL` defaults to `http://localhost:8000/api` |

### 12.2 First-time setup (as scripted in the repo)

```bash
pip install -r requirements.txt
python setup_backend.py            # install, init DB, create tables, ingest, verify
# or step by step:
python create_tables.py
python scripts/data_ingest.py      # or scripts/generate_mock_data.py for mock data
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
npm install && npm run dev         # frontend on http://localhost:8080
```

### 12.3 Daily operations

- Watch `/health` (healthy / degraded / unhealthy), 5xx rate, and `X-Process-Time` in the request logs.
- Re-run the Phase 3 pipeline when the corpus changes; promote only with a reviewed manifest (G8).
- Keep one previous artefact set and one previous release tag for rollback.
- Back up PostgreSQL (`users`, `papers`, `bookmarks`, `topics`) before every migration.

---

## 13. Findings: gaps, mocks, and inconsistencies

These findings come first in any review. Each one names the proof and the fix phase.

| ID | Finding | Proof | Impact | Fix |
|---|---|---|---|---|
| F1 | ORCID login cannot work against the live ORM: the router filters and sets `User.orcid_id`, but `app/db/models.py` has no `orcid_id` (or `github_id`) column. Those columns exist only in `db.sql`. | `app/routers/orcid.py` uses `User.orcid_id`; `app/db/models.py` `User` field list | ORCID signup and login raise an attribute error at query time | Phase 2 and 4: add `orcid_id` and `github_id` to the ORM plus one Alembic migration; add a contract test |
| F2 | Profile update writes `user.updated_at`, which the ORM `User` model does not define (it has `created_at`, `join_date`, `last_login`). | `app/routers/users.py` update handler vs. `app/db/models.py` | Profile edit can fail at commit time; the video flow works only where this path is not hit or the DB came from `db.sql` | Phase 4: add `updated_at` to the ORM or drop the assignment; test J8 |
| F3 | Graph endpoints return hard-coded sample networks (Attention, BERT, GPT-3; Hinton, LeCun, Ng) and ignore the real Gpickle graphs and the `author_embeddings.pkl`. | `app/routers/graph.py` builds literal node and link lists | Citation and collaboration tabs cannot reflect the user's paper or corpus | Phase 4: serve subgraphs from `citation_graph.gpickle` and `coauthorship_graph.gpickle` through `ModelLoader` |
| F4 | Analytics are partly invented at request time: citation growth uses fixed base values, research activity uses `random`, and topic trends randomise series around real topic names. The frontend analytics hook also reads `mockApi` only. | `app/routers/analytics.py`; `src/hooks/useAnalytics.ts` | Heatmap and trend numbers change per call and cannot be cited | Phase 3 and 4: compute trends from `papers.year`, `citations`, and `topics`; store monthly and yearly series on `topics` |
| F5 | Paper Genome scores and the Genome Summary have no backend source. Categories and bars are client-side constants. | `src/components/PaperGenomeViz.tsx` static `genomeCategories`; no genome route in Section 8 | The headline feature cannot vary correctly per paper | Phase 2: define `GET /api/papers/{id}/genome`; Phase 3: derive scores from keywords, topics, and embeddings; Phase 5: render the response |
| F6 | Notifications have no backend at all: no router, no table, and the hook uses a local mock API. | `src/hooks/useNotifications.ts` `mockNotificationApi`; Section 8 has no notifications rows | Citation and trending alerts in J7 are illustrative only | Phase 2 and 4: add a notifications table and router fed by the OpenAlex refresh job |
| F7 | Frontend and backend endpoint names disagree in places: the client asks for `/analytics/topics`, `/analytics/citations`, `/analytics/activity`, `/papers/trending`, and `POST /papers/save-mock-paper`, while the backend serves `/analytics/topic-trends`, `/citation-growth`, `/research-activity`, and has no save-mock-paper route. Mock fallback hides the misses. | `src/services/api.ts` vs. Section 8 | Real-mode analytics and trending silently fall back to mock | Phase 6: one contract test per client call; align names and delete dead client methods |
| F8 | The root `models/` folder holds stub pickles (kilobytes) while `backend/models/` holds the real corpus (megabytes) and a 0-byte `bert_embeddings.pkl`. `MODELS_DIR` decides which set loads, with no check. | File sizes in Section 4; `model_loader.py` path config | The API can start "healthy" with empty models and silent fallbacks | Phase 3: fail G3 on empty artefacts; Phase 7: pin `MODELS_DIR` in the deploy config |
| F9 | The codebase is duplicated: `app/` at the root and `backend/app/` are parallel trees, with duplicate `alembic/`, `Dockerfile`, `run.sh`, and model folders. | Tree listing in Section 2 | Fixes land in one tree and not the other; F1 and F2 are the visible cost | Phase 2: keep one backend tree; delete or generate the other; note the choice in the changelog |
| F10 | Security posture is demo-grade: CORS allows every origin, the JWT secret has a placeholder default, and tokens live in `localStorage`. | `app/main.py` CORS block; `auth.py` config defaults; `useAuth.tsx` storage | Acceptable for a local demo; not for a shared deploy | Phase 7 checklist in Section 6; track under NFR-SEC-02 |
| F11 | Downloads are stubs in both routers, and the Gephi analysis (J10) is manual with no exported metrics file. | `papers.py` and `users.py` download handlers; `Model_Visualization.ipynb` writes only the GEXF | PDF buttons return example URLs; graph science cannot be re-run or checked | Phase 4: serve the stored `pdf_url` or remove the button; Phase 3: export a metrics JSON beside the GEXF |

---

## 14. Roadmap to a defensible release

| Priority | Work | Phases and gates | Closes |
|---|---|---|---|
| P0 — make the demo true | Add `orcid_id`, `github_id`, and `updated_at` to the ORM with one migration; align every frontend API path with Section 8; fail startup when a required artefact is empty | P2, P4, P6, P7 · G2, G4, G6 | F1, F2, F7, F8 |
| P0 — one codebase | Choose the surviving backend tree and remove the duplicate; point `Dockerfile`, `run.sh`, and docs at it | P2, P7 · G2, G7 | F9 |
| P1 — real graph and analytics | Serve citation and co-authorship subgraphs from the Gpickles; compute analytics from stored papers; add the manifest and golden-corpus pipeline test | P3, P4 · G3, G4 | F3, F4 |
| P1 — Paper Genome service | Design and build `GET /api/papers/{id}/genome` from keywords, topics, and embeddings; render it in `PaperGenomeViz` | P2, P3, P5 · G2, G3, G5 | F5 |
| P1 — notifications service | Add the notifications table, router, and an OpenAlex refresh job; replace `mockNotificationApi` | P2, P4, P8 · G2, G4, G8 | F6 |
| P2 — hardening | Restrict CORS, set real secrets, add login rate limiting, email verification, and password reset (auth plan Phase 3); add the Section 11 test suites to CI | P4–P7 · G4–G7 | F10 |
| P2 — target stores | Only if scale demands it: move embeddings to FAISS or a vector store as a service, and graphs to a graph store, per `DataArchitecture.md` | P2, P3 · G2, G3 | Design debt |
| P2 — downloads and exports | Serve real PDFs from `pdf_url`; export Gephi metrics JSON on every pipeline run | P3, P4 · G3, G4 | F11 |

---

## 15. Governance

### 15.1 Roles (RACI summary)

| Activity | Responsible | Accountable | Consulted | Informed |
|---|---|---|---|---|
| Notebook pipeline run and manifest | Data / ML owner | Project owner | Backend owner | All |
| API or schema change | Backend owner | Project owner | Frontend owner | All |
| UI journey change | Frontend owner | Project owner | Backend owner | All |
| Release and rollback | Release owner | Project owner | All | Users |
| Metric regression decision (G8) | Data / ML owner | Project owner | Backend owner | All |

For a solo build, one person holds every role; the value of the table is the checklist, not the headcount.

### 15.2 Change control

1. Every change names the requirement ID (Section 7) and the finding ID (Section 13) it touches.
2. Schema changes ship as an Alembic migration plus the ORM change in the same commit.
3. Artefact changes ship with a new `models/manifest.json`; the old manifest stays for one cycle.
4. Endpoint changes update Section 8 and the contract tests together.
5. No phase gate is waived silently: a waived gate is written in the changelog with a reason and an owner.

### 15.3 Changelog for this document

| Version | Date | Change |
|---|---|---|
| 1.0 | 17 December 2026 | First reverse-engineered ADLC from the source tree and the `Video #1` walkthrough |

---

## Appendix A — Repository map (product files only)

```text
Major_Local/
├── ADLC.md                     this document
├── README.md                   backend setup and API summary
├── auth-implementation-plan.md phased auth plan (password, OAuth, hardening)
├── database-schema.sql         early auth-only schema (history)
├── db.sql                      SQL twin of the live ORM
├── Dockerfile, run.sh          backend container and local run
├── setup_backend.py, create_tables.py, init_db.py, verify_system.py
├── requirements.txt, package.json
├── notebooks/                  Phase 3 pipeline (9 notebooks, Section 6)
├── scripts/                    data_ingest.py, generate_mock_data.py
├── models/, backend/models/    Phase 3 artefacts (Section 4)
├── app/  (and backend/app/)    FastAPI: main.py, schemas.py,
│   ├── db/                     database.py, models.py, manager.py
│   ├── routers/                auth, orcid, users, papers, graph, analytics
│   └── services/               model_loader, search_service, data_loader
├── alembic/                    initial_migration.py
└── src/                        React SPA
    ├── App.tsx, main.tsx       route map and bootstrap
    ├── pages/                  Index, Auth, AuthCallback, Onboarding,
    │                           TopicSelection, Dashboard, Search,
    │                           PaperDetails, Profile, Notifications, NotFound
    ├── components/             dashboard/, profile/, ui/, PaperGenomeViz,
    │                           CitationNetwork, ResearchHeatmap, …
    ├── hooks/                  useAuth, usePapers, useProfile,
    │                           useAnalytics, useNotifications, use-toast
    ├── services/               api.ts, authApi.ts, mockData.ts
    └── docs/DataArchitecture.md
```

## Appendix B — Glossary

| Term | Meaning in this product |
|---|---|
| Paper Genome | The breakdown of one paper into scored components — Methodology, Applications, Evaluation, Innovation — shown as DNA-style bars on the paper page (J6) |
| Research Station | A personal feed section for one chosen topic, like a music station; papers update as the topic moves (J4) |
| Genome structure / segmentation | The narrator's term for splitting the corpus into topic communities with BERT vectors and graph analysis, then using those segments for stations and Genome bars |
| Artefact | A saved model or data file (`.pkl`, `.gpickle`, `.gexf`) produced by Phase 3 and consumed by Phase 4 |
| Manifest | The per-run record of corpus size, artefact sizes, graph counts, and evaluation metrics that gates G3 and G8 require |
| Mock mode | The frontend state where `mockData.ts` answers instead of the API; useful for demos, must be labelled (NFR-UX-01) |
| Gate (G0–G9) | The checked deliverable that ends one ADLC phase and allows the next to start |

---

*End of ADLC v1.0. Update this file in the same commit as any change it describes.*
