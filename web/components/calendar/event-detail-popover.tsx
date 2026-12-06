"use client";

import { useState, useEffect, useRef, useMemo, useCallback, useLayoutEffect } from "react";
import { useTranslations, useLocale } from "next-intl";
import { createPortal } from "react-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { LinkifiedText } from "@/components/ui/linkified-text";
import { PopoverPanel } from "@/components/ui/popover";
import { SwatchDot } from "@/components/ui/swatch-dot";
import { Text } from "@/components/ui/text";
import { Textarea } from "@/components/ui/textarea";
import {
  X, Clock, MapPin, Video, Users, Repeat, Bell, AlignLeft,
  Pencil, Trash2, Copy, CopyPlus, Send, Check, MoreVertical, Printer, Calendar as CalendarIcon,
} from "@/components/icons";
import { format, isSameDay } from "date-fns";
import { cn } from "@/lib/utils";
import type { CalendarEvent, Calendar, CalendarParticipant } from "@/lib/jmap/types";
import { parseDuration, getEventColor } from "./event-card";
import { getEventDisplayEndDate, getEventEndDate, getEventStartDate } from "@/lib/calendar-utils";
import { eventZonedTimes, zonedTimesText } from "@/lib/event-time-zone";
import { buildRecurrenceSummary } from "./recurrence-editor";
import { formatEventAlertsLabel } from "./alert-list-editor";
import {
  getUserParticipantId,
  getParticipantList,
} from "@/lib/calendar-participants";
import { canUserRsvp, getEventEditability, type EditabilityContext } from "@/lib/calendar-editability";
import { useFormatEventDate } from "@/hooks/use-format-event-date";
import { useCalendarLocale } from "@/hooks/use-calendar-locale";
import { useContactNameResolver } from "@/hooks/use-contact-name-resolver";
import { findMeetingLink, locationAction, mapsUrl, primaryLocationName } from "@/lib/event-links";
import { descriptionAsText } from "@/lib/calendar-description";
import { useNoThirdPartyTraffic } from "@/hooks/use-third-party-mode";
import { PluginSlot } from "@/components/plugins/plugin-slot";
import { eventToView } from "@/lib/plugin-projection";
import { ParticipantStatusBadge } from "./rsvp-buttons";
import { AnswerBars, useAnswerView } from "./answer-bars";
import type { AnswerTarget } from "@/lib/calendar-delegate";
import { isEditableEventTarget, shortcutKey } from "@/lib/keyboard";
import { isSingleKeyShortcutOff } from "@/lib/single-key-shortcuts";
import { useCvdColor } from "@/hooks/use-cvd-color";
import { gateLinkClick } from "@/lib/plugin-hook-result";
import { useCollectionNames } from "@/hooks/use-collection-names";
import { eventAttachments } from "@/lib/calendar-attachments";
import { EventAttachmentsRow, useEventAttachmentDownload } from "./event-attachments";

interface EventDetailPopoverProps {
  event: CalendarEvent;
  calendar?: Calendar;
  anchorRect: DOMRect;
  onEdit: () => void;
  onDelete: () => void;
  onDuplicate: () => void;
  /** Opens the event's full action menu (export, copy, ...) at the click. */
  onMore?: (e: React.MouseEvent) => void;
  /** Prints the event on a sheet of its own. */
  onPrint?: () => void;
  onClose: () => void;
  onSaveNote: (note: string) => void;
  /** Without a target: the user's own answer on this event. */
  onRsvp?: (status: CalendarParticipant["participationStatus"], target?: AnswerTarget) => void;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
  currentUserEmails?: string[];
  isSubscriptionCalendar?: (calendarId: string) => boolean;
  timeFormat?: "12h" | "24h";
  isMobile?: boolean;
  /**
   * Opened by a click or Enter rather than shown on hover: it takes the
   * focus, and gives it back to the event when it closes.
   */
  pinned?: boolean;
}

const POPOVER_WIDTH = 360;
const POPOVER_GAP = 8;
const VIEWPORT_MARGIN = 12;
const MAX_HEIGHT = 480;

