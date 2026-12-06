// SPDX-License-Identifier: AGPL-3.0-only
// App shell: AppIcon, AppRail, AppSwitcher(Panel), TopBar (+ account menu), SidebarNav, PageHeader.
import { render, screen, fireEvent, within, act } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { AppIcon, APP_FAMILY, APP_GLYPHS } from "../app-icons";
import { AppRail, DEFAULT_RAIL_APPS } from "../app-rail";
import { AppSwitcherPanel, DEFAULT_SWITCHER_APPS } from "../app-switcher";
import { TopBar, AccountMenuPanel } from "../top-bar";
import { DropdownMenuItem } from "../dropdown-menu";
import { SidebarNav } from "../sidebar-nav";
import { PageHeader } from "../page-header";
import * as runtime from "../theme/theme-runtime";

beforeEach(() => {
  localStorage.clear();
  runtime.__resetThemeRuntimeForTests();
  document.documentElement.removeAttribute("data-xs-mode");
});

describe("AppIcon", () => {
  it("is decorative without a title and named with one", () => {
    const { container, rerender } = render(<AppIcon app="mail" />);
    const svg = container.querySelector("svg")!;
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(svg).toHaveClass("xs-ic");
    rerender(<AppIcon app="calendar" title="Calendar" />);
    expect(screen.getByRole("img", { name: "Calendar" })).toBeInTheDocument();
  });

  it("has one glyph per app and one colour family per app (the style page mapping)", () => {
    for (const id of ["mail", "calendar", "contacts", "files", "docs", "sheets", "slides", "admin", "account", "settings", "grid"]) expect(APP_GLYPHS).toHaveProperty(id);
    expect(APP_FAMILY.mail).toBe("saffron");
    expect([APP_FAMILY.calendar, APP_FAMILY.contacts]).toEqual(["green", "green"]);
    expect([APP_FAMILY.files, APP_FAMILY.docs]).toEqual(["indigo", "indigo"]);
    expect([APP_FAMILY.sheets, APP_FAMILY.slides]).toEqual(["red", "red"]);
    expect([APP_FAMILY.admin, APP_FAMILY.account]).toEqual(["admin", "admin"]);
  });
});

