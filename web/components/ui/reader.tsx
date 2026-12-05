// SPDX-License-Identifier: AGPL-3.0-only
//
// The message reader's parts (styles/reader.css): the mock's .read pane, piece by piece. The pane, its
// bands, the scroll area, the reading card, the body ground and the side panels are classes a screen
// puts on its own layout elements (xs-reader, xs-reader-band ...); the parts with behaviour are here.
//
//   <ReaderSubject>Quote: 500 kg green cardamom, 8 mm bold</ReaderSubject>
//   <ReaderNotice tone="info" icon={<Image />} label="External content" title="Pictures are off" actions={...} />
//   <ReaderDockButton icon={<Reply />} label="Reply" onClick={...} />
//   <ReaderMorePanel open={open} label="More actions">...MenuPanelItem rows...</ReaderMorePanel>
//   <AttachmentOpen action="Download">...name, size...</AttachmentOpen>   (named "invoice.pdf 184 KB, Download")
//   <AttachmentChipButton pill={false}>...</AttachmentChipButton>
import * as React from "react";
import { cn } from "@/lib/cn";
import { MenuPanel } from "./dropdown-menu";

/** The message's subject: the mock's .h2 (display font, heading weight). plain: the conversation layout's lighter one. */
const ReaderSubject = React.forwardRef<HTMLHeadingElement, React.HTMLAttributes<HTMLHeadingElement> & { plain?: boolean }>(
  ({ plain, className, ...props }, ref) => (
    <h2 ref={ref} data-slot="reader-subject" data-style={plain ? "plain" : undefined} className={cn("xs-reader-subject", className)} {...props} />
  ),
);
ReaderSubject.displayName = "ReaderSubject";

export type ReaderNoticeTone = "info" | "warn" | "bad" | "ok";

export interface ReaderNoticeProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "title"> {
  tone?: ReaderNoticeTone;
  /** The glyph in the round tile (decorative). */
  icon: React.ReactNode;
  /** A small label over the title ("External content", "Sender check"). */
  label?: React.ReactNode;
  title: React.ReactNode;
  /** A muted line under the title. */
  description?: React.ReactNode;
  /** Buttons (size sm, variant secondary) under the text. */
  actions?: React.ReactNode;
}

/** One notice of the reader's notice strip: a round tile in the tone's colours, a label, the message, its actions. */
function ReaderNotice({ tone = "info", icon, label, title, description, actions, className, children, ...props }: ReaderNoticeProps) {
  return (
    <div data-slot="reader-notice" data-tone={tone} className={cn("xs-reader-notice", className)} {...props}>
      <span className="xs-reader-notice-ic" aria-hidden="true">{icon}</span>
      <div className="xs-reader-notice-main">
        {label ? <div className="xs-reader-notice-label">{label}</div> : null}
        <div className="xs-reader-notice-title">{title}</div>
        {description ? <div className="xs-reader-notice-desc">{description}</div> : null}
        {children}
        {actions ? <div className="xs-reader-notice-actions">{actions}</div> : null}
      </div>
    </div>
  );
}

export interface ReaderDockButtonProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  icon: React.ReactNode;
  label: React.ReactNode;
  /** primary: the one main action (Edit draft) in the link colour. */
  tone?: "primary";
}

/** A button of the phone's bottom bar (an icon over a short label, 44px tall). */
const ReaderDockButton = React.forwardRef<HTMLButtonElement, ReaderDockButtonProps>(({ icon, label, tone, type = "button", className, ...props }, ref) => (
  <button ref={ref} type={type} data-slot="reader-dock-button" data-tone={tone} className={cn("xs-reader-dock-btn", className)} {...props}>
    {icon}
    <span>{label}</span>
  </button>
));
ReaderDockButton.displayName = "ReaderDockButton";

/** The sender's picture as a button (opens the contact panel): a ring on hover, the focus ring. */
const ReaderAvatarButton = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement>>(({ type = "button", className, ...props }, ref) => (
  <button ref={ref} type={type} data-slot="reader-avatar-button" className={cn("xs-reader-avatar-btn", className)} {...props} />
));
ReaderAvatarButton.displayName = "ReaderAvatarButton";

/** A folded message of a conversation: the whole row is the button that unfolds it. */
const ReaderFold = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement>>(({ type = "button", className, ...props }, ref) => (
  <button ref={ref} type={type} data-slot="reader-fold" className={cn("xs-reader-fold", className)} {...props} />
));
ReaderFold.displayName = "ReaderFold";

