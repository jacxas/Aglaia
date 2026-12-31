import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as d3 from 'd3';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Database,
  HardDrive,
  Minimize2,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';

interface SqliteDbStatEntry {
  name: string;
  kind: 'table' | 'index';
  pages: number;
  totalBytes: number;
  usedBytes: number;
  unusedBytes: number;
  fillFactorPct: number;
  cells: number;
  healthScore: number;
  status: 'Optimal' | 'Fair' | 'Fragmented';
}

interface SqliteHealthSnapshot {
  timestamp: string;
  timestampMs: number;
  freelistFragPct: number;
  btreeUnusedPct: number;
  cacheHitRatio: number;
  workingSetFitPct: number;
  indexHealthScore: number;
  pageCount: number;
  freelistCount: number;
  sizeBytes: number;
  cacheHits: number;
  cacheMisses: number;
  eventLabel?: string;
}

interface SqliteHealthReport {
  current: SqliteHealthSnapshot;
  history: SqliteHealthSnapshot[];
  tablesAndIndexes: SqliteDbStatEntry[];
  integrity: {
    quickCheck: string;
    journalMode: string;
    autoVacuumMode: string;
    cacheSizeKiB: number;
    pageSize: number;
    totalCacheHits: number;
    totalCacheMisses: number;
  };
}

export interface DatabaseHealthAlertConfig {
  enabled: boolean;
  freelistFragEnabled: boolean;
  maxFreelistFragPct: number;
  btreeUnusedEnabled: boolean;
  maxBtreeUnusedPct: number;
  cacheHitEnabled: boolean;
  minCacheHitRatio: number;
  indexHealthEnabled: boolean;
  minIndexHealthScore: number;
}

interface ActiveHealthAlert {
  id: 'freelistFrag' | 'btreeUnused' | 'cacheHit' | 'indexHealth';
  label: string;
  currentText: string;
  thresholdText: string;
  message: string;
}

const ALERT_CONFIG_STORAGE_KEY = 'aglaia_db_health_alerts_v1';

const DEFAULT_ALERT_CONFIG: DatabaseHealthAlertConfig = {
  enabled: true,
  freelistFragEnabled: true,
  maxFreelistFragPct: 20,
  btreeUnusedEnabled: true,
  maxBtreeUnusedPct: 95,
  cacheHitEnabled: true,
  minCacheHitRatio: 75,
  indexHealthEnabled: true,
  minIndexHealthScore: 50,
};

function loadSavedAlertConfig(): DatabaseHealthAlertConfig {
  try {
    const raw = localStorage.getItem(ALERT_CONFIG_STORAGE_KEY);
    if (!raw) return DEFAULT_ALERT_CONFIG;
    const parsed = JSON.parse(raw);
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : DEFAULT_ALERT_CONFIG.enabled,
      freelistFragEnabled:
        typeof parsed.freelistFragEnabled === 'boolean'
          ? parsed.freelistFragEnabled
          : DEFAULT_ALERT_CONFIG.freelistFragEnabled,
      maxFreelistFragPct:
        typeof parsed.maxFreelistFragPct === 'number' && Number.isFinite(parsed.maxFreelistFragPct)
          ? Math.max(0, Math.min(100, parsed.maxFreelistFragPct))
          : DEFAULT_ALERT_CONFIG.maxFreelistFragPct,
      btreeUnusedEnabled:
        typeof parsed.btreeUnusedEnabled === 'boolean'
          ? parsed.btreeUnusedEnabled
          : DEFAULT_ALERT_CONFIG.btreeUnusedEnabled,
      maxBtreeUnusedPct:
        typeof parsed.maxBtreeUnusedPct === 'number' && Number.isFinite(parsed.maxBtreeUnusedPct)
          ? Math.max(0, Math.min(100, parsed.maxBtreeUnusedPct))
          : DEFAULT_ALERT_CONFIG.maxBtreeUnusedPct,
      cacheHitEnabled:
        typeof parsed.cacheHitEnabled === 'boolean'
          ? parsed.cacheHitEnabled
          : DEFAULT_ALERT_CONFIG.cacheHitEnabled,
      minCacheHitRatio:
        typeof parsed.minCacheHitRatio === 'number' && Number.isFinite(parsed.minCacheHitRatio)
          ? Math.max(0, Math.min(100, parsed.minCacheHitRatio))
          : DEFAULT_ALERT_CONFIG.minCacheHitRatio,
      indexHealthEnabled:
        typeof parsed.indexHealthEnabled === 'boolean'
          ? parsed.indexHealthEnabled
          : DEFAULT_ALERT_CONFIG.indexHealthEnabled,
      minIndexHealthScore:
        typeof parsed.minIndexHealthScore === 'number' && Number.isFinite(parsed.minIndexHealthScore)
          ? Math.max(0, Math.min(100, parsed.minIndexHealthScore))
          : DEFAULT_ALERT_CONFIG.minIndexHealthScore,
    };
  } catch {
    return DEFAULT_ALERT_CONFIG;
  }
}

interface SqliteDatabaseHealthProps {
  theme: 'light' | 'dark';
  refreshTrigger?: number;
  onAfterCompact?: () => Promise<void> | void;
  onAlertStatusChange?: (activeAlertsCount: number) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function useContainerWidth(ref: React.RefObject<HTMLDivElement | null>, fallback = 520): number {
  const [width, setWidth] = useState<number>(fallback);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const next = Math.floor(el.getBoundingClientRect().width);
      if (next > 120) setWidth(next);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);

  return width;
}

