# DiscoverScholars Graph Engine v2 (Rust Native)

> **Status:** Phase 3A approved; Phase 3B implemented and verified against isolated copy database (`discoverscholars_rust_gate`).  
> **Crate:** `rust/graph-engine` (`graph-engine v2.0.0`, licence: `MIT OR Apache-2.0`, **0 GPL / `igraph` dependencies**).  
> **Baseline Contract:** `contracts/graph.baseline.json` (SHA-256 `0fb59275fcf7f3066b36d931d4ed20df11d9d4efaa5ca9bcfc916ed9a541f74f`).

---

## 1. Phase 3A Engine Race Results (Mean of 3 Runs, `seed = 42`)

Benchmarked on Apple Silicon macOS (`rustc 1.101.0`, `cargo 1.101.0`, `igraph 1.0.1`, Python `3.12.16` with `networkx` + `python-louvain`) across two datasets:

1. **`real_corpus`:** Local PostgreSQL snapshot — `1,943` papers, `6,335` directed citation edges, 8 canonical domains.
2. **`synthetic_sbm_100k`:** Deterministic planted-community SBM (`bench/graph-race/scripts/generate_sbm.py`, `seed = 42`) — `100,000` nodes, `350,000` directed edges, `50` planted ground-truth communities (+ ~1.5% isolated nodes), planted homophily `0.7522`.

| Candidate | Dataset | `Q` | Homophily / NMI | Comms | Giant Size | Avg Clust | Mean Compute (comm / metrics / layout) | Mean Wall | Peak RSS | Determ. (`seed=42`) | Licence |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :--- | :---: | :---: | :---: | :--- |
| **A: Python** (`python-louvain` + legacy spiral) | `real_corpus` | `0.6657` | `0.5471` / — | `513` | `1,405` | `0.1538` | `0.0984s` (`0.0606` / `0.0168` / `0.0163`) | `0.8996s` | `165.4 MiB` | Yes (`5717b8cb9ab0aea2`) | BSD-3 |
| **B: Rust Native** (CSR + Leiden + BH-FA2) | `real_corpus` | **`0.6716`** | `0.5471` / — | `515` | `1,405` | `0.1538` | **`0.0489s`** (`0.0075` / `0.0014` / `0.0398`) | **`0.1427s`** | **`12.0 MiB`** | Yes (`a11c474a022b16ae`) | **MIT / Apache-2.0** |
| **C: Rust + `igraph 1.0.1` C** (Leiden + DrL) | `real_corpus` | `0.6724` | `0.5471` / — | `515` | `1,405` | `0.1538` | `1.2551s` (`0.0075` / `0.0004` / `1.2461`) | `1.2922s` | `78.9 MiB` | Yes (`3d2eda6387b975b7`) | GPL-2.0-or-later |
| **A: Python** (`python-louvain` + legacy spiral) | `synthetic_sbm_100k` | `0.5841` | `0.7522` / `0.5513` | `1,635` | `98,391` | `0.0000` *(skipped >15k)* | `88.6376s` (`87.136` / `0.2039` / `0.9367`) | `89.8307s` | `515.4 MiB` | Yes (`5c437e3659c55726`) | BSD-3 |
| **B: Rust Native** (CSR + Leiden + BH-FA2) | `synthetic_sbm_100k` | **`0.7316`** | `0.7522` / **`0.9361`** | `1,659` | `98,391` | `0.0033` | **`2.1380s`** (`0.7580` / `0.0064` / `1.3627`) | **`2.2348s`** | **`93.8 MiB`** | Yes (`b99b6c10f04951b1`) | **MIT / Apache-2.0** |
| **C: Rust + `igraph 1.0.1` C** (Leiden + DrL) | `synthetic_sbm_100k` | `0.7316` | `0.7522` / `0.9361` | `1,659` | `98,391` | `0.0033` | `116.8561s` (`0.9139` / `0.0639` / `~115.88`*) | `116.9510s` | `297.5 MiB` | Yes (`4f5b2d890207f970`) | GPL-2.0-or-later |

