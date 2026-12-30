use std::collections::HashMap;
use std::fs::File;
use std::io::{BufRead, BufReader};
use std::path::Path;

use serde::Deserialize;

#[derive(Debug, Deserialize)]
pub struct DatasetMeta {
    pub name: String,
    pub node_count: usize,
    pub edge_count: usize,
    #[serde(default)]
    pub has_ground_truth: bool,
}

#[derive(Debug, Clone)]
pub struct DirectedGraph {
    pub name: String,
    pub has_ground_truth: bool,
    pub n: usize,
    pub m: usize,
    pub ids: Vec<String>,
    pub labels: Vec<u32>,
    pub citations: Vec<u32>,
    pub edges_src: Vec<u32>,
    pub edges_dst: Vec<u32>,
    pub out_offsets: Vec<usize>,
    pub out_neighbors: Vec<u32>,
    pub in_offsets: Vec<usize>,
    pub in_neighbors: Vec<u32>,
}

#[derive(Debug, Clone)]
pub struct UndirectedCsr {
    pub n: usize,
    /// Number of unique undirected edges (non-self-loop edges in simple graphs).
    pub unique_edges: usize,
    /// Compressed row offsets of length `n + 1`.
    pub offsets: Vec<usize>,
    /// Neighbor indices (sorted ascending per node).
    pub neighbors: Vec<u32>,
    /// Edge weights aligned with `neighbors`. Self-loops store `2 * internal_weight`.
    pub weights: Vec<f64>,
    /// Weighted degree `k_i = sum_j A_ij` for each node.
    pub degrees: Vec<f64>,
    /// Total weight `2m = sum_i k_i`.
    pub total_weight: f64,
}

impl DirectedGraph {
    pub fn from_tsv_dir(dir: &Path) -> Result<Self, String> {
        let meta_str = std::fs::read_to_string(dir.join("meta.json"))
            .map_err(|e| format!("failed to read meta.json: {e}"))?;
        let meta: DatasetMeta =
            serde_json::from_str(&meta_str).map_err(|e| format!("invalid meta.json: {e}"))?;

        let mut ids = Vec::with_capacity(meta.node_count);
        let mut labels = Vec::with_capacity(meta.node_count);
        let mut citations = Vec::with_capacity(meta.node_count);

        let nodes_file =
            File::open(dir.join("nodes.tsv")).map_err(|e| format!("failed to open nodes.tsv: {e}"))?;
        for line in BufReader::new(nodes_file).lines() {
            let line = line.map_err(|e| format!("read error in nodes.tsv: {e}"))?;
            if line.is_empty() {
                continue;
            }
            let mut parts = line.split('\t');
            let _idx = parts.next().ok_or("missing idx")?;
            let id = parts.next().ok_or("missing id")?.to_string();
            let label: u32 = parts
                .next()
                .ok_or("missing label")?
                .parse()
                .map_err(|e| format!("bad label: {e}"))?;
            let cites: u32 = parts
                .next()
                .ok_or("missing citations")?
                .parse()
                .map_err(|e| format!("bad citations: {e}"))?;
            ids.push(id);
            labels.push(label);
            citations.push(cites);
        }

        let n = ids.len();
        let mut edges_src = Vec::with_capacity(meta.edge_count);
        let mut edges_dst = Vec::with_capacity(meta.edge_count);

        let edges_file =
            File::open(dir.join("edges.tsv")).map_err(|e| format!("failed to open edges.tsv: {e}"))?;
        for line in BufReader::new(edges_file).lines() {
            let line = line.map_err(|e| format!("read error in edges.tsv: {e}"))?;
            if line.is_empty() {
                continue;
            }
            let mut parts = line.split('\t');
            let u: u32 = parts
                .next()
                .ok_or("missing src")?
                .parse()
                .map_err(|e| format!("bad src: {e}"))?;
            let v: u32 = parts
                .next()
                .ok_or("missing dst")?
                .parse()
                .map_err(|e| format!("bad dst: {e}"))?;
            if (u as usize) < n && (v as usize) < n && u != v {
                edges_src.push(u);
                edges_dst.push(v);
            }
        }

        Ok(Self::from_parts(
            meta.name,
            meta.has_ground_truth,
            ids,
            labels,
            citations,
            edges_src,
            edges_dst,
        ))
    }

    pub fn from_parts(
        name: String,
        has_ground_truth: bool,
        ids: Vec<String>,
        labels: Vec<u32>,
        citations: Vec<u32>,
        edges_src: Vec<u32>,
        edges_dst: Vec<u32>,
    ) -> Self {
        let n = ids.len();
        let m = edges_src.len();

        let mut out_deg = vec![0usize; n];
        let mut in_deg = vec![0usize; n];
        for (&u, &v) in edges_src.iter().zip(edges_dst.iter()) {
            out_deg[u as usize] += 1;
            in_deg[v as usize] += 1;
        }

        let mut out_offsets = vec![0usize; n + 1];
        let mut in_offsets = vec![0usize; n + 1];
        for i in 0..n {
            out_offsets[i + 1] = out_offsets[i] + out_deg[i];
            in_offsets[i + 1] = in_offsets[i] + in_deg[i];
        }

        let mut out_neighbors = vec![0u32; m];
        let mut in_neighbors = vec![0u32; m];
        let mut out_pos = out_offsets[..n].to_vec();
        let mut in_pos = in_offsets[..n].to_vec();

        for (&u, &v) in edges_src.iter().zip(edges_dst.iter()) {
            out_neighbors[out_pos[u as usize]] = v;
            out_pos[u as usize] += 1;
            in_neighbors[in_pos[v as usize]] = u;
            in_pos[v as usize] += 1;
        }

        Self {
            name,
            has_ground_truth,
            n,
            m,
            ids,
            labels,
            citations,
            edges_src,
            edges_dst,
            out_offsets,
            out_neighbors,
            in_offsets,
            in_neighbors,
        }
    }