// ==========================================
// D3 CHART 1: PAGE FRAGMENTATION OVER TIME
// ==========================================
function FragmentationD3Chart({
  data,
  theme,
  freelistAlertThreshold,
  btreeAlertThreshold,
}: {
  data: SqliteHealthSnapshot[];
  theme: 'light' | 'dark';
  freelistAlertThreshold: number | null;
  btreeAlertThreshold: number | null;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const width = useContainerWidth(containerRef, 480);
  const [hoverInfo, setHoverInfo] = useState<{
    x: number;
    point: SqliteHealthSnapshot;
  } | null>(null);

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl || data.length === 0) return;

    const height = 210;
    const margin = { top: 14, right: 16, bottom: 28, left: 42 };
    const innerW = Math.max(120, width - margin.left - margin.right);
    const innerH = height - margin.top - margin.bottom;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();

    const g = svg
      .attr('viewBox', `0 0 ${width} ${height}`)
      .append('g')
      .attr('transform', `translate(${margin.left},${margin.top})`);

    const extent = d3.extent(data, (d) => d.timestampMs) as [number, number];
    const minT = extent[0] === extent[1] ? extent[0] - 10000 : extent[0];
    const maxT = extent[0] === extent[1] ? extent[1] + 10000 : extent[1];

    const x = d3.scaleTime().domain([new Date(minT), new Date(maxT)]).range([0, innerW]);

    const maxVal = Math.max(
      15,
      d3.max(data, (d) => Math.max(d.freelistFragPct, d.btreeUnusedPct)) || 15,
      freelistAlertThreshold ?? 0,
      btreeAlertThreshold ?? 0
    );
    const y = d3.scaleLinear().domain([0, Math.min(100, Math.ceil(maxVal * 1.1))]).nice().range([innerH, 0]);

    const gridColor = theme === 'light' ? '#e4e4e7' : '#1e293b';
    const textColor = theme === 'light' ? '#52525b' : '#94a3b8';

    // Horizontal gridlines
    g.append('g')
      .selectAll('line')
      .data(y.ticks(4))
      .join('line')
      .attr('x1', 0)
      .attr('x2', innerW)
      .attr('y1', (d) => y(d))
      .attr('y2', (d) => y(d))
      .attr('stroke', gridColor)
      .attr('stroke-dasharray', '3 3');

    // Gradient definitions
    const defs = svg.append('defs');
    const btreeGrad = defs
      .append('linearGradient')
      .attr('id', 'btree-slack-grad')
      .attr('x1', '0%')
      .attr('y1', '0%')
      .attr('x2', '0%')
      .attr('y2', '100%');
    btreeGrad.append('stop').attr('offset', '0%').attr('stop-color', '#6366f1').attr('stop-opacity', 0.28);
    btreeGrad.append('stop').attr('offset', '100%').attr('stop-color', '#6366f1').attr('stop-opacity', 0.02);

    const freelistGrad = defs
      .append('linearGradient')
      .attr('id', 'freelist-frag-grad')
      .attr('x1', '0%')
      .attr('y1', '0%')
      .attr('x2', '0%')
      .attr('y2', '100%');
    freelistGrad.append('stop').attr('offset', '0%').attr('stop-color', '#f59e0b').attr('stop-opacity', 0.35);
    freelistGrad.append('stop').attr('offset', '100%').attr('stop-color', '#f59e0b').attr('stop-opacity', 0.02);

    // B-tree slack area & line
    const btreeArea = d3
      .area<SqliteHealthSnapshot>()
      .x((d) => x(new Date(d.timestampMs)))
      .y0(innerH)
      .y1((d) => y(d.btreeUnusedPct))
      .curve(d3.curveMonotoneX);

    const btreeLine = d3
      .line<SqliteHealthSnapshot>()
      .x((d) => x(new Date(d.timestampMs)))
      .y((d) => y(d.btreeUnusedPct))
      .curve(d3.curveMonotoneX);

    g.append('path').datum(data).attr('fill', 'url(#btree-slack-grad)').attr('d', btreeArea);
    g.append('path')
      .datum(data)
      .attr('fill', 'none')
      .attr('stroke', '#6366f1')
      .attr('stroke-width', 2)
      .attr('d', btreeLine);

    // Freelist fragmentation area & line
    const freelistArea = d3
      .area<SqliteHealthSnapshot>()
      .x((d) => x(new Date(d.timestampMs)))
      .y0(innerH)
      .y1((d) => y(d.freelistFragPct))
      .curve(d3.curveMonotoneX);

    const freelistLine = d3
      .line<SqliteHealthSnapshot>()
      .x((d) => x(new Date(d.timestampMs)))
      .y((d) => y(d.freelistFragPct))
      .curve(d3.curveMonotoneX);

    g.append('path').datum(data).attr('fill', 'url(#freelist-frag-grad)').attr('d', freelistArea);
    g.append('path')
      .datum(data)
      .attr('fill', 'none')
      .attr('stroke', '#f59e0b')
      .attr('stroke-width', 2.2)
      .attr('d', freelistLine);

    // Points
    g.selectAll('.dot-btree')
      .data(data)
      .join('circle')
      .attr('cx', (d) => x(new Date(d.timestampMs)))
      .attr('cy', (d) => y(d.btreeUnusedPct))
      .attr('r', 2.5)
      .attr('fill', '#6366f1');

    g.selectAll('.dot-freelist')
      .data(data)
      .join('circle')
      .attr('cx', (d) => x(new Date(d.timestampMs)))
      .attr('cy', (d) => y(d.freelistFragPct))
      .attr('r', 2.5)
      .attr('fill', '#f59e0b');

    // Alert threshold reference lines
    if (freelistAlertThreshold !== null) {
      g.append('line')
        .attr('x1', 0)
        .attr('x2', innerW)
        .attr('y1', y(freelistAlertThreshold))
        .attr('y2', y(freelistAlertThreshold))
        .attr('stroke', '#e11d48')
        .attr('stroke-width', 1.4)
        .attr('stroke-dasharray', '5 4');
      g.append('text')
        .attr('x', innerW - 2)
        .attr('y', Math.max(10, y(freelistAlertThreshold) - 4))
        .attr('text-anchor', 'end')
        .attr('fill', '#e11d48')
        .style('font-size', '9.5px')
        .style('font-family', 'monospace')
        .text(`Freelist Alert > ${freelistAlertThreshold}%`);
    }

    if (btreeAlertThreshold !== null) {
      g.append('line')
        .attr('x1', 0)
        .attr('x2', innerW)
        .attr('y1', y(btreeAlertThreshold))
        .attr('y2', y(btreeAlertThreshold))
        .attr('stroke', '#be123c')
        .attr('stroke-width', 1.2)
        .attr('stroke-dasharray', '3 3')
        .attr('stroke-opacity', 0.85);
      g.append('text')
        .attr('x', 4)
        .attr('y', Math.max(10, y(btreeAlertThreshold) - 4))
        .attr('text-anchor', 'start')
        .attr('fill', '#be123c')
        .style('font-size', '9.5px')
        .style('font-family', 'monospace')
        .text(`Slack Alert > ${btreeAlertThreshold}%`);
    }

    // Axes
    const xAxis = d3
      .axisBottom(x)
      .ticks(Math.min(5, data.length))
      .tickFormat((d) => d3.timeFormat('%H:%M:%S')(d as Date));
    const yAxis = d3.axisLeft(y).ticks(4).tickFormat((d) => `${d}%`);

    g.append('g')
      .attr('transform', `translate(0,${innerH})`)
      .call(xAxis)
      .call((sel) => sel.select('.domain').attr('stroke', gridColor))
      .call((sel) => sel.selectAll('text').attr('fill', textColor).style('font-size', '10px').style('font-family', 'monospace'));

    g.append('g')
      .call(yAxis)
      .call((sel) => sel.select('.domain').remove())
      .call((sel) => sel.selectAll('line').remove())
      .call((sel) => sel.selectAll('text').attr('fill', textColor).style('font-size', '10px').style('font-family', 'monospace'));

    // Interactive hover overlay
    const bisect = d3.bisector<SqliteHealthSnapshot, Date>((d) => new Date(d.timestampMs)).left;
    const crosshair = g
      .append('line')
      .attr('y1', 0)
      .attr('y2', innerH)
      .attr('stroke', theme === 'light' ? '#71717a' : '#94a3b8')
      .attr('stroke-dasharray', '3 3')
      .style('opacity', 0);

    g.append('rect')
      .attr('width', innerW)
      .attr('height', innerH)
      .attr('fill', 'transparent')
      .style('cursor', 'crosshair')
      .on('mousemove', (event: MouseEvent) => {
        const [mx] = d3.pointer(event);
        const hoveredDate = x.invert(mx);
        const idx = Math.min(data.length - 1, Math.max(0, bisect(data, hoveredDate, 0)));
        const d0 = data[Math.max(0, idx - 1)];
        const d1 = data[idx];
        const chosen =
          d0 && hoveredDate.getTime() - d0.timestampMs < d1.timestampMs - hoveredDate.getTime()
            ? d0
            : d1;
        const cx = x(new Date(chosen.timestampMs));
        crosshair.attr('x1', cx).attr('x2', cx).style('opacity', 0.8);
        setHoverInfo({ x: margin.left + cx, point: chosen });
      })
      .on('mouseleave', () => {
        crosshair.style('opacity', 0);
        setHoverInfo(null);
      });
  }, [data, width, theme, freelistAlertThreshold, btreeAlertThreshold]);

  return (
    <div ref={containerRef} className="relative w-full">
      <svg ref={svgRef} className="w-full h-[210px] overflow-visible" />
      {hoverInfo && (
        <div
          className={`pointer-events-none absolute top-2 z-20 px-2.5 py-1.5 rounded-lg border font-mono text-[10px] shadow-md ${
            theme === 'light'
              ? 'bg-white/95 border-zinc-300 text-zinc-900'
              : 'bg-slate-950/95 border-slate-700 text-slate-100'
          }`}
          style={{
            left: hoverInfo.x > width * 0.6 ? Math.max(8, hoverInfo.x - 168) : hoverInfo.x + 12,
          }}
        >
          <p className="font-bold text-orange-500 mb-0.5">{hoverInfo.point.timestamp}</p>
          <p>Freelist Frag: {hoverInfo.point.freelistFragPct}% ({hoverInfo.point.freelistCount}/{hoverInfo.point.pageCount} pgs)</p>
          <p>B-Tree Slack: {hoverInfo.point.btreeUnusedPct}%</p>
        </div>
      )}
    </div>
  );
}

