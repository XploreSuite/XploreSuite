import React from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/locales/en/common.json";

const nav = vi.hoisted(() => ({ pathname: "/", push: vi.fn() }));
const mode = vi.hoisted(() => ({ pref: "system" as "system" | "light" | "dark", listeners: new Set<(m: unknown) => void>() }));
const auth = vi.hoisted(() => ({
  state: {
    isAuthenticated: false,
    primaryIdentity: null as null | { name: string; email: string },
    username: null as string | null,
    logout: vi.fn(async () => {}),
    activeAccountId: null as string | null,
    switchAccount: vi.fn(async () => {}),
    logoutAll: vi.fn(async () => {}),
  },
}));
const lock = vi.hoisted(() => ({ phase: "open", listeners: new Set<() => void>() }));
const ui = vi.hoisted(() => ({ state: { sidebarCollapsed: false, toggleSidebarCollapsed: vi.fn() } }));
// What the session can open (lib/xploresuite/suite-apps.ts): the console check and the office build.
const suite = vi.hoisted(() => ({ admin: false, office: true }));

function lookup(path: string, values?: Record<string, unknown>): string {
  const v = path.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], en);
  if (typeof v !== "string") throw new Error(`missing en key ${path}`);
  return v.replace(/\{(\w+)\}/g, (_, k: string) => String(values?.[k] ?? `{${k}}`));
}

vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: (ns?: string) => (key: string, values?: Record<string, unknown>) => lookup(ns ? `${ns}.${key}` : key, values),
}));
vi.mock("@/i18n/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: nav.push }),
  Link: React.forwardRef<HTMLAnchorElement, React.AnchorHTMLAttributes<HTMLAnchorElement>>(function L(p, ref) {
    return <a ref={ref} {...p} />;
  }),
}));
vi.mock("@/lib/xploresuite/color-mode", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  readColorMode: () => ({ pref: mode.pref, at: 0, chosen: false, seen: 0 }),
  subscribeColorMode: (cb: (m: unknown) => void) => {
    mode.listeners.add(cb);
    return () => mode.listeners.delete(cb);
  },
  chooseColorMode: vi.fn((p: "system" | "light" | "dark") => {
    mode.pref = p;
    const next = { pref: p, at: 1, chosen: true, seen: 0 };
    for (const l of mode.listeners) l(next);
    return next;
  }),
}));
vi.mock("@/stores/auth-store", () => ({
  useAuthStore: (sel: (s: typeof auth.state) => unknown) => sel(auth.state),
}));
vi.mock("@/stores/ui-store", () => ({
  useUIStore: (sel: (s: typeof ui.state) => unknown) => sel(ui.state),
}));
vi.mock("@/lib/app-lock/controller", () => ({
  getAppLockPhase: () => lock.phase,
  subscribeAppLockPhase: (cb: () => void) => {
    lock.listeners.add(cb);
    return () => lock.listeners.delete(cb);
  },
}));
vi.mock("@/lib/app-lock/state", () => ({ isAppLockedNow: () => false }));
vi.mock("../xs-about", () => ({ XsAbout: () => <p>about-facts</p> }));
vi.mock("@/hooks/use-stalwart-admin", () => ({ useStalwartAdmin: () => suite.admin }));
vi.mock("@/components/xploresuite/office/xs-office", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  isXsOfficeEnabled: () => suite.office,
}));

import { chooseColorMode } from "@/lib/xploresuite/color-mode";
import { getTopBarSearchSlot } from "@/lib/xploresuite/top-bar-search-slot";
import { useAccountStore } from "@/stores/account-store";
import { XsTopBar } from "../xs-top-bar";

function signIn() {
  auth.state.isAuthenticated = true;
  auth.state.primaryIdentity = { name: "Ada Lovelace", email: "ada@example.test" };
  auth.state.username = "ada@example.test";
}

const media = (matches: boolean) => (q: string) => ({ matches, media: q, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false });