    /// Build a simple undirected CSR graph (collapsing reciprocal directed edges, removing self-loops),
    /// matching `G_dir.to_undirected()` in NetworkX.
    pub fn to_undirected_csr(&self) -> UndirectedCsr {
        let n = self.n;
        let mut raw_adj: Vec<Vec<u32>> = vec![Vec::new(); n];
        for (&u, &v) in self.edges_src.iter().zip(self.edges_dst.iter()) {
            if u != v {
                raw_adj[u as usize].push(v);
                raw_adj[v as usize].push(u);
            }
        }

        let mut offsets = vec![0usize; n + 1];
        for i in 0..n {
            raw_adj[i].sort_unstable();
            raw_adj[i].dedup();
            offsets[i + 1] = offsets[i] + raw_adj[i].len();
        }

        let total_entries = offsets[n];
        let mut neighbors = Vec::with_capacity(total_entries);
        let mut weights = Vec::with_capacity(total_entries);
        let mut degrees = vec![0.0f64; n];

        for (i, nbrs) in raw_adj.into_iter().enumerate() {
            degrees[i] = nbrs.len() as f64;
            for v in nbrs {
                neighbors.push(v);
                weights.push(1.0);
            }
        }

        let total_weight: f64 = degrees.iter().sum();
        UndirectedCsr {
            n,
            unique_edges: total_entries / 2,
            offsets,
            neighbors,
            weights,
            degrees,
            total_weight,
        }
    }
}

impl UndirectedCsr {
    #[inline]
    pub fn neighbors_of(&self, u: usize) -> (&[u32], &[f64]) {
        let start = self.offsets[u];
        let end = self.offsets[u + 1];
        (&self.neighbors[start..end], &self.weights[start..end])
    }

    /// Exact Newman-Girvan modularity Q for the given partition (supports self-loops & weights).
    pub fn modularity(&self, partition: &[usize]) -> f64 {
        if self.total_weight <= 0.0 || self.n == 0 {
            return 0.0;
        }
        let two_m = self.total_weight;
        let max_c = partition.iter().copied().max().unwrap_or(0) + 1;
        let mut internal = vec![0.0f64; max_c];
        let mut tot_deg = vec![0.0f64; max_c];

        for u in 0..self.n {
            let cu = partition[u];
            tot_deg[cu] += self.degrees[u];
            let (nbrs, wts) = self.neighbors_of(u);
            for (&v, &w) in nbrs.iter().zip(wts.iter()) {
                if partition[v as usize] == cu {
                    internal[cu] += w;
                }
            }
        }

        let mut q = 0.0f64;
        for c in 0..max_c {
            if tot_deg[c] > 0.0 {
                q += (internal[c] / two_m) - (tot_deg[c] / two_m).powi(2);
            }
        }
        q
    }

    /// Contract graph by super-node assignment `node_to_super` (in `0..num_super`),
    /// preserving exact adjacency matrix sums `A'_{CD}` (including self-loops `A'_{CC}`).
    pub fn aggregate(&self, node_to_super: &[usize], num_super: usize) -> UndirectedCsr {
        let mut members: Vec<Vec<usize>> = vec![Vec::new(); num_super];
        for (u, &s) in node_to_super.iter().enumerate() {
            members[s].push(u);
        }

        let mut offsets = vec![0usize; num_super + 1];
        let mut neighbors = Vec::new();
        let mut weights = Vec::new();
        let mut degrees = vec![0.0f64; num_super];
        let mut accum: HashMap<usize, f64> = HashMap::new();
        let mut pairs: Vec<(u32, f64)> = Vec::new();

        for (s, nodes) in members.iter().enumerate() {
            accum.clear();
            for &u in nodes {
                let (nbrs, wts) = self.neighbors_of(u);
                for (&v, &w) in nbrs.iter().zip(wts.iter()) {
                    let sv = node_to_super[v as usize];
                    *accum.entry(sv).or_insert(0.0) += w;
                }
            }
            pairs.clear();
            let mut deg_s = 0.0;
            for (&sv, &w) in &accum {
                pairs.push((sv as u32, w));
                deg_s += w;
            }
            pairs.sort_unstable_by_key(|&(v, _)| v);
            degrees[s] = deg_s;
            for &(v, w) in &pairs {
                neighbors.push(v);
                weights.push(w);
            }
            offsets[s + 1] = neighbors.len();
        }

        let total_weight: f64 = degrees.iter().sum();
        UndirectedCsr {
            n: num_super,
            unique_edges: 0,
            offsets,
            neighbors,
            weights,
            degrees,
            total_weight,
        }
    }
}
