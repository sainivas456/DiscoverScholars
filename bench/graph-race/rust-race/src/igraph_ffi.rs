#[cfg(feature = "igraph")]
use std::time::Instant;

#[cfg(feature = "igraph")]
use crate::csr::DirectedGraph;
#[cfg(feature = "igraph")]
use crate::leiden::relabel_descending_by_size;
#[cfg(feature = "igraph")]
use crate::metrics::{directed_homophily, normalized_mutual_information};
#[cfg(feature = "igraph")]
use crate::{RaceOutput, compute_output_hash};

#[cfg(feature = "igraph")]
#[repr(C)]
#[derive(Default)]
struct IgraphRaceResult {
    status: i32,
    communities_count: i64,
    giant_component_size: i64,
    modularity: f64,
    avg_degree: f64,
    avg_clustering: f64,
    comm_sec: f64,
    metrics_sec: f64,
    layout_sec: f64,
}

#[cfg(feature = "igraph")]
unsafe extern "C" {
    fn run_igraph_race_c(
        n_nodes: i64,
        n_edges: i64,
        src_edges: *const i64,
        dst_edges: *const i64,
        seed: u64,
        out_membership: *mut i64,
        out_pagerank: *mut f64,
        out_x: *mut f64,
        out_y: *mut f64,
        out_res: *mut IgraphRaceResult,
    ) -> i32;
}

#[cfg(feature = "igraph")]
pub fn run_candidate_c_igraph(
    dir: &DirectedGraph,
    seed: u64,
    load_sec: f64,
) -> Result<RaceOutput, String> {
    let t0 = Instant::now();
    let n = dir.n;
    let m = dir.m;

    let src_i64: Vec<i64> = dir.edges_src.iter().map(|&x| i64::from(x)).collect();
    let dst_i64: Vec<i64> = dir.edges_dst.iter().map(|&x| i64::from(x)).collect();

    let mut raw_mem = vec![0i64; n];
    let mut pagerank = vec![0.0f64; n];
    let mut xs = vec![0.0f64; n];
    let mut ys = vec![0.0f64; n];
    let mut c_res = IgraphRaceResult::default();

    let rc = unsafe {
        run_igraph_race_c(
            n as i64,
            m as i64,
            src_i64.as_ptr(),
            dst_i64.as_ptr(),
            seed,
            raw_mem.as_mut_ptr(),
            pagerank.as_mut_ptr(),
            xs.as_mut_ptr(),
            ys.as_mut_ptr(),
            &mut c_res,
        )
    };
    if rc != 0 || c_res.status != 0 {
        return Err(format!(
            "libigraph shim failed with rc={rc}, status={}",
            c_res.status
        ));
    }

    let mem_usize: Vec<usize> = raw_mem.into_iter().map(|v| v as usize).collect();
    let partition = relabel_descending_by_size(&mem_usize);
    let homophily = directed_homophily(dir);
    let total_compute_sec = t0.elapsed().as_secs_f64();

    let nmi = if dir.has_ground_truth {
        Some((normalized_mutual_information(&dir.labels, &partition) * 10000.0).round() / 10000.0)
    } else {
        None
    };

    let coord_min = xs
        .iter()
        .chain(ys.iter())
        .copied()
        .fold(f64::INFINITY, f64::min);
    let coord_max = xs
        .iter()
        .chain(ys.iter())
        .copied()
        .fold(f64::NEG_INFINITY, f64::max);

    let output_hash = compute_output_hash(&dir.ids, &partition, &xs, &ys, &pagerank);

    Ok(RaceOutput {
        engine: "candidate_c_rust_igraph_leiden".to_string(),
        dataset: dir.name.clone(),
        seed,
        node_count: n,
        edge_count: m,
        modularity: (c_res.modularity * 10000.0).round() / 10000.0,
        homophily: (homophily * 10000.0).round() / 10000.0,
        nmi,
        communities_count: c_res.communities_count as usize,
        giant_component_size: c_res.giant_component_size as usize,
        avg_degree: (c_res.avg_degree * 1000.0).round() / 1000.0,
        avg_clustering: (c_res.avg_clustering * 10000.0).round() / 10000.0,
        clustering_skipped: false,
        coord_min: if n > 0 {
            (coord_min * 1000.0).round() / 1000.0
        } else {
            0.0
        },
        coord_max: if n > 0 {
            (coord_max * 1000.0).round() / 1000.0
        } else {
            0.0
        },
        load_sec: (load_sec * 10000.0).round() / 10000.0,
        comm_sec: (c_res.comm_sec * 10000.0).round() / 10000.0,
        metrics_sec: (c_res.metrics_sec * 10000.0).round() / 10000.0,
        layout_sec: (c_res.layout_sec * 10000.0).round() / 10000.0,
        total_compute_sec: (total_compute_sec * 10000.0).round() / 10000.0,
        output_hash,
    })
}
