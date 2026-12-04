// SPDX-License-Identifier: AGPL-3.0-only
import * as React from "react";
import { cn } from "@/lib/cn";

type Tone = "primary" | "ok" | "warn" | "bad";

export interface ProgressProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "children"> {
  /** 0..max. Leave undefined (or set `indeterminate`) when the amount is not known. */
  value?: number;
  max?: number;
  indeterminate?: boolean;
  /** The accessible name ("Uploading invoice.pdf"); shown above the bar with `showLabel`. */
  label: string;
  showLabel?: boolean;
  /** Shown after the label and read as aria-valuetext: "3 of 12 files", "62%". Default: the percentage. */
  valueText?: string;
  size?: "sm" | "md" | "lg";
  tone?: Tone;
}

const pct = (value: number, max: number) => Math.max(0, Math.min(100, (value / (max || 1)) * 100));

/** A linear progress bar (role="progressbar"): determinate with a value, or an endless sweep. */
function Progress({ value, max = 100, indeterminate, label, showLabel, valueText, size = "md", tone = "primary", className, style, ...props }: ProgressProps) {
  const known = !indeterminate && value !== undefined;
  const p = known ? pct(value!, max) : 0;
  const text = known ? valueText ?? `${Math.round(p)}%` : valueText;
  const bar = (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={known ? 0 : undefined}
      aria-valuemax={known ? max : undefined}
      aria-valuenow={known ? value : undefined}
      aria-valuetext={text}
      data-slot="progress"
      data-size={size}
      data-tone={tone === "primary" ? undefined : tone}
      data-indeterminate={known ? undefined : ""}
      className={cn("xs-progress", !showLabel && className)}
      style={{ ...(showLabel ? null : style), ["--xs-progress" as string]: `${p}%` }}
      {...(showLabel ? null : props)}
    >
      <span className="xs-progress-bar" />
    </div>
  );
  if (!showLabel) return bar;
  return (
    <div className={cn("xs-progress-field", className)} style={style} {...props}>
      <span className="xs-progress-label" aria-hidden="true">{label}</span>
      {text ? <span className="xs-progress-value" aria-hidden="true">{text}</span> : <span />}
      {bar}
    </div>
  );
}

export interface CircularProgressProps extends Omit<React.SVGAttributes<SVGSVGElement>, "children"> {
  value: number;
  max?: number;
  label: string;
  /** Diameter in px. Default 40. */
  size?: number;
  /** Show the percentage in the middle (sizes 36 and up). */
  showValue?: boolean;
  tone?: Tone;
}

/** A circular, determinate progress ring (storage used, a quota); for "busy" use Spinner. */
function CircularProgress({ value, max = 100, label, size = 40, showValue, tone = "primary", className, ...props }: CircularProgressProps) {
  const p = pct(value, max);
  const stroke = size >= 36 ? 4 : 3;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const ring = (
    <svg
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={`${Math.round(p)}%`}
      data-slot="circular-progress"
      data-tone={tone === "primary" ? undefined : tone}
      className={cn("xs-progress-ring", className)}
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      fill="none"
      {...props}
    >
      <circle className="xs-ring-track" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} />
      <circle className="xs-ring-bar" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} strokeDasharray={c} strokeDashoffset={c * (1 - p / 100)} />
    </svg>
  );
  if (!showValue || size < 36) return ring;
  return (
    <span className="xs-ring-wrap">
      {ring}
      <span className="xs-ring-text" aria-hidden="true">{Math.round(p)}%</span>
    </span>
  );
}

export { Progress, CircularProgress };
