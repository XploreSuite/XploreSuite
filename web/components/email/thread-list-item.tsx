"use client";

import React, { useCallback } from "react";
import { spamApplicableIn } from "@/lib/spam-applicable";
import { cleanPreview, formatDate } from "@/lib/utils";
import { rowA11yProps, rowLabel } from "./list-a11y";
import { emailListDate } from "@/lib/email-date";
import { emailPriority, type MessagePriority } from "@/lib/message-priority";
import { formatScheduledSendAt } from "@/lib/scheduled-send-label";
import { Email, ThreadGroup } from "@/lib/jmap/types";
import { cn } from "@/lib/utils";
import { ListAttachmentChips, useListHasAttachment } from "./attachment-chips";
import { VerificationCodeChip, useListVerificationCode } from "./verification-code-chip";
import type { Attachment } from "@/lib/jmap/types";
import { densityShowsAttachmentChips, densityShowsAvatar } from "@/lib/density";
import type { LoadListAttachments } from "@/lib/list-attachments";
import { SelectableAvatar } from "@/components/email/selectable-avatar";
import { ArrowDown, Paperclip, Star, Pin, ChevronRight, ChevronDown, MessageSquare, Reply, Forward, CalendarClock, Folder, Archive, Trash2, MailOpen, ShieldAlert, MoreHorizontal } from "@/components/icons";
import { ListRow } from "@/components/ui/list-row";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { IconButton } from "@/components/ui/icon-button";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/text";
import type { AppIcon } from "@/components/icons";
import { useSettingsStore, KEYWORD_PALETTE } from "@/stores/settings-store";
import { useShallow } from "zustand/react/shallow";
import { useListRowShape, LIST_COLUMN_CLASS } from "@/hooks/use-list-row-shape";
import { SizeCell } from "./list-columns";
import { accountTintKey, generateAvatarColor } from "@/lib/account-utils";
import { useUIStore } from "@/stores/ui-store";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useEmailStore, isUnscopedSearchActive } from "@/stores/email-store";
import { useAccountStore, type AccountEntry } from "@/stores/account-store";
import { emailKeyFor, getThreadTagIds, getEmailTagIds } from "@/lib/thread-utils";
import { useKeywordFormat } from "@/hooks/use-keyword-format";
import { useEmailTagScope } from "@/hooks/use-account-tags";
import { useRowTagDisplay } from "@/hooks/use-tag-display";
import { TagBadge } from "./tag-badge";
import { ROW_TAG_GROUP_CLASS } from "./row-tag-classes";
import { useEmailDrag } from "@/hooks/use-email-drag";
import { useLongPress } from "@/hooks/use-long-press";
import { useSwipeActions } from "@/hooks/use-swipe-actions";
import type { SwipeAction } from "@/stores/settings-store";
import { ThreadEmailItem } from "./thread-email-item";
import { EmailHoverActions } from "./email-hover-actions";
import { SearchSnippetText } from "./search-snippet-text";
import { PluginRowBadges } from "./plugin-row-badges";
import { usePluginSender } from "@/hooks/use-plugin-sender";
import { TeamRowBadges } from "@/components/team-mailboxes/team-row-badges";
import { useOwnDomainAddress } from "@/hooks/use-own-domain-address";
import { useSenderWarning } from "@/hooks/use-sender-warning";
import { useBrandDomain } from "@/hooks/use-brand-domain";
import { RowTranslatorsProvider, useRowTranslators } from "@/components/email/row-translators";
import { localizeMailboxName } from "@/lib/mailbox-label";

/**
 * Unread bullet in the row gutter.
 *
 * It is absolutely positioned so it never widens the row. With an avatar it
 * sits in the avatar's wrapper and centres on the avatar: the avatar centres
 * itself against the row, so a dot anchored on the first line floats above
 * it once the row grows a chip line. Extra-compact rows have no avatar and
 * anchor it on their single line instead (top padding + half a line).
 */
/**
 * A mouse press on the row itself, i.e. one about to become a click that opens
 * it: a touch may be a scroll starting, and a press on a control inside the
 * row (checkbox, hover action, link) does something else.
 */
function isMousePressOnRow(e: React.PointerEvent): boolean {
  if (e.pointerType !== 'mouse' || e.button !== 0) return false;
  return !(e.target as Element).closest('button, input, a, [data-select-strip]');
}

/**
 * Whether a row has been pointed at yet. The hover actions stay display:none
 * until the pointer is over the row, so mounting them for every row up front
 * only added a handful of icon buttons per row to every list render. They
 * mount on the first pointer-over and stay from then on, so the hover
 * behaviour itself is unchanged. Pointer-over rather than pointer-enter: when
 * a row slides under a resting pointer (the row above was just deleted from
 * its hover actions), the browser's pointerover comes from the list around
 * it, and React builds no onPointerEnter from that.
 */
/**
 * A conversation's names with its newest message's sender as a plugin shows
 * it (onSenderResolve, #633) in place of the name From gives.
 */
function withShownSender(names: string[], latest: Email, shown: { name: string; email: string } | null): string[] {
  const from = latest.from?.[0];
  if (!shown || !from) return names;
  const fromName = from.name || from.email.split('@')[0];
  const shownName = shown.name || shown.email.split('@')[0];
  return names.map((name) => (name === fromName ? shownName : name));
}

/**
 * Role of the folder the list shows (sender vs recipient, junk actions). In
 * aggregate role views the selected mailbox is virtual, so the unified role
 * stands in for it.
 */
export function listMailboxRole(state: {
  mailboxes: { id: string; role?: string | null }[];
  selectedMailbox: string;
  isUnifiedView: boolean;
  unifiedRole: string | null;
}): string | undefined {
  return state.mailboxes.find((mb) => mb.id === state.selectedMailbox)?.role
    ?? (state.isUnifiedView ? (state.unifiedRole ?? undefined) : undefined);
}

/**
 * The folder a list row was listed in: its id (where a drag moves the
 * message from) and its role (sender or recipient, junk actions).
 */
export interface ListFolder {
  mailboxId: string;
  role: string | undefined;
}

const NO_LIST_FOLDER: ListFolder = { mailboxId: '', role: undefined };

/**
 * The folder a row belongs to. The message list hands it over (listFolder),
 * kept with the rows it was fetched for: following the selected folder
 * instead re-rendered every row on screen the moment another folder was
 * clicked, and showed the old rows with the new folder's sender or recipient
 * until the new ones came. A row drawn on its own reads the store.
 */
function useRowFolder(listFolder: ListFolder | undefined): ListFolder {
  const fromStore = useEmailStore(useShallow((state) => (listFolder
    ? NO_LIST_FOLDER
    : { mailboxId: state.selectedMailbox, role: listMailboxRole(state) })));
  return listFolder ?? fromStore;
}

/**
 * The account dot tells signed-in accounts apart. With a single account every
 * row would carry the same dot, so it only shows once there are two or more.
 */
function useShowAccountDot(tintListRowsByAccount: boolean): boolean {
  const enabled = useSettingsStore((state) => state.showAccountDot);
  const severalAccounts = useAccountStore((state) => state.accounts.length > 1);
  return enabled && severalAccounts && !tintListRowsByAccount;
}

/**
 * Rows swipe on a phone and on any touch screen, at any width: a tablet in
 * landscape draws the full desktop layout and keeps the phone's gesture
 * (#1831). The gesture listens to touch events only, so a mouse never swipes.
 */
function useSwipeRows(): boolean {
  const isMobile = useUIStore((state) => state.isMobile);
  const touchScreen = useMediaQuery("(pointer: coarse)");
  return isMobile || touchScreen;
}

/**
 * Hover actions mount on the first pointerover or keyboard focus in the row,
 * for the message it shows: a row the list keeps for the next message (see
 * useRowSlots) starts unarmed again, as a new row did, instead of carrying
 * the last message's hidden hover actions along.
 */
function useArmOnPointerOver(messageKey = ''): [boolean, () => void] {
  const [armedFor, setArmedFor] = React.useState<string | null>(null);
  const keyRef = React.useRef(messageKey);
  keyRef.current = messageKey;
  const arm = React.useCallback(() => setArmedFor((prev) => (prev === keyRef.current ? prev : keyRef.current)), []);
  // Forgotten as soon as the row shows another message, so coming back to
  // this one (back to the folder) finds it unarmed too, as a new row would.
  if (armedFor !== null && armedFor !== messageKey) setArmedFor(null);
  return [armedFor === messageKey, arm];
}

function UnreadDot({ besideAvatar }: { besideAvatar: boolean }) {
  const t = useRowTranslators()!.viewer;
  return (
    <>
      <span className="xs-row-dot" data-place={besideAvatar ? 'avatar' : 'line'} aria-hidden="true" />
      <span className="sr-only">{t('unread')}</span>
    </>
  );
}

/** The chip row under a row's preview: the verification code, then the attachments. */
function RowChips({ email, loadAttachments, onOpenAttachment, mountainView, mvRow }: {
  email: Email;
  loadAttachments?: LoadListAttachments;
  onOpenAttachment?: (attachment: Attachment) => void;
  /** Gmail's pill chips. */
  mountainView?: boolean;
  /** A one-line Mountain View row: the chips start under the subject, as in Gmail. */
  mvRow?: boolean;
}) {
  const showAttachmentChips = useSettingsStore((state) => state.showAttachmentChips && densityShowsAttachmentChips(state.density));
  const variant = mountainView || mvRow ? "mountain-view" : "default";
  const code = useListVerificationCode(email);
  const leading = code ? <VerificationCodeChip code={code} variant={variant} /> : undefined;
  // The sender column is w-32 (lg:w-40) and the row line has gap-3 after it.
  const className = cn(variant === "mountain-view" ? "mt-2" : "mt-1.5", mvRow && "-mt-0.5 pb-2.5 ps-[8.75rem] lg:ps-[10.75rem]");
  // Most rows have no attachment: no loader for them, nor an empty chip row.
  // With the chips turned off, or in a compact density, only the code is left
  // (the paperclip stays).
  const mayHaveAttachments = email.hasAttachment || (email.attachments?.length ?? 0) > 0;
  if (showAttachmentChips && onOpenAttachment && mayHaveAttachments) {
    return <ListAttachmentChips email={email} load={loadAttachments} onOpen={onOpenAttachment} leading={leading} variant={variant} max={variant === "mountain-view" ? 3 : 2} className={className} />;
  }
  return leading ? <div className={cn("flex", className)}>{leading}</div> : null;
}

/**
 * The strip the sender avatar sits in, from the row's leading edge to the
 * text and over the row's full height. A click anywhere in it ticks the row
 * instead of opening it, so a slightly missed avatar doesn't open the mail
 * (#1381). It is for pointers only: the avatar inside stays the checkbox
 * keyboards and screen readers use.
 */
