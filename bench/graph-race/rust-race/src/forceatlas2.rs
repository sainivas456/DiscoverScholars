use rand::rngs::StdRng;
use rand::{Rng, SeedableRng};
use rayon::prelude::*;

use crate::csr::UndirectedCsr;

/// Configuration for parallel Barnes-Hut ForceAtlas2 (Jacomy et al., 2014).
#[derive(Debug, Clone, Copy)]
pub struct ForceAtlas2Config {
    pub iterations: usize,
    pub barnes_hut_theta: f64,
    pub scaling_ratio: f64,
    pub gravity: f64,
    pub jitter_tolerance: f64,
    pub seed: u64,
}

impl Default for ForceAtlas2Config {
    fn default() -> Self {
        Self {
            iterations: 100,
            barnes_hut_theta: 1.2,
            scaling_ratio: 2.0,
            gravity: 1.0,
            jitter_tolerance: 1.0,
            seed: 42,
        }
    }
}

#[derive(Clone, Copy)]
struct QuadNode {
    cx: f64,
    cy: f64,
    half_size: f64,
    mass: f64,
    mass_x: f64,
    mass_y: f64,
    /// Index of single body if leaf with 1 node (`usize::MAX` if empty or internal)
    body: usize,
    /// Child indices in arena (`0` means empty child; root is always index `0`)
    children: [usize; 4],
    is_internal: bool,
}

impl QuadNode {
    #[inline]
    fn new(cx: f64, cy: f64, half_size: f64) -> Self {
        Self {
            cx,
            cy,
            half_size,
            mass: 0.0,
            mass_x: 0.0,
            mass_y: 0.0,
            body: usize::MAX,
            children: [0; 4],
            is_internal: false,
        }
    }

    #[inline]
    fn quadrant(&self, x: f64, y: f64) -> usize {
        let east = usize::from(x >= self.cx);
        let north = usize::from(y >= self.cy);
        (north << 1) | east
    }
}

struct QuadTree {
    nodes: Vec<QuadNode>,
}

impl QuadTree {
    fn new(capacity: usize) -> Self {
        Self {
            nodes: Vec::with_capacity(capacity),
        }
    }

    fn build(&mut self, pos_x: &[f64], pos_y: &[f64], masses: &[f64]) {
        self.nodes.clear();
        let n = pos_x.len();
        if n == 0 {
            return;
        }

        let mut min_x = f64::INFINITY;
        let mut max_x = f64::NEG_INFINITY;
        let mut min_y = f64::INFINITY;
        let mut max_y = f64::NEG_INFINITY;
        for i in 0..n {
            min_x = min_x.min(pos_x[i]);
            max_x = max_x.max(pos_x[i]);
            min_y = min_y.min(pos_y[i]);
            max_y = max_y.max(pos_y[i]);
        }

        let cx = 0.5 * (min_x + max_x);
        let cy = 0.5 * (min_y + max_y);
        let half_size = 0.5 * (max_x - min_x).max(max_y - min_y).max(1.0) * 1.02;
        self.nodes.push(QuadNode::new(cx, cy, half_size));

        for i in 0..n {
            self.insert(0, i, pos_x[i], pos_y[i], masses[i], pos_x, pos_y, masses, 0);
        }

        // Convert weighted sums to centers of mass
        for node in &mut self.nodes {
            if node.mass > 0.0 {
                node.mass_x /= node.mass;
                node.mass_y /= node.mass;
            }
        }
    }

    #[allow(clippy::too_many_arguments)]
    fn insert(
        &mut self,
        node_idx: usize,
        body_id: usize,
        x: f64,
        y: f64,
        mass: f64,
        pos_x: &[f64],
        pos_y: &[f64],
        masses: &[f64],
        depth: usize,
    ) {
        self.nodes[node_idx].mass += mass;
        self.nodes[node_idx].mass_x += x * mass;
        self.nodes[node_idx].mass_y += y * mass;

        // Guard against coincident points creating unbounded recursion
        if depth >= 28 {
            return;
        }

        if !self.nodes[node_idx].is_internal {
            let existing = self.nodes[node_idx].body;
            if existing == usize::MAX {
                self.nodes[node_idx].body = body_id;
                return;
            }
            // Subdivide leaf into internal node and re-insert existing body
            self.nodes[node_idx].is_internal = true;
            self.nodes[node_idx].body = usize::MAX;
            let ex = pos_x[existing];
            let ey = pos_y[existing];
            let em = masses[existing];
            let q_ex = self.nodes[node_idx].quadrant(ex, ey);
            let child_ex = self.ensure_child(node_idx, q_ex);
            self.insert(child_ex, existing, ex, ey, em, pos_x, pos_y, masses, depth + 1);
        }

        let q = self.nodes[node_idx].quadrant(x, y);
        let child = self.ensure_child(node_idx, q);
        self.insert(child, body_id, x, y, mass, pos_x, pos_y, masses, depth + 1);
    }

