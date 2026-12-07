"use client";

import { useCallback, useRef, type DragEvent } from "react";
import { useLongPress } from "@/hooks/use-long-press";
import { useTranslations } from "next-intl";
import { Avatar } from "@/components/ui/avatar";
import { Checkbox } from "@/components/ui/checkbox";
import { ListRow } from "@/components/ui/list-row";
import type { ContactCard } from "@/lib/jmap/types";
import { getContactDisplayName, getContactPhotoRef, getContactPrimaryEmail } from "@/stores/contact-store";
import { densityShowsAvatar, type Density } from "@/lib/density";

interface ContactListItemProps {
  contact: ContactCard;
  isSelected: boolean;
  isChecked: boolean;
  hasSelection: boolean;
  density: Density;
  selectedContactIds: Set<string>;
  onClick: (e: React.MouseEvent) => void;
  onCheckboxClick: (e: React.MouseEvent) => void;
  onContextMenu?: (e: React.MouseEvent, contact: ContactCard) => void;
  /** The keyboard cursor: the row that takes Tab and shows a focus ring. */
  isFocused?: boolean;
  onFocus?: () => void;
  /** Long-press on touch: the row's menu, as right-click does (R7). */
  onLongPress?: (row: HTMLElement) => void;
  /** The row's menu is open: it keeps the hover colour, so it's clear whose menu it is. */
  isMenuTarget?: boolean;
}

export function ContactListItem({ contact, isSelected, isChecked, hasSelection, density, selectedContactIds, onClick, onCheckboxClick, onContextMenu, isFocused = false, onFocus, onLongPress, isMenuTarget = false }: ContactListItemProps) {
  const rowRef = useRef<HTMLElement>(null);
  const longPress = useLongPress(() => {
    if (rowRef.current) onLongPress?.(rowRef.current);
  }, !!onLongPress);
  const t = useTranslations("contacts");
  const name = getContactDisplayName(contact);
  const email = getContactPrimaryEmail(contact);
  const org = contact.organizations
    ? Object.values(contact.organizations)[0]?.name
    : undefined;

  const handleDragStart = useCallback((e: DragEvent<HTMLElement>) => {
    // Drag all selected contacts if this one is selected, otherwise just this one
    const ids = selectedContactIds.has(contact.id)
      ? Array.from(selectedContactIds)
      : [contact.id];

    e.dataTransfer.effectAllowed = "copyMove";
    e.dataTransfer.setData("application/x-contact-ids", JSON.stringify(ids));
    e.dataTransfer.setData("text/plain", name || email || contact.id);

    // Custom drag preview
    const preview = document.createElement("div");
    preview.style.cssText = `
      position: fixed; top: -9999px; left: 0;
      padding: 8px 16px; background-color: var(--color-primary, #3b82f6);
      color: var(--color-primary-foreground, #ffffff); border-radius: 8px;
      box-shadow: var(--xs-shadow-pop); font-size: 14px; font-weight: 500;
      z-index: 9999; white-space: nowrap; pointer-events: none;
    `;
    preview.textContent = ids.length === 1 && name ? name : t("drag_count", { count: ids.length });
    document.body.appendChild(preview);
    e.dataTransfer.setDragImage(preview, 0, 0);
    requestAnimationFrame(() => preview.remove());
  }, [contact.id, name, email, selectedContactIds, t]);

  return (
    <ListRow
      ref={rowRef}
      {...(onLongPress ? longPress.handlers : {})}
      layout="free"
      rowRole="option"
      checked={isChecked}
      aria-selected={isSelected || isChecked}
      tabIndex={isFocused ? 0 : -1}
      data-contact-id={contact.id}
      data-menu-open={isMenuTarget || undefined}
      onFocus={onFocus}
      draggable
      onDragStart={handleDragStart}
      onClick={onClick}
      onContextMenu={onContextMenu ? (e) => onContextMenu(e, contact) : undefined}
      className="select-none"
      style={{ paddingInline: '16px', paddingBlock: 'var(--density-item-py)' }}
    >
      <div className="flex items-center" style={{ gap: 'var(--density-item-gap)' }}>
        {hasSelection && (
          <span className="flex flex-shrink-0 p-1">
            <Checkbox
              checked={isChecked}
              aria-label={t("select_contact", { name: name || email || "-" })}
              onClick={onCheckboxClick}
            />
          </span>
        )}

        {densityShowsAvatar(density) && (
          <Avatar name={name} email={email} contactPhoto={getContactPhotoRef(contact) ?? null} size="sm" className="flex-shrink-0" />
        )}

        <div className="flex-1 min-w-0">
          <span className="xs-row-from">
            {name || email || "-"}
          </span>
          {density !== 'extra-compact' && email && name && (
            <span className="xs-row-snip">{email}</span>
          )}
          {density === 'comfortable' && org && (
            <span className="xs-row-snip">{org}</span>
          )}
        </div>
      </div>
    </ListRow>
  );
}
