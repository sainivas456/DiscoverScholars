use std::collections::HashMap;

use rayon::prelude::*;

use crate::csr::{DirectedGraph, UndirectedCsr};

/// Iterative BFS connected components returning `(in_giant_component, giant_component_size)`.
pub fn giant_component(undir: &UndirectedCsr) -> (Vec<bool>, usize) {
    let n = undir.n;
    if n == 0 {
        return (Vec::new(), 0);
    }

    let mut comp_id = vec![usize::MAX; n];
    let mut comp_sizes: Vec<usize> = Vec::new();
    let mut stack: Vec<usize> = Vec::new();

    for start in 0..n {
        if comp_id[start] != usize::MAX {
            continue;
        }
        let cid = comp_sizes.len();
        comp_id[start] = cid;
        stack.push(start);
        let mut sz = 0usize;

        while let Some(u) = stack.pop() {
            sz += 1;
            let (nbrs, _) = undir.neighbors_of(u);
            for &v_u32 in nbrs {
                let v = v_u32 as usize;
                if comp_id[v] == usize::MAX {
                    comp_id[v] = cid;
                    stack.push(v);
                }
            }
        }
        comp_sizes.push(sz);
    }

    let (giant_cid, &giant_size) = comp_sizes
        .iter()
        .enumerate()
        .max_by_key(|&(_, sz)| sz)
        .unwrap_or((0, &0));

    let in_giant = comp_id.into_iter().map(|c| c == giant_cid).collect();
    (in_giant, giant_size)
}

/// Directed PageRank matching `nx.pagerank(G_dir, alpha=0.85, max_iter=50)` with uniform
/// dangling-node redistribution and L1 tolerance 1e-6.
pub fn directed_pagerank(dir: &DirectedGraph, alpha: f64, max_iter: usize, tol: f64) -> Vec<f64> {
    let n = dir.n;
    if n == 0 {
        return Vec::new();
    }
    let inv_n = 1.0 / (n as f64);
    let mut pr = vec![inv_n; n];
    let mut next = vec![0.0f64; n];

    let out_deg: Vec<f64> = (0..n)
        .map(|u| (dir.out_offsets[u + 1] - dir.out_offsets[u]) as f64)
        .collect();
    let dangling: Vec<usize> = (0..n).filter(|&u| out_deg[u] == 0.0).collect();

    for _ in 0..max_iter {
        let dangling_sum: f64 = dangling.iter().map(|&u| pr[u]).sum();
        let base = (1.0 - alpha) * inv_n + alpha * dangling_sum * inv_n;

        // Pull formulation (parallel, deterministic per node because each node sums its own in-neighbors)
        next.par_iter_mut().enumerate().for_each(|(v, slot)| {
            let start = dir.in_offsets[v];
            let end = dir.in_offsets[v + 1];
            let mut acc = 0.0;
            for &u_u32 in &dir.in_neighbors[start..end] {
                let u = u_u32 as usize;
                acc += pr[u] / out_deg[u];
            }
            *slot = base + alpha * acc;
        });

        let err: f64 = pr
            .iter()
            .zip(next.iter())
            .map(|(a, b)| (a - b).abs())
            .sum();
        std::mem::swap(&mut pr, &mut next);
        if err < (n as f64) * tol {
            break;
        }
    }
    pr
}

