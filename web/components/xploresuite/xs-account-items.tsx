// SPDX-License-Identifier: AGPL-3.0-only
"use client";
// XploreSuite: the account entries of the suite bar's account menu (components/ui/top-bar.tsx
// accountSection / accountFooter). The bar's avatar is the one account control on every screen, so
// the menu carries what the apps' own account buttons (layout/account-switcher.tsx) offered:
//   All inboxes        the merged inbox, on the terms the mail sidebar's unified section has
//   the other accounts switch to one; its Inbox unread, the default star, "sign in again", and the
//                      server when the account is in trouble or shares its address with another
//   waiting accounts   signed out beside this one after a wipe: sign in again to keep their data
//   Add account, Set as default, Manage accounts, the operator's help links, storage used
//   footer             Sign out of all accounts, when there are several
// Reordering the accounts is in Settings > Accounts (Manage accounts). Under a section mount of the
// Stalwart bundle (/admin, /account) the mail session isn't loaded there: only Manage accounts, as a
// full load into the app.
import * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import { AlertCircle, Check, Cloud, LogOut, Mails, Plus, Settings, Star } from "@/components/icons";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { DropdownMenuItem, DropdownMenuLabel } from "@/components/ui/dropdown-menu";
import { Text } from "@/components/ui/text";
import { HELP_LINK_ICONS, useHelpLinks } from "@/components/layout/help-links";
import { useRouter } from "@/i18n/navigation";
import { useAccountStore, type AccountEntry } from "@/stores/account-store";
import { useAuthStore } from "@/stores/auth-store";
import { useEmailStore } from "@/stores/email-store";
import { usePolicyStore } from "@/stores/policy-store";
import { useSettingsStore } from "@/stores/settings-store";
import { accountAvatarName, accountRowText, accountSharesAddress, getMaxAccounts, sortDefaultFirst } from "@/lib/account-utils";
import { inboxUnread, totalInboxUnread } from "@/lib/account-inbox-unread";
import { onRefusedLoginsChanged, siblingWaits, waitDate } from "@/lib/devices/wipe-state";
import { toUnicodeDomain, toUnicodeEmail } from "@/lib/idn";
import { buildSettingsPath } from "@/lib/deep-links";
import { parkAppCommand, requestAppCommand } from "@/lib/app-commands";
import { leaveWhenAllowed } from "@/lib/leave-guard";
import { UNIFIED_MAILBOX_IDS, type Mailbox } from "@/lib/jmap/types";
import { formatFileSize } from "@/lib/utils";
import { crossMountHrefHere } from "@/lib/xploresuite/suite-href";

const ic = { className: "xs-ic", "aria-hidden": true } as const;

/** Whether the merged inbox can be built: the terms the mail sidebar's unified section uses. */
export function useAllInboxesReachable(): boolean {
  const enableUnifiedMailbox = useSettingsStore((s) => s.enableUnifiedMailbox);
  const unifiedCrossAccount = useSettingsStore((s) => s.unifiedCrossAccount);
  const gate = usePolicyStore((s) => s.isFeatureEnabled("unifiedCrossAccountEnabled"));
  const connected = useAccountStore((s) => s.accounts.filter((a) => a.isConnected).length);
  return enableUnifiedMailbox && unifiedCrossAccount && gate && connected > 1;
}

/** Goes to an app route: the app's router, or a full load from a section mount. */
export function useGo(): (route: string) => void {
  const router = useRouter();
  const locale = useLocale();
  return React.useCallback(
    (route: string) => {
      const href = crossMountHrefHere(route, locale);
      if (href) window.location.assign(href);
      else router.push(route as never);
    },
    [router, locale],
  );
}

/** Whether the page runs in the app itself (not under the bundle's /admin or /account mount). */
export function useInApp(): boolean {
  const locale = useLocale();
  return crossMountHrefHere("/", locale) === null;
}

/** The address an account signs in with, as written (IDN shown in Unicode). */
export function accountAddress(account: AccountEntry | undefined): string {
  return toUnicodeEmail(account?.email || account?.username || "");
}

function serverHost(url: string): string {
  try {
    return toUnicodeDomain(new URL(url).hostname);
  } catch {
    return url;
  }
}