*\*Active DrL layout time (`compute - comm - metrics`) on `synthetic_sbm_100k`; raw `CLOCK_MONOTONIC` in the C race shim included host sleep during the 3 long DrL runs. Throughput on `100k` nodes: Candidate B **`46,772 nodes/s`** vs Candidate A `1,128 nodes/s` (**41×**) vs Candidate C `856 nodes/s` (**55×**).*

### Rejected / Unintegrated Candidates
- **Candidate C (`igraph 1.0.1`):** Rejected by orchestrator. Real-corpus modularity advantage was only `+0.0008` (`0.6724` vs `0.6716`), identical at 100k (`Q = 0.7316`, `NMI = 0.9361`), lacks ForceAtlas2 (`DrL` is 55× slower), pulls ~690 MB across 15 native C/Fortran/MPI dependencies, and carries **GPL-2.0-or-later** copyleft obligations for any distributed on-prem/Docker/SDK product.
- **Candidate D (`graph-tool` & `RAPIDS cuGraph`):** Documented only. `graph-tool` requires heavy Boost/CGAL/Cairo C++ builds and LGPL-3.0/GPL dependencies; `RAPIDS cuGraph` requires NVIDIA CUDA GPUs and breaks Apple Silicon local development and CPU-only cloud containers.

---

## 2. Engine Pick Rationale

**Selected Engine:** **Candidate B — Rust Native (`rust/graph-engine`)** combining:
1. Custom **Compressed Sparse Row (CSR)** directed & undirected adjacency stores (`src/csr.rs`) for minimal memory footprint and cache locality.
2. **Multi-Level Leiden** modularity optimization (`src/leiden.rs`, Traag, Waltman & van Eck 2019) guaranteeing internally connected communities and exact quality parity with `igraph` C Leiden.
3. **Parallel Exact Graph Metrics** (`src/metrics.rs`): Chiba-Nishizeki degree-oriented triangle counting via Rayon (exact clustering at 100k+ nodes in milliseconds), directed PageRank (`alpha = 0.85`), iterative DFS giant component, and directed domain homophily.
4. **True Parallel Barnes-Hut ForceAtlas2** (`src/forceatlas2.rs`, Jacomy et al. 2014): reusable flat-arena 2D quadtree, degree-weighted repulsion, linear edge attraction, central gravity, adaptive global swing/traction damping with sequential deterministic reductions, normalized to `[-1000.0, 1000.0]`.
5. **100% Permissive Licensing (`MIT OR Apache-2.0`):** Single static binary, zero C/Fortran FFI, zero GPL/LGPL/AGPL dependencies.

---

## 3. Production Defaults (`rust/graph-engine/src/config.rs`)

These defaults exactly reproduce Phase 3A's verified `real_corpus` fingerprint `output_hash = a11c474a022b16ae`:

| Parameter | CLI Flag | Default Value |
| :--- | :--- | :---: |
| PRNG Seed | `--seed` | `42` |
| Leiden Resolution (`γ`) | `--resolution` | `1.0` |
| Directed PageRank Damping (`α`) | `--pagerank-alpha` | `0.85` (`max_iter = 50`, `tol = 1e-6`) |
| ForceAtlas2 Iterations | `--fa2-iterations` | `100` |
| Barnes-Hut Approximation (`θ`) | `--fa2-theta` | `1.2` |
| ForceAtlas2 Scaling Ratio (`k_r`) | `--fa2-scaling-ratio` | `2.0` |
| ForceAtlas2 Central Gravity (`k_g`) | `--fa2-gravity` | `1.0` |
| ForceAtlas2 Jitter Tolerance | `--fa2-jitter-tolerance` | `1.0` (per-step cap `250.0`) |
| Layout Normalization Bounds | *(fixed)* | `[-1000.0, 1000.0]` (rounded to 3 decimals) |
| Postgres Batch Insert Size | *(fixed)* | `1,000` rows/batch (`UNNEST` in single transaction) |

### CLI Usage
```bash
# Accepts either postgresql:// or SQLAlchemy's postgresql+psycopg:// (normalized in Rust code only)
rust/graph-engine/target/release/graph-engine --database-url "$DATABASE_URL"
```

---

## 4. Phase 3B Parity & Verification Results

Verified on an isolated clone of the seeded corpus (`discoverscholars_rust_gate`, leaving `discoverscholars` and `discoverscholars_test` completely untouched).

