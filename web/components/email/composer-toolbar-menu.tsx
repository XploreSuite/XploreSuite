"use client";

import { formatShortcutCombo } from "@/lib/shortcut-keys";
import { Button } from "@/components/ui/button";
import { ContextMenu, ContextMenuSeparator } from "@/components/ui/context-menu";
import { MenuPanelItem } from "@/components/ui/dropdown-menu";
import { Count } from "@/components/ui/status-pill";
import { Text } from "@/components/ui/text";
import { useContextMenu } from "@/hooks/use-context-menu";
import { ChevronDown, iconForName, Puzzle, type AppIcon } from "@/components/icons";
import { usePluginActions } from "@/components/plugins/plugin-actions";
import { runAction } from "@/lib/plugin-sandbox/actions";
import { cn } from "@/lib/utils";
import { useComposerBarLabels } from "./composer-bar-labels";

interface ComposerToolbarMenuProps {
  icon: AppIcon;
  label: string;
  /** Number of options that are switched on, shown as a badge on the button. */
  activeCount?: number;
  testId?: string;
  children: (close: () => void) => React.ReactNode;
}

/**
 * A labelled toolbar button that opens a menu (the ContextMenu, so it looks
 * and answers keys like every other menu, R6) above it. The label is always
 * the accessible name; it is only hidden visually on narrow screens.
 */
export function ComposerToolbarMenu({ icon: Icon, label, activeCount = 0, testId, children }: ComposerToolbarMenuProps) {
  const menu = useContextMenu<null>();
  const open = menu.contextMenu.isOpen;
  const close = menu.closeContextMenu;
  const bar = useComposerBarLabels();

  return (
    <div className="relative">
      <Button
        type="button"
        // The press that would close an open menu as a click outside toggles it instead.
        onMouseDown={(e) => { if (open) e.stopPropagation(); }}
        onClick={(e) => {
          if (open) close();
          else menu.openContextMenuFrom(e.currentTarget, null, "start");
        }}
        // 44px on a phone, where 36px was hard to hit with a finger.
        variant="quiet"
        title={label}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        data-testid={testId}
      >
        <Icon className="xs-ic" />
        {/* By the bar's width, not the window's: a composer pane on a wide
            screen has no room for the labels either (#1375). */}
        <span className={bar.label}>{label}</span>
        {activeCount > 0 && <Count value={activeCount} />}
        <span className={bar.chevron} aria-hidden="true">
          <ChevronDown className="xs-ic xs-chev" data-size="xs" data-tone="muted" />
        </span>
      </Button>
      <ContextMenu ref={menu.menuRef} isOpen={open} position={menu.contextMenu.position} onClose={close}>
        <div className="min-w-56">{children(close)}</div>
      </ContextMenu>
    </div>
  );
}

interface ItemProps {
  icon?: AppIcon;
  onSelect: () => void;
  /** A line under the label, as on the check items. */
  description?: string;
  /** Greyed out: the item can't do its job here yet, and says where to set it up. */
  muted?: boolean;
  testId?: string;
  children: React.ReactNode;
}

export function ComposerToolbarMenuItem({ icon: Icon, onSelect, description, muted, testId, children }: ItemProps) {
  return (
    <MenuPanelItem
      onClick={onSelect}
      data-testid={testId}
      icon={Icon ? <Icon className="xs-ic" /> : undefined}
      hint={description}
      className="pointer-coarse:min-h-11"
    >
      {/* Muted: the item can't do its job here yet (its hint says where to set it up). */}
      <Text as="span" className="block" tone={muted ? "muted" : undefined} data-menu-label="">{children}</Text>
    </MenuPanelItem>
  );
}

interface CheckItemProps {
  checked: boolean;
  onToggle: () => void;
  description?: string;
  testId?: string;
  children: React.ReactNode;
}

/** A menu entry that stays open on click so several options can be set in one go. */
export function ComposerToolbarMenuCheckItem({ checked, onToggle, description, testId, children }: CheckItemProps) {
  return (
    <MenuPanelItem
      role="menuitemcheckbox"
      aria-checked={checked}
      onClick={onToggle}
      data-testid={testId}
      hint={description}
      className="pointer-coarse:min-h-11"
      // A box, empty when off: with nothing drawn, an option that is off
      // didn't look like something to switch on (compose-p3-17).
      icon={<span className="xs-checkbox" data-state={checked ? "checked" : "unchecked"} data-check-box={checked ? "on" : "off"} aria-hidden="true" />}
    >
      <span className="block" data-menu-label="">{children}</span>
    </MenuPanelItem>
  );
}

interface RadioItemProps {
  checked: boolean;
  onSelect: () => void;
  testId?: string;
  children: React.ReactNode;
}

