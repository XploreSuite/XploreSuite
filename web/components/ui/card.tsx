// SPDX-License-Identifier: AGPL-3.0-only
import * as React from "react";
import { cn } from "@/lib/cn";

// A grouped block of content on the page (styles/data.css .xs-card): the surface, a hairline border,
// the card radius. Without shadows (Paper & Ink) the border alone sets it apart; an interactive card
// lifts its border on hover and draws the focus ring.

export interface CardProps extends React.ComponentProps<"div"> {
  /** The whole card is a target (hover, press, focus ring). Make it reachable: put a CardLink inside, or give it role/tabIndex and a handler. */
  interactive?: boolean;
  /** Drawn as chosen (a picked plan, the current theme). Pair it with aria-current / aria-selected where ARIA has one. */
  selected?: boolean;
  /** sunken: the second surface, for a card on a surface. */
  ground?: "surface" | "sunken";
}

function Card({ className, interactive, selected, ground, ...props }: CardProps) {
  return (
    <div
      data-slot="card"
      data-interactive={interactive ? "" : undefined}
      data-selected={selected ? "" : undefined}
      data-ground={ground === "sunken" ? "sunken" : undefined}
      className={cn("xs-card", className)}
      {...props}
    />
  );
}

function CardHeader({ className, divider, ...props }: React.ComponentProps<"div"> & { divider?: boolean }) {
  return <div data-slot="card-header" data-divider={divider ? "" : undefined} className={cn("xs-card-header", className)} {...props} />;
}

/** The card's heading. Renders a <div>; pass role="heading" aria-level where it is one, or use `as`. */
function CardTitle({ className, as: As = "div", ...props }: React.ComponentProps<"div"> & { as?: "div" | "h2" | "h3" | "h4" }) {
  return <As data-slot="card-title" className={cn("xs-card-title", className)} {...props} />;
}

function CardDescription({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="card-description" className={cn("xs-card-desc", className)} {...props} />;
}

function CardContent({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="card-content" className={cn("xs-card-content", className)} {...props} />;
}

function CardFooter({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="card-footer" className={cn("xs-card-footer", className)} {...props} />;
}

/** A link that makes the whole interactive card its target (one Tab stop, the card draws the ring). */
function CardLink({ className, ...props }: React.ComponentProps<"a">) {
  return <a data-slot="card-link" className={cn("xs-card-link", className)} {...props} />;
}

/**
 * A card that is one action as a whole (apply a preset): a native button drawn as an interactive card,
 * named by everything in it. Lay its content out inside (the card is a column, without padding).
 */
const CardButton = React.forwardRef<HTMLButtonElement, React.ComponentProps<"button">>(function CardButton(
  { className, type = "button", ...props },
  ref,
) {
  return <button ref={ref} type={type} data-slot="card-button" data-interactive="" className={cn("xs-card", className)} {...props} />;
});

export { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter, CardLink, CardButton };
