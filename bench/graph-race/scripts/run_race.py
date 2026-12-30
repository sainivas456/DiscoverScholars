"""Phase 3A Graph Engine Race Orchestrator.

Runs Candidates A (Python python-louvain + legacy layout), B (Rust Native CSR + Leiden +
parallel Barnes-Hut ForceAtlas2), and C (Rust + igraph 1.0.1 C Leiden + DrL) across:
  1. Real corpus (1,943 papers, 6,335 directed citation edges)
  2. Deterministic synthetic SBM scale graph (100,000 nodes, 350,000 edges, seed=42)

Executes 3 isolated subprocess runs per (candidate, dataset) wrapped with `/usr/bin/time -l`
to record mean wall compute time, breakdown (community / metrics / layout), peak RSS (MiB),
determinism across runs (identical metrics & output hash with seed=42), and gate compliance
against `contracts/graph.baseline.json`.
"""

import argparse
import json
import re
import statistics
import subprocess
import sys
import time
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
RACE_DIR = REPO_ROOT / "bench" / "graph-race"
PYTHON_BIN = REPO_ROOT / "backend" / ".venv" / "bin" / "python"
RUST_BIN = RACE_DIR / "rust-race" / "target" / "release" / "graph-race"
BASELINE_PATH = REPO_ROOT / "contracts" / "graph.baseline.json"

RSS_RE = re.compile(r"^\s*(\d+)\s+maximum resident set size", re.MULTILINE)


def run_once(cmd: list[str]) -> tuple[dict, float, float]:
    """Run a command under `/usr/bin/time -l`, returning (parsed_json, wall_sec, peak_rss_mib)."""
    t0 = time.perf_counter()
    proc = subprocess.run(
        ["/usr/bin/time", "-l", *cmd],
        capture_output=True,
        text=True,
        check=False,
    )
    wall_sec = time.perf_counter() - t0
    if proc.returncode != 0:
        raise RuntimeError(
            f"Command failed (rc={proc.returncode}): {' '.join(cmd)}\nSTDERR:\n{proc.stderr}"
        )
    data = json.loads(proc.stdout)
    rss_match = RSS_RE.search(proc.stderr)
    # On macOS, /usr/bin/time -l reports maximum resident set size in bytes
    peak_rss_mib = (int(rss_match.group(1)) / (1024.0 * 1024.0)) if rss_match else 0.0
    return data, wall_sec, peak_rss_mib


