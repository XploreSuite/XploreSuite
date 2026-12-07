"use client";

import { Fragment, useState } from "react";
import { useTranslations } from "next-intl";
import { Book, Check } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { OptionGroup, OptionList, OptionRow } from "@/components/ui/option-list";
import { Text } from "@/components/ui/text";
import type { AddressBook } from "@/lib/jmap/types";
import { useCollectionNames } from "@/hooks/use-collection-names";
import { groupCalendarsByAccount } from "@/lib/calendar-targets";
import { useAccountStore } from "@/stores/account-store";

interface AddressBookPickerDialogProps {
  isOpen: boolean;
  onClose: () => void;
  /** The books contacts can be moved to (writable ones). */
  addressBooks: AddressBook[];
  /** The book the contacts are in now, when they are all in one. */
  currentId?: string | null;
  count: number;
  onPick: (book: AddressBook) => void;
}

/** "Move to…" for contacts: pick the address book they go to. */
export function AddressBookPickerDialog({ isOpen, onClose, addressBooks, currentId, count, onPick }: AddressBookPickerDialogProps) {
  const shownName = useCollectionNames();
  const t = useTranslations("contacts");
  const [selected, setSelected] = useState<string | null>(null);
  const choice = addressBooks.find((b) => b.id === selected && b.id !== currentId) ?? null;
  // Under each account's address with several signed in (pim-p2-3).
  const accounts = useAccountStore((s) => s.accounts);
  const activeAccountId = useAccountStore((s) => s.activeAccountId);
  const groups = groupCalendarsByAccount(addressBooks, accounts, activeAccountId);

  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      title={t("address_books.move_title")}
      description={t("bulk.moving_contacts", { count })}
      onSubmit={(e) => {
        e.preventDefault();
        if (!choice) return;
        onPick(choice);
        onClose();
      }}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>{t("form.cancel")}</Button>
          <Button type="submit" disabled={!choice}>{t("address_books.move_here")}</Button>
        </>
      }
    >
      <OptionList label={t("address_books.title")} className="mt-4 max-h-80 overflow-y-auto">
        {groups.map((group) => {
          const rows = group.calendars.map((book) => {
            const isCurrent = book.id === currentId;
            const isSelected = selected === book.id;
            return (
              <OptionRow
                key={book.id}
                icon={<Book className="xs-ic" data-tone="muted" aria-hidden="true" />}
                selected={isSelected}
                disabled={isCurrent}
                onClick={() => setSelected(book.id)}
                onDoubleClick={() => { if (!isCurrent) { onPick(book); onClose(); } }}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span className="truncate flex-1" title={shownName.addressBook(book)}>{shownName.addressBook(book)}</span>
                  {book.isShared && book.accountName && (
                    <Text size="xs" tone="muted" truncate className="max-w-[40%]" title={book.accountName}>{book.accountName}</Text>
                  )}
                  {isSelected && <Check className="xs-ic" data-tone="primary" aria-hidden="true" />}
                </span>
              </OptionRow>
            );
          });
          return group.label ? (
            <OptionGroup
              key={group.key || "own"}
              label={group.label}
              labelProps={{ "data-testid": "address-book-account", title: group.label } as React.HTMLAttributes<HTMLDivElement>}
            >
              {rows}
            </OptionGroup>
          ) : (
            <Fragment key={group.key || "own"}>{rows}</Fragment>
          );
        })}
      </OptionList>
    </Dialog>
  );
}
