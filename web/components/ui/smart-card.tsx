// SPDX-License-Identifier: AGPL-3.0-only
// A structured card inside a message (styles/conversation.css .xs-smart): what the mail says, read by
// the app (a flight, a parcel, a table booking, a calendar invitation). A Card with a tone disc for
// its kind, an eyebrow ("Flight · IndiGo"), the title, status pills, meta rows (icon + text) and an
// action row of small secondary Buttons.
//
//   <SmartCard name="Parcel" icon={<Truck className="xs-ic" />} eyebrow="Parcel · Blue Dart"
//     title="Kovalam Spice order 1187" pills={<StatusPill tone="info">In transit</StatusPill>}
//     actions={<Button variant="secondary" size="sm">Track</Button>}>
//     <SmartCardMeta icon={<Clock className="xs-ic" />}>Expected by <SmartCardValue>Fri, 6 Dec</SmartCardValue></SmartCardMeta>
//   </SmartCard>
import * as React from "react";
import { cn } from "@/lib/cn";
import { Button, type ButtonProps } from "./button";

export type SmartCardTone = "info" | "ok" | "warn" | "bad" | "neutral";

export interface SmartCardProps extends Omit<React.HTMLAttributes<HTMLElement>, "title"> {
  /** The region's accessible name ("Flight booking"); omit when the card is not a region. */
  name?: string;
  /** The kind's icon in the disc (an .xs-ic glyph). */
  icon: React.ReactNode;
  /** The disc's tone: info (default), ok, warn, bad (cancelled), neutral (loading). */
  tone?: SmartCardTone;
  /** Struck through: a cancelled booking or meeting (the title is crossed out and muted). */
  struck?: boolean;
  eyebrow?: React.ReactNode;
  title?: React.ReactNode;
  /** Read instead of a title drawn from parts (a route with arrow icons). */
  titleLabel?: string;
  /** Heading level of the title. Default 3. */
  titleLevel?: 2 | 3 | 4;
  /** At the end of the title line (an "Updated" badge, a fold toggle). */
  side?: React.ReactNode;
  pills?: React.ReactNode;
  /** Under the meta rows, before the actions (notices, notes). */
  notes?: React.ReactNode;
  actions?: React.ReactNode;
  actionsProps?: React.HTMLAttributes<HTMLDivElement> & Record<`data-${string}`, string | undefined>;
  /** section (a region, default) or div. */
  as?: "section" | "div";
  children?: React.ReactNode;
}

/** A structured card: disc, eyebrow, title, pills, meta rows, actions. */
const SmartCard = React.forwardRef<HTMLElement, SmartCardProps>(
  (
    { name, icon, tone = "info", struck, eyebrow, title, titleLabel, titleLevel = 3, side, pills, notes, actions, actionsProps, as = "section", children, className, ...props },
    ref,
  ) => {
    const H = `h${titleLevel}` as "h3";
    const El = as;
    return (
      // A Card (the .xs-card surface) drawn as a section or div.
      <El
        ref={ref as React.Ref<HTMLDivElement>}
        data-slot="smart-card"
        aria-label={name}
        data-tone={tone}
        data-struck={struck ? "" : undefined}
        className={cn("xs-card xs-smart", className)}
        {...props}
      >
        <span className="xs-smart-disc" aria-hidden="true">
          {icon}
        </span>
        <div className="xs-smart-main">
          {eyebrow != null || title != null || side ? (
            <div className="xs-smart-top">
              <div className="xs-smart-heading">
                {eyebrow != null ? <div className="xs-smart-eyebrow">{eyebrow}</div> : null}
                {title != null ? (
                  <H className="xs-smart-title">
                    {titleLabel ? (
                      <>
                        <span className="xs-sr">{titleLabel}</span>
                        <span aria-hidden="true" data-testid="structured-mail-title-visual">
                          {title}
                        </span>
                      </>
                    ) : (
                      title
                    )}
                  </H>
                ) : null}
              </div>
              {side ? <div className="xs-smart-side">{side}</div> : null}
            </div>
          ) : null}
          {pills ? <div className="xs-smart-pills">{pills}</div> : null}
          {children ? <div className="xs-smart-body">{children}</div> : null}
          {notes}
          {actions ? (
            <div {...actionsProps} className="xs-smart-actions">
              {actions}
            </div>
          ) : null}
        </div>
      </El>
    );
  },
);
SmartCard.displayName = "SmartCard";

