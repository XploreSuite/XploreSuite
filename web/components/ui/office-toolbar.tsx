// SPDX-License-Identifier: AGPL-3.0-only
"use client";
//
// XploreSuite office chrome: the editors' toolbar and the Sheets strip around a workbook.
// Look: styles/office.css (the mock's .sheet .stitle .tb .ib[aria-pressed] .sep .dd .fx .grid), every
// value a theme token, so the office host page (office/www) and the web previews draw the same thing.
//
//   Toolbar           role="toolbar", one tab stop with roving focus (Left / Right, swapped in RTL,
//                     Home / End; disabled items skipped). overflow="menu": groups that do not fit
//                     go into a "More" menu (from the end, never the first group); "wrap": they wrap.
//   ToolbarGroup      role="group"; a separator is drawn before every visible group after another.
//                     `overflow` lists its actions as menu items for the More menu.
//   ToolbarSeparator  an explicit separator inside a group.
//   ToolbarAction     an icon button (Undo, Sum); ToolbarToggle: one with aria-pressed (Bold).
//   ToolbarDropdown   the .dd: a value from a list (font family, size, paragraph style) in a menu.
//   ToolbarMenuButton an icon or text button that opens a menu (Insert ▾, Align).
//   SheetsToolbar / DocToolbar  the two editors' toolbars, data-driven (state in, commands out).
//   FormulaBar        cell reference box, italic "fx", the formula in the mono family.
//   SheetTabs         a workbook's bottom tabs: add sheet, active tab, rename on double click (or F2 /
//                     Enter), context menu hook (right click, the Menu key, Shift+F10), overflow scroll.
//   SheetTitle        app icon in --xs-ui-sheet-ic, title, "· Sheets".
//   SheetGrid         the spreadsheet grid look (header cells and row numbers on surface2, current
//                     cell 2px focus outline) for previews and the host page.
//
// Strings default to English; pass `labels` from the app's messages.
import * as React from "react";
import {
  AlertCircle,
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  IndianRupee,
  Italic,
  Link,
  List,
  ListOrdered,
  MoreHorizontal,
  Percent,
  Plus,
  Redo,
  Sigma,
  Table,
  Underline,
  Undo,
} from "@/components/icons";
import { cn } from "@/lib/cn";
import { IconButton } from "@/components/ui/icon-button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const ic = { className: "xs-ic", "aria-hidden": true } as const;

// ------------------------------------------------------------------------------------------ Toolbar

interface ToolbarCtx {
  disabled: boolean;
}
const ToolbarContext = React.createContext<ToolbarCtx>({ disabled: false });

/** An action of a group, as the More menu shows it when the group does not fit. */
export interface ToolbarOverflowItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  /** A toggle: drawn as a checkbox item. */
  pressed?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

export interface ToolbarProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Name of the toolbar ("Formatting"). */
  "aria-label": string;
  /** menu: groups that do not fit go into a More menu; wrap (default): they wrap to a new line. */
  overflow?: "wrap" | "menu";
  /** Always in the More menu (shown with overflow="menu"). */
  moreItems?: ReadonlyArray<ToolbarOverflowItem>;
  moreLabel?: string;
  disabled?: boolean;
  /** No background or border (a toolbar inside another bar). */
  bare?: boolean;
}

const ITEM_SELECTOR = "button, input, select, [tabindex]:not([tabindex='-2'])";

function toolbarItems(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(ITEM_SELECTOR)).filter(
    (el) =>
      el.closest("[role='toolbar']") === root &&
      !el.closest("[hidden]") &&
      !(el as HTMLButtonElement).disabled &&
      el.getAttribute("aria-disabled") !== "true" &&
      !el.hasAttribute("data-roving-skip"),
  );
}

function isGroupElement(child: React.ReactNode): child is React.ReactElement<ToolbarGroupProps> {
  return React.isValidElement(child) && (child.type as { __xsToolbarGroup?: boolean }).__xsToolbarGroup === true;
}

