"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from "@/components/icons";
import { GroupToggle } from "@/components/ui/group-toggle";
import { IconButton } from "@/components/ui/icon-button";
import { ListBar } from "@/components/ui/list-bar";
import { Text } from "@/components/ui/text";

interface MvListSectionHeaderProps {
  title: string;
  collapsed: boolean;
  onToggle: () => void;
  /** Rows the section shows and how many it has in all, for the range readout. */
  shown: number;
  total: number;
  /** Where the shown rows start among all of them (0 is the first). */
  position?: number;
  /**
   * Arrows to page through the section, as Gmail has them (#1791): drawn
   * when `paged`, each one only working while it has a handler.
   */
  paged?: boolean;
  onNewer?: () => Promise<void> | void;
  onOlder?: () => Promise<void> | void;
}

/** A section of Mountain View's "Unread first" inbox: "Unread" or "Everything else", folding as in Gmail. */
export function MvListSectionHeader({ title, collapsed, onToggle, shown, total, position = 0, paged = false, onNewer, onOlder }: MvListSectionHeaderProps) {
  const t = useTranslations("email_list");
  const [paging, setPaging] = useState(false);
  const Chevron = collapsed ? ChevronDown : ChevronUp;
  const page = async (step: (() => Promise<void> | void) | undefined) => {
    if (!step || paging) return;
    setPaging(true);
    try {
      await step();
    } finally {
      setPaging(false);
    }
  };
  return (
    <ListBar className="flex h-12 items-center px-2" data-mv-list-section="">
      <GroupToggle expanded={!collapsed} onClick={onToggle} icon={<Chevron className="xs-ic" aria-hidden="true" />}>
        {title}
      </GroupToggle>
      <div className="flex-1" />
      {shown > 0 && (
        <Text size="xs" tone="muted" numeric className={paged ? "shrink-0 pe-1" : "shrink-0 pe-3"}>
          {t("conversations_range", { from: position + 1, to: position + shown, total: Math.max(total, position + shown) })}
        </Text>
      )}
      {paged && (
        <>
          <IconButton
            tone="muted"
            size="icon"
            onClick={() => void page(onNewer)}
            disabled={!onNewer || paging}
            label={t("sections.unread_newer")}
          >
            <ChevronLeft className="xs-ic" aria-hidden="true" />
          </IconButton>
          <IconButton
            tone="muted"
            size="icon"
            onClick={() => void page(onOlder)}
            disabled={!onOlder || paging}
            label={t("sections.unread_older")}
          >
            <ChevronRight className="xs-ic" aria-hidden="true" />
          </IconButton>
        </>
      )}
    </ListBar>
  );
}
