"use client";

import { useEffect, useRef, useState, type DragEvent, type KeyboardEvent, type WheelEvent } from "react";
import { useTranslations } from "next-intl";
import { Mail, Calendar, ListTodo, BookUser, HardDrive, Settings, PenSquare, MailOpen, Folder, Search, type AppIcon } from "@/components/icons";
import { useRestoredTabTitles } from "@/hooks/use-restored-tab-titles";
import { PaneTab, PaneTabStrip } from "@/components/ui/pane-tabs";
import { useProTabStore, type ProTab, type ProTabKind, type ProPaneId } from "@/stores/pro-tab-store";
import { EMAIL_SOURCES_DRAG_MIME, parseEmailSourcesPayload, type EmailDragSource } from "@/lib/email-drag-payload";
import {
  PRO_TAB_DRAG_MIME,
  MAILBOX_DRAG_MIME,
  dragKindFromTypes,
  parseMailboxDragPayload,
  type MailboxDragPayload,
} from "@/components/pro/pro-shell-drop";

export { PRO_TAB_DRAG_MIME };

interface ProTabBarProps {
  /** The pane this strip belongs to - it renders only that pane's tabs. */
  paneId: ProPaneId;
  tabs: ProTab[];
  activeTabId: string | null;
  /** Whether this strip's pane holds keyboard/interaction focus. */
  isFocused: boolean;
  onActivate: (id: string) => void;
  onClose: (id: string) => void;
  /** Fires on tab drag start/end so the shell can show body drop zones. */
  onDragStateChange?: (dragging: boolean, tabId: string | null) => void;
  /** Emails dragged from a message list and dropped on this strip. */
  onEmailDrop?: (sources: EmailDragSource[]) => void;
  /** A sidebar folder dragged onto this strip - opens it as a folder tab. */
  onFolderDrop?: (payload: MailboxDragPayload) => void;
  className?: string;
}

const TAB_ICONS: Record<ProTabKind, AppIcon> = {
  mail: Mail,
  calendar: Calendar,
  tasks: ListTodo,
  contacts: BookUser,
  files: HardDrive,
  settings: Settings,
  compose: PenSquare,
  email: MailOpen,
  folder: Folder,
  search: Search,
};

type DropIndicator = { targetId: string; edge: "before" | "after" } | null;

/** Scrolls the strip by the least that shows the whole tab. Rects are physical, so this holds in RTL too. */
export function revealInStrip(strip: HTMLElement, tab: HTMLElement): void {
  const s = strip.getBoundingClientRect();
  const r = tab.getBoundingClientRect();
  if (r.left < s.left) strip.scrollLeft -= s.left - r.left;
  else if (r.right > s.right) strip.scrollLeft += r.right - s.right;
}

