use std::collections::VecDeque;

use rand::rngs::StdRng;
use rand::seq::SliceRandom;
use rand::{Rng, SeedableRng};

use crate::csr::UndirectedCsr;

/// Pure-Rust deterministic Multi-Level Leiden community detection optimizing Newman-Girvan
/// modularity (Traag, Waltman & van Eck, 2019).
///
/// Guarantees every community is internally connected via the Leiden refinement phase and
/// relabels final communities descending by size (0 = largest, ties broken by smallest node ID).
pub fn leiden_modularity(graph: &UndirectedCsr, resolution: f64, seed: u64) -> (Vec<usize>, f64) {
    let n = graph.n;
    if n == 0 {
        return (Vec::new(), 0.0);
    }
    if graph.total_weight <= 0.0 {
        return ((0..n).collect(), 0.0);
    }

    let mut rng = StdRng::seed_from_u64(seed);
    let mut best_partition: Vec<usize> = (0..n).collect();
    let mut best_q = graph.modularity(&best_partition);

    // Outer Leiden iterations (equivalent to igraph n_iterations = -1 until convergence)
    for _iter in 0..10 {
        let candidate = leiden_one_iteration(graph, &best_partition, resolution, &mut rng);
        let q = graph.modularity(&candidate);
        if q > best_q + 1e-7 {
            best_partition = candidate;
            best_q = q;
        } else {
            break;
        }
    }

    let final_partition = relabel_descending_by_size(&best_partition);
    let final_q = graph.modularity(&final_partition);
    (final_partition, final_q)
}

fn leiden_one_iteration(
    root_graph: &UndirectedCsr,
    initial_partition: &[usize],
    resolution: f64,
    rng: &mut StdRng,
) -> Vec<usize> {
    let n_orig = root_graph.n;
    let mut current_graph = root_graph.clone();
    let mut current_part = compact_labels(initial_partition);
    // Maps each original node `0..n_orig` to its current super-node index in `current_graph`
    let mut orig_to_cur: Vec<usize> = (0..n_orig).collect();

    loop {
        // Phase 1: Fast Local Moving (queue-based)
        fast_local_move(&current_graph, &mut current_part, resolution, rng);
        current_part = compact_labels(&current_part);
        let num_coarse = current_part.iter().copied().max().map_or(0, |m| m + 1);

        if num_coarse == current_graph.n {
            // Every node is in its own community; cannot aggregate further
            break;
        }

        // Phase 2: Leiden Refinement inside each coarse community
        let refined = refine_partition(&current_graph, &current_part, num_coarse, resolution, rng);
        let num_refined = refined.iter().copied().max().map_or(0, |m| m + 1);

        if num_refined == current_graph.n {
            // Refinement kept every node separate; stop here with Phase 1 coarse partition
            break;
        }

        // Update mapping from original nodes to new refined super-nodes
        for slot in &mut orig_to_cur {
            *slot = refined[*slot];
        }

        // Preserve coarse partition as initial partition for the aggregated super-graph
        let mut next_part = vec![0usize; num_refined];
        for (u, &r) in refined.iter().enumerate() {
            next_part[r] = current_part[u];
        }

        // Phase 3: Aggregate graph on refined communities
        current_graph = current_graph.aggregate(&refined, num_refined);
        current_part = compact_labels(&next_part);
    }

    // Project final coarse partition back onto original nodes
    orig_to_cur.into_iter().map(|s| current_part[s]).collect()
}