/** The editors' toolbar. See the file header. */
export const Toolbar = React.forwardRef<HTMLDivElement, ToolbarProps>(
  ({ overflow = "wrap", moreItems, moreLabel = "More", disabled = false, bare, className, children, onKeyDown, onFocus, ...rest }, ref) => {
    const rootRef = React.useRef<HTMLDivElement | null>(null);
    const active = React.useRef<HTMLElement | null>(null);
    const widths = React.useRef<number[] | null>(null);
    const [hiddenFrom, setHiddenFrom] = React.useState<number | null>(null);

    const setRefs = (el: HTMLDivElement | null) => {
      rootRef.current = el;
      if (typeof ref === "function") ref(el);
      else if (ref) ref.current = el;
    };

    const kids = React.Children.toArray(children);
    const groupCount = kids.filter(isGroupElement).length;

    // Roving tabindex: exactly one item is in the tab order (the last one used, else the first).
    const rove = React.useCallback(() => {
      const root = rootRef.current;
      if (!root) return;
      const items = toolbarItems(root);
      const all = Array.from(root.querySelectorAll<HTMLElement>(ITEM_SELECTOR)).filter((el) => el.closest("[role='toolbar']") === root);
      const current = active.current && items.includes(active.current) ? active.current : items[0];
      for (const el of all) el.tabIndex = el === current ? 0 : -1;
    }, []);

    React.useLayoutEffect(() => {
      rove();
    });

    React.useEffect(() => {
      const root = rootRef.current;
      if (!root || typeof MutationObserver === "undefined") return;
      const mo = new MutationObserver(() => rove());
      mo.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled", "hidden", "aria-disabled"] });
      return () => mo.disconnect();
    }, [rove]);

    // Overflow into the More menu: measure each group once with all of them shown, then hide from the end.
    const fit = React.useCallback(() => {
      const root = rootRef.current;
      if (!root || overflow !== "menu") return;
      const groups = Array.from(root.querySelectorAll<HTMLElement>(":scope > .xs-otb-group"));
      if (!widths.current || widths.current.length !== groups.length) {
        if (groups.some((g) => g.hidden)) {
          setHiddenFrom(null); // show all, measure on the next pass
          return;
        }
        widths.current = groups.map((g) => g.getBoundingClientRect().width + 2);
      }
      if (root.clientWidth === 0) return; // not laid out (hidden, or no layout engine): keep everything
      const cs = getComputedStyle(root);
      const avail = root.clientWidth - parseFloat(cs.paddingLeft || "0") - parseFloat(cs.paddingRight || "0");
      const total = widths.current.reduce((a, b) => a + b, 0);
      const extra = moreItems && moreItems.length > 0;
      const moreW = 30 + 16;
      if (total + (extra ? moreW : 0) <= avail) {
        setHiddenFrom(null);
        return;
      }
      let used = moreW;
      let from = 1;
      for (let i = 0; i < widths.current.length; i++) {
        if (used + widths.current[i] > avail && i > 0) break;
        used += widths.current[i];
        from = i + 1;
      }
      setHiddenFrom(from >= groups.length ? null : Math.max(1, from));
    }, [overflow, moreItems]);

    React.useLayoutEffect(() => {
      widths.current = null;
      setHiddenFrom(null);
    }, [groupCount, overflow]);

    React.useLayoutEffect(() => {
      fit();
    }, [fit, hiddenFrom, groupCount]);

    React.useEffect(() => {
      const root = rootRef.current;
      if (!root || overflow !== "menu" || typeof ResizeObserver === "undefined") return;
      const ro = new ResizeObserver(() => fit());
      ro.observe(root);
      return () => ro.disconnect();
    }, [fit, overflow]);

    const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
      onKeyDown?.(e);
      if (e.defaultPrevented) return;
      const root = rootRef.current;
      if (!root) return;
      const target = e.target as HTMLElement;
      if (target.closest("[role='toolbar']") !== root) return;
      // Text fields keep their arrow keys (a font size typed in, the formula).
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target.isContentEditable) return;
      const items = toolbarItems(root);
      if (items.length === 0) return;
      const rtl = getComputedStyle(root).direction === "rtl";
      const i = Math.max(0, items.indexOf(target));
      let next: number | null = null;
      if (e.key === (rtl ? "ArrowLeft" : "ArrowRight")) next = (i + 1) % items.length;
      else if (e.key === (rtl ? "ArrowRight" : "ArrowLeft")) next = (i - 1 + items.length) % items.length;
      else if (e.key === "Home") next = 0;
      else if (e.key === "End") next = items.length - 1;
      if (next === null) return;
      e.preventDefault();
      active.current = items[next];
      rove();
      items[next].focus();
    };

    const handleFocus = (e: React.FocusEvent<HTMLDivElement>) => {
      onFocus?.(e);
      const root = rootRef.current;
      const t = e.target as HTMLElement;
      if (root && t !== root && t.closest("[role='toolbar']") === root && toolbarItems(root).includes(t)) {
        if (active.current !== t) {
          active.current = t;
          rove();
        }
      }
    };

    // Which groups are hidden, and their actions for the More menu.
    let groupIndex = -1;
    const overflowItems: ToolbarOverflowItem[] = [];
    const rendered = kids.map((child) => {
      if (!isGroupElement(child)) return child;
      groupIndex += 1;
      const hide = overflow === "menu" && hiddenFrom !== null && groupIndex >= hiddenFrom && !!child.props.overflow;
      if (hide) overflowItems.push(...(child.props.overflow ?? []));
      return React.cloneElement(child, { hidden: hide || undefined, "data-group-index": groupIndex } as Partial<ToolbarGroupProps>);
    });
    const menuItems = [...overflowItems, ...(overflow === "menu" ? moreItems ?? [] : [])];

    return (
      <ToolbarContext.Provider value={{ disabled }}>
        <div
          ref={setRefs}
          role="toolbar"
          aria-orientation="horizontal"
          aria-disabled={disabled || undefined}
          data-slot="toolbar"
          data-overflow={overflow}
          data-bare={bare ? "" : undefined}
          className={cn("xs-otb", className)}
          onKeyDown={handleKeyDown}
          onFocus={handleFocus}
          {...rest}
        >
          {rendered}
          {menuItems.length > 0 && (
            <span className="xs-otb-more">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <IconButton label={moreLabel} disabled={disabled}>
                    <MoreHorizontal {...ic} />
                  </IconButton>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {menuItems.map((item) =>
                    item.pressed !== undefined ? (
                      <DropdownMenuCheckboxItem key={item.id} checked={item.pressed} disabled={item.disabled} onSelect={item.onSelect}>
                        {item.label}
                      </DropdownMenuCheckboxItem>
                    ) : (
                      <DropdownMenuItem key={item.id} disabled={item.disabled} onSelect={item.onSelect}>
                        {item.icon}
                        {item.label}
                      </DropdownMenuItem>
                    ),
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </span>
          )}
        </div>
      </ToolbarContext.Provider>
    );
  },
);
Toolbar.displayName = "Toolbar";

