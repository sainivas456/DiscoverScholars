# DiscoverScholars — Orchestration Board

> **Orchestrator:** Muse Code (this session) · **Builder:** Gemini (Antigravity, driven by the owner pasting briefs) · **Database:** Neon Postgres (hosted) with local Postgres for tests · **Owner and approver:** Sainivas Gandham
>
> Governing documents, in order: [PRD.md](docs/PRD.md) for what to build, [ADRs.md](docs/ADRs.md) for how to build it, [ADLC.md](ADLC.md) for the phase gates. If a brief and the PRD disagree, stop and ask the orchestrator.

## 1. Roles and handoff loop

| Role | Owns | Never does |
|---|---|---|
| Orchestrator (Muse) | Briefs, file ownership, order of work, code review, running tests, gate decisions, this board | Write the feature code that a brief assigns to Gemini |
| Builder (Gemini) | Code for exactly one brief at a time, in the named files, with tests | Touch files outside the brief, start the next brief, commit, or change `.env` secrets |
| Owner (Sainivas) | Creates the Neon project and branches, pastes briefs into Gemini, returns Gemini's diff and test output, approves gates | Paste any secret, password, or full connection string into Gemini or Muse chat |

**The loop for every brief:** orchestrator issues brief → owner pastes it to Gemini → Gemini returns code plus test output → owner brings both back → orchestrator reviews the diff, re-runs the tests, and marks the gate **PASS** or sends one fix list. No brief starts while the previous gate is open.

## 2. Current state (verified 17 Dec 2026)

| Item | State |
|---|---|
| Committed baseline | `29001d8` — phase-0 restructure: single `backend/` tree, PRD, ADRs, Docker Compose, Python 3.12 tooling |
| Uncommitted builder work | Backend auth and users slice rewritten: `app/core/` (config, security, deps), `app/db/session.py`, `app/schemas/api.py`, canonical models with `orcid_id`, `openalex_author_id`, `updated_at`, graph, genome, notification and sync tables, `alembic/versions/0001_initial_schema.py`, `backend/tests/test_auth_users.py` (4 tests). **Not yet reviewed or gated.** |
| Wired routers | Only `/api/v1/auth` and `/api/v1/users` in `backend/app/main.py`. Papers, graph, and analytics routers are still legacy files and are not mounted. The frontend still targets the old shape. |
| Database today | `.env` points at `localhost:5432/discoverscholars`. **Neon is not connected yet.** |
| Old ADLC P0 findings | F1 (ORCID columns) and F2 (`updated_at`) are already fixed in the uncommitted models. F7 (endpoint names) and F9 (duplicate tree) are fixed by the v1 restructure. What remains is proof on a real database, then Neon. |

## 3. Build queue (serial — one brief at a time)

| # | Brief | Gate | Status |
|---|---|---|---|
| B1 | Freeze and prove the auth and users slice on local Postgres. No new features. | `pytest` green, `/health` healthy, diff reviewed | **READY — text in Section 4** |
| B2 | Connect Neon: pooled `DATABASE_URL` with SSL, Alembic `0001` on a Neon dev branch, health and auth smoke test. Owner supplies the URL in `.env` only. | Migration and smoke test pass on Neon dev branch | Blocked by B1 |
| B3 | Papers API v1 on the canonical schema: hybrid search, similar, recommend, bookmarks. No pickle loading. | Contract tests per endpoint; search returns real rows | Blocked by B2 |
| B4 | Frontend alignment to `/api/v1`: remove mock-first reads, typed DTOs, real analytics and graph data. | J1–J9 pass with mock fallback disabled | Blocked by B3 |
| B5 | Ingest and graph: OpenAlex pipeline into Neon, embeddings, Louvain and ForceAtlas2 layout, Paper Genome layer 1. | Manifest with counts and Precision@K, Recall@K, NDCG@10 | Blocked by B3 |

Rules for every brief: work on a branch named `brief/<id>-<slug>`; list every changed file in the reply; run the named tests and paste the full output; if a test fails, fix the code, never delete or skip the test; no `pickle.load` in runtime code (ADR-001).

## 4. Brief B1 — paste this to Gemini now

```text
PROJECT: DiscoverScholars v1.0. Read docs/PRD.md (FR-1), docs/ADRs.md (ADR-001),
and ORCHESTRATION.md Section 2 before you change anything.

TASK (B1 — freeze and prove, no new features):
The uncommitted backend work rewrote auth and users onto the canonical schema.
Finish nothing new. Make the existing slice provably correct:

1. Own ONLY these paths: backend/app/core/, backend/app/db/, backend/app/routers/auth.py,
   backend/app/routers/users.py, backend/app/schemas/, backend/app/main.py,
   backend/alembic/, backend/tests/. Touch nothing under src/, notebooks/, or models/.
2. Confirm backend/alembic/versions/0001_initial_schema.py creates every table in
   backend/app/db/models.py, including users.orcid_id, users.openalex_author_id,
   users.updated_at, refresh_tokens, and the pgvector extension. Fix drift in the
   migration only; the ORM is the source of truth.
3. Run: cd backend && .venv/bin/alembic upgrade head  (against the local dev database)
   Then:  .venv/bin/pytest -v   and   .venv/bin/ruff check app tests
4. Add tests only where a behaviour in FR-1 has none: cross-user profile read returns 403,
   cross-user bookmarks read returns 403, and a weak password is rejected for each single
   broken rule (too short, no upper, no lower, no digit, no special).
5. Start the API and paste the real output of: GET /health, POST /api/v1/auth/signup,
   POST /api/v1/auth/login, GET /api/v1/auth/verify with the returned token.

ACCEPTANCE: pytest and ruff pass with no skipped tests; /health reports healthy with a
pgvector version; the four curl-style responses match backend/app/schemas/api.py.
REPLY WITH: changed file list, full pytest output, ruff output, and the four responses.
Do not commit. Do not start papers, graph, analytics, or frontend work.
```

## 5. What the owner does while B1 runs

1. Create a Neon project (Postgres 16) and two branches: `dev` and `test`. Enable the `vector` extension on both (Neon supports pgvector; the B2 migration also creates it if missing).
2. Keep the Neon connection strings out of chat. In B2 you will paste the pooled `dev` string only into the local `.env` as `DATABASE_URL`, in this shape: `postgresql+psycopg://<user>:<password>@<host>/<db>?sslmode=require`.
3. Bring back Gemini's B1 reply in full. The orchestrator reviews it and issues B2.

## 6. Gate log

| Gate | Brief | Result | Evidence |
|---|---|---|---|
| — | B1 auth and users freeze | OPEN | Waiting for Gemini output |

*Update this board in the same commit as each gate decision.*
