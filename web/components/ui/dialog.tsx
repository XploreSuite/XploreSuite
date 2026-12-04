"use client";

import { forwardRef, useEffect, useId, useRef, useState, type ReactNode, type RefObject, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { useFocusTrap } from "@/hooks/use-focus-trap";
import { IconButton } from "@/components/ui/icon-button";
import { X } from "@/components/icons";
import { DialogSurfacePortal, InDialogContext, useDialogSurface, useDialogSurfaceContext } from "@/components/ui/dialog-surface";
import { cn } from "@/lib/utils";

export type DialogSize = "sm" | "md" | "lg" | "full-on-phone";

export interface DialogProps {
  isOpen: boolean;
  /** Called by Escape, the close X and an outside click. Ask about unsaved input here (R5). */
  onClose: () => void;
  title: ReactNode;
  /** One line under the title; becomes the dialog's description. */
  description?: ReactNode;
  /** The body, under the title and description. */
  children?: ReactNode;
  /** The buttons: Cancel (outline) first, then the primary. Laid out at the end. */
  footer?: ReactNode;
  /** `alertdialog` for confirmations. */
  role?: "dialog" | "alertdialog";
  /** sm 384px, md 420px (default, the mock's dialog), lg 672px; full-on-phone fills a phone screen and is lg above. */
  size?: DialogSize;
  /** Drawn before the title, e.g. the warning icon of a destructive confirm. */
  icon?: ReactNode;
  /** The close X at the top end. Default true. */
  showClose?: boolean;
  /** Ignore clicks outside, e.g. while the dialog holds unsaved input. */
  preventOutsideClose?: boolean;
  /** Same as preventOutsideClose: the dialog holds unsaved input. */
  dirty?: boolean;
  /** Where the focus goes on open. Default: the first field, else the first control. */
  initialFocus?: RefObject<HTMLElement | null>;
  /** Wraps body and footer in a form, so Enter in a field submits. */
  onSubmit?: (e: FormEvent<HTMLFormElement>) => void;
  /** Extra classes for the panel. */
  className?: string;
  /** Extra classes for the body. */
  bodyClassName?: string;
  /** Test hook on the panel. */
  testId?: string;
  /**
   * Stay over the page in the desktop app instead of opening a window of its own. For
   * what can't work in another window; say why where it's set.
   */
  inPage?: boolean;
}

// A field out of the tab order (the hidden input behind a file drop zone)
// can't take the focus: picking it left the focus on the page behind.
const FIELD_SELECTOR =
  'input:not([type="hidden"]):not([type="button"]):not([type="submit"]):not([type="checkbox"]):not([type="radio"]):not([type="file"]):not([tabindex="-1"]):not(:disabled), textarea:not([tabindex="-1"]):not(:disabled), select:not([tabindex="-1"]):not(:disabled), [contenteditable="true"]';

/**
 * The one dialog shell (R4): a portal on <body> at z-[60] over a dimmed
 * backdrop, labelled by its title, focus moved in and given back, Escape
 * from anywhere inside, outside click closes unless `dirty`.
 *
 * In the desktop app it is a window of its own instead (dialog-surface.tsx): the same
 * card, drawn by the same tree into a frameless window modal to the one it was opened
 * from. Its header moves the window. Alt+F4 closes it as Escape does.
 *
 * ```tsx
 * <Dialog isOpen={open} onClose={close} title={t("rename")}
 *   footer={<><Button variant="outline" onClick={close}>{t("cancel")}</Button><Button onClick={save}>{t("save")}</Button></>}>
 *   <Input ... />
 * </Dialog>
 * ```
 */
export function Dialog({
  isOpen,
  onClose,
  title,
  description,
  children,
  footer,
  role = "dialog",
  size = "md",
  icon,
  showClose = true,
  preventOutsideClose = false,
  dirty = false,
  initialFocus,
  onSubmit,
  className,
  bodyClassName,
  testId,
  inPage = false,
}: DialogProps) {
  const tCommon = useTranslations("common");
  const id = useId();
  const titleId = `${id}-title`;
  const descriptionId = `${id}-description`;
  const parentSurface = useDialogSurfaceContext();
  const surface = useDialogSurface(isOpen, { title: typeof title === "string" ? title : "", onClose, inPage });
  // The focus starts on an explicit target, else the first field, else
  // the first control.
  const panelRef = useFocusTrap({
    isActive: isOpen && surface.mode !== "pending",
    openerDocument: parentSurface?.doc,
    onEscape: onClose,
    restoreFocus: true,
    initialFocus: () => initialFocus?.current ?? panelRef.current?.querySelector<HTMLElement>(FIELD_SELECTOR),
  });
  // A press that started on the backdrop, so a text selection dragged out of
  // a field and released outside doesn't count as an outside click.
  const pressedOnBackdrop = useRef(false);

  if (!isOpen || typeof document === "undefined" || surface.mode === "pending") return null;
  const inWindow = surface.mode === "window";

  const blockOutside = preventOutsideClose || dirty;

  const panel = (
    <DialogPanel
      ref={panelRef}
      title={title}
      titleId={titleId}
      description={description}
      descriptionId={descriptionId}
      footer={footer}
      role={role}
      size={size}
      icon={icon}
      showClose={showClose}
      closeLabel={tCommon("close")}
      onClose={onClose}
      onSubmit={onSubmit}
      className={className}
      bodyClassName={bodyClassName}
      testId={testId}
      inWindow={inWindow}
    >
      {children}
    </DialogPanel>
  );

  // No backdrop: the window behind can't be used while this one is open.
  // In a window of its own: around the card the room for its shadow, transparent, where a
  // click does what a click on the dimmed backdrop does over the page.
  if (surface.mode === "window") {
    return (
      <DialogSurfacePortal surface={surface.surface}>
        <div
          className="fixed inset-0 flex items-center justify-center p-[var(--xploresuite-dialog-margin,2.5rem)] pt-[calc(var(--xploresuite-dialog-margin,2.5rem)+var(--titlebar-row-height,0px))]"
          data-dialog-margin=""
          onMouseDown={(e) => {
            pressedOnBackdrop.current = e.target === e.currentTarget;
          }}
          onClick={(e) => {
            const outside = pressedOnBackdrop.current && e.target === e.currentTarget;
            pressedOnBackdrop.current = false;
            if (outside && !blockOutside) onClose();
          }}
        >
          {panel}
        </div>
      </DialogSurfacePortal>
    );
  }

  return createPortal(
    <div
      className={cn(
        "xs-scrim",
        "fixed inset-0 flex items-center justify-center z-[60] p-4 pt-[calc(1rem+var(--titlebar-row-height))]",
        size === "full-on-phone" && "max-sm:p-0 max-sm:pt-[var(--titlebar-row-height)]"
      )}
      onMouseDown={(e) => {
        pressedOnBackdrop.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        const outside = pressedOnBackdrop.current && e.target === e.currentTarget;
        pressedOnBackdrop.current = false;
        if (outside && !blockOutside) onClose();
      }}
    >
      {panel}
    </div>,
    parentSurface?.doc.body ?? document.body
  );
}

// Layout classes (a caller's className / bodyClassName can change them; see styles/overlays.css).
const SIZES: Record<DialogSize, string> = {
  sm: "max-w-sm",
  md: "max-w-[420px]",
  lg: "max-w-2xl",
  "full-on-phone": "max-w-2xl max-sm:max-w-none max-sm:h-full max-sm:max-h-none max-sm:rounded-none max-sm:border-0",
};
const PAD = "px-(--xs-pad-lg)";

export interface DialogPanelProps {
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  role?: "dialog" | "alertdialog";
  size?: DialogSize;
  icon?: ReactNode;
  showClose?: boolean;
  /** The close X's name (Dialog passes the translated "Close"). */
  closeLabel?: string;
  onClose?: () => void;
  onSubmit?: (e: FormEvent<HTMLFormElement>) => void;
  className?: string;
  bodyClassName?: string;
  testId?: string;
  /** Ids the title and description get (Dialog ties aria-labelledby / -describedby to them). */
  titleId?: string;
  descriptionId?: string;
  /** In a window of its own (desktop app): the strip above the title moves the window. */
  inWindow?: boolean;
  /** Modal (default): aria-modal. The gallery draws one in the page with modal={false}. */
  modal?: boolean;
  /** Drawn in place without the opening motion (the gallery, previews). */
  static?: boolean;
  /** The body scrolls: hairlines under the title and over the buttons. */
  scrolling?: boolean;
}

/**
 * The dialog card itself (styles/overlays.css .xs-dialog): the mock's .dlg, the dialog radius and
 * shadow, --xs-pad-lg around, the title in the display face at --xs-fs + 4px, the buttons at the end.
 * Dialog draws it over a scrim with the focus trapped; on its own it is the card drawn in place.
 */
/**
 * A body that scrolls must be reachable by keyboard (WCAG 2.1.1; axe scrollable-region-focusable), or
 * text below the fold can't be read without a mouse when nothing in it takes focus. While its content
 * overflows, the body is a Tab stop, a region named by the dialog's title, so the arrow keys and Page
 * Up/Down scroll it; a body that fits stays out of the Tab order. Re-measured when the body or any of
 * its children changes size, and when its content changes.
 */
function useScrollableBody(titleId: string) {
  const ref = useRef<HTMLDivElement>(null);
  const [overflows, setOverflows] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => setOverflows(el.scrollHeight > el.clientHeight + 1);
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(check) : null;
    const watchChildren = () => {
      if (!ro) return;
      ro.disconnect();
      ro.observe(el);
      for (const child of Array.from(el.children)) ro.observe(child);
    };
    const mo =
      typeof MutationObserver !== "undefined"
        ? new MutationObserver(() => {
            watchChildren();
            check();
          })
        : null;
    watchChildren();
    mo?.observe(el, { childList: true, subtree: true, characterData: true });
    check();
    return () => {
      ro?.disconnect();
      mo?.disconnect();
    };
  }, []);
  const scrollStop = overflows ? ({ tabIndex: 0, role: "region", "aria-labelledby": titleId } as const) : null;
  return { ref, scrollStop };
}