    #[inline]
    fn ensure_child(&mut self, parent_idx: usize, q: usize) -> usize {
        let existing = self.nodes[parent_idx].children[q];
        if existing != 0 {
            return existing;
        }
        let p = self.nodes[parent_idx];
        let hs = p.half_size * 0.5;
        let cx = if (q & 1) != 0 { p.cx + hs } else { p.cx - hs };
        let cy = if (q & 2) != 0 { p.cy + hs } else { p.cy - hs };
        let new_idx = self.nodes.len();
        self.nodes.push(QuadNode::new(cx, cy, hs));
        self.nodes[parent_idx].children[q] = new_idx;
        new_idx
    }

    /// Evaluate Barnes-Hut ForceAtlas2 degree-weighted repulsion on node `body_id` at `(x, y)`
    /// using an explicit stack (zero heap allocation, read-only & thread-safe).
    #[inline]
    fn compute_repulsion(
        &self,
        body_id: usize,
        x: f64,
        y: f64,
        mass_i: f64,
        theta_sq: f64,
        scaling_ratio: f64,
    ) -> (f64, f64) {
        if self.nodes.is_empty() {
            return (0.0, 0.0);
        }
        let mut fx = 0.0f64;
        let mut fy = 0.0f64;
        let mut stack = [0usize; 128];
        let mut sp = 1usize;
        stack[0] = 0;

        while sp > 0 {
            sp -= 1;
            let idx = stack[sp];
            let node = &self.nodes[idx];
            if node.mass <= 0.0 || (!node.is_internal && node.body == body_id) {
                continue;
            }

            let dx = x - node.mass_x;
            let dy = y - node.mass_y;
            let dist_sq = dx * dx + dy * dy;
            let size = node.half_size * 2.0;

            if !node.is_internal || (size * size) < theta_sq * dist_sq {
                if dist_sq > 1e-9 {
                    // ForceAtlas2 repulsion: F_r = kr * m_i * m_j / d (vector form: * dx / d^2)
                    let factor = scaling_ratio * mass_i * node.mass / dist_sq;
                    fx += dx * factor;
                    fy += dy * factor;
                }
            } else {
                for &child in &node.children {
                    if child != 0 && sp < stack.len() {
                        stack[sp] = child;
                        sp += 1;
                    }
                }
            }
        }
        (fx, fy)
    }
}

