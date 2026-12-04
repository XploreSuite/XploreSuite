// SPDX-License-Identifier: AGPL-3.0-only
"use client";
//
// XploreSuite editor toolbar parts: what a rich-text editor's formatting bar (the mail composer, the
// signature editor) adds to the office Toolbar look (styles/office.css .xs-otb, .xs-icon-btn
// [aria-pressed], .xs-otb-sep). Look: styles/editor-toolbar.css, every value a theme token.
//
//   ToolbarPopover    a panel anchored under its toolbar button (role menu or dialog) on the menu
//                     surface: it takes the focus when it opens (the checked entry, else the first),
//                     the arrows move inside (a grid of `columns` for the leading [data-grid-item]
//                     entries; Left / Right swap in RTL), Home / End, Escape or Tab close it and put
//                     the focus back on its button, focus moving out closes it. It stays inside the
//                     toolbar's width and opens above its button when there is more room there.
//   ColorSwatch       one colour of a palette (role menuitemradio): the colour is data, given as
//                     --xs-swatch; the checked one carries the focus-colour ring.
//   SwatchGrid        the palette's grid, `columns` wide.
//   GridSizePicker    rows x columns picked by pointing (insert a table): cells light up to the
//                     pointer or focus, a caption says the size.
//   ToolbarColorMark  a toolbar icon that previews the colour in use: the glyph itself ("text") or a
//                     bar under it ("bar", a highlighter).
//   FontSizeGlyph     the two baseline-aligned A's of a font-size button, or the size chosen.
import * as React from "react";
import { popoverFitHeight, popoverShift } from "@/lib/popover-shift";
import { cn } from "@/lib/cn";
import { MenuPanel } from "@/components/ui/dropdown-menu";
import { PopoverPanel } from "@/components/ui/popover";

// ------------------------------------------------------------------------------------------ ToolbarPopover

/** menu: the library's MenuPanel (a list of choices); dialog: a PopoverPanel (a grid picker, a panel). */
export type ToolbarPopoverRole = "menu" | "dialog";

export interface ToolbarPopoverProps {
  /** Accessible name ("Font size"). */
  label: string;
  role: ToolbarPopoverRole;
  /** Arrange the leading `[data-grid-item]` entries in rows of this many. */
  columns?: number;
  onClose: () => void;
  /** The toolbar button that opened it: the focus returns there. */
  triggerRef: React.RefObject<HTMLElement | null>;
  /** Layout only (padding, width, a flex row). */
  className?: string;
  children: React.ReactNode;
}

export function ToolbarPopover({ label, role, columns, onClose, triggerRef, className, children }: ToolbarPopoverProps) {
  const ref = React.useRef<HTMLDivElement>(null);
  const items = () => Array.from(ref.current?.querySelectorAll<HTMLElement>("button:not([disabled])") ?? []);

  React.useEffect(() => {
    const list = items();
    const checked = list.find((el) => el.getAttribute("aria-checked") === "true");
    (checked ?? list[0])?.focus();
  }, []);

  // Anchored to its button, it would run off a narrow toolbar's edge.
  React.useLayoutEffect(() => {
    const el = ref.current;
    const toolbar = el?.closest('[role="toolbar"]');
    if (!el || !toolbar) return;
    const box = toolbar.getBoundingClientRect();
    const shift = popoverShift(el.getBoundingClientRect(), {
      left: Math.max(box.left, 0),
      right: Math.min(box.right, window.innerWidth),
    });
    if (shift !== 0) el.style.transform = `translateX(${shift}px)`;
    // Too tall for the room under its button (a short window, 150 % zoom): above it when there is
    // more room there, and scrolling inside either way.
    const trigger = triggerRef.current?.getBoundingClientRect();
    const rect = el.getBoundingClientRect();
    const fit = trigger ? popoverFitHeight({ top: rect.top, height: rect.height }, trigger, window.innerHeight) : null;
    if (fit) {
      if (fit.above) {
        el.style.top = "auto";
        el.style.bottom = "100%";
        el.dataset.above = "";
      }
      el.style.maxHeight = `${fit.maxHeight}px`;
      el.style.overflowY = "auto";
    }
    // triggerRef is a ref: it does not change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const close = (returnFocus: boolean) => {
    onClose();
    if (returnFocus) triggerRef.current?.focus();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const list = items();
    const i = list.indexOf(document.activeElement as HTMLElement);
    const rtl = ref.current ? getComputedStyle(ref.current).direction === "rtl" : false;
    const gridCount = columns ? list.filter((el) => el.hasAttribute("data-grid-item")).length : 0;
    const inGrid = columns && i >= 0 && i < gridCount;
    let next = -1;
    switch (e.key) {
      case "Escape":
      case "Tab":
        e.preventDefault();
        e.stopPropagation();
        close(true);
        return;
      case "ArrowDown":
        next = inGrid ? (i + columns! < gridCount ? i + columns! : gridCount < list.length ? gridCount : i) : Math.min(i + 1, list.length - 1);
        break;
      case "ArrowUp":
        next = inGrid ? (i - columns! >= 0 ? i - columns! : i) : i === gridCount && gridCount > 0 ? gridCount - 1 : Math.max(i - 1, 0);
        break;
      case "ArrowRight":
      case "ArrowLeft": {
        if (!columns) return;
        const forward = (e.key === "ArrowRight") !== rtl;
        next = forward ? Math.min(i + 1, list.length - 1) : Math.max(i - 1, 0);
        break;
      }
      case "Home":
        next = 0;
        break;
      case "End":
        next = list.length - 1;
        break;
      default:
        return;
    }
    e.preventDefault();
    e.stopPropagation();
    list[next]?.focus();
  };

  const common = {
    ref,
    "data-slot": "toolbar-popover",
    onKeyDown,
    // Focus moving out (a click elsewhere, a screen reader jump) closes it.
    onBlur: (e: React.FocusEvent<HTMLDivElement>) => {
      const to = e.relatedTarget as Node | null;
      if (to && !ref.current?.contains(to) && !triggerRef.current?.contains(to)) close(false);
    },
  };
  // A menu is the library's menu panel; a picker or panel is a popover card on the same surface.
  return role === "dialog" ? (
    <PopoverPanel {...common} aria-label={label} className={cn("xs-tbpop w-auto p-1.5", className)}>
      {children}
    </PopoverPanel>
  ) : (
    <MenuPanel {...common} label={label} className={cn("xs-tbpop", className)}>
      {children}
    </MenuPanel>
  );
}

// ------------------------------------------------------------------------------------------ colours

export interface ColorSwatchProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children" | "color"> {
  /** The colour (data: what is written into the document). */
  color: string;
  /** Its name, for screen readers and the tooltip. */
  label: string;
  checked?: boolean;
}