// ==========================================
// D3 CHART 2: CACHE HIT RATIO OVER TIME
// ==========================================
function CacheHitRatioD3Chart({
  data,
  theme,
  minCacheHitAlertThreshold,
}: {
  data: SqliteHealthSnapshot[];
  theme: 'light' | 'dark';
  minCacheHitAlertThreshold: number | null;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const width = useContainerWidth(containerRef, 480);
  const [hoverInfo, setHoverInfo] = useState<{
    x: number;
    point: SqliteHealthSnapshot;
  } | null>(null);

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl || data.length === 0) return;

    const height = 210;
    const margin = { top: 14, right: 16, bottom: 28, left: 44 };
    const innerW = Math.max(120, width - margin.left - margin.right);
    const innerH = height - margin.top - margin.bottom;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();

    const g = svg
      .attr('viewBox', `0 0 ${width} ${height}`)
      .append('g')
      .attr('transform', `translate(${margin.left},${margin.top})`);

    const extent = d3.extent(data, (d) => d.timestampMs) as [number, number];
    const minT = extent[0] === extent[1] ? extent[0] - 10000 : extent[0];
    const maxT = extent[0] === extent[1] ? extent[1] + 10000 : extent[1];

    const x = d3.scaleTime().domain([new Date(minT), new Date(maxT)]).range([0, innerW]);

    const minRatio = Math.min(
      d3.min(data, (d) => Math.min(d.cacheHitRatio, d.workingSetFitPct)) ?? 50,
      minCacheHitAlertThreshold ?? 100
    );
    const yMin = Math.max(0, Math.floor((minRatio - 10) / 10) * 10);
    const y = d3.scaleLinear().domain([yMin, 100]).range([innerH, 0]);

    const gridColor = theme === 'light' ? '#e4e4e7' : '#1e293b';
    const textColor = theme === 'light' ? '#52525b' : '#94a3b8';

    g.append('g')
      .selectAll('line')
      .data(y.ticks(4))
      .join('line')
      .attr('x1', 0)
      .attr('x2', innerW)
      .attr('y1', (d) => y(d))
      .attr('y2', (d) => y(d))
      .attr('stroke', gridColor)
      .attr('stroke-dasharray', '3 3');

    const defs = svg.append('defs');
    const hitGrad = defs
      .append('linearGradient')
      .attr('id', 'cache-hit-grad')
      .attr('x1', '0%')
      .attr('y1', '0%')
      .attr('x2', '0%')
      .attr('y2', '100%');
    hitGrad.append('stop').attr('offset', '0%').attr('stop-color', '#10b981').attr('stop-opacity', 0.34);
    hitGrad.append('stop').attr('offset', '100%').attr('stop-color', '#10b981').attr('stop-opacity', 0.02);

    const hitArea = d3
      .area<SqliteHealthSnapshot>()
      .x((d) => x(new Date(d.timestampMs)))
      .y0(innerH)
      .y1((d) => y(d.cacheHitRatio))
      .curve(d3.curveMonotoneX);

    const hitLine = d3
      .line<SqliteHealthSnapshot>()
      .x((d) => x(new Date(d.timestampMs)))
      .y((d) => y(d.cacheHitRatio))
      .curve(d3.curveMonotoneX);

    const fitLine = d3
      .line<SqliteHealthSnapshot>()
      .x((d) => x(new Date(d.timestampMs)))
      .y((d) => y(d.workingSetFitPct))
      .curve(d3.curveMonotoneX);

    g.append('path').datum(data).attr('fill', 'url(#cache-hit-grad)').attr('d', hitArea);
    g.append('path')
      .datum(data)
      .attr('fill', 'none')
      .attr('stroke', '#0ea5e9')
      .attr('stroke-width', 1.6)
      .attr('stroke-dasharray', '4 3')
      .attr('d', fitLine);
    g.append('path')
      .datum(data)
      .attr('fill', 'none')
      .attr('stroke', '#10b981')
      .attr('stroke-width', 2.2)
      .attr('d', hitLine);

    g.selectAll('.dot-hit')
      .data(data)
      .join('circle')
      .attr('cx', (d) => x(new Date(d.timestampMs)))
      .attr('cy', (d) => y(d.cacheHitRatio))
      .attr('r', 2.5)
      .attr('fill', '#10b981');

    if (minCacheHitAlertThreshold !== null) {
      g.append('line')
        .attr('x1', 0)
        .attr('x2', innerW)
        .attr('y1', y(minCacheHitAlertThreshold))
        .attr('y2', y(minCacheHitAlertThreshold))
        .attr('stroke', '#e11d48')
        .attr('stroke-width', 1.4)
        .attr('stroke-dasharray', '5 4');
      g.append('text')
        .attr('x', innerW - 2)
        .attr('y', Math.max(10, y(minCacheHitAlertThreshold) - 4))
        .attr('text-anchor', 'end')
        .attr('fill', '#e11d48')
        .style('font-size', '9.5px')
        .style('font-family', 'monospace')
        .text(`Alert < ${minCacheHitAlertThreshold}%`);
    }

    const xAxis = d3
      .axisBottom(x)
      .ticks(Math.min(5, data.length))
      .tickFormat((d) => d3.timeFormat('%H:%M:%S')(d as Date));
    const yAxis = d3.axisLeft(y).ticks(4).tickFormat((d) => `${d}%`);

    g.append('g')
      .attr('transform', `translate(0,${innerH})`)
      .call(xAxis)
      .call((sel) => sel.select('.domain').attr('stroke', gridColor))
      .call((sel) => sel.selectAll('text').attr('fill', textColor).style('font-size', '10px').style('font-family', 'monospace'));

    g.append('g')
      .call(yAxis)
      .call((sel) => sel.select('.domain').remove())
      .call((sel) => sel.selectAll('line').remove())
      .call((sel) => sel.selectAll('text').attr('fill', textColor).style('font-size', '10px').style('font-family', 'monospace'));

    const bisect = d3.bisector<SqliteHealthSnapshot, Date>((d) => new Date(d.timestampMs)).left;
    const crosshair = g
      .append('line')
      .attr('y1', 0)
      .attr('y2', innerH)
      .attr('stroke', theme === 'light' ? '#71717a' : '#94a3b8')
      .attr('stroke-dasharray', '3 3')
      .style('opacity', 0);

    g.append('rect')
      .attr('width', innerW)
      .attr('height', innerH)
      .attr('fill', 'transparent')
      .style('cursor', 'crosshair')
      .on('mousemove', (event: MouseEvent) => {
        const [mx] = d3.pointer(event);
        const hoveredDate = x.invert(mx);
        const idx = Math.min(data.length - 1, Math.max(0, bisect(data, hoveredDate, 0)));
        const d0 = data[Math.max(0, idx - 1)];
        const d1 = data[idx];
        const chosen =
          d0 && hoveredDate.getTime() - d0.timestampMs < d1.timestampMs - hoveredDate.getTime()
            ? d0
            : d1;
        const cx = x(new Date(chosen.timestampMs));
        crosshair.attr('x1', cx).attr('x2', cx).style('opacity', 0.8);
        setHoverInfo({ x: margin.left + cx, point: chosen });
      })
      .on('mouseleave', () => {
        crosshair.style('opacity', 0);
        setHoverInfo(null);
      });
  }, [data, width, theme, minCacheHitAlertThreshold]);

  return (
    <div ref={containerRef} className="relative w-full">
      <svg ref={svgRef} className="w-full h-[210px] overflow-visible" />
      {hoverInfo && (
        <div
          className={`pointer-events-none absolute top-2 z-20 px-2.5 py-1.5 rounded-lg border font-mono text-[10px] shadow-md ${
            theme === 'light'
              ? 'bg-white/95 border-zinc-300 text-zinc-900'
              : 'bg-slate-950/95 border-slate-700 text-slate-100'
          }`}
          style={{
            left: hoverInfo.x > width * 0.6 ? Math.max(8, hoverInfo.x - 168) : hoverInfo.x + 12,
          }}
        >
          <p className="font-bold text-emerald-500 mb-0.5">{hoverInfo.point.timestamp}</p>
          <p>Cache Hit Ratio: {hoverInfo.point.cacheHitRatio}%</p>
          <p>
            Lookups: {hoverInfo.point.cacheHits} hits / {hoverInfo.point.cacheMisses} misses
          </p>
          <p>Working Set Fit: {hoverInfo.point.workingSetFitPct}%</p>
        </div>
      )}
    </div>
  );
}