function AvatarGutter({
  onToggle,
  children,
}: {
  onToggle: (e: React.MouseEvent) => void;
  children: React.ReactNode;
}) {
  return (
    <div
      data-select-gutter=""
      onClick={(e) => {
        e.stopPropagation();
        onToggle(e);
      }}
      // Two quick clicks tick and untick; they must not open the message too.
      onDoubleClick={(e) => e.stopPropagation()}
      // Hovering the strip shows the avatar's check, as hovering the avatar does.
      className="group/select -ms-3 flex flex-shrink-0 cursor-pointer items-center self-stretch ps-3"
      style={{
        marginBlock: 'calc(var(--density-item-py) * -1)',
        paddingBlock: 'var(--density-item-py)',
        marginInlineEnd: 'calc(var(--density-item-gap) * -1)',
        paddingInlineEnd: 'var(--density-item-gap)',
      }}
    >
      {children}
    </div>
  );
}

/**
 * Mountain View's leading controls: a checkbox and a star, both always
 * visible and both acting on the row without opening it. They take the slot
 * the default layout gives to the sender avatar. The checkbox reaches from
 * the row's leading edge over its full height, as in Gmail (#1381).
 */
function MvRowLead({
  checked,
  onToggleChecked,
  starred,
  onToggleStar,
  selectLabel,
  starLabel,
}: {
  checked: boolean;
  onToggleChecked: (e: React.MouseEvent) => void;
  starred: boolean;
  onToggleStar?: () => void;
  selectLabel: string;
  starLabel: string;
}) {
  return (
    <div className="flex flex-shrink-0 items-start self-stretch">
      {/* The whole strip from the row's edge ticks the row (#1381); the box inside is the control. */}
      <span
        data-select-strip=""
        onClick={onToggleChecked}
        onDoubleClick={(e) => e.stopPropagation()}
        className="-ms-3 flex h-[var(--list-item-height)] cursor-pointer items-center self-start ps-3 pe-1.5"
      >
        <Checkbox
          checked={checked}
          aria-label={selectLabel}
          onClick={(e) => { e.stopPropagation(); onToggleChecked(e); }}
          onDoubleClick={(e) => e.stopPropagation()}
        />
      </span>
      {onToggleStar && (
        <span className="flex h-[var(--list-item-height)] items-center">
          <IconButton
            label={starLabel}
            pressed={starred}
            tone="muted"
            onClick={(e) => {
              e.stopPropagation();
              onToggleStar();
            }}
          >
            <Star className="xs-ic" data-tone={starred ? "warn" : undefined} data-fill={starred ? "" : undefined} aria-hidden="true" />
          </IconButton>
        </span>
      )}
    </div>
  );
}

function MvMobileStar({
  starred,
  onToggle,
  label,
}: {
  starred: boolean;
  onToggle?: () => void;
  label: string;
}) {
  return (
    <IconButton
      label={label}
      pressed={starred}
      tone="muted"
      size="icon"
      disabled={!onToggle}
      onClick={(event) => {
        event.stopPropagation();
        onToggle?.();
      }}
    >
      <Star className="xs-ic" data-tone={starred ? "warn" : undefined} data-fill={starred ? "" : undefined} aria-hidden="true" />
    </IconButton>
  );
}

/** A status glyph of a row (pinned, starred, replied ...): the library icon in a tone, named for screen readers. */
function StatusIcon({ icon: Icon, label, tone = "muted", filled }: { icon: AppIcon; label: string; tone?: "muted" | "primary" | "warn"; filled?: boolean }) {
  return (
    <>
      <Icon className="xs-ic" data-size="xs" data-tone={tone} data-fill={filled ? "" : undefined} aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </>
  );
}

/** The account a row came from, as a dot in the account's colour (data) with its name for screen readers. */
function AccountSwatch({ color, description }: { color: string; description?: string }) {
  return (
    <span className="xs-row-swatch" style={{ '--xs-swatch': color } as React.CSSProperties} title={description}>
      <span className="sr-only">{description}</span>
    </span>
  );
}

/** The scheduled-send time in place of the date. */
function ScheduledBadge({ label, narrow }: { label: string; narrow?: boolean }) {
  return (
    <Badge variant="info" className={cn("max-w-[11rem] shrink-0 truncate", narrow && "max-w-28")} title={label}>
      <CalendarClock className="xs-ic" aria-hidden="true" />
      <span className="truncate">{label}</span>
    </Badge>
  );
}

/** The decorative reveal behind a swiped row, on the physically exposed edge. */
function SwipeReveal({ action, side, willCommit }: { action: Exclude<SwipeAction, 'none'>; side: 'left' | 'right' | null; willCommit: boolean }) {
  const Icon = SWIPE_ACTION_ICON[action];
  // The edge follows the (physical) translate direction, not the text
  // direction, so force LTR to keep justify-start/-end physical.
  return (
    <div aria-hidden dir="ltr" className={cn('xs-row-swipe', side === 'right' ? 'justify-start' : 'justify-end')} data-action={action} data-commit={willCommit ? '' : undefined}>
      <Icon className="xs-ic" />
    </div>
  );
}

/** For pointers that can't hover or right-click (MO-18); keyboards use Shift+F10 on the row. */
function RowMoreButton({ label, onOpen }: { label: string; onOpen: (e: React.MouseEvent) => void }) {
  return (
    <div role="gridcell" className="absolute end-2 top-1/2 z-20 -translate-y-1/2">
      <IconButton
        data-row-actions=""
        label={label}
        size="icon"
        tone="muted"
        className="xs-row-more"
        onClick={(e) => { e.stopPropagation(); onOpen(e); }}
      >
        <MoreHorizontal className="xs-ic" aria-hidden="true" />
      </IconButton>
    </div>
  );
}

/** The tick box of the densities without an avatar, while something is ticked. */
function RowSelectBox({ checked, label, onToggle, stacked }: { checked: boolean; label: string; onToggle: (e: React.MouseEvent) => void; stacked: boolean }) {
  return (
    <span className={cn("flex flex-shrink-0 p-3 lg:p-1", stacked && "mt-2")}>
      <Checkbox checked={checked} aria-label={label} onClick={(e) => { e.stopPropagation(); onToggle(e); }} />
    </span>
  );
}

/** Unfolds a conversation in the list (its messages under it). */
function ExpandToggle({ expanded, loading, label, onToggle, bare }: { expanded: boolean; loading: boolean; label: string; onToggle: () => void; bare?: boolean }) {
  const Icon = expanded ? ChevronDown : ChevronRight;
  return (
    <IconButton
      data-expand-toggle=""
      data-bare={bare ? "" : undefined}
      className="xs-row-expand"
      label={label}
      title=""
      aria-expanded={expanded}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
    >
      {loading ? <Spinner size="sm" tone="current" /> : <Icon className="xs-ic" aria-hidden="true" />}
    </IconButton>
  );
}

/** The time a row shows (received, or Mountain View's short form). */
function RowTime({ children, className }: { children: React.ReactNode; className?: string }) {
  return <span className={cn("xs-row-time", className)}>{children}</span>;
}

/** The high/low priority mark of a received message (#1809); nothing for normal. */
function PriorityMark({ priority, label }: { priority: MessagePriority; label: string }) {
  if (priority === 'high') {
    return (
      <>
        <span aria-hidden="true" data-priority-mark="high" className="xs-row-mark">!</span>
        <span className="sr-only">{label}</span>
      </>
    );
  }
  if (priority === 'low') return <StatusIcon icon={ArrowDown} label={label} />;
  return null;
}

/** The priority a conversation row shows: high if any message is, else the latest message's. */
export function threadPriority(emails: readonly Email[], latest: Email): MessagePriority {
  if (emails.some((email) => emailPriority(email) === 'high')) return 'high';
  return emailPriority(latest) === 'low' ? 'low' : 'normal';
}

function priorityLabel(priority: MessagePriority, tStatus: (key: string) => string): string | false {
  return priority === 'high' ? tStatus('high_importance') : priority === 'low' ? tStatus('low_importance') : false;
}

function describeAccount(label: string | undefined, account: AccountEntry | undefined): string | undefined {
  const address = account?.email || account?.username;
  if (!label) return address;
  if (!address || address.toLowerCase() === label.toLowerCase()) return label;
  return `${label}, ${address}`;
}

/**
 * Small chip showing the originating folder of a message, rendered in the
 * aggregate "All …" views (All Mail / unified / cross-account) where rows come
 * from different folders. `email.sourceFolder` is stamped at fetch time.
 */
function SourceFolderTag({ name: serverName, role, tight }: { name: string; role?: string; tight?: boolean }) {
  // The sidebar's name for the folder: "Sent", not the server's "Sent Items".
  const tSidebar = useRowTranslators()!.sidebar;
  const name = localizeMailboxName(role, serverName, (key) => tSidebar(`mailboxes.${key}`));
  return (
    <Badge variant="outline" className={cn("shrink-0 truncate", tight ? "max-w-[4.5rem]" : "max-w-[8rem]")} title={name}>
      <Folder className="xs-ic" aria-hidden="true" />
      <span className="truncate">{name}</span>
    </Badge>
  );
}

/**
 * Whether rows show their folder chip: in the aggregate "All …" views, and in
 * search results that span every folder rather than the one picked in the
 * search panel (#1172). Rows of a single-folder list carry no sourceFolder.
 *
 * Such a row never subscribes to the view state: starting a search flips it
 * while the old list is still on screen, and every row re-rendered for a chip
 * it has nothing to put in.
 */
function useShowSourceFolder(sourceFolder: string | undefined): boolean {
  return useEmailStore((state) => !!sourceFolder && (state.isUnifiedView || isUnscopedSearchActive(state)));
}

/**
 * How many messages a collapsed thread stands for.
 *
 * Built from the tag lozenge so it lines up with the tags it sits next to: the
 * same shape, and the same group spacing.
 */
function ThreadCountPill({ count, hasUnread, title }: { count: number; hasUnread: boolean; title: string }) {
  return (
    <Badge variant={hasUnread ? "info" : "secondary"} className="shrink-0" title={title} data-thread-count="">
      <MessageSquare className="xs-ic" aria-hidden="true" />
      <span aria-hidden="true">{count}</span>
      <span className="sr-only">{title}</span>
    </Badge>
  );
}

interface ThreadListItemProps {
  thread: ThreadGroup;
  isExpanded: boolean;
  /** emailKeyFor of the open message: ids repeat across accounts. */
  selectedEmailKey?: string;
  isLoading?: boolean;
  expandedEmails?: Email[];
  onToggleExpand: () => void;
  onCollapseAllThreads?: () => void;
  onEmailSelect: (email: Email) => void;
  /** The row was ticked or unticked by hand: Mountain View's cursor moves there (#1701). */
  onTick?: (email: Email) => void;
  onEmailDoubleClick?: (email: Email) => void;
  /** A mouse was pressed on the row: the click that follows will open it. */
  onPrefetch?: (email: Email) => void;
  /** A conversation row adds its thread key: its read and unread entries cover the conversation. */
  onContextMenu?: (e: React.MouseEvent, email: Email, conversationKey?: string) => void;
  onOpenConversation?: (thread: ThreadGroup) => void;
  /** The reading pane shows the conversation: the row opens it there and never unfolds. */
  conversationInReader?: boolean;
  onToggleStar?: (email: Email) => void;
  /** A conversation row passes all of its messages: the change covers them all (#1683). */
  onMarkAsRead?: (email: Email, read: boolean, conversation?: Email[]) => void;
  onDelete?: (email: Email) => void;
  onArchive?: (email: Email) => void;
  onSetTag?: (emailId: string, tagId: string | null, emailKey?: string, conversation?: Email[]) => void;
  onMarkAsSpam?: (email: Email) => void;
  onUndoSpam?: (email: Email) => void;
  onOpenAttachment?: (email: Email, attachment: Attachment) => void;
  loadAttachments?: LoadListAttachments;
  /** The folder the row is listed in (see useRowFolder); a row on its own reads the store. */
  listFolder?: ListFolder;
  /** A reply in this conversation is saved as a draft: a red "Draft" before the subject (#1798). */
  hasReplyDraft?: boolean;
}

