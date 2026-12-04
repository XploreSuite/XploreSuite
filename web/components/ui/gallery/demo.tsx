// SPDX-License-Identifier: AGPL-3.0-only
// Layout helpers for gallery sections (gallery-only CSS: ./gallery.css).
import * as React from "react";

/** One labelled specimen: the state or variant name above it. */
export function Specimen({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <figure className="xs-gal-specimen" data-wide={wide ? "" : undefined}>
      <figcaption>{label}</figcaption>
      <div className="xs-gal-specimen-body">{children}</div>
    </figure>
  );
}

/** A row of specimens that wraps. */
export function Specimens({ children }: { children: React.ReactNode }) {
  return <div className="xs-gal-specimens">{children}</div>;
}

/** A surface to put components on (the theme's surface colour, like a pane). */
export function Pane({ children, ground, style }: { children: React.ReactNode; ground?: "bg" | "surface" | "surface2"; style?: React.CSSProperties }) {
  return (
    <div className="xs-gal-pane" data-ground={ground ?? "surface"} style={style}>
      {children}
    </div>
  );
}
