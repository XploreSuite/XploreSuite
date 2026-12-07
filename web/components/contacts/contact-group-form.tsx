"use client";

import { useState, useMemo, useEffect } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Avatar } from "@/components/ui/avatar";
import { AppSurface } from "@/components/ui/app-surface";
import { Banner } from "@/components/ui/banner";
import { Chip } from "@/components/ui/chip";
import { DividedList } from "@/components/ui/divided-list";
import { PickerRow } from "@/components/ui/picker-row";
import { SearchField } from "@/components/ui/search-field";
import { Text } from "@/components/ui/text";
import { useBottomControls } from "@/hooks/use-bottom-controls";
import type { ContactCard } from "@/lib/jmap/types";
import { getContactDisplayName, getContactPrimaryEmail } from "@/stores/contact-store";

interface ContactGroupFormProps {
  group?: ContactCard | null;
  individuals: ContactCard[];
  currentMemberIds?: string[];
  onSave: (name: string, memberIds: string[]) => Promise<void>;
  onCancel: () => void;
  /** Reports whether the form holds changes not yet saved. */
  onDirtyChange?: (dirty: boolean) => void;
}

export function ContactGroupForm({
  group,
  individuals,
  currentMemberIds = [],
  onSave,
  onCancel,
  onDirtyChange,
}: ContactGroupFormProps) {
  const t = useTranslations("contacts");
  const isEditing = !!group;

  const [name, setName] = useState(
    group ? getContactDisplayName(group) : ""
  );
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    new Set(currentMemberIds)
  );
  const [memberSearch, setMemberSearch] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [initial] = useState(() => ({ name, members: [...selectedIds].sort().join(",") }));
  const dirty = name !== initial.name || [...selectedIds].sort().join(",") !== initial.members;
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);
  const footerRef = useBottomControls();

  const filteredIndividuals = useMemo(() => {
    if (!memberSearch) return individuals;
    const lower = memberSearch.toLowerCase();
    return individuals.filter((c) => {
      const n = getContactDisplayName(c).toLowerCase();
      const e = getContactPrimaryEmail(c).toLowerCase();
      return n.includes(lower) || e.includes(lower);
    });
  }, [individuals, memberSearch]);

  const toggleMember = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    setSelectedIds(next);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError(t("groups.name_required"));
      return;
    }

    setIsSaving(true);
    try {
      await onSave(name.trim(), Array.from(selectedIds));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("groups.save_failed"));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col h-full">
      <AppSurface surface="none" edge="bottom" data-window-top-row="" className="px-6 py-4">
        <Text as="h2" size="lg" weight="semibold">
          {isEditing ? t("groups.edit") : t("groups.create")}
        </Text>
      </AppSurface>

      <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
        {error && (
          <Banner role="alert" variant="danger" layout="callout">
            {error}
          </Banner>
        )}

        <div>
          <Text as="label" size="sm" tone="muted" className="mb-1 block">
            {t("groups.name_label")}
          </Text>
          <Input
            aria-label={t("groups.name_label")}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t("groups.name_placeholder")}
            autoFocus
          />
        </div>

        <div>
          <Text as="label" size="sm" tone="muted" className="mb-2 block">
            {t("groups.members_label")} ({selectedIds.size})
          </Text>
          <SearchField
            aria-label={t("groups.search_members")}
            placeholder={t("groups.search_members")}
            value={memberSearch}
            onValueChange={setMemberSearch}
            wrapperClassName="mb-2"
          />

          <DividedList as="div" className="max-h-64 overflow-y-auto">
            {filteredIndividuals.length === 0 ? (
              <Text as="div" size="sm" tone="muted" className="px-4 py-6 text-center">
                {t("empty_search")}
              </Text>
            ) : (
              filteredIndividuals.map((contact) => {
                const cName = getContactDisplayName(contact);
                const cEmail = getContactPrimaryEmail(contact);
                const isSelected = selectedIds.has(contact.id);
                return (
                  <PickerRow
                    key={contact.id}
                    role="button"
                    aria-pressed={isSelected}
                    mark={isSelected ? "check" : undefined}
                    onClick={() => toggleMember(contact.id)}
                    icon={<Avatar name={cName} email={cEmail} size="sm" />}
                    className="w-full"
                  >
                    <span className="flex min-w-0 flex-col">
                      <Text weight="medium" truncate>{cName}</Text>
                      {cEmail && (
                        <Text size="xs" tone="muted" truncate>{cEmail}</Text>
                      )}
                    </span>
                  </PickerRow>
                );
              })
            )}
          </DividedList>
        </div>

        {selectedIds.size > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {Array.from(selectedIds).map((id) => {
              const contact = individuals.find((c) => c.id === id);
              if (!contact) return null;
              return (
                <Chip
                  key={id}
                  onRemove={() => toggleMember(id)}
                  removeLabel={t("groups.remove_member", { name: getContactDisplayName(contact) })}
                >
                  {getContactDisplayName(contact)}
                </Chip>
              );
            })}
          </div>
        )}
      </div>

      {/* Toasts sit above Save and Cancel, not on them. */}
      <AppSurface ref={footerRef} surface="none" edge="top" className="flex items-center justify-end gap-2 px-6 py-4">
        <Button type="button" variant="outline" onClick={onCancel} disabled={isSaving}>
          {t("form.cancel")}
        </Button>
        <Button type="submit" disabled={isSaving}>
          {isSaving ? (isEditing ? t("form.updating") : t("form.creating")) : t("form.save")}
        </Button>
      </AppSurface>
    </form>
  );
}
