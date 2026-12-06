// SPDX-License-Identifier: AGPL-3.0-only
"use client";
// TopBar: the one bar across the top of every XploreSuite app (styles/shell.css .xs-top; the mock's
// .top). Menu (collapse) button, logo mark + live wordmark ("Xplore" 600 + "Suite" 400, Sora), the
// section after a divider, the search (an icon button that opens it over the bar when the bar is
// narrow), the app grid (AppSwitcher, Settings included), the light/dark toggle and the account
// menu (name + email, Settings, theme mode, About & licences, Sign out). Colours --xs-c-top-*,
// height --xs-top-h. The mode toggle and the account menu's mode choice go through the one theme
// runtime (theme/theme-runtime.ts setModePreference) unless the consumer handles them.
import * as React from "react";
import { Menu as IconMenu, Search as IconSearch, Sun as IconSun, Moon as IconMoon, Monitor as IconMonitor, Info as IconInfo, LogOut as IconLogOut, Check as IconCheck, ArrowLeft as IconArrowLeft } from "@/components/icons";
import { cn } from "@/lib/cn";
import { withBasePath } from "@/lib/browser-navigation";
import { AvatarFace, avatarInitials } from "./avatar";
import { AppIcon } from "./app-icons";
import { AppSwitcher, type AppSwitcherApp } from "./app-switcher";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger, MenuPanel } from "./dropdown-menu";
import { getThemeState, setModePreference, subscribeTheme, type XsMode, type XsModePreference } from "./theme/theme-runtime";

const ic = { className: "xs-ic", "aria-hidden": true } as const;

export interface TopBarUser {
  name: string;
  email?: string;
  /** A picture (e.g. <Avatar tone="theme" size="top"/>); default: AvatarFace initials in the theme's avatar colours. */
  avatar?: React.ReactNode;
}

export interface TopBarLabels {
  collapse: string;
  expand: string;
  home: string;
  search: string;
  searchPlaceholder: string;
  closeSearch: string;
  apps: string;
  toLight: string;
  toDark: string;
  account: string;
  settings: string;
  theme: string;
  system: string;
  light: string;
  dark: string;
  about: string;
  signOut: string;
}

export const TOP_BAR_LABELS: TopBarLabels = {
  collapse: "Collapse sidebar",
  expand: "Expand sidebar",
  home: "XploreSuite home",
  search: "Search",
  searchPlaceholder: "Search mail",
  closeSearch: "Close search",
  apps: "All apps",
  toLight: "Switch to light mode",
  toDark: "Switch to dark mode",
  account: "Account",
  settings: "Settings",
  theme: "Theme",
  system: "System",
  light: "Light",
  dark: "Dark",
  about: "About & licences",
  signOut: "Sign out",
};

type LinkLike = React.ElementType<React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }>;

export interface TopBarProps extends Omit<React.HTMLAttributes<HTMLElement>, "onSubmit"> {
  /** The current app or section ("Mail"), shown after the divider from 640px. */
  section?: string;
  /** Where the logo leads. */
  homeHref?: string;
  /** Another logo than the mark + wordmark. */
  logo?: React.ReactNode;
  /** The menu button: collapses / expands the app rail and sidebar. Hidden without a handler. */
  onToggleNav?: () => void;
  /** Whether the navigation is expanded now (the button's aria-expanded). */
  navExpanded?: boolean;
  /** The id of what the menu button controls. */
  navControls?: string;
  /** Your own search field (keeps the position); false: no search. Default: our field. */
  search?: React.ReactNode | false;
  /** The default field's value / change / submit. */
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  onSearchSubmit?: (value: string) => void;
  /** Apps in the grid (default: every app, Settings last); false: no grid button. */
  apps?: AppSwitcherApp[] | false;
  /** The page's own additions to the grid, after a rule (AppSwitcherPanel extras). */
  appExtras?: AppSwitcherApp[];
  /** The current app id (marked in the grid). */
  currentApp?: string | null;
  /** A grid tile was chosen (before the grid closes); preventDefault on a link's click keeps it there. */
  onAppNavigate?: (id: string, event: React.MouseEvent<HTMLElement>) => void;
  /** The signed-in user; without it no account menu. */
  user?: TopBarUser;
  /** The global settings page (/<locale>/settings). */
  settingsHref?: string;
  /** Instead of following settingsHref. */
  onOpenSettings?: () => void;
  onAbout?: () => void;
  onSignOut?: () => void;
  /** The account menu's own entries under who is signed in (other accounts to switch to, adding
   *  one ...): DropdownMenu items, ruled off from Settings below them. */
  accountSection?: React.ReactNode;
  /** Items after Sign out (signing out of every account, when there are several). */
  accountFooter?: React.ReactNode;
  /** The mode preference to show (controlled); default: the theme runtime's. */
  modePreference?: XsModePreference;
  /** Instead of the theme runtime. */
  onModeChange?: (preference: XsModePreference) => void;
  /** Hide the light/dark button (the account menu still has the choice). */
  hideModeToggle?: boolean;
  /** Next's Link for the logo, the grid and Settings. */
  linkAs?: LinkLike;
  labels?: Partial<TopBarLabels>;
  /** Extra buttons before the grid (notifications ...). */
  tools?: React.ReactNode;
}

