"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import { useTranslations } from "next-intl";
import { FileText, AlertTriangle, Check } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { DividedList } from "@/components/ui/divided-list";
import { EmptyState } from "@/components/ui/empty-state";
import { FileDrop } from "@/components/ui/file-drop";
import { NativeSelect } from "@/components/ui/native-select";
import { PickerRow } from "@/components/ui/picker-row";
import { Radio, RadioGroup } from "@/components/ui/radio-group";
import { Table } from "@/components/ui/table";
import { Text } from "@/components/ui/text";
import { parseVCard, detectDuplicates } from "@/lib/vcard";
import {
  CSV_TARGET_GROUPS, csvToContacts, decodeCsvBytes, isCsvFile, matchColumns, readCsv,
  type CsvColumn, type CsvTable, type CsvTarget,
} from "@/lib/contacts/csv-import";
import type { AddressBook, ContactCard } from "@/lib/jmap/types";
import { getContactDisplayName, getContactPrimaryEmail, TRUSTED_SENDERS_BOOK_NAME } from "@/stores/contact-store";
import { isOfflineNow } from "@/lib/offline/state";
import { useCollectionNames } from "@/hooks/use-collection-names";
import { AccountGroupedOptions } from "@/components/calendar/calendar-select";

interface ContactImportDialogProps {
  existingContacts: ContactCard[];
  onImport: (contacts: ContactCard[], addressBookId?: string) => Promise<number>;
  onClose: () => void;
  /** A file opened from the OS: read at once, as if picked here. */
  initialFile?: File | null;
  /** Books the cards can go into; "Import into" shows when there are two or more. */
  addressBooks?: AddressBook[];
  /** The book open in Contacts: "Import into" starts there. */
  defaultAddressBookId?: string;
  /**
   * Done: the dialog closes and the caller says so (a toast with Show) instead of a
   * page of its own that only has Close. Without it the dialog shows the count.
   */
  onImported?: (count: number, addressBookId?: string) => void;
  /**
   * "Update the existing contacts" for rows already in Contacts (pim-p3-15): what the
   * file has goes into the card it matched. Resolves how many were updated.
   */
  onUpdateExisting?: (pairs: Array<{ existingId: string; card: ContactCard }>) => Promise<number>;
}

/** The file's bytes; jsdom's File has no arrayBuffer(). */
function readBytes(file: File): Promise<Uint8Array> {
  if (typeof file.arrayBuffer === "function") return file.arrayBuffer().then((b) => new Uint8Array(b));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(file);
  });
}

/** "adr.home.street" → "t_street"; "phone.fax.home" → "t_phone_fax_home". */
function targetKey(target: CsvTarget): string {
  if (target.startsWith("adr.")) return `t_${target.split(".")[2]}`;
  return `t_${target.replace(/\./g, "_")}`;
}

