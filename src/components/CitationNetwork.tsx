import React, { useEffect, useRef, useState } from "react";
import * as d3 from "d3";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import type { EgoGraphNode, EgoGraphResponse } from "@/types/api";

interface CitationNetworkProps {
  graph: EgoGraphResponse | undefined;
  isLoading: boolean;
  mode: "citations" | "coauthors";
  onSelectPaper?: (paperId: string) => void;
}

interface SimNode extends d3.SimulationNodeDatum {
  id: string;
  label: string;
  type: EgoGraphNode["type"];
  size: number;
  domain: string | null;
  year: number | null;
  citations: number | null;
  institution: string | null;
}

interface SimLink extends d3.SimulationLinkDatum<SimNode> {
  source: string | SimNode;
  target: string | SimNode;
  type: "cites" | "coauthored";
  weight: number;
}

const NODE_COLORS: Record<EgoGraphNode["type"], string> = {
  center: "#4f46e5",
  cited: "#0ea5e9",
  citing: "#10b981",
  author: "#4f46e5",
  coauthor: "#f59e0b",
};

export const CitationNetwork: React.FC<CitationNetworkProps> = ({
  graph,
  isLoading,
  mode,
  onSelectPaper,
}) => {
  const svgRef = useRef<SVGSVGElement>(null);
  const [hovered, setHovered] = useState<SimNode | null>(null);

  useEffect(() => {
    if (!svgRef.current || !graph || graph.nodes.length === 0) return;

    const svgEl = svgRef.current;
    d3.select(svgEl).selectAll("*").remove();

    const width = svgEl.clientWidth || 760;
    const height = 420;

    const simNodes: SimNode[] = graph.nodes.map((n) => ({ ...n }));
    const simLinks: SimLink[] = graph.links.map((l) => ({ ...l }));

    const svg = d3
      .select(svgEl)
      .attr("viewBox", `0 0 ${width} ${height}`)
      .style("cursor", "grab");

    const g = svg.append("g");

    // Arrowhead for directed citation links
    if (mode === "citations") {
      svg
        .append("defs")
        .append("marker")
        .attr("id", "cite-arrow")
        .attr("viewBox", "0 -5 10 10")
        .attr("refX", 18)
        .attr("refY", 0)
        .attr("markerWidth", 5)
        .attr("markerHeight", 5)
        .attr("orient", "auto")
        .append("path")
        .attr("d", "M0,-5L10,0L0,5")
        .attr("fill", "#94a3b8");
    }

    const zoom = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.4, 4])
      .on("zoom", (event) => {
        g.attr("transform", event.transform.toString());
      });
    svg.call(zoom);

    const simulation = d3
      .forceSimulation<SimNode>(simNodes)
      .force(
        "link",
        d3
          .forceLink<SimNode, SimLink>(simLinks)
          .id((d) => d.id)
          .distance(mode === "citations" ? 120 : 90)
      )
      .force("charge", d3.forceManyBody().strength(-340))
      .force("center", d3.forceCenter(width / 2, height / 2))
      .force(
        "collision",
        d3.forceCollide<SimNode>().radius((d) => d.size + 20)
      );

    const link = g
      .append("g")
      .attr("stroke", "#cbd5e1")
      .attr("stroke-opacity", 0.8)
      .selectAll("line")
      .data(simLinks)
      .join("line")
      .attr("stroke-width", (d) => Math.min(4, 1 + Math.log1p(d.weight)))
      .attr("marker-end", mode === "citations" ? "url(#cite-arrow)" : null);

    const dragBehavior = d3
      .drag<SVGCircleElement, SimNode>()
      .on("start", (event, d) => {
        if (!event.active) simulation.alphaTarget(0.3).restart();
        d.fx = d.x;
        d.fy = d.y;
      })
      .on("drag", (event, d) => {
        d.fx = event.x;
        d.fy = event.y;
      })
      .on("end", (event, d) => {
        if (!event.active) simulation.alphaTarget(0);
        d.fx = null;
        d.fy = null;
      });

    const node = g
      .append("g")
      .selectAll<SVGCircleElement, SimNode>("circle")
      .data(simNodes)
      .join("circle")
      .attr("r", (d) => d.size)
      .attr("fill", (d) => NODE_COLORS[d.type] || "#6366f1")
      .attr("stroke", "#ffffff")
      .attr("stroke-width", (d) => (d.type === "center" || d.type === "author" ? 2.5 : 1.5))
      .style("cursor", mode === "citations" && onSelectPaper ? "pointer" : "grab")
      .call(dragBehavior)
      .on("mouseover", (_event, d) => setHovered(d))
      .on("mouseout", () => setHovered(null))
      .on("click", (_event, d) => {
        if (mode === "citations" && onSelectPaper && d.type !== "center") {
          onSelectPaper(d.id);
        }
      });

    const topNeighborIds = new Set(
      simNodes
        .filter((d) => d.type !== "center" && d.type !== "author")
        .sort((a, b) => (b.citations ?? 0) - (a.citations ?? 0))
        .slice(0, simNodes.length <= 12 ? 12 : 6)
        .map((d) => d.id)
    );

    const labeledNodes = simNodes.filter(
      (d) => d.type === "center" || d.type === "author" || topNeighborIds.has(d.id)
    );

    const label = g
      .append("g")
      .selectAll("text")
      .data(labeledNodes)
      .join("text")
      .text((d) => (d.label.length > 24 ? `${d.label.slice(0, 24)}…` : d.label))
      .attr("font-size", (d) => (d.type === "center" ? "11px" : "9.5px"))
      .attr("font-weight", (d) => (d.type === "center" || d.type === "author" ? "600" : "400"))
      .attr("fill", "#1e293b")
      .attr("stroke", "#ffffff")
      .attr("stroke-width", 3)
      .attr("paint-order", "stroke")
      .attr("dx", (d) => d.size + 5)
      .attr("dy", 3)
      .style("pointer-events", "none");

    simulation.on("tick", () => {
      link
        .attr("x1", (d) => (typeof d.source === "object" ? (d.source.x ?? 0) : 0))
        .attr("y1", (d) => (typeof d.source === "object" ? (d.source.y ?? 0) : 0))
        .attr("x2", (d) => (typeof d.target === "object" ? (d.target.x ?? 0) : 0))
        .attr("y2", (d) => (typeof d.target === "object" ? (d.target.y ?? 0) : 0));

      node.attr("cx", (d) => d.x ?? 0).attr("cy", (d) => d.y ?? 0);
      label.attr("x", (d) => d.x ?? 0).attr("y", (d) => d.y ?? 0);
    });

    return () => {
      simulation.stop();
    };
  }, [graph, mode, onSelectPaper]);

  if (isLoading) {
    return <Skeleton className="w-full h-[420px] rounded-lg" />;
  }

  if (!graph || graph.nodes.length === 0) {
    return (
      <div className="h-64 flex flex-col items-center justify-center border rounded-lg bg-gray-50 text-center p-6">
        <p className="font-medium text-sm mb-1">
          No in-corpus {mode === "citations" ? "citation links" : "co-authorship edges"} yet
        </p>
        <p className="text-xs text-muted-foreground max-w-md">
          Use OpenAlex Sync in the header to ingest more related works from this topic and enrich
          the neighborhood graph.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          {mode === "citations" ? (
            <>
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full bg-indigo-600 inline-block" /> Selected Paper
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full bg-sky-500 inline-block" /> Cited References
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full bg-emerald-500 inline-block" /> Citing Papers
              </span>
            </>
          ) : (
            <>
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full bg-indigo-600 inline-block" /> Paper Authors
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full bg-amber-500 inline-block" /> Corpus
                Collaborators
              </span>
            </>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {Object.entries(graph.stats).map(([key, val]) => (
            <Badge key={key} variant="secondary" className="text-[11px] font-normal">
              {key.replace(/_/g, " ")}: <strong className="ml-1">{val}</strong>
            </Badge>
          ))}
        </div>
      </div>

      <div className="relative border rounded-lg bg-slate-50/70 overflow-hidden">
        <svg ref={svgRef} className="w-full h-[420px]" />

        {hovered && (
          <div className="absolute bottom-3 left-3 max-w-sm bg-white/95 backdrop-blur border rounded-lg p-3 shadow-md text-xs pointer-events-none">
            <p className="font-semibold text-sm leading-snug mb-1">{hovered.label}</p>
            {mode === "citations" ? (
              <p className="text-muted-foreground">
                {hovered.domain} • {hovered.year} • {(hovered.citations ?? 0).toLocaleString()}{" "}
                citations
                {hovered.type !== "center" && (
                  <span className="block text-primary mt-1">Click node to open paper</span>
                )}
              </p>
            ) : (
              <p className="text-muted-foreground">
                {hovered.institution || "Institution not listed"}
                {hovered.citations ? ` • ${hovered.citations.toLocaleString()} citations` : ""}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