/** As tall as MAX_HEIGHT, but never taller than the window. */
function maxPopoverHeight(): number {
  return Math.max(0, Math.min(MAX_HEIGHT, window.innerHeight - 2 * VIEWPORT_MARGIN));
}

function computePosition(
  anchorRect: DOMRect,
  popoverHeight: number
): { top: number; left: number } {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const clampedHeight = Math.min(popoverHeight, maxPopoverHeight());

  const clampTop = (top: number) =>
    Math.min(Math.max(VIEWPORT_MARGIN, top), vh - clampedHeight - VIEWPORT_MARGIN);
  const clampLeft = (left: number) =>
    Math.min(Math.max(VIEWPORT_MARGIN, left), vw - POPOVER_WIDTH - VIEWPORT_MARGIN);

  const rightLeft = anchorRect.right + POPOVER_GAP;
  if (rightLeft + POPOVER_WIDTH + VIEWPORT_MARGIN <= vw) {
    return { top: clampTop(anchorRect.top), left: rightLeft };
  }

  const leftLeft = anchorRect.left - POPOVER_GAP - POPOVER_WIDTH;
  if (leftLeft >= VIEWPORT_MARGIN) {
    return { top: clampTop(anchorRect.top), left: leftLeft };
  }

  const belowTop = anchorRect.bottom + POPOVER_GAP;
  if (belowTop + clampedHeight + VIEWPORT_MARGIN <= vh) {
    return { top: belowTop, left: clampLeft(anchorRect.left) };
  }

  const aboveTop = anchorRect.top - POPOVER_GAP - clampedHeight;
  return {
    top: Math.max(VIEWPORT_MARGIN, aboveTop),
    left: clampLeft(anchorRect.left),
  };
}

/** "1 hr 30 min", "1 Std. 30 Min.": the language's own short units (pim-p2-19). */
export function formatDurationDisplay(minutes: number, locale: string): string {
  const unit = (value: number, name: "hour" | "minute") => {
    try {
      return new Intl.NumberFormat(locale, { style: "unit", unit: name, unitDisplay: "short" }).format(value);
    } catch {
      return `${value}${name === "hour" ? "h" : "min"}`;
    }
  };
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return unit(m, "minute");
  if (m === 0) return unit(h, "hour");
  return `${unit(h, "hour")} ${unit(m, "minute")}`;
}

/**
 * The description, cut to a few lines with a toggle when it is longer. Runs
 * of blank lines (common in forwarded meeting invitations) show as one.
 */
function EventDescription({ text, showMore, showLess }: { text: string; showMore: string; showLess: string }) {
  const shown = useMemo(() => text.replace(/\n[ \t]*(\n[ \t]*)+\n/g, "\n\n"), [text]);
  const ref = useRef<HTMLElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && !expanded) setOverflows(el.scrollHeight > el.clientHeight + 1);
  }, [shown, expanded]);
  return (
    <div className="min-w-0 flex-1">
      <Text as="p" ref={ref} dir="auto" size="sm" tone="muted" className={cn("whitespace-pre-line break-words", !expanded && "line-clamp-8")}>
        <LinkifiedText text={shown} />
      </Text>
      {(overflows || expanded) && (
        <Button variant="link" size="xs" onClick={() => setExpanded(v => !v)} aria-expanded={expanded} className="mt-1">
          {expanded ? showLess : showMore}
        </Button>
      )}
    </div>
  );
}

function getRecurrenceLabel(event: CalendarEvent, t: ReturnType<typeof useTranslations>, locale: string): string | null {
  if (!event.recurrenceRules?.length) return null;
  return buildRecurrenceSummary(event.recurrenceRules[0], t, locale);
}

