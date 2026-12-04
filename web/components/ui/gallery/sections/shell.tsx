// SPDX-License-Identifier: AGPL-3.0-only
// Gallery sections: shell (TopBar, AppRail, AppSwitcher, account menu, SidebarNav, PageHeader, app icons).
import * as React from "react";
import { Archive as IconArchive, FileText as IconFileText, Filter as IconFilter, Inbox as IconInbox, Plus as IconPlus, Send as IconSend, Star as IconStar, Trash as IconTrash, Pencil as IconPencil, MoreHorizontal as IconMore } from "@/components/icons";
import { TopBar, AccountMenuPanel, TOP_BAR_LABELS } from "../../top-bar";
import { AppRail, DEFAULT_RAIL_APPS, type AppRailItem } from "../../app-rail";
import { AppSwitcherPanel } from "../../app-switcher";
import { SidebarNav, type SidebarNavGroup } from "../../sidebar-nav";
import { PageHeader } from "../../page-header";
import { APP_GLYPHS, APP_LABEL, AppIcon, type AppGlyph, type AppId } from "../../app-icons";
import { Specimen, Specimens, Pane } from "../demo";
import type { GallerySection } from "../types";

const ic = { className: "xs-ic", "aria-hidden": true } as const;
const user = { name: "Anitha Nair", email: "anitha@kovalamspice.example" };
const noop = () => {};
const topFocus: React.CSSProperties = { outline: "2px solid var(--xs-c-focus-top)", outlineOffset: 2 };
const railFocus: React.CSSProperties = { outline: "2px solid var(--xs-c-rail-focus)", outlineOffset: 2 };

/** The bar as the mock draws it (1198px, Mail, search, grid, light/dark, account). */
function TopBarDemo() {
  return (
    <div style={{ width: 1198, maxWidth: "100%" }}>
      <TopBar section="Mail" user={user} onToggleNav={noop} currentApp="mail" onAbout={noop} onSignOut={noop} />
    </div>
  );
}

function TopBarStatesDemo() {
  return (
    <Specimens>
      <Specimen label="Tablet (600px): no section, search field" wide>
        <div style={{ width: 600 }}>
          <TopBar section="Calendar" user={user} onToggleNav={noop} navExpanded={false} currentApp="calendar" />
        </div>
      </Specimen>
      <Specimen label="Phone (420px): search becomes a button" wide>
        <div style={{ width: 420 }}>
          <TopBar section="Mail" user={user} onToggleNav={noop} currentApp="mail" />
        </div>
      </Specimen>
      <Specimen label="Small phone (340px): mark only" wide>
        <div style={{ width: 340 }}>
          <TopBar section="Mail" user={user} onToggleNav={noop} currentApp="mail" />
        </div>
      </Specimen>
      <Specimen label="Phone, search open over the bar" wide>
        <div style={{ width: 420 }}>
          <SearchOpenBar />
        </div>
      </Specimen>
      <Specimen label="Sign-in page: brand only" wide>
        <div style={{ width: 600 }}>
          <TopBar search={false} apps={false} hideModeToggle />
        </div>
      </Specimen>
      <Specimen label="Keyboard focus on the menu button (as drawn for Tab)" wide>
        <div style={{ width: 600 }}>
          <FocusedBar />
        </div>
      </Specimen>
    </Specimens>
  );
}

function SearchOpenBar() {
  const ref = React.useRef<HTMLElement>(null);
  React.useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>(".xs-top-search-btn")?.click();
  }, []);
  return <TopBar ref={ref} section="Mail" user={user} onToggleNav={noop} searchValue="cardamom quote" labels={{ searchPlaceholder: "Search mail" }} />;
}

function FocusedBar() {
  const ref = React.useRef<HTMLElement>(null);
  React.useEffect(() => {
    const b = ref.current?.querySelector<HTMLElement>("button");
    if (b) Object.assign(b.style, { outline: topFocus.outline, outlineOffset: "2px" });
  }, []);
  return <TopBar ref={ref} section="Contacts" user={user} onToggleNav={noop} currentApp="contacts" />;
}

/** The rail as the mock draws it: every app, Mail current. */
function AppRailDemo() {
  return (
    <div style={{ height: 520, display: "flex" }}>
      <AppRail current="mail" fill />
    </div>
  );
}

const withBadges: AppRailItem[] = DEFAULT_RAIL_APPS.map((a) => (a.id === "mail" ? { ...a, badge: 12 } : a.id === "calendar" ? { ...a, badge: "dot" } : a));

