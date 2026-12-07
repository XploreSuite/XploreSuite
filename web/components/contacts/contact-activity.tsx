"use client";

import { useEffect, useState } from "react";
import { useTranslations, useFormatter } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { useAuthStore } from "@/stores/auth-store";
import { useEmailStore } from "@/stores/email-store";
import { useCalendarStore } from "@/stores/calendar-store";
import { useSettingsStore } from "@/stores/settings-store";
import { Avatar } from "@/components/ui/avatar";
import { ListRow } from "@/components/ui/list-row";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/text";
import { cleanPreview } from "@/lib/utils";
import { emailDisplayDate } from "@/lib/email-date";
import { Section } from "./contact-detail";
import type { ContactCard, Email, CalendarEvent } from "@/lib/jmap/types";

const EMAIL_LIMIT = 5;
const EVENT_LIMIT = 5;
const EVENT_LOOKAHEAD_DAYS = 365;

interface ContactActivityProps {
  contact: ContactCard;
}

function getContactEmails(contact: ContactCard): string[] {
  if (!contact.emails) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const e of Object.values(contact.emails)) {
    const addr = e.address?.trim().toLowerCase();
    if (addr && !seen.has(addr)) {
      seen.add(addr);
      result.push(addr);
    }
  }
  return result;
}

function buildEmailFilter(addresses: string[]): Record<string, unknown> {
  const conditions: Record<string, unknown>[] = [];
  for (const addr of addresses) {
    conditions.push({ from: addr });
    conditions.push({ to: addr });
  }
  if (conditions.length === 1) return conditions[0];
  return { operator: "OR", conditions };
}

function eventInvolvesContact(event: CalendarEvent, addresses: Set<string>): boolean {
  if (event.participants) {
    for (const p of Object.values(event.participants)) {
      const email = p.email?.trim().toLowerCase();
      if (email && addresses.has(email)) return true;
      if (p.sendTo) {
        for (const target of Object.values(p.sendTo)) {
          const m = typeof target === "string" ? target.match(/mailto:(.+)/i) : null;
          if (m && addresses.has(m[1].trim().toLowerCase())) return true;
        }
      }
    }
  }
  if (event.organizerCalendarAddress) {
    const m = event.organizerCalendarAddress.match(/mailto:(.+)/i);
    const org = m ? m[1].trim().toLowerCase() : event.organizerCalendarAddress.trim().toLowerCase();
    if (addresses.has(org)) return true;
  }
  return false;
}

function getEmailSender(email: Email): { name: string; address: string } {
  const from = email.from?.[0];
  return {
    name: from?.name?.trim() || from?.email || "",
    address: from?.email || "",
  };
}

function groupEventsByDate(events: CalendarEvent[]): Map<string, CalendarEvent[]> {
  const groups = new Map<string, CalendarEvent[]>();
  for (const e of events) {
    const d = new Date(e.start);
    const key = isNaN(d.getTime()) ? e.start : d.toISOString().slice(0, 10);
    const arr = groups.get(key) || [];
    arr.push(e);
    groups.set(key, arr);
  }
  return groups;
}