beforeEach(() => {
  vi.stubGlobal("matchMedia", media(true));
  nav.pathname = "/";
  nav.push.mockClear();
  lock.phase = "open";
  mode.pref = "system";
  auth.state.isAuthenticated = false;
  auth.state.primaryIdentity = null;
  auth.state.username = null;
  auth.state.activeAccountId = null;
  auth.state.switchAccount.mockClear();
  auth.state.logoutAll.mockClear();
  useAccountStore.setState({ accounts: [] } as never);
  vi.mocked(chooseColorMode).mockClear();
  ui.state.toggleSidebarCollapsed.mockClear();
});
afterEach(() => vi.unstubAllGlobals());

const sect = (c: HTMLElement) => c.querySelector(".xs-top-sect")?.textContent;

describe("XsTopBar", () => {
  it("is one header, testid xs-top-bar, marked as the suite bar", () => {
    const { container } = render(<XsTopBar />);
    const bars = container.querySelectorAll('[data-testid="xs-top-bar"]');
    expect(bars).toHaveLength(1);
    expect(bars[0].tagName).toBe("HEADER");
    expect(bars[0].hasAttribute("data-xs-suite-bar")).toBe(true);
    // the one account control: a list a plugin frame asks for never covers it
    expect(bars[0].hasAttribute("data-plugin-list-avoid")).toBe(true);
  });

  it.each([
    ["/", "Mail"],
    ["/mail/inbox", "Mail"],
    ["/calendar/week", "Calendar"],
    ["/contacts", "Contacts"],
    ["/files", "Files"],
    ["/settings/appearance", "Settings"],
    ["/admin/users", "Admin"],
    ["/setup", "Admin"],
    ["/account", "Account"],
  ])("names the app of %s: %s", (path, label) => {
    nav.pathname = path;
    signIn();
    const { container } = render(<XsTopBar />);
    expect(sect(container)).toBe(label);
  });

  it("shows the shell's section override, and the app again once it is cleared", () => {
    nav.pathname = "/files";
    const { container } = render(<XsTopBar />);
    act(() => void window.dispatchEvent(new CustomEvent("xs-sectionchange", { detail: { section: "Docs" } })));
    expect(sect(container)).toBe("Docs");
    act(() => void window.dispatchEvent(new CustomEvent("xs-sectionchange", { detail: { section: "" } })));
    expect(sect(container)).toBe("Files");
  });

  it("signed out on the sign-in page: brand, section and the mode toggle only", () => {
    nav.pathname = "/login";
    render(<XsTopBar />);
    expect(screen.getByRole("link", { name: "XploreSuite home" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Switch to (light|dark) mode/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "All apps" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Account/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /sidebar/ })).toBeNull();
  });

  it("several accounts: the account menu lists the others and switches to one", async () => {
    signIn();
    auth.state.activeAccountId = "a";
    useAccountStore.setState({
      accounts: [
        { id: "a", label: "ada@example.test", email: "ada@example.test", username: "ada@example.test", displayName: "Ada", serverUrl: "https://m.example.test", avatarColor: "#336699", isConnected: true, isDefault: true, hasError: false },
        { id: "b", label: "bob@example.test", email: "bob@example.test", username: "bob@example.test", displayName: "Bob", serverUrl: "https://m.example.test", avatarColor: "#663399", isConnected: true, isDefault: false, hasError: false },
      ],
    } as never);
    render(<XsTopBar />);
    const button = screen.getByRole("button", { name: "Account: Ada Lovelace" });
    button.focus();
    fireEvent.keyDown(button, { key: "Enter" });
    const menu = await screen.findByRole("menu");
    const other = within(menu).getByTestId("account-option");
    expect(other.getAttribute("data-account-id")).toBe("b");
    await act(async () => {
      fireEvent.click(other);
    });
    expect(auth.state.switchAccount).toHaveBeenCalledWith("b");
  });

  it("several accounts: Sign out names the account on screen and Sign out of all follows it", async () => {
    signIn();
    auth.state.activeAccountId = "a";
    useAccountStore.setState({
      accounts: [
        { id: "a", label: "ada@example.test", email: "ada@example.test", username: "ada@example.test", displayName: "Ada", serverUrl: "https://m.example.test", avatarColor: "#336699", isConnected: true, isDefault: true, hasError: false },
        { id: "b", label: "bob@example.test", email: "bob@example.test", username: "bob@example.test", displayName: "Bob", serverUrl: "https://m.example.test", avatarColor: "#663399", isConnected: true, isDefault: false, hasError: false },
      ],
    } as never);
    render(<XsTopBar />);
    const button = screen.getByRole("button", { name: "Account: Ada Lovelace" });
    button.focus();
    fireEvent.keyDown(button, { key: "Enter" });
    const menu = await screen.findByRole("menu");
    const names = within(menu).getAllByRole("menuitem").map((m) => m.textContent ?? "");
    const out = names.indexOf("Sign out of ada@example.test");
    expect(out).toBeGreaterThan(-1);
    expect(names[out + 1]).toBe("Sign out of all accounts");
    await act(async () => {
      fireEvent.click(within(menu).getByTestId("sign-out-all"));
    });
    expect(auth.state.logoutAll).toHaveBeenCalled();
  });

  it("signed in: the grid and the account button with the user's name", () => {
    signIn();
    render(<XsTopBar />);
    expect(screen.getByRole("button", { name: "All apps" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Account: Ada Lovelace" })).toBeTruthy();
  });

  it("while the app lock holds: minimal (no grid, account, menu button or search slot), full again once unlocked", () => {
    signIn();
    lock.phase = "locked";
    const { container } = render(<XsTopBar />);
    expect(screen.getByRole("button", { name: /Switch to (light|dark) mode/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "All apps" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Account/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /sidebar/ })).toBeNull();
    expect(container.querySelector("[data-xs-top-search-slot]")).toBeNull();
    expect(getTopBarSearchSlot()).toBeNull();
    act(() => {
      lock.phase = "open";
      for (const l of lock.listeners) l();
    });
    expect(screen.getByRole("button", { name: "All apps" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Account: Ada Lovelace" })).toBeTruthy();
  });

  it("changes the mode through chooseColorMode and follows the preference", () => {
    render(<XsTopBar />);
    const btn = screen.getByRole("button", { name: /Switch to (light|dark) mode/ });
    const next = /dark/.test(btn.getAttribute("aria-label") ?? "") ? "dark" : "light";
    fireEvent.click(btn);
    expect(chooseColorMode).toHaveBeenCalledWith(next);
    expect(mode.pref).toBe(next);
  });

  it("opens About from the shell's xs-open-about", () => {
    render(<XsTopBar />);
    expect(screen.queryByText("about-facts")).toBeNull();
    act(() => void window.dispatchEvent(new CustomEvent("xs-open-about")));
    expect(screen.getByRole("dialog", { name: "About & licences" })).toBeTruthy();
    expect(screen.getByText("about-facts")).toBeTruthy();
  });

  it("gives mail a search slot on a desk-wide window, and none elsewhere", () => {
    signIn();
    const { container, rerender } = render(<XsTopBar />);
    const slot = container.querySelector("[data-xs-top-search-slot]");
    expect(slot).toBeTruthy();
    expect(getTopBarSearchSlot()).toBe(slot);
    nav.pathname = "/calendar";
    rerender(<XsTopBar />);
    expect(container.querySelector("[data-xs-top-search-slot]")).toBeNull();
    expect(getTopBarSearchSlot()).toBeNull();
  });

  it("no search slot on a phone", () => {
    vi.stubGlobal("matchMedia", media(false));
    signIn();
    const { container } = render(<XsTopBar />);
    expect(container.querySelector("[data-xs-top-search-slot]")).toBeNull();
    expect(getTopBarSearchSlot()).toBeNull();
  });

  it("the menu button collapses mail's navigation through the ui store", () => {
    signIn();
    render(<XsTopBar />);
    fireEvent.click(screen.getByRole("button", { name: "Collapse sidebar" }));
    expect(ui.state.toggleSidebarCollapsed).toHaveBeenCalledTimes(1);
  });

  it("the menu button on mail is there before the session is restored, so the logo never moves", () => {
    const { container, rerender } = render(<XsTopBar />);
    const menu = screen.getByRole("button", { name: "Collapse sidebar" });
    signIn();
    rerender(<XsTopBar />);
    expect(screen.getByRole("button", { name: "Account: Ada Lovelace" })).toBeTruthy();
    expect(container.querySelector(".xs-top-brand")?.previousElementSibling).toBe(menu);
  });

  it("names the app the same while a Lite page hydrates without its mount prefix (/webmail/settings)", () => {
    nav.pathname = "/webmail/settings";
    const { container } = render(<XsTopBar />);
    expect(sect(container)).toBe("Settings");
  });

  it("no menu button on an app without a collapsible sidebar", () => {
    nav.pathname = "/files";
    signIn();
    render(<XsTopBar />);
    expect(screen.queryByRole("button", { name: /sidebar/ })).toBeNull();
  });
});

// The grid offers what the app rail lists (components/layout/navigation-rail.tsx): the one rule in
// lib/xploresuite/suite-apps.ts.
describe("XsTopBar app grid", () => {
  const authState = auth.state as typeof auth.state & { client?: unknown };
  const gates: Record<string, boolean> = {};
  beforeEach(async () => {
    const { useCalendarStore } = await import("@/stores/calendar-store");
    const { usePolicyStore } = await import("@/stores/policy-store");
    suite.admin = true;
    suite.office = true;
    for (const k of Object.keys(gates)) delete gates[k];
    useCalendarStore.setState({ supportsCalendar: true });
    usePolicyStore.setState({ isFeatureEnabled: (f: string) => gates[f] ?? true } as never);
    authState.client = { supportsFiles: () => true, supportsContacts: () => true };
    signIn();
  });
  afterEach(() => {
    authState.client = undefined;
  });

  const gridApps = () => {
    fireEvent.click(screen.getByRole("button", { name: "All apps" }));
    return [...document.querySelectorAll<HTMLElement>(".xs-switcher-app")].map((a) => a.dataset.app);
  };

  it("everything available: every app, in DEFAULT_SWITCHER_APPS order", () => {
    render(<XsTopBar />);
    expect(gridApps()).toEqual(["mail", "calendar", "contacts", "files", "docs", "sheets", "slides", "account", "admin", "settings"]);
  });

  it("hides what this session can't open, as the rail does", async () => {
    const { useCalendarStore } = await import("@/stores/calendar-store");
    useCalendarStore.setState({ supportsCalendar: false });
    gates.contactsEnabled = false;
    suite.office = false;
    suite.admin = false;
    render(<XsTopBar />);
    expect(gridApps()).toEqual(["mail", "files", "account", "settings"]);
  });

  it("a mail-only session: Mail, Account and Settings", async () => {
    const { useCalendarStore } = await import("@/stores/calendar-store");
    useCalendarStore.setState({ supportsCalendar: false });
    authState.client = { supportsFiles: () => false, supportsContacts: () => false };
    suite.admin = false;
    render(<XsTopBar />);
    expect(gridApps()).toEqual(["mail", "account", "settings"]);
  });

  it("keeps the app the page belongs to (the admin panel before the console check answers)", () => {
    suite.admin = false;
    nav.pathname = "/admin/users";
    render(<XsTopBar />);
    const apps = gridApps();
    expect(apps).toContain("admin");
    expect(document.querySelector('.xs-switcher-app[data-app="admin"]')?.getAttribute("aria-current")).toBe("page");
  });
});

// The page's extras after a rule (suite-extra-apps.tsx): what Mountain View's own grid offered.
describe("XsTopBar app grid extras", () => {
  const authState = auth.state as typeof auth.state & { client?: unknown };
  const gates: Record<string, boolean> = {};
  let unregister: (() => void) | null = null;
  let offGuard: (() => void) | null = null;
  beforeEach(async () => {
    const { useCalendarStore } = await import("@/stores/calendar-store");
    const { usePolicyStore } = await import("@/stores/policy-store");
    const { useSettingsStore } = await import("@/stores/settings-store");
    suite.admin = false;
    suite.office = false;
    for (const k of Object.keys(gates)) delete gates[k];
    useCalendarStore.setState({ supportsCalendar: true });
    usePolicyStore.setState({ isFeatureEnabled: (f: string) => gates[f] ?? true } as never);
    useSettingsStore.setState({ enableCalendarTasks: true, showTasksApp: true, sidebarApps: [] } as never);
    authState.client = { supportsFiles: () => false, supportsContacts: () => false };
    signIn();
  });
  afterEach(async () => {
    authState.client = undefined;
    const pages = await import("@/lib/plugin-sandbox/pages");
    // the bar may still be mounted: what it reads changes inside act
    act(() => {
      unregister?.();
      pages.resetPages();
    });
    unregister = null;
    offGuard?.();
    offGuard = null;
  });

  const openGrid = () => fireEvent.click(screen.getByRole("button", { name: "All apps" }));
  const tiles = () => [...document.querySelectorAll<HTMLElement>(".xs-switcher-app")].map((a) => a.dataset.app);
  const tile = (id: string) => document.querySelector<HTMLElement>(`.xs-switcher-app[data-app="${id}"]`)!;
  const handlers = async (extra: Partial<{ activeAppId: string | null }> = {}) => {
    const { pushTopBarAppHandlers } = await import("@/lib/xploresuite/top-bar-app-handlers");
    const h = { onInlineApp: vi.fn(), onCloseInlineApp: vi.fn(), onManageApps: vi.fn(), activeAppId: null as string | null, ...extra };
    act(() => {
      unregister = pushTopBarAppHandlers(h);
    });
    return h;
  };
  const sidebarApps = async () => {
    const { useSettingsStore } = await import("@/stores/settings-store");
    useSettingsStore.setState({
      sidebarApps: [
        { id: "wiki", name: "Wiki", url: "https://wiki.example.test", icon: "Book", openMode: "inline", showOnMobile: false },
        { id: "news", name: "News", url: "https://news.example.test", icon: "Rss", openMode: "tab", showOnMobile: false },
      ],
    } as never);
  };

  it("after a rule: Tasks, plugin pages, sidebar apps and Add app, in that order", async () => {
    const pages = await import("@/lib/plugin-sandbox/pages");
    act(() => pages.setPluginPages("kanban", "Kanban", [{ id: "board", title: "Board" }]));
    await sidebarApps();
    await handlers();
    render(<XsTopBar />);
    openGrid();
    expect(tiles()).toEqual(["mail", "calendar", "account", "settings", "tasks", "plugin:kanban/board", "app:wiki", "app:news", "add-app"]);
    expect(document.querySelector(".xs-switcher-sep")).not.toBeNull();
    expect(tile("tasks").getAttribute("href")).toBe("/tasks");
    expect(tile("plugin:kanban/board").getAttribute("href")).toBe("/apps/kanban/board");
    expect(tile("plugin:kanban/board").textContent).toBe("Board");
    expect(tile("add-app").textContent).toBe("Add app");
  });

  it("no extras, no rule: Tasks off in Settings, the policy without sidebar apps, no page handlers", async () => {
    const { useSettingsStore } = await import("@/stores/settings-store");
    useSettingsStore.setState({ showTasksApp: false } as never);
    gates.sidebarAppsEnabled = false;
    render(<XsTopBar />);
    openGrid();
    expect(tiles()).toEqual(["mail", "calendar", "account", "settings"]);
    expect(document.querySelector(".xs-switcher-sep")).toBeNull();
  });

  it("Tasks follow the calendar's rule and the tasks policy", async () => {
    gates.calendarTasksEnabled = false;
    const { unmount } = render(<XsTopBar />);
    openGrid();
    expect(tiles()).not.toContain("tasks");
    unmount();
    delete gates.calendarTasksEnabled;
    gates.calendarEnabled = false;
    render(<XsTopBar />);
    openGrid();
    expect(tiles()).not.toContain("tasks");
  });

  it("Add app needs the policy and a page's dialog", async () => {
    gates.sidebarAppsEnabled = false;
    await handlers();
    render(<XsTopBar />);
    openGrid();
    expect(tiles()).not.toContain("add-app");
  });

  it("Add app opens the page's sidebar-apps dialog and closes the grid", async () => {
    const h = await handlers();
    render(<XsTopBar />);
    openGrid();
    fireEvent.click(tile("add-app"));
    expect(h.onManageApps).toHaveBeenCalledOnce();
    expect(document.querySelector(".xs-switcher")).toBeNull();
  });

  it("an inline sidebar app opens inside the page through its onInlineApp, a tab app in a new tab", async () => {
    await sidebarApps();
    const h = await handlers();
    const open = vi.fn();
    vi.stubGlobal("open", open);
    render(<XsTopBar />);
    openGrid();
    expect(tile("app:wiki").tagName).toBe("BUTTON");
    fireEvent.click(tile("app:wiki"));
    expect(h.onInlineApp).toHaveBeenCalledWith("wiki", "https://wiki.example.test", "Wiki");
    openGrid();
    fireEvent.click(tile("app:news"));
    expect(open).toHaveBeenCalledWith("https://news.example.test", "_blank", "noopener,noreferrer");
    expect(h.onInlineApp).toHaveBeenCalledOnce();
  });

  it("the app open inside the page is the one marked, and choosing it again closes it", async () => {
    await sidebarApps();
    const h = await handlers({ activeAppId: "wiki" });
    render(<XsTopBar />);
    openGrid();
    expect(tile("app:wiki").getAttribute("aria-current")).toBe("page");
    expect(tile("mail").getAttribute("aria-current")).toBeNull();
    fireEvent.click(tile("app:wiki"));
    expect(h.onCloseInlineApp).toHaveBeenCalledOnce();
    expect(h.onInlineApp).not.toHaveBeenCalled();
  });

  it("leaving for another app closes the one open inside the page", async () => {
    await sidebarApps();
    const h = await handlers({ activeAppId: "wiki" });
    render(<XsTopBar />);
    openGrid();
    fireEvent.click(tile("calendar"));
    expect(h.onCloseInlineApp).toHaveBeenCalledOnce();
  });

  it("without a page's handlers only a tab app is offered (an inline one has nowhere to open)", async () => {
    await sidebarApps();
    render(<XsTopBar />);
    openGrid();
    expect(tiles()).toContain("app:news");
    expect(tiles()).not.toContain("app:wiki");
  });

  it("on Tasks or a plugin page, that tile is the page's app and the bar names it", async () => {
    const pages = await import("@/lib/plugin-sandbox/pages");
    act(() => pages.setPluginPages("kanban", "Kanban", [{ id: "board", title: "Board" }]));
    nav.pathname = "/apps/kanban/board";
    const { container, unmount } = render(<XsTopBar />);
    expect(sect(container)).toBe("Board");
    openGrid();
    expect(tile("plugin:kanban/board").getAttribute("aria-current")).toBe("page");
    expect(tile("mail").getAttribute("aria-current")).toBeNull();
    unmount();
    nav.pathname = "/tasks";
    const second = render(<XsTopBar />);
    expect(sect(second.container)).toBe("Tasks");
  });

  it("with unsaved changes, a tile that leaves asks first and goes once the user lets them go", async () => {
    const { registerLeaveGuard } = await import("@/lib/leave-guard");
    const confirm = vi.fn(async () => true);
    offGuard = registerLeaveGuard({ isDirty: () => true, confirm });
    render(<XsTopBar />);
    openGrid();
    fireEvent.click(tile("tasks"));
    expect(confirm).toHaveBeenCalledOnce();
    // the grid closes; the way out is replayed through the router
    expect(document.querySelector(".xs-switcher")).toBeNull();
    await vi.waitFor(() => expect(nav.push).toHaveBeenCalledWith("/tasks"));
  });

  it("with unsaved changes kept, the page stays", async () => {
    const { registerLeaveGuard } = await import("@/lib/leave-guard");
    const confirm = vi.fn(async () => false);
    offGuard = registerLeaveGuard({ isDirty: () => true, confirm });
    render(<XsTopBar />);
    openGrid();
    fireEvent.click(tile("calendar"));
    await vi.waitFor(() => expect(confirm).toHaveBeenCalledOnce());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(nav.push).not.toHaveBeenCalled();
  });
});
