"use client";

import { useCallback } from "react";
import { emailListDate } from "@/lib/email-date";
import { useTranslations } from "next-intl";
import { cleanPreview, formatDate } from "@/lib/utils";
import { Email } from "@/lib/jmap/types";
import { cn } from "@/lib/utils";
import { Avatar } from "@/components/ui/avatar";
import { useSenderWarning } from "@/hooks/use-sender-warning";
import { useBrandDomain } from "@/hooks/use-brand-domain";
import { Paperclip, Star, Reply, Forward, CalendarClock } from "@/components/icons";
import { Checkbox } from "@/components/ui/checkbox";
import { useEmailDrag } from "@/hooks/use-email-drag";
import { useLongPress } from "@/hooks/use-long-press";
import { useEmailStore } from "@/stores/email-store";
import { useShallow } from "zustand/react/shallow";
import { useSettingsStore } from "@/stores/settings-store";
import { useUIStore } from "@/stores/ui-store";
import { emailKeyFor, getEmailTagIds } from "@/lib/thread-utils";
import { useKeywordFormat } from "@/hooks/use-keyword-format";
import { useEmailTagScope } from "@/hooks/use-account-tags";
import { useRowTagDisplay } from "@/hooks/use-tag-display";
import { TagBadge } from "./tag-badge";
import { ROW_TAG_GROUP_CLASS } from "./row-tag-classes";
import { useListRowShape, LIST_COLUMN_CLASS } from "@/hooks/use-list-row-shape";
import { SizeCell, listLeadClass } from "./list-columns";
import { densityShowsAvatar } from "@/lib/density";
import { rowA11yProps, rowLabel } from "./list-a11y";

/** The message's status glyphs: scheduled, starred, replied, forwarded, attachment (decorative; the row's name says them). */
function StatusGlyphs({ email }: { email: Email }) {
  return (
    <>
      {email.isScheduled && <CalendarClock className="xs-ic" data-size="xs" data-tone="primary" aria-hidden="true" />}
      {email.keywords?.$flagged && <Star className="xs-ic" data-size="xs" data-tone="warn" data-fill="" aria-hidden="true" />}
      {email.keywords?.$answered && <Reply className="xs-ic" data-size="xs" data-tone="muted" aria-hidden="true" />}
      {email.keywords?.$forwarded && <Forward className="xs-ic" data-size="xs" data-tone="muted" aria-hidden="true" />}
      {email.hasAttachment && <Paperclip className="xs-ic" data-size="xs" data-tone="muted" aria-hidden="true" />}
    </>
  );
}

interface ThreadEmailItemProps {
  email: Email;
  selected?: boolean;
  isLast?: boolean;
  onClick?: () => void;
  onDoubleClick?: () => void;
  onContextMenu?: (e: React.MouseEvent, email: Email) => void;
}

