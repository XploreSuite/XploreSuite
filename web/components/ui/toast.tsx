"use client";

import { useEffect, useLayoutEffect, useState, useCallback, useRef, useId } from "react";
import { shortcutKey } from "@/lib/keyboard";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { X, CheckCircle, AlertCircle, Info, AlertTriangle, Loader2, Puzzle } from "@/components/icons";
import { cn } from "@/lib/utils";
import { TOUCH_HIT_AREA } from "@/components/ui/button";
import { useContextMenuOpen } from "@/components/ui/context-menu";
import { useMediaQuery, narrowerThan } from "@/hooks/use-media-query";
import { computeToastPlacement, stackWouldCoverFocus, TOAST_AVOID_BOTTOM, TOAST_AVOID_END, TOAST_EDGE } from "@/lib/toast-placement";

export type ToastType = "success" | "error" | "info" | "warning";

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface Toast {
  id: string;
  type: ToastType;
  title: string;
  message?: string;
  duration?: number;
  onClick?: () => void;
  /**
   * Called when the user closes the toast: the close button, a click on the
   * toast or on one of its actions. Not called when it times out.
   */
  onDismiss?: () => void;
  icon?: React.ReactNode;
  action?: ToastAction;
  secondaryAction?: ToastAction;
  /**
   * A third action. Three buttons do not fit beside the text, so a toast
   * that has one lays its actions out on a row of their own.
   */
  tertiaryAction?: ToastAction;
  /** More actions at the end of that row. Needs a tertiaryAction. */
  extraActions?: ToastAction[];
  /**
   * Work in progress, e.g. an upload: 0..1, or null while the amount is
   * unknown. The bottom line then shows progress instead of a countdown,
   * and the toast stays until it is updated or removed.
   */
  progress?: number | null;
  /**
   * Hovering pauses the countdown so a toast can be read. Off for a toast
   * whose action stops working at a fixed time, like Undo send: there the
   * countdown has to match the time that is left.
   */
  pauseOnHover?: boolean;
  /**
   * Read out after the title and message but not shown, e.g. "Press Ctrl+Z
   * to undo." for a toast whose Undo has a shortcut.
   */
  srHint?: string;
  /**
   * A plugin asked for the toast (api.toast.*): the toast names it in a line
   * of its own under the text, which the plugin's text can't reach. The name
   * is kept with the toast, so it still shows once the plugin is turned off.
   */
  pluginId?: string;
  pluginName?: string;
  /**
   * A body of its own in place of the icon, title and message, such as a
   * plugin's notice (api.ui.showNotice). The toast draws a line over it with
   * the plugin's name and the close button, shown at all times; the title is
   * only read out.
   */
  content?: React.ReactNode;
}

interface ToastProps {
  toast: Toast;
  onClose: (id: string) => void;
  /** Kept out of sight for now (a menu is open over it): the countdown waits. */
  held?: boolean;
  /** The pointer is on the stack: counts as hovering every toast in it. */
  stackHovered?: boolean;
  /** The toast goes away with the keyboard focus in it: put the focus back. */
  onFocusLost?: () => void;
}

/**
 * Jumps to the newest toast from anywhere (Alt+Shift+N), so its Undo can be
 * reached without tabbing through the page. Listed in lib/keyboard-shortcuts.
 */
export function isFocusToastShortcut(e: KeyboardEvent): boolean {
  return e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && shortcutKey(e) === "n";
}

/** A modal dialog is open: keys and focus belong to it. */
function modalOpen(): boolean {
  return document.querySelector('[aria-modal="true"]') !== null;
}

const icons = {
  success: CheckCircle,
  error: AlertCircle,
  info: Info,
  warning: AlertTriangle,
};

// The look is styles/overlays.css .xs-toast: the mock's inverse card (dark in light mode, light
// in dark mode: --xs-c-toast-bg / -fg / -link), entering and leaving with --xs-motion-toast
// (data-state="open|closed"). Only errors and warnings carry a mark, in their status colours; a
// success or an info toast is its text, as in the mock (repos/branding/APP.md).
const MARKED: Record<ToastType, boolean> = { success: false, info: false, error: true, warning: true };

// A sideways swipe this far (px) on a touch screen dismisses the toast.
const SWIPE_DISMISS_DISTANCE = 72;