export function EventDetailPopover({
  event,
  calendar,
  anchorRect,
  onEdit,
  onDelete,
  onDuplicate,
  onMore,
  onPrint,
  onClose,
  onSaveNote,
  onRsvp,
  onMouseEnter,
  onMouseLeave,
  currentUserEmails = [],
  isSubscriptionCalendar,
  timeFormat = "24h",
  isMobile,
  pinned = false,
}: EventDetailPopoverProps) {
  const shownName = useCollectionNames();
  const t = useTranslations("calendar");
  const paint = useCvdColor();
  const tCommon = useTranslations("common");
  const tEvent = useTranslations("ux_pim_event");
  const locale = useLocale();
  const popoverRef = useRef<HTMLDivElement>(null);
  const noteInputRef = useRef<HTMLTextAreaElement>(null);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const [ready, setReady] = useState(false);
  const [noteText, setNoteText] = useState("");
  const [noteExpanded, setNoteExpanded] = useState(false);
  const [isSavingNote, setIsSavingNote] = useState(false);

  // Bare addresses (the organizer above all — Stalwart drops its display name)
  // render with the contact card's name instead of the raw email.
  const resolveContactName = useContactNameResolver();

  const color = paint(getEventColor(event, calendar));
  const startDate = getEventStartDate(event);
  const durationMinutes = parseDuration(event.duration);
  const endDate = getEventEndDate(event);
  const displayEndDate = getEventDisplayEndDate(event);
  const isMultiDay = !isSameDay(startDate, displayEndDate);
  // An event on another zone's clock shows its own times too (pim-2).
  const zoned = eventZonedTimes(event, startDate, endDate);
  const zonedText = zoned
    ? zonedTimesText(zoned, startDate, endDate, timeFormat === "12h" ? "h:mm a" : "HH:mm", locale)
    : null;

  const locationName = useMemo(() => primaryLocationName(event) ?? null, [event]);
  // Re-computes the location link once the config is known (#903).
  const noThirdParty = useNoThirdPartyTraffic();

  // Invitations (Teams above all) leave virtualLocations empty and bury the
  // join URL in the description; surface it as the meeting link anyway.
  const meeting = useMemo(() => findMeetingLink(event), [event]);
  const pluginProps = useMemo(() => ({ event: eventToView(event) }), [event]);
  const description = useMemo(() => descriptionAsText(event), [event]);
  const attachments = useMemo(() => eventAttachments(event), [event]);
  const downloadAttachment = useEventAttachmentDownload(event);
  const virtualLocation = meeting?.uri ?? null;

  // A URL opens as a link, a location that only names the service joins the
  // meeting, a postal address opens in the maps.
  const locationHref = useMemo(() => {
    if (!locationName) return null;
    const action = locationAction(locationName, meeting);
    if (action.kind === "url") return action.uri;
    // No Google Maps link while third-party traffic is off (#903).
    return noThirdParty ? null : mapsUrl(action.query);
  }, [locationName, meeting, noThirdParty]);
  const [locationCopied, setLocationCopied] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (copiedTimer.current) clearTimeout(copiedTimer.current);
  }, []);
  const copyLocation = useCallback(async () => {
    if (!locationName) return;
    try {
      await navigator.clipboard.writeText(locationName);
      setLocationCopied(true);
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setLocationCopied(false), 1500);
    } catch {
      // clipboard refused (insecure context or permission) - nothing to do
    }
  }, [locationName]);

  const participants = useMemo(
    () => getParticipantList(event, { resolveName: resolveContactName }),
    [event, resolveContactName]
  );
  const recurrenceLabel = useMemo(() => getRecurrenceLabel(event, t, locale), [event, t, locale]);
  const alertLabel = useMemo(() => formatEventAlertsLabel(event, calendar ? [calendar] : [], t), [event, calendar, t]);

  // Gate affordances on calendar rights, not identity (see calendar-editability).
  const editabilityCtx = useMemo<EditabilityContext>(() => {
    const calendarsById = new Map(calendar ? [[calendar.id, calendar]] : []);
    return {
      calendarsById,
      userCalendarAddresses: currentUserEmails,
      isSubscriptionCalendar: isSubscriptionCalendar ?? (() => false),
    };
  }, [calendar, currentUserEmails, isSubscriptionCalendar]);

  const editability = useMemo(
    () => getEventEditability(event, editabilityCtx),
    [event, editabilityCtx]
  );
  const canEditBody = editability === "editable";

  // Asked separately from editability: a received invite lands in the user's own
  // calendar and resolves to 'editable', which renders no RSVP bar (#937).
  const canRsvp = useMemo(
    () => canUserRsvp(event, editabilityCtx),
    [event, editabilityCtx]
  );

  const userParticipantId = useMemo(
    () => getUserParticipantId(event, currentUserEmails),
    [event, currentUserEmails]
  );

  const answerView = useAnswerView(event, calendar, currentUserEmails, canRsvp && !!userParticipantId);

  const formatTime = useCallback(
    (d: Date) => format(d, timeFormat === "12h" ? "h:mm a" : "HH:mm"),
    [timeFormat]
  );

  useLayoutEffect(() => {
    if (!popoverRef.current) return;
    const height = popoverRef.current.offsetHeight;
    setPosition(computePosition(anchorRect, height));
    if (!ready) requestAnimationFrame(() => setReady(true));
  }, [anchorRect, noteExpanded, ready]);

  // Content that grows after the popover was placed (a plugin section reports
  // its height a moment later) moves it again, so it stays in the window.
  useEffect(() => {
    const node = popoverRef.current;
    if (!node || isMobile || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      const next = computePosition(anchorRect, node.offsetHeight);
      setPosition((prev) => (prev && prev.top === next.top && prev.left === next.left ? prev : next));
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [anchorRect, isMobile]);

  // A card opened by click or Enter takes the focus, and gives it back to
  // the event when it closes.
  useEffect(() => {
    if (!pinned) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const node = popoverRef.current;
    return () => {
      const active = document.activeElement;
      if (opener?.isConnected && (!active || active === document.body || node?.contains(active))) opener.focus({ preventScroll: true });
    };
  }, [pinned]);

  // The focus goes in once the card is placed: before, it is hidden and
  // can't take the focus, which stayed on the event. A card that just
  // turned visible can still count as hidden for a frame, so it tries again
  // on the next ones, unless the focus moved somewhere else meanwhile.
  const placed = position !== null;
  useEffect(() => {
    const node = popoverRef.current;
    if (!pinned || !placed || !node) return;
    const from = document.activeElement;
    let frame = 0;
    let tries = 0;
    const attempt = () => {
      const active = document.activeElement;
      if (node.contains(active) || active !== from) return;
      const first = node.querySelector<HTMLElement>("button");
      first?.focus({ preventScroll: true });
      if (first && document.activeElement !== first && ++tries < 30) frame = requestAnimationFrame(attempt);
    };
    attempt();
    return () => cancelAnimationFrame(frame);
  }, [pinned, placed]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (isEditableEventTarget(e)) return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      if (isSingleKeyShortcutOff(e)) return;
      if (shortcutKey(e) === "e" && !noteExpanded && canEditBody) {
        e.preventDefault();
        onEdit();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose, onEdit, noteExpanded, canEditBody]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Element | null;
      const el = target instanceof Element ? target : (target as unknown as Node | null)?.parentElement ?? null;
      if (el?.closest?.('[role="menu"]')) return;
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        onClose();
      }
    };

    const timer = setTimeout(() => {
      document.addEventListener("mousedown", handleClickOutside);
    }, 0);

    return () => {
      clearTimeout(timer);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [onClose]);

  const handleSaveNote = useCallback(async () => {
    const trimmed = noteText.trim();
    if (!trimmed) return;
    setIsSavingNote(true);
    try {
      onSaveNote(trimmed);
      setNoteText("");
      setNoteExpanded(false);
    } finally {
      setIsSavingNote(false);
    }
  }, [noteText, onSaveNote]);

  const handleNoteKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        handleSaveNote();
      }
      if (e.key === "Escape") {
        e.stopPropagation();
        setNoteText("");
        setNoteExpanded(false);
      }
    },
    [handleSaveNote]
  );

  const hasParticipants = participants.length > 0;

  const formatEventDate = useFormatEventDate();
  const { formatDateRangeLabel } = useCalendarLocale();

  const popover = (
    <PopoverPanel
      ref={popoverRef}
      role="dialog"
      aria-label={event.title || t("events.no_title")}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      // The library popover's own open motion (styles/overlays.css xs-pop-in) once it is placed.
      data-state={!isMobile && ready ? "open" : undefined}
      // On a phone it takes the window below the shared top bar (app/globals.css xs-below-bar).
      fill={isMobile}
      className={cn(
        "fixed z-[60] w-auto p-0 overflow-hidden flex flex-col",
        isMobile && "inset-0 xs-below-bar"
      )}
      style={isMobile ? undefined : {
        width: POPOVER_WIDTH,
        maxHeight: maxPopoverHeight(),
        top: position?.top ?? -9999,
        left: position?.left ?? -9999,
        opacity: ready ? 1 : 0,
        visibility: position ? "visible" : "hidden",
      }}
    >
      {/* Actions sit at the top, the event's colour square beside its title. */}
      <div className="flex items-center justify-end gap-0.5 px-2 pt-2">
        {canEditBody && (
          <IconButton
            onClick={onEdit}
            tone="muted"
            label={t("events.edit")}
          >
            <Pencil className="w-4 h-4" />
          </IconButton>
        )}
        {canEditBody && (
          <IconButton
            onClick={onDelete}
            tone="muted"
            label={t("events.delete")}
          >
            <Trash2 className="w-4 h-4" />
          </IconButton>
        )}
        {onPrint && (
          <IconButton
            onClick={onPrint}
            tone="muted"
            label={tCommon("print")}
          >
            <Printer className="w-4 h-4" />
          </IconButton>
        )}
        <IconButton
          onClick={onMore ?? onDuplicate}
          tone="muted"
          label={onMore ? t("toolbar.more") : t("events.duplicate")}
          aria-haspopup={onMore ? "menu" : undefined}
        >
          {onMore ? <MoreVertical className="w-4 h-4" /> : <CopyPlus className="w-4 h-4" />}
        </IconButton>
        <IconButton
          onClick={onClose}
          tone="muted"
          label={tCommon("close")}
        >
          <X className="w-4 h-4" />
        </IconButton>
      </div>

      <div className="flex items-start gap-2.5 px-4 pb-1">
        <SwatchDot color={color} size="lg" className="flex-shrink-0 mt-1" />
        <div className="min-w-0 flex-1">
          <Text
            as="h3"
            size="lg"
            weight="semibold"
            tone={event.status === "cancelled" ? "muted" : undefined}
            className={cn("block leading-snug break-words", event.status === "cancelled" && "line-through")}
          >
            {/* Its own direction, next to the colour square. */}
            <bdi>{event.title || t("events.no_title")}</bdi>
          </Text>
          {event.status === "tentative" && (
            <Badge variant="warning" className="mt-1">
              {t("detail.tentative")}
            </Badge>
          )}
          {event.status === "cancelled" && (
            <Badge variant="destructive" className="mt-1 line-through">
              {t("detail.cancelled")}
            </Badge>
          )}
        </div>
      </div>

      {/* Content */}
      <div className={cn(
        "px-4 py-2 space-y-2.5 overflow-y-auto",
        isMobile ? "flex-1" : "min-h-0"
      )} style={isMobile ? undefined : { maxHeight: MAX_HEIGHT - 140 }}>
        {/* Date & Time */}
        <div className="flex items-start gap-2.5">
          <Clock className="xs-ic mt-0.5 flex-shrink-0" data-size="sm" data-tone="muted" aria-hidden="true" />
          <Text as="div" size="sm">
            {isMultiDay ? (
              event.showWithoutTime ? (
                <>
                  {/* One range as the language writes it (pim-13). */}
                  <Text as="div" weight="medium">
                    {formatDateRangeLabel(startDate, displayEndDate, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}
                  </Text>
                  <Text as="div" tone="muted">{t("events.all_day")}</Text>
                </>
              ) : (
                <>
                  <Text as="div" weight="medium">
                    {formatEventDate(startDate)}
                    <Text weight="regular" tone="muted" className="ms-1.5">
                      {formatTime(startDate)}
                    </Text>
                  </Text>
                  <Text as="div" weight="medium">
                    {formatEventDate(endDate)}
                    <Text weight="regular" tone="muted" className="ms-1.5">
                      {formatTime(endDate)}
                    </Text>
                  </Text>
                  <Text as="div" size="xs" tone="muted">
                    ({formatDurationDisplay(durationMinutes, locale)})
                  </Text>
                  {zoned && zonedText && (
                    <Text as="div" size="xs" tone="muted" data-testid="event-zone-times">
                      {tEvent("zone_only", { times: zonedText.times, zone: zoned.zone })}
                    </Text>
                  )}
                </>
              )
            ) : (
              <>
                <Text weight="medium">
                  {formatEventDate(startDate)}
                </Text>
                {event.showWithoutTime ? (
                  <Text tone="muted" className="ms-1.5">{t("events.all_day")}</Text>
                ) : zoned && zonedText ? (
                  <Text as="div" tone="muted" data-testid="event-zone-times">
                    {tEvent("zone_times", { times: zonedText.times, zone: zoned.zone, local: zonedText.local })}
                  </Text>
                ) : (
                  <Text as="div" tone="muted">
                    <bdi dir="ltr">{formatTime(startDate)} – {formatTime(endDate)}</bdi>
                    <Text size="xs" className="ms-1.5">({formatDurationDisplay(durationMinutes, locale)})</Text>
                  </Text>
                )}
              </>
            )}
          </Text>
        </div>

        {/* Location */}
        {locationName && (
          <div className="flex items-start gap-2.5">
            <MapPin className="xs-ic mt-0.5 flex-shrink-0" data-size="sm" data-tone="muted" aria-hidden="true" />
            <Text size="sm" className="min-w-0 break-words">
              <a
                href={locationHref ?? undefined}
                target="_blank"
                rel="noreferrer"
                onClick={gateLinkClick}
                onAuxClick={gateLinkClick}
                className={locationHref ? "xs-link" : undefined}
                dir="auto"
                title={locationName}
              >
                {/^https?:\/\//i.test(locationName)
                  ? (() => {
                    try { return new URL(locationName).hostname; } catch { return locationName; }
                  })()
                  : locationName}
              </a>
            </Text>
            <IconButton
              onClick={copyLocation}
              tone="muted"
              className="ms-auto flex-shrink-0"
              label={t("detail.copy_location")}
            >
              {locationCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            </IconButton>
          </div>
        )}

        {/* Virtual Location / Meeting Link */}
        {virtualLocation && (
          <div className="flex items-start gap-2.5">
            <Video className="xs-ic mt-0.5 flex-shrink-0" data-size="sm" data-tone="muted" aria-hidden="true" />
            <Text size="sm" truncate className="min-w-0">
            <a
              href={virtualLocation}
              target="_blank"
              rel="noreferrer"
              onClick={gateLinkClick}
              onAuxClick={gateLinkClick}
              className="xs-link"
              title={virtualLocation}
            >
              {(() => {
                try {
                  return new URL(virtualLocation).hostname;
                } catch {
                  return virtualLocation;
                }
              })()}
            </a>
            </Text>
          </div>
        )}

        {/* Participants */}
        {hasParticipants && (
          <div className="flex items-start gap-2.5">
            <Users className="xs-ic mt-0.5 flex-shrink-0" data-size="sm" data-tone="muted" aria-hidden="true" />
            <Text as="div" size="sm" className="min-w-0">
              <Text tone="muted">
                {t("participants.count", { count: participants.length })}
              </Text>
              <div className="mt-1 space-y-0.5">
                {participants.slice(0, 5).map((p) => (
                  <Text as="div" size="xs" key={p.id} className="flex items-center justify-between gap-2">
                    <Text dir="auto" truncate title={p.email}>
                      {p.name || p.email}
                      {p.isOrganizer && (
                        <Text tone="muted" className="ms-1">
                          ({t("participants.organizer_role")})
                        </Text>
                      )}
                      {p.optional && (
                        <Text tone="muted" className="ms-1">
                          ({t("participants.optional_role")})
                        </Text>
                      )}
                    </Text>
                    <ParticipantStatusBadge status={p.status} />
                  </Text>
                ))}
                {participants.length > 5 && (
                  <Text size="xs" tone="muted">
                    +{participants.length - 5}
                  </Text>
                )}
              </div>
            </Text>
          </div>
        )}

        {/* Recurrence */}
        {recurrenceLabel && (
          <div className="flex items-start gap-2.5">
            <Repeat className="xs-ic mt-0.5 flex-shrink-0" data-size="sm" data-tone="muted" aria-hidden="true" />
            <Text size="sm">{recurrenceLabel}</Text>
          </div>
        )}

        {/* Reminder */}
        {alertLabel && (
          <div className="flex items-start gap-2.5">
            <Bell className="xs-ic mt-0.5 flex-shrink-0" data-size="sm" data-tone="muted" aria-hidden="true" />
            <Text size="sm">{alertLabel}</Text>
          </div>
        )}

        {/* Calendar */}
        {calendar && (
          <div className="flex items-start gap-2.5">
            <CalendarIcon className="xs-ic mt-0.5 flex-shrink-0" data-size="sm" data-tone="muted" aria-hidden="true" />
            <Text dir="auto" size="sm" truncate title={shownName.calendar(calendar)}>{shownName.calendar(calendar)}</Text>
          </div>
        )}

        {/* Description */}
        {description && (
          <div className="flex items-start gap-2.5">
            <AlignLeft className="xs-ic mt-0.5 flex-shrink-0" data-size="sm" data-tone="muted" aria-hidden="true" />
            <EventDescription text={description} showMore={t("events.show_more")} showLess={t("events.show_less")} />
          </div>
        )}

        <EventAttachmentsRow attachments={attachments} onDownload={downloadAttachment} />

        <PluginSlot name="calendar-event-detail" className="w-full" extraProps={pluginProps} />
      </div>

      {/* Quick Note */}
      {canEditBody && (
        <div className="px-4 py-2 border-t">
          {noteExpanded ? (
            <div className="space-y-2">
              <Textarea
                aria-label={t("detail.add_note")}
                ref={noteInputRef}
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                onKeyDown={handleNoteKeyDown}
                placeholder={t("detail.add_note")}
                rows={2}
                autoFocus
                className="w-full resize-none"
              />
              <div className="flex justify-end gap-1.5">
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => {
                    setNoteText("");
                    setNoteExpanded(false);
                  }}
                >
                  {t("form.cancel")}
                </Button>
                <Button
                  size="xs"
                  onClick={handleSaveNote}
                  disabled={!noteText.trim() || isSavingNote}
                >
                  <Send className="w-3 h-3 me-1" />
                  {t("detail.save_note")}
                </Button>
              </div>
            </div>
          ) : (
            // Like a field's placeholder, lined up with the rows above (icon in their icon column).
            <Button
              variant="quiet"
              tone="muted"
              size="sm"
              row
              onClick={() => setNoteExpanded(true)}
              leadingIcon={<AlignLeft className="xs-ic" data-size="sm" aria-hidden="true" />}
            >
              <Text size="sm">{t("detail.add_note")}</Text>
            </Button>
          )}
        </div>
      )}

      {/* RSVP bars: the user's own, and "Answer for <owner>" in a calendar shared with them. */}
      {onRsvp && (
        <AnswerBars
          view={answerView}
          size="xs"
          className="px-4 py-3 border-t empty:hidden"
          onRespond={(target, status) => onRsvp(status, target)}
        />
      )}

    </PopoverPanel>
  );

  return createPortal(popover, document.body);
}