interface SingleEmailItemProps {
  email: Email;
  selected: boolean;
  onClick: () => void;
  onTick?: () => void;
  onDoubleClick?: () => void;
  onPrefetch?: () => void;
  onContextMenu?: (e: React.MouseEvent, email: Email) => void;
  /** Given by a conversation row; a row of its own reads the setting. */
  showPreview?: boolean;
  rowTint: string | null;
  onToggleStar?: () => void;
  onMarkAsRead?: (read: boolean) => void;
  onDelete?: () => void;
  onArchive?: () => void;
  onSetTag?: (tagId: string | null) => void;
  onMarkAsSpam?: () => void;
  onUndoSpam?: () => void;
  onOpenAttachment?: (attachment: Attachment) => void;
  loadAttachments?: LoadListAttachments;
  listFolder?: ListFolder;
  hasReplyDraft?: boolean;
}

/** The red "Draft" of a row whose conversation has a reply saved as a draft (#1798). */
function DraftMarker({ label }: { label: string }) {
  return <Text tone="bad" weight="medium" className="shrink-0" data-testid="row-reply-draft">{label}</Text>;
}

// Visual + behaviour metadata for each mobile swipe action. Keyed by the
// SwipeAction values that map to a row callback ('none' is handled inline).
// (The reveal's colour per action is the library's: .xs-row-swipe[data-action].)
const SWIPE_ACTION_ICON: Record<Exclude<SwipeAction, 'none'>, AppIcon> = {
  archive: Archive,
  delete: Trash2,
  markRead: MailOpen,
  star: Star,
  spam: ShieldAlert,
};

