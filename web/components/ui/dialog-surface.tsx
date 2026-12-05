"use client";

import { createContext, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * A window of its own that a dialog is drawn in. Nothing opens one in the web app, so
 * every dialog is drawn in the page; the type stays for the callers' window branches.
 */
export interface DialogSurface {
  name: string;
  win: Window;
  doc: Document;
  /** Where the dialog is drawn. */
  root: HTMLElement;
  close: () => void;
}

/**
 * The dialog window the tree below is drawn in, or null over the page. Menus and popovers
 * inside a dialog portal into its window (usePortalRoot), and a dialog opened from a
 * dialog hangs its window on that one.
 */
export const DialogSurfaceContext = createContext<DialogSurface | null>(null);

/** True inside the shared Dialog (dialog.tsx): a menu opened there is drawn above it. */
export const InDialogContext = createContext(false);

export function useDialogSurfaceContext(): DialogSurface | null {
  return useContext(DialogSurfaceContext);
}

/** Where a portal goes: the body of the dialog window it is drawn in, else the page's. */
export function usePortalRoot(): HTMLElement | null {
  const surface = useContext(DialogSurfaceContext);
  if (surface) return surface.doc.body;
  return typeof document === "undefined" ? null : document.body;
}

/** The window and document a component is drawn in: the dialog window's inside one. */
export function useOwnerWindow(): Window | null {
  const surface = useContext(DialogSurfaceContext);
  if (surface) return surface.win;
  return typeof window === "undefined" ? null : window;
}

export type DialogSurfaceState =
  | { mode: "page" }
  /** The window is being made: draw nothing yet. */
  | { mode: "pending" }
  | { mode: "window"; surface: DialogSurface };

/** A modal dialog's place while open: the page. */
export function useDialogSurface(_isOpen: boolean, _options: { title: string; onClose: () => void; inPage?: boolean }): DialogSurfaceState {
  return { mode: "page" };
}

/** Draws `children` into the dialog window, with the context for what's inside. */
export function DialogSurfacePortal({ surface, children }: { surface: DialogSurface; children: ReactNode }) {
  return createPortal(<DialogSurfaceContext.Provider value={surface}>{children}</DialogSurfaceContext.Provider>, surface.root);
}

/**
 * For a modal that draws its own overlay instead of using Dialog. The overlay keeps its
 * markup, its handlers and its focus trap. Mount it only while the modal is open, or pass
 * `open`.
 */
export function ModalWindow({ open = true, children }: { open?: boolean; title: string; onClose: () => void; children: ReactNode }) {
  if (!open) return null;
  return <>{children}</>;
}
