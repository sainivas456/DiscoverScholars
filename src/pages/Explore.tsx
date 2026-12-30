import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import Graph from "graphology";
import Sigma from "sigma";
import {
  Compass,
  ExternalLink,
  Filter,
  Layers,
  Network,
  RotateCcw,
  Search,
} from "lucide-react";
import { Header } from "@/components/Header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { graphAPI } from "@/services/api";
import { CANONICAL_DOMAINS, type LandscapeNode } from "@/types/api";

const PALETTE = [
  "#4f46e5",
  "#0ea5e9",
  "#10b981",
  "#f59e0b",
  "#ec4899",
  "#8b5cf6",
  "#14b8a6",
  "#ef4444",
  "#f97316",
  "#06b6d4",
  "#84cc16",
  "#6366f1",
  "#d946ef",
  "#059669",
  "#e11d48",
  "#0284c7",
];

const DOMAIN_COLOR_MAP: Record<string, string> = Object.fromEntries(
  CANONICAL_DOMAINS.map((domain, idx) => [domain, PALETTE[idx % PALETTE.length]])
);

function getCommunityColor(communityId: number): string {
  return PALETTE[Math.abs(communityId) % PALETTE.length];
}

const Explore: React.FC = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const sigmaRef = useRef<Sigma | null>(null);
  const graphRef = useRef<Graph | null>(null);

  const [colorBy, setColorBy] = useState<"community" | "domain">("community");
  const [giantOnly, setGiantOnly] = useState(true);
  const [minDegree, setMinDegree] = useState(1);
  const [selectedDomain, setSelectedDomain] = useState<string>("all");
  const [selectedCommunity, setSelectedCommunity] = useState<number | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedNode, setSelectedNode] = useState<LandscapeNode | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  const landscapeQuery = useQuery({
    queryKey: [
      "graphLandscape",
      { giantOnly, minDegree, selectedDomain, selectedCommunity },
    ],
    queryFn: () =>
      graphAPI.getLandscape({
        giant_component_only: giantOnly,
        min_degree: minDegree,
        domain: selectedDomain === "all" ? undefined : selectedDomain,
        community_id: selectedCommunity ?? undefined,
        max_nodes: 3000,
      }),
    staleTime: 2 * 60_000,
  });

  const nodesById = useMemo(() => {
    const map = new Map<string, LandscapeNode>();
    landscapeQuery.data?.nodes.forEach((n) => map.set(n.id, n));
    return map;
  }, [landscapeQuery.data]);

  const searchMatches = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (q.length < 2 || !landscapeQuery.data) return [];
    return landscapeQuery.data.nodes
      .filter((n) => n.title.toLowerCase().includes(q))
      .slice(0, 6);
  }, [searchTerm, landscapeQuery.data]);

  useEffect(() => {
    if (!containerRef.current || !landscapeQuery.data) return;

    if (sigmaRef.current) {
      sigmaRef.current.kill();
      sigmaRef.current = null;
    }

    const { nodes, edges } = landscapeQuery.data;
    if (nodes.length === 0) return;

    const graph = new Graph({ type: "directed", multi: false });
    for (const n of nodes) {
      const deg = n.in_degree + n.out_degree;
      const size = Math.max(3, Math.min(15, 2.8 + Math.log1p(deg) * 2.2 + Math.log1p(n.citations) * 0.25));
      const color =
        colorBy === "domain"
          ? (DOMAIN_COLOR_MAP[n.domain] ?? "#64748b")
          : getCommunityColor(n.community_id);

      graph.addNode(n.id, {
        x: n.x,
        y: n.y,
        size,
        label: n.title.length > 52 ? `${n.title.slice(0, 52)}…` : n.title,
        color,
      });
    }

    for (const e of edges) {
      if (graph.hasNode(e.source) && graph.hasNode(e.target) && !graph.hasEdge(e.source, e.target)) {
        graph.addEdge(e.source, e.target, {
          color: "rgba(148, 163, 184, 0.24)",
          size: 0.6,
        });
      }
    }

    graphRef.current = graph;

    let observer: ResizeObserver | null = null;
    let rafId: number | null = null;

    try {
      setWebglError(null);
      const containerEl = containerRef.current;
      const renderer = new Sigma(graph, containerEl, {
        settings: {
          renderEdgeLabels: false,
          labelDensity: 0.08,
          labelGridCellSize: 80,
          labelRenderedSizeThreshold: 8,
        },
      });

      renderer.on("clickNode", ({ node }) => {
        const meta = nodesById.get(node) ?? null;
        setSelectedNode(meta);
      });

      renderer.on("clickStage", () => {
        setSelectedNode(null);
      });

      sigmaRef.current = renderer;

      rafId = window.requestAnimationFrame(() => {
        renderer.resize();
        renderer.refresh();
      });

      if (typeof ResizeObserver !== "undefined") {
        observer = new ResizeObserver(() => {
          if (sigmaRef.current) {
            sigmaRef.current.resize();
            sigmaRef.current.refresh();
          }
        });
        observer.observe(containerEl);
      }
    } catch (err) {
      setWebglError(
        err instanceof Error
          ? err.message
          : "WebGL context unavailable in this browser environment."
      );
    }

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (observer) observer.disconnect();
      if (sigmaRef.current) {
        sigmaRef.current.kill();
        sigmaRef.current = null;
      }
    };
  }, [landscapeQuery.data, colorBy, nodesById]);

  const focusNode = (node: LandscapeNode) => {
    setSelectedNode(node);
    setSearchTerm("");
    if (sigmaRef.current) {
      const pos = sigmaRef.current.getNodeDisplayData(node.id);
      if (pos) {
        sigmaRef.current.getCamera().animate(
          { x: pos.x, y: pos.y, ratio: 0.2 },
          { duration: 450 }
        );
      }
    }
  };

  const resetCamera = () => {
    sigmaRef.current?.getCamera().reset({ duration: 400 });
  };

  const metrics = landscapeQuery.data?.metrics;

  return (
    <div className="min-h-screen bg-gray-50">
      <Header />

      <main className="container pt-20 pb-10">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-5">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2">
              <Compass className="w-6 h-6 text-primary" />
              Global Citation Landscape
            </h1>
            <p className="text-sm text-muted-foreground">
              Interactive WebGL ForceAtlas2 + Louvain Modularity map built directly from your
              PostgreSQL citation graph (replacing desktop Gephi).
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={resetCamera} className="gap-1.5">
              <RotateCcw className="w-3.5 h-3.5" /> Reset View
            </Button>
          </div>
        </div>

        <div className="grid lg:grid-cols-12 gap-5">
          {/* Left Controls Panel (Gephi-inspired) */}
          <div className="lg:col-span-3 space-y-4">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <Filter className="w-4 h-4 text-primary" />
                  Graph Filters & Appearance
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-sm">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-3 text-muted-foreground" />
                  <Input
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Find paper in graph..."
                    className="pl-8 h-9 text-xs"
                  />
                  {searchMatches.length > 0 && (
                    <div className="absolute left-0 right-0 top-10 bg-white border rounded-md shadow-lg z-30 max-h-56 overflow-y-auto divide-y">
                      {searchMatches.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => focusNode(m)}
                          className="w-full text-left px-3 py-2 hover:bg-muted/60 text-xs"
                        >
                          <p className="font-medium line-clamp-1">{m.title}</p>
                          <p className="text-[11px] text-muted-foreground">
                            {m.domain} • {m.year}
                          </p>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs">Color Partition</Label>
                  <Select
                    value={colorBy}
                    onValueChange={(v) => setColorBy(v as "community" | "domain")}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="community">Louvain Modularity Class</SelectItem>
                      <SelectItem value="domain">Canonical Research Domain</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs">Filter by Domain</Label>
                  <Select value={selectedDomain} onValueChange={setSelectedDomain}>
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Domains</SelectItem>
                      {CANONICAL_DOMAINS.map((d) => (
                        <SelectItem key={d} value={d}>
                          {d}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex items-center justify-between">
                  <Label htmlFor="giant-toggle" className="text-xs cursor-pointer">
                    Giant Component Only
                  </Label>
                  <Switch
                    id="giant-toggle"
                    checked={giantOnly}
                    onCheckedChange={setGiantOnly}
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex justify-between text-xs">
                    <Label className="text-xs">Minimum Degree</Label>
                    <span className="font-mono text-muted-foreground">≥ {minDegree}</span>
                  </div>
                  <Slider
                    min={0}
                    max={15}
                    step={1}
                    value={[minDegree]}
                    onValueChange={(vals) => setMinDegree(vals[0] ?? 0)}
                  />
                </div>

                {selectedCommunity !== null && (
                  <Button
                    variant="secondary"
                    size="sm"
                    className="w-full text-xs"
                    onClick={() => setSelectedCommunity(null)}
                  >
                    Clear Community #{selectedCommunity} Filter
                  </Button>
                )}
              </CardContent>
            </Card>

            {/* Network Statistics (Gephi Statistics Panel) */}
            {metrics && (
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-semibold flex items-center gap-2">
                    <Network className="w-4 h-4 text-primary" />
                    Network Statistics
                  </CardTitle>
                </CardHeader>
                <CardContent className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="p-2 rounded bg-muted/40">
                    <p className="text-muted-foreground">Total Nodes</p>
                    <p className="font-semibold text-sm">{metrics.node_count.toLocaleString()}</p>
                  </div>
                  <div className="p-2 rounded bg-muted/40">
                    <p className="text-muted-foreground">Citation Edges</p>
                    <p className="font-semibold text-sm">{metrics.edge_count.toLocaleString()}</p>
                  </div>
                  <div className="p-2 rounded bg-muted/40">
                    <p className="text-muted-foreground">Modularity (Q)</p>
                    <p className="font-semibold text-sm text-indigo-700">{metrics.modularity}</p>
                  </div>
                  <div className="p-2 rounded bg-muted/40">
                    <p className="text-muted-foreground">Homophily</p>
                    <p className="font-semibold text-sm text-emerald-700">
                      {(metrics.homophily * 100).toFixed(1)}%
                    </p>
                  </div>
                  <div className="p-2 rounded bg-muted/40">
                    <p className="text-muted-foreground">Avg Degree</p>
                    <p className="font-semibold text-sm">{metrics.avg_degree}</p>
                  </div>
                  <div className="p-2 rounded bg-muted/40">
                    <p className="text-muted-foreground">Giant Comp.</p>
                    <p className="font-semibold text-sm">
                      {metrics.giant_component_size.toLocaleString()}
                    </p>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Modularity Communities Legend */}
            {metrics && metrics.communities.length > 0 && (
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-semibold flex items-center gap-2">
                    <Layers className="w-4 h-4 text-primary" />
                    Top Modularity Clusters
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-1.5 max-h-60 overflow-y-auto">
                  {metrics.communities.slice(0, 8).map((c) => {
                    const active = selectedCommunity === c.community_id;
                    return (
                      <button
                        key={c.community_id}
                        type="button"
                        onClick={() =>
                          setSelectedCommunity(active ? null : c.community_id)
                        }
                        className={`w-full flex items-center justify-between text-xs p-2 rounded-md border transition-colors ${
                          active
                            ? "border-primary bg-primary/10"
                            : "border-transparent hover:bg-muted/60"
                        }`}
                      >
                        <span className="flex items-center gap-2 truncate">
                          <span
                            className="w-3 h-3 rounded-full shrink-0"
                            style={{ backgroundColor: getCommunityColor(c.community_id) }}
                          />
                          <span className="truncate font-medium">
                            C{c.community_id} • {c.top_domain}
                          </span>
                        </span>
                        <span className="text-muted-foreground font-mono shrink-0 ml-2">
                          {c.percentage}%
                        </span>
                      </button>
                    );
                  })}
                </CardContent>
              </Card>
            )}
          </div>

          {/* Right Main WebGL Canvas */}
          <div className="lg:col-span-9 space-y-4">
            <Card className="overflow-hidden">
              <div className="px-4 py-2.5 border-b bg-muted/20 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>
                  Showing <strong>{landscapeQuery.data?.nodes.length ?? 0}</strong> papers &{" "}
                  <strong>{landscapeQuery.data?.edges.length ?? 0}</strong> directed citation links
                  • Scroll to zoom, drag to pan, click any paper node to inspect
                </span>
                {colorBy === "domain" && (
                  <div className="flex flex-wrap gap-2">
                    {CANONICAL_DOMAINS.slice(0, 5).map((d) => (
                      <span key={d} className="inline-flex items-center gap-1">
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: DOMAIN_COLOR_MAP[d] }}
                        />
                        {d}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="relative w-full h-[640px] bg-white">
                {landscapeQuery.isLoading && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-muted-foreground z-20">
                    <div className="w-10 h-10 border-4 border-primary border-t-transparent rounded-full animate-spin mb-3" />
                    <p className="text-sm">Loading WebGL citation landscape...</p>
                  </div>
                )}

                {webglError && (
                  <div className="absolute inset-0 flex items-center justify-center p-8 text-center text-muted-foreground z-20">
                    <div>
                      <p className="font-semibold mb-1 text-foreground">WebGL Renderer Notice</p>
                      <p className="text-xs max-w-md">{webglError}</p>
                    </div>
                  </div>
                )}

                <div ref={containerRef} className="w-full h-full" />

                {/* Selected Node Inspector Overlay */}
                {selectedNode && (
                  <div className="absolute bottom-4 left-4 right-4 sm:right-auto sm:w-96 bg-white/95 backdrop-blur-md border rounded-xl p-4 shadow-xl z-20">
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <Badge variant="secondary" className="text-xs">
                        {selectedNode.domain}
                      </Badge>
                      <span className="text-xs text-muted-foreground font-mono">
                        Community #{selectedNode.community_id}
                      </span>
                    </div>
                    <h3 className="font-semibold text-sm leading-snug mb-2">
                      {selectedNode.title}
                    </h3>
                    <div className="grid grid-cols-3 gap-2 text-xs text-muted-foreground mb-3">
                      <div>
                        Year: <strong className="text-foreground">{selectedNode.year}</strong>
                      </div>
                      <div>
                        Citations:{" "}
                        <strong className="text-foreground">
                          {selectedNode.citations.toLocaleString()}
                        </strong>
                      </div>
                      <div>
                        Degree:{" "}
                        <strong className="text-foreground">
                          {selectedNode.in_degree + selectedNode.out_degree}
                        </strong>
                      </div>
                    </div>
                    <Link to={`/paper/${encodeURIComponent(selectedNode.id)}`}>
                      <Button size="sm" className="w-full gap-1.5">
                        Inspect Paper Genome & Ego Graph
                        <ExternalLink className="w-3.5 h-3.5" />
                      </Button>
                    </Link>
                  </div>
                )}
              </div>
            </Card>
          </div>
        </div>
      </main>
    </div>
  );
};

export default Explore;
