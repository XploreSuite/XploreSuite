// SPDX-License-Identifier: AGPL-3.0-only
"use client";
//
// XploreSuite Tabs (Radix: role tablist/tab/tabpanel, arrow keys move between tabs and are reversed
// in RTL, Home/End, automatic activation). Look: styles/navigation.css .xs-tabs-list / .xs-tab, every
// value a token; each theme draws its own selection through --xs-ui-tab-* (an underline bar in Calm
// Indigo, Crisp Grid and Paper & Ink, a 3px saffron bar and bold label in Bold Navy, a pill fill in
// Friendly Rounded).
//
//   <Tabs defaultValue="open">
//     <TabsList aria-label="Quotes" size="sm">
//       <TabsTrigger value="open">Open <TabsCount>4</TabsCount></TabsTrigger>
//       <TabsTrigger value="won">Won</TabsTrigger>
//     </TabsList>
//     <TabsContent value="open">…</TabsContent>
//   </Tabs>
import * as React from "react";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import { cn } from "@/lib/cn";

// The values that have a TabsContent. A trigger points aria-controls at its panel only when there is
// one: tabs used as navigation (no panels) would otherwise reference an element that never exists.
// Each TabsContent registers while mounted (Radix unmounts only the inner panel of an inactive tab, not
// this wrapper), so the set is right whichever tab is active.
interface PanelRegistry {
  values: ReadonlySet<string>;
  register: (value: string) => () => void;
}
const PanelRegistryContext = React.createContext<PanelRegistry | null>(null);

const Tabs = React.forwardRef<
  React.ComponentRef<typeof TabsPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Root>
>(({ className, ...props }, ref) => {
  const [values, setValues] = React.useState<ReadonlySet<string>>(() => new Set());
  const register = React.useCallback((value: string) => {
    setValues((prev) => (prev.has(value) ? prev : new Set(prev).add(value)));
    return () =>
      setValues((prev) => {
        if (!prev.has(value)) return prev;
        const next = new Set(prev);
        next.delete(value);
        return next;
      });
  }, []);
  const registry = React.useMemo(() => ({ values, register }), [values, register]);
  return (
    <PanelRegistryContext.Provider value={registry}>
      <TabsPrimitive.Root ref={ref} data-slot="tabs" className={cn("xs-tabs", className)} {...props} />
    </PanelRegistryContext.Provider>
  );
});
Tabs.displayName = "Tabs";

export interface TabsListProps extends React.ComponentPropsWithoutRef<typeof TabsPrimitive.List> {
  /** sm: dense rows (panels, dialogs); md (default); lg: page-level sections. */
  size?: "sm" | "md" | "lg";
  /** scroll: the row scrolls sideways instead of overflowing (many tabs on a narrow screen). */
  overflow?: "visible" | "scroll";
}

const TabsList = React.forwardRef<React.ComponentRef<typeof TabsPrimitive.List>, TabsListProps>(
  ({ className, size = "md", overflow = "visible", ...props }, ref) => (
    <TabsPrimitive.List
      ref={ref}
      data-slot="tabs-list"
      data-size={size}
      data-overflow={overflow === "scroll" ? "scroll" : undefined}
      className={cn("xs-tabs-list", className)}
      {...props}
    />
  ),
);
TabsList.displayName = "TabsList";

const TabsTrigger = React.forwardRef<
  React.ComponentRef<typeof TabsPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>
>(({ className, ...props }, ref) => {
  const registry = React.useContext(PanelRegistryContext);
  // No panel for this tab: no aria-controls (Radix would point it at a panel id that is never rendered).
  const noPanel = registry !== null && !registry.values.has(props.value) && props["aria-controls"] === undefined ? { "aria-controls": undefined } : null;
  return <TabsPrimitive.Trigger ref={ref} data-slot="tabs-trigger" className={cn("xs-tab", className)} {...props} {...noPanel} />;
});
TabsTrigger.displayName = "TabsTrigger";

const TabsContent = React.forwardRef<
  React.ComponentRef<typeof TabsPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>
>(({ className, ...props }, ref) => {
  const register = React.useContext(PanelRegistryContext)?.register;
  const { value } = props;
  React.useEffect(() => register?.(value), [register, value]);
  return <TabsPrimitive.Content ref={ref} data-slot="tabs-content" className={cn("xs-tabs-panel", className)} {...props} />;
});
TabsContent.displayName = "TabsContent";

