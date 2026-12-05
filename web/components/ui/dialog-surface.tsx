"use client";

import { createContext, type ReactNode } from "react";

/** True inside the shared Dialog (dialog.tsx): a menu opened there is drawn above it. */
export const InDialogContext = createContext(false);

/**
 * For a modal that draws its own overlay instead of using Dialog. The overlay keeps its
 * markup, its handlers and its focus trap. Mount it only while the modal is open, or pass
 * `open`.
 */
export function ModalWindow({ open = true, children }: { open?: boolean; children: ReactNode }) {
  if (!open) return null;
  return <>{children}</>;
}