export function ContactActivity({ contact }: ContactActivityProps) {
  const t = useTranslations("contacts.activity");
  const format = useFormatter();
  const router = useRouter();
  const client = useAuthStore((s) => s.client);
  const selectEmail = useEmailStore((s) => s.selectEmail);
  const setSelectedEventId = useCalendarStore((s) => s.setSelectedEventId);
  const setSelectedDate = useCalendarStore((s) => s.setSelectedDate);
  const timeFormat = useSettingsStore((s) => s.timeFormat);

  const [emails, setEmails] = useState<Email[] | null>(null);
  const [events, setEvents] = useState<CalendarEvent[] | null>(null);
  const [emailsLoading, setEmailsLoading] = useState(false);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [emailsError, setEmailsError] = useState(false);
  const [eventsError, setEventsError] = useState(false);

  const addresses = getContactEmails(contact);
  const addressKey = addresses.join(",");

  useEffect(() => {
    if (!client || addresses.length === 0) {
      setEmails([]);
      return;
    }
    let cancelled = false;
    setEmailsLoading(true);
    setEmailsError(false);
    client
      .advancedSearchEmails(buildEmailFilter(addresses), undefined, EMAIL_LIMIT, 0)
      .then((res) => {
        if (cancelled) return;
        setEmails(res.emails);
      })
      .catch(() => {
        if (cancelled) return;
        setEmailsError(true);
        setEmails([]);
      })
      .finally(() => {
        if (!cancelled) setEmailsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [client, addressKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!client || addresses.length === 0) {
      setEvents([]);
      return;
    }
    let cancelled = false;
    setEventsLoading(true);
    setEventsError(false);
    const now = new Date();
    const before = new Date(now.getTime() + EVENT_LOOKAHEAD_DAYS * 24 * 60 * 60 * 1000);
    const addrSet = new Set(addresses);
    client
      .queryAllCalendarEvents(
        { after: now.toISOString(), before: before.toISOString() },
        [{ property: "start", isAscending: true }],
        500,
      )
      .then((all) => {
        if (cancelled) return;
        const matching = all
          .filter((e) => eventInvolvesContact(e, addrSet))
          .sort((a, b) => a.start.localeCompare(b.start))
          .slice(0, EVENT_LIMIT);
        setEvents(matching);
      })
      .catch(() => {
        if (cancelled) return;
        setEventsError(true);
        setEvents([]);
      })
      .finally(() => {
        if (!cancelled) setEventsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [client, addressKey]); // eslint-disable-line react-hooks/exhaustive-deps

  if (addresses.length === 0) return null;

  const handleOpenEmail = (email: Email) => {
    selectEmail(email);
    router.push("/");
  };

  const handleOpenEvent = (event: CalendarEvent) => {
    const start = new Date(event.start);
    if (!isNaN(start.getTime())) setSelectedDate(start);
    setSelectedEventId(event.id);
    router.push("/calendar");
  };

  const formatEmailDate = (dateStr: string) => {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    const now = new Date();
    const sameYear = d.getFullYear() === now.getFullYear();
    return format.dateTime(d, sameYear
      ? { month: "short", day: "numeric" }
      : { year: "numeric", month: "short", day: "numeric" });
  };

  const formatEventTime = (event: CalendarEvent) => {
    if (event.showWithoutTime) return t("all_day");
    const d = new Date(event.start);
    if (isNaN(d.getTime())) return "";
    // The app's 12- or 24-hour setting, not the language's own (#1616).
    return format.dateTime(d, { hour: "numeric", minute: "2-digit", hour12: timeFormat === "12h" });
  };

  const formatEventDateHeader = (isoDate: string) => {
    const d = new Date(isoDate);
    if (isNaN(d.getTime())) return isoDate;
    const now = new Date();
    const sameYear = d.getFullYear() === now.getFullYear();
    return format.dateTime(d, sameYear
      ? { weekday: "long", month: "long", day: "numeric" }
      : { weekday: "long", year: "numeric", month: "long", day: "numeric" });
  };

  const eventGroups = events ? Array.from(groupEventsByDate(events).entries()) : [];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 lg:gap-x-8">
      <Section title={t("recent_emails")}>
        {emailsLoading ? (
          <LoadingRow />
        ) : emailsError ? (
          <Text as="p" size="sm" tone="muted">{t("load_failed")}</Text>
        ) : !emails || emails.length === 0 ? (
          <Text as="p" size="sm" tone="muted">{t("no_emails")}</Text>
        ) : (
          <div className="-mx-2">
            {emails.map((email) => {
              const sender = getEmailSender(email);
              return (
                // The mail list's own row: sender and date, subject, preview.
                <ListRow
                  key={email.id}
                  onClick={() => handleOpenEmail(email)}
                  dot={false}
                  className="touch-manipulation"
                  leading={<Avatar name={sender.name} email={sender.address} size="sm" />}
                  from={sender.name || t("unknown_sender")}
                  time={formatEmailDate(emailDisplayDate(email))}
                  subject={email.subject || t("no_subject")}
                  snippet={cleanPreview(email.preview) || undefined}
                />
              );
            })}
          </div>
        )}
      </Section>

      <Section title={t("upcoming_events")}>
        {eventsLoading ? (
          <LoadingRow />
        ) : eventsError ? (
          <Text as="p" size="sm" tone="muted">{t("load_failed")}</Text>
        ) : !events || events.length === 0 ? (
          <Text as="p" size="sm" tone="muted">{t("no_events")}</Text>
        ) : (
          <div className="space-y-4">
            {eventGroups.map(([dateKey, group]) => (
              <div key={dateKey}>
                <Text as="div" size="xs" weight="medium" tone="muted" className="mb-1.5">
                  {formatEventDateHeader(dateKey)}
                </Text>
                <div className="-mx-2">
                  {group.map((event) => (
                    // A library row laid out as time, then title.
                    <ListRow
                      key={event.id}
                      layout="free"
                      onClick={() => handleOpenEvent(event)}
                      className="touch-manipulation"
                    >
                      <span className="flex items-baseline gap-3">
                        <Text size="xs" tone="muted" numeric className="w-20 flex-shrink-0">
                          {formatEventTime(event)}
                        </Text>
                        <Text size="sm" truncate className="flex-1 min-w-0">
                          {event.title || t("no_title")}
                        </Text>
                      </span>
                    </ListRow>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}

function LoadingRow() {
  return (
    <div className="flex items-center gap-2">
      <Spinner size="sm" />
    </div>
  );
}
