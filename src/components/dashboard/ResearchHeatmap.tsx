import React, { useEffect, useRef, useState } from "react";
import * as d3 from "d3";
import { AlertCircle } from "lucide-react";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import type { ActivityMode, TimeRange } from "@/hooks/useAnalytics";
import type { ActivityDayPoint, ResearchActivityResponse } from "@/types/api";

interface ResearchHeatmapProps {
  activity: ResearchActivityResponse | undefined;
  timeRange: TimeRange;
  onTimeRangeChange: (range: TimeRange) => void;
  activityMode: ActivityMode;
  onActivityModeChange: (mode: ActivityMode) => void;
  isLoading: boolean;
  isError: boolean;
}

export const ResearchHeatmap: React.FC<ResearchHeatmapProps> = ({
  activity,
  timeRange,
  onTimeRangeChange,
  activityMode,
  onActivityModeChange,
  isLoading,
  isError,
}) => {
  const svgRef = useRef<SVGSVGElement>(null);
  const [hovered, setHovered] = useState<ActivityDayPoint | null>(null);

  useEffect(() => {
    if (isLoading || isError || !activity || !svgRef.current) return;

    const svgEl = svgRef.current;
    d3.select(svgEl).selectAll("*").remove();

    const data = activity.data;
    const width = svgEl.clientWidth || 520;
    const height = 185;
    const margin = { top: 20, right: 12, bottom: 32, left: 26 };
    const innerWidth = Math.max(200, width - margin.left - margin.right);

    const svg = d3
      .select(svgEl)
      .attr("width", width)
      .attr("height", height)
      .append("g")
      .attr("transform", `translate(${margin.left},${margin.top})`);

    const maxValue = Math.max(1, d3.max(data, (d) => d.count) || 1);
    const colorScale = d3
      .scaleSequential()
      .domain([0, maxValue])
      .interpolator(d3.interpolateBlues);

    if (timeRange === "week") {
      const cellWidth = innerWidth / Math.max(1, data.length);
      svg
        .selectAll(".day-label")
        .data(data)
        .enter()
        .append("text")
        .attr("x", (_d, i) => i * cellWidth + cellWidth / 2)
        .attr("y", -6)
        .attr("text-anchor", "middle")
        .attr("font-size", "10px")
        .attr("fill", "#64748b")
        .text((d) => d.date.slice(5));

      svg
        .selectAll(".cell")
        .data(data)
        .enter()
        .append("rect")
        .attr("x", (_d, i) => i * cellWidth + 2)
        .attr("y", 4)
        .attr("width", Math.max(8, cellWidth - 6))
        .attr("height", 64)
        .attr("rx", 6)
        .attr("fill", (d) => (d.count === 0 ? "#f1f5f9" : colorScale(d.count)))
        .attr("stroke", "#e2e8f0")
        .on("mouseover", (_e, d) => setHovered(d))
        .on("mouseout", () => setHovered(null));

      svg
        .selectAll(".count-label")
        .data(data)
        .enter()
        .append("text")
        .attr("x", (_d, i) => i * cellWidth + cellWidth / 2)
        .attr("y", 40)
        .attr("text-anchor", "middle")
        .attr("font-size", "11px")
        .attr("font-weight", "600")
        .attr("fill", (d) => (d.count > maxValue * 0.6 ? "#ffffff" : "#334155"))
        .text((d) => d.count);
    } else {
      const cols = timeRange === "month" ? 10 : Math.ceil(data.length / 7);
      const rows = timeRange === "month" ? 3 : 7;
      const cellW = Math.max(8, Math.min(28, innerWidth / Math.max(1, cols) - 2));
      const cellH = timeRange === "month" ? 28 : 14;

      svg
        .selectAll(".cell")
        .data(data)
        .enter()
        .append("rect")
        .attr("x", (_d, i) =>
          timeRange === "month"
            ? (i % cols) * (cellW + 4)
            : Math.floor(i / rows) * (cellW + 2)
        )
        .attr("y", (_d, i) =>
          timeRange === "month"
            ? Math.floor(i / cols) * (cellH + 4)
            : (i % rows) * (cellH + 2)
        )
        .attr("width", cellW)
        .attr("height", cellH)
        .attr("rx", 3)
        .attr("fill", (d) => (d.count === 0 ? "#f1f5f9" : colorScale(d.count)))
        .attr("stroke", "#e2e8f0")
        .attr("stroke-width", 0.5)
        .on("mouseover", (_e, d) => setHovered(d))
        .on("mouseout", () => setHovered(null));
    }

    const totalEvents = d3.sum(data, (d) => d.count);
    svg
      .append("text")
      .attr("x", 0)
      .attr("y", height - margin.top - 8)
      .attr("font-size", "11px")
      .attr("fill", "#64748b")
      .text(
        activityMode === "user"
          ? `${totalEvents} personal research events recorded`
          : `${totalEvents} corpus publications in window`
      );
  }, [activity, activityMode, isError, isLoading, timeRange]);

  return (
    <div className="space-y-3 pt-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-md border p-0.5 bg-muted/40">
          <Button
            type="button"
            variant={activityMode === "corpus" ? "secondary" : "ghost"}
            size="sm"
            className="h-7 text-xs px-2.5"
            onClick={() => onActivityModeChange("corpus")}
          >
            Corpus
          </Button>
          <Button
            type="button"
            variant={activityMode === "user" ? "secondary" : "ghost"}
            size="sm"
            className="h-7 text-xs px-2.5"
            onClick={() => onActivityModeChange("user")}
          >
            My Activity
          </Button>
        </div>

        <Tabs
          value={timeRange}
          onValueChange={(value) => onTimeRangeChange(value as TimeRange)}
        >
          <TabsList className="h-8">
            <TabsTrigger value="week" className="text-xs px-2.5">
              Week
            </TabsTrigger>
            <TabsTrigger value="month" className="text-xs px-2.5">
              Month
            </TabsTrigger>
            <TabsTrigger value="year" className="text-xs px-2.5">
              6 Mo
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      <div className="relative">
        {isLoading ? (
          <div className="h-[185px] flex items-center justify-center">
            <div className="animate-spin h-6 w-6 border-2 border-primary border-t-transparent rounded-full" />
          </div>
        ) : isError ? (
          <div className="h-[185px] flex items-center justify-center text-sm text-destructive">
            <AlertCircle className="w-4 h-4 mr-2" /> Failed to load activity analytics
          </div>
        ) : (
          <>
            <svg ref={svgRef} className="w-full" />
            {hovered && (
              <div className="absolute top-1 right-1 bg-white/95 border rounded-md px-3 py-2 shadow-md text-xs z-20 pointer-events-none">
                <p className="font-semibold">{hovered.date}</p>
                <p>
                  {hovered.count}{" "}
                  {activityMode === "user" ? "research actions" : "papers published"}
                </p>
                {hovered.categories.length > 0 && (
                  <p className="text-muted-foreground mt-0.5">
                    Domains: {hovered.categories.join(", ")}
                  </p>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