/** The theme runtime's state; the mode shown is the nearest theme scope's (a gallery cell, else <html>). */
function useThemeMode(ref: React.RefObject<HTMLElement | null>, controlled?: XsModePreference) {
  const [state, setState] = React.useState<{ preference: XsModePreference; mode: XsMode }>({ preference: "system", mode: "light" });
  React.useEffect(() => {
    const read = () => {
      const s = getThemeState();
      const scoped = ref.current?.closest("[data-xs-mode]")?.getAttribute("data-xs-mode");
      setState({ preference: s.preference, mode: scoped === "dark" || scoped === "light" ? scoped : s.mode });
    };
    read();
    // a theme scope that switches mode after mount (the gallery, a theme preview) is followed too
    const scope = ref.current?.closest("[data-xs-mode]");
    const mo = scope && typeof MutationObserver !== "undefined" ? new MutationObserver(read) : null;
    if (mo && scope) mo.observe(scope, { attributes: true, attributeFilter: ["data-xs-mode"] });
    const off = subscribeTheme(read);
    return () => {
      off();
      mo?.disconnect();
    };
  }, [ref]);
  if (controlled) return { preference: controlled, mode: controlled === "system" ? state.mode : controlled };
  return state;
}

/** The logo: the XploreSuite mark and the live wordmark. */
export function TopBarBrand({ href = "/", label, linkAs }: { href?: string; label: string; linkAs?: LinkLike }) {
  const Link = (linkAs ?? "a") as LinkLike;
  return (
    <Link href={href} className="xs-top-brand" aria-label={label}>
      <img className="xs-top-mark" src={withBasePath("/branding/xploresuite/mark.svg")} alt="" width={26} height={26} />
      <span className="xs-wm" aria-hidden="true">
        <b>Xplore</b>Suite
      </span>
    </Link>
  );
}

/** The account button's face: a picture, or initials in --xs-c-avatar-bg / -fg (AvatarFace, tone theme). */
export function AccountAvatar({ user, size }: { user: TopBarUser; size?: "lg" }) {
  if (user.avatar) return <>{user.avatar}</>;
  const initials = avatarInitials(user.name, user.email);
  // In the bar the avatar is the account button's picture, like a photo: the button is named
  // "Account: <name>", so the initials are drawn (data-initials, styles/data.css), not written as
  // text that would read as a different label (WCAG 2.5.3, label in name). In the open menu they
  // sit beside the written name and stay text.
  if (size !== "lg") return <AvatarFace tone="theme" size="top" data-initials={initials} aria-hidden="true" />;
  return <AvatarFace tone="theme" size="md" initials={initials} aria-hidden="true" />;
}

interface AccountMenuModel {
  user: TopBarUser;
  labels: TopBarLabels;
  preference: XsModePreference;
  settingsHref?: string;
}

/**
 * The account menu drawn statically (the library MenuPanel, the open state) for the gallery and for
 * screenshots; the TopBar itself opens the same content in a DropdownMenu.
 */