/// True ForceAtlas2 layout with Barnes-Hut quadtree repulsion, adaptive global speed / swing
/// damping (Jacomy et al., 2014), Rayon per-node parallelism, and strict seed determinism.
///
/// Output coordinates are centered and uniformly normalized into `[-1000.0, 1000.0]`.
pub fn forceatlas2_barnes_hut(
    undir: &UndirectedCsr,
    config: ForceAtlas2Config,
) -> (Vec<f64>, Vec<f64>) {
    let n = undir.n;
    if n == 0 {
        return (Vec::new(), Vec::new());
    }
    if n == 1 {
        return (vec![0.0], vec![0.0]);
    }

    let mut rng = StdRng::seed_from_u64(config.seed);
    let init_radius = (n as f64).sqrt() * 2.0;
    let mut pos_x = vec![0.0f64; n];
    let mut pos_y = vec![0.0f64; n];
    for i in 0..n {
        let r = init_radius * rng.random::<f64>().sqrt();
        let angle = rng.random::<f64>() * std::f64::consts::TAU;
        pos_x[i] = r * angle.cos();
        pos_y[i] = r * angle.sin();
    }

    // ForceAtlas2 node mass = deg(i) + 1
    let masses: Vec<f64> = (0..n)
        .map(|i| ((undir.offsets[i + 1] - undir.offsets[i]) as f64) + 1.0)
        .collect();

    let mut old_fx = vec![0.0f64; n];
    let mut old_fy = vec![0.0f64; n];
    let mut fx = vec![0.0f64; n];
    let mut fy = vec![0.0f64; n];

    let mut tree = QuadTree::new(n.saturating_mul(3).max(64));
    let theta_sq = config.barnes_hut_theta * config.barnes_hut_theta;
    let mut speed = 1.0f64;
    let speed_efficiency = 1.0f64;
    let max_rise = 0.5f64;

    for _iter in 0..config.iterations {
        tree.build(&pos_x, &pos_y, &masses);

        // Compute repulsion + attraction + gravity in parallel per node (strictly deterministic!)
        fx.par_iter_mut()
            .zip(fy.par_iter_mut())
            .enumerate()
            .for_each(|(i, (out_fx, out_fy))| {
                let xi = pos_x[i];
                let yi = pos_y[i];
                let mi = masses[i];

                // 1. Barnes-Hut repulsion
                let (mut fxi, mut fyi) =
                    tree.compute_repulsion(i, xi, yi, mi, theta_sq, config.scaling_ratio);

                // 2. Linear ForceAtlas2 attraction along edges
                let (nbrs, _) = undir.neighbors_of(i);
                for &j_u32 in nbrs {
                    let j = j_u32 as usize;
                    if j != i {
                        fxi += pos_x[j] - xi;
                        fyi += pos_y[j] - yi;
                    }
                }

                // 3. Central gravity proportional to mass (keeps disconnected components bounded)
                let dist_origin = (xi * xi + yi * yi).sqrt();
                if dist_origin > 1e-9 {
                    let gf = config.gravity * mi / dist_origin;
                    fxi -= xi * gf;
                    fyi -= yi * gf;
                }

                *out_fx = fxi;
                *out_fy = fyi;
            });

        // Deterministic sequential reduction for global swing & traction (Jacomy et al. 2014)
        let mut total_swing = 0.0f64;
        let mut total_traction = 0.0f64;
        for i in 0..n {
            let sw = ((fx[i] - old_fx[i]).hypot(fy[i] - old_fy[i])) * masses[i];
            let tr = 0.5 * ((fx[i] + old_fx[i]).hypot(fy[i] + old_fy[i])) * masses[i];
            total_swing += sw;
            total_traction += tr;
        }

        let target_speed = if total_swing > 1e-9 {
            config.jitter_tolerance * config.jitter_tolerance * speed_efficiency * total_traction
                / total_swing
        } else {
            speed * (1.0 + max_rise)
        };
        speed = (speed + (target_speed - speed).min(max_rise * speed)).clamp(0.01, 10.0);

        // Apply per-node adaptive swinging damping in parallel
        pos_x
            .par_iter_mut()
            .zip(pos_y.par_iter_mut())
            .enumerate()
            .for_each(|(i, (px, py))| {
                let swing = (fx[i] - old_fx[i]).hypot(fy[i] - old_fy[i]);
                let factor = speed / (1.0 + speed * swing.sqrt());
                let dx = fx[i] * factor;
                let dy = fy[i] * factor;
                let step = dx.hypot(dy);
                let cap = 250.0;
                if step > cap {
                    let s = cap / step;
                    *px += dx * s;
                    *py += dy * s;
                } else {
                    *px += dx;
                    *py += dy;
                }
            });

        std::mem::swap(&mut old_fx, &mut fx);
        std::mem::swap(&mut old_fy, &mut fy);
    }

    normalize_coords(&mut pos_x, &mut pos_y);
    (pos_x, pos_y)
}

pub fn normalize_coords(pos_x: &mut [f64], pos_y: &mut [f64]) {
    let n = pos_x.len();
    if n == 0 {
        return;
    }
    let mut sum_x = 0.0f64;
    let mut sum_y = 0.0f64;
    for i in 0..n {
        if !pos_x[i].is_finite() {
            pos_x[i] = 0.0;
        }
        if !pos_y[i].is_finite() {
            pos_y[i] = 0.0;
        }
        sum_x += pos_x[i];
        sum_y += pos_y[i];
    }
    let mean_x = sum_x / (n as f64);
    let mean_y = sum_y / (n as f64);

    let mut max_abs = 0.0f64;
    for i in 0..n {
        pos_x[i] -= mean_x;
        pos_y[i] -= mean_y;
        max_abs = max_abs.max(pos_x[i].abs()).max(pos_y[i].abs());
    }
    if max_abs > 0.0 {
        let scale = 1000.0 / max_abs;
        for i in 0..n {
            pos_x[i] *= scale;
            pos_y[i] *= scale;
        }
    }
}
