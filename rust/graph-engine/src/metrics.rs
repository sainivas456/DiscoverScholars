use std::sync::atomic::{AtomicU64, Ordering};

use rayon::prelude::*;

use crate::csr::{DirectedGraph, UndirectedCsr};

/// Iterative DFS connected components returning `(in_giant_component, giant_component_size)`.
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
/// dangling-node redistribution and L1 tolerance `tol`.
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

/// Exact average local clustering coefficient matching `nx.average_clustering(G_undir)`.
///
/// Uses Chiba-Nishizeki degree-oriented triangle counting over sorted CSR slices, parallelized
/// via Rayon with deterministic sequential summation.
pub fn exact_average_clustering(undir: &UndirectedCsr) -> f64 {
    let n = undir.n;
    if n == 0 || undir.unique_edges == 0 {
        return 0.0;
    }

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

/// Directed domain homophily: fraction of directed citation edges connecting papers in the same `primary_domain`.
pub fn directed_domain_homophily(dir: &DirectedGraph) -> f64 {
    if dir.m == 0 {
        return 0.0;
    }
    let same = dir
        .edges_src
        .iter()
        .zip(dir.edges_dst.iter())
        .filter(|&(&u, &v)| dir.domains[u as usize] == dir.domains[v as usize])
        .count();
    (same as f64) / (dir.m as f64)
}
