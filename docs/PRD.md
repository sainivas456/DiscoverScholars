# Product Requirements Document (PRD): DiscoverScholars v1.0

- **Status:** Draft — Pending Approval
- **Owner:** Sainivas Gandham
- **Target Release:** v1.0 (Local-First / Dockerized Research Platform)
- **Baseline Audit:** [reverse_engineering_report.md](file:///Users/sainivasgandham/.gemini/antigravity/brain/3ccb16ac-2d43-47f8-9a9c-c7bf47c970c6/reverse_engineering_report.md)
- **Companion Architecture Spec:** [ADRs.md](file:///Users/sainivasgandham/.gemini/antigravity/brain/3ccb16ac-2d43-47f8-9a9c-c7bf47c970c6/ADRs.md)

---

## 1. Vision & Problem Statement

Writing an academic paper—whether a Master's thesis, PhD dissertation, or peer-reviewed manuscript—forces researchers to sift through thousands of papers across disconnected tools (Google Scholar for search, Zotero for bookmarks, Gephi for citation graphs, manual skimming for methodology/evaluation comparisons).

**DiscoverScholars** is a **local-first, Dockerized AI research discovery workspace** that unifies four capabilities in a single fast web application with **zero mock data**:

1. **Semantic Search & Taste-Driven Recommendations:** Find papers by meaning (not just exact keywords) and automatically personalize recommendations from a user's chosen research domains, focus tags, and bookmarked papers.
2. **Research Stations (Music-Mix Metaphor):** Curated, continuously ranked feeds per domain on the Dashboard—driven by the user's selected stations, focus tags, and reading/bookmarking behavior.
3. **Dynamic Paper Genome ("Research DNA"):** Every paper is decomposed into four structured dimensions (**Methodology, Applications, Evaluation, Innovation**) plus a concise synthesis summary, computed locally for every paper and optionally upgradeable via a pluggable LLM provider.
4. **In-App Citation & Co-authorship Graph Exploration:** Replaces external desktop Gephi workflows with a WebGL **Global Citation Landscape** (ForceAtlas2 layout, Louvain modularity clusters, degree/citation filters, homophily & network metrics) plus interactive **Paper Ego-Network** and **Collaboration Network** views directly on each paper's detail page.

---

## 2. Target Personas

| Persona | Profile | Primary Goals | Key v1 Workflows |
| :--- | :--- | :--- | :--- |
| **Graduate Student / Researcher** | Master's / PhD student or faculty writing a paper or literature review | Rapidly survey a subfield, identify seminal & emerging papers, understand methodology/evaluation tradeoffs, map citation clusters, track own publications | Semantic search, Research Stations, Paper Genome, Global & Ego Citation Graphs, Bookmarking, OpenAlex Sync, claiming OpenAlex Author ID |
| **General Science Enthusiast / Practitioner** | Industry engineer or curious reader exploring前沿 research across domains | Follow broad domains (ML, Quantum, Bio, Climate), discover accessible high-impact papers, save a personal reading list | 2-step onboarding, Dashboard Stations, Trending Topics, Search & Bookmarks, Research Updates digest |

---

## 3. Canonical Research Domains (v1 Corpus)

To eliminate the domain mismatch found in the legacy prototype, v1 standardizes on **8 canonical research domains** freshly ingested from OpenAlex (with reproducible CLI ingest + on-demand in-app OpenAlex sync for any custom topic):

1. `Machine Learning`
2. `Natural Language Processing`
3. `Computer Vision`
4. `Graph Neural Networks`
5. `Quantum Computing`
6. `Bioinformatics`
7. `Neuroscience`
8. `Climate Science`

---

## 4. User Journeys

```mermaid
flowchart TD
    A["Landing Page (/)"] --> B["Auth (/auth)\nEmail + Password Signup/Login"]
    B --> C{"Onboarding Complete?"}
    C -- "No" --> D["Step 1: Choose Research Stations\n(min 2 of 8 canonical domains)"]
    D --> E["Step 2: Choose Focus Tags\n(real top corpus concepts per chosen station)"]
    E --> F["Dashboard (/dashboard)"]
    C -- "Yes" --> F
    F --> G["Search & Filter (/search)\nHybrid Semantic + Lexical + OpenAlex Sync"]
    F --> H["Global Graph Explorer (/explore)\nWebGL Citation Landscape & Communities"]
    F --> I["Paper Details (/paper/:id)\nDynamic Paper Genome + Ego & Co-author Graphs + Similar Papers"]
    F --> J["Research Updates (/notifications)\nCorpus-Driven Station & Trending Digests"]
    F --> K["Profile (/profile)\nEditable Focus Tags, Saved Papers & Optional OpenAlex Author Link"]
```

---

## 5. Functional Requirements & Acceptance Criteria

### FR-1: Authentication, Session Security & Onboarding
- **FR-1.1 Email/Password Auth:** Users can sign up (choosing `general` or `researcher` role), log in, and log out with strong password validation (min 8 chars, upper, lower, number, special char).
- **FR-1.2 Secure Session Management:** Short-lived JWT access token + `HttpOnly` refresh cookie (survives page reload without XSS-vulnerable long-lived tokens in `localStorage`), single shared React `AuthContext` (no duplicate `/verify` calls on mount).
- **FR-1.3 Streamlined 2-Step Onboarding:**
  - **Step 1 (`/onboarding`):** Select ≥2 broad Research Stations from the 8 canonical domains.
  - **Step 2 (`/topic-selection`):** Select ≥1 granular **Focus Tags** dynamically fetched from real corpus concepts belonging to the user's Step 1 stations (no duplicate hardcoded 6-card screen).
  - Returning users who completed onboarding always land directly on `/dashboard`.
- **Acceptance Criteria:**
  - Invalid credentials return `401`; unauthorized access to protected APIs returns `401`; cross-user profile/bookmark reads return `403`.
  - No `POST /api/papers/save-mock-paper` endpoint exists anywhere.

### FR-2: Fresh OpenAlex Corpus & On-Demand Live Sync
- **FR-2.1 Reproducible Seed Ingestion CLI:** A runnable Python pipeline (`ml/ingest.py`) fetches papers, abstracts (reconstructed from OpenAlex inverted index), authors, venues, DOIs, OA PDF URLs, concepts/topics, citation counts, and referenced OpenAlex IDs across all 8 canonical domains (target seed size: **~8,000–12,000 real papers** with clean metadata and valid abstracts, configurable via `--per-domain`).
- **FR-2.2 Embedding & Graph Precomputation Pipeline:** Runs local `sentence-transformers` (`all-MiniLM-L6-v2`, 384-dim) to populate `pgvector` embeddings, builds directed citation edges and undirected co-authorship edges in Postgres, runs Louvain modularity community detection + ForceAtlas2 2D layout + centrality metrics, and computes baseline local Paper Genomes for all papers.
- **FR-2.3 In-App On-Demand OpenAlex Sync:** Authenticated users can trigger a "Sync from OpenAlex" drawer/modal from `/search` or `/dashboard` with any query/topic and paper limit (e.g., 10–100 papers). The backend fetches new works from OpenAlex, embeds them, computes baseline Paper Genomes, updates citation/co-authorship edges, inserts into Postgres (idempotent upsert by OpenAlex Work ID), and returns a live job status summary (`fetched`, `inserted`, `updated`, `edges_added`).
- **Acceptance Criteria:**
  - Running the seed pipeline on a fresh Postgres container populates all 8 domains with 0 missing titles, 0 zero-byte artifacts, and valid 384-dim `pgvector` vectors.
  - Triggering in-app OpenAlex Sync for a niche query (e.g., `"federated learning healthcare"`) adds real papers that become immediately searchable and viewable with a Paper Genome.

### FR-3: Semantic Search & Bookmark-Driven Recommendations
- **FR-3.1 Hybrid Semantic + Lexical Search (`/search` & `GET /api/papers`):**
  - Free-text query embeds via `all-MiniLM-L6-v2` and ranks papers using `pgvector` cosine similarity combined with PostgreSQL full-text search (`tsvector` / trigram boost for exact title/author matches).
  - Working filters: multi-select domain/topic filter (`OR` across selected domains/tags—fixing the broken `" | "` `ILIKE` bug), year range slider, minimum citations, and working `sort_by` (`relevance`, `date`, `citations`).
  - Proper pagination (`limit`, `offset`, `total_count`).
- **FR-3.2 Bookmarks & Reading History Feedback Loop:**
  - Toggling bookmark persists to `bookmarks` and immediately updates bookmark badges across Dashboard, Search, Paper Details, and Profile (consistent typed DTOs—no `PaperResponse[]` vs `string[]` bug).
  - Viewing a paper, searching, bookmarking, or opening a PDF records a lightweight `user_events` row for real Activity Heatmap analytics.
- **FR-3.3 Personalized Recommendations (`GET /api/papers/recommend`) & Similar Papers (`GET /api/papers/{id}/similar`):**
  - User taste vector = weighted centroid of **bookmarked paper embeddings** (higher weight, e.g. `0.7`) + **selected focus tags / station embeddings** (`0.3`), querying `pgvector` HNSW index while excluding already-bookmarked papers.
  - Returns an explicit human-readable explanation (e.g., *"Based on 3 bookmarked papers and your focus tags: Transformers, GNNs"*).
  - Paper Details "Related Papers" calls `GET /api/papers/{id}/similar` (cosine nearest neighbors in `pgvector` + shared-citation boost) instead of naive 3-word title search.
- **FR-3.4 Real Paper PDF / External Link Access:**
  - Clicking "PDF" / "Open Source" opens the real OpenAlex Open-Access `pdf_url` or falls back to the paper's real `doi` / landing `url` (never `https://example.com/...`). Disabled gracefully with tooltip if neither URL exists.
- **Acceptance Criteria:**
  - Searching `"attention mechanisms in vision"` surfaces relevant ViT/vision-transformer papers even when exact words differ.
  - Bookmarking 2 Quantum Computing papers measurably shifts `/api/papers/recommend` toward Quantum Computing neighbors.
  - Offline ML evaluation script (`ml/evaluate.py`) reports `Precision@1/5/10`, `Recall@1/5/10`, `NDCG@10`, and p95 query latency against held-out citation references.

### FR-4: Two-Tier Interactive Web Graph Explorer (Replacing Desktop Gephi)
- **FR-4.1 Tier A — Global Citation Landscape (`/explore`):**
  - WebGL-rendered (`Sigma.js` + `Graphology`) interactive graph displaying up to 10,000+ citation network nodes smoothly at 60 FPS using precomputed ForceAtlas2 coordinates.
  - Nodes colored by **Louvain Modularity Community** (or toggleable by **Canonical Domain**), sized by citation count / in-degree.
  - Interactive controls modeled directly on the May 2025 Gephi workflow:
    - **Giant Component Only** toggle
    - **Degree Range / Minimum Citations** slider
    - **Community / Domain Filter** legend (click to isolate a cluster)
    - **Search node** to pan/zoom and highlight a paper + its 1-hop neighborhood
    - **Network Statistics panel:** Nodes, Edges, Modularity score, Average Degree, Avg Clustering Coefficient, Homophily (fraction of intra-domain/intra-community citations), and Top-5 Hub Papers.
    - Clicking any node opens a compact inspector drawer with abstract preview + "Open Paper Details" link.
- **FR-4.2 Tier B — Paper-Scoped Ego-Network & Collaboration Graph (in `/paper/:id`):**
  - **Citation Network tab:** Interactive 1-hop (toggleable to 2-hop) directed ego-network showing papers cited by and citing the current paper, with node centrality/degree stats and click-to-navigate.
  - **Collaboration Network tab:** Interactive co-authorship graph of the paper's authors and their top co-authors in the corpus, showing collaboration counts (edge weight) and Node2Vec/graph-based similar researchers.
- **Acceptance Criteria:**
  - Both `/explore` and `/paper/:id` graph tabs render 100% real Postgres graph data (zero hardcoded Vaswani/Hinton demo arrays).
  - `/explore` renders ≥5,000 nodes smoothly without UI freeze; filtering by Giant Component or degree updates visibly in <200ms.

### FR-5: Hybrid Dynamic Paper Genome ("Research DNA")
- **FR-5.1 Structured 4-Pillar Schema:** Every paper returns a deterministic JSON `PaperGenome` object containing:
  - 4 pillars (`Methodology`, `Applications`, `Evaluation`, `Innovation`), each with an overall `score` (`0.0–1.0`) and 3–5 paper-specific `attributes` (`{ name, value }`).
  - A paper-specific `summary` paragraph grounded in the paper's actual abstract/concepts.
  - Provenance metadata: `source` (`"local_nlp"` or `"llm"`), `model_name`, `generated_at`.
- **FR-5.2 Layer 1 — Fast Local NLP Engine (Always On, Zero Cost):**
  - Uses `all-MiniLM-L6-v2` embeddings to score each paper's title + abstract + OpenAlex concepts against a curated multi-domain taxonomy of methods, application areas, evaluation paradigms, and innovation signals (covering ML, NLP, CV, GNN, Quantum, Bio, Neuro, Climate—never showing NLP/GLUE labels on a Quantum Computing paper!).
  - Generates a grounded extractive summary from the paper's top sentences + concepts.
- **FR-5.3 Layer 2 — Pluggable On-Demand LLM Synthesis (Optional):**
  - Configured via `.env` (`LLM_PROVIDER=gemini|openai|ollama|none`, API key / base URL / model).
  - Paper Details displays a badge (`Local NLP Analysis` vs `AI Enhanced • <model>`) and an **"Enhance Genome with AI"** button (or auto-upgrades when configured).
  - Calls the configured LLM with strict JSON schema validation, caches the upgraded genome in Postgres `paper_genomes`, and falls back seamlessly to Layer 1 with a clear non-blocking message if no provider is configured or if the provider is unreachable.
- **Acceptance Criteria:**
  - Opening a Quantum Computing paper and an NLP paper shows clearly distinct, domain-accurate Paper Genomes and summaries even with `LLM_PROVIDER=none`.
  - Clicking "Enhance Genome with AI" with a valid Gemini/OpenAI/Ollama config upgrades and persists the cached result in Postgres so subsequent loads are instant.

### FR-6: Personalized Research Stations, Real Analytics, Updates & Researcher Profiles
- **FR-6.1 Dashboard Research Stations (`/dashboard`):**
  - Displays one Research Station card per domain selected by the user in Step 1 Onboarding (or editable in Profile), each showing top 3–5 papers ranked by semantic similarity to the user's focus tags + bookmark centroid + recency/citations.
  - Clicking **"Browse `<Station>` Papers"** navigates to `/search?domain=<domain>` with that domain pre-filtered.
  - Research Feed tabs (**Recommended / Trending / Recent / Saved**) are all genuinely wired to live API queries.
- **FR-6.2 Real Analytics (`VisualizationGrid`):**
  - **Activity Overview Heatmap:** Real user interaction activity (`user_events` aggregated by day across Week / Month / Year) with an optional toggle to view Corpus Publication Activity, showing real daily paper/interaction counts and actual topic breakdown on hover.
  - **Trending Topics:** Real SQL aggregation over Postgres papers showing paper counts per domain/topic and real recent-vs-prior period growth percentage (zero `random.random()`).
- **FR-6.3 Real Research Updates (`/notifications`):**
  - Backed by PostgreSQL `notifications` table. Populated automatically during corpus sync/ingest (e.g., high-velocity trending papers matching the user's Stations/Focus Tags, and citation alerts for claimed OpenAlex researcher profiles).
  - Working tabs (`All`, `Trending`, `Station Digest`, `Citations`), persistent `Mark as read` and `Mark all as read`, and clickable `View Paper` links to real paper IDs.
- **FR-6.4 Profile & Optional OpenAlex Author Claim (`/profile`):**
  - Displays real user details, editable Name/Title/Institution/Stations/Focus Tags (`PUT /api/users/me`), and real **Saved Papers** list with working `All / Recent` filter + `Newest / Most Cited / Relevance` sort.
  - For `researcher` accounts (without needing ORCID OAuth in v1): provides an optional **"Link OpenAlex Author Profile"** search dialog querying OpenAlex's public `/authors?search=...` API. Once claimed, stores `openalex_author_id`, syncs real `works_count`, `cited_by_count`, `h_index`, and lists the researcher's real authored papers on their Profile.

---

## 6. Explicit Non-Goals (Deferred to v1.1+)

- **ORCID / GitHub OAuth login:** Deferred to **v1.1** (DB schema includes `oauth_accounts` / `orcid_id` readiness so v1.1 requires zero breaking migrations).
- **Full-text PDF parsing / RAG chat over PDFs:** v1 operates on titles, abstracts, concepts, references, and metadata; full-text PDF ingestion is v1.1+.
- **Multi-tenant cloud SaaS operations:** Email verification SMTP, password reset emails, billing, and multi-region cloud deployment are out of scope for v1 local-first release.
- **Live web scraping of paywalled publishers:** All ingestion uses OpenAlex's open API (with optional ArXiv metadata fallback).

---

## 7. Non-Functional Requirements & Quality Gates

| Category | Target / Gate |
| :--- | :--- |
| **Performance** | Semantic search (`pgvector` HNSW) < 150 ms p95 on 10k–20k papers; Paper Details < 200 ms; Global Graph payload load < 1.5 s (compact binary/JSON layout). |
| **Zero Mock Data** | Remove `callWithFallback` and `src/services/mockData.ts` completely from runtime code (only test fixtures inside `tests/`). |
| **Type Safety & Lint** | Frontend: `tsc --noEmit` with `"strict": true` (0 errors) + `eslint` (0 errors). Backend: `ruff check` (0 errors) + Pydantic v2 strict models. |
| **Automated Testing** | Backend: `pytest` unit + API integration suite covering auth, search, bookmarks, recommendations, graphs, genome, analytics, sync. Frontend: Vitest tests + Playwright E2E smoke test of core user journey. |
| **Reproducibility** | Fresh clone + `docker compose up` (or hybrid dev Make targets) boots DB, runs Alembic migrations, seeds corpus, and serves UI with documented 3-command quickstart. |
| **Security** | No secrets in Git; strict CORS allowlist; bcrypt/Argon2 password hashing; `HttpOnly` refresh cookies; ownership enforcement on all user resources; zero `pickle.load` in runtime API. |