export function ToastItem({ toast, onClose, held = false, stackHovered = false, onFocusLost }: ToastProps) {
  const tCommon = useTranslations("common");
  const tPlugin = useTranslations("plugins.dialog");
  const Icon = icons[toast.type];
  const [exiting, setExiting] = useState(false);
  // Swipe to dismiss (touch only): how far it is dragged, and where it flew off to.
  const [dragX, setDragX] = useState(0);
  const [flungTo, setFlungTo] = useState<number | null>(null);
  const swipeRef = useRef<{ id: number; x: number; y: number; horizontal: boolean | null } | null>(null);
  // Swiping holds the countdown; so do the pointer over the toast and the
  // keyboard focus in it (2.2.1), unless the action stops working at a fixed
  // time (pauseOnHover: false).
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const remainingRef = useRef(toast.duration ?? 5000);
  const startRef = useRef(Date.now());
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isProgress = toast.progress !== undefined;

  // A toast updated in place (a finished upload) starts a fresh countdown.
  const lastDurationRef = useRef(toast.duration);
  if (lastDurationRef.current !== toast.duration) {
    lastDurationRef.current = toast.duration;
    remainingRef.current = toast.duration ?? 5000;
  }

  const dismiss = useCallback(() => {
    setExiting(true);
    // Removing the toast would drop the focus onto <body>.
    if (rootRef.current?.contains(document.activeElement)) onFocusLost?.();
    setTimeout(() => onClose(toast.id), 280);
  }, [onClose, toast.id, onFocusLost]);

  const dismissByUser = useCallback(() => {
    try {
      toast.onDismiss?.();
    } catch {
      // A failing listener must not keep the toast on screen.
    }
    dismiss();
  }, [toast, dismiss]);

  const canPause = toast.pauseOnHover !== false;
  const waiting = paused || held || (canPause && (hovered || focused || stackHovered));
  useEffect(() => {
    if (!toast.duration || toast.duration <= 0 || isProgress) return;

    if (waiting) {
      if (timerRef.current) clearTimeout(timerRef.current);
      remainingRef.current = remainingRef.current - (Date.now() - startRef.current);
      return;
    }

    startRef.current = Date.now();
    timerRef.current = setTimeout(dismiss, remainingRef.current);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [toast.duration, waiting, dismiss, isProgress]);

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType !== "touch" || exiting) return;
    swipeRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY, horizontal: null };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const swipe = swipeRef.current;
    if (!swipe || swipe.id !== e.pointerId) return;
    const dx = e.clientX - swipe.x;
    const dy = e.clientY - swipe.y;
    if (swipe.horizontal === null) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      swipe.horizontal = Math.abs(dx) > Math.abs(dy);
      if (swipe.horizontal) setPaused(true);
    }
    if (swipe.horizontal) setDragX(dx);
  };
  const endSwipe = (e: React.PointerEvent) => {
    const swipe = swipeRef.current;
    if (!swipe || swipe.id !== e.pointerId) return;
    swipeRef.current = null;
    if (!swipe.horizontal) return;
    const dx = e.clientX - swipe.x;
    if (Math.abs(dx) >= SWIPE_DISMISS_DISTANCE) {
      setFlungTo(Math.sign(dx) * window.innerWidth);
      try {
        toast.onDismiss?.();
      } catch {
        // A failing listener must not keep the toast on screen.
      }
      setTimeout(() => onClose(toast.id), 200);
    } else {
      setDragX(0);
      setPaused(false);
    }
  };
  // The click that ends a swipe is not a tap on the toast.
  const swiped = dragX !== 0 || flungTo !== null;

  const actionButton = (action: ToastAction) => (
    <button
      onClick={(e) => {
        e.stopPropagation();
        try {
          action.onClick();
          dismissByUser();
        } catch {
          // Don't close toast on error so user can retry
        }
      }}
      className={cn("xs-toast-action", TOUCH_HIT_AREA)}
    >
      {action.label}
    </button>
  );

  const closeButton = (
    <button
      type="button"
      data-toast-close=""
      aria-label={tCommon("close")}
      title={tCommon("close")}
      onClick={(e) => {
        e.stopPropagation();
        dismissByUser();
      }}
      className={cn(
        "xs-toast-close",
        TOUCH_HIT_AREA,
        // Phones swipe a toast away instead; a body of its own may take the
        // swipe for itself, so that one keeps its button.
        toast.content === undefined && "max-sm:hidden",
        toast.content !== undefined || !toast.duration || toast.duration <= 0
          ? "opacity-100"
          : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 pointer-coarse:opacity-100"
      )}
    >
      <X aria-hidden="true" />
    </button>
  );

  return (
    <div
      className={cn(
        "toast-item group xs-toast",
        "w-[360px] max-w-[calc(100vw-2.5rem)]",
        // Phone: as wide as the screen allows (the container keeps 12px).
        "max-sm:w-full max-sm:max-w-none touch-pan-y"
      )}
      data-type={toast.type}
      data-state={exiting ? "closed" : "open"}
      data-custom={toast.content !== undefined ? "" : undefined}
      data-clickable={toast.onClick && !toast.action ? "" : undefined}
      style={
        flungTo !== null
          ? { transform: `translateX(${flungTo}px)`, opacity: 0, transition: "transform var(--xs-dur-base) var(--xs-ease-exit), opacity var(--xs-dur-base) var(--xs-ease-exit)" }
          : dragX !== 0
            ? { transform: `translateX(${dragX}px)`, opacity: Math.max(0.3, 1 - Math.abs(dragX) / 240) }
            : undefined
      }
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endSwipe}
      onPointerCancel={endSwipe}
      ref={rootRef}
      role="group"
      aria-labelledby={titleId}
      tabIndex={-1}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false);
      }}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        // The toast's, not the page's Escape (closing the open message).
        e.stopPropagation();
        dismissByUser();
      }}
      onClick={() => {
        if (swiped) return;
        if (toast.onClick && !toast.action) {
          toast.onClick();
          dismissByUser();
        }
      }}
    >
      {toast.content !== undefined ? (
        <>
          <div data-toast-header="" className="xs-toast-head">
            <p id={titleId} className="sr-only">{toast.title}</p>
            <p className="xs-toast-src min-w-0 flex-1" data-toast-source="">
              <Puzzle aria-hidden="true" />
              <span className="min-w-0 truncate">{tPlugin("from_plugin", { name: toast.pluginName || toast.pluginId || "" })}</span>
            </p>
            {closeButton}
          </div>
          <div data-toast-content="" className="min-w-0">{toast.content}</div>
        </>
      ) : (<>
      {/* Icon */}
      {toast.icon !== undefined ? (
        toast.icon
      ) : isProgress ? (
        <span className="xs-toast-mark" data-busy="" aria-hidden="true"><Loader2 /></span>
      ) : MARKED[toast.type] ? (
        <span className="xs-toast-mark" aria-hidden="true"><Icon /></span>
      ) : null}

      {/* Content, with the actions next to it while the text keeps a readable
          width. Longer labels (other languages) take the line below instead
          of squeezing the text to a word per line. */}
      <div data-toast-body="" className="flex-1 min-w-0 flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <div className="flex-1 min-w-[6rem] pt-px">
          <p id={titleId} className="xs-toast-title wrap-anywhere">{toast.title}</p>
          {toast.message && (
            <p className="xs-toast-msg wrap-anywhere">{toast.message}</p>
          )}
          {toast.pluginId && (
            <p className="xs-toast-src" data-toast-source="">
              <Puzzle aria-hidden="true" />
              <span className="min-w-0 truncate">{tPlugin("from_plugin", { name: toast.pluginName || toast.pluginId })}</span>
            </p>
          )}
          {toast.tertiaryAction && (
            <div className="flex flex-wrap items-center gap-1 mt-1.5 -ms-1.5">
              {actionButton(toast.tertiaryAction)}
              {toast.secondaryAction && actionButton(toast.secondaryAction)}
              {toast.action && actionButton(toast.action)}
              {toast.extraActions?.map((action) => <span key={action.label} className="contents">{actionButton(action)}</span>)}
            </div>
          )}
        </div>

        {!toast.tertiaryAction && (toast.action || toast.secondaryAction) && (
          <div data-toast-actions="" className="flex flex-wrap items-center gap-1 max-w-full -ms-1.5">
            {toast.secondaryAction && actionButton(toast.secondaryAction)}
            {toast.action && actionButton(toast.action)}
          </div>
        )}
      </div>

      {/* Close button. Phones swipe the toast away instead. A toast that stays
          until closed shows it all the time: that's the only way it goes. */}
      {closeButton}
      </>)}

      {/* Progress line: the same line as the countdown, filled by the work done */}
      {isProgress && (
        <div
          className="xs-toast-track"
          role="progressbar"
          aria-labelledby={titleId}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={toast.progress == null ? undefined : Math.round(toast.progress * 100)}
        >
          <div
            className="xs-toast-fill"
            data-indeterminate={toast.progress == null ? "" : undefined}
            style={toast.progress == null ? undefined : { width: `${Math.max(0, Math.min(1, toast.progress)) * 100}%` }}
          />
        </div>
      )}

      {/* Countdown line */}
      {!isProgress && !!toast.duration && toast.duration > 0 && (
        <div className="xs-toast-track" aria-hidden="true">
          <div
            className="xs-toast-fill"
            data-countdown=""
            style={{
              animationDuration: `${toast.duration}ms`,
              animationPlayState: waiting ? "paused" : "running",
            }}
          />
        </div>
      )}
    </div>
  );
}