export function AccountMenuPanel({ user, labels = TOP_BAR_LABELS, preference = "system", settingsHref = "/settings", className }: Partial<AccountMenuModel> & { user: TopBarUser; className?: string }) {
  const modes: [XsModePreference, string, React.ReactNode][] = [
    ["system", labels.system, <IconMonitor key="s" {...ic} data-size="sm" />],
    ["light", labels.light, <IconSun key="l" {...ic} data-size="sm" />],
    ["dark", labels.dark, <IconMoon key="d" {...ic} data-size="sm" />],
  ];
  return (
    <MenuPanel label={labels.account} className={cn("xs-acct", className)}>
      <div className="xs-acct-who">
        <AccountAvatar user={user} size="lg" />
        <span>
          <span className="xs-acct-name">{user.name}</span>
          {user.email ? <span className="xs-acct-mail">{user.email}</span> : null}
        </span>
      </div>
      <hr className="xs-acct-sep" />
      <a role="menuitem" className="xs-acct-item" href={settingsHref}>
        <AppIcon app="settings" />
        {labels.settings}
      </a>
      <div className="xs-acct-label" id="xs-acct-theme-static">{labels.theme}</div>
      <div className="xs-acct-modes" role="group" aria-labelledby="xs-acct-theme-static">
        {modes.map(([p, name, icon]) => (
          <div key={p} role="menuitemradio" aria-checked={preference === p} className="xs-acct-item">
            {icon}
            {name}
          </div>
        ))}
      </div>
      <hr className="xs-acct-sep" />
      <div role="menuitem" className="xs-acct-item">
        <IconInfo {...ic} />
        {labels.about}
      </div>
      <div role="menuitem" className="xs-acct-item" data-tone="danger">
        <IconLogOut {...ic} />
        {labels.signOut}
      </div>
    </MenuPanel>
  );
}