// ==========================================
// D3 CHART 3A: INDEX HEALTH TREND OVER TIME
// ==========================================
function IndexHealthTrendD3Chart({
  data,
  theme,
  minIndexHealthAlertThreshold,
}: {
  data: SqliteHealthSnapshot[];
  theme: 'light' | 'dark';
  minIndexHealthAlertThreshold: number | null;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const width = useContainerWidth(containerRef, 480);
  const [hoverInfo, setHoverInfo] = useState<{
    x: number;
    point: SqliteHealthSnapshot;
  } | null>(null);

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl || data.length === 0) return;

    const height = 195;
    const margin = { top: 14, right: 16, bottom: 28, left: 42 };
    const innerW = Math.max(120, width - margin.left - margin.right);
    const innerH = height - margin.top - margin.bottom;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();

    const g = svg
      .attr('viewBox', `0 0 ${width} ${height}`)
      .append('g')
      .attr('transform', `translate(${margin.left},${margin.top})`);

    const extent = d3.extent(data, (d) => d.timestampMs) as [number, number];
    const minT = extent[0] === extent[1] ? extent[0] - 10000 : extent[0];
    const maxT = extent[0] === extent[1] ? extent[1] + 10000 : extent[1];

    const x = d3.scaleTime().domain([new Date(minT), new Date(maxT)]).range([0, innerW]);
    const y = d3.scaleLinear().domain([0, 100]).range([innerH, 0]);

    const gridColor = theme === 'light' ? '#e4e4e7' : '#1e293b';
    const textColor = theme === 'light' ? '#52525b' : '#94a3b8';

    g.append('g')
      .selectAll('line')
      .data([25, 50, 75, 100])
      .join('line')
      .attr('x1', 0)
      .attr('x2', innerW)
      .attr('y1', (d) => y(d))
      .attr('y2', (d) => y(d))
      .attr('stroke', gridColor)
      .attr('stroke-dasharray', '3 3');

    // Optimal threshold line at 80
    g.append('line')
      .attr('x1', 0)
      .attr('x2', innerW)
      .attr('y1', y(80))
      .attr('y2', y(80))
      .attr('stroke', '#10b981')
      .attr('stroke-opacity', 0.5)
      .attr('stroke-dasharray', '4 4');

    const defs = svg.append('defs');
    const idxGrad = defs
      .append('linearGradient')
      .attr('id', 'index-health-grad')
      .attr('x1', '0%')
      .attr('y1', '0%')
      .attr('x2', '0%')
      .attr('y2', '100%');
    idxGrad.append('stop').attr('offset', '0%').attr('stop-color', '#f97316').attr('stop-opacity', 0.34);
    idxGrad.append('stop').attr('offset', '100%').attr('stop-color', '#f97316').attr('stop-opacity', 0.02);

    const area = d3
      .area<SqliteHealthSnapshot>()
      .x((d) => x(new Date(d.timestampMs)))
      .y0(innerH)
      .y1((d) => y(d.indexHealthScore))
      .curve(d3.curveMonotoneX);

    const line = d3
      .line<SqliteHealthSnapshot>()
      .x((d) => x(new Date(d.timestampMs)))
      .y((d) => y(d.indexHealthScore))
      .curve(d3.curveMonotoneX);

    g.append('path').datum(data).attr('fill', 'url(#index-health-grad)').attr('d', area);
    g.append('path')
      .datum(data)
      .attr('fill', 'none')
      .attr('stroke', '#f97316')
      .attr('stroke-width', 2.2)
      .attr('d', line);

    g.selectAll('.dot-idx')
      .data(data)
      .join('circle')
      .attr('cx', (d) => x(new Date(d.timestampMs)))
      .attr('cy', (d) => y(d.indexHealthScore))
      .attr('r', 2.5)
      .attr('fill', '#f97316');

    if (minIndexHealthAlertThreshold !== null) {
      g.append('line')
        .attr('x1', 0)
        .attr('x2', innerW)
        .attr('y1', y(minIndexHealthAlertThreshold))
        .attr('y2', y(minIndexHealthAlertThreshold))
        .attr('stroke', '#e11d48')
        .attr('stroke-width', 1.4)
        .attr('stroke-dasharray', '5 4');
      g.append('text')
        .attr('x', innerW - 2)
        .attr('y', Math.max(10, y(minIndexHealthAlertThreshold) - 4))
        .attr('text-anchor', 'end')
        .attr('fill', '#e11d48')
        .style('font-size', '9.5px')
        .style('font-family', 'monospace')
        .text(`Alert < ${minIndexHealthAlertThreshold}`);
    }

    const xAxis = d3
      .axisBottom(x)
      .ticks(Math.min(5, data.length))
      .tickFormat((d) => d3.timeFormat('%H:%M:%S')(d as Date));
    const yAxis = d3.axisLeft(y).tickValues([0, 25, 50, 75, 100]);

    g.append('g')
      .attr('transform', `translate(0,${innerH})`)
      .call(xAxis)
      .call((sel) => sel.select('.domain').attr('stroke', gridColor))
      .call((sel) => sel.selectAll('text').attr('fill', textColor).style('font-size', '10px').style('font-family', 'monospace'));

    g.append('g')
      .call(yAxis)
      .call((sel) => sel.select('.domain').remove())
      .call((sel) => sel.selectAll('line').remove())
      .call((sel) => sel.selectAll('text').attr('fill', textColor).style('font-size', '10px').style('font-family', 'monospace'));

    const bisect = d3.bisector<SqliteHealthSnapshot, Date>((d) => new Date(d.timestampMs)).left;
    const crosshair = g
      .append('line')
      .attr('y1', 0)
      .attr('y2', innerH)
      .attr('stroke', theme === 'light' ? '#71717a' : '#94a3b8')
      .attr('stroke-dasharray', '3 3')
      .style('opacity', 0);

    g.append('rect')
      .attr('width', innerW)
      .attr('height', innerH)
      .attr('fill', 'transparent')
      .style('cursor', 'crosshair')
      .on('mousemove', (event: MouseEvent) => {
        const [mx] = d3.pointer(event);
        const hoveredDate = x.invert(mx);
        const idx = Math.min(data.length - 1, Math.max(0, bisect(data, hoveredDate, 0)));
        const d0 = data[Math.max(0, idx - 1)];
        const d1 = data[idx];
        const chosen =
          d0 && hoveredDate.getTime() - d0.timestampMs < d1.timestampMs - hoveredDate.getTime()
            ? d0
            : d1;
        const cx = x(new Date(chosen.timestampMs));
        crosshair.attr('x1', cx).attr('x2', cx).style('opacity', 0.8);
        setHoverInfo({ x: margin.left + cx, point: chosen });
      })
      .on('mouseleave', () => {
        crosshair.style('opacity', 0);
        setHoverInfo(null);
      });
  }, [data, width, theme, minIndexHealthAlertThreshold]);

  return (
    <div ref={containerRef} className="relative w-full">
      <svg ref={svgRef} className="w-full h-[195px] overflow-visible" />
      {hoverInfo && (
        <div
          className={`pointer-events-none absolute top-2 z-20 px-2.5 py-1.5 rounded-lg border font-mono text-[10px] shadow-md ${
            theme === 'light'
              ? 'bg-white/95 border-zinc-300 text-zinc-900'
              : 'bg-slate-950/95 border-slate-700 text-slate-100'
          }`}
          style={{
            left: hoverInfo.x > width * 0.6 ? Math.max(8, hoverInfo.x - 160) : hoverInfo.x + 12,
          }}
        >
          <p className="font-bold text-orange-500 mb-0.5">{hoverInfo.point.timestamp}</p>
          <p>Index Health: {hoverInfo.point.indexHealthScore} / 100</p>
          <p>DB Size: {formatBytes(hoverInfo.point.sizeBytes)}</p>
        </div>
      )}
    </div>
  );
}

// ==========================================
// D3 CHART 3B: TABLE & INDEX B-TREE FILL BAR CHART
// ==========================================
function TableIndexFillD3Chart({
  entries,
  theme,
}: {
  entries: SqliteDbStatEntry[];
  theme: 'light' | 'dark';
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const width = useContainerWidth(containerRef, 480);

  const chartHeight = Math.max(150, entries.length * 34 + 28);

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl || entries.length === 0) return;

    const margin = { top: 8, right: 64, bottom: 20, left: 155 };
    const innerW = Math.max(100, width - margin.left - margin.right);
    const innerH = Math.max(80, chartHeight - margin.top - margin.bottom);

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();

    const g = svg
      .attr('viewBox', `0 0 ${width} ${chartHeight}`)
      .append('g')
      .attr('transform', `translate(${margin.left},${margin.top})`);

    const y = d3
      .scaleBand()
      .domain(entries.map((e) => e.name))
      .range([0, innerH])
      .padding(0.32);

    const x = d3.scaleLinear().domain([0, 100]).range([0, innerW]);

    const trackColor = theme === 'light' ? '#e4e4e7' : '#1e293b';
    const labelColor = theme === 'light' ? '#27272a' : '#e2e8f0';
    const mutedColor = theme === 'light' ? '#71717a' : '#94a3b8';

    // Background slack bars (100% allocated)
    g.selectAll('.bar-track')
      .data(entries)
      .join('rect')
      .attr('x', 0)
      .attr('y', (d) => y(d.name) ?? 0)
      .attr('width', innerW)
      .attr('height', y.bandwidth())
      .attr('rx', 4)
      .attr('fill', trackColor);

    // Used B-tree payload bars
    g.selectAll('.bar-used')
      .data(entries)
      .join('rect')
      .attr('x', 0)
      .attr('y', (d) => y(d.name) ?? 0)
      .attr('width', (d) => Math.max(2, x(d.fillFactorPct)))
      .attr('height', y.bandwidth())
      .attr('rx', 4)
      .attr('fill', (d) =>
        d.kind === 'index'
          ? '#f97316'
          : d.status === 'Optimal'
          ? '#10b981'
          : d.status === 'Fair'
          ? '#f59e0b'
          : '#ef4444'
      );

    // Left object name labels
    g.selectAll('.row-label')
      .data(entries)
      .join('text')
      .attr('x', -8)
      .attr('y', (d) => (y(d.name) ?? 0) + y.bandwidth() / 2 + 4)
      .attr('text-anchor', 'end')
      .attr('fill', labelColor)
      .style('font-size', '10.5px')
      .style('font-family', 'monospace')
      .text((d) => (d.name.length > 20 ? `${d.name.slice(0, 19)}…` : d.name));

    // Right percentage labels
    g.selectAll('.val-label')
      .data(entries)
      .join('text')
      .attr('x', innerW + 8)
      .attr('y', (d) => (y(d.name) ?? 0) + y.bandwidth() / 2 + 4)
      .attr('fill', mutedColor)
      .style('font-size', '10px')
      .style('font-family', 'monospace')
      .text((d) => `${d.fillFactorPct}%`);

    const xAxis = d3.axisBottom(x).tickValues([0, 25, 50, 75, 100]).tickFormat((d) => `${d}%`);
    g.append('g')
      .attr('transform', `translate(0,${innerH})`)
      .call(xAxis)
      .call((sel) => sel.select('.domain').attr('stroke', trackColor))
      .call((sel) => sel.selectAll('text').attr('fill', mutedColor).style('font-size', '9.5px').style('font-family', 'monospace'));
  }, [entries, width, chartHeight, theme]);

  return (
    <div ref={containerRef} className="w-full">
      <svg ref={svgRef} style={{ height: `${chartHeight}px` }} className="w-full overflow-visible" />
    </div>
  );
}

