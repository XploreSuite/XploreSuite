// SPDX-License-Identifier: AGPL-3.0-only
"use client";
//
// XploreSuite SegmentedControl: one choice out of two to five, all visible (Light / Dark / System,
// Day / Week / Month, List / Grid). A radio group: one tab stop, arrow keys move AND choose (Left /
// Right swap in RTL, Up / Down too), Home / End, disabled options are skipped. The selected thumb
// slides between options in --xs-dur-base (the motion tokens flatten it under reduced motion).
// Look: styles/navigation.css .xs-seg, per theme through --xs-ui-seg-on-* (a tone thumb, or Bold
// Navy's solid navy one) and --xs-r-btn (pills in Friendly Rounded, square in Crisp Grid).
//
//   <SegmentedControl aria-label="Mode" value={pref} onValueChange={setPref}
//     options={[{ value: "light", label: "Light", icon: <Sun className="xs-ic" /> }, …]} />
//   uncontrolled: defaultValue="week"; size="sm|md|lg"; block (full width, equal shares) or
//   block="fit" (full width, each option as wide as its label plus a share of the rest); disabled;
//   columns={2}: the options in a grid of that many columns, for a choice that is spatial (four
//   corners as a 2 x 2). Arrows still move in reading order; the thumb slides in both directions.
//   On a touch screen (pointer: coarse) every option is at least 44px tall.
import * as React from "react";
import { cn } from "@/lib/cn";

export interface SegmentedOption<V extends string = string> {
  value: V;
  label: React.ReactNode;
  /** Shown before the label; with iconOnly the label becomes the accessible name. */
  icon?: React.ReactNode;
  /** Draw only the icon (the label still names the option for screen readers and the tooltip). */
  iconOnly?: boolean;
  disabled?: boolean;
  /** Tooltip; defaults to the label when it is a string and the option is icon-only. */
  title?: string;
}

export interface SegmentedControlProps<V extends string = string>
  extends Omit<React.HTMLAttributes<HTMLDivElement>, "onChange" | "defaultValue"> {
  options: ReadonlyArray<SegmentedOption<V>>;
  value?: V;
  defaultValue?: V;
  onValueChange?: (value: V) => void;
  size?: "sm" | "md" | "lg";
  /**
   * Stretch to the container's width: true, options sharing it equally; "fit", each as wide as its
   * label plus an even share of the rest (long labels such as "Aufgaben" get more room).
   */
  block?: boolean | "fit";
  disabled?: boolean;
  /**
   * Lay the options out in a grid of this many columns (four corners as a 2 x 2), in reading order.
   * The arrow keys keep moving through them in that order.
   */
  columns?: number;
  /** Name of the group, when no visible label names it with aria-labelledby. */
  "aria-label"?: string;
}