export function ContactImportDialog({
  existingContacts,
  onImport,
  onClose,
  initialFile,
  addressBooks: allBooks = [],
  defaultAddressBookId,
  onImported,
  onUpdateExisting,
}: ContactImportDialogProps) {
  // The app's own Trusted Senders book isn't one the sidebar shows, so it isn't offered here (pim-p3-15).
  const addressBooks = allBooks.filter((book) => book.isShared || book.name !== TRUSTED_SENDERS_BOOK_NAME);
  const tPc = useTranslations("ux_p3_pim_pc");
  const existingIds = new Set(existingContacts.map((c) => c.id));
  // Skip the rows already in Contacts, or put what they have into the cards they matched.
  const [dupeMode, setDupeMode] = useState<"skip" | "update">("skip");
  const t = useTranslations("contacts");
  const shownName = useCollectionNames();
  const tCsv = useTranslations("ux_pim_cimport");
  const tLaunch = useTranslations("pwaLaunch");
  const [parsed, setParsed] = useState<ContactCard[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [duplicates, setDuplicates] = useState<Map<number, string>>(new Map());
  const [isImporting, setIsImporting] = useState(false);
  const [result, setResult] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  // A CSV file waits for its columns to be matched before the preview.
  const [csv, setCsv] = useState<{ table: CsvTable; fileName: string } | null>(null);
  const [columns, setColumns] = useState<CsvColumn[]>([]);
  const [matching, setMatching] = useState(false);
  const pickBook = () => {
    if (defaultAddressBookId && addressBooks.some((b) => b.id === defaultAddressBookId)) return defaultAddressBookId;
    return (addressBooks.find((b) => b.isDefault) ?? addressBooks[0])?.id ?? "";
  };
  const [bookId, setBookId] = useState(pickBook);

  const showCards = useCallback((contacts: ContactCard[]) => {
    const dupes = detectDuplicates(existingContacts, contacts);
    setParsed(contacts);
    setDuplicates(dupes);
    setDupeMode("skip");
    const initialSelected = new Set<number>();
    contacts.forEach((_, idx) => {
      if (!dupes.has(idx)) initialSelected.add(idx);
    });
    setSelected(initialSelected);
  }, [existingContacts]);

  const readFile = useCallback(async (file: File) => {
    setError(null);
    setResult(null);

    if (file.size > 5 * 1024 * 1024) {
      setError(t("import.file_too_large"));
      return;
    }

    if (isCsvFile(file)) {
      try {
        const table = readCsv(decodeCsvBytes(await readBytes(file)));
        if (table.headers.length === 0 || table.rows.length === 0) {
          setError(t("import.no_contacts"));
          return;
        }
        setCsv({ table, fileName: file.name });
        setColumns(matchColumns(table));
        setMatching(true);
      } catch (error) {
        console.error('Failed to read CSV:', error);
        setError(tCsv("parse_error"));
      }
      return;
    }

    try {
      const text = await file.text();
      const contacts = parseVCard(text);

      if (contacts.length === 0) {
        setError(t("import.no_contacts"));
        return;
      }

      showCards(contacts);
    } catch (error) {
      console.error('Failed to parse vCard:', error);
      setError(t("import.parse_error"));
    }
  }, [t, tCsv, showCards]);

  const initialFileRead = useRef(false);
  useEffect(() => {
    if (!initialFile || initialFileRead.current) return;
    initialFileRead.current = true;
    void readFile(initialFile);
  }, [initialFile, readFile]);

  const toggleSelect = (idx: number) => {
    const next = new Set(selected);
    if (next.has(idx)) {
      next.delete(idx);
    } else {
      next.add(idx);
    }
    setSelected(next);
  };

  const selectAll = () => {
    setSelected(new Set(parsed.map((_, i) => i)));
  };

  const deselectAll = () => {
    setSelected(new Set());
  };

  const setTarget = (index: number, target: CsvTarget) => {
    setColumns((cols) => cols.map((c) => (c.index === index ? { ...c, target } : c)));
  };

  const anyColumnMatched = columns.some((c) => c.target !== "skip" && c.target !== "type");

  const continueFromColumns = () => {
    if (!csv) return;
    const contacts = csvToContacts(csv.table, columns);
    if (contacts.length === 0) {
      setError(t("import.no_contacts"));
      return;
    }
    setError(null);
    setMatching(false);
    showCards(contacts);
  };

  const backToColumns = () => {
    setParsed([]);
    setError(null);
    setMatching(true);
  };

  const backToFile = () => {
    setCsv(null);
    setColumns([]);
    setMatching(false);
    setError(null);
  };

  /** A row that matched a card already in Contacts (not only an earlier row of the file). */
  const updatesExisting = (idx: number) => {
    const match = duplicates.get(idx);
    return dupeMode === "update" && !!onUpdateExisting && match !== undefined && existingIds.has(match);
  };
  const existingDupes = [...duplicates.entries()].filter(([, id]) => existingIds.has(id)).map(([idx]) => idx);

  const chooseDupeMode = (mode: "skip" | "update") => {
    setDupeMode(mode);
    setSelected((current) => {
      const next = new Set(current);
      for (const idx of existingDupes) {
        if (mode === "update") next.add(idx);
        else next.delete(idx);
      }
      return next;
    });
  };

  const handleImport = async () => {
    const chosen = parsed.map((card, idx) => ({ card, idx })).filter(({ idx }) => selected.has(idx));
    if (chosen.length === 0) return;
    const toImport = chosen.filter(({ idx }) => !updatesExisting(idx)).map(({ card }) => card);
    const toUpdate = chosen.filter(({ idx }) => updatesExisting(idx)).map(({ card, idx }) => ({ existingId: duplicates.get(idx)!, card }));

    setIsImporting(true);
    try {
      const target = addressBooks.length > 0 && bookId ? bookId : undefined;
      const count = (toImport.length > 0 ? await onImport(toImport, target) : 0)
        + (toUpdate.length > 0 && onUpdateExisting ? await onUpdateExisting(toUpdate) : 0);
      if (onImported) {
        onClose();
        onImported(count, target);
        return;
      }
      setResult(count);
    } catch (error) {
      console.error('Failed to import contacts:', error);
      setError(isOfflineNow() ? tLaunch("contacts_need_server") : t("import.failed"));
    } finally {
      setIsImporting(false);
    }
  };

  const errorBanner = error && (
    <Banner role="alert" variant="danger" layout="callout" icon={<AlertTriangle className="xs-ic" />}>
      {error}
    </Banner>
  );

  const groupLabel = (id: string) => tCsv(`group_${id.replace(".", "_")}`);
  const optionLabel = (groupId: string, target: CsvTarget) => target.startsWith("adr.")
    ? tCsv("address_field", { group: groupLabel(groupId), part: tCsv(targetKey(target)) })
    : tCsv(targetKey(target));

  const footer = result !== null ? undefined : matching ? (
    <>
      <Button variant="outline" onClick={backToFile} className="me-auto">
        {tCsv("back")}
      </Button>
      <Button variant="outline" onClick={onClose}>
        {t("form.cancel")}
      </Button>
      <Button onClick={continueFromColumns} disabled={!anyColumnMatched}>
        {tCsv("continue")}
      </Button>
    </>
  ) : parsed.length > 0 ? (
    <>
      {csv && (
        <Button variant="outline" onClick={backToColumns} disabled={isImporting}>
          {tCsv("back")}
        </Button>
      )}
      <Text as="p" size="sm" tone="muted" className="me-auto self-center">
        {t("import.selected", { count: selected.size })}
      </Text>
      <Button variant="outline" onClick={onClose} disabled={isImporting}>
        {t("form.cancel")}
      </Button>
      <Button onClick={handleImport} disabled={isImporting || selected.size === 0}>
        {isImporting ? t("import.importing") : t("import.import_button")}
      </Button>
    </>
  ) : undefined;

  return (
    <Dialog
      isOpen
      onClose={onClose}
      title={t("import.title")}
      size="lg"
      // Picked cards and matched columns are not thrown away by a stray click outside.
      dirty={(parsed.length > 0 || matching) && result === null}
      footer={footer}
    >
      <div className="space-y-4 pt-4">
        {result !== null ? (
          <EmptyState
            icon={Check}
            title={t("import.success", { count: result })}
            actions={
              <Button variant="outline" size="sm" onClick={onClose}>
                {t("import.close")}
              </Button>
            }
          />
        ) : matching && csv ? (
          <>
            {errorBanner}
            <div>
              <Text as="h3" size="sm" weight="medium">{tCsv("columns_title")}</Text>
              <Text as="p" size="sm" tone="muted" className="mt-1">{tCsv("columns_hint", { file: csv.fileName })}</Text>
            </div>
            <Table
              data-testid="csv-columns"
              caption={tCsv("columns_title")}
              captionHidden
              stickyHeader
              maxHeight="24rem"
              manualSort
              rows={columns}
              rowKey={(col) => String(col.index)}
              columns={[
                {
                  key: "column",
                  header: tCsv("column"),
                  rowHeader: true,
                  width: "12rem",
                  cell: (col) => (
                    <Text tone={col.target === "skip" ? "muted" : "inherit"} truncate title={col.header}>{col.header || "-"}</Text>
                  ),
                },
                {
                  key: "sample",
                  header: tCsv("sample"),
                  width: "12rem",
                  cell: (col) => (
                    <Text tone={col.target === "skip" ? "muted" : "inherit"} truncate title={col.sample}>{col.sample}</Text>
                  ),
                },
                {
                  key: "field",
                  header: tCsv("field"),
                  cell: (col) => (
                    <NativeSelect
                      size="sm"
                      aria-label={col.header}
                      value={col.target}
                      onChange={(e) => setTarget(col.index, e.target.value as CsvTarget)}
                      wrapperClassName="w-full"
                    >
                      <option value="skip">{tCsv("skip")}</option>
                      {CSV_TARGET_GROUPS.map((group) => (
                        <optgroup key={group.id} label={groupLabel(group.id)}>
                          {group.targets.map((target) => (
                            <option key={target} value={target}>{optionLabel(group.id, target)}</option>
                          ))}
                        </optgroup>
                      ))}
                    </NativeSelect>
                  ),
                },
              ]}
            />
            {!anyColumnMatched && <Text as="p" size="sm" tone="muted">{tCsv("no_columns")}</Text>}
          </>
        ) : parsed.length === 0 ? (
          <>
            <FileDrop
              files={[]}
              accept=".vcf,.vcard,.csv,text/csv"
              filterOnly
              hideList
              title={tCsv("file_hint")}
              description={tCsv("file_types")}
              onFilesChange={(files) => { if (files[0]) void readFile(files[0]); }}
            />

            {errorBanner}
          </>
        ) : (
          <>
            {errorBanner}

            {addressBooks.length > 1 && (
              <Text as="label" size="sm" className="flex items-center gap-3">
                <Text weight="medium" className="shrink-0">{tCsv("import_into")}</Text>
                <NativeSelect
                  size="sm"
                  value={bookId}
                  onChange={(e) => setBookId(e.target.value)}
                  wrapperClassName="flex-1 min-w-0"
                >
                  <AccountGroupedOptions
                    items={addressBooks}
                    label={(book) => (book.isShared && book.accountName ? `${shownName.addressBook(book)} (${book.accountName})` : shownName.addressBook(book))}
                  />
                </NativeSelect>
              </Text>
            )}

            <div className="flex items-center justify-between">
              <Text as="p" size="sm" tone="muted">
                {t("import.found", { count: parsed.length })}
              </Text>
              <div className="flex gap-2">
                <Button variant="ghost" size="sm" onClick={selectAll}>
                  {t("import.select_all")}
                </Button>
                <Button variant="ghost" size="sm" onClick={deselectAll}>
                  {t("import.deselect_all")}
                </Button>
              </div>
            </div>

            {onUpdateExisting && existingDupes.length > 0 && (
              <RadioGroup
                data-testid="import-duplicates-choice"
                label={tPc("dupes_legend", { count: existingDupes.length })}
                orientation="horizontal"
                name="import-dupes"
                value={dupeMode}
                onValueChange={(mode) => chooseDupeMode(mode as typeof dupeMode)}
              >
                <Radio value="skip" label={tPc("dupes_skip")} />
                <Radio value="update" label={tPc("dupes_update")} />
              </RadioGroup>
            )}

            <DividedList as="div" className="max-h-96 overflow-y-auto">
              {parsed.map((contact, idx) => {
                const cName = getContactDisplayName(contact);
                const cEmail = getContactPrimaryEmail(contact);
                const isDupe = duplicates.has(idx);
                const isSelected = selected.has(idx);

                return (
                  <PickerRow
                    key={idx}
                    role="button"
                    aria-pressed={isSelected}
                    mark={isSelected ? "check" : undefined}
                    onClick={() => toggleSelect(idx)}
                    icon={<FileText className="xs-ic" data-tone="muted" aria-hidden />}
                    className="w-full"
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <span className="flex min-w-0 flex-1 flex-col">
                        <Text weight="medium" truncate>{cName || cEmail || "-"}</Text>
                        {cEmail && cName && (
                          <Text size="xs" tone="muted" truncate>{cEmail}</Text>
                        )}
                      </span>
                      {isDupe && (
                        <Badge variant="warning" className="flex-shrink-0">
                          {isSelected && updatesExisting(idx) ? tPc("dupes_updates") : t("import.duplicate")}
                        </Badge>
                      )}
                    </span>
                  </PickerRow>
                );
              })}
            </DividedList>
          </>
        )}
      </div>
    </Dialog>
  );
}