export interface ToolbarGroupProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Name of the group ("Text style"); optional, a visible separator already divides groups. */
  "aria-label"?: string;
  /** Its actions as More-menu items: the group may collapse into the menu when the toolbar is narrow. */
  overflow?: ReadonlyArray<ToolbarOverflowItem>;
  /** No separator before this group. */
  noSeparator?: boolean;
}

/** A group of toolbar items; a separator is drawn before it when another group precedes it. */
export const ToolbarGroup = Object.assign(
  React.forwardRef<HTMLDivElement, ToolbarGroupProps>(({ overflow: _overflow, noSeparator, className, ...rest }, ref) => (
    <div ref={ref} role="group" data-slot="toolbar-group" data-no-sep={noSeparator ? "" : undefined} className={cn("xs-otb-group", className)} {...rest} />
  )),
  { __xsToolbarGroup: true as const, displayName: "ToolbarGroup" },
);

/** A separator inside a group (between groups one is drawn already). */
export function ToolbarSeparator({ className, ...rest }: React.HTMLAttributes<HTMLSpanElement>) {
  return <span role="separator" aria-orientation="vertical" className={cn("xs-otb-sep", className)} {...rest} />;
}

export interface ToolbarActionProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  /** What it does: the accessible name and tooltip. */
  label: string;
  icon: React.ReactNode;
  /** Shortcut shown in the tooltip and exposed as aria-keyshortcuts ("Control+B"). */
  shortcut?: string;
  /** The shortcut as people read it ("Ctrl+B"); defaults to `shortcut`. */
  shortcutLabel?: string;
}

function tip(label: string, shortcut?: string) {
  return shortcut ? `${label} (${shortcut})` : label;
}

/** An icon button of the toolbar (Undo, Sum). */
export const ToolbarAction = React.forwardRef<HTMLButtonElement, ToolbarActionProps>(
  ({ label, icon, shortcut, shortcutLabel, disabled, ...rest }, ref) => {
    const ctx = React.useContext(ToolbarContext);
    return (
      <IconButton
        ref={ref}
        label={label}
        title={tip(label, shortcutLabel ?? shortcut)}
        aria-keyshortcuts={shortcut}
        disabled={ctx.disabled || disabled}
        {...rest}
      >
        {icon}
      </IconButton>
    );
  },
);
ToolbarAction.displayName = "ToolbarAction";

export interface ToolbarToggleProps extends ToolbarActionProps {
  pressed: boolean;
  onPressedChange?: (pressed: boolean) => void;
}

/** A toggle of the toolbar (Bold, Italic, Underline): aria-pressed, the selection fill when on. */
export const ToolbarToggle = React.forwardRef<HTMLButtonElement, ToolbarToggleProps>(
  ({ pressed, onPressedChange, onClick, ...rest }, ref) => (
    <ToolbarAction
      ref={ref}
      aria-pressed={pressed}
      onClick={(e) => {
        onClick?.(e);
        if (!e.defaultPrevented) onPressedChange?.(!pressed);
      }}
      {...rest}
    />
  ),
);
ToolbarToggle.displayName = "ToolbarToggle";

export interface ToolbarOption {
  value: string;
  label: string;
  /** Drawn in the menu with this style (a font family shown in itself). */
  style?: React.CSSProperties;
}

