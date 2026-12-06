"use client";

import { useState, useCallback, useEffect, useMemo, useRef, useId } from "react";
import { useLocale, useTranslations } from "next-intl";
import { buildRecurrenceSummary } from "./recurrence-editor";
import { Button } from "@/components/ui/button";
import { Upload, Check, RefreshCw, Globe } from "@/components/icons";
import { Dialog } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { TabStrip, TabButton } from "@/components/ui/tabs";
import { FileDrop } from "@/components/ui/file-drop";
import { Input } from "@/components/ui/input";
import { Banner } from "@/components/ui/banner";
import { Text } from "@/components/ui/text";
import { Badge } from "@/components/ui/badge";
import { CheckboxField } from "@/components/ui/checkbox";
import { DividedList } from "@/components/ui/divided-list";
import { Field } from "@/components/ui/field";
import type { CalendarEvent, Calendar } from "@/lib/jmap/types";
import type { IJMAPClient } from '@/lib/jmap/client-interface';
import { getEventStartDate } from "@/lib/calendar-utils";
import { useCalendarStore } from "@/stores/calendar-store";
import { useSettingsStore } from "@/stores/settings-store";
import { toast } from "@/stores/toast-store";
import { apiFetch } from "@/lib/browser-navigation";
import { explainServerAuthError } from "@/lib/server-auth-status";
import { IS_LITE } from "@/lib/lite";
import { isOfflineNow } from "@/lib/offline/state";
import { eventTargets, preferredTarget } from "@/lib/calendar-targets";
import { CalendarSelect } from "@/components/calendar/calendar-select";
import { useAccountStore } from "@/stores/account-store";

interface ICalImportModalProps {
  calendars: Calendar[];
  client: IJMAPClient;
  onClose: () => void;
  initialUrl?: string;
  /** A file opened from the OS: read at once, as if picked here. */
  initialFile?: File | null;
}

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
const ACCEPTED_EXTENSIONS = [".ics", ".ical"];

type ImportStep = "select" | "preview" | "importing";
type ImportMode = "file" | "url";