/// Queue-based Fast Local Moving optimizing modularity with O(deg(u)) per popped node.
fn fast_local_move(
    graph: &UndirectedCsr,
    partition: &mut [usize],
    resolution: f64,
    rng: &mut StdRng,
) {
    let n = graph.n;
    let two_m = graph.total_weight;
    if n <= 1 || two_m <= 0.0 {
        return;
    }

    let max_c = partition.iter().copied().max().unwrap_or(0).max(n);
    let mut tot_deg = vec![0.0f64; max_c + 1];
    let mut comm_size = vec![0usize; max_c + 1];
    for u in 0..n {
        let c = partition[u];
        tot_deg[c] += graph.degrees[u];
        comm_size[c] += 1;
    }

    // Track empty community IDs so a node can split off into its own singleton if profitable
    let mut empty_comms: Vec<usize> = (0..=max_c).filter(|&c| comm_size[c] == 0).collect();

    let mut order: Vec<usize> = (0..n).collect();
    order.shuffle(rng);
    let mut queue: VecDeque<usize> = order.into_iter().collect();
    let mut in_queue = vec![true; n];

    // Reusable O(deg) scratch space
    let mut comm_weights = vec![0.0f64; max_c + 1];
    let mut touched: Vec<usize> = Vec::with_capacity(64);
    let mut moves_guard = 0usize;
    let max_moves = n.saturating_mul(64).max(10_000);

    while let Some(u) = queue.pop_front() {
        in_queue[u] = false;
        let k_u = graph.degrees[u];
        if k_u <= 0.0 {
            continue;
        }

        let old_c = partition[u];
        let (nbrs, wts) = graph.neighbors_of(u);

        touched.clear();
        for (&v_u32, &w) in nbrs.iter().zip(wts.iter()) {
            let v = v_u32 as usize;
            if v == u {
                continue; // self-loop stays with u regardless of target community
            }
            let cv = partition[v];
            if comm_weights[cv] == 0.0 {
                touched.push(cv);
            }
            comm_weights[cv] += w;
        }

        let k_old = comm_weights[old_c];
        let old_tot_without_u = tot_deg[old_c] - k_u;

        // Evaluate candidate target communities (sorted for strict determinism)
        touched.sort_unstable();
        let mut best_c = old_c;
        let mut best_gain = 0.0f64;

        for &cand_c in &touched {
            if cand_c == old_c {
                continue;
            }
            let k_new = comm_weights[cand_c];
            let gain = (k_new - k_old) - resolution * k_u * (tot_deg[cand_c] - old_tot_without_u) / two_m;
            if gain > best_gain + 1e-12 {
                best_gain = gain;
                best_c = cand_c;
            }
        }

        // Also check moving into a new empty singleton community (if old_c has >1 member)
        if comm_size[old_c] > 1
            && let Some(&empty_c) = empty_comms.last()
        {
            let gain = (0.0 - k_old) - resolution * k_u * (0.0 - old_tot_without_u) / two_m;
            if gain > best_gain + 1e-12 {
                best_c = empty_c;
            }
        }

        // Clear scratch weights
        for &c in &touched {
            comm_weights[c] = 0.0;
        }

        if best_c != old_c {
            if comm_size[best_c] == 0 {
                empty_comms.pop();
            }
            tot_deg[old_c] -= k_u;
            comm_size[old_c] -= 1;
            if comm_size[old_c] == 0 {
                tot_deg[old_c] = 0.0;
                empty_comms.push(old_c);
            }

            partition[u] = best_c;
            tot_deg[best_c] += k_u;
            comm_size[best_c] += 1;

            for &v_u32 in nbrs {
                let v = v_u32 as usize;
                if v != u && partition[v] != best_c && !in_queue[v] {
                    in_queue[v] = true;
                    queue.push_back(v);
                }
            }

            moves_guard += 1;
            if moves_guard >= max_moves {
                break;
            }
        }
    }
}