export function ProTabBar({
  paneId,
  tabs,
  activeTabId,
  isFocused,
  onActivate,
  onClose,
  onDragStateChange,
  onEmailDrop,
  onFolderDrop,
  className,
}: ProTabBarProps) {
  const tSidebar = useTranslations("sidebar");
  const reorderTab = useProTabStore((s) => s.reorderTab);
  useRestoredTabTitles(tabs);

  const [dropIndicator, setDropIndicator] = useState<DropIndicator>(null);
  // True while an email or folder payload hovers the strip (both drop "anywhere").
  const [isPayloadDragOver, setIsPayloadDragOver] = useState(false);
  const dragLeaveTimer = useRef<number | null>(null);
  const stripRef = useRef<HTMLDivElement | null>(null);

  // A strip fuller than its pane scrolls, so the active tab has to be brought
  // into view: a tab that just opened lands past the end. Also when the strip
  // itself gets narrower (a split opens, the window shrinks).
  const tabCount = tabs.length;
  useEffect(() => {
    const strip = stripRef.current;
    if (!strip || !activeTabId) return;
    const reveal = () => {
      const active = strip.querySelector<HTMLElement>(`[data-tab-id="${CSS.escape(activeTabId)}"]`);
      if (active) revealInStrip(strip, active);
    };
    reveal();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(reveal);
    ro.observe(strip);
    return () => ro.disconnect();
  }, [activeTabId, tabCount]);

  // The strip draws no scrollbar: an ordinary mouse wheel moves along it.
  const handleStripWheel = (e: WheelEvent<HTMLDivElement>) => {
    if (e.deltaX !== 0 || e.deltaY === 0) return;
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    e.currentTarget.scrollLeft += rtl ? -e.deltaY : e.deltaY;
  };

  const dragKind = (e: DragEvent) => dragKindFromTypes(e.dataTransfer.types);

  const handleDragStart = (e: DragEvent<HTMLDivElement>, tab: ProTab) => {
    e.dataTransfer.setData(PRO_TAB_DRAG_MIME, tab.id);
    e.dataTransfer.effectAllowed = "move";
    onDragStateChange?.(true, tab.id);
  };

  const handleDragEnd = () => {
    setDropIndicator(null);
    setIsPayloadDragOver(false);
    onDragStateChange?.(false, null);
  };

  const handleTabDragOver = (e: DragEvent<HTMLDivElement>, tab: ProTab) => {
    const kind = dragKind(e);
    if (!kind) return;
    e.preventDefault();
    if (kind === "email" || kind === "folder") {
      // Emails/folders can land anywhere on the strip - no per-tab insertion caret.
      e.dataTransfer.dropEffect = "copy";
      setIsPayloadDragOver(true);
      return;
    }
    e.dataTransfer.dropEffect = "move";
    const rect = e.currentTarget.getBoundingClientRect();
    const inFirstHalf = e.clientX < rect.left + rect.width / 2;
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const edge: "before" | "after" = inFirstHalf !== rtl ? "before" : "after";
    setDropIndicator((prev) =>
      prev && prev.targetId === tab.id && prev.edge === edge
        ? prev
        : { targetId: tab.id, edge },
    );
    if (dragLeaveTimer.current !== null) {
      window.clearTimeout(dragLeaveTimer.current);
      dragLeaveTimer.current = null;
    }
  };

  const handleStripDragLeave = (e: DragEvent<HTMLDivElement>) => {
    const next = e.relatedTarget as Node | null;
    if (next && e.currentTarget.contains(next)) return;
    if (dragLeaveTimer.current !== null) window.clearTimeout(dragLeaveTimer.current);
    dragLeaveTimer.current = window.setTimeout(() => {
      setDropIndicator(null);
      setIsPayloadDragOver(false);
      dragLeaveTimer.current = null;
    }, 40);
  };

  /** Dropped email/folder payloads - anything that isn't a tab reorder. */
  const handlePayloadDrop = (e: DragEvent<HTMLDivElement>): boolean => {
    if (e.dataTransfer.types.includes(MAILBOX_DRAG_MIME)) {
      const payload = parseMailboxDragPayload(e.dataTransfer.getData(MAILBOX_DRAG_MIME));
      if (payload) onFolderDrop?.(payload);
      return true;
    }
    if (!e.dataTransfer.types.includes(EMAIL_SOURCES_DRAG_MIME)) return false;
    const sources = parseEmailSourcesPayload(e.dataTransfer.getData(EMAIL_SOURCES_DRAG_MIME));
    if (sources.length > 0) onEmailDrop?.(sources);
    return true;
  };

  const handleTabDrop = (e: DragEvent<HTMLDivElement>, tab: ProTab) => {
    const kind = dragKind(e);
    if (!kind) return;
    e.preventDefault();
    if (kind === "email" || kind === "folder") {
      handlePayloadDrop(e);
      handleDragEnd();
      return;
    }
    const draggedId = e.dataTransfer.getData(PRO_TAB_DRAG_MIME);
    if (!draggedId || draggedId === tab.id) {
      handleDragEnd();
      return;
    }
    const edge = dropIndicator?.targetId === tab.id ? dropIndicator.edge : "after";
    reorderTab(draggedId, tab.id, edge);
    handleDragEnd();
  };

  const handleStripEndDrop = (e: DragEvent<HTMLDivElement>) => {
    const kind = dragKind(e);
    if (!kind) return;
    e.preventDefault();
    if (kind === "email" || kind === "folder") {
      handlePayloadDrop(e);
      handleDragEnd();
      return;
    }
    const draggedId = e.dataTransfer.getData(PRO_TAB_DRAG_MIME);
    if (!draggedId) {
      handleDragEnd();
      return;
    }
    const last = tabs[tabs.length - 1];
    if (last && last.id !== draggedId) {
      reorderTab(draggedId, last.id, "after");
    }
    handleDragEnd();
  };

  // The keyboard: ← and → go to the previous or next tab, Alt+Shift+← / →
  // move the tab itself (the order is otherwise drag-only, WCAG 2.1.1).
  const handleTabKeyDown = (e: KeyboardEvent<HTMLDivElement>, tab: ProTab, index: number) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onActivate(tab.id);
      return;
    }
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    if (e.ctrlKey || e.metaKey) return;
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const step = (e.key === "ArrowRight") !== rtl ? 1 : -1;
    const other = tabs[index + step];
    if (!other) return;
    e.preventDefault();
    const strip = e.currentTarget.parentElement;
    if (e.altKey && e.shiftKey) {
      reorderTab(tab.id, other.id, step > 0 ? "after" : "before");
      return;
    }
    if (e.altKey || e.shiftKey) return;
    onActivate(other.id);
    requestAnimationFrame(() => {
      strip?.querySelector<HTMLElement>(`[data-tab-id="${CSS.escape(other.id)}"]`)?.focus();
    });
  };

  const handleStripEndDragOver = (e: DragEvent<HTMLDivElement>) => {
    const kind = dragKind(e);
    if (!kind) return;
    e.preventDefault();
    if (kind === "email" || kind === "folder") {
      e.dataTransfer.dropEffect = "copy";
      setIsPayloadDragOver(true);
      return;
    }
    e.dataTransfer.dropEffect = "move";
    const last = tabs[tabs.length - 1];
    if (last) {
      setDropIndicator({ targetId: last.id, edge: "after" });
    }
  };

  return (
    <PaneTabStrip
      ref={stripRef}
      onWheel={handleStripWheel}
      dropOver={isPayloadDragOver}
      className={className}
      data-pane-strip={paneId}
      data-window-top-row
      onDragLeave={handleStripDragLeave}
    >
      {tabs.map((tab, index) => {
        const Icon = TAB_ICONS[tab.kind];
        const isActive = tab.id === activeTabId;
        const label = tab.title ?? tSidebar(tab.labelKey);
        const drop = dropIndicator?.targetId === tab.id ? dropIndicator.edge : null;
        return (
          <PaneTab
            key={tab.id}
            label={label}
            icon={<Icon className="xs-ic" aria-hidden="true" />}
            selected={isActive}
            focused={isFocused}
            drop={drop}
            onClose={tab.closeable ? () => onClose(tab.id) : undefined}
            closeLabel={tSidebar("close")}
            aria-keyshortcuts="Alt+Shift+ArrowLeft Alt+Shift+ArrowRight"
            onKeyDown={(e) => handleTabKeyDown(e, tab, index)}
            data-tab-id={tab.id}
            data-pane-id={tab.paneId}
            draggable
            onClick={() => onActivate(tab.id)}
            onMouseDown={(e) => {
              if (e.button === 1 && tab.closeable) {
                e.preventDefault();
                onClose(tab.id);
              }
            }}
            onDragStart={(e) => handleDragStart(e, tab)}
            onDragOver={(e) => handleTabDragOver(e, tab)}
            onDrop={(e) => handleTabDrop(e, tab)}
            onDragEnd={handleDragEnd}
          />
        );
      })}

      {/* Trailing area soaks up drops past the last tab. */}
      <div
        className="flex-1 min-w-[8px]"
        onDragOver={handleStripEndDragOver}
        onDrop={handleStripEndDrop}
        aria-hidden="true"
      />
    </PaneTabStrip>
  );
}
