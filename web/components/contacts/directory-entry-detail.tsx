"use client";

import { useTranslations } from "next-intl";
import { Mail, UserPlus, BookUser, Printer } from "@/components/icons";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { KeyValueList } from "@/components/ui/key-value";
import { Text } from "@/components/ui/text";
import { ToolbarButton } from "@/components/ui/toolbar";
import type { DirectoryEntry } from "@/stores/contact-store";

interface DirectoryEntryDetailProps {
  entry: DirectoryEntry | null;
  onCompose: (entry: DirectoryEntry) => void;
  onAddToContacts: (entry: DirectoryEntry) => void;
  /** Print the entry on a sheet of its own. */
  onPrint?: (entry: DirectoryEntry) => void;
}

/** Read-only view of one directory entry. */
export function DirectoryEntryDetail({ entry, onCompose, onAddToContacts, onPrint }: DirectoryEntryDetailProps) {
  const t = useTranslations("contacts.directory");
  const tCommon = useTranslations("common");

  if (!entry) {
    return (
      <EmptyState icon={BookUser} title={t("select_hint")} className="h-full" />
    );
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="flex flex-col items-center gap-3 px-6 pt-10 pb-6 text-center border-b">
        <Avatar name={entry.name} email={entry.email} size="lg" />
        <div className="min-w-0 max-w-full">
          <Text as="h2" size="lg" weight="semibold" className="break-words">{entry.name}</Text>
          {entry.type && (
            <Text as="p" size="xs" tone="muted" className="mt-0.5">{t(`type.${entry.type}`)}</Text>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          <Button size="xs" className="gap-1.5" onClick={() => onCompose(entry)}>
            <Mail />
            {t("write_email")}
          </Button>
          <Button size="xs" variant="secondary" className="gap-1.5" onClick={() => onAddToContacts(entry)}>
            <UserPlus />
            {t("add_to_contacts")}
          </Button>
          {onPrint && (
            <ToolbarButton label={tCommon("print")} onClick={() => onPrint(entry)}>
              <Printer />
            </ToolbarButton>
          )}
        </div>
      </div>
      <KeyValueList
        layout="stacked"
        className="px-6 py-4"
        items={[{ label: t("email"), value: <span className="break-all select-text">{entry.email}</span> }]}
      />
      <Text as="p" size="xs" tone="muted" className="px-6 pb-6">{t("read_only_note")}</Text>
    </div>
  );
}