export interface ToolbarDropdownProps {
  /** Name of the choice ("Font"); the button reads "Font: Inter". */
  label: string;
  value: string;
  options: ReadonlyArray<ToolbarOption>;
  onValueChange?: (value: string) => void;
  /** Preset widths of the mock: font (136px), size (56px), style (128px). */
  width?: "font" | "size" | "style";
  disabled?: boolean;
  className?: string;
  /** Open the menu (the gallery and tests; normally the dropdown manages it). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

/** The .dd: a value chosen from a menu (font family, font size, paragraph style). */
export function ToolbarDropdown({ label, value, options, onValueChange, width, disabled, className, open, onOpenChange }: ToolbarDropdownProps) {
  const ctx = React.useContext(ToolbarContext);
  const shown = options.find((o) => o.value === value)?.label ?? value;
  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={cn("xs-dd", className)}
          data-width={width}
          aria-label={`${label}: ${shown}`}
          title={label}
          disabled={ctx.disabled || disabled}
        >
          <span>{shown}</span>
          <ChevronDown {...ic} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuRadioGroup value={value} onValueChange={(v) => onValueChange?.(v)}>
          {options.map((o) => (
            <DropdownMenuRadioItem key={o.value} value={o.value} style={o.style}>
              {o.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export interface ToolbarMenuItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  disabled?: boolean;
  /** A choice of a set (Align left / centre / right): drawn as a radio item. */
  checked?: boolean;
  onSelect: () => void;
}

export interface ToolbarMenuButtonProps {
  label: string;
  /** An icon button; without it, a text button with the label and a chevron. */
  icon?: React.ReactNode;
  items: ReadonlyArray<ToolbarMenuItem>;
  disabled?: boolean;
}

/** A toolbar button that opens a menu (Insert ▾, Align). */
export function ToolbarMenuButton({ label, icon, items, disabled }: ToolbarMenuButtonProps) {
  const ctx = React.useContext(ToolbarContext);
  const off = ctx.disabled || disabled;
  const radio = items.some((i) => i.checked !== undefined);
  const checked = items.find((i) => i.checked)?.id;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {icon ? (
          <IconButton label={label} disabled={off} aria-haspopup="menu">
            {icon}
          </IconButton>
        ) : (
          <button type="button" className="xs-otb-text-btn" disabled={off} aria-haspopup="menu">
            {label}
            <ChevronDown {...ic} />
          </button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {radio ? (
          <DropdownMenuRadioGroup value={checked} onValueChange={(id) => items.find((i) => i.id === id)?.onSelect()}>
            {items.map((i) => (
              <DropdownMenuRadioItem key={i.id} value={i.id} disabled={i.disabled}>
                {i.label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        ) : (
          items.map((i) => (
            <DropdownMenuItem key={i.id} disabled={i.disabled} onSelect={i.onSelect}>
              {i.icon}
              {i.label}
            </DropdownMenuItem>
          ))
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// ------------------------------------------------------------------------------------------ Sheets / Docs toolbars

export type TextAlign = "left" | "center" | "right";

export interface SheetsToolbarState {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  font: string;
  size: string;
  align: TextAlign;
}

export type SheetsCommand =
  | { type: "undo" }
  | { type: "redo" }
  | { type: "font"; value: string }
  | { type: "size"; value: string }
  | { type: "bold" | "italic" | "underline"; value: boolean }
  | { type: "align"; value: TextAlign }
  | { type: "format-currency" }
  | { type: "format-percent" }
  | { type: "sum" };

export const OFFICE_TOOLBAR_LABELS_EN = {
  toolbar: "Formatting",
  more: "More",
  undo: "Undo",
  redo: "Redo",
  font: "Font",
  size: "Font size",
  style: "Paragraph style",
  bold: "Bold",
  italic: "Italic",
  underline: "Underline",
  align: "Align",
  alignLeft: "Align left",
  alignCenter: "Align centre",
  alignRight: "Align right",
  currency: "Rupee format",
  percent: "Percent format",
  sum: "Sum",
  bullets: "Bulleted list",
  numbers: "Numbered list",
  link: "Insert link",
  insert: "Insert",
  image: "Image",
  table: "Table",
};
export type OfficeToolbarLabels = typeof OFFICE_TOOLBAR_LABELS_EN;

export const DEFAULT_FONT_SIZES = ["8", "9", "10", "11", "12", "14", "16", "18", "24", "36"];

export interface SheetsToolbarProps {
  state: SheetsToolbarState;
  onCommand: (command: SheetsCommand) => void;
  /** Font families offered (the theme's UI font first). */
  fonts: ReadonlyArray<string>;
  sizes?: ReadonlyArray<string>;
  canUndo?: boolean;
  canRedo?: boolean;
  disabled?: boolean;
  labels?: Partial<OfficeToolbarLabels>;
  overflow?: "wrap" | "menu";
  className?: string;
}

const MOD = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || "") ? "⌘" : "Ctrl+";

/** The Sheets toolbar of the mock: undo/redo | font, size | B I U | align, ₹, %, Σ. */
export function SheetsToolbar({ state, onCommand, fonts, sizes = DEFAULT_FONT_SIZES, canUndo = true, canRedo = true, disabled, labels: l0, overflow = "menu", className }: SheetsToolbarProps) {
  const l = { ...OFFICE_TOOLBAR_LABELS_EN, ...l0 };
  const fmt = (t: "bold" | "italic" | "underline") => () => onCommand({ type: t, value: !state[t] });
  const alignIcon = state.align === "center" ? <AlignCenter {...ic} /> : state.align === "right" ? <AlignRight {...ic} /> : <AlignLeft {...ic} />;
  return (
    <Toolbar aria-label={l.toolbar} moreLabel={l.more} overflow={overflow} disabled={disabled} className={className}>
      <ToolbarGroup>
        <ToolbarAction label={l.undo} icon={<Undo {...ic} />} shortcut="Control+Z" shortcutLabel={`${MOD}Z`} disabled={!canUndo} onClick={() => onCommand({ type: "undo" })} />
        <ToolbarAction label={l.redo} icon={<Redo {...ic} />} shortcut="Control+Y" shortcutLabel={`${MOD}Y`} disabled={!canRedo} onClick={() => onCommand({ type: "redo" })} />
      </ToolbarGroup>
      <ToolbarGroup>
        <ToolbarDropdown label={l.font} width="font" value={state.font} options={fonts.map((f) => ({ value: f, label: f, style: { fontFamily: `'${f}'` } }))} onValueChange={(v) => onCommand({ type: "font", value: v })} />
        <ToolbarDropdown label={l.size} width="size" value={state.size} options={sizes.map((s) => ({ value: s, label: s }))} onValueChange={(v) => onCommand({ type: "size", value: v })} />
      </ToolbarGroup>
      <ToolbarGroup
        overflow={[
          { id: "bold", label: l.bold, pressed: state.bold, onSelect: fmt("bold") },
          { id: "italic", label: l.italic, pressed: state.italic, onSelect: fmt("italic") },
          { id: "underline", label: l.underline, pressed: state.underline, onSelect: fmt("underline") },
        ]}
      >
        <ToolbarToggle label={l.bold} icon={<Bold {...ic} />} shortcut="Control+B" shortcutLabel={`${MOD}B`} pressed={state.bold} onPressedChange={fmt("bold")} />
        <ToolbarToggle label={l.italic} icon={<Italic {...ic} />} shortcut="Control+I" shortcutLabel={`${MOD}I`} pressed={state.italic} onPressedChange={fmt("italic")} />
        <ToolbarToggle label={l.underline} icon={<Underline {...ic} />} shortcut="Control+U" shortcutLabel={`${MOD}U`} pressed={state.underline} onPressedChange={fmt("underline")} />
      </ToolbarGroup>
      <ToolbarGroup
        overflow={[
          { id: "align-left", label: l.alignLeft, onSelect: () => onCommand({ type: "align", value: "left" }) },
          { id: "align-center", label: l.alignCenter, onSelect: () => onCommand({ type: "align", value: "center" }) },
          { id: "align-right", label: l.alignRight, onSelect: () => onCommand({ type: "align", value: "right" }) },
          { id: "currency", label: l.currency, icon: <IndianRupee {...ic} />, onSelect: () => onCommand({ type: "format-currency" }) },
          { id: "percent", label: l.percent, icon: <Percent {...ic} />, onSelect: () => onCommand({ type: "format-percent" }) },
          { id: "sum", label: l.sum, icon: <Sigma {...ic} />, onSelect: () => onCommand({ type: "sum" }) },
        ]}
      >
        <ToolbarMenuButton
          label={l.align}
          icon={alignIcon}
          items={(["left", "center", "right"] as const).map((a) => ({
            id: a,
            label: a === "left" ? l.alignLeft : a === "center" ? l.alignCenter : l.alignRight,
            checked: state.align === a,
            onSelect: () => onCommand({ type: "align", value: a }),
          }))}
        />
        <ToolbarAction label={l.currency} icon={<IndianRupee {...ic} />} onClick={() => onCommand({ type: "format-currency" })} />
        <ToolbarAction label={l.percent} icon={<Percent {...ic} />} onClick={() => onCommand({ type: "format-percent" })} />
        <ToolbarAction label={l.sum} icon={<Sigma {...ic} />} onClick={() => onCommand({ type: "sum" })} />
      </ToolbarGroup>
    </Toolbar>
  );
}

export interface DocToolbarState {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  list: "bullet" | "number" | null;
  align: TextAlign;
  /** The paragraph style's value (one of `styles`). */
  style: string;
}

export type DocCommand =
  | { type: "undo" }
  | { type: "redo" }
  | { type: "style"; value: string }
  | { type: "bold" | "italic" | "underline"; value: boolean }
  | { type: "list"; value: "bullet" | "number" | null }
  | { type: "align"; value: TextAlign }
  | { type: "link" }
  | { type: "insert-image" }
  | { type: "insert-table" };

export const DEFAULT_DOC_STYLES: ReadonlyArray<ToolbarOption> = [
  { value: "normal", label: "Normal text" },
  { value: "title", label: "Title" },
  { value: "h1", label: "Heading 1" },
  { value: "h2", label: "Heading 2" },
  { value: "h3", label: "Heading 3" },
];

export interface DocToolbarProps {
  state: DocToolbarState;
  onCommand: (command: DocCommand) => void;
  styles?: ReadonlyArray<ToolbarOption>;
  canUndo?: boolean;
  canRedo?: boolean;
  disabled?: boolean;
  labels?: Partial<OfficeToolbarLabels>;
  overflow?: "wrap" | "menu";
  className?: string;
}

/** The Docs toolbar (no ruler): undo/redo | style | B I U | lists | align | link | Insert ▾. */
export function DocToolbar({ state, onCommand, styles = DEFAULT_DOC_STYLES, canUndo = true, canRedo = true, disabled, labels: l0, overflow = "menu", className }: DocToolbarProps) {
  const l = { ...OFFICE_TOOLBAR_LABELS_EN, ...l0 };
  const fmt = (t: "bold" | "italic" | "underline") => () => onCommand({ type: t, value: !state[t] });
  const list = (v: "bullet" | "number") => () => onCommand({ type: "list", value: state.list === v ? null : v });
  const align = (v: TextAlign) => () => onCommand({ type: "align", value: v });
  return (
    <Toolbar aria-label={l.toolbar} moreLabel={l.more} overflow={overflow} disabled={disabled} className={className}>
      <ToolbarGroup>
        <ToolbarAction label={l.undo} icon={<Undo {...ic} />} shortcut="Control+Z" shortcutLabel={`${MOD}Z`} disabled={!canUndo} onClick={() => onCommand({ type: "undo" })} />
        <ToolbarAction label={l.redo} icon={<Redo {...ic} />} shortcut="Control+Y" shortcutLabel={`${MOD}Y`} disabled={!canRedo} onClick={() => onCommand({ type: "redo" })} />
      </ToolbarGroup>
      <ToolbarGroup>
        <ToolbarDropdown label={l.style} width="style" value={state.style} options={styles} onValueChange={(v) => onCommand({ type: "style", value: v })} />
      </ToolbarGroup>
      <ToolbarGroup
        overflow={[
          { id: "bold", label: l.bold, pressed: state.bold, onSelect: fmt("bold") },
          { id: "italic", label: l.italic, pressed: state.italic, onSelect: fmt("italic") },
          { id: "underline", label: l.underline, pressed: state.underline, onSelect: fmt("underline") },
        ]}
      >
        <ToolbarToggle label={l.bold} icon={<Bold {...ic} />} shortcut="Control+B" shortcutLabel={`${MOD}B`} pressed={state.bold} onPressedChange={fmt("bold")} />
        <ToolbarToggle label={l.italic} icon={<Italic {...ic} />} shortcut="Control+I" shortcutLabel={`${MOD}I`} pressed={state.italic} onPressedChange={fmt("italic")} />
        <ToolbarToggle label={l.underline} icon={<Underline {...ic} />} shortcut="Control+U" shortcutLabel={`${MOD}U`} pressed={state.underline} onPressedChange={fmt("underline")} />
      </ToolbarGroup>
      <ToolbarGroup
        overflow={[
          { id: "bullets", label: l.bullets, pressed: state.list === "bullet", onSelect: list("bullet") },
          { id: "numbers", label: l.numbers, pressed: state.list === "number", onSelect: list("number") },
        ]}
      >
        <ToolbarToggle label={l.bullets} icon={<List {...ic} />} pressed={state.list === "bullet"} onPressedChange={list("bullet")} />
        <ToolbarToggle label={l.numbers} icon={<ListOrdered {...ic} />} pressed={state.list === "number"} onPressedChange={list("number")} />
      </ToolbarGroup>
      <ToolbarGroup
        overflow={[
          { id: "align-left", label: l.alignLeft, pressed: state.align === "left", onSelect: align("left") },
          { id: "align-center", label: l.alignCenter, pressed: state.align === "center", onSelect: align("center") },
          { id: "align-right", label: l.alignRight, pressed: state.align === "right", onSelect: align("right") },
        ]}
      >
        <ToolbarToggle label={l.alignLeft} icon={<AlignLeft {...ic} />} pressed={state.align === "left"} onPressedChange={align("left")} />
        <ToolbarToggle label={l.alignCenter} icon={<AlignCenter {...ic} />} pressed={state.align === "center"} onPressedChange={align("center")} />
        <ToolbarToggle label={l.alignRight} icon={<AlignRight {...ic} />} pressed={state.align === "right"} onPressedChange={align("right")} />
      </ToolbarGroup>
      <ToolbarGroup
        overflow={[
          { id: "link", label: l.link, icon: <Link {...ic} />, onSelect: () => onCommand({ type: "link" }) },
          { id: "image", label: `${l.insert}: ${l.image}`, icon: <ImageIcon {...ic} />, onSelect: () => onCommand({ type: "insert-image" }) },
          { id: "table", label: `${l.insert}: ${l.table}`, icon: <Table {...ic} />, onSelect: () => onCommand({ type: "insert-table" }) },
        ]}
      >
        <ToolbarAction label={l.link} icon={<Link {...ic} />} shortcut="Control+K" shortcutLabel={`${MOD}K`} onClick={() => onCommand({ type: "link" })} />
        <ToolbarMenuButton
          label={l.insert}
          items={[
            { id: "image", label: l.image, icon: <ImageIcon {...ic} />, onSelect: () => onCommand({ type: "insert-image" }) },
            { id: "table", label: l.table, icon: <Table {...ic} />, onSelect: () => onCommand({ type: "insert-table" }) },
          ]}
        />
      </ToolbarGroup>
    </Toolbar>
  );
}

// ------------------------------------------------------------------------------------------ FormulaBar

export interface FormulaBarProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "onChange"> {
  /** The current cell or range ("D3", "B2:D9"). */
  cellRef: string;
  /** Typed into the reference box and Enter pressed: go to that cell (return false if it is not a cell). */
  onCellRefSubmit?: (ref: string) => boolean | void;
  formula: string;
  /** Editable when given. */
  onFormulaChange?: (formula: string) => void;
  /** Enter in the formula field. */
  onFormulaCommit?: (formula: string) => void;
  /** Escape in the formula field. */
  onFormulaCancel?: () => void;
  /** A formula error ("Unknown function SUMM"): drawn after the field and read with it. */
  error?: string;
  labels?: { bar?: string; cellRef?: string; formula?: string };
}

/** The formula bar: cell reference box, italic "fx", the formula in the mono family. */
export const FormulaBar = React.forwardRef<HTMLDivElement, FormulaBarProps>(
  ({ cellRef, onCellRefSubmit, formula, onFormulaChange, onFormulaCommit, onFormulaCancel, error, labels, className, ...rest }, ref) => {
    const [draftRef, setDraftRef] = React.useState(cellRef);
    const [refInvalid, setRefInvalid] = React.useState(false);
    const errId = React.useId();
    React.useEffect(() => {
      setDraftRef(cellRef);
      setRefInvalid(false);
    }, [cellRef]);
    return (
      <div ref={ref} role="group" aria-label={labels?.bar ?? "Formula bar"} data-slot="formula-bar" className={cn("xs-fx", className)} {...rest}>
        <input
          className="xs-fx-ref"
          aria-label={labels?.cellRef ?? "Cell reference"}
          value={draftRef}
          readOnly={!onCellRefSubmit}
          aria-invalid={refInvalid || undefined}
          spellCheck={false}
          autoComplete="off"
          onChange={(e) => {
            setDraftRef(e.target.value);
            setRefInvalid(false);
          }}
          onFocus={(e) => e.currentTarget.select()}
          onKeyDown={(e) => {
            if (e.key === "Enter" && onCellRefSubmit) {
              e.preventDefault();
              const ok = onCellRefSubmit(draftRef.trim().toUpperCase());
              setRefInvalid(ok === false);
            } else if (e.key === "Escape") {
              setDraftRef(cellRef);
              setRefInvalid(false);
            }
          }}
        />
        <span className="xs-fx-i" aria-hidden="true">
          fx
        </span>
        <input
          className="xs-fx-val"
          aria-label={labels?.formula ?? "Formula"}
          value={formula}
          readOnly={!onFormulaChange}
          spellCheck={false}
          autoComplete="off"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errId : undefined}
          onChange={(e) => onFormulaChange?.(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              onFormulaCommit?.(formula);
            } else if (e.key === "Escape") {
              e.preventDefault();
              onFormulaCancel?.();
            }
          }}
        />
        {error ? (
          <span className="xs-fx-error" id={errId} role="alert">
            <AlertCircle {...ic} />
            {error}
          </span>
        ) : null}
      </div>
    );
  },
);
FormulaBar.displayName = "FormulaBar";

// ------------------------------------------------------------------------------------------ SheetTabs

export interface SheetTab {
  id: string;
  name: string;
  /** The sheet's own tab colour (a workbook value, CSS colour). */
  colour?: string;
  /** A hidden sheet listed for unhiding: drawn in italics. */
  hiddenSheet?: boolean;
}

export interface SheetTabsProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "onSelect" | "onContextMenu"> {
  sheets: ReadonlyArray<SheetTab>;
  activeId: string;
  onSelect: (id: string) => void;
  onAdd?: () => void;
  /** Rename by double click, F2 or Enter. Return false to refuse a name (it stays in edit, marked invalid). */
  onRename?: (id: string, name: string) => boolean | void;
  /** Right click, the Menu key or Shift+F10 on a tab: open the sheet menu at `at` (viewport pixels). */
  onContextMenu?: (id: string, at: { x: number; y: number }, source: "pointer" | "keyboard") => void;
  /** id of the grid the tabs switch (aria-controls). */
  panelId?: string;
  labels?: { list?: string; add?: string; scrollBack?: string; scrollForward?: string; rename?: string };
}

/** A workbook's bottom tabs. See the file header. */
export const SheetTabs = React.forwardRef<HTMLDivElement, SheetTabsProps>(
  ({ sheets, activeId, onSelect, onAdd, onRename, onContextMenu, panelId, labels, className, ...rest }, ref) => {
    const scrollRef = React.useRef<HTMLDivElement | null>(null);
    const tabRefs = React.useRef(new Map<string, HTMLButtonElement>());
    const [renaming, setRenaming] = React.useState<string | null>(null);
    const [draft, setDraft] = React.useState("");
    const [invalid, setInvalid] = React.useState(false);
    const [scroll, setScroll] = React.useState({ back: false, fwd: false });
    const refocus = React.useRef<string | null>(null);

    const measure = React.useCallback(() => {
      const el = scrollRef.current;
      if (!el) return;
      const max = el.scrollWidth - el.clientWidth;
      const pos = Math.abs(el.scrollLeft); // negative in RTL
      setScroll((s) => {
        const next = { back: pos > 1, fwd: max - pos > 1 };
        return s.back === next.back && s.fwd === next.fwd ? s : next;
      });
    }, []);

    React.useEffect(() => {
      const el = scrollRef.current;
      if (!el) return;
      measure();
      el.addEventListener("scroll", measure, { passive: true });
      const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
      ro?.observe(el);
      return () => {
        el.removeEventListener("scroll", measure);
        ro?.disconnect();
      };
    }, [measure, sheets.length]);

    // Keep the active tab in view.
    React.useEffect(() => {
      tabRefs.current.get(activeId)?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    }, [activeId]);

    React.useEffect(() => {
      if (renaming === null && refocus.current) {
        tabRefs.current.get(refocus.current)?.focus();
        refocus.current = null;
      }
    }, [renaming]);

    const startRename = (s: SheetTab) => {
      if (!onRename) return;
      setDraft(s.name);
      setInvalid(false);
      setRenaming(s.id);
    };
    const finishRename = (commit: boolean) => {
      const id = renaming;
      if (id === null) return;
      const sheet = sheets.find((s) => s.id === id);
      const name = draft.trim();
      if (commit && sheet && name && name !== sheet.name) {
        const ok = onRename?.(id, name);
        if (ok === false) {
          setInvalid(true);
          return;
        }
      }
      refocus.current = id;
      setRenaming(null);
    };

    const onTabKey = (e: React.KeyboardEvent<HTMLButtonElement>, index: number, s: SheetTab) => {
      const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
      let next: number | null = null;
      if (e.key === (rtl ? "ArrowLeft" : "ArrowRight")) next = Math.min(sheets.length - 1, index + 1);
      else if (e.key === (rtl ? "ArrowRight" : "ArrowLeft")) next = Math.max(0, index - 1);
      else if (e.key === "Home") next = 0;
      else if (e.key === "End") next = sheets.length - 1;
      else if ((e.key === "F2" || e.key === "Enter") && onRename) {
        e.preventDefault();
        startRename(s);
        return;
      } else if ((e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) && onContextMenu) {
        e.preventDefault();
        const r = e.currentTarget.getBoundingClientRect();
        onContextMenu(s.id, { x: r.left, y: r.top }, "keyboard");
        return;
      }
      if (next === null || next === index) return;
      e.preventDefault();
      const id = sheets[next].id;
      tabRefs.current.get(id)?.focus();
      onSelect(id);
    };

    const scrollBy = (dir: 1 | -1) => {
      const el = scrollRef.current;
      if (!el) return;
      const rtl = getComputedStyle(el).direction === "rtl";
      el.scrollBy({ left: dir * (rtl ? -1 : 1) * Math.max(120, el.clientWidth * 0.6) });
    };

    return (
      <div ref={ref} data-slot="sheet-tabs" className={cn("xs-sheettabs", className)} {...rest}>
        {onAdd && (
          <IconButton label={labels?.add ?? "Add sheet"} onClick={onAdd}>
            <Plus {...ic} />
          </IconButton>
        )}
        <IconButton label={labels?.scrollBack ?? "Earlier sheets"} className="xs-sheettabs-scrollbtn" hidden={!scroll.back} tabIndex={-1} onClick={() => scrollBy(-1)}>
          <ChevronLeft {...ic} />
        </IconButton>
        <div ref={scrollRef} className="xs-sheettabs-scroll">
          {/* While a name is edited in place the row is a plain group of buttons: a tablist may own only
              tabs, and a tab cannot hold a text field (its children are presentational). The tab roles
              come back, and focus returns to the tab, when the field closes. */}
          <div role={renaming === null ? "tablist" : "group"} aria-label={labels?.list ?? "Sheets"} className="xs-sheettabs-list">
            {sheets.map((s, i) =>
              renaming === s.id ? (
                <input
                  key={s.id}
                  className="xs-sheettab-input"
                  aria-label={labels?.rename ?? "Sheet name"}
                  aria-invalid={invalid || undefined}
                  value={draft}
                  autoFocus
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(e) => {
                    setDraft(e.target.value);
                    setInvalid(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      finishRename(true);
                    } else if (e.key === "Escape") {
                      e.preventDefault();
                      e.stopPropagation();
                      finishRename(false);
                    }
                  }}
                  onBlur={() => finishRename(true)}
                />
              ) : (
                <button
                  key={s.id}
                  ref={(el) => {
                    if (el) tabRefs.current.set(s.id, el);
                    else tabRefs.current.delete(s.id);
                  }}
                  type="button"
                  role={renaming === null ? "tab" : undefined}
                  aria-selected={renaming === null ? s.id === activeId : undefined}
                  aria-current={renaming !== null && s.id === activeId ? "true" : undefined}
                  aria-controls={renaming === null ? panelId : undefined}
                  tabIndex={s.id === activeId ? 0 : -1}
                  className="xs-sheettab"
                  data-colour={s.colour ? "" : undefined}
                  data-hidden-sheet={s.hiddenSheet ? "" : undefined}
                  style={s.colour ? ({ "--xs-sheettab-c": s.colour } as React.CSSProperties) : undefined}
                  title={s.name}
                  onClick={() => onSelect(s.id)}
                  onDoubleClick={() => startRename(s)}
                  onKeyDown={(e) => onTabKey(e, i, s)}
                  onContextMenu={
                    onContextMenu
                      ? (e) => {
                          e.preventDefault();
                          if (s.id !== activeId) onSelect(s.id);
                          onContextMenu(s.id, { x: e.clientX, y: e.clientY }, "pointer");
                        }
                      : undefined
                  }
                >
                  <span>{s.name}</span>
                </button>
              ),
            )}
          </div>
        </div>
        <IconButton label={labels?.scrollForward ?? "Later sheets"} className="xs-sheettabs-scrollbtn" hidden={!scroll.fwd} tabIndex={-1} onClick={() => scrollBy(1)}>
          <ChevronRight {...ic} />
        </IconButton>
      </div>
    );
  },
);
SheetTabs.displayName = "SheetTabs";

// ------------------------------------------------------------------------------------------ SheetTitle, SheetGrid

export interface SheetTitleProps extends React.HTMLAttributes<HTMLDivElement> {
  title: string;
  /** The app after the title ("Sheets"). */
  appName?: string;
  /** The app icon (default: the Sheets grid glyph), drawn in --xs-ui-sheet-ic. */
  icon?: React.ReactNode;
  /** After the title, at the end ("Saved 10:42 IST"). */
  status?: React.ReactNode;
}

/** The title row of the Sheets strip: icon, file name, "· Sheets". */
export const SheetTitle = React.forwardRef<HTMLDivElement, SheetTitleProps>(({ title, appName = "Sheets", icon, status, className, ...rest }, ref) => (
  <div ref={ref} data-slot="sheet-title" className={cn("xs-stitle", className)} {...rest}>
    {icon ?? <Table {...ic} />}
    <span className="xs-stitle-name">{title}</span>
    <span className="xs-stitle-app">· {appName}</span>
    {status ? <span className="xs-stitle-status">{status}</span> : null}
  </div>
));
SheetTitle.displayName = "SheetTitle";

export interface SheetCell {
  value: React.ReactNode;
  numeric?: boolean;
  /** A header row of the data (bold). */
  head?: boolean;
  error?: boolean;
}

export interface SheetGridProps extends React.TableHTMLAttributes<HTMLTableElement> {
  /** Column letters (A, B, C …). */
  columns: ReadonlyArray<string>;
  /** Cells per row; the row numbers are drawn from `firstRow`. */
  rows: ReadonlyArray<ReadonlyArray<SheetCell>>;
  firstRow?: number;
  /** The current cell: [row index, column index] into `rows`. */
  current?: readonly [number, number];
  "aria-label"?: string;
}

/** The spreadsheet grid look (a preview of cells; the editor draws the live grid on its canvas). */
export const SheetGrid = React.forwardRef<HTMLTableElement, SheetGridProps>(({ columns, rows, firstRow = 1, current, className, ...rest }, ref) => (
  <div className={cn("xs-grid", className)} data-slot="sheet-grid">
    <table ref={ref} {...rest}>
      <thead>
        <tr>
          <th scope="col">
            <span className="xs-sr">Row</span>
          </th>
          {columns.map((c, ci) => (
            <th key={c} scope="col">
              {c}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, ri) => (
          <tr key={ri}>
            <th scope="row" className="xs-grid-rn">
              {firstRow + ri}
            </th>
            {row.map((cell, ci) => {
              const cur = !!current && current[0] === ri && current[1] === ci;
              return (
                <td
                  key={ci}
                  data-num={cell.numeric ? "" : undefined}
                  data-head={cell.head ? "" : undefined}
                  data-error={cell.error ? "" : undefined}
                  data-current={cur ? "" : undefined}
                  aria-current={cur ? "true" : undefined}
                >
                  {cell.value}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
));
SheetGrid.displayName = "SheetGrid";