const noop = () => {};

/**
 * A toast drawn in place with its countdown held: the gallery and previews. The same ToastItem
 * the stack draws, so it looks and behaves the same (its actions still run).
 */
export function ToastView({ toast, onClose = noop }: { toast: Omit<Toast, "id"> & { id?: string }; onClose?: (id: string) => void }) {
  return <ToastItem toast={{ ...toast, id: toast.id ?? "toast-view" }} onClose={onClose} held />;
}

/**
 * Keeps the stack where lib/toast-placement puts it, while toasts are up: at
 * the bottom end corner above what is docked at the bottom on screen now,
 * beside a sheet at the window's end, and at the top end corner while it
 * would cover the focused element (WCAG 2.4.11; not on a phone, where the
 * top is the header with Back and the message actions, #1472). Measured
 * again in the frame after anything on the page changes, scrolls or
 * resizes, and when the focus moves or the focused element goes. It stays
 * put while the pointer is on or near it, so an Undo doesn't move away from
 * the pointer heading for it.
 */
function useToastPlacement(
  containerRef: React.RefObject<HTMLDivElement | null>,
  active: boolean,
  phone: boolean,
): void {
  useLayoutEffect(() => {
    const stack = containerRef.current;
    if (!active || !stack) return;
    let frame = 0;
    let pointer: { x: number; y: number } | null = null;
    const near = () => {
      if (!pointer || phone) return false;
      const r = stack.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return false;
      const m = POINTER_HOLD_MARGIN;
      return pointer.x >= r.left - m && pointer.x <= r.right + m && pointer.y >= r.top - m && pointer.y <= r.bottom + m;
    };
    const apply = (force = false) => {
      frame = 0;
      if (!force && near()) return;
      const rtl = getComputedStyle(stack).direction === "rtl";
      const place = computeToastPlacement(stack, { phone, rtl });
      const dodge = !phone && stackWouldCoverFocus(stack, place, rtl);
      const set = (prop: "bottom" | "top" | "insetInlineEnd", value: string) => {
        if (stack.style[prop] !== value) stack.style[prop] = value;
      };
      set("bottom", dodge ? "auto" : `${place.bottom}px`);
      set("top", dodge ? `${TOAST_EDGE}px` : "");
      set("insetInlineEnd", place.end === null ? "" : `${place.end}px`);
      if (dodge) {
        if (stack.dataset.dodging === undefined) stack.dataset.dodging = "true";
      } else if (stack.dataset.dodging !== undefined) {
        delete stack.dataset.dodging;
      }
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(() => apply());
    };
    // Before the first paint: a new toast appears in its place.
    apply(true);

    // Something docked resized without a change in the page (a field growing).
    const watched = new Set<Element>();
    const sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    const watch = () => {
      if (!sizes) return;
      const now = new Set(document.querySelectorAll(`${TOAST_AVOID_BOTTOM}, ${TOAST_AVOID_END}`));
      for (const el of watched) if (!now.has(el)) { sizes.unobserve(el); watched.delete(el); }
      for (const el of now) if (!watched.has(el)) { sizes.observe(el); watched.add(el); }
    };
    watch();
    // The page changed: a box opened, closed or grew, a route rendered another
    // page. Changes inside the stack itself (its own toasts) don't count.
    const mutations = new MutationObserver((records) => {
      if (!records.some((r) => !stack.contains(r.target))) return;
      watch();
      schedule();
    });
    mutations.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "style", "hidden", "open", "data-toast-avoid", "data-end-sheet"],
    });

    const onPointer = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" && e.pointerType !== "pen") return;
      const wasNear = near();
      pointer = { x: e.clientX, y: e.clientY };
      // Leaving: catch up on what changed meanwhile.
      if (wasNear && !near()) schedule();
    };
    const onPointerOut = (e: PointerEvent) => {
      if (e.relatedTarget) return;
      pointer = null;
      schedule();
    };
    // Focus moved, or the focused element went (no focusin then).
    document.addEventListener("focusin", schedule);
    document.addEventListener("focusout", schedule);
    document.addEventListener("scroll", schedule, { capture: true, passive: true });
    document.addEventListener("transitionend", schedule, true);
    document.addEventListener("animationend", schedule, true);
    document.addEventListener("pointermove", onPointer, { passive: true });
    document.addEventListener("pointerout", onPointerOut);
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      mutations.disconnect();
      sizes?.disconnect();
      document.removeEventListener("focusin", schedule);
      document.removeEventListener("focusout", schedule);
      document.removeEventListener("scroll", schedule, { capture: true });
      document.removeEventListener("transitionend", schedule, true);
      document.removeEventListener("animationend", schedule, true);
      document.removeEventListener("pointermove", onPointer);
      document.removeEventListener("pointerout", onPointerOut);
      window.removeEventListener("resize", schedule);
    };
  }, [containerRef, active, phone]);
}