/** One colour of a palette (a menuitemradio of the palette's menu). */
export const ColorSwatch = React.forwardRef<HTMLButtonElement, ColorSwatchProps>(function ColorSwatch(
  { color, label, checked = false, className, style, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type="button"
      role="menuitemradio"
      aria-checked={checked}
      aria-label={label}
      title={label}
      data-grid-item=""
      className={cn("xs-swatch", className)}
      style={{ ...style, "--xs-swatch": color } as React.CSSProperties}
      {...props}
    />
  );
});

/** The grid of a palette, `columns` swatches wide. */
export function SwatchGrid({ columns = 8, className, style, ...props }: React.HTMLAttributes<HTMLDivElement> & { columns?: number }) {
  return <div className={cn("xs-swatch-grid", className)} style={{ ...style, "--xs-cols": columns } as React.CSSProperties} {...props} />;
}

/** A toolbar glyph that previews the colour in use: the glyph itself, or a bar under it. */
export function ToolbarColorMark({ color, kind, children }: { color: string | null; kind: "text" | "bar"; children: React.ReactNode }) {
  return (
    <span
      className="xs-tbcolor"
      data-kind={kind}
      data-set={color ? "" : undefined}
      style={color ? ({ "--xs-swatch": color } as React.CSSProperties) : undefined}
    >
      {children}
      {kind === "bar" ? <span className="xs-tbcolor-bar" aria-hidden="true" /> : null}
    </span>
  );
}

// ------------------------------------------------------------------------------------------ size pickers

export interface GridSizePickerProps {
  rows: number;
  columns: number;
  /** The name of one cell ("3 rows by 4 columns"). */
  cellLabel: (rows: number, columns: number) => string;
  /** The caption before a cell is pointed at ("Pick a size"). */
  hint: string;
  onPick: (rows: number, columns: number) => void;
}

/** Rows x columns picked by pointing: the cells up to the pointer (or focus) light up. */
export function GridSizePicker({ rows, columns, cellLabel, hint, onPick }: GridSizePickerProps) {
  const [hover, setHover] = React.useState<{ r: number; c: number } | null>(null);
  return (
    <div className="xs-gridpick">
      <div
        className="xs-gridpick-cells"
        style={{ "--xs-cols": columns } as React.CSSProperties}
        onMouseLeave={() => setHover(null)}
      >
        {Array.from({ length: rows * columns }).map((_, i) => {
          const r = Math.floor(i / columns);
          const c = i % columns;
          const on = !!hover && r <= hover.r && c <= hover.c;
          return (
            <button
              key={i}
              type="button"
              data-grid-item=""
              data-on={on ? "" : undefined}
              aria-label={cellLabel(r + 1, c + 1)}
              className="xs-gridpick-cell"
              onMouseEnter={() => setHover({ r, c })}
              onFocus={() => setHover({ r, c })}
              onClick={() => onPick(r + 1, c + 1)}
            />
          );
        })}
      </div>
      <div className="xs-gridpick-caption" aria-hidden="true">
        {hover ? `${hover.r + 1} × ${hover.c + 1}` : hint}
      </div>
    </div>
  );
}

/** The font-size button's face: two baseline-aligned A's, or the size chosen ("14"). */
export function FontSizeGlyph({ size }: { size?: string | null }) {
  if (size) return <span className="xs-tbsize" data-value="">{size}</span>;
  return (
    <span className="xs-tbsize" aria-hidden="true">
      <span data-part="big">A</span>
      <span data-part="small">A</span>
    </span>
  );
}