/** A count after a tab label ("Drafts 3"). Read as part of the tab's name. */
function TabsCount({ className, ...props }: React.HTMLAttributes<HTMLSpanElement>) {
  return <span data-slot="tabs-count" className={cn("xs-tab-count", className)} {...props} />;
}

// ─── The same tabs without Radix ─────────
// Screens use Tabs (above). TabStrip / TabButton / TabPanel are only for a screen whose focus must move
// synchronously with the key (Radix's roving focus moves it in a timeout) or that owns the tab and
// panel ids itself. They are the full tabs pattern with the TabsList look: role tablist / tab /
// tabpanel, aria-selected, aria-controls, a roving tab stop (the selected tab), Left / Right (swapped
// in RTL), Up / Down, Home and End, which focus the tab and select it (automatic activation: the tab
// is clicked, so its onClick is the one place a screen selects).

export interface TabStripProps extends React.HTMLAttributes<HTMLDivElement> {
  size?: "sm" | "md" | "lg";
  overflow?: "visible" | "scroll";
}

/** role="tablist" with the TabsList look; the arrow keys, Home and End move to a tab and select it. */
const TabStrip = React.forwardRef<HTMLDivElement, TabStripProps>(({ className, size = "md", overflow = "visible", onKeyDown, ...props }, ref) => (
  <div
    ref={ref}
    role="tablist"
    aria-orientation="horizontal"
    data-slot="tabs-list"
    data-size={size}
    data-overflow={overflow === "scroll" ? "scroll" : undefined}
    className={cn("xs-tabs-list", className)}
    onKeyDown={(e) => {
      onKeyDown?.(e);
      if (e.defaultPrevented) return;
      const list = e.currentTarget;
      const tabs = Array.from(list.querySelectorAll<HTMLButtonElement>('[role="tab"]')).filter(
        (tab) => tab.closest('[role="tablist"]') === list && !tab.disabled,
      );
      const i = tabs.indexOf(e.target as HTMLButtonElement);
      if (i < 0 || tabs.length === 0) return;
      const rtl = getComputedStyle(list).direction === "rtl";
      const forward = rtl ? "ArrowLeft" : "ArrowRight";
      const back = rtl ? "ArrowRight" : "ArrowLeft";
      const next =
        e.key === forward || e.key === "ArrowDown" ? (i + 1) % tabs.length
          : e.key === back || e.key === "ArrowUp" ? (i - 1 + tabs.length) % tabs.length
            : e.key === "Home" ? 0
              : e.key === "End" ? tabs.length - 1
                : null;
      if (next === null) return;
      e.preventDefault();
      tabs[next].focus();
      if (tabs[next].getAttribute("aria-selected") !== "true") tabs[next].click();
    }}
    {...props}
  />
));
TabStrip.displayName = "TabStrip";

export interface TabButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** The selected tab: aria-selected, the theme's selection mark, the tab stop. */
  selected: boolean;
  /** The id of the TabPanel it shows (aria-controls). */
  controls?: string;
}

/** One tab of a TabStrip: role="tab", aria-selected, aria-controls, the tab stop when selected. */
const TabButton = React.forwardRef<HTMLButtonElement, TabButtonProps>(({ selected, controls, className, type = "button", tabIndex, ...props }, ref) => (
  <button
    ref={ref}
    type={type}
    role="tab"
    aria-selected={selected}
    aria-controls={controls}
    tabIndex={tabIndex ?? (selected ? 0 : -1)}
    data-slot="tabs-trigger"
    data-state={selected ? "active" : "inactive"}
    className={cn("xs-tab", className)}
    {...props}
  />
));
TabButton.displayName = "TabButton";

export interface TabPanelProps extends React.HTMLAttributes<HTMLDivElement> {
  /** The id of the selected TabButton (aria-labelledby). */
  labelledBy: string;
}

/** The selected tab's panel: role="tabpanel", named by its tab, one Tab stop (as Radix's TabsContent). */
const TabPanel = React.forwardRef<HTMLDivElement, TabPanelProps>(({ labelledBy, className, tabIndex = 0, ...props }, ref) => (
  <div
    ref={ref}
    role="tabpanel"
    aria-labelledby={labelledBy}
    tabIndex={tabIndex}
    data-slot="tabs-content"
    data-state="active"
    className={cn("xs-tabs-panel", className)}
    {...props}
  />
));
TabPanel.displayName = "TabPanel";

export { Tabs, TabsList, TabsTrigger, TabsContent, TabsCount, TabStrip, TabButton, TabPanel };
