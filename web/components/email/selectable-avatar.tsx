"use client";

import type { ComponentProps, MouseEvent } from "react";
import { Avatar } from "@/components/ui/avatar";
import { AvatarCheck } from "@/components/ui/avatar-check";

type SelectableAvatarProps = ComponentProps<typeof Avatar> & {
  /** Whether the underlying message/thread is currently selected. */
  checked: boolean;
  /**
   * Toggle selection. The wrapper stops propagation so the row is not opened.
   * Receives the click event so callers can honour shift-click range selection.
   */
  onToggle: (e: MouseEvent<HTMLButtonElement>) => void;
  /** Accessible label for the selection control. */
  selectLabel?: string;
};

/**
 * Avatar that doubles as a selection control, Thunderbird-style: clicking the
 * avatar toggles the message/thread into the current selection instead of
 * opening it. A check overlay appears on hover (hinting it is clickable) and
 * stays visible while the row is selected.
 */
export function SelectableAvatar({
  checked,
  onToggle,
  selectLabel,
  className,
  ...avatarProps
}: SelectableAvatarProps) {
  return (
    <AvatarCheck
      checked={checked}
      label={selectLabel}
      onClick={(e) => {
        e.stopPropagation();
        onToggle(e);
      }}
      className={className}
    >
      <Avatar {...avatarProps} />
    </AvatarCheck>
  );
}