describe("AppRail", () => {
  it("names every app, marks the current one and carries the tile family", () => {
    render(<AppRail current="docs" />);
    const nav = screen.getByRole("navigation", { name: "Apps" });
    const items = within(nav).getAllByRole("button");
    expect(items.map((b) => b.getAttribute("aria-label"))).toEqual(DEFAULT_RAIL_APPS.map((a) => a.label));
    const docs = within(nav).getByRole("button", { name: "Docs" });
    expect(docs).toHaveAttribute("aria-current", "page");
    expect(docs).toHaveAttribute("data-family", "indigo");
    expect(within(nav).getByRole("button", { name: "Mail" })).not.toHaveAttribute("aria-current");
  });

  it("has one tab stop and moves with the arrow keys, Home and End", () => {
    render(<AppRail current="contacts" />);
    const nav = screen.getByRole("navigation");
    const contacts = screen.getByRole("button", { name: "Contacts" });
    expect(contacts).toHaveAttribute("tabindex", "0");
    expect(screen.getByRole("button", { name: "Mail" })).toHaveAttribute("tabindex", "-1");
    contacts.focus();
    fireEvent.keyDown(nav, { key: "ArrowDown" });
    expect(screen.getByRole("button", { name: "Files" })).toHaveFocus();
    fireEvent.keyDown(nav, { key: "ArrowUp" });
    fireEvent.keyDown(nav, { key: "ArrowUp" });
    expect(screen.getByRole("button", { name: "Calendar" })).toHaveFocus();
    fireEvent.keyDown(nav, { key: "End" });
    expect(screen.getByRole("button", { name: "Admin" })).toHaveFocus();
    fireEvent.keyDown(nav, { key: "ArrowDown" });
    expect(screen.getByRole("button", { name: "Mail" })).toHaveFocus();
    fireEvent.keyDown(nav, { key: "Home" });
    expect(screen.getByRole("button", { name: "Mail" })).toHaveFocus();
  });

  it("horizontal rails move with left/right", () => {
    render(<AppRail current="mail" orientation="horizontal" />);
    const nav = screen.getByRole("navigation");
    screen.getByRole("button", { name: "Mail" }).focus();
    fireEvent.keyDown(nav, { key: "ArrowRight" });
    expect(screen.getByRole("button", { name: "Calendar" })).toHaveFocus();
    expect(nav).toHaveAttribute("data-orientation", "horizontal");
  });

  it("renders links, says counts in the name and reports activation", async () => {
    const onSelect = vi.fn((_id: string, e: React.MouseEvent) => e.preventDefault());
    render(<AppRail current="mail" onSelect={onSelect} items={[{ id: "mail", label: "Mail", href: "/", badge: 12 }, { id: "calendar", label: "Calendar", href: "/calendar", badge: "dot" }]} />);
    const mail = screen.getByRole("link", { name: "Mail, 12 unread" });
    expect(mail).toHaveAttribute("href", "/");
    expect(mail.querySelector(".xs-app-badge")).toHaveTextContent("12");
    fireEvent.click(screen.getByRole("link", { name: "Calendar" }));
    expect(onSelect).toHaveBeenCalledWith("calendar", expect.anything());
  });

  it("reads the label before the count, as the name does (WCAG 2.5.3); counts over 99 as shown", () => {
    render(<AppRail current="mail" items={[{ id: "mail", label: "Mail", badge: 12 }, { id: "calendar", label: "Calendar", badge: 150 }]} />);
    const mail = screen.getByRole("button", { name: "Mail, 12 unread" });
    expect(mail.textContent).toBe("Mail 12");
    // the label is first in the source; CSS draws it after the icon
    expect(mail.firstElementChild).toHaveClass("xs-app-lbl");
    expect(screen.getByRole("button", { name: "Calendar, 99+ unread" }).textContent).toBe("Calendar 99+");
  });

  it("collapses through a data attribute (the width and labels animate in CSS)", () => {
    render(<AppRail collapsed />);
    expect(screen.getByRole("navigation")).toHaveAttribute("data-collapsed");
  });
});

describe("AppSwitcherPanel", () => {
  it("lists every app with Settings and marks the current one", () => {
    render(<AppSwitcherPanel current="sheets" onAbout={() => {}} />);
    const nav = screen.getByRole("navigation", { name: "Apps" });
    const links = within(nav).getAllByRole("link");
    expect(links).toHaveLength(DEFAULT_SWITCHER_APPS.length);
    expect(within(nav).getByRole("link", { name: "Settings" })).toHaveAttribute("href", "/settings");
    expect(within(nav).getByRole("link", { name: "Sheets" })).toHaveAttribute("aria-current", "page");
    expect(within(nav).getByRole("link", { name: "Mail" })).toHaveAttribute("data-family", "saffron");
  });

  it("calls onAbout from the footer and onNavigate on a pick", async () => {
    const onAbout = vi.fn();
    const onNavigate = vi.fn((_id: string, e: React.MouseEvent) => e.preventDefault());
    render(<AppSwitcherPanel onAbout={onAbout} onNavigate={onNavigate} />);
    fireEvent.click(screen.getByRole("button", { name: "About & licences" }));
    expect(onAbout).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("link", { name: "Docs" }));
    expect(onNavigate).toHaveBeenCalledWith("docs", expect.anything());
  });

  it("moves through the grid with the arrow keys", () => {
    render(<AppSwitcherPanel />);
    const mail = screen.getByRole("link", { name: "Mail" });
    mail.focus();
    fireEvent.keyDown(mail, { key: "ArrowRight" });
    expect(screen.getByRole("link", { name: "Calendar" })).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: "End" });
    expect(screen.getByRole("link", { name: "Settings" })).toHaveFocus();
  });

  it("extras follow a rule: a place is a link, an action a button that runs onSelect", () => {
    const onSelect = vi.fn();
    const onNavigate = vi.fn((_id: string, e: React.MouseEvent) => e.preventDefault());
    render(
      <AppSwitcherPanel
        current="app:wiki"
        onNavigate={onNavigate}
        extras={[
          { id: "tasks", label: "Tasks", href: "/tasks" },
          { id: "app:wiki", label: "Wiki", onSelect },
        ]}
      />,
    );
    const nav = screen.getByRole("navigation", { name: "Apps" });
    expect(within(nav).getByRole("separator")).toHaveClass("xs-switcher-sep");
    expect(within(nav).getByRole("link", { name: "Tasks" })).toHaveAttribute("href", "/tasks");
    expect(within(nav).getByRole("link", { name: "Tasks" })).toHaveAttribute("data-family", "green");
    const wiki = within(nav).getByRole("button", { name: "Wiki" });
    expect(wiki).toHaveAttribute("aria-current", "page");
    fireEvent.click(wiki);
    expect(onSelect).toHaveBeenCalledOnce();
    expect(onNavigate).toHaveBeenCalledWith("app:wiki", expect.anything());
    // the arrow keys reach the extras after the suite's apps
    const settings = within(nav).getByRole("link", { name: "Settings" });
    settings.focus();
    fireEvent.keyDown(settings, { key: "End" });
    expect(wiki).toHaveFocus();
  });

  it("no extras: no rule", () => {
    render(<AppSwitcherPanel extras={[]} />);
    expect(screen.queryByRole("separator")).toBeNull();
  });
});