/** One choice of a group (message priority); stays open like the check items. */
export function ComposerToolbarMenuRadioItem({ checked, onSelect, testId, children }: RadioItemProps) {
  return (
    <MenuPanelItem kind="radio" checked={checked} onClick={onSelect} data-testid={testId} className="pointer-coarse:min-h-11">
      <span data-menu-label="">{children}</span>
    </MenuPanelItem>
  );
}

interface PluginItemsProps {
  /** A surface of kind 'action' in lib/plugin-slot-catalog.ts. */
  surface: string;
  /** What the click is about; a function is read at click time. */
  context: Record<string, unknown> | (() => Record<string, unknown>);
  /** Called before the plugin gets the click, e.g. to close the menu. */
  onSelect?: () => void;
  /** Draw a separator before the entries (when the menu has its own above). */
  separator?: boolean;
  /** Only while the composer bar is narrower than 44rem (see ComposerPluginToolbarButtons). */
  onlyWhenNarrow?: boolean;
}

/**
 * Buttons plugins declared for the composer's bottom bar
 * (composer-toolbar-actions), drawn like Attach and Templates. An action's
 * shortcut is shown in its tooltip; the composer binds it.
 *
 * The bar is a container (`@container/composer-bar`). Below 44rem there is
 * no room next to the app's own buttons, Discard and Send, so the buttons
 * are hidden and the same actions are listed in the Options menu instead
 * (ComposerPluginMenuItems with `onlyWhenNarrow`).
 * `alwaysVisible` is for a wrapping toolbar without an Options fallback.
 */
export function ComposerPluginToolbarButtons({ surface, context, alwaysVisible = false }: { surface: "composer-toolbar-actions"; context: () => Record<string, unknown>; alwaysVisible?: boolean }) {
  const actions = usePluginActions(surface);
  if (actions.length === 0) return null;
  return (
    <>
      {actions.map((action) => {
        const Icon = iconForName(action.icon) ?? Puzzle;
        const tip = action.shortcut ? `${action.label} (${formatShortcutCombo(action.shortcut)})` : action.label;
        return (
          // The wrapper hides it in a narrow bar: a display utility never wins over the Button's own.
          <span key={`${action.pluginId}:${action.id}`} className={cn("min-w-0", alwaysVisible ? "inline-flex max-w-full" : "hidden @[44rem]/composer-bar:inline-flex")}>
          <Button
            type="button"
            variant={action.danger ? "danger-ghost" : "quiet"}
            className={cn(alwaysVisible && "max-w-full")}
            title={tip}
            aria-label={action.label}
            aria-keyshortcuts={action.shortcut}
            data-plugin-action={`${action.pluginId}:${action.id}`}
            onClick={() => { void runAction(action, surface, context()); }}
          >
            <Icon className="xs-ic" />
            <span className={cn(alwaysVisible && "truncate")}>{action.label}</span>
          </Button>
          </span>
        );
      })}
    </>
  );
}

/** Shows its children only while the composer bar is narrower than 44rem. */
function NarrowOnly({ active, children }: { active: boolean; children: React.ReactNode }) {
  if (!active) return <>{children}</>;
  return <div className="@[44rem]/composer-bar:hidden" data-narrow-only="">{children}</div>;
}

/** Entries plugins declared for a composer menu, drawn like the menu's own. */
export function ComposerPluginMenuItems({ surface, context, onSelect, separator, onlyWhenNarrow }: PluginItemsProps) {
  const actions = usePluginActions(surface);
  if (actions.length === 0) return null;
  return (
    <NarrowOnly active={!!onlyWhenNarrow}>
      {separator && <ContextMenuSeparator />}
      {actions.map((action) => {
        const Icon = iconForName(action.icon) ?? Puzzle;
        if (action.checked !== undefined) {
          // An option like the menu's own (plain text, read receipt): stays
          // open, so several can be set in one go.
          return (
            <ComposerToolbarMenuCheckItem
              key={`${action.pluginId}:${action.id}`}
              checked={action.checked}
              description={action.description}
              onToggle={() => { void runAction(action, surface, typeof context === "function" ? context() : context); }}
            >
              {action.label}
            </ComposerToolbarMenuCheckItem>
          );
        }
        return (
          <MenuPanelItem
            key={`${action.pluginId}:${action.id}`}
            title={action.pluginName}
            danger={action.danger}
            icon={<Icon className="xs-ic" />}
            hint={action.description}
            className="pointer-coarse:min-h-11"
            onClick={() => {
              onSelect?.();
              void runAction(action, surface, typeof context === "function" ? context() : context);
            }}
          >
            <span className="block">{action.label}</span>
          </MenuPanelItem>
        );
      })}
    </NarrowOnly>
  );
}
