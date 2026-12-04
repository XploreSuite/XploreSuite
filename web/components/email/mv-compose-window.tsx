"use client";

import { useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { useFocusTrap } from "@/hooks/use-focus-trap";
import { cn } from "@/lib/utils";
import { MvComposeWindowContext, type MvComposeWindowState } from "@/components/email/mv-compose-context";

/**
 * Mountain View's compose window: a panel docked at the bottom-right corner
 * over the mail list, which can be folded down to its title bar or opened up
 * to a large centred dialog. The composer inside stays mounted throughout, so
 * folding it keeps the draft exactly as it was. The composer draws the title
 * bar and its buttons itself, from MvComposeWindowContext.
 */
export function MvComposeWindow({ children }: { children: ReactNode }) {
  const [state, setState] = useState<MvComposeWindowState>("normal");
  const minimized = state === "minimized";
  const maximized = state === "maximized";
  const controls = useMemo(() => ({ variant: "window" as const, state, setState }), [state]);
  // Opened up, the window covers the page behind a backdrop: a modal dialog
  // then, named by the composer's title bar, with Tab kept inside. Escape is
  // left to the composer.
  const windowRef = useFocusTrap({ isActive: maximized, restoreFocus: true, initialFocus: () => document.activeElement as HTMLElement | null });
  const fallbackTitleId = useId();
  const [titleId, setTitleId] = useState<string | undefined>(undefined);
  useEffect(() => {
    if (!maximized) return;
    const heading = windowRef.current?.querySelector<HTMLElement>("[data-mv-compose-titlebar] h1, [data-mv-compose-titlebar] h2, [data-mv-compose-titlebar] h3");
    if (!heading) return;
    if (!heading.id) heading.id = fallbackTitleId;
    setTitleId(heading.id);
  }, [maximized, fallbackTitleId, windowRef]);

  return (
    <MvComposeWindowContext.Provider value={controls}>
      {maximized && (
        <div
          className="xs-scrim fixed inset-0 z-40"
          aria-hidden
          onClick={() => setState("normal")}
        />
      )}
      <div
        ref={windowRef}
        role={maximized ? "dialog" : undefined}
        aria-modal={maximized ? true : undefined}
        aria-labelledby={maximized ? titleId : undefined}
        data-mv-compose-window=""
        data-state={state}
        data-placement={maximized ? "centred" : "docked"}
        className={cn(
          "xs-dock-window fixed z-40 flex flex-col overflow-hidden",
          maximized
            ? "inset-x-[8vw] inset-y-[6vh]"
            : "bottom-0 end-[var(--mv-compose-end,1rem)] w-[min(560px,calc(100vw-var(--mv-compose-end,1rem)-1rem))]",
          minimized && "h-10 w-[min(280px,calc(100vw-var(--mv-compose-end,1rem)-1rem))]",
          state === "normal" && "h-[min(600px,calc(100dvh-5rem))]",
        )}
      >
        <div className="flex min-h-0 flex-1 flex-col">{children}</div>
      </div>
    </MvComposeWindowContext.Provider>
  );
}

const NOOP = () => {};

/**
 * Mountain View's inline reply: the composer as a card under the open
 * conversation, as Gmail writes replies, with a button that pops it out into
 * the docked window.
 */
export function MvComposeInline({ children, onPopOut }: { children: ReactNode; onPopOut: () => void }) {
  const controls = useMemo(
    () => ({ variant: "inline" as const, state: "normal" as const, setState: NOOP, popOut: onPopOut }),
    [onPopOut],
  );
  return (
    <MvComposeWindowContext.Provider value={controls}>
      <div
        data-mv-compose-inline=""
        data-placement="inline"
        className="xs-dock-window flex h-[min(480px,70dvh)] flex-col overflow-hidden"
      >
        {children}
      </div>
    </MvComposeWindowContext.Provider>
  );
}