export const TopBar = React.forwardRef<HTMLElement, TopBarProps>(function TopBar(
  {
    section,
    homeHref = "/",
    logo,
    onToggleNav,
    navExpanded = true,
    navControls,
    search,
    searchValue,
    onSearchChange,
    onSearchSubmit,
    apps,
    appExtras,
    onAppNavigate,
    currentApp,
    user,
    settingsHref = "/settings",
    onOpenSettings,
    onAbout,
    onSignOut,
    accountSection,
    accountFooter,
    modePreference,
    onModeChange,
    hideModeToggle,
    linkAs,
    labels: labelsIn,
    tools,
    className,
    ...rest
  },
  fwd,
) {
  const L = { ...TOP_BAR_LABELS, ...labelsIn };
  const own = React.useRef<HTMLElement | null>(null);
  const setRef = React.useCallback(
    (el: HTMLElement | null) => {
      own.current = el;
      if (typeof fwd === "function") fwd(el);
      else if (fwd) fwd.current = el;
    },
    [fwd],
  );
  const { preference, mode } = useThemeMode(own, modePreference);
  const choose = (p: XsModePreference) => (onModeChange ? onModeChange(p) : setModePreference(p));
  const Link = (linkAs ?? "a") as LinkLike;

  // search: our field, or the consumer's; on a narrow bar an icon button opens it over the bar
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [q, setQ] = React.useState("");
  const value = searchValue ?? q;
  const inputRef = React.useRef<HTMLInputElement>(null);
  const searchBtnRef = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    if (searchOpen) inputRef.current?.focus();
  }, [searchOpen]);
  const closeSearch = () => {
    setSearchOpen(false);
    searchBtnRef.current?.focus();
  };

  const field =
    search === false ? null : search !== undefined ? (
      <div className="xs-top-search-slot">{search}</div>
    ) : (
      <form
        role="search"
        className="xs-top-search"
        onSubmit={(e) => {
          e.preventDefault();
          onSearchSubmit?.(value);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape" && searchOpen) {
            e.preventDefault();
            closeSearch();
          }
        }}
      >
        {searchOpen ? (
          <button type="button" className="xs-icon-btn" data-size="sm" aria-label={L.closeSearch} title={L.closeSearch} onClick={closeSearch}>
            <IconArrowLeft {...ic} data-flip-rtl="" />
          </button>
        ) : (
          <IconSearch {...ic} />
        )}
        <input
          ref={inputRef}
          type="search"
          value={value}
          placeholder={L.searchPlaceholder}
          aria-label={L.searchPlaceholder}
          onChange={(e) => {
            if (searchValue === undefined) setQ(e.target.value);
            onSearchChange?.(e.target.value);
          }}
        />
      </form>
    );

  const settingsItem = onOpenSettings ? (
    <DropdownMenuItem className="xs-acct-item" onSelect={onOpenSettings}>
      <AppIcon app="settings" />
      {L.settings}
    </DropdownMenuItem>
  ) : (
    <DropdownMenuItem className="xs-acct-item" asChild>
      <Link href={settingsHref}>
        <AppIcon app="settings" />
        {L.settings}
      </Link>
    </DropdownMenuItem>
  );

  return (
    <header ref={setRef} className={cn("xs-top", className)} data-search-open={searchOpen ? "" : undefined} {...rest}>
      {onToggleNav ? (
        <button
          type="button"
          className="xs-icon-btn"
          aria-label={navExpanded ? L.collapse : L.expand}
          title={navExpanded ? L.collapse : L.expand}
          aria-expanded={navExpanded}
          aria-controls={navControls}
          onClick={onToggleNav}
        >
          <IconMenu {...ic} />
        </button>
      ) : null}
      {logo ?? <TopBarBrand href={homeHref} label={L.home} linkAs={linkAs} />}
      <span className="xs-top-sect">{section}</span>
      {field}
      {field ? (
        <button ref={searchBtnRef} type="button" className="xs-icon-btn xs-top-search-btn" aria-label={L.search} title={L.search} aria-expanded={searchOpen} onClick={() => setSearchOpen(true)}>
          <IconSearch {...ic} />
        </button>
      ) : (
        <span className="xs-top-spacer" />
      )}
      <div className="xs-top-tools">
        {tools}
        {apps !== false ? (
          <AppSwitcher
            apps={apps || undefined}
            extras={appExtras}
            current={currentApp}
            linkAs={linkAs}
            onNavigate={onAppNavigate}
            onAbout={onAbout}
            aboutLabel={L.about}
            label={L.apps}
          >
            <button type="button" className="xs-icon-btn" aria-label={L.apps} title={L.apps} aria-haspopup="dialog">
              <AppIcon app="grid" />
            </button>
          </AppSwitcher>
        ) : null}
        {hideModeToggle ? null : (
          <button
            type="button"
            className="xs-icon-btn"
            data-optional=""
            aria-label={mode === "dark" ? L.toLight : L.toDark}
            title={mode === "dark" ? L.toLight : L.toDark}
            onClick={() => choose(mode === "dark" ? "light" : "dark")}
          >
            {mode === "dark" ? <IconMoon {...ic} /> : <IconSun {...ic} />}
          </button>
        )}
        {user ? (
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <button type="button" className="xs-top-av" aria-label={`${L.account}: ${user.name}`} title={user.email ? `${user.name} (${user.email})` : user.name}>
                <AccountAvatar user={user} />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              sideOffset={6}
              className="xs-acct"
              aria-label={L.account}
              // a press on the account button is the button's (open/close), not a press outside: a click
              // that reopens the menu while it is still closing (Escape, then a quick click) is not undone
              onPointerDownOutside={(e) => {
                if ((e.target as Element | null)?.closest?.(".xs-top-av")) e.preventDefault();
              }}
            >
              <DropdownMenuLabel className="xs-acct-who">
                <AccountAvatar user={user} size="lg" />
                <span>
                  <span className="xs-acct-name">{user.name}</span>
                  {user.email ? <span className="xs-acct-mail">{user.email}</span> : null}
                </span>
              </DropdownMenuLabel>
              <DropdownMenuSeparator className="xs-acct-sep" />
              {accountSection ? (
                <>
                  {accountSection}
                  <DropdownMenuSeparator className="xs-acct-sep" />
                </>
              ) : null}
              {settingsItem}
              <DropdownMenuLabel className="xs-acct-label">{L.theme}</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={preference} onValueChange={(v) => choose(v as XsModePreference)}>
                {(
                  [
                    ["system", L.system, IconMonitor],
                    ["light", L.light, IconSun],
                    ["dark", L.dark, IconMoon],
                  ] as const
                ).map(([p, name, Icon]) => (
                  <DropdownMenuRadioItem key={p} value={p} className="xs-acct-item ps-2.5" onSelect={(e) => e.preventDefault()}>
                    <Icon {...ic} />
                    {name}
                    <IconCheck {...ic} data-size="sm" className="xs-ic xs-acct-check" />
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
              <DropdownMenuSeparator className="xs-acct-sep" />
              {onAbout ? (
                <DropdownMenuItem className="xs-acct-item" onSelect={onAbout}>
                  <IconInfo {...ic} />
                  {L.about}
                </DropdownMenuItem>
              ) : null}
              {onSignOut ? (
                <DropdownMenuItem className="xs-acct-item" data-tone="danger" onSelect={onSignOut}>
                  <IconLogOut {...ic} />
                  {L.signOut}
                </DropdownMenuItem>
              ) : null}
              {accountFooter}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
    </header>
  );
});
