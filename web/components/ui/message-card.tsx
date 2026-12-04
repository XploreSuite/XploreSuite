// SPDX-License-Identifier: AGPL-3.0-only
"use client";

// A mail conversation read as a column of message cards (styles/conversation.css). Each card is the
// mock's reading pane (.read .h2 .meta) folded to one header: the sender, badges and flags, the time,
// a two-line snippet while folded. The header is the fold button (aria-expanded); the body holds the
// message, then the action row.
//
//   <ThreadHeader title="Quote: 500 kg green cardamom" subtitle="3 messages" leading={<IconButton …/>} />
//   <MessageCard expanded={open} unread={!seen}>
//     <MessageCardHead expanded={open} onClick={toggle} avatar={<Avatar …/>} from="Rajesh Pillai"
//       badges={<Badge variant="info">Scheduled</Badge>} flags={<Star className="xs-ic" data-tone="warn" data-fill="" />}
//       time="10:42 IST" snippet="Revised rates for the December lot…" />
//     {open && <MessageCardBody>…<MessageCardActions>…</MessageCardActions></MessageCardBody>}
//   </MessageCard>
import * as React from "react";
import { ChevronDown } from "@/components/icons";
import { cn } from "@/lib/cn";
import { Card } from "./card";

/* ------------------------------------------------------------------ ThreadHeader */

export interface ThreadHeaderProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "title"> {
  /** The conversation's subject (two lines at most). */
  title: React.ReactNode;
  /** Its tooltip: the whole subject when it is cut. */
  titleTitle?: string;
  /** "3 messages". */
  subtitle?: React.ReactNode;
  /** Before the title: the back button. */
  leading?: React.ReactNode;
  /** After the title: the conversation's actions. */
  actions?: React.ReactNode;
  /** Under the subtitle (an assignee line). */
  extra?: React.ReactNode;
}

/** The head of a conversation pane: back, the subject as its heading, the message count, actions. */
function ThreadHeader({ title, titleTitle, subtitle, leading, actions, extra, className, ...props }: ThreadHeaderProps) {
  return (
    <div data-slot="thread-header" className={cn("xs-thread-hd", className)} {...props}>
      {leading}
      <div className="min-w-0 flex-1">
        <h2 className="xs-thread-title line-clamp-2" dir="auto" title={titleTitle}>
          {title}
        </h2>
        {subtitle != null ? <p className="xs-thread-sub truncate">{subtitle}</p> : null}
        {extra}
      </div>
      {actions}
    </div>
  );
}

/* ------------------------------------------------------------------ MessageCard */

export interface MessageCardProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Unfolded: the body shows, the card stands on the surface with its shadow. */
  expanded?: boolean;
  /** Not read yet: a bar on the start edge and a bold sender while folded. */
  unread?: boolean;
}

/** One message of a conversation: a Card that folds to its header. */
const MessageCard = React.forwardRef<HTMLDivElement, MessageCardProps>(({ expanded, unread, className, ...props }, ref) => (
  <Card
    ref={ref}
    data-expanded={expanded ? "" : undefined}
    data-unread={unread ? "" : undefined}
    className={cn("xs-msgcard", className)}
    {...props}
  />
));
MessageCard.displayName = "MessageCard";

export interface MessageCardHeadProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  expanded: boolean;
  avatar?: React.ReactNode;
  /** The sender, as shown. */
  from: React.ReactNode;
  /** Attributes for the sender's span (dir, title, data-*). */
  fromProps?: React.HTMLAttributes<HTMLSpanElement> & Record<`data-${string}`, string | undefined>;
  /** Badges after the sender (Draft, Scheduled, a label). */
  badges?: React.ReactNode;
  /** Status glyphs (star, paperclip), as .xs-ic icons with data-tone. */
  flags?: React.ReactNode;
  /** The date line. */
  time?: React.ReactNode;
  /** The folded card's preview (two lines). */
  snippet?: React.ReactNode;
}

