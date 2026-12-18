
import React, { useRef, useEffect, useState, useMemo } from 'react';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Info, Calendar, ZoomIn, ZoomOut, Filter } from 'lucide-react';
import * as d3 from 'd3';
import { 
  HoverCard, 
  HoverCardTrigger, 
  HoverCardContent 
} from '@/components/ui/hover-card';
import {
  Card,
  CardContent,
} from '@/components/ui/card';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';

// Updated heatmap data with more fields
const topicHeatData = [
  { name: 'Machine Learning', value: 89, growth: '+12%', papers: 1250, citations: 15600, institutions: 324, trend: 'rising' },
  { name: 'Quantum Computing', value: 76, growth: '+18%', papers: 986, citations: 8900, institutions: 156, trend: 'rising' },
  { name: 'Climate Science', value: 68, growth: '+9%', papers: 720, citations: 6500, institutions: 218, trend: 'stable' },
  { name: 'Neuroscience', value: 62, growth: '+7%', papers: 630, citations: 5400, institutions: 187, trend: 'stable' },
  { name: 'Bioinformatics', value: 58, growth: '+15%', papers: 580, citations: 4800, institutions: 142, trend: 'rising' },
  { name: 'Renewable Energy', value: 52, growth: '+21%', papers: 520, citations: 3900, institutions: 115, trend: 'rising' },
  { name: 'Genomics', value: 48, growth: '+5%', papers: 480, citations: 3600, institutions: 98, trend: 'stable' },
  { name: 'AR/VR', value: 45, growth: '+14%', papers: 450, citations: 3200, institutions: 87, trend: 'rising' },
  { name: 'Robotics', value: 43, growth: '+8%', papers: 430, citations: 2900, institutions: 76, trend: 'stable' },
  { name: 'Materials Science', value: 40, growth: '+6%', papers: 400, citations: 2600, institutions: 89, trend: 'declining' }
];