/// Leiden refinement phase: within each coarse community S, starts from singletons and merges
/// well-connected nodes into well-connected sub-communities inside S, guaranteeing every refined
/// community is internally connected (Traag et al., 2019).
fn refine_partition(
    graph: &UndirectedCsr,
    coarse: &[usize],
    num_coarse: usize,
    resolution: f64,
    rng: &mut StdRng,
) -> Vec<usize> {
    let n = graph.n;
    let two_m = graph.total_weight;
    let theta = 0.01f64;

    let mut members: Vec<Vec<usize>> = vec![Vec::new(); num_coarse];
    for (u, &c) in coarse.iter().enumerate() {
        members[c].push(u);
    }

    // Start every node in its own singleton refined sub-community
    let mut refined: Vec<usize> = (0..n).collect();
    let mut sub_deg: Vec<f64> = graph.degrees.clone();
    let mut sub_size: Vec<usize> = vec![1; n];

    // Weight from each node u to other nodes in the same coarse community S
    let mut node_conn_in_s = vec![0.0f64; n];
    for u in 0..n {
        let cu = coarse[u];
        let (nbrs, wts) = graph.neighbors_of(u);
        let mut s_w = 0.0;
        for (&v_u32, &w) in nbrs.iter().zip(wts.iter()) {
            let v = v_u32 as usize;
            if v != u && coarse[v] == cu {
                s_w += w;
            }
        }
        node_conn_in_s[u] = s_w;
    }
    // Weight of edges between refined sub-community T and (S \ T)
    let mut sub_conn_to_s = node_conn_in_s.clone();

    // Reusable O(deg) scratch
    let mut cand_weights = vec![0.0f64; n];
    let mut touched: Vec<usize> = Vec::with_capacity(64);
    let mut choices: Vec<(usize, f64)> = Vec::with_capacity(32);

    for (cid, nodes) in members.iter_mut().enumerate() {
        if nodes.len() <= 1 {
            continue;
        }
        let coarse_tot: f64 = nodes.iter().map(|&u| graph.degrees[u]).sum();
        nodes.shuffle(rng);

        for &u in nodes.iter() {
            // Only visit nodes still in their own singleton sub-community
            if sub_size[refined[u]] != 1 {
                continue;
            }
            let k_u = graph.degrees[u];
            // Check well-connectedness of u inside S
            if node_conn_in_s[u] + 1e-12 < resolution * k_u * (coarse_tot - k_u) / two_m {
                continue;
            }

            let my_sub = refined[u];
            let (nbrs, wts) = graph.neighbors_of(u);
            touched.clear();
            for (&v_u32, &w) in nbrs.iter().zip(wts.iter()) {
                let v = v_u32 as usize;
                if v == u || coarse[v] != cid {
                    continue;
                }
                let rv = refined[v];
                if rv == my_sub {
                    continue;
                }
                if cand_weights[rv] == 0.0 {
                    touched.push(rv);
                }
                cand_weights[rv] += w;
            }

            if touched.is_empty() {
                continue;
            }
            touched.sort_unstable();
            choices.clear();

            for &t in &touched {
                let deg_t = sub_deg[t];
                // Target sub-community T must itself be well-connected in S
                if sub_conn_to_s[t] + 1e-12 < resolution * deg_t * (coarse_tot - deg_t) / two_m {
                    continue;
                }
                let w_ut = cand_weights[t];
                let gain = w_ut - resolution * k_u * deg_t / two_m;
                if gain > 1e-12 {
                    choices.push((t, gain));
                }
            }

            let chosen_t = if choices.is_empty() {
                None
            } else if choices.len() == 1 {
                Some(choices[0].0)
            } else {
                // Numerically stable Boltzmann sampling exp(gain / theta) (Traag et al. 2019)
                let max_gain = choices
                    .iter()
                    .map(|&(_, g)| g)
                    .fold(f64::NEG_INFINITY, f64::max);
                let mut total_prob = 0.0;
                let mut cum_probs = Vec::with_capacity(choices.len());
                for &(_, g) in &choices {
                    let p = ((g - max_gain) / theta).clamp(-700.0, 0.0).exp();
                    total_prob += p;
                    cum_probs.push(total_prob);
                }
                let r: f64 = rng.random::<f64>() * total_prob;
                let idx = cum_probs
                    .iter()
                    .position(|&cp| r <= cp)
                    .unwrap_or(choices.len() - 1);
                Some(choices[idx].0)
            };

            if let Some(target_t) = chosen_t {
                let w_ut = cand_weights[target_t];
                refined[u] = target_t;
                sub_size[my_sub] = 0;
                sub_deg[my_sub] = 0.0;
                sub_conn_to_s[my_sub] = 0.0;

                sub_size[target_t] += 1;
                sub_deg[target_t] += k_u;
                sub_conn_to_s[target_t] += node_conn_in_s[u] - 2.0 * w_ut;
            }

            for &t in &touched {
                cand_weights[t] = 0.0;
            }
        }
    }

    compact_labels(&refined)
}

fn compact_labels(labels: &[usize]) -> Vec<usize> {
    let n = labels.len();
    if n == 0 {
        return Vec::new();
    }
    let max_l = labels.iter().copied().max().unwrap_or(0);
    let mut remap = vec![usize::MAX; max_l + 1];
    let mut next = 0usize;
    let mut out = Vec::with_capacity(n);
    for &l in labels {
        if remap[l] == usize::MAX {
            remap[l] = next;
            next += 1;
        }
        out.push(remap[l]);
    }
    out
}

/// Relabel communities descending by size (0 = largest), breaking size ties by smallest member node ID.
pub fn relabel_descending_by_size(labels: &[usize]) -> Vec<usize> {
    let n = labels.len();
    if n == 0 {
        return Vec::new();
    }
    let max_l = labels.iter().copied().max().unwrap_or(0);
    let mut counts = vec![0usize; max_l + 1];
    let mut min_node = vec![usize::MAX; max_l + 1];
    for (u, &c) in labels.iter().enumerate() {
        counts[c] += 1;
        if u < min_node[c] {
            min_node[c] = u;
        }
    }

    let mut present: Vec<(usize, usize, usize)> = counts
        .iter()
        .enumerate()
        .filter(|&(_, &cnt)| cnt > 0)
        .map(|(cid, &cnt)| (cid, cnt, min_node[cid]))
        .collect();

    present.sort_unstable_by(|a, b| b.1.cmp(&a.1).then_with(|| a.2.cmp(&b.2)));

    let mut remap = vec![0usize; max_l + 1];
    for (new_id, &(old_id, _, _)) in present.iter().enumerate() {
        remap[old_id] = new_id;
    }
    labels.iter().map(|&c| remap[c]).collect()
}
