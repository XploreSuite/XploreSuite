"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { TabButton, TabPanel, TabStrip } from "@/components/ui/tabs";
import { Text } from "@/components/ui/text";
import type { IJMAPClient } from "@/lib/jmap/client-interface";
import type { ContactCard } from "@/lib/jmap/types";
import { useContactStore, getContactDisplayName, type DirectoryEntry } from "@/stores/contact-store";
import { DirectoryBrowser, directoryKey } from "./directory-browser";

export type RecipientField = "to" | "cc" | "bcc";

type PickerTab = "contacts" | "directory";

interface DirectoryPickerDialogProps {
  client: IJMAPClient | null;
  onClose: () => void;
  /** Called with the checked entries in list order; the dialog closes afterwards. */
  onAdd: (field: RecipientField, entries: DirectoryEntry[]) => void;
}

/** Every address of the user's own contacts, one row each; groups are left out. */
export function contactEntries(contacts: ContactCard[]): DirectoryEntry[] {
  const seen = new Set<string>();
  const entries: DirectoryEntry[] = [];
  for (const contact of contacts) {
    if (contact.kind === "group") continue;
    const name = getContactDisplayName(contact);
    for (const email of Object.values(contact.emails ?? {})) {
      const address = email?.address?.trim();
      if (!address) continue;
      const entry = { id: `${contact.id}:${address}`, name: name || address, email: address };
      if (seen.has(directoryKey(entry))) continue;
      seen.add(directoryKey(entry));
      entries.push(entry);
    }
  }
  return entries;
}

/**
 * The composer's recipient picker: the user's own contacts, and the server's
 * directory (other accounts) on a tab of its own where the server has one.
 * It used to list only the directory, without the contacts autocomplete offers.
 */
export function DirectoryPickerDialog({ client, onClose, onAdd }: DirectoryPickerDialogProps) {
  const t = useTranslations("contacts.directory");
  const tSend = useTranslations("compose_send");
  const contacts = useContactStore((s) => s.contacts);
  const ownEntries = useMemo(() => contactEntries(contacts ?? []), [contacts]);
  const hasDirectory = !!client?.supportsPrincipals?.();
  // Contacts first; straight to the directory for someone who has none.
  const [tab, setTab] = useState<PickerTab>(() => (ownEntries.length === 0 && hasDirectory ? "directory" : "contacts"));
  const [selected, setSelected] = useState<Set<string>>(() => new Set());

  const add = (field: RecipientField) => {
    // Checked on either tab, each address once.
    const pool = [...ownEntries, ...useContactStore.getState().directoryPrincipals];
    const seen = new Set<string>();
    const entries = pool.filter((e) => {
      const key = directoryKey(e);
      if (!selected.has(key) || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    if (entries.length === 0) return;
    onAdd(field, entries);
    onClose();
  };

  const tabButton = (value: PickerTab, label: string) => (
    <TabButton
      id={`recipient-picker-tab-${value}`}
      selected={tab === value}
      controls="recipient-picker-panel"
      onClick={() => setTab(value)}
    >
      {label}
    </TabButton>
  );

  const browser = (
    <DirectoryBrowser
      // A fresh search and first page on each tab.
      key={tab}
      client={client}
      selected={selected}
      onSelectedChange={setSelected}
      autoFocusSearch
      className="flex-1"
      {...(tab === "contacts"
        ? {
            entries: ownEntries,
            labels: {
              list: tSend("tab_contacts"),
              emptyTitle: tSend("contacts_empty_title"),
              emptyHint: tSend("contacts_empty_hint"),
              noMatch: tSend("contacts_no_match"),
            },
          }
        : {})}
    />
  );

  return (
    <Dialog
      isOpen
      onClose={onClose}
      title={tSend("picker_title")}
      size="lg"
      testId="directory-picker-dialog"
      // The list fills the dialog: the browser scrolls its rows, the body does not pad.
      className="h-[80vh] max-h-[640px]"
      bodyClassName="p-0 flex-1 min-h-0 flex flex-col overflow-hidden"
      // Edge to edge on purpose: the tabs draw their outline inside, the search sits in a padded toolbar.
      bodyRingRoom={false}
      footer={
        <>
          <Text size="xs" tone="muted" numeric className="me-auto">
            {t("selected_count", { count: selected.size })}
          </Text>
          <Button size="sm" variant="ghost" onClick={onClose}>{t("cancel")}</Button>
          <Button size="sm" variant="secondary" disabled={selected.size === 0} onClick={() => add("bcc")}>{t("add_bcc")}</Button>
          <Button size="sm" variant="secondary" disabled={selected.size === 0} onClick={() => add("cc")}>{t("add_cc")}</Button>
          <Button size="sm" disabled={selected.size === 0} onClick={() => add("to")}>{t("add_to")}</Button>
        </>
      }
    >
      {hasDirectory ? (
        <>
          <TabStrip className="px-3">
            {tabButton("contacts", tSend("tab_contacts"))}
            {tabButton("directory", tSend("tab_directory"))}
          </TabStrip>
          <TabPanel id="recipient-picker-panel" labelledBy={`recipient-picker-tab-${tab}`} tabIndex={-1} className="flex-1 min-h-0 flex flex-col">
            {browser}
          </TabPanel>
        </>
      ) : (
        <div id="recipient-picker-panel" className="flex-1 min-h-0 flex flex-col">
          {browser}
        </div>
      )}
    </Dialog>
  );
}
