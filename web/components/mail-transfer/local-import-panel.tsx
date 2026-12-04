"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Search } from "@/components/icons";
import { Banner } from "@/components/ui/banner";
import { CheckboxField } from "@/components/ui/checkbox";
import { DividedList } from "@/components/ui/divided-list";
import { Text } from "@/components/ui/text";
import { getDesktopBridge } from "@/lib/desktop/bridge";
import type { DesktopLocalImportBook, DesktopLocalImportCandidate, DesktopLocalImportFile, DesktopLocalImportScanResult } from "@/lib/desktop/types";
import { roleFor } from "@/lib/mail-import/engine";
import { durationWords, importHours, WORTH_SAYING_HOURS, type DurationWords } from "@/lib/mail-import/estimate";
import { formatFileSize } from "@/lib/utils";

type Scan = Extract<DesktopLocalImportScanResult, { ok: true }>;

export interface LocalPick {
  jobId: string;
  files: DesktopLocalImportFile[];
  contacts: string[];
  refused: string[];
  thunderbirdRunning: boolean;
}

type T = ReturnType<typeof useTranslations>;

export function durationText(t: T, words: DurationWords): string {
  return t(`duration_${words.unit}`, { count: words.count });
}

/** Trash and Junk start unticked: the upload limit is better spent on mail someone kept. */
function startsTicked(candidate: DesktopLocalImportCandidate): boolean {
  const role = candidate.folder.length === 1 ? roleFor(candidate.folder[0]) : undefined;
  return role !== "trash" && role !== "junk";
}

/** Inbox first, then by path, so a profile reads the way Thunderbird shows it. */
function byFolder(a: DesktopLocalImportCandidate, b: DesktopLocalImportCandidate): number {
  const rank = (c: DesktopLocalImportCandidate) => (c.folder.length === 1 && roleFor(c.folder[0]) === "inbox" ? 0 : 1);
  return rank(a) - rank(b) || a.folder.join("/").localeCompare(b.folder.join("/")) || a.name.localeCompare(b.name);
}

function ThunderbirdWarning({ t }: { t: T }) {
  return (
    <Banner variant="warning" layout="callout" role="alert" data-testid="local-import-running">
      {t("thunderbird_running")}
    </Banner>
  );
}

