// SPDX-License-Identifier: AGPL-3.0-only
import * as React from "react";
import { ArrowDown, ArrowUp } from "@/components/icons";
import { cn } from "@/lib/cn";
import { Card } from "./card";

export interface StatDelta {
  /** The change as shown: "+12.4%", "−₹8,200". */
  value: string;
  direction: "up" | "down" | "flat";
  /** Up is good by default (sales); set `upIsGood: false` where up is bad (overdue invoices, bounces). */
  upIsGood?: boolean;
  /** After the change, muted: "vs last month". */
  note?: string;
  /** Read in full instead of the arrow: "up 12.4% on last month". Default: built from direction and value. */
  label?: string;
}

export interface StatCardProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "children"> {
  label: React.ReactNode;
  /** The figure, formatted: "₹1,42,380", "1,248". Tabular figures. */
  value: React.ReactNode;
  delta?: StatDelta;
  /** A small chart at the end (a Sparkline). */
  sparkline?: React.ReactNode;
  /** A leading icon in the label (decorative). */
  icon?: React.ReactNode;
}

/**
 * A dashboard metric (Admin, Sheets summaries): muted label, a big tabular value in the display font,
 * the change with an arrow in the status colour (never colour alone: the sign and arrow say it too),
 * an optional sparkline.
 */
function StatCard({ label, value, delta, sparkline, icon, className, ...props }: StatCardProps) {
  const good = delta ? (delta.direction === "flat" ? null : (delta.direction === "up") === (delta.upIsGood ?? true)) : null;
  const Arrow = delta?.direction === "up" ? ArrowUp : delta?.direction === "down" ? ArrowDown : null;
  return (
    <Card data-slot="stat-card" className={cn("xs-stat", className)} {...props}>
      <div className="xs-stat-label">
        {icon}
        {label}
      </div>
      <p className="xs-stat-value">{value}</p>
      {sparkline ? <div className="xs-stat-spark">{sparkline}</div> : null}
      {delta ? (
        <div className="xs-stat-delta" data-tone={good === null ? undefined : good ? "ok" : "bad"}>
          <span className="xs-stat-change" aria-hidden={delta.label ? true : undefined}>
            {Arrow ? <Arrow className="xs-ic" aria-hidden /> : null}
            {delta.value}
          </span>
          {delta.label ? <span className="xs-sr">{delta.label}</span> : null}
          {delta.note ? <span className="xs-stat-note">{delta.note}</span> : null}
        </div>
      ) : null}
    </Card>
  );
}

export interface SparklineProps extends Omit<React.SVGAttributes<SVGSVGElement>, "values"> {
  values: number[];
  width?: number;
  height?: number;
  /** Fill under the line (a faint tint of the line colour). */
  area?: boolean;
  /** What it shows, for screen readers: "Sales, last 12 weeks, rising". Without it the chart is decorative. */
  label?: string;
}

/** A tiny line chart in the current colour (the stat card colours it primary). */
function Sparkline({ values, width = 96, height = 32, area = true, label, className, ...props }: SparklineProps) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const step = width / (values.length - 1);
  const pts = values.map((v, i) => [i * step, height - 2 - ((v - min) / span) * (height - 4)] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  return (
    <svg
      className={cn("xs-spark", className)}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      {...props}
    >
      {area ? <path className="xs-spark-area" d={`${line} L${width} ${height} L0 ${height} Z`} /> : null}
      <path className="xs-spark-line" d={line} />
    </svg>
  );
}

export { StatCard, Sparkline };
