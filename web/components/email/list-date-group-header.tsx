"use client";

import { ChevronDown, ChevronRight } from "@/components/icons";
import { cn } from "@/lib/utils";
import { GroupToggle } from "@/components/ui/group-toggle";
import { ListBar } from "@/components/ui/list-bar";

/** The list's row height for a date header; estimateSize in EmailList returns it. */
export const LIST_DATE_GROUP_HEADER_HEIGHT = 36;

interface ListDateGroupHeaderProps {
  title: string;
  collapsed: boolean;
  onToggle: () => void;
}

/** A date group of the message list ("Today", "Yesterday", ...), folding as in Outlook. */
export function ListDateGroupHeader({ title, collapsed, onToggle }: ListDateGroupHeaderProps) {
  const Chevron = collapsed ? ChevronRight : ChevronDown;
  return (
    <ListBar className="flex h-9 items-center px-2" data-list-date-group="">
      <GroupToggle
        size="sm"
        expanded={!collapsed}
        onClick={onToggle}
        icon={<Chevron className={cn("xs-ic", collapsed && "rtl:rotate-180")} aria-hidden="true" />}
      >
        {title}
      </GroupToggle>
    </ListBar>
  );
}