/** The header of a MessageCard, which is its fold button. */
const MessageCardHead = React.forwardRef<HTMLButtonElement, MessageCardHeadProps>(
  ({ expanded, avatar, from, fromProps, badges, flags, time, snippet, className, type = "button", ...props }, ref) => (
    <button ref={ref} type={type} aria-expanded={expanded} className={cn("xs-msgcard-head", className)} {...props}>
      {avatar}
      <span className="xs-msgcard-main">
        <span className="xs-msgcard-line">
          <span dir="auto" {...fromProps} className="xs-msgcard-from">
            {from}
          </span>
          {badges}
          {flags ? <span className="xs-msgcard-flags">{flags}</span> : null}
        </span>
        {time != null ? <span className="xs-msgcard-time">{time}</span> : null}
        {snippet != null ? (
          <span dir="auto" className="xs-msgcard-snip">
            {snippet}
          </span>
        ) : null}
      </span>
      <span className="xs-msgcard-chev" aria-hidden="true">
        <ChevronDown className="xs-ic" />
      </span>
    </button>
  ),
);
MessageCardHead.displayName = "MessageCardHead";

/** A scheduled send time in the header's date line (link colour, clock icon). */
function MessageCardScheduled({ icon, children }: { icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <span className="xs-msgcard-sched">
      {icon}
      {children}
    </span>
  );
}

function MessageCardBody({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div data-slot="message-card-body" className={cn("xs-msgcard-body", className)} {...props} />;
}

/** Reply, Reply all, Forward, the ⋮: a wrapping row of small buttons under the message. */
function MessageCardActions({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div data-slot="message-card-actions" className={cn("xs-msgcard-actions", className)} {...props} />;
}

/* ------------------------------------------------------------------ MessageAttachment */

export interface MessageAttachmentProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children" | "name"> {
  /** The file type's icon. */
  icon?: React.ReactNode;
  name: React.ReactNode;
  /** "24 KB". */
  size?: React.ReactNode;
  /** What a click does, for screen readers ("Download", "Preview"). */
  actionLabel?: string;
  /** The action's glyph at the end (download, eye). */
  actionIcon?: React.ReactNode;
  /** Cannot be opened (downloads off): aria-disabled, still focusable for its tooltip. */
  locked?: boolean;
}

/** An attachment of a message in a conversation: a button that previews or downloads it. */
const MessageAttachment = React.forwardRef<HTMLButtonElement, MessageAttachmentProps>(
  ({ icon, name, size, actionLabel, actionIcon, locked, className, type = "button", onClick, ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      aria-disabled={locked || undefined}
      className={cn("xs-attach", className)}
      onClick={onClick}
      {...props}
    >
      {icon}
      {actionLabel ? <><span className="xs-sr">{actionLabel}</span>{" "}</> : null}
      <span className="xs-attach-name">{name}</span>
      {/* a space, so the name reads "invoice.pdf 24 KB" (the flex gap draws the visible one) */}
      {size != null ? <>{" "}<span className="xs-attach-size">{size}</span></> : null}
      {actionIcon ? <span className="xs-attach-act" aria-hidden="true">{actionIcon}</span> : null}
    </button>
  ),
);
MessageAttachment.displayName = "MessageAttachment";

/** "Show 3 more" / "Show fewer" after a row of attachments (link colour, no frame). */
const MessageAttachmentMore = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement>>(
  ({ className, type = "button", ...props }, ref) => <button ref={ref} type={type} className={cn("xs-attach-more", className)} {...props} />,
);
MessageAttachmentMore.displayName = "MessageAttachmentMore";

/* ------------------------------------------------------------------ MailText */

/** A plain-text mail body drawn in the page: reading line height, links in the link colour. */
const MailText = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(({ className, ...props }, ref) => (
  <div ref={ref} data-slot="mail-text" className={cn("xs-mail-text", className)} {...props} />
));
MailText.displayName = "MailText";

export {
  ThreadHeader,
  MessageCard,
  MessageCardHead,
  MessageCardScheduled,
  MessageCardBody,
  MessageCardActions,
  MessageAttachment,
  MessageAttachmentMore,
  MailText,
};
