// SPDX-License-Identifier: AGPL-3.0-only
//
// App layout parts (styles/mail-app.css): the surfaces an app's columns sit on, the floating action
// button over a list, and the skip link past an app's navigation. Screens own the layout (flex, size,
// position); the colours, edges, radius, shadow and motion come from here.
//
//   <AppSurface surface="surface" edge="end" className="flex flex-col">...</AppSurface>   (the mock's .list)
//   <Fab icon={<PenSquare className="xs-ic" />} label="Compose" folded={scrolling} className="absolute bottom-4 end-4" />
//   <SkipLink href="#message-list">Skip to the message list</SkipLink>
"use client";

import * as React from "react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { cn } from "@/lib/cn";

/** bg: the app ground; surface: a list or reading pane; surface2: a side panel; sel: a selection-tinted
 *  strip; rail: the app rail's column; viewer: the media viewer's opaque near-black lightbox (styles/overlays.css);
 *  none: transparent (edges only). */
export type AppSurfaceTone = "bg" | "surface" | "surface2" | "sel" | "rail" | "viewer" | "none";
export type AppSurfaceEdge = "top" | "end" | "bottom" | "start";

/** The data attributes of a surface, for an element that is not an AppSurface (a <section> with refs). */
export function surfaceAttrs(surface: AppSurfaceTone = "surface", edge?: AppSurfaceEdge | AppSurfaceEdge[]) {
  return {
    "data-surface": surface,
    "data-edge": edge ? (Array.isArray(edge) ? edge.join(" ") : edge) : undefined,
  } as const;
}

type SurfaceElement = "div" | "section" | "aside" | "header" | "footer" | "main";

export interface AppSurfaceProps extends React.HTMLAttributes<HTMLElement> {
  as?: SurfaceElement;
  surface?: AppSurfaceTone;
  /** The hairline(s) toward the next pane, in the theme's border colour (logical: end flips in RTL). */
  edge?: AppSurfaceEdge | AppSurfaceEdge[];
  /** Lifted over what is under it (the theme's popover shadow); "card" adds a border and the card radius
   *  (a panel laid over a pane, e.g. the composer's plugin panel in overlay mode). */
  raised?: boolean | "card";
  inert?: boolean;
}

/** A pane's surface: its ground colour, text colour and hairline edges from the theme. */
export const AppSurface = React.forwardRef<HTMLElement, AppSurfaceProps>(function AppSurface(
  { as = "div", surface = "surface", edge, raised, className, ...props },
  ref,
) {
  const As = as as React.ElementType;
  return (
    <As
      ref={ref}
      data-slot="app-surface"
      {...surfaceAttrs(surface, edge)}
      data-raised={raised === "card" ? "card" : raised ? "" : undefined}
      className={cn("xs-pane", className)}
      {...props}
    />
  );
});

export interface FabProps extends Omit<ButtonProps, "variant" | "size" | "children"> {
  icon: React.ReactNode;
  /** The visible label (an extended button). Leave out for the round icon; aria-label then names it. */
  label?: React.ReactNode;
  /** Folded to the icon (e.g. while the list scrolls down); the label is removed, the name stays. */
  folded?: boolean;
  /** md: 48px (desktop, a pane); lg: 56px (a phone). */
  size?: "md" | "lg";
}

/** The floating action button: primary, the theme's radius doubled (a pill in pill themes), a shadow. */
export const Fab = React.forwardRef<HTMLButtonElement, FabProps>(function Fab(
  { icon, label, folded = false, size = "md", className, ...props },
  ref,
) {
  const showLabel = label != null && !folded;
  return (
    <Button
      ref={ref}
      variant="primary"
      {...props}
      data-size={size}
      data-folded={showLabel ? undefined : ""}
      className={cn("xs-fab", className)}
    >
      {icon}
      {showLabel && <span className="xs-btn-label">{label}</span>}
    </Button>
  );
});

/** A link to the main content that stays off screen until the keyboard reaches it (WCAG 2.4.1). */
export const SkipLink = React.forwardRef<HTMLAnchorElement, React.AnchorHTMLAttributes<HTMLAnchorElement>>(function SkipLink(
  { className, ...props },
  ref,
) {
  return <a ref={ref} data-slot="skip-link" className={cn("xs-skip-link", className)} {...props} />;
});

export interface BarButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** muted: a quiet strip (Show message) that turns to the text colour on hover. */
  tone?: "default" | "muted";
  /** lg: a taller strip (Continue draft). */
  size?: "md" | "lg";
}

/** The clickable body of a bar: the whole strip is one button (icon, text), its own actions beside it. */
export const BarButton = React.forwardRef<HTMLButtonElement, BarButtonProps>(function BarButton(
  { tone = "default", size = "md", type = "button", className, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      data-slot="bar-button"
      data-tone={tone === "default" ? undefined : tone}
      data-size={size === "md" ? undefined : size}
      className={cn("xs-bar-btn", className)}
      {...props}
    />
  );
});
