// The suite bar's account entries (xs-account-items.tsx): everything the apps' own account buttons
// (layout/account-switcher.tsx) offered, now in the bar's one account menu.
import React from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/locales/en/common.json";
import type { AccountEntry } from "@/stores/account-store";

const auth = vi.hoisted(() => ({
  state: {
    activeAccountId: "a1" as string | null,
    switchAccount: vi.fn(async (_id: string) => {}),
    logoutAll: vi.fn(async () => {}),
  },
}));
const router = vi.hoisted(() => ({ push: vi.fn() }));
const mount = vi.hoisted(() => ({ cross: null as string | null }));
const commands = vi.hoisted(() => ({ handled: false, request: vi.fn(), park: vi.fn() }));
const waits = vi.hoisted(() => ({
  list: [] as Array<{ account: string; label: string; username: string; unsent: number; until: number }>,
}));
const config = vi.hoisted(() => ({ helpUrl: "" }));

function lookup(path: string, values?: Record<string, unknown>): string {
  const v = path.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], en);
  if (typeof v !== "string") throw new Error(`missing en key ${path}`);
  return v.replace(/\{(\w+)\}/g, (_, k: string) => String(values?.[k] ?? `{${k}}`));
}

vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: (ns?: string) => (key: string, values?: Record<string, unknown>) => lookup(ns ? `${ns}.${key}` : key, values),
}));
vi.mock("@/i18n/navigation", () => ({ useRouter: () => router }));
vi.mock("@/stores/auth-store", () => ({
  useAuthStore: (sel: (s: typeof auth.state) => unknown) => sel(auth.state),
}));
vi.mock("@/lib/xploresuite/suite-href", () => ({
  crossMountHrefHere: (route: string) => (mount.cross === null ? null : `${mount.cross}/en${route}`),
}));
vi.mock("@/lib/app-commands", () => ({
  requestAppCommand: (c: string) => {
    commands.request(c);
    return commands.handled;
  },
  parkAppCommand: (c: string) => commands.park(c),
}));
vi.mock("@/lib/devices/wipe-state", () => ({
  siblingWaits: () => waits.list,
  onRefusedLoginsChanged: () => () => {},
  waitDate: () => "12 Dec",
}));
vi.mock("@/hooks/use-config", () => ({ useConfig: () => ({ helpUrl: config.helpUrl }) }));
vi.mock("@/components/ui/avatar", () => ({ Avatar: ({ name }: { name?: string }) => <span data-avatar={name} /> }));

import { useAccountStore } from "@/stores/account-store";
import { useEmailStore } from "@/stores/email-store";
import { useSettingsStore } from "@/stores/settings-store";
import { usePolicyStore } from "@/stores/policy-store";
import { DEFAULT_POLICY } from "@/lib/admin/types";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { UNIFIED_MAILBOX_IDS } from "@/lib/jmap/types";
import { getMaxAccounts } from "@/lib/account-utils";
import { XsAccountFooter, XsAccountSection } from "../xs-account-items";

function account(id: string, over: Partial<AccountEntry> = {}): AccountEntry {
  return {
    id,
    label: `${id}@example.test`,
    serverUrl: "https://mail.example.test",
    username: `${id}@example.test`,
    authMode: "basic",
    cookieSlot: 0,
    rememberMe: true,
    displayName: id.toUpperCase(),
    email: `${id}@example.test`,
    avatarColor: "#336699",
    lastLoginAt: 0,
    isConnected: true,
    hasError: false,
    isDefault: false,
    ...over,
  } as AccountEntry;
}

function inbox(unread: number) {
  return [{ id: `inbox-${unread}`, role: "inbox", unreadEmails: unread }] as never;
}

function Menu({ children }: { children: React.ReactNode }) {
  return (
    <DropdownMenu open modal={false}>
      <DropdownMenuTrigger>open</DropdownMenuTrigger>
      <DropdownMenuContent>{children}</DropdownMenuContent>
    </DropdownMenu>
  );
}

const assign = vi.fn();

beforeEach(() => {
  auth.state.activeAccountId = "a1";
  auth.state.switchAccount.mockClear();
  auth.state.logoutAll.mockClear();
  router.push.mockClear();
  mount.cross = null;
  commands.handled = false;
  commands.request.mockClear();
  commands.park.mockClear();
  waits.list = [];
  config.helpUrl = "";
  assign.mockClear();
  vi.stubGlobal("location", { ...window.location, assign });
  useAccountStore.setState({ accounts: [account("a1", { isDefault: true })], activeAccountId: "a1" });
  useEmailStore.setState({ accountMailboxes: {}, mailboxes: [], selectedMailbox: "inbox", quota: null } as never);
  useSettingsStore.setState({ enableUnifiedMailbox: true, unifiedCrossAccount: true } as never);
  allowUnified(true);
});

