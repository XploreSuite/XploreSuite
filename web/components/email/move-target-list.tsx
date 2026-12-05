"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Archive, Ban, Clock, File, Folder, FolderSearch, Inbox, Send, Trash2, Users, type AppIcon } from "@/components/icons";
import { ContextMenuHeader, ContextMenuItem, ContextMenuSeparator, ContextMenuSubMenu } from "@/components/ui/context-menu";
import { OptionGroup, OptionGroupLabel, OptionList, OptionRow, OptionSeparator } from "@/components/ui/option-list";
import { PickerRow } from "@/components/ui/picker-row";
import { SearchField } from "@/components/ui/search-field";
import { Separator } from "@/components/ui/separator";
import { Text } from "@/components/ui/text";
import { localizeMailboxName } from "@/lib/mailbox-label";
import type { Email, Mailbox } from "@/lib/jmap/types";
import {
  buildMoveMenu,
  countTargets,
  filterMoveNodes,
  firstEnabled,
  MOVE_FILTER_THRESHOLD,
  type MoveMenuModel,
  type MoveMenuNode,
} from "@/lib/move-menu";
import { noteMoveTarget, readRecentMoveTargets } from "@/lib/move-recent";
import { cn } from "@/lib/utils";

/** A folder's icon in a Move list, the sidebar's for the folders with a role. */
export function moveMailboxIcon(role?: string | null): AppIcon {
  switch (role) {
    case "inbox": return Inbox;
    case "sent": return Send;
    case "drafts": return File;
    case "trash": return Trash2;
    case "junk": return Ban;
    case "archive": return Archive;
    default: return Folder;
  }
}

type MoveMenuEmails = Array<Pick<Email, "mailboxIds" | "sourceAccountId">>;

/** The Move list for these messages, with this device's recent folders. */
export function useMoveMenu(
  mailboxes: Mailbox[],
  opts: {
    currentMailboxId?: string | null;
    ownerAccountId?: string;
    emails?: MoveMenuEmails;
    /** Whose folders these are, when not the active login's (MoveMenuModel.heading). */
    heading?: string;
  },
): MoveMenuModel {
  const locale = useLocale();
  const { currentMailboxId, ownerAccountId, emails, heading } = opts;
  return useMemo(
    () => ({ ...buildMoveMenu(mailboxes, { currentMailboxId, ownerAccountId, emails, locale, recentIds: readRecentMoveTargets }), heading }),
    [mailboxes, currentMailboxId, ownerAccountId, emails, locale, heading],
  );
}

/** Whether the list is long enough for a filter field and "Choose folder…". */
export function moveMenuIsLong(model: MoveMenuModel): boolean {
  return model.targetCount > MOVE_FILTER_THRESHOLD;
}

export function moveMenuIsEmpty(model: MoveMenuModel): boolean {
  return model.targetCount === 0 && model.others.length === 0;
}

interface MoveFolderListProps {
  model: MoveMenuModel;
  onPick: (mailboxId: string) => void;
  /**
   * `menu`: inside a ContextMenu; other accounts are submenus.
   * `dialog`: a list in a dialog; other accounts follow under their names.
   * `panel`: the phone's full-width panel (44px rows).
   */
  variant?: "menu" | "dialog" | "panel";
  /** Opens the Move dialog, which has the filter. Offered at the end of a long list. */
  onChooseFolder?: () => void;
  /** Always show the filter field (the dialog). */
  alwaysFilter?: boolean;
  /** Stable hook for integration tests: each row is `<prefix><mailbox id>`. */
  testIdPrefix?: string;
  /** Don't keep the pick as a recent folder (a copy, not a move). */
  noRecent?: boolean;
  /** `dialog`: the name of its list of folders (the dialog's title). */
  listLabel?: string;
}

/**
 * The folders messages can be moved to (lib/move-menu.ts): recent ones, the
 * account's own folders nested and in mail-client order, the open folder
 * greyed, other reachable accounts under their names, and a filter field
 * once the list is long.
 *
 * Each folder with subfolders is wrapped in `data-native-submenu`, which keeps
 * the folder and its subfolders together as one group.
 */