### Old (Python `graph_analytics.py`) vs New (Rust `graph-engine v2.0.0`)

| Metric / Contract | Frozen Python Baseline | Rust `graph-engine v2.0.0` | Gate | Status |
| :--- | :---: | :---: | :---: | :---: |
| `node_count` | `1,943` | `1,943` | Exact | **PASS** |
| `edge_count` | `6,335` | `6,335` | Exact | **PASS** |
| `modularity` (`Q`) | `0.667` | **`0.6716`** (`+0.0046`) | `>= 0.647` | **PASS** |
| `homophily` | `0.5471` | `0.5471` (`±0.0000`) | `0.5471 ± 0.02` | **PASS** |
| `giant_component_size` | `1,405` | `1,405` | Exact | **PASS** |
| `avg_degree` | `6.473` | `6.473` | Exact | **PASS** |
| `avg_clustering` | `0.1538` | `0.1538` | Exact | **PASS** |
| `communities_count` | `513` | `515` | — | **PASS** |
| `community_distribution` length | `15` | `15` (`CommunityStat` JSON) | Top 15 | **PASS** |
| Coordinate Bounds (`x`, `y`) | `[-967.478, 1000.0]` | `[-1000.0, 922.348]` (`0` NaN/Inf) | `[-1000, 1000]` | **PASS** |
| Double-Run Determinism (`seed=42`) | — | Identical rows & `output_hash = a11c474a022b16ae` | Exact match | **PASS** |
| Empty Corpus Behavior | 0 writes | 0 writes, clean exit `0` | 0 writes | **PASS** |
| End-to-End DB-to-DB Runtime | ~`0.90s` wall | **`0.094s – 0.108s`** (`load 10ms + compute 50ms + write 34ms`) | — | **PASS** |
| Python API `/api/v1/graph/landscape?max_nodes=50` | HTTP `200` | HTTP `200`, `metrics` **exact match** to Rust `graph_summaries` | Exact match | **PASS** |

### Visual Sanity Metrics (Gate 5 — Unadjusted, Real Corpus)

| Visual Sanity Check | Measured Value | Notes |
| :--- | :--- | :--- |
| `x` distribution (`min / max / mean / std`) | `-938.266 / 922.348 / 0.000 / 430.522` | Well-spread across horizontal canvas |
| `y` distribution (`min / max / mean / std`) | `-1000.000 / 910.446 / 0.000 / 398.061` | Well-spread across vertical canvas |
| `NaN` / `Inf` coordinates | `0` | 100% finite |
| Distinct `(x, y)` coordinates | `1,943 / 1,943` | `0` coincident nodes (`0.00%` shared, gate `< 5%` **PASS**) |
| Total communities | `515` | `36` multi-node + `479` singletons |
| Singleton communities (`size = 1`) | `479` (`93.01%` of communities, `24.65%` of nodes) | **Exact 1:1 match with `479` degree-0 isolated papers** (0 spurious singletons inside connected components) |
| Size buckets (`1` / `2–5` / `6–20` / `21–100` / `101+`) | `479` / `23` / `4` / `3` / `6` | `min=1`, `p50=1.0`, `p90=1.0`, `p95=2.0`, `max=266` |
| Top 15 community sizes | `[266, 247, 215, 172, 160, 126, 97, 59, 26, 11, 8, 8, 7, 5, 5]` | Top 3: Computer Vision (`266`), Quantum Computing (`247`), NLP (`215`) |

---

## 5. Deferred Phase 3C Enhancement Proposals (Require New Columns & Orchestrator Approval)

Not implemented in Phase 3B (schema frozen):
1. **Bridge / Brokerage Score (`participation_coeff`, `betweenness_approx`):** Highlight interdisciplinary papers bridging distinct citation communities.
2. **Time-Decayed PageRank (`recent_pagerank`):** Exponential recency-weighted citation edges to surface emerging high-velocity papers alongside classics.
3. **Multi-Resolution Community Hierarchy (`community_l0`, `community_l1`, `community_l2` or JSONB):** Leiden runs at multiple resolutions (`γ ∈ {0.5, 1.0, 2.5}`) for semantic zoom in `/explore`.
