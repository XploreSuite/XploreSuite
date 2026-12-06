/**
 * The Pro shell as a skeleton (app/(main)/[locale]/pro/page.tsx): the rail,
 * then one or two panes, each a tab strip (components/pro/pro-tab-bar.tsx)
 * over the active tab's page drawn embedded.
 *
 * The server can't know the stored tabs, so it draws every variant and CSS
 * picks one from what the boot script read out of `pro-tabs`
 * (data-boot-pro-*, see the "pro" section of app/boot-skeleton.css): how many
 * tabs each pane has, which is active, which pane has focus, whether the
 * split pane shows and on which side, and which page each pane shows.
 */
import type { CSSProperties } from "react";
import { cn } from "@/lib/cn";
import type { BootSurface } from "@/lib/boot-skeleton/surfaces";
import { Skeleton } from "@/components/ui/skeleton";
import { SkeletonRegion, repeat, textWidth } from "./kit";
import { SkeletonBody } from "./bodies";
import { LoginSkeleton } from "./login-skeleton";
import { RailSkeleton } from "./shell";

export interface ProSkeletonProps {
  /** common.loading */
  label?: string;
}

/** Most tabs a strip draws; the boot script caps its count to match. */
const MAX_TABS = 8;
const BODIES: BootSurface[] = ["mail", "calendar", "tasks", "contacts", "files", "settings"];
/** The boot CSS picks the active tab of the focused pane (--sk-pro-tab-accent); the library tab draws its edge. */
const TAB_ACCENT = { "--xs-panetab-accent": "var(--sk-pro-tab-accent, transparent)" } as CSSProperties;

/**
 * ProTabBar: up to eight tabs, shown by CSS from the stored count. The library's pane tabs
 * (components/ui/pane-tabs.tsx, .xs-panetabs / .xs-panetab), drawn as plain markup.
 */
function TabStripSkeleton() {
  return (
    <div aria-hidden="true" data-pane-strip="" data-window-row-right="" className="xs-panetabs">
      {repeat(MAX_TABS, (i) => (
        <span data-sk-pro-tab="" className="xs-panetab" style={TAB_ACCENT}>
          <Skeleton style={{ width: 16, height: 16 }} />
          <span className="flex-1 min-w-0">
            <Skeleton style={{ width: textWidth(i, 50, 30) }} />
          </span>
        </span>
      ))}
      <span className="flex-1 min-w-[8px]" />
    </div>
  );
}

/** One pane: its tab strip over the active tab's page. */
function PaneSkeleton({ pane, bodies, className }: { pane: "main" | "split"; bodies: BootSurface[]; className?: string }) {
  return (
    <div data-sk-pro-pane={pane} className={cn("flex flex-1 flex-col overflow-hidden min-w-0 min-h-0", className)}>
      <TabStripSkeleton />
      <div className="@container relative flex flex-1 flex-col overflow-hidden min-w-0 min-h-0">
        {bodies.map((surface) => (
          <div key={surface} data-sk-pro-body={surface} className="absolute inset-0 overflow-hidden">
            <div className="flex h-full min-h-0 overflow-hidden">
              <SkeletonBody surface={surface} embedded />
            </div>
          </div>
        ))}
        {/* A message, folder, search or compose tab: no page skeleton of its own. */}
        <div data-sk-pro-body="other" className="xs-pane absolute inset-0 overflow-hidden" />
      </div>
    </div>
  );
}

/**
 * The Pro frame alone. AppShellSkeleton draws it in place of a standard
 * page's frame when Pro is about to take that page over; `data-pro-shell`
 * keeps a skeleton inside the real Pro shell from doing that again.
 */
export function ProFrameSkeleton({
  label,
  className,
  surface,
}: ProSkeletonProps & {
  className?: string;
  /**
   * Set when this frame stands in for a standard page Pro is about to take
   * over. Its panes are then drawn empty (tab strips only): the frame doesn't
   * move on the hop to /pro, and the page's body, which would otherwise be in
   * every standard page's HTML a second and third time for the few who use
   * Pro, fills in once /pro has loaded. /pro's own HTML draws the bodies.
   */
  surface?: BootSurface;
}) {
  const bodies = surface ? [] : BODIES;
  return (
    <SkeletonRegion
      surface="pro"
      label={label}
      className={cn("xs-pane flex flex-col h-dvh overflow-hidden pt-[var(--app-top-inset)]", className)}
    >
      <div data-pro-shell="" className="flex flex-1 overflow-hidden">
        <RailSkeleton search className="flex" />
        <div className="relative flex flex-row flex-1 overflow-hidden min-w-0">
          <PaneSkeleton pane="main" bodies={bodies} />
          {/* Shown by the wrapper: display.css's `hidden` on a library class (xs-sep) would win over boot-pro-split:. */}
          <span aria-hidden="true" className="hidden boot-pro-split:flex boot-pro-split-left:-order-1">
            <span data-orientation="vertical" className="xs-sep" />
          </span>
          <PaneSkeleton pane="split" bodies={bodies} className="hidden boot-pro-split:flex boot-pro-split-left:order-first" />
        </div>
      </div>
    </SkeletonRegion>
  );
}

/**
 * Skeleton of the Pro page, for its gate and the server HTML of /pro. A
 * visitor with nothing stored that could sign them back in gets the login
 * card's shape, as on every signed-in page.
 */
export function ProSkeleton({ label }: ProSkeletonProps) {
  return (
    <>
      <div className="hidden boot-out:block">
        <LoginSkeleton label={label} />
      </div>
      <ProFrameSkeleton label={label} className="boot-out:hidden" />
    </>
  );
}