function allowUnified(on: boolean) {
  usePolicyStore.setState({ policy: { ...DEFAULT_POLICY, features: { ...DEFAULT_POLICY.features, unifiedCrossAccountEnabled: on } } });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("XsAccountSection", () => {
  it("one account: Add account and Manage accounts, no rows to switch to, no All inboxes", () => {
    render(<Menu><XsAccountSection /></Menu>);
    expect(screen.queryAllByTestId("account-option")).toHaveLength(0);
    expect(screen.queryByTestId("all-inboxes")).toBeNull();
    expect(screen.queryByTestId("set-default-account")).toBeNull();
    fireEvent.click(screen.getByTestId("add-account"));
    expect(router.push).toHaveBeenCalledWith("/login?mode=add-account");
    fireEvent.click(screen.getByTestId("manage-accounts"));
    expect(router.push).toHaveBeenLastCalledWith(expect.stringContaining("/settings"));
  });

  it("several accounts: the others listed (default first) with their Inbox unread; picking one switches to it", async () => {
    useAccountStore.setState({
      accounts: [account("a1"), account("b2"), account("c3", { isDefault: true })],
      activeAccountId: "a1",
    });
    useEmailStore.setState({ accountMailboxes: { b2: inbox(4), c3: inbox(0) }, mailboxes: inbox(2) } as never);
    render(<Menu><XsAccountSection /></Menu>);
    const rows = screen.getAllByTestId("account-option");
    expect(rows.map((r) => r.getAttribute("data-account-id"))).toEqual(["c3", "b2"]);
    expect(within(rows[1]).getByText("4")).toBeTruthy();
    // the default star, named for screen readers
    expect(within(rows[0]).getByText(lookup("settings.account.accounts.default_badge"))).toBeTruthy();
    await act(async () => {
      fireEvent.click(rows[1]);
    });
    expect(auth.state.switchAccount).toHaveBeenCalledWith("b2");
  });

  it("an account that must sign in again says so and shows no unread; one in trouble shows its server", () => {
    useAccountStore.setState({
      accounts: [account("a1", { isDefault: true }), account("b2", { awaitingSignIn: true }), account("c3", { hasError: true, serverUrl: "https://broken.example.test" })],
      activeAccountId: "a1",
    });
    useEmailStore.setState({ accountMailboxes: { b2: inbox(9) } } as never);
    render(<Menu><XsAccountSection /></Menu>);
    const [b2, c3] = screen.getAllByTestId("account-option");
    expect(within(b2).getByText(lookup("sidebar.sign_in_again"))).toBeTruthy();
    expect(within(b2).queryByText("9")).toBeNull();
    expect(within(c3).getByTestId("account-server").textContent).toContain("broken.example.test");
    expect(within(b2).queryByTestId("account-server")).toBeNull();
  });

  it("two accounts on the same address show their servers", () => {
    useAccountStore.setState({
      accounts: [account("a1", { isDefault: true }), account("b2", { email: "a1@example.test", serverUrl: "https://other.example.test" })],
      activeAccountId: "a1",
    });
    render(<Menu><XsAccountSection /></Menu>);
    expect(screen.getByTestId("account-server").textContent).toContain("other.example.test");
  });

  it("accounts waiting for sign-in after a wipe: a row that signs in to keep their data", () => {
    waits.list = [{ account: "w9", label: "wiped@example.test", username: "wiped@example.test", unsent: 2, until: 0 }];
    render(<Menu><XsAccountSection /></Menu>);
    const row = screen.getByTestId("account-needs-sign-in");
    expect(row.textContent).toContain("wiped@example.test");
    expect(row.textContent).toContain(lookup("offlineWipe.needs_sign_in"));
    fireEvent.click(row);
    expect(router.push).toHaveBeenCalledWith("/login?mode=add-account&username=wiped%40example.test");
  });

  it("All inboxes: only when the merged inbox can be built; asks mail to open it, or opens mail on it", () => {
    useAccountStore.setState({ accounts: [account("a1", { isDefault: true }), account("b2")], activeAccountId: "a1" });
    useEmailStore.setState({ accountMailboxes: { b2: inbox(3) }, mailboxes: inbox(1) } as never);
    const { unmount } = render(<Menu><XsAccountSection /></Menu>);
    const item = screen.getByTestId("all-inboxes");
    expect(item.textContent).toContain(lookup("sidebar.unified_inbox"));
    expect(item.textContent).toContain("4");
    expect(item.getAttribute("aria-current")).toBeNull();
    fireEvent.click(item);
    expect(commands.request).toHaveBeenCalledWith("all-inboxes");
    expect(commands.park).toHaveBeenCalledWith("all-inboxes");
    expect(router.push).toHaveBeenCalledWith("/");
    unmount();

    // mail on screen takes the command itself; the merged inbox is marked when it is the one shown
    commands.handled = true;
    router.push.mockClear();
    useEmailStore.setState({ selectedMailbox: UNIFIED_MAILBOX_IDS.inbox } as never);
    render(<Menu><XsAccountSection /></Menu>);
    const shown = screen.getByTestId("all-inboxes");
    expect(shown.getAttribute("aria-current")).toBe("true");
    fireEvent.click(shown);
    expect(router.push).not.toHaveBeenCalled();
  });

  it("All inboxes from outside mail asks an editor with unsaved changes first", async () => {
    const { registerLeaveGuard } = await import("@/lib/leave-guard");
    const confirm = vi.fn(async () => true);
    const unregister = registerLeaveGuard({ isDirty: () => true, confirm });
    try {
      useAccountStore.setState({ accounts: [account("a1", { isDefault: true }), account("b2")], activeAccountId: "a1" });
      render(<Menu><XsAccountSection /></Menu>);
      fireEvent.click(screen.getByTestId("all-inboxes"));
      expect(confirm).toHaveBeenCalledOnce();
      expect(router.push).not.toHaveBeenCalled();
      await waitFor(() => expect(router.push).toHaveBeenCalledWith("/"));
      expect(commands.park).toHaveBeenCalledWith("all-inboxes");
    } finally {
      unregister();
    }
  });

  it("All inboxes stays out when the policy forbids it or one account is connected", () => {
    useAccountStore.setState({ accounts: [account("a1", { isDefault: true }), account("b2", { isConnected: false })], activeAccountId: "a1" });
    const { unmount } = render(<Menu><XsAccountSection /></Menu>);
    expect(screen.queryByTestId("all-inboxes")).toBeNull();
    unmount();
    allowUnified(false);
    useAccountStore.setState({ accounts: [account("a1", { isDefault: true }), account("b2")], activeAccountId: "a1" });
    render(<Menu><XsAccountSection /></Menu>);
    expect(screen.queryByTestId("all-inboxes")).toBeNull();
  });

  it("Set as default: for the account on screen when it is not the default", () => {
    useAccountStore.setState({ accounts: [account("a1"), account("b2", { isDefault: true })], activeAccountId: "a1" });
    const setDefault = vi.spyOn(useAccountStore.getState(), "setDefaultAccount");
    useAccountStore.setState({ setDefaultAccount: setDefault } as never);
    render(<Menu><XsAccountSection /></Menu>);
    fireEvent.click(screen.getByTestId("set-default-account"));
    expect(setDefault).toHaveBeenCalledWith("a1");
  });

  it("no Add account at the account limit", () => {
    useAccountStore.setState({
      accounts: Array.from({ length: getMaxAccounts() }, (_, i) => account(`x${i}`, { isDefault: i === 0 })),
      activeAccountId: "x0",
    });
    auth.state.activeAccountId = "x0";
    render(<Menu><XsAccountSection /></Menu>);
    expect(screen.queryByTestId("add-account")).toBeNull();
  });

  it("the operator's help links and the storage in use", () => {
    config.helpUrl = "https://help.example.test";
    useEmailStore.setState({ quota: { used: 250, total: 1000 } } as never);
    render(<Menu><XsAccountSection /></Menu>);
    const link = screen.getByTestId("help-link-help");
    expect(link.getAttribute("href")).toBe("https://help.example.test");
    expect(link.getAttribute("role")).toBe("menuitem");
    expect(screen.getByTestId("account-storage").textContent).toContain("25%");
  });

  it("under a section mount (/admin, /account): only Manage accounts, as a full load into the app", () => {
    mount.cross = "/webmail";
    useAccountStore.setState({ accounts: [account("a1", { isDefault: true }), account("b2")], activeAccountId: "a1" });
    render(<Menu><XsAccountSection /></Menu>);
    expect(screen.queryAllByTestId("account-option")).toHaveLength(0);
    expect(screen.queryByTestId("add-account")).toBeNull();
    fireEvent.click(screen.getByTestId("manage-accounts"));
    expect(assign).toHaveBeenCalledWith(expect.stringMatching(/^\/webmail\/en\/settings/));
    expect(router.push).not.toHaveBeenCalled();
  });
});

describe("XsAccountFooter", () => {
  it("several accounts: Sign out of all accounts", async () => {
    useAccountStore.setState({ accounts: [account("a1", { isDefault: true }), account("b2")], activeAccountId: "a1" });
    render(<Menu><XsAccountFooter /></Menu>);
    await act(async () => {
      fireEvent.click(screen.getByTestId("sign-out-all"));
    });
    expect(auth.state.logoutAll).toHaveBeenCalled();
  });

  it("one account: nothing (the bar's Sign out is enough)", () => {
    render(<Menu><XsAccountFooter /></Menu>);
    expect(screen.queryByTestId("sign-out-all")).toBeNull();
  });
});
