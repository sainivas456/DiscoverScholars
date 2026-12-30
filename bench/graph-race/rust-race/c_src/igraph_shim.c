#include <igraph/igraph.h>
#include <math.h>
#include <stdint.h>
#include <stdlib.h>
#include <time.h>

typedef struct {
    int32_t status;
    int64_t communities_count;
    int64_t giant_component_size;
    double modularity;
    double avg_degree;
    double avg_clustering;
    double comm_sec;
    double metrics_sec;
    double layout_sec;
} IgraphRaceResult;

static double now_sec(void) {
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (double)ts.tv_sec + (double)ts.tv_nsec * 1e-9;
}

int32_t run_igraph_race_c(
    int64_t n_nodes,
    int64_t n_edges,
    const int64_t *src_edges,
    const int64_t *dst_edges,
    uint64_t seed,
    int64_t *out_membership,
    double *out_pagerank,
    double *out_x,
    double *out_y,
    IgraphRaceResult *out_res
) {
    static int initialized = 0;
    if (!initialized) {
        igraph_setup();
        initialized = 1;
    }

    igraph_rng_seed(igraph_rng_default(), seed);

    igraph_vector_int_t edges_vec;
    if (igraph_vector_int_init(&edges_vec, 2 * n_edges) != IGRAPH_SUCCESS) {
        out_res->status = -1;
        return -1;
    }
    for (int64_t i = 0; i < n_edges; i++) {
        VECTOR(edges_vec)[2 * i] = (igraph_int_t)src_edges[i];
        VECTOR(edges_vec)[2 * i + 1] = (igraph_int_t)dst_edges[i];
    }

    igraph_t g_dir;
    if (igraph_create(&g_dir, &edges_vec, (igraph_int_t)n_nodes, IGRAPH_DIRECTED) != IGRAPH_SUCCESS) {
        igraph_vector_int_destroy(&edges_vec);
        out_res->status = -2;
        return -2;
    }

    // Undirected simple graph matching nx.DiGraph.to_undirected()
    igraph_t g_undir;
    if (igraph_copy(&g_undir, &g_dir) != IGRAPH_SUCCESS) {
        igraph_destroy(&g_dir);
        igraph_vector_int_destroy(&edges_vec);
        out_res->status = -3;
        return -3;
    }
    igraph_to_undirected(&g_undir, IGRAPH_TO_UNDIRECTED_COLLAPSE, NULL);
    igraph_simplify(&g_undir, /*remove_multiple=*/true, /*remove_loops=*/true, NULL);

    // 1. Leiden community detection (modularity objective, resolution=1.0, beta=0.01, until convergence)
    double t_comm0 = now_sec();
    igraph_vector_int_t membership;
    igraph_vector_int_init(&membership, n_nodes);
    igraph_int_t nb_clusters = 0;
    igraph_real_t quality = 0.0;

    if (igraph_ecount(&g_undir) > 0) {
        igraph_rng_seed(igraph_rng_default(), seed);
        igraph_error_t err = igraph_community_leiden_simple(
            &g_undir,
            NULL,
            IGRAPH_LEIDEN_OBJECTIVE_MODULARITY,
            1.0,
            0.01,
            /*start=*/false,
            /*n_iterations=*/-1,
            &membership,
            &nb_clusters,
            &quality
        );
        if (err != IGRAPH_SUCCESS) {
            igraph_vector_int_destroy(&membership);
            igraph_destroy(&g_undir);
            igraph_destroy(&g_dir);
            igraph_vector_int_destroy(&edges_vec);
            out_res->status = -4;
            return -4;
        }
        igraph_modularity(&g_undir, &membership, NULL, 1.0, /*directed=*/false, &quality);
    } else {
        for (int64_t i = 0; i < n_nodes; i++) {
            VECTOR(membership)[i] = (igraph_int_t)i;
        }
        nb_clusters = (igraph_int_t)n_nodes;
        quality = 0.0;
    }
    out_res->comm_sec = now_sec() - t_comm0;
    out_res->communities_count = (int64_t)nb_clusters;
    out_res->modularity = (double)quality;

    for (int64_t i = 0; i < n_nodes; i++) {
        out_membership[i] = (int64_t)VECTOR(membership)[i];
    }

    // 2. Metrics: Giant component, PageRank (directed, alpha=0.85), avg_degree, exact avg clustering
    double t_met0 = now_sec();
    igraph_vector_int_t comp_mem, comp_sizes;
    igraph_vector_int_init(&comp_mem, 0);
    igraph_vector_int_init(&comp_sizes, 0);
    igraph_int_t no_comps = 0;
    igraph_connected_components(&g_undir, &comp_mem, &comp_sizes, &no_comps, IGRAPH_WEAK);
    int64_t giant = 0;
    for (int64_t i = 0; i < igraph_vector_int_size(&comp_sizes); i++) {
        int64_t sz = (int64_t)VECTOR(comp_sizes)[i];
        if (sz > giant) giant = sz;
    }
    out_res->giant_component_size = giant;

    igraph_vector_t pr_vec;
    igraph_vector_init(&pr_vec, n_nodes);
    igraph_real_t pr_val = 0.0;
    igraph_pagerank(
        &g_dir,
        NULL,
        &pr_vec,
        &pr_val,
        0.85,
        /*directed=*/true,
        igraph_vss_all(),
        IGRAPH_PAGERANK_ALGO_PRPACK,
        NULL
    );
    for (int64_t i = 0; i < n_nodes; i++) {
        out_pagerank[i] = (double)VECTOR(pr_vec)[i];
    }

    igraph_real_t avg_clust = 0.0;
    if (igraph_ecount(&g_undir) > 0) {
        igraph_transitivity_avglocal_undirected(&g_undir, &avg_clust, IGRAPH_TRANSITIVITY_ZERO);
    }
    out_res->avg_clustering = (double)avg_clust;
    out_res->avg_degree = (n_nodes > 0) ? (2.0 * (double)igraph_ecount(&g_undir) / (double)n_nodes) : 0.0;
    out_res->metrics_sec = now_sec() - t_met0;

    // 3. Layout: igraph has NO ForceAtlas2; use scalable multi-level DrL force-directed layout
    double t_lay0 = now_sec();
    igraph_matrix_t coords;
    igraph_matrix_init(&coords, n_nodes, 2);
    igraph_layout_drl_options_t drl_opts;
    igraph_layout_drl_options_init(&drl_opts, IGRAPH_LAYOUT_DRL_DEFAULT);
    igraph_rng_seed(igraph_rng_default(), seed);
    if (igraph_ecount(&g_undir) > 0) {
        igraph_layout_drl(&g_undir, &coords, /*use_seed=*/false, &drl_opts, NULL);
    } else {
        for (int64_t i = 0; i < n_nodes; i++) {
            MATRIX(coords, i, 0) = (double)i;
            MATRIX(coords, i, 1) = 0.0;
        }
    }

    // Center & normalize coordinates cleanly into [-1000, 1000]
    double mean_x = 0.0, mean_y = 0.0;
    for (int64_t i = 0; i < n_nodes; i++) {
        double x = (double)MATRIX(coords, i, 0);
        double y = (double)MATRIX(coords, i, 1);
        if (!isfinite(x)) x = 0.0;
        if (!isfinite(y)) y = 0.0;
        out_x[i] = x;
        out_y[i] = y;
        mean_x += x;
        mean_y += y;
    }
    if (n_nodes > 0) {
        mean_x /= (double)n_nodes;
        mean_y /= (double)n_nodes;
    }
    double max_abs = 0.0;
    for (int64_t i = 0; i < n_nodes; i++) {
        out_x[i] -= mean_x;
        out_y[i] -= mean_y;
        double ax = fabs(out_x[i]);
        double ay = fabs(out_y[i]);
        if (ax > max_abs) max_abs = ax;
        if (ay > max_abs) max_abs = ay;
    }
    if (max_abs > 0.0) {
        double scale = 1000.0 / max_abs;
        for (int64_t i = 0; i < n_nodes; i++) {
            out_x[i] *= scale;
            out_y[i] *= scale;
        }
    }
    out_res->layout_sec = now_sec() - t_lay0;
    out_res->status = 0;

    igraph_matrix_destroy(&coords);
    igraph_vector_destroy(&pr_vec);
    igraph_vector_int_destroy(&comp_sizes);
    igraph_vector_int_destroy(&comp_mem);
    igraph_vector_int_destroy(&membership);
    igraph_destroy(&g_undir);
    igraph_destroy(&g_dir);
    igraph_vector_int_destroy(&edges_vec);
    return 0;
}