export interface ReaderNameButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** The name's text role (as Text's): omit to take the line's size and weight. */
  size?: "xs" | "sm" | "md" | "lg";
  weight?: "regular" | "medium" | "semibold" | "bold";
}

/** A person's name in a header that opens their card: the text colour, the link colour and underline under the pointer. */
const ReaderNameButton = React.forwardRef<HTMLButtonElement, ReaderNameButtonProps>(({ size, weight, type = "button", className, ...props }, ref) => (
  <button ref={ref} type={type} data-slot="reader-name" data-size={size} data-weight={weight} className={cn("xs-reader-name", className)} {...props} />
));
ReaderNameButton.displayName = "ReaderNameButton";

/** Marks a star glyph as the reader's star: muted, or filled in the warning colour when on. Pass the icon component. */
function ReaderStar({ on, icon: Icon, className }: { on: boolean; icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean; "data-on"?: string }>; className?: string }) {
  return <Icon aria-hidden className={cn("xs-ic xs-reader-star", className)} data-on={on ? "" : undefined} />;
}

export interface ReaderMorePanelProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Slid in (true) or out of view. Out of view it is inert, so its rows are not in the reading order. */
  open: boolean;
  /** Slide (after the first open); without it the panel jumps, so it never slides out on mount. */
  animate?: boolean;
  label: string;
}

/** The phone's More panel: the library's MenuPanel drawn as a sheet that slides in from the inline-end edge. Position and width are the screen's. */
const ReaderMorePanel = React.forwardRef<HTMLDivElement, ReaderMorePanelProps>(({ open, animate, label, className, ...props }, ref) => (
  <MenuPanel
    ref={ref}
    label={label}
    inert={!open}
    data-slot="reader-more-panel"
    data-open={open ? "true" : "false"}
    data-animate={animate ? "" : undefined}
    className={cn("xs-reader-more", className)}
    {...props}
  />
));
ReaderMorePanel.displayName = "ReaderMorePanel";

export interface AttachmentOpenProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** The file cannot be opened (downloads are off): announced, not clickable. */
  locked?: boolean;
  /**
   * What a click does ("Preview", "Download", or why it can't), read after the visible name. Give this
   * rather than an aria-label: the accessible name then starts with the words on screen (WCAG 2.5.3,
   * axe label-content-name-mismatch), so "Click Invoice KS-2291.pdf" works for voice control.
   */
  action?: React.ReactNode;
}

/** The button of an attachment tile (.xs-att): covers the whole tile, so a click on the preview opens the file too. */
const AttachmentOpen = React.forwardRef<HTMLButtonElement, AttachmentOpenProps>(({ locked, action, onClick, type = "button", className, children, ...props }, ref) => (
  <button
    ref={ref}
    type={type}
    aria-disabled={locked || undefined}
    onClick={locked ? undefined : onClick}
    data-slot="attachment-open"
    className={cn("xs-att-open", className)}
    {...props}
  >
    {children}
    {action ? <span className="xs-sr">, {action}</span> : null}
  </button>
));
AttachmentOpen.displayName = "AttachmentOpen";

/** A tile-sized button in the attachment grid ("3 more", "Show fewer"). */
const AttachmentTileButton = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement>>(({ type = "button", className, ...props }, ref) => (
  <button ref={ref} type={type} data-slot="attachment-tile-button" className={cn("xs-att", className)} {...props} />
));
AttachmentTileButton.displayName = "AttachmentTileButton";

/** A small chip that opens an attachment (or copies a code): .xs-att-chip; pill: the conversation layout's. */
const AttachmentChipButton = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement> & { pill?: boolean }>(
  ({ pill, type = "button", className, ...props }, ref) => (
    <button ref={ref} type={type} data-slot="attachment-chip" className={cn("xs-att-chip", pill && "xs-att-chip-pill", className)} {...props} />
  ),
);
AttachmentChipButton.displayName = "AttachmentChipButton";

export {
  ReaderSubject,
  ReaderNotice,
  ReaderDockButton,
  ReaderAvatarButton,
  ReaderNameButton,
  ReaderFold,
  ReaderStar,
  ReaderMorePanel,
  AttachmentOpen,
  AttachmentTileButton,
  AttachmentChipButton,
};