export function ThreadEmailItem({
  email,
  selected,
  isLast = false,
  onClick,
  onDoubleClick,
  onContextMenu,
}: ThreadEmailItemProps) {
  const t = useTranslations('email_viewer');
  const tBatch = useTranslations('email_list.batch_actions');
  const tStatus = useTranslations('email_list');
  const isUnread = !email.keywords?.$seen;
  const isStarred = email.keywords?.$flagged;
  const isAnswered = email.keywords?.$answered;
  const isForwarded = email.keywords?.$forwarded;
  const showTagChips = useSettingsStore((state) => state.showTagChips);
  const tagScope = useEmailTagScope(email);
  const { sortTagIds } = useKeywordFormat(tagScope);
  // A message inside an expanded thread carries its own tags; the collapsed
  // header pools them, so without this they disappear on the way in.
  const tagIds = sortTagIds(getEmailTagIds(email.keywords));
  const { variant: tagVariant } = useRowTagDisplay(showTagChips && tagIds.length > 0);
  const sender = email.from?.[0];
  const senderWarning = useSenderWarning(email);
  const brandDomain = useBrandDomain(email);
  const { selectedMailbox, selectedEmailKeys, toggleEmailSelection, selectRangeEmails } = useEmailStore(useShallow((state) => ({
    selectedMailbox: state.selectedMailbox,
    selectedEmailKeys: state.selectedEmailKeys,
    toggleEmailSelection: state.toggleEmailSelection,
    selectRangeEmails: state.selectRangeEmails,
  })));
  const density = useSettingsStore((state) => state.density);
  const isChecked = selectedEmailKeys.has(emailKeyFor(email));

  const { dragHandlers, isDragging } = useEmailDrag({
    email,
    sourceMailboxId: selectedMailbox,
  });

  const isMobile = useUIStore((state) => state.isMobile);
  const { columns } = useListRowShape();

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

  const handleContextMenu = (e: React.MouseEvent) => {
    onContextMenu?.(e, email);
  };

  const handleCheckboxClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    toggleEmailSelection(email);
  };

  const handleClick = (e: React.MouseEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      toggleEmailSelection(email);
    } else if (e.shiftKey) {
      e.preventDefault();
      selectRangeEmails(email);
    } else if (selectedEmailKeys.size > 0) {
      // Selection mode: the whole row is the checkbox (#1014).
      toggleEmailSelection(email);
    } else {
      onClick?.();
    }
  };

  const senderName = sender?.name || sender?.email?.split('@')[0] || t('unknown_sender');
  const selectLabel = tBatch('select_row', { sender: senderName, subject: email.subject || t('no_subject') });
  const a11y = rowA11yProps({
    rowKey: emailKeyFor(email),
    label: rowLabel([
      isUnread && t('unread'),
      senderName,
      formatDate(emailListDate(email)),
      isStarred && tStatus('starred'),
      isAnswered && tStatus('replied'),
      isForwarded && tStatus('forwarded'),
      email.hasAttachment && tStatus('has_attachment'),
      // The row shows the message's text where the subject would be.
      cleanPreview(email.preview),
    ]),
    selected: !!selected,
    level: 2,
    checked: isChecked,
    selectionMode: selectedEmailKeys.size > 0,
    onToggleCheck: () => toggleEmailSelection(email),
    onOpenMenu: onContextMenu ? handleContextMenu : undefined,
  });

  const rowHandlers = {
    onClick: handleClick,
    onDoubleClick: (e: React.MouseEvent) => {
      if (e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (!onDoubleClick || selectedEmailKeys.size > 0) return;
      e.preventDefault();
      onDoubleClick();
    },
    onContextMenu: handleContextMenu,
  };

  // The row's look is the library's list row (styles/data.css .xs-row) in its free layout: fill, hover,
  // the open message's selection, unread weight and dot, press and drag states.
  const rowLook = {
    className: "xs-row focus-inset relative select-none",
    "data-layout": "free",
    "data-unread": isUnread ? "" : undefined,
    "data-pressed": isPressed ? "" : undefined,
    "data-dragging": isDragging ? "" : undefined,
  } as const;
  const checkbox = (
    <Checkbox
      checked={isChecked}
      onClick={handleCheckboxClick}
      aria-label={selectLabel}
      className="flex-shrink-0"
    />
  );

  if (columns) {
    // A message of an unfolded conversation as a row of the table: its own
    // sender and date in the columns, indented under the conversation's
    // names, and its text where the subject goes (#262).
    const selecting = selectedEmailKeys.size > 0;
    const lead = listLeadClass(density, selecting);
    return (
      <div
        {...dragHandlers}
        {...longPressHandlers}
        {...rowHandlers}
        {...a11y}
        {...rowLook}
        data-testid="thread-email-row"
        className={cn(rowLook.className, "px-3", isLast && "mb-0")}
        style={{ paddingBlock: 'var(--density-item-py)' }}
      >
        <div role="gridcell" className="flex items-center" style={{ gap: 'var(--density-item-gap)' }}>
          {lead && (
            <span className={cn(lead, 'flex shrink-0 items-center justify-center')}>
              {selecting ? checkbox : <span className="xs-row-dot" aria-hidden="true" />}
            </span>
          )}
          <div className="flex min-w-0 flex-1 items-center justify-between gap-3">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <span className={cn(LIST_COLUMN_CLASS.from, 'flex items-center gap-2 ps-9')}>
                <span className="xs-row-from min-w-0">
                  {senderName}
                </span>
              </span>
              <div className="flex min-w-0 flex-1 items-center gap-2">
                {showTagChips && tagIds.length > 0 && (
                  <span className={ROW_TAG_GROUP_CLASS}>
                    {tagIds.map((id) => (
                      <TagBadge key={id} tagId={id} variant={tagVariant} scope={tagScope} className="max-w-[min(12rem,100%)]" />
                    ))}
                  </span>
                )}
                <span className="xs-row-snip flex-1 min-w-0">
                  {cleanPreview(email.preview) || t('no_preview_available')}
                </span>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2.5">
              <StatusGlyphs email={email} />
              <span className={cn(LIST_COLUMN_CLASS.date, "xs-row-time")}>
                {formatDate(emailListDate(email))}
              </span>
              <SizeCell bytes={email.size} />
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      {...dragHandlers}
      {...longPressHandlers}
      {...a11y}
      {...rowLook}
      className={cn(rowLook.className, "ps-12 pe-4", isLast && "mb-0")}
      onClick={handleClick}
      onDoubleClick={(e) => {
        if (e.ctrlKey || e.metaKey || e.shiftKey) return;
        if (!onDoubleClick || selectedEmailKeys.size > 0) return;
        e.preventDefault();
        onDoubleClick();
      }}
      onContextMenu={handleContextMenu}
      style={{ paddingBlock: 'var(--density-item-py)' }}
    >
      <div role="gridcell" className="flex items-start gap-3">
        {/* Checkbox - only visible when in selection mode */}
        {selectedEmailKeys.size > 0 && checkbox}

        {/* Unread indicator — anchored on the first line (top padding + half a
            small avatar), not on the row's midpoint, so it stays in line with
            the checkbox and avatar when the row wraps to a second line. */}
        {isUnread && (
          <span
            className="xs-row-dot absolute start-7 -translate-y-1/2"
            aria-hidden="true"
            style={{ top: `calc(var(--density-item-py) + ${densityShowsAvatar(density) ? '1rem' : '0.625rem'})` }}
          />
        )}

        {/* Small Avatar */}
        {densityShowsAvatar(density) && (
          <Avatar
            name={sender?.name}
            email={sender?.email}
            size="sm"
            className="flex-shrink-0"
            senderWarning={senderWarning}
            brandDomain={brandDomain}
          />
        )}

        {/* Content */}
        <div className="flex-1 min-w-0">
          {/* Single line: Sender, indicators, preview, date */}
          <div className="flex items-center gap-2">
            <span className="xs-row-from flex-1 min-w-0 max-w-[150px]">
              {senderName}
            </span>

            {/* Indicators stay outside the clipped tag suffix. */}
            <div className="flex items-center gap-1 flex-shrink-0">
              <StatusGlyphs email={email} />
            </div>
            {showTagChips && tagIds.length > 0 && (
              <span className={ROW_TAG_GROUP_CLASS}>
                {tagIds.map((id) => (
                  <TagBadge key={id} tagId={id} variant={tagVariant} scope={tagScope} className="max-w-[min(12rem,100%)]" />
                ))}
              </span>
            )}

            {/* Preview snippet */}
            <span className="xs-row-snip flex-1 min-w-0">
              {cleanPreview(email.preview) || t('no_preview_available')}
            </span>

            {/* Date */}
            <span className="xs-row-time flex-shrink-0">
              {formatDate(emailListDate(email))}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