/// Exact average local clustering coefficient matching `nx.average_clustering(G_undir)` and
/// `igraph_transitivity_avglocal_undirected(..., IGRAPH_TRANSITIVITY_ZERO)`.
///
/// Uses Chiba-Nishizeki degree-oriented triangle counting over sorted CSR slices, parallelized
/// cleanly via Rayon with deterministic sequential final summation.
pub fn exact_average_clustering(undir: &UndirectedCsr) -> f64 {
    let n = undir.n;
    if n == 0 || undir.unique_edges == 0 {
        return 0.0;
    }

    // Build degree-oriented forward adjacency lists: edge u -> v iff deg(u) < deg(v) or (deg== & u<v).
    // Each triangle {u, v, w} is enumerated exactly once at the lowest-rank vertex u.
    let deg: Vec<usize> = (0..n)
        .map(|u| undir.offsets[u + 1] - undir.offsets[u])
        .collect();

    let fwd: Vec<Vec<u32>> = (0..n)
        .into_par_iter()
        .map(|u| {
            let du = deg[u];
            let (nbrs, _) = undir.neighbors_of(u);
            let mut out = Vec::new();
            for &v_u32 in nbrs {
                let v = v_u32 as usize;
                let dv = deg[v];
                if du < dv || (du == dv && u < v) {
                    out.push(v_u32);
                }
            }
            out
        })
        .collect();

    // Count triangles per node in parallel using atomic increments (exact integers -> 100% deterministic!)
    use std::sync::atomic::{AtomicU64, Ordering};
    let tri_counts: Vec<AtomicU64> = (0..n).map(|_| AtomicU64::new(0)).collect();

    (0..n).into_par_iter().for_each(|u| {
        let u_fwd = &fwd[u];
        if u_fwd.len() < 2 {
            return;
        }
        let mut local_u = 0u64;
        for &v_u32 in u_fwd {
            let v = v_u32 as usize;
            let v_fwd = &fwd[v];
            if v_fwd.is_empty() {
                continue;
            }
            // Sorted two-pointer intersection of u_fwd and v_fwd
            let mut i = 0usize;
            let mut j = 0usize;
            let mut local_v = 0u64;
            while i < u_fwd.len() && j < v_fwd.len() {
                let a = u_fwd[i];
                let b = v_fwd[j];
                if a == b {
                    local_u += 1;
                    local_v += 1;
                    tri_counts[a as usize].fetch_add(1, Ordering::Relaxed);
                    i += 1;
                    j += 1;
                } else if a < b {
                    i += 1;
                } else {
                    j += 1;
                }
            }
            if local_v > 0 {
                tri_counts[v].fetch_add(local_v, Ordering::Relaxed);
            }
        }
        if local_u > 0 {
            tri_counts[u].fetch_add(local_u, Ordering::Relaxed);
        }
    });

    // Sequential summation for deterministic floating-point precision
    let mut sum_clust = 0.0f64;
    for u in 0..n {
        let d = deg[u];
        if d >= 2 {
            let t = tri_counts[u].load(Ordering::Relaxed) as f64;
            sum_clust += (2.0 * t) / ((d * (d - 1)) as f64);
        }
    }
    sum_clust / (n as f64)
}

/// Directed domain/planted homophily: fraction of directed edges with identical node labels.
pub fn directed_homophily(dir: &DirectedGraph) -> f64 {
    if dir.m == 0 {
        return 0.0;
    }
    let same = dir
        .edges_src
        .iter()
        .zip(dir.edges_dst.iter())
        .filter(|&(&u, &v)| dir.labels[u as usize] == dir.labels[v as usize])
        .count();
    (same as f64) / (dir.m as f64)
}

/// Arithmetic-mean Normalized Mutual Information (NMI) matching
/// `sklearn.metrics.normalized_mutual_info_score(..., average_method="arithmetic")`.
pub fn normalized_mutual_information(y_true: &[u32], y_pred: &[usize]) -> f64 {
    let n = y_true.len();
    if n == 0 || y_pred.len() != n {
        return 0.0;
    }
    let n_f = n as f64;

    let mut true_counts: HashMap<u32, usize> = HashMap::new();
    let mut pred_counts: HashMap<usize, usize> = HashMap::new();
    let mut joint_counts: HashMap<(u32, usize), usize> = HashMap::new();

    for (&t, &p) in y_true.iter().zip(y_pred.iter()) {
        *true_counts.entry(t).or_insert(0) += 1;
        *pred_counts.entry(p).or_insert(0) += 1;
        *joint_counts.entry((t, p)).or_insert(0) += 1;
    }

    let h_true: f64 = true_counts
        .values()
        .map(|&c| {
            let p = (c as f64) / n_f;
            -p * p.ln()
        })
        .sum();
    let h_pred: f64 = pred_counts
        .values()
        .map(|&c| {
            let p = (c as f64) / n_f;
            -p * p.ln()
        })
        .sum();

    if h_true + h_pred <= 1e-15 {
        return 1.0;
    }

    let mut mi = 0.0f64;
    for (&(t, p), &nij) in &joint_counts {
        let p_ij = (nij as f64) / n_f;
        let p_i = (true_counts[&t] as f64) / n_f;
        let p_j = (pred_counts[&p] as f64) / n_f;
        mi += p_ij * (p_ij / (p_i * p_j)).ln();
    }

    (2.0 * mi / (h_true + h_pred)).clamp(0.0, 1.0)
}