function AppRailStatesDemo() {
  return (
    <Specimens>
      <Specimen label="Current: Sheets · counts (Mail 12, Calendar dot)">
        <div style={{ height: 520, display: "flex" }}>
          <AppRail current="sheets" items={withBadges} fill />
        </div>
      </Specimen>
      <Specimen label="Collapsed (icons themes hide it, labelled themes keep icons)">
        <div style={{ height: 520, display: "flex", minWidth: 20, background: "var(--xs-c-bg)" }}>
          <AppRail current="mail" collapsed fill />
        </div>
      </Specimen>
      <Specimen label="Keyboard focus on Calendar">
        <div style={{ height: 520, display: "flex" }}>
          <FocusedRail />
        </div>
      </Specimen>
      <Specimen label="Phone strip under the bar (horizontal)" wide>
        <div style={{ width: 420 }}>
          <AppRail current="mail" orientation="horizontal" items={withBadges} />
        </div>
      </Specimen>
    </Specimens>
  );
}

function FocusedRail() {
  const ref = React.useRef<HTMLElement>(null);
  React.useEffect(() => {
    const b = ref.current?.querySelector<HTMLElement>('[data-app="calendar"]');
    if (b) Object.assign(b.style, { outline: railFocus.outline, outlineOffset: "2px" });
  }, []);
  return <AppRail ref={ref} current="mail" fill />;
}

function AppSwitcherDemo() {
  return (
    <Specimens>
      <Specimen label="Open, current app Mail">
        <AppSwitcherPanel current="mail" onAbout={noop} />
      </Specimen>
      <Specimen label="Open, current app Sheets">
        <AppSwitcherPanel current="sheets" onAbout={noop} />
      </Specimen>
    </Specimens>
  );
}

function AccountMenuDemo() {
  return (
    <Specimens>
      <Specimen label="Open, theme follows the system">
        <AccountMenuPanel user={user} preference="system" labels={TOP_BAR_LABELS} />
      </Specimen>
      <Specimen label="Dark chosen, photo-less long name">
        <AccountMenuPanel user={{ name: "Sreelakshmi Unnikrishnan", email: "sreelakshmi.unnikrishnan@kovalamspice.example" }} preference="dark" labels={TOP_BAR_LABELS} />
      </Specimen>
    </Specimens>
  );
}

const folders: SidebarNavGroup[] = [
  {
    id: "mail",
    items: [
      { id: "inbox", label: "Inbox", icon: <IconInbox {...ic} />, count: 12, countTone: "unread" },
      { id: "starred", label: "Starred", icon: <IconStar {...ic} /> },
      { id: "sent", label: "Sent", icon: <IconSend {...ic} /> },
      { id: "drafts", label: "Drafts", icon: <IconFileText {...ic} />, count: 3 },
      { id: "archive", label: "Archive", icon: <IconArchive {...ic} /> },
      { id: "trash", label: "Trash", icon: <IconTrash {...ic} /> },
    ],
  },
  {
    id: "folders",
    label: "Folders",
    collapsible: true,
    actions: (
      <button type="button" className="xs-icon-btn" data-size="sm" aria-label="New folder" title="New folder">
        <IconPlus {...ic} data-size="sm" />
      </button>
    ),
    items: [
      { id: "suppliers", label: "Suppliers", icon: <IconInbox {...ic} />, count: 4, countTone: "unread" },
      { id: "malabar", label: "Malabar Estates", icon: <IconInbox {...ic} />, depth: 1, drop: "ok" },
      { id: "gst", label: "GST returns 2024-25", icon: <IconInbox {...ic} />, depth: 1 },
      { id: "orders", label: "Hotel orders", icon: <IconInbox {...ic} />, drop: "no" },
      { id: "old", label: "Shared by Priya (read only)", icon: <IconInbox {...ic} />, disabled: true },
    ],
  },
  {
    id: "tags",
    label: "Tags",
    collapsible: true,
    items: [
      { id: "urgent", label: "Urgent", swatch: "var(--xs-c-bad-fg)", count: 2 },
      { id: "paid", label: "Paid", swatch: "var(--xs-c-ok-fg)" },
      { id: "awaiting", label: "Awaiting payment", swatch: "var(--xs-c-warn-fg)", count: 7 },
    ],
  },
  { id: "closed", label: "Shared folders", collapsible: true, defaultOpen: false, items: [{ id: "team", label: "Team", icon: <IconInbox {...ic} /> }] },
];

function SidebarNavDemo() {
  return (
    <Specimens>
      <Specimen label="Folders and tags: current Inbox, counts, nesting, drop ok (Malabar Estates), drop refused (Hotel orders), disabled, a folded group">
        <Pane ground="surface" style={{ width: 280, padding: 0 }}>
          <SidebarNav label="Folders" groups={folders} current="inbox" />
        </Pane>
      </Specimen>
      <Specimen label="Current item in a folder, focus on Sent">
        <Pane ground="surface2" style={{ width: 260, padding: 0 }}>
          <FocusedNav />
        </Pane>
      </Specimen>
    </Specimens>
  );
}

function FocusedNav() {
  const ref = React.useRef<HTMLElement>(null);
  React.useEffect(() => {
    const b = ref.current?.querySelector<HTMLElement>('[data-id="sent"]');
    if (b) Object.assign(b.style, { outline: "2px solid var(--xs-c-focus)", outlineOffset: "-2px" });
  }, []);
  return <SidebarNav ref={ref} label="Folders" groups={folders.slice(0, 2)} current="gst" />;
}

