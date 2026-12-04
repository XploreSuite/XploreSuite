// SPDX-License-Identifier: AGPL-3.0-only
import * as React from "react";
import { cn } from "@/lib/cn";

export interface SkeletonProps extends React.HTMLAttributes<HTMLSpanElement> {
  /** line: 12px text line; title: 22px heading at 70%; avatar: 32px circle; block: a 72px panel;
   *  pill: a line with the badge radius (a tab, a chip). */
  shape?: "line" | "title" | "avatar" | "block" | "pill";
}

/**
 * One shimmering placeholder (the mock's .skel i): the skeleton colours, a light sweep that stops under
 * reduced motion. Decorative: the region that is loading says so (aria-busy, or SkeletonGroup's label).
 */
function Skeleton({ shape = "line", className, ...props }: SkeletonProps) {
  return <span data-slot="skeleton" data-shape={shape} aria-hidden="true" className={cn("xs-skel-line", className)} {...props} />;
}

export interface SkeletonGroupProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Read once for the whole group ("Loading message"); the shapes themselves are hidden. */
  label?: string;
}

/** A column of skeleton shapes, 10px apart; with `label` it is a status region read once. */
function SkeletonGroup({ label, className, children, ...props }: SkeletonGroupProps) {
  return (
    <div data-slot="skeleton-group" role={label ? "status" : undefined} aria-label={label} className={cn("xs-skel", className)} {...props}>
      {label ? <span className="xs-sr">{label}</span> : null}
      {children}
    </div>
  );
}

/** Lines of text: the reading pane while a message loads (the mock's skeleton: a title, then lines). */
function SkeletonText({ lines = 5, title = true, label, className }: { lines?: number; title?: boolean; label?: string; className?: string }) {
  const widths = ["45%", "100%", "100%", "80%", "60%", "90%", "70%"];
  return (
    <SkeletonGroup label={label} className={className}>
      {title ? <Skeleton shape="title" /> : null}
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} style={{ width: widths[i % widths.length] }} />
      ))}
    </SkeletonGroup>
  );
}

/** List rows while a list loads: the shape of a ListRow (sender and time, subject, snippet). */
function SkeletonRows({ rows = 4, label, className }: { rows?: number; label?: string; className?: string }) {
  return (
    <div data-slot="skeleton-rows" role={label ? "status" : undefined} aria-label={label} className={cn("xs-rows", className)}>
      {label ? <span className="xs-sr">{label}</span> : null}
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="xs-skel" data-layout="row" aria-hidden="true">
          <Skeleton />
          <Skeleton style={{ width: `${55 + ((i * 17) % 30)}%` }} />
          <Skeleton />
          <Skeleton />
          <Skeleton />
        </div>
      ))}
    </div>
  );
}

export { Skeleton, SkeletonGroup, SkeletonText, SkeletonRows };