function GroupList({
  title, candidates, ticked, onToggle, onToggleAll, t,
}: {
  title: string;
  candidates: DesktopLocalImportCandidate[];
  ticked: Set<string>;
  onToggle: (handle: string) => void;
  onToggleAll: (handles: string[], on: boolean) => void;
  t: T;
}) {
  const handles = candidates.map((c) => c.handle);
  const on = handles.filter((h) => ticked.has(h)).length;
  return (
    <div>
      <CheckboxField
        className="px-3 py-2"
        label={<Text weight="medium" truncate>{title}</Text>}
        checked={on === handles.length ? true : on > 0 ? "indeterminate" : false}
        onCheckedChange={(next) => onToggleAll(handles, next === true)}
      />
      <ul className="border-t">
        {candidates.map((c) => {
          const label = c.kind === "pst" ? c.name.replace(/^Outlook\//, "") : c.folder.join(" / ");
          return (
            <li key={c.handle} className="flex items-center gap-2 py-1.5 pe-3 ps-8">
              <CheckboxField
                className="min-w-0 flex-1"
                label={<Text truncate>{label}</Text>}
                checked={ticked.has(c.handle)}
                onCheckedChange={() => onToggle(c.handle)}
                data-testid="local-import-item"
              />
              <Text size="xs" tone="muted" numeric className="shrink-0">
                {c.messages !== undefined && <>{t("message_count", { count: c.messages })} · </>}
                {formatFileSize(c.size)}
              </Text>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * The desktop app's "find it for me": the shell asks natively before it looks, the user
 * ticks what to bring, and the shell asks again with the real paths before anything is
 * read. Handed up as files for the import dialog's ordinary run.
 */
export function LocalImportPanel({ onPick, onListing }: {
  onPick: (pick: LocalPick) => void;
  /** Whether the list is open: the rest of the dialog waits until it's answered. */
  onListing?: (listing: boolean) => void;
}) {
  const t = useTranslations("desktopImport");
  const bridge = getDesktopBridge()?.localImport;
  const [scan, setScan] = useState<Scan | null>(null);
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const groups = useMemo(() => {
    const out = new Map<string, DesktopLocalImportCandidate[]>();
    for (const c of scan?.candidates ?? []) {
      const key = c.app === "outlook" ? t("outlook_files") : `${t("thunderbird_profile", { name: c.group })}${c.account ? ` · ${c.account}` : ""}`;
      out.set(key, [...(out.get(key) ?? []), c]);
    }
    for (const list of out.values()) list.sort(byFolder);
    return [...out];
  }, [scan, t]);

  const selected = (scan?.candidates ?? []).filter((c) => ticked.has(c.handle));
  const selectedBooks = (scan?.books ?? []).filter((b) => ticked.has(b.handle));
  const selectedBytes = selected.reduce((n, c) => n + c.size, 0);
  const knownMessages = selected.reduce((n, c) => n + (c.messages ?? 0), 0);

  if (!bridge) return null;

  const find = async () => {
    setBusy(true);
    setNote(null);
    try {
      const result = await bridge.scan();
      if (!result.ok) {
        setNote(result.reason === "declined" ? t("scan_declined") : result.reason === "failed" ? t("scan_failed") : null);
        return;
      }
      setScan(result);
      onListing?.(true);
      setTicked(new Set([...result.candidates.filter(startsTicked).map((c) => c.handle), ...result.books.map((b) => b.handle)]));
    } catch {
      setNote(t("scan_failed"));
    } finally {
      setBusy(false);
    }
  };

  const confirm = async () => {
    setBusy(true);
    setNote(null);
    try {
      const result = await bridge.grant([...ticked]);
      if (!result.ok) {
        setNote(result.reason === "declined" ? t("read_declined") : result.reason === "invalid" ? t("read_failed") : null);
        return;
      }
      setScan(null);
      onListing?.(false);
      onPick({ jobId: result.jobId, files: result.files, contacts: result.contacts, refused: result.refused, thunderbirdRunning: result.thunderbirdRunning });
    } catch {
      setNote(t("read_failed"));
    } finally {
      setBusy(false);
    }
  };

  const toggle = (handle: string) => setTicked((prev) => {
    const next = new Set(prev);
    if (!next.delete(handle)) next.add(handle);
    return next;
  });
  const toggleAll = (handles: string[], on: boolean) => setTicked((prev) => {
    const next = new Set(prev);
    for (const h of handles) if (on) next.add(h); else next.delete(h);
    return next;
  });

  if (!scan) {
    return (
      <div data-testid="local-import-panel">
        <Button variant="outline" onClick={() => void find()} disabled={busy} data-testid="local-import-find">
          <Search className="me-2" aria-hidden="true" />
          {t("find")}
        </Button>
        <Text as="p" size="xs" tone="muted" className="mt-1">{t("find_hint")}</Text>
        {note && <Text as="p" role="status" tone="muted" className="mt-2" data-testid="local-import-note">{note}</Text>}
      </div>
    );
  }

  const nothing = scan.candidates.length === 0 && scan.books.length === 0;
  const ost = scan.refused.filter((r) => r.reason === "ost").map((r) => r.name);
  const inUse = scan.refused.filter((r) => r.reason === "in-use").map((r) => r.name);
  const hours = importHours({ bytes: selectedBytes, messages: knownMessages });

  return (
    <div className="space-y-3" data-testid="local-import-panel">
      {nothing && <Text as="p" role="status" tone="muted" data-testid="local-import-nothing">{t("nothing_found")}</Text>}
      {scan.incomplete && <p role="status" data-testid="local-import-incomplete">{t("scan_incomplete")}</p>}
      {scan.thunderbirdRunning && <ThunderbirdWarning t={t} />}
      {!nothing && (
        <DividedList as="div" className="max-h-72 overflow-y-auto" aria-label={t("found_list")} data-testid="local-import-list">
          {groups.map(([title, candidates]) => (
            <GroupList key={title} title={title} candidates={candidates} ticked={ticked} onToggle={toggle} onToggleAll={toggleAll} t={t} />
          ))}
          {scan.books.map((book: DesktopLocalImportBook) => (
            <div key={book.handle} className="flex items-center gap-2 px-3 py-2">
              <CheckboxField
                className="min-w-0 flex-1"
                label={<Text truncate>{t("address_book", { name: book.group })}</Text>}
                checked={ticked.has(book.handle)}
                onCheckedChange={() => toggle(book.handle)}
                data-testid="local-import-book"
              />
              <Text size="xs" tone="muted" numeric className="shrink-0">{t("contact_count", { count: book.contacts })}</Text>
            </div>
          ))}
        </DividedList>
      )}
      {selected.length > 0 && hours >= WORTH_SAYING_HOURS && (
        <p data-testid="local-import-estimate">
          {t("estimate", { size: formatFileSize(selectedBytes), time: durationText(t, durationWords(hours)) })}
        </p>
      )}
      {ost.length > 0 && (
        <Text as="p" tone="muted" data-testid="local-import-ost">
          {t("ost_refused", { names: ost.join(", ") })}
        </Text>
      )}
      {inUse.length > 0 && (
        <Text as="p" tone="muted" data-testid="local-import-in-use">
          {t("pst_in_use", { names: inUse.join(", ") })}
        </Text>
      )}
      {scan.calendars > 0 && <Text as="p" size="xs" tone="muted" data-testid="local-import-calendars">{t("calendars_left_out")}</Text>}
      {scan.candidates.some((c) => c.kind === "pst") && <Text as="p" size="xs" tone="muted">{t("pst_items_left_out")}</Text>}
      {note && <Text as="p" role="status" tone="muted" data-testid="local-import-note">{note}</Text>}
      <div className="flex gap-2">
        {!nothing && (
          <Button onClick={() => void confirm()} disabled={busy || ticked.size === 0} data-testid="local-import-confirm">
            {t("confirm", { count: selected.length + selectedBooks.length })}
          </Button>
        )}
        <Button variant="outline" onClick={() => { setScan(null); setNote(null); onListing?.(false); }} disabled={busy}>{t("back")}</Button>
      </div>
    </div>
  );
}

export { ThunderbirdWarning };
