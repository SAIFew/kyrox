"use client";

import {
  useCallback,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";

import type { ChartPoint } from "../lib/market-types";
import { formatPrice } from "../lib/format";

const CHART_WIDTH = 1_000;
const PLOT_HEIGHT = 300;
const BUCKETS = 5;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function pathFor(values: number[], width: number, height: number, pad = 2): string {
  if (values.length < 2) return "";
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  return values
    .map((value, index) => {
      const x = (index / (values.length - 1)) * width;
      const y = height - pad - ((value - min) / span) * (height - pad * 2);
      return `${index === 0 ? "M" : "L"}${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(" ");
}

function utcLabel(timestamp: number, withDate: boolean): string {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return "—";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    ...(withDate
      ? { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }
      : { hour: "2-digit", minute: "2-digit", hour12: false }),
  }).format(new Date(timestamp * 1_000));
}

export function Sparkline({
  points,
  tone = "up",
  width = 132,
  height = 40,
  interactive = false,
  fluid = false,
  startTime,
  endTime,
  label = "Price history",
}: {
  points: readonly number[];
  tone?: "up" | "down" | "flat";
  width?: number;
  height?: number;
  interactive?: boolean;
  fluid?: boolean;
  startTime?: number | undefined;
  endTime?: number | undefined;
  label?: string;
}) {
  const id = useId().replace(/:/g, "");
  const container = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const [hover, setHover] = useState<number | null>(null);
  const values = useMemo(() => [...points].filter((value) => Number.isFinite(value)), [points]);
  const path = pathFor(values, width, height);
  const color = tone === "up" ? "#a5e6bd" : tone === "down" ? "#e8a196" : "#8b9389";
  const area = path.length > 0 ? `${path} L${width},${height} L0,${height} Z` : null;
  const singleY = values.length === 1 ? height / 2 : null;
  const hoverValue = hover === null ? null : (values[hover] ?? null);
  const hoverRatio = hover === null || values.length < 2 ? 0 : hover / (values.length - 1);
  const min = values.length > 0 ? Math.min(...values) : 0;
  const max = values.length > 0 ? Math.max(...values) : 0;
  const span = max - min || 1;
  const hoverY = hoverValue === null ? 0 : height - 2 - ((hoverValue - min) / span) * (height - 4);
  const hoverTime =
    hover === null || startTime === undefined || endTime === undefined
      ? null
      : startTime + (endTime - startTime) * hoverRatio;

  const moveTo = useCallback(
    (clientX: number) => {
      const element = container.current;
      if (element === null || values.length < 2) return;
      const rect = element.getBoundingClientRect();
      const ratio = clamp((clientX - rect.left) / rect.width, 0, 1);
      setHover(Math.round(ratio * (values.length - 1)));
    },
    [values.length],
  );

  function onPointer(event: ReactPointerEvent<HTMLDivElement>) {
    if (!interactive) return;
    if (event.type === "pointerdown") {
      dragging.current = true;
      event.currentTarget.setPointerCapture?.(event.pointerId);
      moveTo(event.clientX);
      return;
    }
    if (event.type === "pointerup" || event.type === "pointercancel") {
      dragging.current = false;
      return;
    }
    if (event.type === "pointerleave") {
      if (event.pointerType === "mouse") setHover(null);
      return;
    }
    if (event.pointerType !== "mouse" && !dragging.current) return;
    moveTo(event.clientX);
  }

  function onKey(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (!interactive || values.length < 2) return;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      setHover((current) => {
        const base = current ?? (event.key === "ArrowLeft" ? values.length : -1);
        return clamp(base + (event.key === "ArrowLeft" ? -1 : 1), 0, values.length - 1);
      });
    } else if (event.key === "Home") {
      event.preventDefault();
      setHover(0);
    } else if (event.key === "End") {
      event.preventDefault();
      setHover(values.length - 1);
    }
  }

  const svg = (
    <svg
      className="sparkline"
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`spark-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.18" />
          <stop offset="70%" stopColor={color} stopOpacity="0.035" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      {area !== null && <path d={area} fill={`url(#spark-${id})`} />}
      {path.length > 0 && (
        <path
          d={path}
          fill="none"
          stroke={color}
          strokeWidth={interactive ? "2" : "1.6"}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      )}
      {singleY !== null && <circle cx={width / 2} cy={singleY} r="2.2" fill={color} />}
      {values.length > 1 && (
        <circle
          cx={width}
          cy={height - 2 - ((values[values.length - 1]! - min) / span) * (height - 4)}
          r="2.6"
          fill={color}
        />
      )}
      {interactive && hover !== null && values.length > 1 && (
        <>
          <line
            x1={hoverRatio * width}
            x2={hoverRatio * width}
            y1={0}
            y2={height}
            stroke="rgba(236,238,229,0.28)"
            strokeDasharray="3 4"
          />
          <circle cx={hoverRatio * width} cy={hoverY} r="3.1" fill={color} />
        </>
      )}
    </svg>
  );

  if (!interactive) return svg;

  return (
    <div
      className={`sparkline-interactive ${fluid ? "is-fluid" : ""}`}
      ref={container}
      style={fluid ? undefined : { width, height }}
      onPointerMove={onPointer}
      onPointerDown={onPointer}
      onPointerUp={onPointer}
      onPointerCancel={onPointer}
      onPointerLeave={onPointer}
      onKeyDown={onKey}
      tabIndex={0}
      role="img"
      aria-label={
        hoverValue === null
          ? label
          : `${label}. ${formatPrice(hoverValue)}${hoverTime === null ? "" : ` at ${utcLabel(hoverTime, false)} UTC`}. Use arrow keys to inspect.`
      }
    >
      {svg}
      {hoverValue !== null && (
        <span
          className={`sparkline-tooltip ${hoverRatio < 0.18 ? "is-start" : hoverRatio > 0.82 ? "is-end" : ""}`}
          style={{ left: `${hoverRatio * 100}%` }}
        >
          <strong>{formatPrice(hoverValue)}</strong>
          {hoverTime !== null && <span>{utcLabel(hoverTime, false)} UTC</span>}
        </span>
      )}
    </div>
  );
}

export function PriceChart({
  points,
  height = 320,
  tone = "up",
}: {
  points: readonly ChartPoint[];
  height?: number;
  tone?: "up" | "down" | "flat";
}) {
  const id = useId().replace(/:/g, "");
  const plot = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const [hover, setHover] = useState<number | null>(null);
  const width = CHART_WIDTH;
  const innerHeight = PLOT_HEIGHT;

  const geometry = useMemo(() => {
    const validPoints = points.filter(
      (point) => Number.isFinite(point.p) && point.p > 0 && Number.isFinite(point.t) && point.t > 0,
    );
    if (validPoints.length < 2) return null;
    const values = validPoints.map((point) => point.p);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || 1;
    const xy = validPoints.map((point, index) => ({
      x: (index / (validPoints.length - 1)) * width,
      y: 12 + (1 - (point.p - min) / span) * (innerHeight - 24),
      point,
    }));
    const line = xy
      .map(
        (entry, index) => `${index === 0 ? "M" : "L"}${entry.x.toFixed(2)},${entry.y.toFixed(2)}`,
      )
      .join(" ");
    return { xy, line, min, max, count: validPoints.length };
  }, [points, width, innerHeight]);

  const moveTo = useCallback(
    (clientX: number) => {
      const target = plot.current;
      if (target === null || geometry === null) return;
      const rect = target.getBoundingClientRect();
      const ratio = clamp((clientX - rect.left) / rect.width, 0, 1);
      setHover(Math.round(ratio * (geometry.count - 1)));
    },
    [geometry],
  );

  if (geometry === null) {
    return (
      <div className="chart-empty" style={{ height }}>
        No price history is available for this market.
      </div>
    );
  }

  const color = tone === "up" ? "#a5e6bd" : tone === "down" ? "#e8a196" : "#8b9389";
  const area = `${geometry.line} L${width},${innerHeight} L0,${innerHeight} Z`;
  const active = hover === null ? null : (geometry.xy[hover] ?? null);
  const first = geometry.xy[0]?.point;
  const last = geometry.xy[geometry.xy.length - 1]?.point;
  const pointCount = geometry.count;
  const span = (last?.t ?? 0) - (first?.t ?? 0);
  const activeRatio = active === null ? 0 : active.x / width;
  const activeYRatio = active === null ? 0 : active.y / innerHeight;
  const tooltipLeft = `calc(${(activeRatio * 100).toFixed(3)}% - ${(activeRatio * 58).toFixed(2)}px)`;
  const tooltipTop = `calc(${(activeYRatio * 100).toFixed(3)}% - ${(activeYRatio * 24).toFixed(2)}px)`;
  const tooltipClass =
    activeRatio < 0.18 ? "is-start" : activeRatio > 0.82 ? "is-end" : "is-center";
  const tooltipVertical = activeYRatio < 0.38 ? "is-below" : "is-above";

  const labelFor = (timestamp: number, variant: "axis" | "time" | "date") => {
    if (!Number.isFinite(timestamp) || timestamp <= 0) return "—";
    return new Intl.DateTimeFormat("en-US", {
      timeZone: "UTC",
      ...(variant === "axis"
        ? span > 129_600
          ? {
              month: "short",
              day: "numeric",
              hour: "2-digit",
              minute: "2-digit",
              hour12: false,
            }
          : { hour: "2-digit", minute: "2-digit", hour12: false }
        : variant === "time"
          ? { hour: "2-digit", minute: "2-digit", hour12: false }
          : { month: "short", day: "numeric" }),
    }).format(new Date(timestamp * 1_000));
  };

  function onPointer(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.type === "pointerdown") {
      dragging.current = true;
      event.currentTarget.setPointerCapture?.(event.pointerId);
      moveTo(event.clientX);
      return;
    }
    if (event.type === "pointerup" || event.type === "pointercancel") {
      dragging.current = false;
      return;
    }
    if (event.type === "pointerleave") {
      if (event.pointerType === "mouse") setHover(null);
      return;
    }
    if (event.pointerType !== "mouse" && !dragging.current) return;
    moveTo(event.clientX);
  }

  function onKey(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      setHover((current) => {
        const base = current ?? (event.key === "ArrowLeft" ? pointCount : -1);
        return clamp(base + (event.key === "ArrowLeft" ? -1 : 1), 0, pointCount - 1);
      });
    } else if (event.key === "Home") {
      event.preventDefault();
      setHover(0);
    } else if (event.key === "End") {
      event.preventDefault();
      setHover(pointCount - 1);
    } else if (event.key === "Escape") {
      setHover(null);
    }
  }

  const rangeChange =
    first === undefined || last === undefined || first.p === 0
      ? null
      : ((last.p - first.p) / first.p) * 100;

  return (
    <div className="price-chart" style={{ height }}>
      <div className="chart-grid" aria-hidden="true">
        {Array.from({ length: BUCKETS }, (_, index) => (
          <span key={`h${index}`} style={{ top: `${(index / (BUCKETS - 1)) * 100}%` }} />
        ))}
        {[1, 2, 3].map((index) => (
          <i key={`v${index}`} style={{ left: `${index * 25}%` }} />
        ))}
      </div>
      <svg
        viewBox={`0 0 ${width} ${innerHeight}`}
        preserveAspectRatio="none"
        className="chart-svg"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`area-${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.2" />
            <stop offset="52%" stopColor={color} stopOpacity="0.06" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={area} fill={`url(#area-${id})`} />
        <path
          d={geometry.line}
          fill="none"
          stroke={color}
          strokeWidth="2.1"
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
        <line
          x1="0"
          x2={width}
          y1={geometry.xy[pointCount - 1]?.y ?? innerHeight}
          y2={geometry.xy[pointCount - 1]?.y ?? innerHeight}
          stroke="rgba(236,238,229,0.16)"
          strokeDasharray="3 6"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <div className="chart-axis chart-axis-y" aria-hidden="true">
        <span>{formatPrice(geometry.max)}</span>
        <span>{formatPrice((geometry.max + geometry.min) / 2)}</span>
        <span>{formatPrice(geometry.min)}</span>
      </div>
      <div className="chart-axis chart-axis-x" aria-hidden="true">
        <span>{labelFor(first?.t ?? 0, "axis")} UTC</span>
        <span>{labelFor(((first?.t ?? 0) + (last?.t ?? 0)) / 2, "axis")} UTC</span>
        <span>{labelFor(last?.t ?? 0, "axis")} UTC</span>
      </div>
      <div
        className="chart-plot"
        ref={plot}
        onPointerMove={onPointer}
        onPointerDown={onPointer}
        onPointerUp={onPointer}
        onPointerCancel={onPointer}
        onPointerLeave={onPointer}
        onKeyDown={onKey}
        onBlur={() => setHover(null)}
        tabIndex={0}
        role="img"
        aria-label={
          active === null
            ? `Reference price chart. ${pointCount} observations. Range change ${
                rangeChange === null ? "unavailable" : `${rangeChange.toFixed(2)} percent`
              }. Use arrow keys to inspect values.`
            : `${formatPrice(active.point.p)} at ${labelFor(active.point.t, "date")} ${labelFor(active.point.t, "time")} UTC.`
        }
      >
        {active !== null && (
          <>
            <span className="chart-crosshair" style={{ left: tooltipLeft }} />
            <span className="chart-crosshair-h" style={{ top: tooltipTop }} />
            <span
              className="chart-marker"
              style={{ left: tooltipLeft, top: tooltipTop, background: color }}
            />
          </>
        )}
      </div>
      {active !== null && (
        <div
          className={`chart-tooltip ${tooltipClass} ${tooltipVertical}`}
          style={{ left: tooltipLeft, top: tooltipTop }}
        >
          <strong>{formatPrice(active.point.p)}</strong>
          <span>
            {labelFor(active.point.t, "date")} · {labelFor(active.point.t, "time")} UTC
          </span>
          {rangeChange !== null && (
            <small>
              {rangeChange >= 0 ? "+" : ""}
              {rangeChange.toFixed(2)}% over range
            </small>
          )}
        </div>
      )}
    </div>
  );
}