/** The entries under who is signed in. Drawn only while the menu is open. */
export function XsAccountSection() {
  const t = useTranslations("sidebar");
  const tAccounts = useTranslations("settings.account.accounts");
  const tFolders = useTranslations("uxs_folders");
  const tWipe = useTranslations("offlineWipe");
  const tHelp = useTranslations("help_links");
  const go = useGo();
  const inApp = useInApp();

  const accounts = useAccountStore((s) => s.accounts);
  const setDefaultAccount = useAccountStore((s) => s.setDefaultAccount);
  // the loaded session's account (auth store), as the account switcher reads it
  const activeAccountId = useAuthStore((s) => s.activeAccountId);
  const switchAccount = useAuthStore((s) => s.switchAccount);
  const accountMailboxes = useEmailStore((s) => s.accountMailboxes);
  const ownMailboxes = useEmailStore((s) => s.mailboxes);
  const selectedMailbox = useEmailStore((s) => s.selectedMailbox);
  const quota = useEmailStore((s) => s.quota);
  const allInboxesReachable = useAllInboxesReachable();
  const helpLinks = useHelpLinks();
  // an account that signed out by itself beside this one: its data waits
  const [, noteWaitsChanged] = React.useState(0);
  React.useEffect(() => onRefusedLoginsChanged(() => noteWaitsChanged((n) => n + 1)), []);

  const manage = (
    <DropdownMenuItem className="xs-acct-item" data-testid="manage-accounts" onSelect={() => go(buildSettingsPath("account", "browser"))}>
      <Settings {...ic} />
      {tFolders("manage_accounts")}
    </DropdownMenuItem>
  );
  if (!inApp) return manage;

  const activeAccount = accounts.find((a) => a.id === activeAccountId);
  const others = sortDefaultFirst(accounts).filter((a) => a.id !== activeAccountId);
  const waiting = siblingWaits(activeAccountId);
  const several = accounts.length > 1;
  const unreadBy: Record<string, Mailbox[] | undefined> = activeAccountId
    ? { ...accountMailboxes, [activeAccountId]: ownMailboxes }
    : accountMailboxes;
  const connectedIds = accounts.filter((a) => a.isConnected).map((a) => a.id);
  const allUnread = totalInboxUnread(connectedIds, unreadBy);
  const allSelected = selectedMailbox === UNIFIED_MAILBOX_IDS.inbox;

  // mail on screen opens it itself; elsewhere mail opens on it, after an editor with unsaved
  // changes has agreed to be left
  const openAllInboxes = () => {
    if (requestAppCommand("all-inboxes")) return;
    leaveWhenAllowed(() => {
      parkAppCommand("all-inboxes");
      go("/");
    });
  };

  return (
    <>
      {allInboxesReachable ? (
        // the merged inbox on screen: checked as the theme's choice is (bold, a check at the end)
        <DropdownMenuItem
          className="xs-acct-item"
          data-testid="all-inboxes"
          data-state={allSelected ? "checked" : undefined}
          aria-current={allSelected ? "true" : undefined}
          onSelect={openAllInboxes}
        >
          <Mails {...ic} />
          <span className="xs-acct-text">{t("unified_inbox")}</span>
          {allUnread > 0 ? <Badge variant="count">{allUnread > 999 ? "999+" : allUnread}</Badge> : null}
          <Check {...ic} className="xs-ic xs-acct-check" />
        </DropdownMenuItem>
      ) : null}
      {others.map((account) => {
        const text = accountRowText(account, accounts);
        const unread = account.awaitingSignIn ? undefined : inboxUnread(unreadBy[account.id]);
        const showServer = account.hasError || accountSharesAddress(account, accounts);
        return (
          <DropdownMenuItem
            key={account.id}
            className="xs-acct-item"
            data-testid="account-option"
            data-account-id={account.id}
            data-account-email={account.email || account.username}
            onSelect={() => {
              void switchAccount(account.id);
            }}
          >
            <Avatar
              name={accountAvatarName(account, accounts)}
              email={account.email || account.username}
              size="sm"
              disableFavicon
              fallbackColor={account.avatarColor}
            />
            <span className="xs-acct-text">
              <span className="xs-acct-name">
                {toUnicodeEmail(text.title)}
                {account.isDefault && several ? (
                  <>
                    {" "}
                    <Star {...ic} data-size="sm" />
                    <span className="sr-only">{tAccounts("default_badge")}</span>
                  </>
                ) : null}
              </span>
              {text.subtitle ? <span className="xs-acct-mail">{toUnicodeEmail(text.subtitle)}</span> : null}
              {account.awaitingSignIn ? (
                <Text size="xs" tone="primary">
                  {t("sign_in_again")}
                </Text>
              ) : null}
              {showServer ? (
                <Text size="xs" tone={account.hasError ? "bad" : "muted"} data-testid="account-server">
                  {account.hasError ? <AlertCircle {...ic} data-size="sm" /> : null} {serverHost(account.serverUrl)}
                </Text>
              ) : null}
            </span>
            {unread ? <Badge variant="count">{unread > 999 ? "999+" : unread}</Badge> : null}
          </DropdownMenuItem>
        );
      })}
      {waiting.map((wait) => (
        <DropdownMenuItem
          key={wait.account}
          className="xs-acct-item"
          data-testid="account-needs-sign-in"
          onSelect={() => go(`/login?mode=add-account&username=${encodeURIComponent(wait.username)}`)}
        >
          <AlertCircle {...ic} />
          <span className="xs-acct-text">
            <span className="xs-acct-name">{toUnicodeEmail(wait.label)}</span>
            <Text size="xs" tone="default">
              {tWipe("needs_sign_in")}
            </Text>
            <Text size="xs" tone="muted">
              {wait.unsent
                ? tWipe("switcher_waiting", { count: wait.unsent, date: waitDate(wait.until) })
                : tWipe("switcher_kept", { date: waitDate(wait.until) })}
            </Text>
          </span>
        </DropdownMenuItem>
      ))}
      {accounts.length < getMaxAccounts() ? (
        <DropdownMenuItem className="xs-acct-item" data-testid="add-account" onSelect={() => go("/login?mode=add-account")}>
          <Plus {...ic} />
          {t("add_account")}
        </DropdownMenuItem>
      ) : null}
      {activeAccount && !activeAccount.isDefault && several ? (
        <DropdownMenuItem className="xs-acct-item" data-testid="set-default-account" onSelect={() => setDefaultAccount(activeAccount.id)}>
          <Star {...ic} />
          {t("set_as_default")}
        </DropdownMenuItem>
      ) : null}
      {manage}
      {helpLinks.map((link) => {
        const Icon = HELP_LINK_ICONS[link.id];
        return (
          <DropdownMenuItem key={link.id} className="xs-acct-item" asChild>
            <a
              href={link.href}
              target={link.external ? "_blank" : undefined}
              rel={link.external ? "noopener noreferrer" : undefined}
              data-testid={`help-link-${link.id}`}
            >
              <Icon {...ic} />
              {tHelp(link.id)}
              {link.external ? <span className="sr-only"> ({tHelp("new_tab")})</span> : null}
            </a>
          </DropdownMenuItem>
        );
      })}
      {quota && quota.total > 0 ? (
        <DropdownMenuLabel className="xs-acct-label" data-testid="account-storage">
          <Cloud {...ic} data-size="sm" />{" "}
          {t("mv_storage_used", {
            percent: Math.min(100, Math.round((quota.used / quota.total) * 100)),
            total: formatFileSize(quota.total),
          })}
        </DropdownMenuLabel>
      ) : null}
    </>
  );
}

/** After Sign out: signing out of every account, when there are several. */
export function XsAccountFooter() {
  const t = useTranslations("sidebar");
  const several = useAccountStore((s) => s.accounts.length > 1);
  const logoutAll = useAuthStore((s) => s.logoutAll);
  const inApp = useInApp();
  if (!several || !inApp) return null;
  return (
    <DropdownMenuItem className="xs-acct-item" data-tone="danger" data-testid="sign-out-all" onSelect={() => void logoutAll()}>
      <LogOut {...ic} />
      {t("sign_out_all")}
    </DropdownMenuItem>
  );
}