function SegmentedControlInner<V extends string>(
  { options, value, defaultValue, onValueChange, size = "md", block, disabled, columns, className, onKeyDown, ...rest }: SegmentedControlProps<V>,
  ref: React.ForwardedRef<HTMLDivElement>,
) {
  const [inner, setInner] = React.useState<V | undefined>(defaultValue ?? options.find((o) => !o.disabled)?.value);
  const current = value !== undefined ? value : inner;
  const rootRef = React.useRef<HTMLDivElement | null>(null);
  const itemRefs = React.useRef<Array<HTMLButtonElement | null>>([]);
  const [thumb, setThumb] = React.useState<{ x: number; y: number; w: number; h: number; animate: boolean } | null>(null);
  const measured = React.useRef(false);

  const setRefs = (el: HTMLDivElement | null) => {
    rootRef.current = el;
    if (typeof ref === "function") ref(el);
    else if (ref) ref.current = el;
  };

  const choose = (v: V) => {
    if (disabled || v === current) return;
    if (value === undefined) setInner(v);
    onValueChange?.(v);
  };

  const selectedIndex = options.findIndex((o) => o.value === current);

  // Measure the checked option and move the thumb there; the first placement does not animate.
  const place = React.useCallback(() => {
    const el = selectedIndex >= 0 ? itemRefs.current[selectedIndex] : null;
    if (!el) {
      setThumb(null);
      return;
    }
    const next = { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight, animate: measured.current };
    measured.current = true;
    setThumb((prev) => (prev && prev.x === next.x && prev.y === next.y && prev.w === next.w && prev.h === next.h ? prev : next));
  }, [selectedIndex]);

  React.useLayoutEffect(() => {
    place();
  }, [place, options.length, size, block, columns]);

  // Labels change width with the font loading and the container with the window.
  React.useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => place());
    ro.observe(root);
    return () => ro.disconnect();
  }, [place]);

  const enabledIndexes = options.map((o, i) => (o.disabled ? -1 : i)).filter((i) => i >= 0);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(e);
    if (e.defaultPrevented || disabled || enabledIndexes.length === 0) return;
    const rtl = rootRef.current ? getComputedStyle(rootRef.current).direction === "rtl" : false;
    const focusedIndex = itemRefs.current.findIndex((el) => el === document.activeElement);
    const from = focusedIndex >= 0 ? focusedIndex : selectedIndex;
    const pos = enabledIndexes.indexOf(from);
    let next: number | null = null;
    const fwd = e.key === "ArrowDown" || e.key === (rtl ? "ArrowLeft" : "ArrowRight");
    const back = e.key === "ArrowUp" || e.key === (rtl ? "ArrowRight" : "ArrowLeft");
    if (fwd) next = enabledIndexes[(pos + 1 + enabledIndexes.length) % enabledIndexes.length];
    else if (back) next = enabledIndexes[(pos - 1 + enabledIndexes.length) % enabledIndexes.length];
    else if (e.key === "Home") next = enabledIndexes[0];
    else if (e.key === "End") next = enabledIndexes[enabledIndexes.length - 1];
    if (next === null || next === undefined) return;
    e.preventDefault();
    itemRefs.current[next]?.focus();
    choose(options[next].value);
  };

  // The one tab stop: the checked option, or the first enabled one when none is checked.
  const tabStop = selectedIndex >= 0 && !options[selectedIndex].disabled ? selectedIndex : enabledIndexes[0];

  const grid = columns && columns > 1 ? { "--xs-seg-cols": columns } : null;
  const style = thumb || grid
    ? ({
        ...rest.style,
        ...grid,
        ...(thumb ? { "--xs-seg-x": `${thumb.x}px`, "--xs-seg-y": `${thumb.y}px`, "--xs-seg-w": `${thumb.w}px`, "--xs-seg-h": `${thumb.h}px` } : null),
      } as React.CSSProperties)
    : rest.style;

  return (
    <div
      ref={setRefs}
      role="radiogroup"
      aria-disabled={disabled || undefined}
      data-slot="segmented-control"
      data-size={size}
      data-block={block === "fit" ? "fit" : block ? "" : undefined}
      data-columns={grid ? columns : undefined}
      data-thumb={thumb ? (thumb.animate ? "" : "instant") : undefined}
      className={cn("xs-seg", className)}
      onKeyDown={handleKeyDown}
      {...rest}
      style={style}
    >
      <span className="xs-seg-thumb" aria-hidden="true" />
      {options.map((o, i) => {
        const checked = o.value === current;
        const name = typeof o.label === "string" ? o.label : undefined;
        return (
          <button
            key={o.value}
            ref={(el) => {
              itemRefs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-label={o.iconOnly ? name : undefined}
            title={o.title ?? (o.iconOnly ? name : undefined)}
            disabled={disabled || o.disabled}
            tabIndex={i === tabStop ? 0 : -1}
            data-value={o.value}
            data-icon-only={o.iconOnly ? "" : undefined}
            className="xs-seg-item"
            onClick={() => choose(o.value)}
          >
            {o.icon}
            {o.iconOnly ? null : <span>{o.label}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** One choice of a few, all visible. See the file header. */
export const SegmentedControl = React.forwardRef(SegmentedControlInner) as <V extends string = string>(
  props: SegmentedControlProps<V> & { ref?: React.Ref<HTMLDivElement> },
) => React.ReactElement;