/** How close (px) the mouse has to be for the stack to hold still. */
const POINTER_HOLD_MARGIN = 48;

export function ToastContainer({ toasts, onClose }: { toasts: Toast[]; onClose: (id: string) => void }) {
  const tCenter = useTranslations("notification_center");
  const [mounted, setMounted] = useState(false);
  // On a phone the toasts span the screen and covered a long-press menu's
  // last items. While a menu is open they step aside, and their countdown
  // waits, so an Undo is still there when the menu closes.
  const menuOpen = useContextMenuOpen();
  const phone = useMediaQuery(narrowerThan(640));
  const held = menuOpen && phone;
  const containerRef = useRef<HTMLDivElement>(null);
  // Where the focus was before the shortcut moved it into a toast.
  const returnFocusRef = useRef<HTMLElement | null>(null);
  // The pointer is on the stack: every countdown waits, so no toast goes
  // and none moves under the pointer.
  const [stackHovered, setStackHovered] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const hasToasts = toasts.length > 0;
  useToastPlacement(containerRef, mounted && hasToasts, phone);
  useEffect(() => {
    if (!hasToasts) setStackHovered(false);
  }, [hasToasts]);
  useEffect(() => {
    if (!hasToasts) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isFocusToastShortcut(e) || modalOpen()) return;
      const items = containerRef.current?.querySelectorAll<HTMLElement>(".toast-item");
      const newest = items?.[items.length - 1];
      if (!newest) return;
      e.preventDefault();
      const active = document.activeElement as HTMLElement | null;
      if (active && active !== document.body && !containerRef.current?.contains(active)) {
        returnFocusRef.current = active;
      }
      // Its first action (Undo), else the close button, else the toast.
      const target =
        newest.querySelector<HTMLElement>("button:not([data-toast-close])") ??
        Array.from(newest.querySelectorAll<HTMLElement>("button[data-toast-close]")).find((b) => b.offsetParent !== null || b.getClientRects().length > 0) ??
        newest;
      target.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [hasToasts]);

  const returnFocus = useCallback(() => {
    const back = returnFocusRef.current;
    returnFocusRef.current = null;
    if (back && back.isConnected) back.focus();
  }, []);

  if (!mounted) return null;

  return createPortal(
    <div
      className={cn(
        // Newest at the bottom, at the end corner (bottom left in RTL). The
        // exact place comes from useToastPlacement; these are the defaults.
        "fixed bottom-5 end-5 z-[99999] flex flex-col gap-2.5",
        // Phone: full width with 12px margins.
        "max-sm:inset-x-3 max-sm:bottom-3",
        held && "invisible"
      )}
      // Not a live region: the toast store reads each toast out through
      // lib/announce (errors assertively). A labelled region while toasts
      // are up, so screen reader users can find them.
      ref={containerRef}
      data-toast-container=""
      role={toasts.length > 0 ? "region" : undefined}
      aria-label={toasts.length > 0 ? tCenter("title") : undefined}
      style={{ pointerEvents: "none" }}
      onPointerOver={(e) => { if (e.pointerType === "mouse") setStackHovered(true); }}
      onPointerLeave={() => setStackHovered(false)}
    >
      {toasts.map((toast) => (
        <div key={toast.id} style={{ pointerEvents: "auto" }}>
          <ToastItem toast={toast} onClose={onClose} held={held} stackHovered={stackHovered} onFocusLost={returnFocus} />
        </div>
      ))}
    </div>,
    document.body
  );
}
