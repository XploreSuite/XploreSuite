// SPDX-License-Identifier: AGPL-3.0-only
"use client";

// XploreSuite Drawer (also exported as Sheet): a side panel over a scrim that slides in from the
// inline-end edge (the right, the left in RTL). Look: styles/overlays.css .xs-drawer, the dialog's
// surface, shadow and title face; it enters with the theme's slow duration and leaves with its base.
//
// Behaviour as the Dialog: a portal on <body>, labelled by its title, the focus moved in, kept in
// (Tab wraps) and given back on close, Escape from anywhere inside, a click on the scrim closes it
// unless it holds unsaved input (`dirty`). It stays mounted while it slides out (data-state="closed").
//
//   <Drawer isOpen={open} onClose={close} title="Kovalam Spice" description="Supplier"
//     footer={<><Button variant="secondary" onClick={close}>Cancel</Button><Button>Save</Button></>}>
//     ...
//   </Drawer>
import { forwardRef, useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { useFocusTrap } from "@/hooks/use-focus-trap";
import { IconButton } from "@/components/ui/icon-button";
import { X } from "@/components/icons";
import { InDialogContext } from "@/components/ui/dialog-surface";
import { cn } from "@/lib/cn";

export type DrawerSize = "sm" | "md" | "lg";

export interface DrawerProps {
  isOpen: boolean;
  /** Escape, the close X and a click on the scrim. */
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  /** Buttons at the panel's foot, at the end. */
  footer?: ReactNode;
  /** sm 360px, md 440px (default), lg 640px; never wider than the window. */
  size?: DrawerSize;
  /** The close X in the header. Default true. */
  showClose?: boolean;
  /** Holds unsaved input: a click on the scrim does not close it. */
  dirty?: boolean;
  /** Where the focus goes on open. Default: the first control. */
  initialFocus?: RefObject<HTMLElement | null>;
  className?: string;
  bodyClassName?: string;
  testId?: string;
}

/** How long the panel stays after it closed, if no animationend comes (reduced motion, jsdom). */
const EXIT_FALLBACK_MS = 400;

export function Drawer({
  isOpen,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
  showClose = true,
  dirty = false,
  initialFocus,
  className,
  bodyClassName,
  testId,
}: DrawerProps) {
  const tCommon = useTranslations("common");
  const [present, setPresent] = useState(isOpen);
  const pressedOnScrim = useRef(false);
  const panelRef = useFocusTrap({
    isActive: isOpen,
    onEscape: onClose,
    restoreFocus: true,
    initialFocus: initialFocus ? () => initialFocus.current : undefined,
  });

  useEffect(() => {
    if (isOpen) {
      setPresent(true);
      return;
    }
    if (!present) return;
    const t = setTimeout(() => setPresent(false), EXIT_FALLBACK_MS);
    return () => clearTimeout(t);
  }, [isOpen, present]);

  if (!present || typeof document === "undefined") return null;
  const state = isOpen ? "open" : "closed";

  return createPortal(
    <div
      // Below the shared top bar (app/globals.css xs-below-bar), phone and desktop: the panel's header and Close stay clear of it.
      className="xs-scrim fixed inset-0 xs-below-bar z-[60] flex justify-end"
      data-state={state}
      // Leaving: not part of the page any more, nothing in it takes a click or the focus.
      inert={!isOpen || undefined}
      onMouseDown={(e) => {
        pressedOnScrim.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        const outside = pressedOnScrim.current && e.target === e.currentTarget;
        pressedOnScrim.current = false;
        if (outside && !dirty && isOpen) onClose();
      }}
    >
      <DrawerPanel
        ref={panelRef}
        title={title}
        description={description}
        footer={footer}
        size={size}
        showClose={showClose}
        closeLabel={tCommon("close")}
        onClose={onClose}
        state={state}
        className={className}
        bodyClassName={bodyClassName}
        testId={testId}
        onAnimationEnd={(e) => {
          if (e.target === e.currentTarget && !isOpen) setPresent(false);
        }}
      >
        {children}
      </DrawerPanel>
    </div>,
    document.body,
  );
}

export interface DrawerPanelProps {
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  size?: DrawerSize;
  showClose?: boolean;
  closeLabel?: string;
  onClose?: () => void;
  /** Modal (default): aria-modal. The gallery draws one in the page with modal={false}. */
  modal?: boolean;
  /** Drawn in place without the slide (the gallery). */
  static?: boolean;
  state?: "open" | "closed";
  className?: string;
  bodyClassName?: string;
  testId?: string;
  onAnimationEnd?: React.AnimationEventHandler<HTMLDivElement>;
}

/** The drawer's panel itself: header (title, description, close), a scrolling body, a footer. */
export const DrawerPanel = forwardRef<HTMLDivElement, DrawerPanelProps>(function DrawerPanel(
  { title, description, children, footer, size = "md", showClose = true, closeLabel = "Close", onClose, modal = true, static: isStatic = false, state = "open", className, bodyClassName, testId, onAnimationEnd },
  ref,
) {
  const id = useId();
  const titleId = `${id}-title`;
  const descriptionId = `${id}-description`;
  return (
    <div
      ref={ref}
      role="dialog"
      aria-modal={modal ? "true" : undefined}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      data-size={size}
      data-state={state}
      data-static={isStatic ? "" : undefined}
      data-testid={testId}
      className={cn("xs-drawer", className)}
      onAnimationEnd={onAnimationEnd}
    >
      <InDialogContext.Provider value={true}>
        <div className="xs-drawer-head">
          <div>
            <h2 id={titleId} className="xs-drawer-title">
              {title}
            </h2>
            {description && (
              <p id={descriptionId} className="xs-drawer-desc">
                {description}
              </p>
            )}
          </div>
          {showClose && (
            <IconButton label={closeLabel} onClick={onClose} className="-me-2 -mt-1">
              <X className="xs-ic" />
            </IconButton>
          )}
        </div>
        <div className={cn("xs-drawer-body", "p-(--xs-pad-lg)", bodyClassName)}>{children}</div>
        {footer && <div className="xs-drawer-foot">{footer}</div>}
      </InDialogContext.Provider>
    </div>
  );
});

/** Sheet: the same side panel under the name other libraries give it. */
export const Sheet = Drawer;
export const SheetPanel = DrawerPanel;
export type SheetProps = DrawerProps;