function openMenu(trigger: HTMLElement) {
  trigger.focus();
  fireEvent.keyDown(trigger, { key: "Enter" });
}

describe("TopBar", () => {
  const user = { name: "Anitha Nair", email: "anitha@kovalamspice.example" };

  it("is a banner with the brand, the section and the tools", () => {
    render(<TopBar section="Mail" user={user} onToggleNav={() => {}} />);
    const bar = screen.getByRole("banner");
    expect(within(bar).getByRole("link", { name: "XploreSuite home" })).toBeInTheDocument();
    expect(bar).toHaveTextContent("Mail");
    expect(within(bar).getByRole("button", { name: "All apps" })).toBeInTheDocument();
    expect(within(bar).getByRole("button", { name: "Account: Anitha Nair" })).toBeInTheDocument();
    // the initials are the button's picture, not text that would read as another label (WCAG 2.5.3)
    const account = within(bar).getByRole("button", { name: "Account: Anitha Nair" });
    expect(account.textContent).toBe("");
    expect(account.querySelector(".xs-avatar")).toHaveAttribute("data-initials", "AN");
    expect(within(bar).getByRole("searchbox", { name: "Search mail" })).toBeInTheDocument();
  });

  it("the menu button toggles the navigation and says its state", async () => {
    const onToggleNav = vi.fn();
    const { rerender } = render(<TopBar onToggleNav={onToggleNav} navExpanded navControls="rail" />);
    const btn = screen.getByRole("button", { name: "Collapse sidebar" });
    expect(btn).toHaveAttribute("aria-expanded", "true");
    expect(btn).toHaveAttribute("aria-controls", "rail");
    fireEvent.click(btn);
    expect(onToggleNav).toHaveBeenCalledOnce();
    rerender(<TopBar onToggleNav={onToggleNav} navExpanded={false} />);
    expect(screen.getByRole("button", { name: "Expand sidebar" })).toHaveAttribute("aria-expanded", "false");
  });

  it("the light/dark button goes through the theme runtime", async () => {
    render(<TopBar />);
    fireEvent.click(screen.getByRole("button", { name: "Switch to dark mode" }));
    expect(runtime.getModePreference()).toBe("dark");
    expect(document.documentElement).toHaveAttribute("data-xs-mode", "dark");
    expect(await screen.findByRole("button", { name: "Switch to light mode" })).toBeInTheDocument();
  });

  it("onModeChange replaces the runtime", async () => {
    const onModeChange = vi.fn();
    render(<TopBar modePreference="light" onModeChange={onModeChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Switch to dark mode" }));
    expect(onModeChange).toHaveBeenCalledWith("dark");
  });

  it("submits the search and opens it over a narrow bar; Escape closes it and returns focus", async () => {
    const onSearchSubmit = vi.fn();
    render(<TopBar onSearchSubmit={onSearchSubmit} />);
    const box = screen.getByRole("searchbox");
    fireEvent.change(box, { target: { value: "cardamom" } });
    fireEvent.submit(box.closest("form")!);
    expect(onSearchSubmit).toHaveBeenCalledWith("cardamom");
    const open = screen.getByRole("button", { name: "Search" });
    fireEvent.click(open);
    expect(screen.getByRole("banner")).toHaveAttribute("data-search-open");
    expect(box).toHaveFocus();
    fireEvent.keyDown(box, { key: "Escape" });
    expect(screen.getByRole("banner")).not.toHaveAttribute("data-search-open");
    expect(open).toHaveFocus();
  });

  it("the account menu has Settings, the theme mode, About and Sign out", async () => {
    const onSignOut = vi.fn();
    const onAbout = vi.fn();
    render(<TopBar user={user} settingsHref="/en/settings" onSignOut={onSignOut} onAbout={onAbout} />);
    openMenu(screen.getByRole("button", { name: "Account: Anitha Nair" }));
    const menu = await screen.findByRole("menu");
    expect(menu).toHaveTextContent("anitha@kovalamspice.example");
    expect(within(menu).getByRole("menuitem", { name: "Settings" })).toHaveAttribute("href", "/en/settings");
    expect(within(menu).getAllByRole("menuitemradio")).toHaveLength(3);
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Sign out" }));
    expect(onSignOut).toHaveBeenCalledOnce();
  });

  it("accountSection sits under who is signed in, ruled off from Settings; accountFooter after Sign out", async () => {
    render(
      <TopBar
        user={user}
        onSignOut={() => {}}
        accountSection={<DropdownMenuItem>Switch to b@example.test</DropdownMenuItem>}
        accountFooter={<DropdownMenuItem>Sign out of all accounts</DropdownMenuItem>}
      />,
    );
    openMenu(screen.getByRole("button", { name: "Account: Anitha Nair" }));
    const menu = await screen.findByRole("menu");
    const names = within(menu).getAllByRole("menuitem").map((m) => m.textContent);
    expect(names).toEqual(["Switch to b@example.test", "Settings", "Sign out", "Sign out of all accounts"]);
    // a rule between the section and Settings, as between who and the section
    expect(menu.querySelectorAll(".xs-acct-sep").length).toBe(3);
  });

  it("no accountSection: no extra rule", async () => {
    render(<TopBar user={user} onSignOut={() => {}} />);
    openMenu(screen.getByRole("button", { name: "Account: Anitha Nair" }));
    const menu = await screen.findByRole("menu");
    expect(menu.querySelectorAll(".xs-acct-sep").length).toBe(2);
  });

  it("onOpenSettings replaces the link", async () => {
    const onOpenSettings = vi.fn();
    render(<TopBar user={user} onOpenSettings={onOpenSettings} />);
    openMenu(screen.getByRole("button", { name: "Account: Anitha Nair" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Settings" }));
    expect(onOpenSettings).toHaveBeenCalledOnce();
  });

  it("brand only: no search, grid, mode or account", () => {
    render(<TopBar search={false} apps={false} hideModeToggle />);
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("the static account menu shows the chosen mode", () => {
    render(<AccountMenuPanel user={user} preference="dark" />);
    expect(screen.getByRole("menuitemradio", { name: /Dark/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("menuitemradio", { name: /System/ })).toHaveAttribute("aria-checked", "false");
  });

  it("follows the theme runtime's event", async () => {
    render(<TopBar />);
    await act(async () => {
      runtime.setModePreference("dark");
    });
    expect(screen.getByRole("button", { name: "Switch to light mode" })).toBeInTheDocument();
  });
});

describe("SidebarNav", () => {
  const groups = [
    { id: "a", items: [{ id: "inbox", label: "Inbox", count: 12, countTone: "unread" as const }, { id: "sent", label: "Sent" }] },
    { id: "f", label: "Folders", collapsible: true, items: [{ id: "gst", label: "GST", drop: "ok" as const }, { id: "ro", label: "Read only", disabled: true }] },
  ];

  it("names counts, marks the current item and the drop target", () => {
    render(<SidebarNav label="Folders" groups={groups} current="inbox" />);
    expect(screen.getByRole("button", { name: "Inbox, 12 unread" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("button", { name: "GST" })).toHaveAttribute("data-drop", "ok");
    expect(screen.getByRole("button", { name: "Read only" })).toHaveAttribute("aria-disabled", "true");
  });

  it("names a counted item with its visible text first, the count written as shown (WCAG 2.5.3)", () => {
    const big = [{ id: "a", items: [{ id: "all", label: "All mail", count: 12345 }, { id: "inbox", label: "Inbox", count: 1234, countTone: "unread" as const }] }];
    render(<SidebarNav label="Folders" groups={big} />);
    const inbox = screen.getByRole("button", { name: "Inbox, 1,234 unread" });
    // label and count are separate words in the visible text ("Inbox 1,234", not "Inbox1,234")
    expect(inbox.textContent).toBe("Inbox 1,234");
    expect(screen.getByRole("button", { name: "All mail, 9999+" }).textContent).toBe("All mail 9999+");
  });

  it("folds a group and says so", async () => {
    const { container } = render(<SidebarNav label="Folders" groups={groups} />);
    const hd = screen.getByRole("button", { name: "Folders" });
    expect(hd).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(hd);
    expect(hd).toHaveAttribute("aria-expanded", "false");
    expect(container.querySelector(`#${CSS.escape(hd.getAttribute("aria-controls")!)}`)).toHaveAttribute("data-closed");
  });

  it("selects, ignores disabled items and moves with the arrows", async () => {
    const onSelect = vi.fn();
    render(<SidebarNav label="Folders" groups={groups} onSelect={onSelect} />);
    fireEvent.click(screen.getByRole("button", { name: "Sent" }));
    expect(onSelect).toHaveBeenCalledWith("sent", expect.anything());
    fireEvent.click(screen.getByRole("button", { name: "Read only" }));
    expect(onSelect).toHaveBeenCalledTimes(1);
    const sent = screen.getByRole("button", { name: "Sent" });
    sent.focus();
    fireEvent.keyDown(sent, { key: "ArrowDown" });
    expect(screen.getByRole("button", { name: "GST" })).toHaveFocus();
  });
});

describe("PageHeader", () => {
  it("has a heading, a count with its name, actions, back and a breadcrumb", async () => {
    const onBack = vi.fn();
    render(<PageHeader size="page" title="Suppliers" count={248} countLabel="248 messages" onBack={onBack} breadcrumb={[{ label: "Mail", href: "/" }]} actions={<button type="button">Rename</button>} />);
    expect(screen.getByRole("heading", { level: 1, name: "Suppliers" })).toBeInTheDocument();
    expect(screen.getByText("248 messages")).toHaveClass("xs-sr");
    expect(screen.getByRole("navigation", { name: "Breadcrumb" })).toHaveTextContent("Mail");
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(onBack).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Rename" })).toBeInTheDocument();
  });

  it("a list heading is h2 by default", () => {
    render(<PageHeader title="Inbox" count={12} />);
    expect(screen.getByRole("heading", { level: 2, name: "Inbox" })).toBeInTheDocument();
    expect(screen.getByText("12")).toBeInTheDocument();
  });
});

describe("TopBar: the app grid's foot", () => {
  it("names About with the bar's own label (translated), not the panel's English default", async () => {
    render(<TopBar labels={{ apps: "Alle Apps", about: "Über & Lizenzen" }} onAbout={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Alle Apps" }));
    expect(await screen.findByRole("button", { name: "Über & Lizenzen" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "About & licences" })).toBeNull();
  });
});