export const ResearchHeatmap = () => {
  const [timeframe, setTimeframe] = useState('month');
  const [zoomLevel, setZoomLevel] = useState(1);
  const [selectedTopic, setSelectedTopic] = useState<string | null>(null);
  const [hoveredTopic, setHoveredTopic] = useState<string | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Filter data based on selection
  const filteredData = useMemo(() => {
    if (!selectedTopic) return topicHeatData;
    return topicHeatData.filter(d => d.name === selectedTopic);
  }, [selectedTopic]);

  // Handle zoom functionality
  const handleZoomIn = () => {
    if (zoomLevel < 1.5) setZoomLevel(prev => prev + 0.1);
  };

  const handleZoomOut = () => {
    if (zoomLevel > 0.7) setZoomLevel(prev => prev - 0.1);
  };

  // Render D3 heatmap
  useEffect(() => {
    if (!svgRef.current) return;

    // Clear previous SVG content
    d3.select(svgRef.current).selectAll("*").remove();

    const margin = { top: 30, right: 30, bottom: 70, left: 30 };
    const width = (svgRef.current.clientWidth - margin.left - margin.right) * zoomLevel;
    const height = (350 - margin.top - margin.bottom) * zoomLevel;

    // Create SVG
    const svg = d3.select(svgRef.current)
      .attr("width", width + margin.left + margin.right)
      .attr("height", height + margin.top + margin.bottom)
      .append("g")
      .attr("transform", `translate(${margin.left},${margin.top})`);

    // Define scales with improved domain for better visualization
    const xScale = d3.scaleBand()
      .domain(filteredData.map(d => d.name))
      .range([0, width])
      .padding(0.08);

    const yScale = d3.scaleLinear()
      .domain([0, 100])
      .range([height, 0]);

    // Enhanced color scale with more gradations
    const colorScale = d3.scaleLinear<string>()
      .domain([0, 25, 50, 75, 100])
      .range(['#E5DEFF', '#D6BCFA', '#9b87f5', '#7E69AB', '#6E59A5']);

    // Add grid lines for better data interpretation
    svg.append('g')
      .attr('class', 'grid')
      .attr('transform', `translate(0,${height})`)
      .call(
        d3.axisBottom(xScale)
          .tickSize(-height)
          .tickFormat(() => '')
      )
      .attr('color', '#f1f1f1')
      .attr('stroke-opacity', 0.3)
      .selectAll('line')
      .attr('stroke-dasharray', '2,2');

    svg.append('g')
      .attr('class', 'grid')
      .call(
        d3.axisLeft(yScale)
          .tickSize(-width)
          .tickFormat(() => '')
          .ticks(5)
      )
      .attr('color', '#f1f1f1')
      .attr('stroke-opacity', 0.3)
      .selectAll('line')
      .attr('stroke-dasharray', '2,2');

    // Add the y-axis with improved styling
    svg.append('g')
      .attr('class', 'axis-y')
      .call(
        d3.axisLeft(yScale)
          .ticks(5)
          .tickFormat(d => `${d}`)
      )
      .call(g => g.select('.domain').remove())
      .call(g => g.selectAll('.tick text')
        .attr('x', -10)
        .attr('class', 'text-xs text-muted-foreground'));

    // Add horizontal label
    svg.append("text")
      .attr("x", width / 2)
      .attr("y", height + margin.bottom - 10)
      .attr("text-anchor", "middle")
      .attr("class", "text-xs text-muted-foreground font-medium")
      .text("Research Topics");

    // Add vertical label
    svg.append("text")
      .attr("transform", "rotate(-90)")
      .attr("y", -margin.left)
      .attr("x", -height / 2)
      .attr("dy", "1em")
      .attr("text-anchor", "middle")
      .attr("class", "text-xs text-muted-foreground font-medium")
      .text("Activity Score");

    // Add interactive tooltip element
    const tooltip = d3.select(containerRef.current)
      .append("div")
      .attr("class", "absolute hidden bg-white p-3 rounded-lg shadow-lg border z-50 w-64")
      .style("pointer-events", "none");

    // Add the heatmap cells with enhanced interactivity
    svg.selectAll()
      .data(filteredData)
      .enter()
      .append("rect")
      .attr("x", d => xScale(d.name) || 0)
      .attr("y", d => yScale(d.value))
      .attr("width", xScale.bandwidth())
      .attr("height", d => height - yScale(d.value))
      .style("fill", d => colorScale(d.value))
      .attr("rx", 6)
      .attr("ry", 6)
      .attr("class", "transition-all duration-300")
      .style("filter", d => hoveredTopic === d.name ? "drop-shadow(0 4px 6px rgba(0, 0, 0, 0.2))" : "none")
      .style("stroke", d => selectedTopic === d.name ? "#000" : "none")
      .style("stroke-width", d => selectedTopic === d.name ? "2" : "0")
      .on("mouseover", function(event, d) {
        d3.select(this)
          .transition()
          .duration(150)
          .style("filter", "drop-shadow(0 4px 6px rgba(0, 0, 0, 0.2))")
          .attr("transform", "translateY(-3)");
        
        setHoveredTopic(d.name);
        
        // Show tooltip
        tooltip.transition()
          .duration(150)
          .style("opacity", 1)
          .style("display", "block");
          
        tooltip.html(`
          <div class="font-medium text-base">${d.name}</div>
          <div class="text-xs text-muted-foreground">Trending ${timeframe}ly</div>
          <div class="flex justify-between mt-2 text-sm">
            <span>Score: ${d.value}/100</span>
            <span class="text-green-600 font-medium">${d.growth}</span>
          </div>
          <div class="grid grid-cols-2 gap-x-4 gap-y-1 text-xs mt-2">
            <div>Papers: <span class="font-medium">${d.papers.toLocaleString()}</span></div>
            <div>Citations: <span class="font-medium">${d.citations.toLocaleString()}</span></div>
            <div>Institutions: <span class="font-medium">${d.institutions}</span></div>
            <div>Trend: <span class="font-medium ${
              d.trend === 'rising' ? 'text-green-600' : 
              d.trend === 'declining' ? 'text-red-500' : 'text-amber-500'
            }">${d.trend}</span></div>
          </div>
        `);
        
        // Position tooltip relative to mouse pointer or cell
        const tooltipWidth = 256; // w-64 = 16rem = 256px
        const xPosition = event.pageX + tooltipWidth + 10 > window.innerWidth
          ? event.pageX - tooltipWidth - 10
          : event.pageX + 10;
          
        tooltip.style("left", `${xPosition}px`)
               .style("top", `${event.pageY - 150}px`);
      })
      .on("mouseout", function() {
        d3.select(this)
          .transition()
          .duration(150)
          .style("filter", "none")
          .attr("transform", "translateY(0)");
        
        setHoveredTopic(null);
        
        // Hide tooltip
        tooltip.transition()
          .duration(100)
          .style("opacity", 0)
          .style("display", "none");
      })
      .on("click", function(event, d) {
        setSelectedTopic(prev => prev === d.name ? null : d.name);
      });

    // Add the topic labels below the cells
    svg.selectAll()
      .data(filteredData)
      .enter()
      .append("text")
      .text(d => d.name)
      .attr("x", d => (xScale(d.name) || 0) + xScale.bandwidth() / 2)
      .attr("y", height + 20)
      .attr("text-anchor", "start")
      .attr("class", "text-xs font-medium fill-muted-foreground")
      .style("transform", "rotate(-45deg)")
      .style("transform-origin", d => `${(xScale(d.name) || 0) + xScale.bandwidth() / 2}px ${height + 20}px`);

    // Add the growth indicator
    svg.selectAll()
      .data(filteredData)
      .enter()
      .append("text")
      .text(d => d.growth)
      .attr("x", d => (xScale(d.name) || 0) + xScale.bandwidth() - 10)
      .attr("y", d => yScale(d.value) + 15)
      .attr("text-anchor", "end")
      .attr("class", "text-[10px] font-medium")
      .style("fill", d => d.growth.includes('+') ? "#22c55e" : "#ef4444");

    // Add a legend for the heatmap
    const legendWidth = 150;
    const legendHeight = 10;
    
    const legendX = width - legendWidth;
    const legendY = -margin.top + 15;
    
    // Create gradient for legend
    const defs = svg.append("defs");
    const linearGradient = defs.append("linearGradient")
      .attr("id", "heatmap-gradient")
      .attr("x1", "0%")
      .attr("y1", "0%")
      .attr("x2", "100%")
      .attr("y2", "0%");
    
    // Add color stops for the gradient
    linearGradient.selectAll("stop")
      .data([
        { offset: "0%", color: colorScale(0) },
        { offset: "25%", color: colorScale(25) },
        { offset: "50%", color: colorScale(50) },
        { offset: "75%", color: colorScale(75) },
        { offset: "100%", color: colorScale(100) }
      ])
      .enter()
      .append("stop")
      .attr("offset", d => d.offset)
      .attr("stop-color", d => d.color);
    
    // Draw the legend rectangle
    svg.append("rect")
      .attr("x", legendX)
      .attr("y", legendY)
      .attr("width", legendWidth)
      .attr("height", legendHeight)
      .attr("rx", 2)
      .attr("ry", 2)
      .style("fill", "url(#heatmap-gradient)");
    
    // Add legend labels
    svg.append("text")
      .attr("x", legendX)
      .attr("y", legendY - 5)
      .attr("text-anchor", "start")
      .attr("class", "text-[9px] fill-muted-foreground")
      .text("Low");
    
    svg.append("text")
      .attr("x", legendX + legendWidth)
      .attr("y", legendY - 5)
      .attr("text-anchor", "end")
      .attr("class", "text-[9px] fill-muted-foreground")
      .text("High");
    
    svg.append("text")
      .attr("x", legendX + legendWidth / 2)
      .attr("y", legendY - 5)
      .attr("text-anchor", "middle")
      .attr("class", "text-[9px] fill-muted-foreground")
      .text("Activity Score");

  }, [timeframe, filteredData, zoomLevel, hoveredTopic, selectedTopic]);

  return (
    <div className="relative" ref={containerRef}>
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6">
        <div>
          <h3 className="text-lg font-medium mb-1">Research Activity Heatmap</h3>
          <p className="text-sm text-muted-foreground">
            Visualization of trending research topics and activity
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 mt-4 md:mt-0">
          <div className="flex items-center border rounded-md p-1 mr-2">
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button 
                    onClick={handleZoomOut}
                    className="p-1.5 hover:bg-gray-100 rounded-md transition-colors"
                    disabled={zoomLevel <= 0.7}
                  >
                    <ZoomOut className="h-4 w-4 text-muted-foreground" />
                  </button>
                </TooltipTrigger>
                <TooltipContent>
                  <p className="text-xs">Zoom out</p>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>

            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button 
                    onClick={handleZoomIn}
                    className="p-1.5 hover:bg-gray-100 rounded-md transition-colors"
                    disabled={zoomLevel >= 1.5}
                  >
                    <ZoomIn className="h-4 w-4 text-muted-foreground" />
                  </button>
                </TooltipTrigger>
                <TooltipContent>
                  <p className="text-xs">Zoom in</p>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </div>

          <div className="flex items-center">
            <Calendar className="h-4 w-4 text-muted-foreground mr-2" />
            <Tabs value={timeframe} onValueChange={setTimeframe} className="ml-2">
              <TabsList>
                <TabsTrigger value="month" className="text-xs px-3 py-1.5">Month</TabsTrigger>
                <TabsTrigger value="quarter" className="text-xs px-3 py-1.5">Quarter</TabsTrigger>
                <TabsTrigger value="year" className="text-xs px-3 py-1.5">Year</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
        </div>
      </div>
      
      <Card className="relative overflow-hidden backdrop-blur-sm">
        <CardContent className="p-4 sm:p-6">
          {/* Helper text for interaction */}
          {!selectedTopic && (
            <div className="text-xs text-muted-foreground mb-3 flex items-center">
              <Filter className="h-3 w-3 mr-1" />
              Click on any topic to filter and see details
            </div>
          )}
          
          {/* Selected topic info */}
          {selectedTopic && (
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h4 className="text-sm font-medium">{selectedTopic}</h4>
                <p className="text-xs text-muted-foreground">
                  {topicHeatData.find(d => d.name === selectedTopic)?.papers} papers published
                </p>
              </div>
              <button 
                onClick={() => setSelectedTopic(null)}
                className="text-xs text-primary hover:underline"
              >
                Clear selection
              </button>
            </div>
          )}
          
          {/* D3.js SVG Container */}
          <div className="overflow-x-auto px-2">
            <svg 
              ref={svgRef} 
              width="100%" 
              height="350"
              className="transition-transform duration-300"
            ></svg>
          </div>
        </CardContent>
      </Card>
      
      <div className="flex justify-end items-center mt-4">
        <HoverCard>
          <HoverCardTrigger>
            <div className="flex items-center cursor-help">
              <Info className="w-4 h-4 text-muted-foreground mr-2" />
              <span className="text-xs text-muted-foreground">
                About this data
              </span>
            </div>
          </HoverCardTrigger>
          <HoverCardContent className="w-80">
            <div className="space-y-2">
              <h4 className="text-sm font-medium">Research Activity Metrics</h4>
              <p className="text-xs text-muted-foreground">
                This heatmap shows the relative activity of research topics based on publication 
                volume, citation metrics, and social engagement over the selected timeframe.
              </p>
              <div className="text-xs">
                <div className="font-medium mt-2">Data sources:</div>
                <ul className="list-disc pl-4 space-y-1 mt-1">
                  <li>Academic publication databases</li>
                  <li>Citation networks</li>
                  <li>Research grants</li>
                  <li>Conference presentations</li>
                </ul>
              </div>
            </div>
          </HoverCardContent>
        </HoverCard>
      </div>
    </div>
  );
};