// ==========================================
// MAIN COMPONENT: SQLITE DATABASE HEALTH TAB
// ==========================================
export default function SqliteDatabaseHealth({
  theme,
  refreshTrigger = 0,
  onAfterCompact,
  onAlertStatusChange,
}: SqliteDatabaseHealthProps) {
  const [report, setReport] = useState<SqliteHealthReport | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isCompacting, setIsCompacting] = useState<boolean>(false);
  const [autoSample, setAutoSample] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [alertConfig, setAlertConfig] = useState<DatabaseHealthAlertConfig>(() =>
    loadSavedAlertConfig()
  );
  const [showAlertPanel, setShowAlertPanel] = useState<boolean>(true);

  useEffect(() => {
    try {
      localStorage.setItem(ALERT_CONFIG_STORAGE_KEY, JSON.stringify(alertConfig));
    } catch {
      // ignore storage errors
    }
  }, [alertConfig]);

  const activeAlerts: ActiveHealthAlert[] = React.useMemo(() => {
    if (!report || !alertConfig.enabled) return [];
    const cur = report.current;
    const triggered: ActiveHealthAlert[] = [];

    if (alertConfig.freelistFragEnabled && cur.freelistFragPct > alertConfig.maxFreelistFragPct) {
      triggered.push({
        id: 'freelistFrag',
        label: 'Freelist Fragmentation',
        currentText: `${cur.freelistFragPct}%`,
        thresholdText: `> ${alertConfig.maxFreelistFragPct}%`,
        message: `Freelist fragmentation is ${cur.freelistFragPct}%, exceeding threshold (${alertConfig.maxFreelistFragPct}%).`,
      });
    }

    if (alertConfig.btreeUnusedEnabled && cur.btreeUnusedPct > alertConfig.maxBtreeUnusedPct) {
      triggered.push({
        id: 'btreeUnused',
        label: 'B-Tree Unused Slack',
        currentText: `${cur.btreeUnusedPct}%`,
        thresholdText: `> ${alertConfig.maxBtreeUnusedPct}%`,
        message: `B-tree unused page slack is ${cur.btreeUnusedPct}%, exceeding threshold (${alertConfig.maxBtreeUnusedPct}%).`,
      });
    }

    if (alertConfig.cacheHitEnabled && cur.cacheHitRatio < alertConfig.minCacheHitRatio) {
      triggered.push({
        id: 'cacheHit',
        label: 'Cache Hit Ratio',
        currentText: `${cur.cacheHitRatio}%`,
        thresholdText: `< ${alertConfig.minCacheHitRatio}%`,
        message: `Page cache hit ratio dropped to ${cur.cacheHitRatio}% (minimum ${alertConfig.minCacheHitRatio}%).`,
      });
    }

    if (
      alertConfig.indexHealthEnabled &&
      cur.indexHealthScore < alertConfig.minIndexHealthScore
    ) {
      triggered.push({
        id: 'indexHealth',
        label: 'Index Health Score',
        currentText: `${cur.indexHealthScore}/100`,
        thresholdText: `< ${alertConfig.minIndexHealthScore}`,
        message: `Index health score dropped to ${cur.indexHealthScore}/100 (minimum ${alertConfig.minIndexHealthScore}).`,
      });
    }

    return triggered;
  }, [report, alertConfig]);

  const hasActiveAlert = activeAlerts.length > 0;
  const isFreelistAlert = activeAlerts.some((a) => a.id === 'freelistFrag');
  const isBtreeAlert = activeAlerts.some((a) => a.id === 'btreeUnused');
  const isCacheAlert = activeAlerts.some((a) => a.id === 'cacheHit');
  const isIndexAlert = activeAlerts.some((a) => a.id === 'indexHealth');

  useEffect(() => {
    onAlertStatusChange?.(activeAlerts.length);
  }, [activeAlerts.length, onAlertStatusChange]);

  const updateAlertConfig = (patch: Partial<DatabaseHealthAlertConfig>) => {
    setAlertConfig((prev) => ({ ...prev, ...patch }));
  };

  const clampThreshold = (raw: string, fallback: number): number => {
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.max(0, Math.min(100, parsed));
  };

  const fetchHealth = useCallback(async (recordSample = true) => {
    try {
      const res = await fetch(`/api/database/health?sample=${recordSample ? 'true' : 'false'}`);
      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload?.error || `Failed to load database health (HTTP ${res.status})`);
      }
      setReport(payload);
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Failed to collect SQLite health telemetry.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchHealth(true);
  }, [fetchHealth, refreshTrigger]);

  useEffect(() => {
    if (!autoSample) return;
    const timer = setInterval(() => {
      fetchHealth(true);
    }, 4500);
    return () => clearInterval(timer);
  }, [autoSample, fetchHealth]);

  const handleCompactAndOptimize = async () => {
    if (isCompacting) return;
    setIsCompacting(true);
    try {
      const res = await fetch('/api/database/compact', { method: 'POST' });
      if (!res.ok) {
        const errPayload = await res.json().catch(() => ({}));
        throw new Error(errPayload?.error || 'Compaction failed.');
      }
      await fetchHealth(true);
      await Promise.resolve(onAfterCompact?.());
    } catch (err: any) {
      setError(err?.message || 'Failed to compact database.');
    } finally {
      setIsCompacting(false);
    }
  };

  if (isLoading && !report) {
    return (
      <div
        className={`border rounded-xl p-8 text-center font-mono text-xs ${
          theme === 'light'
            ? 'bg-white border-zinc-200 text-zinc-500'
            : 'bg-slate-900/50 border-slate-800 text-slate-400'
        }`}
      >
        Collecting SQLite dbstat &amp; page-cache diagnostics...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header Toolbar (highlights red when any threshold alert is triggered) */}
      <div
        className={`border rounded-xl p-5 space-y-3 transition-colors ${
          hasActiveAlert
            ? theme === 'light'
              ? 'bg-rose-50/90 border-rose-500 text-zinc-900 shadow-sm'
              : 'bg-rose-950/30 border-rose-500 text-slate-100'
            : theme === 'light'
            ? 'bg-white border-zinc-200 text-zinc-900 shadow-sm'
            : 'bg-slate-900/50 border-slate-800 text-slate-100'
        }`}
      >
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              {hasActiveAlert ? (
                <AlertTriangle size={17} className="text-rose-500 shrink-0" />
              ) : (
                <Activity size={17} className="text-orange-500 shrink-0" />
              )}
              <h3 className="text-base font-bold font-display tracking-tight">
                Database Health Diagnostics
              </h3>
              {hasActiveAlert && (
                <span className="text-xs font-mono font-semibold text-rose-600 dark:text-rose-400">
                  {activeAlerts.length} threshold {activeAlerts.length === 1 ? 'alert' : 'alerts'} active
                </span>
              )}
            </div>
            {report && (
              <div
                className={`flex items-center gap-2 text-xs font-mono tabular-nums flex-wrap ${
                  theme === 'light' ? 'text-zinc-600' : 'text-slate-400'
                }`}
              >
                <span>quick_check: {report.integrity.quickCheck.toUpperCase()}</span>
                <span aria-hidden="true">·</span>
                <span>Journal: {report.integrity.journalMode}</span>
                <span aria-hidden="true">·</span>
                <span>Auto-Vacuum: {report.integrity.autoVacuumMode}</span>
                <span aria-hidden="true">·</span>
                <span>Cache Budget: {report.integrity.cacheSizeKiB} KiB</span>
                <span aria-hidden="true">·</span>
                <span>Page Size: {report.integrity.pageSize} B</span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setShowAlertPanel((v) => !v)}
              className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                hasActiveAlert
                  ? theme === 'light'
                    ? 'bg-rose-100 border-rose-400 text-rose-800 hover:bg-rose-200'
                    : 'bg-rose-950/60 border-rose-500/60 text-rose-200 hover:bg-rose-900/60'
                  : showAlertPanel
                  ? theme === 'light'
                    ? 'bg-zinc-900 border-zinc-900 text-white'
                    : 'bg-slate-800 border-slate-600 text-slate-100'
                  : theme === 'light'
                  ? 'bg-white hover:bg-zinc-50 border-zinc-300 text-zinc-700'
                  : 'bg-slate-950 hover:bg-slate-900 border-slate-800 text-slate-200'
              }`}
            >
              <SlidersHorizontal size={12} />
              {showAlertPanel ? 'Hide Alerts' : 'Alert Thresholds'}
            </button>

            <button
              type="button"
              onClick={() => setAutoSample((v) => !v)}
              className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                autoSample
                  ? theme === 'light'
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                    : 'bg-emerald-950/30 border-emerald-500/40 text-emerald-300'
                  : theme === 'light'
                  ? 'bg-white border-zinc-300 text-zinc-700'
                  : 'bg-slate-950 border-slate-800 text-slate-400'
              }`}
            >
              {autoSample ? 'Auto-Sample: ON' : 'Auto-Sample: OFF'}
            </button>

            <button
              type="button"
              onClick={() => fetchHealth(true)}
              className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                theme === 'light'
                  ? 'bg-white hover:bg-zinc-50 border-zinc-300 text-zinc-700'
                  : 'bg-slate-950 hover:bg-slate-900 border-slate-800 text-slate-200'
              }`}
            >
              <RefreshCw size={12} />
              Sample Now
            </button>

            <button
              type="button"
              onClick={handleCompactAndOptimize}
              disabled={isCompacting}
              className="px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Minimize2 size={12} />
              {isCompacting ? 'Compacting...' : 'Compact & Optimize'}
            </button>
          </div>
        </div>

        {/* Active Threshold Alert Callout */}
        {hasActiveAlert && (
          <div
            role="alert"
            className={`p-3 rounded-lg border text-xs space-y-1.5 ${
              theme === 'light'
                ? 'bg-rose-100/80 border-rose-300 text-rose-900'
                : 'bg-rose-950/60 border-rose-500/50 text-rose-200'
            }`}
          >
            <p className="font-semibold flex items-center gap-1.5">
              <AlertTriangle size={13} className="text-rose-500 shrink-0" />
              Storage threshold exceeded — review metrics below or run Compact &amp; Optimize.
            </p>
            <ul className="space-y-0.5 font-mono text-[11px] pl-5 list-disc">
              {activeAlerts.map((alert) => (
                <li key={alert.id}>{alert.message}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Threshold Alert Configuration Panel */}
      {showAlertPanel && (
        <div
          aria-label="Threshold Alert Configuration"
          className={`border rounded-xl p-5 space-y-4 transition-colors ${
            theme === 'light'
              ? 'bg-white border-zinc-200 text-zinc-900 shadow-sm'
              : 'bg-slate-900/50 border-slate-800 text-slate-100'
          }`}
        >
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="space-y-0.5">
              <h4 className="text-sm font-semibold flex items-center gap-2">
                <SlidersHorizontal size={14} className="text-orange-500" />
                Threshold Alert Configuration
              </h4>
              <p className={`text-xs ${theme === 'light' ? 'text-zinc-500' : 'text-slate-400'}`}>
                Highlight health widgets and chart lines in red whenever SQLite diagnostics cross your limits.
              </p>
            </div>

            <div className="flex items-center gap-3">
              <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={alertConfig.enabled}
                  onChange={(e) => updateAlertConfig({ enabled: e.target.checked })}
                  className="accent-rose-600 cursor-pointer"
                />
                Alerts Enabled
              </label>

              <button
                type="button"
                onClick={() => setAlertConfig(DEFAULT_ALERT_CONFIG)}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${
                  theme === 'light'
                    ? 'bg-white hover:bg-zinc-50 border-zinc-300 text-zinc-700'
                    : 'bg-slate-950 hover:bg-slate-900 border-slate-800 text-slate-300'
                }`}
              >
                <RotateCcw size={11} />
                Reset Defaults
              </button>
            </div>
          </div>

          <div
            className={`grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 ${
              !alertConfig.enabled ? 'opacity-50 pointer-events-none' : ''
            }`}
          >
            {/* Rule 1: Freelist Fragmentation > X% */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={alertConfig.freelistFragEnabled}
                    onChange={(e) => updateAlertConfig({ freelistFragEnabled: e.target.checked })}
                    className="accent-rose-600 cursor-pointer"
                  />
                  Fragmentation &gt;
                </label>
                <div className="flex items-center gap-1 font-mono text-xs">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    aria-label="Max freelist fragmentation percent"
                    value={alertConfig.maxFreelistFragPct}
                    onChange={(e) =>
                      updateAlertConfig({
                        maxFreelistFragPct: clampThreshold(
                          e.target.value,
                          DEFAULT_ALERT_CONFIG.maxFreelistFragPct
                        ),
                      })
                    }
                    className={`w-16 px-2 py-1 rounded border text-right tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-rose-500 ${
                      theme === 'light'
                        ? 'bg-zinc-50 border-zinc-300 text-zinc-900'
                        : 'bg-slate-950 border-slate-700 text-slate-100'
                    }`}
                  />
                  <span className="opacity-70">%</span>
                </div>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                aria-label="Freelist fragmentation threshold slider"
                value={alertConfig.maxFreelistFragPct}
                onChange={(e) =>
                  updateAlertConfig({ maxFreelistFragPct: Number(e.target.value) })
                }
                className="w-full accent-rose-600 cursor-pointer"
              />
              <p
                className={`text-[11px] font-mono tabular-nums ${
                  isFreelistAlert ? 'text-rose-600 dark:text-rose-400 font-semibold' : 'opacity-60'
                }`}
              >
                Current: {report ? `${report.current.freelistFragPct}%` : '—'}
                {isFreelistAlert ? ' · Triggered' : ' · OK'}
              </p>
            </div>

            {/* Rule 2: B-Tree Unused Slack > X% */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={alertConfig.btreeUnusedEnabled}
                    onChange={(e) => updateAlertConfig({ btreeUnusedEnabled: e.target.checked })}
                    className="accent-rose-600 cursor-pointer"
                  />
                  B-Tree Slack &gt;
                </label>
                <div className="flex items-center gap-1 font-mono text-xs">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    aria-label="Max B-tree unused slack percent"
                    value={alertConfig.maxBtreeUnusedPct}
                    onChange={(e) =>
                      updateAlertConfig({
                        maxBtreeUnusedPct: clampThreshold(
                          e.target.value,
                          DEFAULT_ALERT_CONFIG.maxBtreeUnusedPct
                        ),
                      })
                    }
                    className={`w-16 px-2 py-1 rounded border text-right tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-rose-500 ${
                      theme === 'light'
                        ? 'bg-zinc-50 border-zinc-300 text-zinc-900'
                        : 'bg-slate-950 border-slate-700 text-slate-100'
                    }`}
                  />
                  <span className="opacity-70">%</span>
                </div>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                aria-label="B-tree slack threshold slider"
                value={alertConfig.maxBtreeUnusedPct}
                onChange={(e) =>
                  updateAlertConfig({ maxBtreeUnusedPct: Number(e.target.value) })
                }
                className="w-full accent-rose-600 cursor-pointer"
              />
              <p
                className={`text-[11px] font-mono tabular-nums ${
                  isBtreeAlert ? 'text-rose-600 dark:text-rose-400 font-semibold' : 'opacity-60'
                }`}
              >
                Current: {report ? `${report.current.btreeUnusedPct}%` : '—'}
                {isBtreeAlert ? ' · Triggered' : ' · OK'}
              </p>
            </div>

            {/* Rule 3: Cache Hit Ratio < X% */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={alertConfig.cacheHitEnabled}
                    onChange={(e) => updateAlertConfig({ cacheHitEnabled: e.target.checked })}
                    className="accent-rose-600 cursor-pointer"
                  />
                  Cache Hit &lt;
                </label>
                <div className="flex items-center gap-1 font-mono text-xs">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    aria-label="Minimum cache hit ratio percent"
                    value={alertConfig.minCacheHitRatio}
                    onChange={(e) =>
                      updateAlertConfig({
                        minCacheHitRatio: clampThreshold(
                          e.target.value,
                          DEFAULT_ALERT_CONFIG.minCacheHitRatio
                        ),
                      })
                    }
                    className={`w-16 px-2 py-1 rounded border text-right tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-rose-500 ${
                      theme === 'light'
                        ? 'bg-zinc-50 border-zinc-300 text-zinc-900'
                        : 'bg-slate-950 border-slate-700 text-slate-100'
                    }`}
                  />
                  <span className="opacity-70">%</span>
                </div>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                aria-label="Minimum cache hit ratio slider"
                value={alertConfig.minCacheHitRatio}
                onChange={(e) =>
                  updateAlertConfig({ minCacheHitRatio: Number(e.target.value) })
                }
                className="w-full accent-rose-600 cursor-pointer"
              />
              <p
                className={`text-[11px] font-mono tabular-nums ${
                  isCacheAlert ? 'text-rose-600 dark:text-rose-400 font-semibold' : 'opacity-60'
                }`}
              >
                Current: {report ? `${report.current.cacheHitRatio}%` : '—'}
                {isCacheAlert ? ' · Triggered' : ' · OK'}
              </p>
            </div>

            {/* Rule 4: Index Health Score < X */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={alertConfig.indexHealthEnabled}
                    onChange={(e) => updateAlertConfig({ indexHealthEnabled: e.target.checked })}
                    className="accent-rose-600 cursor-pointer"
                  />
                  Index Health &lt;
                </label>
                <div className="flex items-center gap-1 font-mono text-xs">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    aria-label="Minimum index health score"
                    value={alertConfig.minIndexHealthScore}
                    onChange={(e) =>
                      updateAlertConfig({
                        minIndexHealthScore: clampThreshold(
                          e.target.value,
                          DEFAULT_ALERT_CONFIG.minIndexHealthScore
                        ),
                      })
                    }
                    className={`w-16 px-2 py-1 rounded border text-right tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-rose-500 ${
                      theme === 'light'
                        ? 'bg-zinc-50 border-zinc-300 text-zinc-900'
                        : 'bg-slate-950 border-slate-700 text-slate-100'
                    }`}
                  />
                  <span className="opacity-70">/100</span>
                </div>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                aria-label="Minimum index health score slider"
                value={alertConfig.minIndexHealthScore}
                onChange={(e) =>
                  updateAlertConfig({ minIndexHealthScore: Number(e.target.value) })
                }
                className="w-full accent-rose-600 cursor-pointer"
              />
              <p
                className={`text-[11px] font-mono tabular-nums ${
                  isIndexAlert ? 'text-rose-600 dark:text-rose-400 font-semibold' : 'opacity-60'
                }`}
              >
                Current: {report ? `${report.current.indexHealthScore}` : '—'}
                {isIndexAlert ? ' · Triggered' : ' · OK'}
              </p>
            </div>
          </div>
        </div>
      )}

      {error && (
        <div
          className={`p-3 rounded-lg border text-xs font-mono ${
            theme === 'light'
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-rose-950/25 border-rose-500/30 text-rose-300'
          }`}
        >
          {error}
        </div>
      )}

      {report && (
        <>
          {/* 4-Column KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div
              className={`border rounded-xl p-4 space-y-1 transition-colors ${
                isFreelistAlert
                  ? theme === 'light'
                    ? 'bg-rose-50 border-rose-500 text-rose-950'
                    : 'bg-rose-950/35 border-rose-500 text-rose-100'
                  : theme === 'light'
                  ? 'bg-white border-zinc-200'
                  : 'bg-slate-900/50 border-slate-800'
              }`}
            >
              <p className="text-[11px] font-medium flex items-center justify-between gap-1.5">
                <span className="flex items-center gap-1.5 opacity-80">
                  {isFreelistAlert ? (
                    <AlertTriangle size={12} className="text-rose-500 shrink-0" />
                  ) : (
                    <HardDrive size={12} className="text-amber-500 shrink-0" />
                  )}
                  Freelist Fragmentation
                </span>
                {isFreelistAlert && (
                  <span className="font-mono text-[10px] font-bold text-rose-600 dark:text-rose-400">
                    ALERT
                  </span>
                )}
              </p>
              <p
                className={`text-xl font-bold font-mono tabular-nums ${
                  isFreelistAlert ? 'text-rose-600 dark:text-rose-400' : ''
                }`}
              >
                {report.current.freelistFragPct}%
              </p>
              <p className="text-[11px] font-mono tabular-nums opacity-70">
                {report.current.freelistCount} free / {report.current.pageCount} pages
                {isFreelistAlert ? ` · Limit ${alertConfig.maxFreelistFragPct}%` : ''}
              </p>
            </div>

            <div
              className={`border rounded-xl p-4 space-y-1 transition-colors ${
                isBtreeAlert
                  ? theme === 'light'
                    ? 'bg-rose-50 border-rose-500 text-rose-950'
                    : 'bg-rose-950/35 border-rose-500 text-rose-100'
                  : theme === 'light'
                  ? 'bg-white border-zinc-200'
                  : 'bg-slate-900/50 border-slate-800'
              }`}
            >
              <p className="text-[11px] font-medium flex items-center justify-between gap-1.5">
                <span className="flex items-center gap-1.5 opacity-80">
                  {isBtreeAlert ? (
                    <AlertTriangle size={12} className="text-rose-500 shrink-0" />
                  ) : (
                    <Database size={12} className="text-indigo-500 shrink-0" />
                  )}
                  B-Tree Unused Slack
                </span>
                {isBtreeAlert && (
                  <span className="font-mono text-[10px] font-bold text-rose-600 dark:text-rose-400">
                    ALERT
                  </span>
                )}
              </p>
              <p
                className={`text-xl font-bold font-mono tabular-nums ${
                  isBtreeAlert ? 'text-rose-600 dark:text-rose-400' : ''
                }`}
              >
                {report.current.btreeUnusedPct}%
              </p>
              <p className="text-[11px] font-mono tabular-nums opacity-70">
                DB File: {formatBytes(report.current.sizeBytes)}
                {isBtreeAlert ? ` · Limit ${alertConfig.maxBtreeUnusedPct}%` : ''}
              </p>
            </div>

            <div
              className={`border rounded-xl p-4 space-y-1 transition-colors ${
                isCacheAlert
                  ? theme === 'light'
                    ? 'bg-rose-50 border-rose-500 text-rose-950'
                    : 'bg-rose-950/35 border-rose-500 text-rose-100'
                  : theme === 'light'
                  ? 'bg-white border-zinc-200'
                  : 'bg-slate-900/50 border-slate-800'
              }`}
            >
              <p className="text-[11px] font-medium flex items-center justify-between gap-1.5">
                <span className="flex items-center gap-1.5 opacity-80">
                  {isCacheAlert ? (
                    <AlertTriangle size={12} className="text-rose-500 shrink-0" />
                  ) : (
                    <CheckCircle2 size={12} className="text-emerald-500 shrink-0" />
                  )}
                  Cache Hit Ratio
                </span>
                {isCacheAlert && (
                  <span className="font-mono text-[10px] font-bold text-rose-600 dark:text-rose-400">
                    ALERT
                  </span>
                )}
              </p>
              <p
                className={`text-xl font-bold font-mono tabular-nums ${
                  isCacheAlert
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {report.current.cacheHitRatio}%
              </p>
              <p className="text-[11px] font-mono tabular-nums opacity-70">
                {report.current.cacheHits} hits · {report.current.cacheMisses} misses
                {isCacheAlert ? ` · Min ${alertConfig.minCacheHitRatio}%` : ''}
              </p>
            </div>

            <div
              className={`border rounded-xl p-4 space-y-1 transition-colors ${
                isIndexAlert
                  ? theme === 'light'
                    ? 'bg-rose-50 border-rose-500 text-rose-950'
                    : 'bg-rose-950/35 border-rose-500 text-rose-100'
                  : theme === 'light'
                  ? 'bg-white border-zinc-200'
                  : 'bg-slate-900/50 border-slate-800'
              }`}
            >
              <p className="text-[11px] font-medium flex items-center justify-between gap-1.5">
                <span className="flex items-center gap-1.5 opacity-80">
                  {isIndexAlert ? (
                    <AlertTriangle size={12} className="text-rose-500 shrink-0" />
                  ) : (
                    <ShieldCheck size={12} className="text-orange-500 shrink-0" />
                  )}
                  Index Health Score
                </span>
                {isIndexAlert && (
                  <span className="font-mono text-[10px] font-bold text-rose-600 dark:text-rose-400">
                    ALERT
                  </span>
                )}
              </p>
              <p
                className={`text-xl font-bold font-mono tabular-nums ${
                  isIndexAlert ? 'text-rose-600 dark:text-rose-400' : 'text-orange-500'
                }`}
              >
                {report.current.indexHealthScore} / 100
              </p>
              <p className="text-[11px] font-mono tabular-nums opacity-70">
                {report.tablesAndIndexes.length} B-tree objects
                {isIndexAlert ? ` · Min ${alertConfig.minIndexHealthScore}` : ''}
              </p>
            </div>
          </div>

          {/* D3 Time-Series Charts Row: Page Fragmentation & Cache Hit Ratio */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div
              className={`border rounded-xl p-4 space-y-3 transition-colors ${
                isFreelistAlert || isBtreeAlert
                  ? theme === 'light'
                    ? 'bg-rose-50/40 border-rose-500'
                    : 'bg-rose-950/20 border-rose-500'
                  : theme === 'light'
                  ? 'bg-white border-zinc-200'
                  : 'bg-slate-900/50 border-slate-800'
              }`}
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <h4 className="text-sm font-semibold flex items-center gap-1.5">
                    Page Fragmentation Over Time
                    {(isFreelistAlert || isBtreeAlert) && (
                      <span className="font-mono text-[10px] font-bold text-rose-600 dark:text-rose-400">
                        · Alert
                      </span>
                    )}
                  </h4>
                  <p className="text-[11px] opacity-65">
                    Freelist ratio vs. interior B-tree slack via SQLite dbstat
                  </p>
                </div>
                <div className="flex items-center gap-3 text-[11px] font-mono">
                  <span className="flex items-center gap-1">
                    <span className="w-2.5 h-0.5 bg-amber-500 inline-block" />
                    Freelist %
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="w-2.5 h-0.5 bg-indigo-500 inline-block" />
                    B-Tree Slack %
                  </span>
                </div>
              </div>
              <FragmentationD3Chart
                data={report.history}
                theme={theme}
                freelistAlertThreshold={
                  alertConfig.enabled && alertConfig.freelistFragEnabled
                    ? alertConfig.maxFreelistFragPct
                    : null
                }
                btreeAlertThreshold={
                  alertConfig.enabled && alertConfig.btreeUnusedEnabled
                    ? alertConfig.maxBtreeUnusedPct
                    : null
                }
              />
            </div>

            <div
              className={`border rounded-xl p-4 space-y-3 transition-colors ${
                isCacheAlert
                  ? theme === 'light'
                    ? 'bg-rose-50/40 border-rose-500'
                    : 'bg-rose-950/20 border-rose-500'
                  : theme === 'light'
                  ? 'bg-white border-zinc-200'
                  : 'bg-slate-900/50 border-slate-800'
              }`}
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <h4 className="text-sm font-semibold flex items-center gap-1.5">
                    Page Cache Hit Ratio Over Time
                    {isCacheAlert && (
                      <span className="font-mono text-[10px] font-bold text-rose-600 dark:text-rose-400">
                        · Alert
                      </span>
                    )}
                  </h4>
                  <p className="text-[11px] opacity-65">
                    Buffer cache hits vs. working-set fit within {report.integrity.cacheSizeKiB} KiB
                  </p>
                </div>
                <div className="flex items-center gap-3 text-[11px] font-mono">
                  <span className="flex items-center gap-1">
                    <span className="w-2.5 h-0.5 bg-emerald-500 inline-block" />
                    Hit Ratio %
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="w-2.5 h-0.5 bg-sky-500 inline-block" />
                    Cache Fit %
                  </span>
                </div>
              </div>
              <CacheHitRatioD3Chart
                data={report.history}
                theme={theme}
                minCacheHitAlertThreshold={
                  alertConfig.enabled && alertConfig.cacheHitEnabled
                    ? alertConfig.minCacheHitRatio
                    : null
                }
              />
            </div>
          </div>

          {/* D3 Table & Index Health Row */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div
              className={`border rounded-xl p-4 space-y-3 transition-colors ${
                isIndexAlert
                  ? theme === 'light'
                    ? 'bg-rose-50/40 border-rose-500'
                    : 'bg-rose-950/20 border-rose-500'
                  : theme === 'light'
                  ? 'bg-white border-zinc-200'
                  : 'bg-slate-900/50 border-slate-800'
              }`}
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <h4 className="text-sm font-semibold flex items-center gap-1.5">
                    Table &amp; Index Health Over Time
                    {isIndexAlert && (
                      <span className="font-mono text-[10px] font-bold text-rose-600 dark:text-rose-400">
                        · Alert
                      </span>
                    )}
                  </h4>
                  <p className="text-[11px] opacity-65">
                    Composite index fill factor and freelist penalty score (80+ Optimal)
                  </p>
                </div>
                <span
                  className={`text-[11px] font-mono tabular-nums font-semibold ${
                    isIndexAlert ? 'text-rose-600 dark:text-rose-400' : 'text-orange-500'
                  }`}
                >
                  Current: {report.current.indexHealthScore}/100
                </span>
              </div>
              <IndexHealthTrendD3Chart
                data={report.history}
                theme={theme}
                minIndexHealthAlertThreshold={
                  alertConfig.enabled && alertConfig.indexHealthEnabled
                    ? alertConfig.minIndexHealthScore
                    : null
                }
              />
            </div>

            <div
              className={`border rounded-xl p-4 space-y-3 ${
                theme === 'light'
                  ? 'bg-white border-zinc-200'
                  : 'bg-slate-900/50 border-slate-800'
              }`}
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <h4 className="text-sm font-semibold">B-Tree Page Fill Factor by Object</h4>
                  <p className="text-[11px] opacity-65">
                    Used payload vs. allocated page space per table &amp; index
                  </p>
                </div>
                <div className="flex items-center gap-3 text-[11px] font-mono">
                  <span className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-xs bg-emerald-500 inline-block" />
                    Table
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-xs bg-orange-500 inline-block" />
                    Index
                  </span>
                </div>
              </div>
              <TableIndexFillD3Chart entries={report.tablesAndIndexes} theme={theme} />
            </div>
          </div>

          {/* Detailed Table & Index Health Ledger */}
          <div
            className={`border rounded-xl overflow-hidden ${
              theme === 'light'
                ? 'bg-white border-zinc-200'
                : 'bg-slate-900/50 border-slate-800'
            }`}
          >
            <div
              className={`px-4 py-3 border-b flex items-center justify-between ${
                theme === 'light' ? 'border-zinc-200' : 'border-slate-800'
              }`}
            >
              <h4 className="text-xs font-semibold uppercase tracking-wider font-mono">
                SQLite Object Health Ledger (dbstat)
              </h4>
              <span className="text-[11px] font-mono opacity-65 tabular-nums">
                {report.tablesAndIndexes.length} objects inspected
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse font-mono text-[11px]">
                <thead
                  className={`border-b ${
                    theme === 'light'
                      ? 'bg-zinc-50 border-zinc-200 text-zinc-600'
                      : 'bg-slate-950/80 border-slate-800 text-slate-400'
                  }`}
                >
                  <tr>
                    <th className="px-4 py-2 font-semibold">Object Name</th>
                    <th className="px-4 py-2 font-semibold">Kind</th>
                    <th className="px-4 py-2 font-semibold text-right">Pages</th>
                    <th className="px-4 py-2 font-semibold text-right">Cells</th>
                    <th className="px-4 py-2 font-semibold text-right">Used / Total</th>
                    <th className="px-4 py-2 font-semibold text-right">Fill Factor</th>
                    <th className="px-4 py-2 font-semibold text-right">Health Score</th>
                    <th className="px-4 py-2 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody
                  className={`divide-y ${
                    theme === 'light' ? 'divide-zinc-100' : 'divide-slate-800/70'
                  }`}
                >
                  {report.tablesAndIndexes.map((entry) => (
                    <tr
                      key={entry.name}
                      className={
                        theme === 'light' ? 'hover:bg-zinc-50' : 'hover:bg-slate-800/30'
                      }
                    >
                      <td className="px-4 py-2 font-semibold">{entry.name}</td>
                      <td className="px-4 py-2 uppercase opacity-75">{entry.kind}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{entry.pages}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{entry.cells}</td>
                      <td className="px-4 py-2 text-right tabular-nums">
                        {formatBytes(entry.usedBytes)} / {formatBytes(entry.totalBytes)}
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums">{entry.fillFactorPct}%</td>
                      <td className="px-4 py-2 text-right tabular-nums font-bold">
                        {entry.healthScore}
                      </td>
                      <td
                        className={`px-4 py-2 font-semibold ${
                          entry.status === 'Optimal'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : entry.status === 'Fair'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {entry.status}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
