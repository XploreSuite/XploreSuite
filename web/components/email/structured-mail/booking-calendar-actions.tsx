"use client";

import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import {
  ArrowRight,
  Calendar as CalendarIcon,
  CalendarCheck,
  CalendarPlus,
  CalendarX,
  ChevronDown,
} from '@/components/icons';
import { sanitizeColor } from '@/components/calendar/event-card';
import { ContextMenu, ContextMenuHeader, ContextMenuItem } from '@/components/ui/context-menu';
import { useContextMenu } from '@/hooks/use-context-menu';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { StatusPill } from '@/components/ui/status-pill';
import { Swatch } from '@/components/ui/smart-card';
import { Text } from '@/components/ui/text';
import type { Email } from '@/lib/jmap/types';
import type { StructuredCard } from '@/lib/structured-mail';
import { useBookingCalendar } from './use-booking-calendar';
import { useCollectionNames } from "@/hooks/use-collection-names";

/** A calendar's colour as a menu row's icon, one component per colour. */
const dots = new Map<string, React.ComponentType<{ className?: string }>>();
function colorDot(color: string): React.ComponentType<{ className?: string }> {
  let Dot = dots.get(color);
  if (!Dot) {
    Dot = function CalendarDot({ className }: { className?: string }) {
      return <span className={cn(className, "grid place-items-center")} aria-hidden="true"><Swatch color={color} /></span>;
    };
    dots.set(color, Dot);
  }
  return Dot;
}

/**
 * The calendar part of a booking card's action row: "Add to calendar" (with
 * a calendar picker when there is more than one calendar to choose from),
 * "Update in calendar", "Remove from calendar", the "In your calendar" pill
 * and "View in calendar". Renders nothing when the booking has no calendar
 * action (see useBookingCalendar).
 */
export function BookingCalendarActions({ booking, email }: { booking: StructuredCard; email: Pick<Email, 'from' | 'subject' | 'sourceClientAccountId'> }) {
  const shownName = useCollectionNames();
  const t = useTranslations('structured_mail_calendar');
  const calendar = useBookingCalendar(booking, email);
  const { status, calendars, busy, error, notice } = calendar;
  const picker = useContextMenu<null>();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  // An action was started from here: once it is done, focus goes to its
  // outcome instead of being lost with the button or picker that vanished.
  const focusAfterAction = useRef(false);

  const closePicker = picker.closeContextMenu;
  const pickerOpen = picker.contextMenu.isOpen;

  useEffect(() => {
    if (busy || !focusAfterAction.current) return;
    focusAfterAction.current = false;
    const row = rowRef.current;
    if (!row) return;
    const target = row.querySelector<HTMLElement>('[role="alert"]')
      ?? row.querySelector<HTMLElement>('[role="status"]')
      ?? row.querySelector<HTMLElement>('button');
    target?.focus();
  }, [busy, status, notice, error]);

  const act = (action: () => Promise<void>) => {
    focusAfterAction.current = true;
    void action();
  };

  if (status === 'hidden' || status === 'loading') return null;
  // A cancelled booking with nothing in the calendar has no action; only the
  // confirmation of a removal just done stays.
  if (status === 'cancelled' && notice !== 'removed') return null;

  const onAdd = () => {
    if (calendars.length <= 1) {
      act(() => calendar.add(calendars[0]?.id));
      return;
    }
    if (pickerOpen) {
      closePicker();
      return;
    }
    if (triggerRef.current) picker.openContextMenuFrom(triggerRef.current, null, 'start');
  };

  const noticeText = notice === 'added' ? t('added') : notice === 'updated' ? t('updated') : notice === 'removed' ? t('removed') : null;
  const blocked = notice === 'blocked';
  const showView = status === 'in-calendar' || status === 'update';

  return (
    <div ref={rowRef} className="flex flex-wrap items-center gap-1.5">
      {status === 'add' && (
        <>
          <Button
            ref={triggerRef}
            variant="secondary"
            size="sm"
            onClick={onAdd}
            disabled={busy}
            aria-haspopup={calendars.length > 1 ? 'menu' : undefined}
            aria-expanded={calendars.length > 1 ? pickerOpen : undefined}
            leadingIcon={<CalendarPlus className="xs-ic" aria-hidden="true" />}
            trailingIcon={calendars.length > 1 ? <ChevronDown className="xs-ic" aria-hidden="true" /> : undefined}
          >
            {t('add_to_calendar')}
          </Button>
          {calendars.length > 1 && (
            <ContextMenu
              ref={picker.menuRef}
              isOpen={pickerOpen}
              position={picker.contextMenu.position}
              onClose={closePicker}
              label={t('select_calendar')}
            >
              <ContextMenuHeader>{t('select_calendar')}</ContextMenuHeader>
              {calendars.map((cal) => (
                <ContextMenuItem
                  key={cal.id}
                  icon={colorDot(sanitizeColor(cal.color))}
                  label={shownName.calendar(cal)}
                  onClick={() => {
                    closePicker();
                    act(() => calendar.add(cal.id));
                  }}
                />
              ))}
            </ContextMenu>
          )}
        </>
      )}

      {status === 'update' && (
        <Button variant="secondary" size="sm" onClick={() => act(calendar.update)} disabled={busy} leadingIcon={<CalendarCheck className="xs-ic" aria-hidden="true" />}>
          {t('update_in_calendar')}
        </Button>
      )}

      {status === 'remove' && (
        <Button
          variant="secondary"
          size="sm"
          onClick={() => act(calendar.remove)}
          disabled={busy}
          leadingIcon={<CalendarX className="xs-ic" aria-hidden="true" />}
        >
          {t('remove_from_calendar')}
        </Button>
      )}

      {status === 'in-calendar' && !noticeText && (
        <StatusPill tone="ok">{t('in_calendar')}</StatusPill>
      )}

      {noticeText && (
        <StatusPill tone="ok" role="status" tabIndex={-1}>{noticeText}</StatusPill>
      )}

      {blocked && (
        <StatusPill tone="neutral" role="status" tabIndex={-1}>{t('blocked')}</StatusPill>
      )}

      {showView && (
        <Button
          variant="ghost"
          size="sm"
          onClick={calendar.viewInCalendar}
          leadingIcon={<CalendarIcon className="xs-ic" aria-hidden="true" />}
          trailingIcon={<ArrowRight className="xs-ic" data-flip-rtl="" aria-hidden="true" />}
        >
          {t('view_in_calendar')}
        </Button>
      )}

      {busy && <Spinner size="sm" />}

      {error && (
        <Text as="p" role="alert" tabIndex={-1} size="xs" tone="bad" className="basis-full">{error}</Text>
      )}
    </div>
  );
}