export const DialogPanel = forwardRef<HTMLDivElement, DialogPanelProps>(function DialogPanel(
  {
    title,
    description,
    children,
    footer,
    role = "dialog",
    size = "md",
    icon,
    showClose = true,
    closeLabel = "Close",
    onClose,
    onSubmit,
    className,
    bodyClassName,
    testId,
    titleId: titleIdProp,
    descriptionId: descriptionIdProp,
    inWindow = false,
    modal = true,
    static: isStatic = false,
    scrolling = false,
  },
  ref,
) {
  const ownId = useId();
  const titleId = titleIdProp ?? `${ownId}-title`;
  const descriptionId = descriptionIdProp ?? `${ownId}-description`;
  const { ref: bodyRef, scrollStop } = useScrollableBody(titleId);

  // In a window of its own the header is where the window is moved from.
  const heading = (
    <div data-dialog-drag="">
      <h2 id={titleId} className="xs-dialog-title">
        {title}
      </h2>
      {description && (
        <p id={descriptionId} className="xs-dialog-desc">
          {description}
        </p>
      )}
    </div>
  );

  const footerRow = footer && <div className={cn("xs-dialog-foot", PAD, "pb-(--xs-pad-lg)")}>{footer}</div>;

  // With an icon the title, text and body sit in one column beside it (a
  // destructive confirm). Without one, the title stays put while a long
  // body scrolls under it. The spacing is the same either way.
  const body = icon ? (
    <>
      <div ref={bodyRef} {...scrollStop} className={cn("xs-dialog-body", "p-(--xs-pad-lg)", size === "full-on-phone" && "max-sm:flex-1", bodyClassName)}>
        <div className="xs-dialog-iconrow">
          {icon}
          <div className="xs-dialog-col">
            {heading}
            {children}
          </div>
        </div>
      </div>
      {footerRow}
    </>
  ) : (
    <>
      <div className={cn("xs-dialog-head", PAD, "pt-(--xs-pad-lg)")}>{heading}</div>
      <div ref={bodyRef} {...scrollStop} className={cn("xs-dialog-body", PAD, "pb-(--xs-pad-lg)", size === "full-on-phone" && "max-sm:flex-1", bodyClassName)}>{children}</div>
      {footerRow}
    </>
  );

  return (
    <div
      ref={ref}
      role={role}
      aria-modal={modal ? "true" : undefined}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      data-testid={testId}
      data-dialog-window={inWindow ? "" : undefined}
      data-size={size}
      data-has-close={showClose ? "" : undefined}
      data-static={isStatic ? "" : undefined}
      data-scroll={scrolling ? "" : undefined}
      className={cn("xs-dialog", "w-full max-h-full", SIZES[size], className)}
    >
      {/* The strip above the title moves the window too. */}
      {inWindow && <div data-dialog-drag="" aria-hidden="true" className="absolute inset-x-0 top-0 h-6" />}
      {/* Menus opened in it are drawn above it (context-menu.tsx). */}
      <InDialogContext.Provider value={true}>
        {onSubmit ? (
          <form onSubmit={onSubmit} className="flex flex-col min-h-0 flex-1">
            {body}
          </form>
        ) : (
          body
        )}
      </InDialogContext.Provider>
      {showClose && (
        // Last in the tab order, so the focus starts in the content.
        <IconButton label={closeLabel} onClick={onClose} className="xs-dialog-close">
          <X className="xs-ic" />
        </IconButton>
      )}
    </div>
  );
});