const SingleEmailItem = React.forwardRef<HTMLDivElement, SingleEmailItemProps>(
  function SingleEmailItem({ email, selected, onClick, onTick, onDoubleClick, onPrefetch, onContextMenu, showPreview: showPreviewProp, rowTint, onToggleStar, onMarkAsRead, onDelete, onArchive, onSetTag, onMarkAsSpam, onUndoSpam, onOpenAttachment, loadAttachments, listFolder, hasReplyDraft = false }, ref) {
    const { viewer: t, batch: tBatch, hover: tHover, list: tStatus } = useRowTranslators()!;
    const tUnknown = t('unknown_sender');
    const tNoSubject = t('no_subject');
    // One subscription for the row's settings instead of one per setting: a
    // list draws fourteen or so of these rows at a time.
    const {
      showPreview: showPreviewSetting, showTagChips, tintListRowsByTag, tintListRowsByAccount, density, timeFormat, showAvatarsInJunk,
      interfaceLayout, announceRowPreview, showRowActionButton, swipeRightAction, swipeLeftAction,
    } = useSettingsStore(useShallow((state) => ({
      showPreview: state.showPreview,
      showTagChips: state.showTagChips,
      tintListRowsByTag: state.tintListRowsByTag,
      tintListRowsByAccount: state.tintListRowsByAccount,
      density: state.density,
      timeFormat: state.timeFormat,
      showAvatarsInJunk: state.showAvatarsInJunk,
      interfaceLayout: state.interfaceLayout,
      announceRowPreview: state.announceRowPreview,
      showRowActionButton: state.showRowActionButton,
      swipeRightAction: state.swipeRightAction,
      swipeLeftAction: state.swipeLeftAction,
    })));
    const showPreview = showPreviewProp ?? showPreviewSetting;
    const isUnread = !email.keywords?.$seen;
    const isStarred = email.keywords?.$flagged;
    const isPinned = email.keywords?.['$pinned'] === true;
    const isAnswered = email.keywords?.$answered;
    const isForwarded = email.keywords?.$forwarded;
    const showPaperclip = useListHasAttachment(email, loadAttachments);
    const priority = emailPriority(email);
    // The role, not the folder list: the list is a new array on every
    // count update, and subscribing to it re-rendered every row for each.
    const { mailboxId: selectedMailbox, role: currentMailboxRole } = useRowFolder(listFolder);
    // Whether this row is ticked and whether anything is, not the selection
    // itself: a new selection (each tick, every folder switch) would draw
    // every row on screen again.
    const { isChecked, selecting, toggleEmailSelection, selectRangeEmails, isUnifiedView } = useEmailStore(useShallow((state) => ({
      isChecked: state.selectedEmailKeys.has(emailKeyFor(email)),
      selecting: state.selectedEmailKeys.size > 0,
      toggleEmailSelection: state.toggleEmailSelection,
      selectRangeEmails: state.selectRangeEmails,
      isUnifiedView: state.isUnifiedView,
    })));
    // In Sent/Drafts folders, show recipient instead of sender (which is always
    // "me"). In aggregate role-views the selected mailbox is virtual → fall back
    // to the unified role so junk-contextual UI and avatar hiding work.
    const showRecipient = currentMailboxRole === 'sent' || currentMailboxRole === 'drafts';
    // A plugin may show another sender than From (onSenderResolve, #633).
    const pluginSender = usePluginSender(showRecipient ? null : email);
    const sender = showRecipient ? (email.to?.[0] ?? email.from?.[0]) : (pluginSender ?? email.from?.[0]);
    // Every row's checkbox says which message it picks (not "Select emails").
    const selectRowLabel = tBatch('select_row', {
      sender: sender?.name || sender?.email || '',
      subject: email.subject || t('no_subject'),
    });
    const formatAddress = useOwnDomainAddress();
    const tagScope = useEmailTagScope(email);
    const { sortTagIds, tagColor } = useKeywordFormat(tagScope);
    // Only a row with tags or a folder chip follows the list's width class.
    const { variant: tagVariant, placement: tagPlacement, tight: senderLineTight } = useRowTagDisplay((showTagChips && getEmailTagIds(email.keywords).length > 0) || !!email.sourceFolder);
    // The tint replaces the dot, and the dot can be switched off on its own (#912).
    const showAccountDot = useShowAccountDot(tintListRowsByAccount);
    const hideJunkAvatarImages = currentMailboxRole === 'junk' && !showAvatarsInJunk;
    const senderWarning = useSenderWarning(showRecipient ? undefined : email);
    // A brand logo vouches for From's domain, not for a sender a plugin shows.
    const brandDomain = useBrandDomain(showRecipient || pluginSender ? undefined : email);
    // Show the originating folder in the aggregate "All …" views.
    const showSourceFolder = useShowSourceFolder(email.sourceFolder);
    const getAccountById = useAccountStore((state) => state.getAccountById);
    const account = email.accountId ? getAccountById(email.accountId) : undefined;
    const accountColor = account?.avatarColor;
    const accountDescription = describeAccount(email.accountLabel, account);
    const isMobile = useUIStore((state) => state.isMobile);
    const swipeRows = useSwipeRows();
    // One line per row where the list has the full width; stacked on phones.
    const { oneLine: oneLineRow, columns } = useListRowShape();
    // Mountain View leads its rows with a checkbox and a clickable star
    // instead of an avatar, and marks unread with weight alone. Only the
    // one-line layout is shaped that way, so the two conditions travel
    // together.
    const mvRow = interfaceLayout === 'mountain-view' && oneLineRow;
    const mvMobileRow = interfaceLayout === 'mountain-view' && isMobile;
    const trimmedPreview = cleanPreview(email.preview);
    const inlinePreview = showPreview && trimmedPreview ? ` ${trimmedPreview}` : '';
    // Search hits carry server snippets with the matched terms marked; they
    // replace the plain subject / preview so the user sees why a mail matched.
    const subjectSnippet = email.searchSnippet?.subject ?? null;
    const previewSnippet = showPreview ? (email.searchSnippet?.preview ?? null) : null;
    const scheduledSendLabel = email.isScheduled && email.scheduledSendAt
      ? formatScheduledSendAt(email.scheduledSendAt, timeFormat)
      : null;

    const tagIds = sortTagIds(getEmailTagIds(email.keywords));
    // The account tint stands in for the per-account dot, so it outranks the
    // tag tint - the tag still shows its own colour on its chip.
    //
    // `accountId` only resolves to a local account for personal entries; shared
    // ones carry the JMAP owner id, which no AccountEntry matches. Falling back
    // to the reaching client and then to a colour derived from the label means
    // every row that knows which account it came from gets tinted, instead of
    // silently staying blank.
    const accountTintSource = accountColor
      ?? (email.sourceClientAccountId ? getAccountById(email.sourceClientAccountId)?.avatarColor : undefined)
      ?? (email.accountLabel ? generateAvatarColor(email.accountLabel) : undefined);
    const accountRowTint = (tintListRowsByAccount && isUnifiedView && accountTintSource)
      ? (KEYWORD_PALETTE[accountTintKey(accountTintSource)]?.rowTint ?? null)
      : null;
    const resolvedRowTint = accountRowTint
      ?? (!tintListRowsByTag ? null : (rowTint ?? (tagIds[0] ? tagColor(tagIds[0]).rowTint : null)));

    const { dragHandlers, isDragging } = useEmailDrag({
      email,
      sourceMailboxId: selectedMailbox,
    });

    const [hoverActionsArmed, armHoverActions] = useArmOnPointerOver(emailKeyFor(email));
    const { onTouchStart, onTouchEnd, onTouchMove, onTouchCancel, isPressed } = useLongPress(
      useCallback((pos) => {
        onContextMenu?.(
          { preventDefault: () => {}, stopPropagation: () => {}, clientX: pos.clientX, clientY: pos.clientY } as React.MouseEvent,
          email
        );
      }, [onContextMenu, email]),
      isMobile
    );
    const longPressHandlers = { onTouchStart, onTouchEnd, onTouchMove, onTouchCancel };

    // Mobile swipe actions (Gmail-style): drag a row left/right to fire the
    // configured action. Desktop keeps hover actions + context menu.
    const runSwipeAction = useCallback((action: SwipeAction) => {
      switch (action) {
        case 'archive': onArchive?.(); break;
        case 'delete': onDelete?.(); break;
        case 'markRead': onMarkAsRead?.(isUnread); break; // unread -> read, read -> unread
        case 'star': onToggleStar?.(); break;
        case 'spam': onMarkAsSpam?.(); break;
        default: break;
      }
    }, [onArchive, onDelete, onMarkAsRead, onToggleStar, onMarkAsSpam, isUnread]);
    const isActionable = (action: SwipeAction): boolean => {
      switch (action) {
        case 'archive': return !!onArchive;
        case 'delete': return !!onDelete;
        case 'markRead': return !!onMarkAsRead;
        case 'star': return !!onToggleStar;
        case 'spam': return !!onMarkAsSpam;
        default: return false;
      }
    };
    const hasRight = isActionable(swipeRightAction);
    const hasLeft = isActionable(swipeLeftAction);
    const swipeEnabled = swipeRows && (hasLeft || hasRight);
    const { swipeHandlers, offsetX, side: swipeSide, willCommit, consumeTap } = useSwipeActions({
      enabled: swipeEnabled,
      hasLeft,
      hasRight,
      onCommit: (s) => runSwipeAction(s === 'right' ? swipeRightAction : swipeLeftAction),
    });
    const swipeActiveAction = swipeSide === 'right' ? swipeRightAction : swipeSide === 'left' ? swipeLeftAction : 'none';
    const touchHandlers = swipeEnabled
      ? {
          onTouchStart: (e: React.TouchEvent) => { longPressHandlers.onTouchStart(e); swipeHandlers.onTouchStart(e); },
          onTouchMove: (e: React.TouchEvent) => { longPressHandlers.onTouchMove(e); swipeHandlers.onTouchMove(e); },
          onTouchEnd: (e: React.TouchEvent) => { longPressHandlers.onTouchEnd(e); swipeHandlers.onTouchEnd(); },
          onTouchCancel: () => { longPressHandlers.onTouchCancel(); swipeHandlers.onTouchCancel(); },
        }
      : longPressHandlers;

    const handleCheckboxClick = (e: React.MouseEvent) => {
      e.stopPropagation();
      if (e.shiftKey) {
        selectRangeEmails(email);
      } else {
        toggleEmailSelection(email);
      }
      onTick?.();
    };

    const handleContextMenu = (e: React.MouseEvent) => {
      onContextMenu?.(e, email);
    };

    // The row's name for screen readers, in the order people scan a row.
    const a11yLabel = rowLabel([
      isUnread && t('unread'),
      priorityLabel(priority, tStatus),
      sender?.name || (sender?.email && formatAddress(sender.email)) || tUnknown,
      hasReplyDraft && tStatus('draft'),
      email.subject || tNoSubject,
      formatDate(emailListDate(email)),
      isPinned && tStatus('pinned'),
      isStarred && tStatus('starred'),
      isAnswered && tStatus('replied'),
      isForwarded && tStatus('forwarded'),
      showPaperclip && tStatus('has_attachment'),
      announceRowPreview && trimmedPreview,
    ]);

    // Once something is ticked, the whole row is the checkbox, as in phone
    // mail apps (#1014). Mountain View on the desktop opens the message and
    // keeps the ticks instead, as Gmail does (#1231).
    const togglesOnClick = selecting && !mvRow;

    const handleClick = (e: React.MouseEvent) => {
      if (swipeEnabled && consumeTap()) { return; }
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        toggleEmailSelection(email);
        onTick?.();
      } else if (e.shiftKey) {
        e.preventDefault();
        selectRangeEmails(email);
        onTick?.();
      } else if (togglesOnClick) {
        toggleEmailSelection(email);
        onTick?.();
      } else {
        // Mountain View keeps the ticked rows while a message is read, as
        // Gmail does, so selecting can carry on afterwards. (#1231)
        onClick();
      }
    };

    return (
      <ListRow
        ref={ref}
        layout="free"
        rowRole="row"
        unread={isUnread}
        checked={isChecked}
        pressed={isPressed}
        dragging={isDragging}
        readFill={mvRow && !resolvedRowTint}
        data-tinted={resolvedRowTint ? "" : undefined}
        {...dragHandlers}
        {...touchHandlers}
        data-testid="email-list-item"
        onPointerOver={armHoverActions}
        // The row itself takes focus on click and from the keyboard; its actions
        // come from Shift+F10 there, so only a control inside it arms them.
        onFocus={(e) => { if (e.target !== e.currentTarget) armHoverActions(); }}
        onPointerDown={(e) => { if (onPrefetch && isMousePressOnRow(e)) onPrefetch(); }}
        data-email-id={email.id}
        data-subject={email.subject || ''}
        data-unread={isUnread ? 'true' : 'false'}
        data-starred={email.keywords?.$flagged ? 'true' : 'false'}
        data-mv-mobile-row={mvMobileRow ? "" : undefined}
        {...rowA11yProps({
          rowKey: emailKeyFor(email),
          label: a11yLabel,
          selected,
          checked: isChecked,
          selectionMode: selecting,
          onToggleCheck: () => { toggleEmailSelection(email); onTick?.(); },
          onOpenMenu: onContextMenu ? handleContextMenu : undefined,
        })}
        // The tint is data: a colour the user gave the tag or account (KEYWORD_PALETTE).
        className={cn("@container/mail-row group select-none", resolvedRowTint)}
        onClick={handleClick}
        onDoubleClick={(e) => {
          if (e.ctrlKey || e.metaKey || e.shiftKey) return;
          if (!onDoubleClick || togglesOnClick) return;
          e.preventDefault();
          onDoubleClick();
        }}
        onContextMenu={handleContextMenu}
        data-menu-row=""
        style={{ minHeight: oneLineRow ? undefined : 'var(--list-item-height)', touchAction: swipeEnabled ? 'pan-y' : undefined }}
      >
        {showRowActionButton && onContextMenu && (
          <RowMoreButton label={tStatus('row_actions')} onOpen={handleContextMenu} />
        )}
        {swipeEnabled && swipeActiveAction !== 'none' && (
          <SwipeReveal action={swipeActiveAction} side={swipeSide} willCommit={willCommit} />
        )}
        <div
          role="gridcell"
          data-row-text=""
          data-dot-gutter={!mvRow && !densityShowsAvatar(density) ? '' : undefined}
          className={cn('px-3', showRowActionButton && onContextMenu && 'pe-12', oneLineRow ? 'flex items-center' : 'flex items-start', mvRow && 'min-h-[var(--list-item-height)]', swipeEnabled && 'xs-row-slide')}
          data-moving={swipeEnabled && offsetX !== 0 ? '' : undefined}
          style={{ gap: 'var(--density-item-gap)', paddingBlock: mvRow ? undefined : 'var(--density-item-py)', transform: swipeEnabled && offsetX ? `translateX(${offsetX}px)` : undefined }}
        >
          {/* Checkbox - only for the densities without an avatar while in selection mode */}
          {!mvRow && !densityShowsAvatar(density) && selecting && (
            <RowSelectBox checked={isChecked} label={selectRowLabel} onToggle={handleCheckboxClick} stacked={!oneLineRow} />
          )}

          {mvRow && (
            <MvRowLead
              checked={isChecked}
              onToggleChecked={handleCheckboxClick}
              starred={!!isStarred}
              onToggleStar={onToggleStar}
              selectLabel={selectRowLabel}
              starLabel={tHover('star')}
            />
          )}

          {!mvRow && densityShowsAvatar(density) && (
            <AvatarGutter onToggle={handleCheckboxClick}>
              <div className="relative flex flex-shrink-0">
                <SelectableAvatar
                  // Its image state is about the sender: a row that shows another message (useRowSlots) starts it afresh.
                  key={`${sender?.email ?? ''}|${sender?.name ?? ''}`}
                  name={sender?.name}
                  email={sender?.email}
                  size={oneLineRow ? "sm" : "md"}
                  disableImages={hideJunkAvatarImages}
                  senderWarning={senderWarning}
                  brandDomain={brandDomain}
                  checked={isChecked}
                  onToggle={handleCheckboxClick}
                  selectLabel={selectRowLabel}
                />
                {isUnread && <UnreadDot besideAvatar />}
              </div>
            </AvatarGutter>
          )}

          {isUnread && !mvRow && !densityShowsAvatar(density) && (
            <UnreadDot besideAvatar={false} />
          )}

          <div className="flex-1 min-w-0">
            {oneLineRow ? (
              <>
              <div className={cn("flex items-center justify-between gap-3", mvRow && "min-h-[var(--list-item-height)]")}>
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  {/* In columns the dot sits inside the From cell, so a row
                      with it starts its columns where the header does. */}
                  {!columns && isUnifiedView && email.accountId && accountColor && showAccountDot && (
                    <AccountSwatch color={accountColor} description={accountDescription} />
                  )}
                  <span dir={columns ? undefined : "auto"} className={cn(
                    columns ? cn(LIST_COLUMN_CLASS.from, 'flex items-center gap-2') : 'xs-row-from w-32 min-w-0 shrink truncate lg:w-40'
                  )}>
                    {columns ? (
                      <>
                        {/* Where a conversation row has its chevron. */}
                        <span aria-hidden="true" className="w-3.5 shrink-0" />
                        {isUnifiedView && email.accountId && accountColor && showAccountDot && (
                          <AccountSwatch color={accountColor} description={accountDescription} />
                        )}
                        <span dir="auto" className="xs-row-from min-w-0 truncate">
                          {sender?.name || (sender?.email && formatAddress(sender.email)) || tUnknown}
                        </span>
                      </>
                    ) : (sender?.name || (sender?.email && formatAddress(sender.email)) || tUnknown)}
                  </span>
                  <div className={cn("flex min-w-0 flex-1 items-center overflow-hidden", mvRow ? "gap-0" : "gap-2")}>
                    {showTagChips && tagIds.length > 0 && (
                      <span className={cn(ROW_TAG_GROUP_CLASS, mvRow && "me-2")}>
                        {tagIds.map((id) => (
                          <TagBadge key={id} tagId={id} variant={tagVariant} scope={tagScope} />
                        ))}
                      </span>
                    )}
                    {hasReplyDraft && <DraftMarker label={tStatus('draft')} />}
                    <span dir="auto" className="xs-row-subj min-w-0 truncate">
                      <bdi>{subjectSnippet ? <SearchSnippetText snippet={subjectSnippet} /> : (email.subject || tNoSubject)}</bdi>
                    </span>
                    <PluginRowBadges key={emailKeyFor(email)} email={email} className={mvRow ? "ms-2" : undefined} />
                    <TeamRowBadges email={email} />
                    {(previewSnippet || inlinePreview) && (
                      <span dir="auto" className="xs-row-snip min-w-0 flex-1 shrink-[9999] truncate">
                        {/* Gmail runs the snippet on from the subject after a dash. */}
                        {mvRow && '\u00a0-\u00a0'}
                        {previewSnippet ? <> <SearchSnippetText snippet={previewSnippet} /></> : (mvRow ? trimmedPreview : inlinePreview)}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <PriorityMark priority={priority} label={priorityLabel(priority, tStatus) || ''} />
                  {isPinned && <StatusIcon icon={Pin} label={tStatus('pinned')} tone="primary" />}
                  {isStarred && !mvRow && <StatusIcon icon={Star} label={tStatus('starred')} tone="warn" filled />}
                  {isAnswered && !isForwarded && !mvRow && <StatusIcon icon={Reply} label={tStatus('replied')} />}
                  {isForwarded && !isAnswered && !mvRow && <StatusIcon icon={Forward} label={tStatus('forwarded')} />}
                  {isAnswered && isForwarded && !mvRow && (
                    <>
                      <StatusIcon icon={Reply} label={tStatus('replied')} />
                      <StatusIcon icon={Forward} label={tStatus('forwarded')} />
                    </>
                  )}
                  {showPaperclip && <StatusIcon icon={Paperclip} label={tStatus('has_attachment')} />}
                  {showSourceFolder && <SourceFolderTag name={email.sourceFolder!} role={email.sourceFolderRole} tight={senderLineTight} />}
                  {scheduledSendLabel ? (
                    <ScheduledBadge label={scheduledSendLabel} narrow={columns} />
                  ) : (
                    <RowTime className={columns ? LIST_COLUMN_CLASS.date : undefined}>
                      {formatDate(emailListDate(email), mvRow ? { listStyle: 'mountain-view' } : undefined)}
                    </RowTime>
                  )}
                  {columns && <SizeCell bytes={email.size} />}
                </div>
              </div>
              {mvRow && (
                <RowChips key={emailKeyFor(email)} email={email} loadAttachments={loadAttachments} onOpenAttachment={onOpenAttachment} mvRow />
              )}
              </>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    {isUnifiedView && email.accountId && accountColor && showAccountDot && (
                      <AccountSwatch color={accountColor} description={accountDescription} />
                    )}
                    <span dir="auto" className="xs-row-from flex-1 min-w-0 truncate">
                      {sender?.name || (sender?.email && formatAddress(sender.email)) || tUnknown}
                    </span>
                    {showTagChips && tagPlacement === 'sender' && tagIds.length > 0 && (
                      <span className={ROW_TAG_GROUP_CLASS}>
                        {tagIds.map((id) => (
                          <TagBadge key={id} tagId={id} variant={senderLineTight && (showSourceFolder || tagIds.length > 1) ? 'dot' : tagVariant} scope={tagScope} />
                        ))}
                      </span>
                  )}
                    <div className="flex shrink-0 items-center gap-1.5">
                      <PriorityMark priority={priority} label={priorityLabel(priority, tStatus) || ''} />
                      {isPinned && (
                        <StatusIcon icon={Pin} label={tStatus('pinned')} tone="primary" />
                      )}
                      {isStarred && !mvMobileRow && (
                        <StatusIcon icon={Star} label={tStatus('starred')} tone="warn" filled />
                      )}
                      {isAnswered && !isForwarded && (
                        <StatusIcon icon={Reply} label={tStatus('replied')} />
                      )}
                      {isForwarded && !isAnswered && (
                        <StatusIcon icon={Forward} label={tStatus('forwarded')} />
                      )}
                      {isAnswered && isForwarded && (
                        <>
                          <StatusIcon icon={Reply} label={tStatus('replied')} />
                          <StatusIcon icon={Forward} label={tStatus('forwarded')} />
                        </>
                      )}
                      {showPaperclip && (
                        <StatusIcon icon={Paperclip} label={tStatus('has_attachment')} />
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    {showSourceFolder && <SourceFolderTag name={email.sourceFolder!} role={email.sourceFolderRole} tight={senderLineTight} />}
                    {scheduledSendLabel ? (
                      <ScheduledBadge label={scheduledSendLabel} />
                    ) : (
                      <RowTime>
                        {formatDate(emailListDate(email))}
                      </RowTime>
                    )}
                    {mvMobileRow && !(showPreview && density !== 'extra-compact' && density !== 'compact') && (
                      <MvMobileStar
                        starred={!!isStarred}
                        onToggle={onToggleStar}
                        label={tHover('star')}
                      />
                    )}
                  </div>
                </div>

                <div className="mb-1 flex min-w-0 items-center gap-1.5">
                  {showTagChips && tagPlacement === 'subject' && tagIds.length > 0 && (
                      <span className={ROW_TAG_GROUP_CLASS}>
                        {tagIds.map((id) => (
                          <TagBadge key={id} tagId={id} variant={tagVariant} scope={tagScope} />
                        ))}
                      </span>
                  )}
                  {hasReplyDraft && <DraftMarker label={tStatus('draft')} />}
                  <span dir="auto" className="xs-row-subj flex-1 min-w-0 truncate">
                    <bdi>{subjectSnippet ? <SearchSnippetText snippet={subjectSnippet} /> : (email.subject || tNoSubject)}</bdi>
                  </span>
                  <PluginRowBadges key={emailKeyFor(email)} email={email} />
                  <TeamRowBadges email={email} />
                </div>

                {showPreview && density !== 'extra-compact' && density !== 'compact' && (
                  <div className={cn("flex min-w-0 items-center gap-1", !mvMobileRow && "contents")}>
                    <Text as="p" size="sm" tone="muted" dir="auto" className={mvMobileRow ? "line-clamp-1 min-w-0 flex-1" : density === 'comfortable' ? "line-clamp-2" : "line-clamp-1"}>
                      {previewSnippet ? <SearchSnippetText snippet={previewSnippet} /> : (trimmedPreview || t('no_preview_available'))}
                    </Text>
                    {mvMobileRow && (
                      <MvMobileStar
                        starred={!!isStarred}
                        onToggle={onToggleStar}
                        label={tHover('star')}
                      />
                    )}
                  </div>
                )}
                <RowChips key={emailKeyFor(email)} email={email} loadAttachments={loadAttachments} onOpenAttachment={onOpenAttachment} mountainView={mvMobileRow} />
              </>
            )}
          </div>
        </div>

        {/* Hover Quick Actions */}
        {hoverActionsArmed && !email.isScheduled && (
          // A cell of its own: a row holds cells, not buttons (SR-01).
          <div role="gridcell">
          <EmailHoverActions
            key={emailKeyFor(email)}
            email={email}
            tintClassName={resolvedRowTint ?? undefined}
            onToggleStar={onToggleStar}
            onMarkAsRead={onMarkAsRead}
            onDelete={onDelete}
            onArchive={onArchive}
            onSetTag={onSetTag}
            onMarkAsSpam={onMarkAsSpam}
            onUndoSpam={onUndoSpam}
            isInJunk={currentMailboxRole === 'junk'}
            spamApplicable={spamApplicableIn(currentMailboxRole)}
            mailboxRole={currentMailboxRole ?? null}
            pinToFirstLine={mvRow}
          />
          </div>
        )}
      </ListRow>
    );
  }
);

/**
 * A list row. A conversation of one message is that message's row, drawn by
 * SingleEmailItem alone: the conversation row's hooks (swipe, long press,
 * drag, tags, sender check, a dozen store subscriptions) ran for it too,
 * only to hand everything to SingleEmailItem, which works it out again.
 */
const ThreadListItemRow = React.forwardRef<HTMLDivElement, ThreadListItemProps>(
  function ThreadListItemRow(props, ref) {
    const { thread } = props;
    // A conversation row holds state about its conversation: it is built
    // afresh for another one (see useRowSlots).
    if (thread.emailCount !== 1) return <ConversationRow key={thread.threadKey} {...props} ref={ref} />;
    const { latestEmail } = thread;
    const { onEmailSelect, onTick, onEmailDoubleClick, onPrefetch, onToggleStar, onMarkAsRead, onDelete, onArchive, onSetTag, onMarkAsSpam, onUndoSpam, onOpenAttachment } = props;
    return (
      <SingleEmailItem
        ref={ref}
        email={latestEmail}
        selected={props.selectedEmailKey === emailKeyFor(latestEmail)}
        onClick={() => onEmailSelect(latestEmail)}
        onTick={onTick ? () => onTick(latestEmail) : undefined}
        onDoubleClick={onEmailDoubleClick ? () => onEmailDoubleClick(latestEmail) : undefined}
        onPrefetch={onPrefetch ? () => onPrefetch(latestEmail) : undefined}
        onContextMenu={props.onContextMenu}
        // SingleEmailItem tints the row the same way (account, then tag).
        rowTint={null}
        onToggleStar={onToggleStar ? () => onToggleStar(latestEmail) : undefined}
        onMarkAsRead={onMarkAsRead ? (read) => onMarkAsRead(latestEmail, read) : undefined}
        onDelete={onDelete ? () => onDelete(latestEmail) : undefined}
        onArchive={onArchive ? () => onArchive(latestEmail) : undefined}
        onSetTag={onSetTag ? (color) => onSetTag(latestEmail.id, color, emailKeyFor(latestEmail)) : undefined}
        onMarkAsSpam={onMarkAsSpam ? () => onMarkAsSpam(latestEmail) : undefined}
        onUndoSpam={onUndoSpam ? () => onUndoSpam(latestEmail) : undefined}
        onOpenAttachment={onOpenAttachment ? (a) => onOpenAttachment(latestEmail, a) : undefined}
        loadAttachments={props.loadAttachments}
        listFolder={props.listFolder}
        hasReplyDraft={props.hasReplyDraft}
      />
    );
  }
);

const ConversationRow = React.forwardRef<HTMLDivElement, ThreadListItemProps>(
  function ConversationRow({
    onOpenAttachment,
    loadAttachments,
    thread,
    isExpanded,
    selectedEmailKey,
    isLoading = false,
    expandedEmails,
    onToggleExpand,
    onCollapseAllThreads,
    onEmailSelect,
    onTick,
    onEmailDoubleClick,
    onPrefetch,
    onContextMenu,
    onOpenConversation,
    conversationInReader = false,
    onToggleStar,
    onMarkAsRead,
    onDelete,
    onArchive,
    onSetTag,
    onMarkAsSpam,
    onUndoSpam,
    listFolder,
    hasReplyDraft = false,
  }, ref) {
    const { threads: t, viewer: tEmailViewer, batch: tBatch, hover: tHover, list: tStatus } = useRowTranslators()!;
    const tNoSubject = tEmailViewer('no_subject');
    const showPreview = useSettingsStore((state) => state.showPreview);
    const showTagChips = useSettingsStore((state) => state.showTagChips);
    const density = useSettingsStore((state) => state.density);
    const timeFormat = useSettingsStore((state) => state.timeFormat);
    const showAvatarsInJunk = useSettingsStore((state) => state.showAvatarsInJunk);
    const interfaceLayout = useSettingsStore((state) => state.interfaceLayout);
    const isMobile = useUIStore((state) => state.isMobile);
    const swipeRows = useSwipeRows();
    const { latestEmail, participantNames, hasUnread, hasStarred, hasPinned, hasAnswered, hasForwarded, emailCount } = thread;
    // Only the latest email's parts are loaded; an older one with the flag keeps the paperclip.
    const latestHasAttachment = useListHasAttachment(latestEmail, loadAttachments);
    const hasAttachment = latestHasAttachment || thread.emails.some((e) => e !== latestEmail && e.hasAttachment);
    const priority = threadPriority(thread.emails, latestEmail);
    // One line per row where the list has the full width; stacked on phones.
    const { oneLine: oneLineRow, columns } = useListRowShape();
    // Mountain View leads its rows with a checkbox and a clickable star
    // instead of an avatar, and marks unread with weight alone. Only the
    // one-line layout is shaped that way, so the two conditions travel
    // together.
    const mvRow = interfaceLayout === 'mountain-view' && oneLineRow;
    const mvMobileRow = interfaceLayout === 'mountain-view' && isMobile;
    const trimmedPreview = cleanPreview(latestEmail.preview);
    const inlinePreview = showPreview && trimmedPreview ? ` ${trimmedPreview}` : '';
    // In a search the matched mail need not be the thread's latest one: show
    // the snippet of whichever email in the thread carries one.
    const threadSnippet = thread.emails.find((e) => e.searchSnippet)?.searchSnippet ?? latestEmail.searchSnippet;
    const subjectSnippet = threadSnippet?.subject ?? null;
    const previewSnippet = showPreview ? (threadSnippet?.preview ?? null) : null;
    const scheduledSendLabel = latestEmail.isScheduled && latestEmail.scheduledSendAt
      ? formatScheduledSendAt(latestEmail.scheduledSendAt, timeFormat)
      : null;

    // The role, not the folder list: the list is a new array on every
    // count update, and subscribing to it re-rendered every row for each.
    const { mailboxId: selectedMailbox, role: currentMailboxRole } = useRowFolder(listFolder);
    // See SingleEmailItem: what the selection means for this row, not the selection.
    const { isChecked, selecting, toggleEmailSelection, selectRangeEmails, isUnifiedView } = useEmailStore(useShallow((state) => ({
      isChecked: thread.emails.some((e) => state.selectedEmailKeys.has(emailKeyFor(e))),
      selecting: state.selectedEmailKeys.size > 0,
      toggleEmailSelection: state.toggleEmailSelection,
      selectRangeEmails: state.selectRangeEmails,
      isUnifiedView: state.isUnifiedView,
    })));
    const showSourceFolder = useShowSourceFolder(latestEmail.sourceFolder);
    const getAccountById = useAccountStore((state) => state.getAccountById);
    const threadAccount = latestEmail.accountId ? getAccountById(latestEmail.accountId) : undefined;
    const threadAccountColor = threadAccount?.avatarColor;
    const threadAccountDescription = describeAccount(latestEmail.accountLabel, threadAccount);
    // In Sent/Drafts folders, show recipient instead of sender (which is always
    // "me"). Aggregate role-views use a virtual selected mailbox → fall back to
    // the unified role so junk-contextual UI and avatar hiding work.
    const showRecipient = currentMailboxRole === 'sent' || currentMailboxRole === 'drafts';
    const threadPluginSender = usePluginSender(showRecipient ? null : latestEmail);
    const displayNames = showRecipient
      ? Array.from(new Set(
          thread.emails.flatMap(e => (e.to ?? []).map(r => r.name || r.email.split('@')[0]))
        )).slice(0, 4)
      : withShownSender(participantNames, latestEmail, threadPluginSender);
    const avatarPerson = showRecipient ? latestEmail.to?.[0] : (threadPluginSender ?? latestEmail.from?.[0]);
    const selectRowLabel = tBatch('select_row', {
      sender: avatarPerson?.name || avatarPerson?.email || '',
      subject: latestEmail.subject || tEmailViewer('no_subject'),
    });
    const hideJunkAvatarImages = currentMailboxRole === 'junk' && !showAvatarsInJunk;
    const senderWarning = useSenderWarning(showRecipient ? undefined : latestEmail);
    const brandDomain = useBrandDomain(showRecipient || threadPluginSender ? undefined : latestEmail);

    const { dragHandlers, isDragging: isThreadDragging } = useEmailDrag({
      email: latestEmail,
      sourceMailboxId: selectedMailbox,
      threadEmails: thread.emails,
    });

    const [hoverActionsArmed, armHoverActions] = useArmOnPointerOver();
    const { onTouchStart: threadOnTouchStart, onTouchEnd: threadOnTouchEnd, onTouchMove: threadOnTouchMove, onTouchCancel: threadOnTouchCancel, isPressed: isThreadPressed } = useLongPress(
      useCallback((pos) => {
        onContextMenu?.(
          { preventDefault: () => {}, stopPropagation: () => {}, clientX: pos.clientX, clientY: pos.clientY } as React.MouseEvent,
          latestEmail,
          thread.threadKey,
        );
      }, [onContextMenu, latestEmail, thread.threadKey]),
      isMobile
    );
    const threadLongPressHandlers = { onTouchStart: threadOnTouchStart, onTouchEnd: threadOnTouchEnd, onTouchMove: threadOnTouchMove, onTouchCancel: threadOnTouchCancel };

    // The same swipe as a single message's row (MAIL-27), on what the row's
    // actions act on: the newest message, or for read and unread the whole
    // conversation, which keeps the row bold while any of it is unread.
    const threadSwipeRightAction = useSettingsStore((state) => state.swipeRightAction);
    const threadSwipeLeftAction = useSettingsStore((state) => state.swipeLeftAction);
    const runThreadSwipe = (action: SwipeAction) => {
      switch (action) {
        case 'archive': onArchive?.(latestEmail); break;
        case 'delete': onDelete?.(latestEmail); break;
        case 'markRead': onMarkAsRead?.(latestEmail, hasUnread, thread.emails); break;
        case 'star': onToggleStar?.(latestEmail); break;
        case 'spam': onMarkAsSpam?.(latestEmail); break;
        default: break;
      }
    };
    const threadActionable = (action: SwipeAction): boolean => {
      switch (action) {
        case 'archive': return !!onArchive;
        case 'delete': return !!onDelete;
        case 'markRead': return !!onMarkAsRead;
        case 'star': return !!onToggleStar;
        case 'spam': return !!onMarkAsSpam;
        default: return false;
      }
    };
    const threadHasRight = threadActionable(threadSwipeRightAction);
    const threadHasLeft = threadActionable(threadSwipeLeftAction);
    const threadSwipeEnabled = swipeRows && (threadHasLeft || threadHasRight);
    const {
      swipeHandlers: threadSwipeHandlers, offsetX: threadOffsetX, side: threadSwipeSide,
      willCommit: threadWillCommit, consumeTap: threadConsumeTap,
    } = useSwipeActions({
      enabled: threadSwipeEnabled,
      hasLeft: threadHasLeft,
      hasRight: threadHasRight,
      onCommit: (s) => runThreadSwipe(s === 'right' ? threadSwipeRightAction : threadSwipeLeftAction),
    });
    const threadSwipeAction = threadSwipeSide === 'right' ? threadSwipeRightAction : threadSwipeSide === 'left' ? threadSwipeLeftAction : 'none';
    const threadTouchHandlers = threadSwipeEnabled
      ? {
          onTouchStart: (e: React.TouchEvent) => { threadLongPressHandlers.onTouchStart(e); threadSwipeHandlers.onTouchStart(e); },
          onTouchMove: (e: React.TouchEvent) => { threadLongPressHandlers.onTouchMove(e); threadSwipeHandlers.onTouchMove(e); },
          onTouchEnd: (e: React.TouchEvent) => { threadLongPressHandlers.onTouchEnd(e); threadSwipeHandlers.onTouchEnd(); },
          onTouchCancel: () => { threadLongPressHandlers.onTouchCancel(); threadSwipeHandlers.onTouchCancel(); },
        }
      : threadLongPressHandlers;

    const tagScope = useEmailTagScope(latestEmail);
    const { sortTagIds, tagColor } = useKeywordFormat(tagScope);
    // A collapsed row speaks for every message under it, so it carries their tags too.
    const tagIds = sortTagIds(getThreadTagIds(thread.emails));
    const { variant: tagVariant, placement: tagPlacement, tight: senderLineTight } = useRowTagDisplay((showTagChips && tagIds.length > 0) || !!latestEmail.sourceFolder);
    const tintListRowsByTag = useSettingsStore((state) => state.tintListRowsByTag);
    const tintListRowsByAccount = useSettingsStore((state) => state.tintListRowsByAccount);
    // The tint replaces the dot, and the dot can be switched off on its own (#912).
    const showAccountDot = useShowAccountDot(tintListRowsByAccount);
    const threadTintSource = threadAccountColor
      ?? (latestEmail.sourceClientAccountId ? getAccountById(latestEmail.sourceClientAccountId)?.avatarColor : undefined)
      ?? (latestEmail.accountLabel ? generateAvatarColor(latestEmail.accountLabel) : undefined);
    const accountRowTint = (tintListRowsByAccount && isUnifiedView && threadTintSource)
      ? (KEYWORD_PALETTE[accountTintKey(threadTintSource)]?.rowTint ?? null)
      : null;
    const rowTint = accountRowTint
      ?? ((tintListRowsByTag && tagIds[0]) ? tagColor(tagIds[0]).rowTint : null);

    const isSelected = selectedEmailKey === emailKeyFor(latestEmail) ||
      thread.emails.some(e => emailKeyFor(e) === selectedEmailKey);

    const announceRowPreview = useSettingsStore((state) => state.announceRowPreview);
    const showRowActionButton = useSettingsStore((state) => state.showRowActionButton);

    const emailsToShow = expandedEmails || thread.emails;

    // Toggle selection for all emails in this thread.
    const toggleThreadSelection = () => {
      const { selectedEmailKeys } = useEmailStore.getState();
      const allSelected = thread.emails.every(em => selectedEmailKeys.has(emailKeyFor(em)));
      const newSelection = new Set(selectedEmailKeys);
      thread.emails.forEach(em => {
        if (allSelected) {
          newSelection.delete(emailKeyFor(em));
        } else {
          newSelection.add(emailKeyFor(em));
        }
      });
      useEmailStore.setState({ selectedEmailKeys: newSelection, lastSelectedEmailKey: emailKeyFor(latestEmail) });
      onTick?.(latestEmail);
    };

    const handleThreadCheckboxClick = (e: React.MouseEvent) => {
      e.stopPropagation();
      if (e.shiftKey) {
        selectRangeEmails(latestEmail);
        onTick?.(latestEmail);
        return;
      }
      toggleThreadSelection();
    };

    // See SingleEmailItem: with rows ticked, a click ticks instead of opening.
    const threadTogglesOnClick = selecting && !mvRow;

    const handleHeaderClick = (e: React.MouseEvent) => {
      if (threadSwipeEnabled && threadConsumeTap()) { return; }
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        // Ctrl+Click: toggle selection for all thread emails
        thread.emails.forEach(em => toggleEmailSelection(em));
        onTick?.(latestEmail);
        return;
      }
      if (e.shiftKey) {
        e.preventDefault();
        selectRangeEmails(latestEmail);
        onTick?.(latestEmail);
        return;
      }

      // In selection mode the row ticks the whole thread (#1014); the
      // chevron still unfolds it.
      const target = e.target as HTMLElement;
      if (threadTogglesOnClick && !target.closest('[data-expand-toggle]')) {
        toggleThreadSelection();
        return;
      }

      // Mountain View opens the conversation in the reading pane, as Gmail
      // does, rather than unfolding it inside the list. On the phone too: the
      // separate phone thread view would list it newest first. (#1224)
      if (isMobile && onOpenConversation && !mvMobileRow) {
        onOpenConversation(thread);
        return;
      }

      // So does the default layout, whose reading pane shows the conversation.
      if (mvRow || mvMobileRow || conversationInReader) {
        // Desktop keeps the ticked rows while the conversation is read (#1231).
        onEmailSelect(latestEmail);
        return;
      }

      if (target.closest('[data-expand-toggle]')) {
        onToggleExpand();
      } else {
        if (!isExpanded) {
          onCollapseAllThreads?.();
          onToggleExpand();
        }
        onEmailSelect(latestEmail);
      }
    };

    const handleContextMenu = (e: React.MouseEvent) => {
      onContextMenu?.(e, latestEmail, thread.threadKey);
    };

    const threadSubject = latestEmail.subject || tNoSubject;
    const a11yLabel = rowLabel([
      hasUnread && tEmailViewer('unread'),
      priorityLabel(priority, tStatus),
      displayNames.join(', '),
      hasReplyDraft && tStatus('draft'),
      threadSubject,
      t('messages_tooltip', { count: emailCount }),
      formatDate(emailListDate(latestEmail)),
      hasPinned && tStatus('pinned'),
      hasStarred && tStatus('starred'),
      hasAnswered && tStatus('replied'),
      hasForwarded && tStatus('forwarded'),
      hasAttachment && tStatus('has_attachment'),
      announceRowPreview && trimmedPreview,
    ]);

    return (
      <div ref={ref} role="presentation">
        <ListRow
          layout="free"
          rowRole="row"
          unread={hasUnread}
          checked={isChecked}
          pressed={isThreadPressed}
          dragging={isThreadDragging}
          readFill={mvRow && !rowTint}
          data-tinted={rowTint ? "" : undefined}
          {...dragHandlers}
          {...threadTouchHandlers}
          onPointerOver={armHoverActions}
          // The row itself takes focus on click and from the keyboard; its actions
          // come from Shift+F10 there, so only a control inside it arms them.
          onFocus={(e) => { if (e.target !== e.currentTarget) armHoverActions(); }}
          onPointerDown={(e) => { if (onPrefetch && isMousePressOnRow(e)) onPrefetch(latestEmail); }}
          {...rowA11yProps({
            rowKey: emailKeyFor(latestEmail),
            label: a11yLabel,
            selected: isSelected && !isExpanded,
            expanded: conversationInReader ? undefined : isExpanded,
            checked: isChecked,
            selectionMode: selecting,
            onToggleCheck: toggleThreadSelection,
            onOpenMenu: onContextMenu ? handleContextMenu : undefined,
          })}
          // Every message in the conversation: the open one may be any of them.
          data-thread-keys={thread.emails.map((e) => emailKeyFor(e)).join(' ')}
          data-unread={hasUnread ? 'true' : 'false'}
          data-mv-mobile-row={mvMobileRow ? "" : undefined}
          // The tint is data: a colour the user gave the tag or account (KEYWORD_PALETTE).
          className={cn("@container/mail-row group select-none", rowTint)}
          onClick={handleHeaderClick}
          onDoubleClick={(e) => {
            if (e.ctrlKey || e.metaKey || e.shiftKey) return;
            if (!onEmailDoubleClick || threadTogglesOnClick) return;
            e.preventDefault();
            onEmailDoubleClick(latestEmail);
          }}
          onContextMenu={handleContextMenu}
          data-menu-row=""
          style={{ minHeight: oneLineRow ? undefined : 'var(--list-item-height)', touchAction: threadSwipeEnabled ? 'pan-y' : undefined }}
        >
          {showRowActionButton && onContextMenu && (
            <RowMoreButton label={tStatus('row_actions')} onOpen={handleContextMenu} />
          )}
          {threadSwipeEnabled && threadSwipeAction !== 'none' && (
            <SwipeReveal action={threadSwipeAction} side={threadSwipeSide} willCommit={threadWillCommit} />
          )}
          <div
            role="gridcell"
            data-row-text=""
            data-dot-gutter={!mvRow && !densityShowsAvatar(density) ? '' : undefined}
            className={cn('px-3', showRowActionButton && onContextMenu && 'pe-12', oneLineRow ? 'flex items-center' : 'flex items-start', mvRow && 'min-h-[var(--list-item-height)]', threadSwipeEnabled && 'xs-row-slide')}
            data-moving={threadSwipeEnabled && threadOffsetX !== 0 ? '' : undefined}
            style={{ gap: 'var(--density-item-gap)', paddingBlock: mvRow ? undefined : 'var(--density-item-py)', transform: threadSwipeEnabled && threadOffsetX ? `translateX(${threadOffsetX}px)` : undefined }}
          >
            {/* Checkbox for thread selection - only for the densities without an avatar while in selection mode */}
            {!mvRow && !densityShowsAvatar(density) && selecting && (
              <RowSelectBox checked={isChecked} label={selectRowLabel} onToggle={handleThreadCheckboxClick} stacked={!oneLineRow} />
            )}

            {mvRow && (
              <MvRowLead
                checked={isChecked}
                onToggleChecked={handleThreadCheckboxClick}
                starred={!!hasStarred}
                onToggleStar={onToggleStar ? () => onToggleStar(latestEmail) : undefined}
                selectLabel={selectRowLabel}
                starLabel={tHover('star')}
              />
            )}

            {!mvRow && densityShowsAvatar(density) && (
              <AvatarGutter onToggle={handleThreadCheckboxClick}>
                <div className="relative flex-shrink-0">
                  <SelectableAvatar
                    name={avatarPerson?.name}
                    email={avatarPerson?.email}
                    size={oneLineRow ? "sm" : "md"}
                    disableImages={hideJunkAvatarImages}
                    senderWarning={senderWarning}
                    brandDomain={brandDomain}
                    checked={isChecked}
                    onToggle={handleThreadCheckboxClick}
                    selectLabel={selectRowLabel}
                  />
                  {hasUnread && <UnreadDot besideAvatar />}
                  {!isMobile && !columns && !conversationInReader && (
                    <span className="absolute -bottom-2.5 left-1/2 flex -translate-x-1/2">
                      <ExpandToggle expanded={isExpanded} loading={isLoading} label={isExpanded ? t('collapse_named', { subject: threadSubject }) : t('expand_named', { subject: threadSubject })} onToggle={onToggleExpand} />
                    </span>
                  )}
                </div>
              </AvatarGutter>
            )}

            {hasUnread && !mvRow && !densityShowsAvatar(density) && (
              <UnreadDot besideAvatar={false} />
            )}

            <div className="flex-1 min-w-0">
              {oneLineRow ? (
                <>
                <div className={cn("flex flex-wrap items-center justify-between gap-3", mvRow && "min-h-[var(--list-item-height)]")}>
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    {!columns && isUnifiedView && latestEmail.accountId && threadAccountColor && showAccountDot && (
                      <AccountSwatch color={threadAccountColor} description={threadAccountDescription} />
                    )}
                    {columns ? (
                      // Zimbra-style: the chevron leads the From cell and the
                      // count follows the names, so a folded conversation is
                      // one line like any message. (#262)
                      <span data-list-from="" className={cn(LIST_COLUMN_CLASS.from, 'flex items-center gap-2')}>
                        {conversationInReader ? (
                          // The reading pane shows the conversation: the chevron's room, as on a single message's row.
                          <span aria-hidden="true" className="w-3.5 shrink-0" />
                        ) : (
                        <span className="-m-[5px] flex shrink-0">
                          <ExpandToggle bare expanded={isExpanded} loading={isLoading} label={isExpanded ? t('collapse_named', { subject: threadSubject }) : t('expand_named', { subject: threadSubject })} onToggle={onToggleExpand} />
                        </span>
                        )}
                        {isUnifiedView && latestEmail.accountId && threadAccountColor && showAccountDot && (
                          <AccountSwatch color={threadAccountColor} description={threadAccountDescription} />
                        )}
                        <span dir="auto" className="xs-row-from flex-1 min-w-0 truncate">
                          {displayNames.join(', ')}
                        </span>
                        <Text size="xs" tone="muted" className="shrink-0" title={t('messages_tooltip', { count: emailCount })}>
                          ({emailCount})
                        </Text>
                      </span>
                    ) : mvRow ? (
                      // Gmail puts the message count after the names, in grey.
                      <span data-mv-names="" className="flex w-32 min-w-0 shrink items-baseline gap-1 lg:w-40">
                        <span dir="auto" className="xs-row-from flex-1 min-w-0 truncate">
                          {displayNames.join(', ')}
                        </span>
                        <Text size="xs" tone="muted" className="shrink-0" title={t('messages_tooltip', { count: emailCount })}>
                          {emailCount}
                        </Text>
                      </span>
                    ) : (
                    <span dir="auto" className={cn(
                      // Matches SingleEmailItem: the sender column sets where
                      // every row's tags and subject begin, so the two have to
                      // agree or thread rows sit 1rem further right.
                      'xs-row-from w-32 min-w-0 shrink truncate lg:w-40'
                    )}>
                      {displayNames.join(', ')}
                    </span>
                    )}
                    <div className={cn("flex min-w-0 flex-1 items-center overflow-hidden", mvRow ? "gap-0" : "gap-2")}>
                      {showTagChips && tagIds.length > 0 && (
                        <span className={cn(ROW_TAG_GROUP_CLASS, mvRow && "me-2")}>
                          {tagIds.map((id) => (
                            <TagBadge key={id} tagId={id} variant={tagVariant} scope={tagScope} />
                          ))}
                        </span>
                      )}
                      {hasReplyDraft && <DraftMarker label={tStatus('draft')} />}
                      <span dir="auto" className="xs-row-subj min-w-0 truncate">
                        <bdi>{subjectSnippet ? <SearchSnippetText snippet={subjectSnippet} /> : (latestEmail.subject || tNoSubject)}</bdi>
                      </span>
                      <PluginRowBadges email={latestEmail} className={mvRow ? "ms-2" : undefined} />
                      <TeamRowBadges email={latestEmail} />
                      {(previewSnippet || inlinePreview) && (
                        <span dir="auto" className="xs-row-snip min-w-0 flex-1 shrink-[9999] truncate">
                          {mvRow && '\u00a0-\u00a0'}
                          {previewSnippet ? <> <SearchSnippetText snippet={previewSnippet} /></> : (mvRow ? trimmedPreview : inlinePreview)}
                        </span>
                      )}
                    </div>
                  </div>
                  {/* Fixed controls wrap together instead of overflowing the text lane. */}
                  <div className="flex max-w-full shrink-0 flex-wrap items-center justify-end gap-2.5">
                    {!mvRow && !columns && (
                      <ThreadCountPill
                        count={emailCount}
                        hasUnread={hasUnread}
                        title={t('messages_tooltip', { count: emailCount })}
                      />
                    )}
                    <PriorityMark priority={priority} label={priorityLabel(priority, tStatus) || ''} />
                    {hasPinned && <StatusIcon icon={Pin} label={tStatus('pinned')} tone="primary" />}
                    {hasStarred && !mvRow && <StatusIcon icon={Star} label={tStatus('starred')} tone="warn" filled />}
                    {hasAnswered && !hasForwarded && !mvRow && <StatusIcon icon={Reply} label={tStatus('replied')} />}
                    {hasForwarded && !hasAnswered && !mvRow && <StatusIcon icon={Forward} label={tStatus('forwarded')} />}
                    {hasAnswered && hasForwarded && !mvRow && (
                      <>
                        <StatusIcon icon={Reply} label={tStatus('replied')} />
                        <StatusIcon icon={Forward} label={tStatus('forwarded')} />
                      </>
                    )}
                    {hasAttachment && <StatusIcon icon={Paperclip} label={tStatus('has_attachment')} />}
                    {showSourceFolder && <SourceFolderTag name={latestEmail.sourceFolder!} role={latestEmail.sourceFolderRole} tight={senderLineTight} />}
                    {scheduledSendLabel ? (
                      <ScheduledBadge label={scheduledSendLabel} narrow={columns} />
                    ) : (
                      <RowTime className={columns ? LIST_COLUMN_CLASS.date : undefined}>
                        {formatDate(emailListDate(latestEmail), mvRow ? { listStyle: 'mountain-view' } : undefined)}
                      </RowTime>
                    )}
                    {columns && <SizeCell bytes={thread.emails.reduce((sum, e) => sum + (e.size ?? 0), 0)} />}
                  </div>
                </div>
                {mvRow && (
                  <RowChips
                    email={latestEmail}
                    loadAttachments={loadAttachments}
                    onOpenAttachment={onOpenAttachment ? (a) => onOpenAttachment(latestEmail, a) : undefined}
                    mvRow
                  />
                )}
                </>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      {isUnifiedView && latestEmail.accountId && threadAccountColor && showAccountDot && (
                        <AccountSwatch color={threadAccountColor} description={threadAccountDescription} />
                      )}
                      <span dir="auto" className="xs-row-from flex-1 min-w-0 truncate">
                        {displayNames.join(", ")}
                      </span>
                      {showTagChips && tagPlacement === 'sender' && tagIds.length > 0 && (
                        <span className={ROW_TAG_GROUP_CLASS}>
                          {tagIds.map((id) => (
                            <TagBadge key={id} tagId={id} variant={senderLineTight && (showSourceFolder || tagIds.length > 1) ? 'dot' : tagVariant} scope={tagScope} />
                          ))}
                        </span>
                      )}
                    </div>
                    {/* Fixed controls wrap together instead of overflowing the text lane. */}
                    <div className="flex max-w-full shrink-0 flex-wrap items-center justify-end gap-1.5">
                      <ThreadCountPill
                        count={emailCount}
                        hasUnread={hasUnread}
                        title={t('messages_tooltip', { count: emailCount })}
                      />
                      <div className="flex shrink-0 items-center gap-1.5">
                        <PriorityMark priority={priority} label={priorityLabel(priority, tStatus) || ''} />
                        {hasPinned && (
                          <StatusIcon icon={Pin} label={tStatus('pinned')} tone="primary" />
                        )}
                        {hasStarred && !mvMobileRow && (
                          <StatusIcon icon={Star} label={tStatus('starred')} tone="warn" filled />
                        )}
                        {hasAnswered && !hasForwarded && (
                          <StatusIcon icon={Reply} label={tStatus('replied')} />
                        )}
                        {hasForwarded && !hasAnswered && (
                          <StatusIcon icon={Forward} label={tStatus('forwarded')} />
                        )}
                        {hasAnswered && hasForwarded && (
                          <>
                            <StatusIcon icon={Reply} label={tStatus('replied')} />
                            <StatusIcon icon={Forward} label={tStatus('forwarded')} />
                          </>
                        )}
                        {hasAttachment && (
                          <StatusIcon icon={Paperclip} label={tStatus('has_attachment')} />
                        )}
                      </div>
                      {showSourceFolder && <SourceFolderTag name={latestEmail.sourceFolder!} role={latestEmail.sourceFolderRole} tight={senderLineTight} />}
                      {scheduledSendLabel ? (
                        <ScheduledBadge label={scheduledSendLabel} />
                      ) : (
                        <RowTime>
                          {formatDate(emailListDate(latestEmail))}
                        </RowTime>
                      )}
                      {mvMobileRow && !(showPreview && density !== 'extra-compact' && density !== 'compact') && (
                        <MvMobileStar
                          starred={!!hasStarred}
                          onToggle={onToggleStar ? () => onToggleStar(latestEmail) : undefined}
                          label={tHover('star')}
                        />
                      )}
                    </div>
                  </div>

                  <div className="mb-1 flex min-w-0 items-center gap-1.5">
                    {showTagChips && tagPlacement === 'subject' && tagIds.length > 0 && (
                        <span className={ROW_TAG_GROUP_CLASS}>
                          {tagIds.map((id) => (
                            <TagBadge key={id} tagId={id} variant={tagVariant} scope={tagScope} />
                          ))}
                        </span>
                    )}
                    {hasReplyDraft && <DraftMarker label={tStatus('draft')} />}
                    <span dir="auto" className="xs-row-subj flex-1 min-w-0 truncate">
                      <bdi>{subjectSnippet ? <SearchSnippetText snippet={subjectSnippet} /> : (latestEmail.subject || tNoSubject)}</bdi>
                    </span>
                    <PluginRowBadges email={latestEmail} />
                    <TeamRowBadges email={latestEmail} />
                  </div>

                  {showPreview && density !== 'extra-compact' && density !== 'compact' && (
                    <div className={cn("flex min-w-0 items-center gap-1", !mvMobileRow && "contents")}>
                      <Text as="p" size="sm" tone="muted" dir="auto" className={mvMobileRow ? "line-clamp-1 min-w-0 flex-1" : density === 'comfortable' ? "line-clamp-2" : "line-clamp-1"}>
                        {previewSnippet ? <SearchSnippetText snippet={previewSnippet} /> : (trimmedPreview || tEmailViewer('no_preview_available'))}
                      </Text>
                      {mvMobileRow && (
                        <MvMobileStar
                          starred={!!hasStarred}
                          onToggle={onToggleStar ? () => onToggleStar(latestEmail) : undefined}
                          label={tHover('star')}
                        />
                      )}
                    </div>
                  )}
                  <RowChips
                    email={latestEmail}
                    loadAttachments={loadAttachments}
                    onOpenAttachment={onOpenAttachment ? (a) => onOpenAttachment(latestEmail, a) : undefined}
                    mountainView={mvMobileRow}
                  />
                </>
              )}
            </div>
          </div>

          {/* Hover Quick Actions for thread header */}
          {hoverActionsArmed && !latestEmail.isScheduled && (
            <div role="gridcell">
            <EmailHoverActions
              email={latestEmail}
              unread={hasUnread}
              tintClassName={rowTint ?? undefined}
              onToggleStar={onToggleStar ? () => onToggleStar(latestEmail) : undefined}
              onMarkAsRead={onMarkAsRead ? (read) => onMarkAsRead(latestEmail, read, thread.emails) : undefined}
              onDelete={onDelete ? () => onDelete(latestEmail) : undefined}
              onArchive={onArchive ? () => onArchive(latestEmail) : undefined}
              tagIds={tagIds}
              onSetTag={onSetTag ? (color) => onSetTag(latestEmail.id, color, emailKeyFor(latestEmail), thread.emails) : undefined}
              onMarkAsSpam={onMarkAsSpam ? () => onMarkAsSpam(latestEmail) : undefined}
              onUndoSpam={onUndoSpam ? () => onUndoSpam(latestEmail) : undefined}
              isInJunk={currentMailboxRole === 'junk'}
              spamApplicable={spamApplicableIn(currentMailboxRole)}
              mailboxRole={currentMailboxRole ?? null}
              pinToFirstLine={mvRow}
            />
            </div>
          )}
        </ListRow>

        {isExpanded && !isMobile && (
          <div className="xs-row-children">
            {isLoading ? (
              <div role="row" aria-level={2}>
                <div role="gridcell" className="xs-row-children-status">
                  <Spinner size="sm" />
                  {t('loading')}
                </div>
              </div>
            ) : (
              emailsToShow.map((email, index) => (
                <ThreadEmailItem
                  key={email.id}
                  email={email}
                  selected={emailKeyFor(email) === selectedEmailKey}
                  isLast={index === emailsToShow.length - 1}
                  onClick={() => onEmailSelect(email)}
                  onDoubleClick={onEmailDoubleClick ? () => onEmailDoubleClick(email) : undefined}
                  onContextMenu={onContextMenu}
                />
              ))
            )}
          </div>
        )}
      </div>
    );
  }
);

ThreadListItemRow.displayName = "ThreadListItemRow";

/**
 * A message or conversation row. In a list the words come from the list's
 * RowTranslatorsProvider; a row drawn on its own makes its own.
 */
export const ThreadListItem = React.forwardRef<HTMLDivElement, ThreadListItemProps>(
  function ThreadListItem(props, ref) {
    return useRowTranslators()
      ? <ThreadListItemRow {...props} ref={ref} />
      : <RowTranslatorsProvider><ThreadListItemRow {...props} ref={ref} /></RowTranslatorsProvider>;
  }
);

ThreadListItem.displayName = "ThreadListItem";

/**
 * Whether two groupings describe the same thread row. The grouping is rebuilt
 * whenever the list or the thread counts change, which hands every row a new
 * `thread` object even when its messages are the very same objects.
 */
function isSameThread(a: ThreadGroup, b: ThreadGroup): boolean {
  if (a === b) return true;
  return a.threadKey === b.threadKey
    && a.threadId === b.threadId
    && a.emailCount === b.emailCount
    && a.latestEmail === b.latestEmail
    && a.hasUnread === b.hasUnread
    && a.hasStarred === b.hasStarred
    && a.hasPinned === b.hasPinned
    && a.hasAttachment === b.hasAttachment
    && a.hasAnswered === b.hasAnswered
    && a.hasForwarded === b.hasForwarded
    && a.emails.length === b.emails.length
    && a.emails.every((email, i) => email === b.emails[i])
    && a.participantNames.length === b.participantNames.length
    && a.participantNames.every((name, i) => name === b.participantNames[i]);
}

/** The open message, if this row draws it; otherwise none of the row's business. */
function openMessageWithin(props: ThreadListItemProps): string | undefined {
  const key = props.selectedEmailKey;
  if (!key) return undefined;
  const drawn = props.thread.emails.some((email) => emailKeyFor(email) === key)
    || (props.expandedEmails?.some((email) => emailKeyFor(email) === key) ?? false);
  return drawn ? key : undefined;
}

/** Props equality for MemoizedThreadListItem. */
export function areThreadRowPropsEqual(prev: ThreadListItemProps, next: ThreadListItemProps): boolean {
  const keys = new Set([...Object.keys(prev), ...Object.keys(next)]) as Set<keyof ThreadListItemProps>;
  for (const key of keys) {
    if (key === 'thread') {
      if (!isSameThread(prev.thread, next.thread)) return false;
    } else if (key === 'selectedEmailKey') {
      if (openMessageWithin(prev) !== openMessageWithin(next)) return false;
    } else if (!Object.is(prev[key], next[key])) {
      return false;
    }
  }
  return true;
}

/**
 * ThreadListItem for the message list. Opening a message, switching folder or
 * a late thread count re-rendered every row on screen; this one re-renders
 * only when something it draws has changed. Handlers are compared by
 * identity, so the list passes stable ones (see useStableHandlers). The list
 * holds the RowTranslatorsProvider, so its rows skip ThreadListItem's check.
 */
export const MemoizedThreadListItem = React.memo(ThreadListItemRow, areThreadRowPropsEqual);
