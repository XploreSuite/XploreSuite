"use client";

import { useTranslations } from "next-intl";
import { Merge, Users } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { DividedList } from "@/components/ui/divided-list";
import { EmptyState } from "@/components/ui/empty-state";
import { ListRow } from "@/components/ui/list-row";
import { Text } from "@/components/ui/text";
import type { AddressBook, ContactCard } from "@/lib/jmap/types";
import { getContactDisplayName, getContactPrimaryEmail } from "@/stores/contact-store";
import { useCollectionNames } from "@/hooks/use-collection-names";

interface ContactDuplicatesViewProps {
  groups: ContactCard[][];
  addressBooks: AddressBook[];
  onMerge: (cards: ContactCard[]) => void;
  onOpen: (id: string) => void;
}

/** "Possible duplicates": cards with the same name, address or phone, each set with its own Merge. */
export function ContactDuplicatesView({ groups, addressBooks, onMerge, onOpen }: ContactDuplicatesViewProps) {
  const t = useTranslations("ux_pim_cimport");
  const shownName = useCollectionNames();
  const bookNames = (card: ContactCard) => Object.keys(card.addressBookIds ?? {})
    .filter((id) => card.addressBookIds[id])
    .map((id) => addressBooks.find((b) => b.id === id))
    .map((book) => (book ? shownName.addressBook(book) : null))
    .filter(Boolean)
    .join(", ");

  return (
    <div className="flex flex-col h-full" data-testid="contact-duplicates">
      <div className="px-6 py-4 border-b">
        <Text as="h2" size="lg" weight="semibold">{t("duplicates_title")}</Text>
        <Text as="p" size="sm" tone="muted" className="mt-1">{t("duplicates_hint")}</Text>
      </div>
      {groups.length === 0 ? (
        <EmptyState compact icon={Users} title={t("duplicates_none")} />
      ) : (
        <ul className="flex-1 overflow-y-auto p-4 space-y-3">
          {groups.map((group) => (
            <li key={group.map((c) => c.id).join("|")}>
              {/* One bordered set: its cards (library rows, each a button), then its Merge. */}
              <DividedList as="div">
                <ul>
                  {group.map((card) => {
                    const name = getContactDisplayName(card);
                    const email = getContactPrimaryEmail(card);
                    const phone = Object.values(card.phones ?? {})[0]?.number;
                    const book = bookNames(card);
                    return (
                      <li key={card.id}>
                        <ListRow
                          onClick={() => onOpen(card.id)}
                          from={name || email || "-"}
                          snippet={[name ? email : "", phone, book].filter(Boolean).join(" · ")}
                        />
                      </li>
                    );
                  })}
                </ul>
                <div className="flex justify-end px-3 py-2">
                  <Button size="sm" variant="secondary" onClick={() => onMerge(group)} leadingIcon={<Merge className="xs-ic" aria-hidden="true" />}>
                    {t("merge_selected")}
                  </Button>
                </div>
              </DividedList>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