def main() -> None:
    parser = argparse.ArgumentParser(description="Run Phase 3A Graph Engine Race")
    parser.add_argument("--runs", type=int, default=3)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    baseline = json.loads(BASELINE_PATH.read_text(encoding="utf-8"))

    datasets = [
        ("real_corpus", RACE_DIR / "data" / "real_corpus"),
        ("synthetic_sbm_100k", RACE_DIR / "data" / "synthetic_sbm_100k"),
    ]
    candidates = [
        (
            "A: Python (python-louvain + legacy layout)",
            "MIT/BSD (NetworkX BSD-3, python-louvain BSD-3)",
            lambda ds_path: [
                str(PYTHON_BIN),
                str(RACE_DIR / "scripts" / "run_candidate_a.py"),
                "--input",
                str(ds_path),
                "--seed",
                str(args.seed),
            ],
        ),
        (
            "B: Rust Native (CSR + Leiden + BH-FA2)",
            "MIT / Apache-2.0",
            lambda ds_path: [
                str(RUST_BIN),
                "--engine",
                "rust-native",
                "--input",
                str(ds_path),
                "--seed",
                str(args.seed),
            ],
        ),
        (
            "C: Rust + igraph 1.0.1 C (Leiden + DrL)",
            "GPL-2.0-or-later (copyleft)",
            lambda ds_path: [
                str(RUST_BIN),
                "--engine",
                "rust-igraph",
                "--input",
                str(ds_path),
                "--seed",
                str(args.seed),
            ],
        ),
    ]

    summary_rows: list[dict] = []

    for ds_name, ds_path in datasets:
        for cand_name, licence, build_cmd in candidates:
            print(f"\n>>> Running {cand_name} on {ds_name} ({args.runs} runs, seed={args.seed})...", flush=True)
            cmd = build_cmd(ds_path)
            run_outputs: list[dict] = []
            wall_secs: list[float] = []
            rss_mibs: list[float] = []

            for r in range(args.runs):
                out, wall_s, rss_mib = run_once(cmd)
                run_outputs.append(out)
                wall_secs.append(wall_s)
                rss_mibs.append(rss_mib)
                print(
                    f"  run {r + 1}/{args.runs}: compute={out['total_compute_sec']:.4f}s "
                    f"(comm={out['comm_sec']:.4f}s, metrics={out['metrics_sec']:.4f}s, layout={out['layout_sec']:.4f}s), "
                    f"wall={wall_s:.4f}s, rss={rss_mib:.1f} MiB, Q={out['modularity']}, "
                    f"nmi={out['nmi']}, hash={out['output_hash']}",
                    flush=True,
                )

            first = run_outputs[0]
            # Strict determinism check across runs (metrics + coordinate/partition/pagerank hash)
            metrics_equal = all(
                (
                    o["modularity"] == first["modularity"]
                    and o["homophily"] == first["homophily"]
                    and o["nmi"] == first["nmi"]
                    and o["communities_count"] == first["communities_count"]
                    and o["giant_component_size"] == first["giant_component_size"]
                    and o["avg_clustering"] == first["avg_clustering"]
                )
                for o in run_outputs[1:]
            )
            hash_equal = all(o["output_hash"] == first["output_hash"] for o in run_outputs[1:])

            gate_pass = None
            if ds_name == "real_corpus":
                b_g = baseline["graph"]
                b_gates = baseline["gates"]
                gate_pass = (
                    first["node_count"] == b_g["node_count"]
                    and first["edge_count"] == b_g["edge_count"]
                    and first["modularity"] >= b_gates["modularity_min"]
                    and abs(first["homophily"] - b_g["homophily"]) <= b_gates["homophily_tolerance"]
                    and first["coord_min"] >= b_gates["coord_bounds"][0] - 1e-3
                    and first["coord_max"] <= b_gates["coord_bounds"][1] + 1e-3
                    and metrics_equal
                )

            row = {
                "candidate": cand_name,
                "dataset": ds_name,
                "licence": licence,
                "seed": args.seed,
                "node_count": first["node_count"],
                "edge_count": first["edge_count"],
                "modularity": first["modularity"],
                "homophily": first["homophily"],
                "nmi": first["nmi"],
                "communities_count": first["communities_count"],
                "giant_component_size": first["giant_component_size"],
                "avg_degree": first["avg_degree"],
                "avg_clustering": first["avg_clustering"],
                "clustering_skipped": first["clustering_skipped"],
                "coord_bounds": [first["coord_min"], first["coord_max"]],
                "mean_compute_sec": round(statistics.mean(o["total_compute_sec"] for o in run_outputs), 4),
                "mean_comm_sec": round(statistics.mean(o["comm_sec"] for o in run_outputs), 4),
                "mean_metrics_sec": round(statistics.mean(o["metrics_sec"] for o in run_outputs), 4),
                "mean_layout_sec": round(statistics.mean(o["layout_sec"] for o in run_outputs), 4),
                "mean_wall_sec": round(statistics.mean(wall_secs), 4),
                "peak_rss_mib": round(max(rss_mibs), 1),
                "deterministic_metrics": metrics_equal,
                "deterministic_exact_hash": hash_equal,
                "output_hash": first["output_hash"],
                "baseline_gate_pass": gate_pass,
                "nodes_per_sec": round(
                    first["node_count"]
                    / max(1e-6, statistics.mean(o["total_compute_sec"] for o in run_outputs)),
                    1,
                ),
            }
            summary_rows.append(row)

    out_path = RACE_DIR / "data" / "race_results.json"
    out_path.write_text(json.dumps(summary_rows, indent=2) + "\n", encoding="utf-8")
    print(f"\nSaved full race results to {out_path}")


if __name__ == "__main__":
    main()