/** The lighter part of an eyebrow ("· sent by indigo.example"). */
function SmartCardEyebrowNote({ className, ...props }: React.HTMLAttributes<HTMLSpanElement>) {
  return <span className={cn("xs-smart-eyebrow-note", className)} {...props} />;
}

/** One meta row: a small icon and text that wraps instead of overflowing. */
function SmartCardMeta({ icon, children, className, ...props }: React.HTMLAttributes<HTMLDivElement> & { icon?: React.ReactNode }) {
  return (
    <div className={cn("xs-smart-meta", className)} {...props}>
      {icon}
      <div className="xs-smart-meta-text">{children}</div>
    </div>
  );
}

export interface SmartCardValueProps extends React.HTMLAttributes<HTMLElement> {
  /** Crossed out (a cancelled leg). */
  struck?: boolean;
  /** Semibold (a carrier and number). */
  strong?: boolean;
  /** Monospace, breaking anywhere (ticket numbers). */
  mono?: boolean;
  /** bdi keeps text from the mail from reordering the text around it. */
  as?: "span" | "bdi";
}

/** A value inside a meta row, in the text colour (the row itself is muted). */
function SmartCardValue({ struck, strong, mono, as: As = "span", className, ...props }: SmartCardValueProps) {
  return (
    <As
      data-struck={struck ? "" : undefined}
      data-strong={strong ? "" : undefined}
      data-mono={mono ? "" : undefined}
      className={cn("xs-smart-value", className)}
      {...props}
    />
  );
}

/** A small muted mark after a value ("local time"). */
function SmartCardHint({ className, ...props }: React.HTMLAttributes<HTMLSpanElement>) {
  return <span className={cn("xs-smart-hint", className)} {...props} />;
}

/** A small muted paragraph (who answered, why); note: the sender's own words, in italics. */
function SmartCardText({ note, className, ...props }: React.HTMLAttributes<HTMLParagraphElement> & { note?: boolean }) {
  return <p data-note={note ? "" : undefined} className={cn("xs-smart-text", className)} {...props} />;
}

/** A framed block on the sunken surface (proposed changes). */
function SmartCardNote({ title, children, className, ...props }: Omit<React.HTMLAttributes<HTMLDivElement>, "title"> & { title?: React.ReactNode }) {
  return (
    <div className={cn("xs-smart-note", className)} {...props}>
      {title != null ? <div className="xs-smart-note-title">{title}</div> : null}
      {children}
    </div>
  );
}

/** A divider between groups of actions. */
function SmartCardActionsSep() {
  return <span className="xs-smart-actions-sep" aria-hidden="true" />;
}

/** A row of small product pictures. */
function SmartCardThumbs({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("xs-smart-thumbs", className)} {...props} />;
}

export interface SmartCardChoiceProps extends Omit<ButtonProps, "variant" | "size" | "leadingIcon" | "tone"> {
  /** The answer's tone: ok (Accept), warn (Maybe), bad (Decline). */
  tone: "ok" | "warn" | "bad";
  /** The answer given: aria-pressed, drawn in its tone. */
  pressed: boolean;
  icon?: React.ReactNode;
}

/** One answer of a set (Accept / Maybe / Decline): a small secondary toggle Button tinted by its tone when chosen. */
const SmartCardChoice = React.forwardRef<HTMLButtonElement, SmartCardChoiceProps>(({ tone, pressed, icon, className, ...props }, ref) => (
  <Button
    ref={ref}
    variant="secondary"
    size="sm"
    aria-pressed={pressed}
    data-choice={tone}
    leadingIcon={icon}
    className={cn("xs-smart-choice", className)}
    {...props}
  />
));
SmartCardChoice.displayName = "SmartCardChoice";

/** A colour dot (a calendar's colour) for a menu row or a label. */
function Swatch({ color, className }: { color: string; className?: string }) {
  return <span className={cn("xs-swatch", className)} style={{ "--xs-swatch": color } as React.CSSProperties} aria-hidden="true" />;
}

export {
  SmartCard,
  SmartCardEyebrowNote,
  SmartCardMeta,
  SmartCardValue,
  SmartCardHint,
  SmartCardText,
  SmartCardNote,
  SmartCardActionsSep,
  SmartCardChoice,
  SmartCardThumbs,
  Swatch,
};