export function ICalImportModal({ calendars: allCalendars, client, onClose, initialUrl, initialFile }: ICalImportModalProps) {
  const isSubscriptionCalendar = useCalendarStore((s) => s.isSubscriptionCalendar);
  // Events go only where the grid shows them: never a task list or a feed (pim-p2-2).
  const calendars = useMemo(() => eventTargets(allCalendars, isSubscriptionCalendar), [allCalendars, isSubscriptionCalendar]);
  const activeLocalAccountId = useAccountStore((s) => s.activeAccountId);
  const rememberEventCalendar = useCalendarStore((s) => s.rememberEventCalendar);
  // The account on screen's calendar, the one last picked there first (pim-p2-4).
  const lastEventCalendarIds = useCalendarStore((s) => s.lastEventCalendarIds);
  const preferredId = () => preferredTarget(calendars, activeLocalAccountId, lastEventCalendarIds)?.id ?? "";
  const t = useTranslations("calendar.import");
  const tLaunch = useTranslations("pwaLaunch");
  const tCal = useTranslations("calendar");
  const locale = useLocale();
  const tForm = useTranslations("calendar.form");
  const importEvents = useCalendarStore((s) => s.importEvents);
  const timeFormat = useSettingsStore((s) => s.timeFormat);

  const [step, setStep] = useState<ImportStep>("select");
  const [parsedEvents, setParsedEvents] = useState<Partial<CalendarEvent>[]>([]);
  const [selectedIndices, setSelectedIndices] = useState<Set<number>>(new Set());
  const [calendarId, setCalendarId] = useState<string>(preferredId);
  const [isParsing, setIsParsing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [importMode, setImportMode] = useState<ImportMode>(initialUrl ? "url" : "file");
  const [urlInput, setUrlInput] = useState(initialUrl || "");
  const [isFetchingUrl, setIsFetchingUrl] = useState(false);
  // The dialog opens on the drop zone, or on the address field for a link.
  const dropZoneRef = useRef<HTMLButtonElement>(null);
  const urlInputRef = useRef<HTMLInputElement>(null);
  const targetId = useId();
  // The file that couldn't be read for lack of a connection, read again when
  // it is back.
  const waitingForServer = useRef<File | null>(null);

  // Opened before the calendars had loaded, from a launch: the default once they have.
  useEffect(() => {
    if (calendarId || calendars.length === 0) return;
    setCalendarId(preferredId());
    // eslint-disable-next-line react-hooks/exhaustive-deps -- preferredId reads the same calendars
  }, [calendars, calendarId]);

  const validateFile = useCallback((file: File): string | null => {
    if (file.size > MAX_FILE_SIZE) return t("file_too_large");
    const ext = file.name.toLowerCase().slice(file.name.lastIndexOf("."));
    if (!ACCEPTED_EXTENSIONS.includes(ext)) return t("invalid_format");
    return null;
  }, [t]);

  const handleFile = useCallback(async (file: File) => {
    const validationError = validateFile(file);
    if (validationError) {
      setError(validationError);
      return;
    }

    // The server reads the file (uploadBlob, then CalendarEvent/parse). Say so
    // rather than call a good file invalid.
    const serverUrl = client.getServerUrl();
    if (isOfflineNow(serverUrl)) {
      waitingForServer.current = file;
      setError(tLaunch("ics_needs_server"));
      return;
    }
    waitingForServer.current = null;

    setError(null);
    setIsParsing(true);
    setStep("select");

    try {
      const blob = new File([file], file.name, { type: "text/calendar" });
      const uploaded = await client.uploadBlob(blob);
      const accountId = client.getCalendarsAccountId();
      const events = await client.parseCalendarEvents(accountId, uploaded.blobId);

      if (events.length === 0) {
        setError(t("no_events"));
        setIsParsing(false);
        return;
      }

      setParsedEvents(events);
      setSelectedIndices(new Set(events.map((_, i) => i)));
      setStep("preview");
    } catch {
      if (isOfflineNow(serverUrl)) {
        waitingForServer.current = file;
        setError(tLaunch("ics_needs_server"));
      } else {
        setError(t("invalid_format"));
      }
    } finally {
      setIsParsing(false);
    }
  }, [client, validateFile, t, tLaunch]);

  const initialFileRead = useRef(false);
  useEffect(() => {
    if (!initialFile || initialFileRead.current) return;
    initialFileRead.current = true;
    void handleFile(initialFile);
  }, [initialFile, handleFile]);

  useEffect(() => {
    const retry = () => {
      if (waitingForServer.current) void handleFile(waitingForServer.current);
    };
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [handleFile]);

  // The drop zone (picked or dropped): the first file is read; the zone keeps no list of its own.
  const handleFilesChosen = useCallback((files: File[]) => {
    if (files[0]) void handleFile(files[0]);
  }, [handleFile]);

  const handleUrlFetch = useCallback(async () => {
    const trimmed = urlInput.trim();
    if (!trimmed) return;

    try {
      new URL(trimmed);
    } catch {
      setError(t("invalid_url"));
      return;
    }

    setError(null);
    setIsFetchingUrl(true);
    setIsParsing(true);

    try {
      const response = await apiFetch("/api/fetch-ical", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: trimmed }),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(explainServerAuthError(response.status, data.error, t("url_fetch_failed")));
      }

      const blob = await response.blob();
      const file = new File([blob], "calendar.ics", { type: "text/calendar" });
      const uploaded = await client.uploadBlob(file);
      const accountId = client.getCalendarsAccountId();
      const events = await client.parseCalendarEvents(accountId, uploaded.blobId);

      if (events.length === 0) {
        setError(t("no_events"));
        setIsFetchingUrl(false);
        setIsParsing(false);
        return;
      }

      setParsedEvents(events);
      setSelectedIndices(new Set(events.map((_, i) => i)));
      setStep("preview");
    } catch (err) {
      setError(err instanceof Error ? err.message : t("url_fetch_failed"));
    } finally {
      setIsFetchingUrl(false);
      setIsParsing(false);
    }
  }, [urlInput, client, t]);

  const toggleEvent = useCallback((index: number) => {
    setSelectedIndices((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }, []);

  const toggleAll = useCallback(() => {
    if (selectedIndices.size === parsedEvents.length) {
      setSelectedIndices(new Set());
    } else {
      setSelectedIndices(new Set(parsedEvents.map((_, i) => i)));
    }
  }, [selectedIndices.size, parsedEvents]);

  const handleImport = useCallback(async () => {
    const eventsToImport = parsedEvents.filter((_, i) => selectedIndices.has(i));
    if (eventsToImport.length === 0) return;

    setStep("importing");
    try {
      const count = await importEvents(client, eventsToImport, calendarId);
      if (count === null) {
        // A plugin stopped the import and said why.
        setStep("preview");
        return;
      }
      const target = calendars.find((c) => c.id === calendarId);
      if (target) rememberEventCalendar?.(target);
      toast.success(t("success", { count }));
      onClose();
    } catch {
      toast.error(t("error"));
      setStep("preview");
    }
  }, [parsedEvents, selectedIndices, importEvents, client, calendarId, calendars, rememberEventCalendar, t, onClose]);

  const formatEventDate = (event: Partial<CalendarEvent>): string => {
    if (!event.start) return "";
    try {
      const date = getEventStartDate(event as CalendarEvent);
      // The locale's own order and month names, not an English pattern.
      return date.toLocaleString(locale === "en" ? "en-US" : locale, {
        month: "short",
        day: "numeric",
        year: "numeric",
        ...(event.showWithoutTime ? {} : timeFormat === "12h"
          ? { hour: "numeric", minute: "2-digit", hour12: true }
          : { hour: "2-digit", minute: "2-digit", hour12: false }),
      });
    } catch {
      return event.start;
    }
  };

  // Nothing closes it while the events are being imported.
  const close = useCallback(() => {
    if (step !== "importing") onClose();
  }, [step, onClose]);

  return (
    <Dialog
      isOpen
      onClose={close}
      title={t("title")}
      size="full-on-phone"
      initialFocus={importMode === "url" ? urlInputRef : dropZoneRef}
      dirty={step !== "select" || urlInput.trim() !== (initialUrl ?? "")}
      footer={step !== "importing" ? (
        <>
          <Button variant="outline" onClick={close}>
            {tForm("cancel")}
          </Button>
          {step === "preview" && (
            <Button
              onClick={handleImport}
              disabled={selectedIndices.size === 0}
            >
              <Check className="w-4 h-4 me-1" />
              {t("import_button")} ({selectedIndices.size})
            </Button>
          )}
        </>
      ) : undefined}
    >
        <div className="pt-4 space-y-4">
          {step === "select" && !isParsing && (
            <>
              <TabStrip className="mb-4">
                <TabButton
                  selected={importMode === "file"}
                  onClick={() => { setImportMode("file"); setError(null); }}
                >
                  <Upload className="xs-ic" aria-hidden="true" />
                  {t("tab_file")}
                </TabButton>
                {/* URL import goes through the /api/fetch-ical CORS proxy, absent in the static build. */}
                {!IS_LITE && (
                  <TabButton
                    selected={importMode === "url"}
                    onClick={() => { setImportMode("url"); setError(null); }}
                  >
                    <Globe className="xs-ic" aria-hidden="true" />
                    {t("tab_url")}
                  </TabButton>
                )}
              </TabStrip>

              {importMode === "file" && (
                <FileDrop
                  ref={dropZoneRef}
                  files={[]}
                  onFilesChange={handleFilesChosen}
                  accept={ACCEPTED_EXTENSIONS.join(",")}
                  // The picker offers .ics only; a dropped file of another type still reaches
                  // handleFile, which says so in the modal's own invalid_format banner.
                  filterOnly
                  hideList
                  title={t("select_file")}
                  description={<>{t("drop_file")}<br />{t("supported_formats")}</>}
                />
              )}

              {importMode === "url" && (
                <div className="space-y-3">
                  <Text as="p" size="sm" tone="muted">{t("url_description")}</Text>
                  <div className="flex gap-2">
                    <Input
                      ref={urlInputRef}
                      type="url"
                      value={urlInput}
                      onChange={(e) => setUrlInput(e.target.value)}
                      placeholder={t("url_placeholder")}
                      aria-label={t("tab_url")}
                      className="flex-1"
                      onKeyDown={(e) => { if (e.key === "Enter") handleUrlFetch(); }}
                    />
                    <Button
                      onClick={handleUrlFetch}
                      disabled={!urlInput.trim() || isFetchingUrl}
                    >
                      {isFetchingUrl ? (
                        <Spinner size="sm" className="text-current" />
                      ) : (
                        t("fetch")
                      )}
                    </Button>
                  </div>
                  <Text as="p" size="xs" tone="muted">{t("url_hint")}</Text>
                </div>
              )}
            </>
          )}

          {isParsing && (
            <div className="flex flex-col items-center justify-center py-8">
              <Spinner className="mb-3" />
              <Text as="p" size="sm" tone="muted">{t("parsing")}</Text>
            </div>
          )}

          {error && (
            <Banner role="alert" variant="danger" layout="callout">
              {error}
            </Banner>
          )}

          {step === "preview" && parsedEvents.length > 0 && (
            <>
              <div className="flex items-center justify-between">
                <Text as="p" size="sm" tone="muted">
                  {t("parsed_events", { count: parsedEvents.length })}
                </Text>
                <Button variant="link" size="xs" onClick={toggleAll}>
                  {selectedIndices.size === parsedEvents.length
                    ? t("deselect_all")
                    : t("select_all")}
                </Button>
              </div>

              <DividedList className="max-h-[300px] overflow-y-auto">
                {parsedEvents.map((event, index) => (
                  <li key={index} className="px-3 py-2.5">
                    <CheckboxField
                      checked={selectedIndices.has(index)}
                      onCheckedChange={() => toggleEvent(index)}
                      className="w-full min-w-0"
                      label={
                        <Text weight="medium" truncate className="block" title={event.title || tCal("events.no_title")}>
                          {event.title || tCal("events.no_title")}
                        </Text>
                      }
                      description={
                        <span className="flex items-center gap-2 mt-0.5">
                          <span>{formatEventDate(event)}</span>
                          {event.recurrenceRules && event.recurrenceRules.length > 0 && (
                            <Badge variant="secondary" className="gap-0.5">
                              <RefreshCw className="xs-ic" data-size="sm" aria-hidden="true" />
                              {buildRecurrenceSummary(event.recurrenceRules[0], tCal, locale) ?? tCal("recurrence.custom")}
                            </Badge>
                          )}
                        </span>
                      }
                    />
                  </li>
                ))}
              </DividedList>

              {calendars.length > 1 && (
                <Field label={t("target_calendar")}>
                  <CalendarSelect
                    id={targetId}
                    calendars={calendars}
                    value={calendarId}
                    onChange={setCalendarId}
                    className="w-full"
                  />
                </Field>
              )}
            </>
          )}

          {step === "importing" && (
            <div className="flex flex-col items-center justify-center py-8">
              <Spinner className="mb-3" />
              <Text as="p" size="sm" tone="muted">{t("importing")}</Text>
            </div>
          )}
        </div>
    </Dialog>
  );
}
