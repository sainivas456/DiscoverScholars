
import React, { useState, useRef, useEffect } from 'react';
import { Calendar, AlertCircle } from 'lucide-react';
import * as d3 from 'd3';
import { 
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from '@/components/ui/hover-card';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAnalytics, TimeRange } from '@/hooks/useAnalytics';

export const ResearchHeatmap = () => {
  const svgRef = useRef<SVGSVGElement>(null);
  const { researchActivity, timeRange, changeTimeRange, isLoading, isError } = useAnalytics();
  const [hoveredData, setHoveredData] = useState<{
    date: string;
    value: number;
    papers: number;
    categories: string[];
  } | null>(null);
  
  useEffect(() => {
    if (isLoading || isError || !researchActivity.data || !svgRef.current) return;
    
    // Clear previous chart
    d3.select(svgRef.current).selectAll('*').remove();
    
    const data = researchActivity.data.data || [];
    const width = svgRef.current.clientWidth || 600;
    const height = 180;
    const cellSize = timeRange === 'year' ? 14 : 20;
    const margin = { top: 20, right: 10, bottom: 30, left: 30 };
    
    const svg = d3.select(svgRef.current)
      .attr('width', width)
      .attr('height', height)
      .append('g')
      .attr('transform', `translate(${margin.left},${margin.top})`);
    
    // Format the data for visualization
    const formatData = data.map((d: any) => ({
      date: d.date,
      value: d.count,
      papers: Math.floor(d.count * 1.5), // For demo purposes
      categories: ['AI', 'ML', 'Data Science'] // Placeholder categories
    }));
    
    // Define color scale - use a blue gradient
    const maxValue = d3.max(formatData, d => d.value) || 10;
    const colorScale = d3.scaleSequential()
      .domain([0, maxValue])
      .interpolator(d3.interpolateBlues);
    
    if (timeRange === 'week') {
      // Create a week view (horizontal bar chart)
      const daysOfWeek = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const cellWidth = (width - margin.left - margin.right) / 7;
      
      // Add day labels
      svg.selectAll('.dayLabel')
        .data(daysOfWeek)
        .enter()
        .append('text')
        .attr('class', 'dayLabel')
        .attr('x', (d, i) => i * cellWidth + cellWidth / 2)
        .attr('y', -5)
        .attr('text-anchor', 'middle')
        .attr('font-size', '10px')
        .attr('fill', '#666')
        .text(d => d);
      
      // Add cells
      svg.selectAll('.cell')
        .data(formatData)
        .enter()
        .append('rect')
        .attr('class', 'cell')
        .attr('x', (d, i) => i * cellWidth)
        .attr('y', 0)
        .attr('width', cellWidth - 2)
        .attr('height', cellSize)
        .attr('rx', 2)
        .attr('ry', 2)
        .attr('fill', d => colorScale(d.value))
        .on('mouseover', function(event, d) {
          setHoveredData(d);
          d3.select(this)
            .attr('stroke', '#000')
            .attr('stroke-width', 1);
        })
        .on('mouseout', function() {
          setHoveredData(null);
          d3.select(this)
            .attr('stroke', 'none');
        });
        
    } else if (timeRange === 'month') {
      // Create a month view (calendar grid)
      const weeks = 5; // 5 weeks in a month view
      const days = 7;  // 7 days in a week
      
      const dayLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      
      // Add day of week labels
      svg.selectAll('.dayLabel')
        .data(dayLabels)
        .enter()
        .append('text')
        .attr('class', 'dayLabel')
        .attr('x', -5)
        .attr('y', (d, i) => i * cellSize + cellSize / 2)
        .attr('text-anchor', 'end')
        .attr('dominant-baseline', 'middle')
        .attr('font-size', '9px')
        .attr('fill', '#666')
        .text(d => d.substring(0, 1));
      
      // Add cells for each day
      const daysInMonth = Math.min(formatData.length, weeks * days);
      const cellData = formatData.slice(0, daysInMonth);
      
      svg.selectAll('.cell')
        .data(cellData)
        .enter()
        .append('rect')
        .attr('class', 'cell')
        .attr('x', (d, i) => Math.floor(i / 7) * cellSize)
        .attr('y', (d, i) => (i % 7) * cellSize)
        .attr('width', cellSize - 2)
        .attr('height', cellSize - 2)
        .attr('rx', 2)
        .attr('ry', 2)
        .attr('fill', d => colorScale(d.value))
        .on('mouseover', function(event, d) {
          setHoveredData(d);
          d3.select(this)
            .attr('stroke', '#000')
            .attr('stroke-width', 1);
        })
        .on('mouseout', function() {
          setHoveredData(null);
          d3.select(this)
            .attr('stroke', 'none');
        });
      
      // Add date labels (1-31)
      svg.selectAll('.dateLabel')
        .data(cellData)
        .enter()
        .append('text')
        .attr('class', 'dateLabel')
        .attr('x', (d, i) => Math.floor(i / 7) * cellSize + cellSize / 2)
        .attr('y', (d, i) => (i % 7) * cellSize + cellSize / 2)
        .attr('text-anchor', 'middle')
        .attr('dominant-baseline', 'middle')
        .attr('font-size', '8px')
        .attr('fill', d => d.value > maxValue * 0.7 ? '#fff' : '#333')
        .text((d, i) => i + 1);
        
    } else if (timeRange === 'year') {
      // Year view with months across the top
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const cellWidth = (width - margin.left - margin.right) / 53; // 53 weeks max in a year
      const cellHeight = cellSize;
      
      // Add month labels
      svg.selectAll('.monthLabel')
        .data(months)
        .enter()
        .append('text')
        .attr('class', 'monthLabel')
        .attr('x', (d, i) => i * (width - margin.left - margin.right) / 12 + cellWidth)
        .attr('y', -5)
        .attr('text-anchor', 'start')
        .attr('font-size', '9px')
        .attr('fill', '#666')
        .text(d => d);
      
      // Create a simplified year view (just colored blocks for each week)
      svg.selectAll('.cell')
        .data(formatData)
        .enter()
        .append('rect')
        .attr('class', 'cell')
        .attr('x', (d, i) => Math.floor(i / 7) * cellWidth)
        .attr('y', (d, i) => (i % 7) * cellHeight)
        .attr('width', cellWidth - 1)
        .attr('height', cellHeight - 1)
        .attr('rx', 2)
        .attr('ry', 2)
        .attr('fill', d => colorScale(d.value))
        .on('mouseover', function(event, d) {
          setHoveredData(d);
          d3.select(this)
            .attr('stroke', '#000')
            .attr('stroke-width', 1);
        })
        .on('mouseout', function() {
          setHoveredData(null);
          d3.select(this)
            .attr('stroke', 'none');
        });
    }
    
    // Add legend
    const legendWidth = 150;
    const legendHeight = 10;
    const legendX = width - legendWidth - margin.right;
    
    const legendScale = d3.scaleLinear()
      .domain([0, maxValue])
      .range([0, legendWidth]);
      
    const legendAxis = d3.axisBottom(legendScale)
      .ticks(5)
      .tickSize(5);
    
    const defs = svg.append('defs');
    const linearGradient = defs.append('linearGradient')
      .attr('id', 'linear-gradient');
      
    linearGradient.selectAll('stop')
      .data([
        {offset: "0%", color: colorScale(0)},
        {offset: "100%", color: colorScale(maxValue)}
      ])
      .enter()
      .append('stop')
      .attr('offset', d => d.offset)
      .attr('stop-color', d => d.color);
    
    svg.append('rect')
      .attr('x', legendX)
      .attr('y', height - legendHeight - 20)
      .attr('width', legendWidth)
      .attr('height', legendHeight)
      .style('fill', 'url(#linear-gradient)');
      
    svg.append('g')
      .attr('transform', `translate(${legendX}, ${height - 20})`)
      .call(legendAxis)
      .selectAll('text')
      .attr('font-size', '8px');
    
    svg.append('text')
      .attr('x', legendX)
      .attr('y', height - legendHeight - 25)
      .attr('font-size', '9px')
      .attr('fill', '#666')
      .attr('text-anchor', 'start')
      .text('Activity');
      
  }, [researchActivity.data, timeRange, isLoading, isError]);

  return (
    <div className="p-4">
      <div className="flex justify-between items-center mb-4">
        <h3 className="text-lg font-medium">Research Activity</h3>
        
        <div className="flex items-center">
          <HoverCard>
            <HoverCardTrigger asChild>
              <span className="mr-2 cursor-help">
                <AlertCircle className="w-4 h-4 text-muted-foreground" />
              </span>
            </HoverCardTrigger>
            <HoverCardContent className="w-80">
              <div className="space-y-2">
                <h4 className="font-semibold">About Research Activity</h4>
                <p className="text-sm text-muted-foreground">
                  This heatmap displays your research activity over time.
                  Darker colors indicate more activity on that day.
                </p>
              </div>
            </HoverCardContent>
          </HoverCard>
          
          <Tabs 
            value={timeRange} 
            onValueChange={(value) => changeTimeRange(value as TimeRange)}
            className="z-10"
          >
            <TabsList className="h-8">
              <TabsTrigger value="week" className="text-xs">Week</TabsTrigger>
              <TabsTrigger value="month" className="text-xs">Month</TabsTrigger>
              <TabsTrigger value="year" className="text-xs">Year</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
      </div>
      
      <div className="relative">
        {isLoading ? (
          <div className="h-[180px] flex items-center justify-center">
            <div className="animate-spin h-6 w-6 border-2 border-primary border-t-transparent rounded-full"></div>
          </div>
        ) : isError ? (
          <div className="h-[180px] flex items-center justify-center">
            <p className="text-destructive flex items-center">
              <AlertCircle className="w-4 h-4 mr-2" /> Failed to load activity data
            </p>
          </div>
        ) : (
          <div className="mt-2">
            <svg ref={svgRef} className="w-full"></svg>
            
            {hoveredData && (
              <div 
                className="absolute bg-white border border-gray-200 rounded-md p-2 shadow-md text-xs z-50"
                style={{ 
                  top: '40px',
                  right: '20px'
                }}
              >
                <p className="font-semibold">{hoveredData.date}</p>
                <p>{hoveredData.papers} papers</p>
                <p className="text-muted-foreground">
                  Topics: {hoveredData.categories.join(', ')}
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