function PageHeaderDemo() {
  return (
    <Specimens>
      <Specimen label="List heading (the mock's Inbox 12 + filter)">
        <Pane ground="surface" style={{ width: 320, padding: 0 }}>
          <PageHeader
            title="Inbox"
            count={12}
            countLabel="12 unread"
            actions={
              <button type="button" className="xs-icon-btn" aria-label="Filter" title="Filter">
                <IconFilter {...ic} />
              </button>
            }
          />
        </Pane>
      </Specimen>
      <Specimen label="Page title with back, breadcrumb and actions" wide>
        <Pane ground="surface" style={{ padding: 0 }}>
          <PageHeader
            size="page"
            title="Malabar Estates"
            count={248}
            countLabel="248 messages"
            onBack={noop}
            breadcrumb={[{ label: "Mail", href: "#" }, { label: "Suppliers", href: "#" }]}
            actions={
              <>
                <button type="button" className="xs-icon-btn" aria-label="Rename" title="Rename">
                  <IconPencil {...ic} />
                </button>
                <button type="button" className="xs-icon-btn" aria-label="More" title="More">
                  <IconMore {...ic} />
                </button>
              </>
            }
          />
        </Pane>
      </Specimen>
      <Specimen label="No count, long title">
        <Pane ground="surface" style={{ width: 320, padding: 0 }}>
          <PageHeader title="Quotes for the December cardamom lot" />
        </Pane>
      </Specimen>
    </Specimens>
  );
}

const glyphs = Object.keys(APP_GLYPHS) as AppGlyph[];

function AppIconsDemo() {
  return (
    <Specimens>
      <Specimen label="The one app icon set (18px, theme stroke)" wide>
        <div style={{ display: "flex", gap: 18, flexWrap: "wrap", alignItems: "center" }}>
          {glyphs.map((g) => (
            <span key={g} style={{ display: "inline-flex", flexDirection: "column", alignItems: "center", gap: 4, fontSize: 12, color: "var(--xs-c-muted)" }}>
              <AppIcon app={g} style={{ color: "var(--xs-c-text)" }} />
              {g}
            </span>
          ))}
        </div>
      </Specimen>
      <Specimen label="Sizes sm · md · lg · xl">
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <AppIcon app="mail" size="sm" />
          <AppIcon app="mail" />
          <AppIcon app="mail" size="lg" />
          <AppIcon app="mail" size="xl" />
        </div>
      </Specimen>
      <Specimen label="Every app as the current one (the theme's tile treatment)" wide>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", background: "var(--xs-c-rail-bg)", padding: 8, borderRadius: "var(--xs-r-card)" }}>
          {(Object.keys(APP_LABEL) as AppId[]).map((id) => (
            <div key={id} style={{ width: "var(--xs-rail-w)" }}>
              <AppRail items={[{ id, label: APP_LABEL[id] }]} current={id} label={APP_LABEL[id]} style={{ border: 0, width: "100%" }} />
            </div>
          ))}
        </div>
      </Specimen>
    </Specimens>
  );
}

export const sections: GallerySection[] = [
  { id: "top-bar", title: "Top bar", group: "App shell", description: "Menu, mark + wordmark, section, search, app grid, light/dark, account (the mock's .top).", variants: 1, Demo: TopBarDemo, wide: true },
  { id: "top-bar-states", title: "Top bar: widths and states", group: "App shell", description: "Container widths 600 / 420 / 340, search open, brand only, keyboard focus.", variants: 6, Demo: TopBarStatesDemo, wide: true },
  { id: "app-rail", title: "App rail", group: "App shell", description: "Every app, Mail current (the mock's .rail).", variants: 1, Demo: AppRailDemo },
  { id: "app-rail-states", title: "App rail: states", group: "App shell", description: "Another current app with counts, collapsed, keyboard focus, phone strip.", variants: 4, Demo: AppRailStatesDemo, wide: true },
  { id: "app-switcher", title: "App switcher", group: "App shell", description: "The app grid behind the bar's grid button, Settings included.", variants: 2, Demo: AppSwitcherDemo, wide: true },
  { id: "account-menu", title: "Account menu", group: "App shell", description: "Name + email, Settings, theme mode, About & licences, Sign out.", variants: 2, Demo: AccountMenuDemo, wide: true },
  { id: "sidebar-nav", title: "Sidebar navigation", group: "App shell", description: "Folders and tags: counts, groups that fold, current item, drop targets.", variants: 8, Demo: SidebarNavDemo, wide: true },
  { id: "page-header", title: "Page header", group: "App shell", description: "Title in the display face, count pill, actions; back and breadcrumb.", variants: 3, Demo: PageHeaderDemo, wide: true },
  { id: "app-icons", title: "App icons", group: "App shell", description: "One glyph set for every app, everywhere.", variants: 3, Demo: AppIconsDemo, wide: true },
];