export function MoveFolderList({
  model,
  onPick,
  variant = "menu",
  onChooseFolder,
  alwaysFilter = false,
  testIdPrefix = "move-to:",
  noRecent = false,
  listLabel,
}: MoveFolderListProps) {
  const t = useTranslations("menuMove");
  const tSidebar = useTranslations("sidebar");
  const locale = useLocale();
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const panel = variant === "panel";
  const dialog = variant === "dialog";
  const listRef = useRef<HTMLDivElement>(null);
  const showFilter = alwaysFilter || moveMenuIsLong(model);

  const labelOf = (node: Pick<MoveMenuNode, "role" | "name">) =>
    localizeMailboxName(node.role, node.name, (key) => tSidebar(`mailboxes.${key}`));

  const nodes = filterMoveNodes(model.nodes, query, labelOf, locale);
  const others = model.others
    .map((account) => ({ ...account, nodes: filterMoveNodes(account.nodes, query, labelOf, locale) }))
    .filter((account) => countTargets(account.nodes) > 0);
  const filtering = query.trim().length > 0;

  const pick = (id: string) => {
    if (!noRecent) noteMoveTarget(model.accountId, id);
    onPick(id);
  };

  // The filter takes the focus as the list shows, so typing narrows it at
  // once. It can be hidden for a frame while its panel is placed.
  useEffect(() => {
    if (!showFilter || panel) return;
    let tries = 0;
    let frame = 0;
    const attempt = () => {
      const input = inputRef.current;
      if (!input) return;
      const visible = input.getClientRects().length > 0 && getComputedStyle(input).visibility !== "hidden";
      if (visible) {
        input.focus({ preventScroll: true });
        return;
      }
      if (++tries < 20) frame = requestAnimationFrame(attempt);
    };
    frame = requestAnimationFrame(attempt);
    return () => cancelAnimationFrame(frame);
  }, [showFilter, panel]);

  const row = (node: MoveMenuNode, label: string, key: string, title?: string) => {
    const Icon = moveMailboxIcon(node.role);
    const rowTitle = title ?? (node.current ? t("current_folder", { folder: label }) : label);
    if (panel) {
      return (
        <PickerRow
          key={key}
          size="touch"
          icon={<Icon className="xs-ic" />}
          data-mailbox-id={node.id}
          data-testid={`${testIdPrefix}${node.id}`}
          disabled={!node.enabled}
          onClick={() => pick(node.id)}
          title={rowTitle}
        >
          <bdi>{label}</bdi>
        </PickerRow>
      );
    }
    if (dialog) {
      return (
        <OptionRow
          key={key}
          icon={<Icon className="xs-ic" />}
          data-mailbox-id={node.id}
          data-testid={`${testIdPrefix}${node.id}`}
          disabled={!node.enabled}
          onClick={() => pick(node.id)}
          title={rowTitle}
        >
          <bdi>{label}</bdi>
        </OptionRow>
      );
    }
    return (
      <ContextMenuItem
        key={key}
        icon={Icon}
        label={label}
        title={rowTitle}
        disabled={!node.enabled}
        testId={`${testIdPrefix}${node.id}`}
        onClick={() => pick(node.id)}
      />
    );
  };

  const tree = (list: MoveMenuNode[]): React.ReactNode =>
    list.map((node) => {
      const label = labelOf(node);
      if (node.children.length === 0) return row(node, label, node.id);
      return (
        <div key={node.id} data-native-submenu="">
          {row(node, label, node.id)}
          <div className={panel ? "ps-6" : "ps-4"}>{tree(node.children)}</div>
        </div>
      );
    });

  const recent = !filtering && !noRecent ? model.recent : [];
  const nothing = nodes.length === 0 && others.length === 0;
  const separator = panel ? <Separator decorative={false} className="my-1" /> : dialog ? <OptionSeparator /> : <ContextMenuSeparator />;
  const groupLabel = (text: string, opts: { title?: string; dir?: "auto"; icon?: React.ReactNode } = {}) =>
    panel ? (
      <Text as="div" size="xs" weight="medium" tone="muted" truncate className="px-4 pt-3 pb-1 flex items-center gap-1.5" dir={opts.dir} title={opts.title}>
        {opts.icon}
        {text}
      </Text>
    ) : dialog ? (
      <OptionGroupLabel dir={opts.dir} title={opts.title}>{text}</OptionGroupLabel>
    ) : (
      <ContextMenuHeader>{text}</ContextMenuHeader>
    );

  // A named group of rows: in the dialog's listbox a role="group" named by its label (a listbox owns
  // only groups and options), elsewhere the label drawn above the rows.
  const group = (attrs: Record<string, string>, text: string, opts: { title?: string; icon?: React.ReactNode }, rows: React.ReactNode) =>
    dialog ? (
      <OptionGroup {...attrs} label={text} labelProps={{ title: opts.title }}>{rows}</OptionGroup>
    ) : (
      <div {...attrs}>
        {groupLabel(text, opts)}
        {rows}
      </div>
    );

  const body = (
    <>
      {model.heading && (
        <div data-move-heading="">
          {groupLabel(model.heading, { title: model.heading, dir: "auto" })}
        </div>
      )}

      {recent.length > 0 && group(
        { "data-move-recent": "" },
        t("recent"),
        { icon: panel ? <Clock className="xs-ic" data-size="xs" aria-hidden="true" /> : undefined },
        <>
          {recent.map((node) => {
            const label = [...node.path, labelOf(node)].join(" / ");
            return row({ ...node, children: [] }, label, `recent-${node.id}`, label);
          })}
          {separator}
        </>,
      )}

      {tree(nodes)}

      {nothing && (
        // In the dialog's listbox the note is an option that can't be picked, so the list is never empty.
        <Text
          as="div"
          tone="muted"
          className={panel ? "px-4 py-3" : "px-3 py-2"}
          {...(dialog ? { role: "option", "aria-disabled": true, "aria-selected": false, "data-fixed-selection": "" } : {})}
        >
          {t("no_match")}
        </Text>
      )}

      {others.length > 0 && (variant === "menu" ? (
        <>
          {nodes.length > 0 && <ContextMenuSeparator />}
          {others.map((account) => (
            <ContextMenuSubMenu
              key={account.accountId}
              icon={Users}
              label={account.name}
              testId={`move-account:${account.accountId}`}
            >
              {tree(account.nodes)}
            </ContextMenuSubMenu>
          ))}
        </>
      ) : (
        others.map((account) => (
          <Fragment key={account.accountId}>
            {group({ "data-move-account": account.accountId }, account.name, { title: account.name }, tree(account.nodes))}
          </Fragment>
        ))
      ))}

      {onChooseFolder && moveMenuIsLong(model) && !filtering && (
        <>
          {separator}
          {panel ? (
            <PickerRow size="touch" icon={<FolderSearch className="xs-ic" />} onClick={onChooseFolder} data-testid="move-choose-folder">
              {t("choose_folder")}
            </PickerRow>
          ) : dialog ? (
            <OptionRow icon={<FolderSearch className="xs-ic" />} onClick={onChooseFolder} data-testid="move-choose-folder">
              {t("choose_folder")}
            </OptionRow>
          ) : (
            <ContextMenuItem icon={FolderSearch} label={t("choose_folder")} onClick={onChooseFolder} testId="move-choose-folder" />
          )}
        </>
      )}
    </>
  );

  return (
    <div data-move-folder-list="">
      {showFilter && (
        <div className={cn("xs-pick-sticky", panel ? "px-4 py-2" : "px-2 pt-1 pb-1")}>
          <SearchField
            ref={inputRef}
            size={panel ? "md" : "sm"}
            value={query}
            onValueChange={setQuery}
            onKeyDown={(e) => {
              // Down from the field goes into the list (the dialog's choices).
              if (e.key === "ArrowDown" && dialog) {
                const row = listRef.current?.querySelector<HTMLElement>('[role="option"]:not(:disabled)');
                if (row) {
                  e.preventDefault();
                  row.focus();
                }
                return;
              }
              if (e.key !== "Enter") return;
              e.preventDefault();
              e.stopPropagation();
              const first = firstEnabled(nodes) ?? others.map((a) => firstEnabled(a.nodes)).find(Boolean);
              if (first) pick(first.id);
            }}
            placeholder={t("filter_placeholder")}
            aria-label={t("filter_placeholder")}
            data-testid="move-filter"
          />
        </div>
      )}
      {dialog ? (
        <OptionList ref={listRef} label={listLabel}>
          {body}
        </OptionList>
      ) : (
        body
      )}
    </div>
  );
}
