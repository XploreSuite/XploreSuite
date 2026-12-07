#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
//
// Photographs of the REAL running screens (our code, real data from dev instance A) for comparison
// with the design mock. Run from web/ on a build machine (it starts Chromium and a dev server).
//
// Environment (all optional):
//   XS_RUN           a slot wrapper the run re-executes itself under as `$XS_RUN test node ...` (for a
//                    shared machine where heavy jobs wait for a free slot). Unset: ~/bin/xs-run, else
//                    xs-run on PATH, when the host has one; none found: runs directly. XS_RUN=none
//                    turns the wrapper off.
//   XS_CREDENTIALS   the env file with the test accounts (RAHUL_EMAIL, RAHUL_PASSWORD, ...); default
//                    run/credentials.env at the repository root (git-ignored).
//   XS_UI_MOCK_FILE  the design mock page for pair-real (or --mock-file); default
//                    brand/style-options/index.html, as ui-shots.mjs.
//
// Two ways to run our code, pick whichever works:
//   dev server (default, --base=http://127.0.0.1:3078): next dev from this tree, JMAP_SERVER_URL =
//     instance A; start it, or leave it be when it already answers: XS_NEXT_DIST_DIR=.next/real
//     JMAP_SERVER_URL=http://localhost:8080 npx next dev --turbopack -p 3078 -H 127.0.0.1
//     Its first compile of each route is slow on a loaded server.
//   Lite bundle (--bundle=<zip or unpacked Stalwart-target export>): nothing compiles.
//     --server=e2e (default, for comparisons): the e2e emulator (web/e2e/support/xs-stalwart.mjs on a
//       free 127.0.0.1 port, or --e2e-port, refused when taken; it ends with the run) seeded per run, in memory, with the mock's sample mail
//       (web/e2e/support/mock-mailbox.ts: the mock's senders, subjects and times, a 4-message
//       conversation, attachments, an invitation, a parcel notice, unread/flagged/tagged rows).
//     --server=a: a quick live check on instance A (http://localhost:8080/webmail/, its OAuth
//       sign-in, its test accounts and their few seed messages); the app's own files below /webmail,
//       /admin and /account come from the bundle by request interception; A is not changed.
//   Screen paths are the same in both (the bundle's are below /webmail).
// On a shared machine with an xs-run wrapper every run puts itself in that wrapper's test slot (which
// waits for a free slot) unless it already runs inside one.
//
//   one screen:     node scripts/ui-real-shots.mjs --screen=mail-list --theme=calm-indigo --mode=light \
//                        --out=shots/real/mail-list-ci-l.png [--width=1440 --height=900] \
//                        [--clip=<css selector> | --clip=pane] [--pad=0] [--scale=1] [--trace=<zip>]
//   any page:       node scripts/ui-real-shots.mjs --url=/settings/appearance --wait="[data-testid=xs-theme-picker]" ...
//   mock vs real:   node scripts/ui-real-shots.mjs pair-real --screen=mail-list --theme=calm-indigo --mode=dark \
//                        --mock-selector=.list --clip=pane --out=shots/real/pair-list-ci-d.png
//                   (mock crop on the left via ui-shots.mjs mock, real screen on the right, labelled MOCK /
//                   REAL; the two halves are kept beside it as <out>.mock.png and <out>.real.png.
//                   --mock-selector is a CSS selector inside the mock (.list, .read, .side, .rail,
//                   .top); none = the whole mock.)
//   screen names:   node scripts/ui-real-shots.mjs --list
//   opt-in extras (e2e only, named in the caption): --tag-chips=on (the app's tag-chips list setting);
//                   --light-paper=on (the app's "always light email" setting: the composer's light paper in a dark theme);
//                   --suite-apps=on (the emulator's --suite-apps: the session offers calendars, contacts
//                   and files, so the rail and the app grid list Calendar, Contacts and Files, and
//                   Docs, Sheets and Slides when the bundle has the office editor; the apps are empty);
//                   --suite-apps=seeded (the same, with a week of calendar events and tasks around the run's
//                   clock, web/e2e/support/mock-calendar.ts; the calendar screens turn it on themselves);
//                   --org-policy=demo (the external-sender label/warning and a Confidential
//                   classification label in the deployment's policy file); --list-settings=default
//                   (the app's default list settings instead of the mock's)
//   flows:          --flow=external-send in place of --screen (with --org-policy=demo): compose to an
//                   outside address, Send, and the confirm it raises; pair it with the mock's dialog:
//                   --mock-selector=.dlg --mock-open=dialog --clip=pane (FLOWS below)
//
// Screens: mail-list, mail-reader, mail-conversation, mail-compose, mail-sidebar (SCREENS below; a new
// screen is one entry: path, the selector that says it has settled, its pane, optional steps).
// Calendar screens (real-only: the mock has no calendar, so `shot`, not pair-real; the e2e clock fixed
// at 2026-12-05 11:30 IST unless --date says otherwise): calendar-week,
// calendar-day, calendar-month, calendar-agenda, calendar-event-popover (the invitation's card, with
// its attendees and reply buttons), calendar-event-modal (an event opened for editing), tasks-list.
// On the e2e emulator they use the seeded calendar (--suite-apps=seeded, on by themselves); on
// instance A they open on the account's own calendar, today.
// Contacts screens (real-only too: the mock has no contacts screen; on the e2e emulator the seeded
// address books, groups, duplicate pair and directory of web/e2e/support/mock-contacts.ts):
// contacts-list, contact-detail (Priya Menon, with her photo), contact-form (Rajesh Pillai, edited),
// group-detail (Kitchen team), contacts-duplicates (the Rajesh Pillai pair), contacts-directory, and
// at phone width (390x844, unless --width/--height say otherwise) contacts-phone-list and
// contacts-phone-detail.
// Files screens (real-only: the mock has no files screen; on the e2e emulator the seeded folders and
// files of web/e2e/support/mock-files.ts): files-list and files-grid (the root, in each layout),
// files-details (Menus, Tasting menu.pdf picked, the details panel open), files-preview-image (Fish
// moilee.png), files-preview-pdf (Tasting menu.pdf), files-preview-eml (the saved quote), files-picker
// (Mail's composer, Attach > Attach from Files), and at phone width files-phone-list and
// files-phone-preview (Fish moilee.png). files-office-unavailable: an office document opened on a server
// without the office editor (the e2e bundle has none): the no-preview card's "Office editing isn't
// available" line with Download.
// Restore screens (real-only: the states the layout-clash sweep's restores changed; each note says
// what to look at): mail-compose-templates and settings-templates (the template search fields),
// contact-form-address (Rajesh Pillai's address card: its remove X and Street field),
// contacts-merge (the Rajesh Pillai pair's merge preview), filters-rule-editor-phone (390x844) and
// filters-rule-editor-narrow (700x900, a mouse) (the rule editor's value and forward fields; on the
// e2e emulator over its seeded Sieve stub),
// mail-reader-skeleton (a message whose body is held back), mail-reader-offline (a message opened
// offline: the CloudOff pane), contacts-loading (the contact list's loading rows, the cards held
// back), mail-compose-image and mail-compose-image-selected (a pasted picture's Add description and
// ALT buttons), mail-transfer-chip (an import running in the background, its upload held back),
// mail-import-files (the import dialog with a file chosen), option-rows-phone (Settings > Language &
// region > Time zone open at 390x844 on a touch screen), search-picker-desktop (the same list open at
// 1440x900 with a mouse, its search focused) and calendar-sidebar-row (a calendar row
// hovered, its menu button). "Held back": the screen's own page.route leaves those calls unanswered.
// Settings screens (real-only: the mock has no settings screen; before/after shots of the settings
// phase): settings-<page> for each page of the nav at 1440 wide (account, appearance, language,
// notifications, security, message-list, reading, composing, organize, filters, vacation, recovery,
// calendar, contacts, files, office, privacy, sharing, accessibility, offline, addons, backup,
// troubleshooting, about), settings-nav-phone and settings-appearance-phone (390x844); each grows
// the window to the page's whole height.
// A screen with its own window (viewport) is a touch screen (hasTouch: a coarse pointer) unless it
// says touch: false.
// --clip=pane crops to the screen's pane (the part the mock's matching element shows).
//
// Theme and mode, the product's way: before the first load, the theme runtime's keys in
// localStorage ('xs-style' = theme id, 'xs-theme' = light|dark). The theme and the light/dark mode
// follow the account (stores/xs-theme-store, lib/xploresuite/color-mode), so after sign-in the
// account's own pick can win; then the theme is picked as a user does (Settings > Appearance) and
// the account's theme is put back at the end. The mode is always put back to "system" at the end
// (scripts/account-mode.cjs, as scripts/theme-screens.cjs does), so no run leaves the account dark.
//
// Signs in as a test account of instance A (--user=rahul|anita|admin, default rahul; passwords from
// XS_CREDENTIALS, default run/credentials.env; never printed). 127.0.0.1/localhost only.
import { chromium } from "playwright";
import { execFileSync, spawn } from "node:child_process";
import { createServer } from "node:net";
import { homedir } from "node:os";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { delimiter, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { restoreSystemMode } = require(join(here, "..", "..", "scripts", "account-mode.cjs"));

// Into the server's test slot first (xs-run waits for a free one); the inner run is marked.
function findXsRun() {
  if (process.env.XS_RUN) return process.env.XS_RUN === "none" ? "" : process.env.XS_RUN;
  const home = join(homedir(), "bin", "xs-run");
  if (existsSync(home)) return home;
  for (const dir of (process.env.PATH || "").split(delimiter)) {
    if (dir && existsSync(join(dir, "xs-run"))) return join(dir, "xs-run");
  }
  return "";
}
const XS_RUN = findXsRun();
// The inner run gets its own process group, so a stop of this run (Ctrl-C, `timeout`) stops all of
// it: xs-run, the browser and the e2e emulator.
if (!process.env.XS_REAL_SHOTS_IN_SLOT && XS_RUN && existsSync(XS_RUN)) {
  const inner = spawn(XS_RUN, ["test", process.execPath, ...process.argv.slice(1)], {
    stdio: "inherit", detached: true, env: { ...process.env, XS_REAL_SHOTS_IN_SLOT: "1" },
  });
  for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) {
    process.on(sig, () => {
      try { process.kill(-inner.pid, sig); } catch { /* already gone */ }
      setTimeout(() => { try { process.kill(-inner.pid, "SIGKILL"); } catch { /* gone */ } process.exit(1); }, 5000).unref();
    });
  }
  inner.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
  await new Promise(() => {}); // until the inner run exits
}

const argv = process.argv.slice(2);
const cmd = argv[0] && !argv[0].startsWith("--") ? argv.shift() : "shot";
const args = Object.fromEntries(
  argv.map((a) => {
    const m = a.match(/^--([^=]+)(?:=(.*))?$/);
    return m ? [m[1], m[2] ?? "1"] : [a, "1"];
  }),
);
// Where the app runs (see the header): the dev server (default), or a Lite bundle (--bundle=<zip>)
// on instance A's own origin (--server=a, default) or on the e2e emulator (--server=e2e).
const BUNDLE = args.bundle ? resolve(args.bundle) : null;
const SERVER = BUNDLE ? (args.server || "e2e") : "dev";
const A_ORIGIN = `http://localhost:${process.env.XS_DEV_HTTP_PORT || 8080}`;
/** A free port on 127.0.0.1 (the system picks it), or the asked one if nothing listens there. */
function portFree(port) {
  return new Promise((ok) => {
    const srv = createServer();
    srv.once("error", () => ok(null));
    srv.listen(port, "127.0.0.1", () => { const p = srv.address().port; srv.close(() => ok(p)); });
  });
}
const E2E_PORT = SERVER !== "e2e" ? 0
  : args["e2e-port"]
    ? ((await portFree(Number(args["e2e-port"]))) ?? fail(`port ${args["e2e-port"]} is in use (an emulator left by another run?); leave out --e2e-port to use a free one`))
    : await portFree(0);
const BASE = SERVER === "a" ? A_ORIGIN : SERVER === "e2e" ? `http://127.0.0.1:${E2E_PORT}` : (args.base || "http://127.0.0.1:3078");
/** The app's mount: the bundle is served below /webmail (as Stalwart does); the dev server at the root. */
const MOUNT = BUNDLE ? "/webmail" : "";
if (BUNDLE && !["a", "e2e"].includes(SERVER)) fail(`--server is e2e (default) or a (instance A)`);
const THEMES = ["calm-indigo", "crisp-grid", "friendly-rounded", "bold-navy", "paper-ink"];
const THEME_NAMES = { "calm-indigo": "Calm Indigo", "crisp-grid": "Crisp Grid", "friendly-rounded": "Friendly Rounded", "bold-navy": "Bold Navy", "paper-ink": "Paper Ink" };
const theme = args.theme || "calm-indigo";
const mode = args.mode === "dark" ? "dark" : "light";
if (!THEMES.includes(theme)) fail(`unknown theme ${theme} (${THEMES.join(", ")})`);

// ---- screens: one entry each ---------------------------------------------------------------
// path: where it opens. ready: the selector that is there once it has settled. pane: what
// --clip=pane crops to. steps(page): what to do after it is ready (open a message, a window).
// viewport: its own window size (a touch screen unless touch: false).
// a list row: one message (email-list-item) or a conversation (data-thread-keys)
const ROW = '[data-testid="email-list-item"], [data-thread-keys]';
const LIST = "main section:not([aria-label])"; // the message list column (the reader is labelled)
const READER = 'section[aria-label="Reading pane"]';
// an event drawn on the week/day grid (timed or all-day), and an event's detail card (a dialog named
// after the event)
const GRID_EVENT = "[data-time-column] [data-event-id], [data-all-day] [data-event-id], [data-testid=all-day-grid] [data-event-id]";
const eventCard = (title) => `[role="dialog"][aria-label^="${title}"]`;
// a contact row in the list; the contacts app below the suite bar: its sidebar, list and open pane
const CONTACT_ROW = "[data-contact-id]";
const CONTACTS_PANE = 'main[data-pane="main"] >> xpath=..';
// a file or folder in the Files list or grid; the Files app below the suite bar: its folder sidebar,
// the list and the details panel
const FILE_ITEM = "[data-resource]";
const FILES_PANE = '[data-pane="sidebar"] >> xpath=..';
/** A Files route: the folder path and, to open a file there, its name (each part encoded). */
const filesPath = (folders, preview) =>
  `/files${folders.map((f) => `/${encodeURIComponent(f)}`).join("")}${preview ? `?preview=${encodeURIComponent(preview)}` : ""}`;
/** The file preview, open over the app, named by the file. */
const filePreview = (name) => `[role="dialog"][aria-label="${name}"]`;
/** A phone's window, for the screens drawn at phone width (--width/--height still win). */
const PHONE = { width: 390, height: 844 };
/** A narrow desktop window (a tablet, a half-screen window); with `touch: false`, a mouse. */
const NARROW = { width: 700, height: 900 };
// Mail's composer; the template picker (its search field); the rule editor (a dialog with the
// conditions' value fields, marked data-rule-error); the mail import dialog; the time zone field of
// Settings > Language & region; a calendar row of the calendar sidebar
const COMPOSER = '[data-testid="email-composer"]';
const TEMPLATE_PICKER = '[role="dialog"]:has(input[placeholder="Search templates..."])';
const RULE_EDITOR = '[role="dialog"]:has([data-rule-error])';
const IMPORT_DIALOG = '[data-testid="mail-import-dialog"]';
const TIME_ZONE = '[data-search-label="Time zone"]';
const CALENDAR_ROW = ".xs-sidenav-row:has([data-calendar-name])";
/** A saved message for the mail import dialog's file input (Playwright's file payload). */
const IMPORT_EML = {
  name: "Pepper prices for December.eml",
  mimeType: "message/rfc822",
  buffer: Buffer.from([
    "From: Rajesh Pillai <rajesh@malabarestates.example>",
    "To: Anitha Nair <admin@example.test>",
    "Subject: Pepper prices for December",
    "Date: Thu, 03 Dec 2026 10:15:00 +0530",
    "Message-ID: <pepper-december@malabarestates.example>",
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=utf-8",
    "",
    "Namaskaram Anitha,",
    "",
    "Malabar pepper stays at the quoted rate until 15 December.",
    "",
    "Rajesh",
    "",
  ].join("\r\n")),
};
// ---- Settings screens (real-only: the mock has no settings screen): settings-<page> for each page
// of the nav (lib/settings-routes.ts SETTINGS_NAV) at 1440 wide, settings-nav-phone (the page list
// at 390x844) and settings-appearance-phone (one page at 390x844). Each grows the window to the
// page's whole height first (fullHeight), so one picture holds the whole page; --clip=pane crops to
// the settings shell.
/** Settings pages: screen name -> address under /settings (a Mail page under /settings/mail). */
const SETTINGS_PAGES = {
  account: "account", appearance: "appearance", language: "language", notifications: "notifications",
  security: "security", "message-list": "mail/message_list", reading: "mail/reading", composing: "mail/composing",
  organize: "mail/organize", filters: "mail/filters", vacation: "mail/vacation", recovery: "mail/recovery",
  calendar: "calendar", contacts: "contacts", files: "files", office: "office", privacy: "privacy",
  sharing: "sharing", accessibility: "accessibility", offline: "offline", addons: "addons", backup: "backup",
  troubleshooting: "troubleshooting", about: "about",
};
const SETTINGS_SHELL = ".xs-set-shell";
/** The settled page: its body drawn, the nav's entries there (desktop: the nav beside it). */
const SETTINGS_READY = '.xs-set-page-body > *, nav.xs-set-nav[data-phone] [data-testid^="settings-tab-"]';
/**
 * The window grown by what the shell's scrolling columns hide (at most 8000px tall), so the shot
 * holds the whole page and the whole nav, then no busy or loading parts left in it.
 */
async function fullHeight(page) {
  const grow = await page.evaluate(() => {
    // the page's <main> and the nav's own scroller, whichever needs more
    const scrollers = [...document.querySelectorAll(".xs-set-shell *")].filter((el) => {
      const y = getComputedStyle(el).overflowY;
      return (y === "auto" || y === "scroll") && el.scrollHeight > el.clientHeight;
    });
    return Math.max(0, ...scrollers.map((el) => el.scrollHeight - el.clientHeight));
  });
  const size = page.viewportSize();
  if (grow > 0) await page.setViewportSize({ width: size.width, height: Math.min(8000, size.height + grow + 8) });
  await page.waitForFunction(
    () => !document.querySelector('.xs-set-shell [aria-busy="true"], .xs-set-shell .animate-pulse, .xs-set-shell [data-skeleton]'),
    null, { timeout: 30000 },
  ).catch(() => {});
}
function settingsScreens() {
  const screens = {};
  for (const [name, address] of Object.entries(SETTINGS_PAGES)) {
    screens[`settings-${name}`] = {
      realOnly: true, suiteApps: true, path: `/settings/${address}`, viewport: { width: 1440, height: 900 }, touch: false,
      ready: SETTINGS_READY, pane: SETTINGS_SHELL, steps: fullHeight,
      note: `Settings > ${name} at 1440 wide, the window grown to the whole page`,
    };
  }
  screens["settings-nav-phone"] = {
    realOnly: true, suiteApps: true, path: "/settings", viewport: PHONE,
    ready: 'nav.xs-set-nav[data-phone] [data-testid^="settings-tab-"]', pane: SETTINGS_SHELL, steps: fullHeight,
    note: "Settings' page list at 390x844 on a touch screen, the window grown to the whole list",
  };
  screens["settings-appearance-phone"] = {
    realOnly: true, suiteApps: true, path: "/settings/appearance", viewport: PHONE,
    ready: ".xs-set-page-body > *, [data-testid=\"xs-theme-picker\"]", pane: SETTINGS_SHELL, steps: fullHeight,
    note: "Settings > Appearance at 390x844 on a touch screen, the window grown to the whole page",
  };
  return screens;
}

const SCREENS = {
  "mail-list": {
    path: "/mail", ready: ROW, pane: LIST,
    // the mock shows its list with the first conversation open (selected row)
    steps: (page) => openRow(page, "Rajesh Pillai"),
    note: "no app setting for: the thread count badge; the list header (mock: Inbox 12 + filter; real: select-all, Inbox + unread count, filter, folder menu; search in the top bar on desktop) and the Compose button",
  },
  "mail-sidebar": { path: "/mail", ready: '[data-testid="folder-row"]', pane: 'nav[aria-label="Folders"]' },
  "mail-reader": {
    path: "/mail", ready: ROW, pane: READER,
    steps: (page) => openRow(page, "Rajesh Pillai"),
  },
  "mail-conversation": {
    path: "/mail", ready: ROW, pane: READER,
    steps: async (page) => {
      // a thread with more than one message: a row that shows a message count
      const rows = page.locator(ROW);
      const n = await rows.count();
      let picked = -1;
      for (let i = 0; i < n && picked < 0; i++) {
        if (await rows.nth(i).locator("[data-thread-count]").count()) picked = i;
      }
      if (picked < 0) fail("no conversation with more than one message in the inbox");
      // the reading pane shows the whole conversation (with the seeded mail: Rajesh Pillai's four)
      const sender = (await rows.nth(picked).innerText()).split("\n").map((l) => l.trim()).find(Boolean);
      await openRow(page, sender);
    },
  },
  "mail-compose": {
    path: "/mail", ready: ROW, pane: '[data-testid="email-composer"]',
    steps: async (page) => {
      await page.keyboard.press("c");
      await page.waitForSelector('[data-testid="email-composer"]', { timeout: 30000 });
    },
  },
  // Calendar (real-only, see the header). Dates: the run's today (the e2e clock) and this week's
  // Wednesday, round which mock-calendar.ts seeds the week (Monday to Sunday, the app's default).
  "calendar-week": {
    realOnly: true, suiteApps: true, get path() { return `/calendar/week/${calendarDay(0)}`; },
    ready: GRID_EVENT, pane: '[role="grid"]:has([data-time-column])',
  },
  "calendar-day": {
    realOnly: true, suiteApps: true, get path() { return `/calendar/day/${calendarDay(0)}`; },
    ready: GRID_EVENT, pane: '[role="grid"]:has([data-time-column])',
  },
  "calendar-month": {
    realOnly: true, suiteApps: true, get path() { return `/calendar/month/${calendarDay(0)}`; },
    ready: "[data-week] [data-event-id]", pane: '[role="grid"]:has([data-month-day])',
  },
  "calendar-agenda": {
    realOnly: true, suiteApps: true, get path() { return `/calendar/agenda/${calendarDay(0)}`; },
    ready: "[data-agenda-day] [data-event-id], [data-agenda-day] [data-agenda-dot]", pane: "[data-agenda-day] >> xpath=..",
  },
  "calendar-event-popover": {
    realOnly: true, suiteApps: true, get path() { return `/calendar/day/${calendarDay(weekMidOffset() + 2)}`; },
    ready: GRID_EVENT, pane: eventCard("Team lunch"),
    note: "the invitation (Team lunch, Friday): organiser Priya Menon, my answer pending, attendees accepted / tentative / declined",
    steps: (page) => openEventCard(page, "Team lunch"),
  },
  "calendar-event-modal": {
    realOnly: true, suiteApps: true, get path() { return `/calendar/day/${calendarDay(0)}`; },
    ready: GRID_EVENT, pane: '[data-testid="event-panel"]',
    note: "Supplier tasting (today 12:00): its card, then E (edit)",
    steps: async (page) => {
      await openEventCard(page, "Supplier tasting");
      await page.keyboard.press("e");
      await page.waitForSelector('[data-testid="event-panel"]', { timeout: 30000 });
    },
  },
  // Contacts (real-only, see the header): the sidebar, the list and the open pane together.
  "contacts-list": {
    realOnly: true, suiteApps: true, path: "/contacts",
    ready: CONTACT_ROW, pane: CONTACTS_PANE,
  },
  "contact-detail": {
    realOnly: true, suiteApps: true, path: "/contacts/ct-priya",
    ready: CONTACT_ROW, pane: CONTACTS_PANE,
    note: "Priya Menon (Kovalam Spice, Head chef): her photo, work e-mail and mobile",
    steps: (page) => page.getByText("priya@kovalamspice.example").last().waitFor({ timeout: 30000 }),
  },
  "contact-form": {
    realOnly: true, suiteApps: true, path: "/contacts/ct-rajesh/edit",
    ready: CONTACT_ROW, pane: CONTACTS_PANE,
    note: "Rajesh Pillai (Suppliers) opened for editing",
    steps: (page) => page.waitForSelector('input[value="rajesh@malabarestates.example"]', { timeout: 30000 }),
  },
  "group-detail": {
    realOnly: true, suiteApps: true, path: "/contacts",
    ready: CONTACT_ROW, pane: CONTACTS_PANE,
    note: "the Kitchen team group (Priya Menon, Arun Thomas, Meera Nambiar), picked in the sidebar",
    steps: (page) => page.locator('[data-pane="sidebar"]').getByText("Kitchen team", { exact: true }).first().click(),
  },
  "contacts-duplicates": {
    realOnly: true, suiteApps: true, path: "/contacts",
    ready: CONTACT_ROW, pane: CONTACTS_PANE,
    note: "the possible duplicates: Rajesh Pillai in Suppliers and in Personal",
    steps: (page) => page.getByRole("button", { name: /^Possible duplicates/ }).click(),
  },
  "contacts-directory": {
    realOnly: true, suiteApps: true, path: "/contacts",
    ready: CONTACT_ROW, pane: CONTACTS_PANE,
    note: "the company directory (the emulator's principals: people, a group address, a room)",
    steps: async (page) => {
      await page.locator('[data-testid="contacts-directory-entry"]').click();
      // its list, once the directory has answered (empty or not: the screen as it comes)
      await page.locator('main [role="list"]').first().waitFor({ timeout: 30000 });
    },
  },
  "contacts-phone-list": {
    realOnly: true, suiteApps: true, path: "/contacts", viewport: PHONE,
    ready: CONTACT_ROW, // the whole window
  },
  "contacts-phone-detail": {
    realOnly: true, suiteApps: true, path: "/contacts/ct-priya", viewport: PHONE,
    ready: "text=priya@kovalamspice.example", // the contact fills the window; no list row shows
  },
  // Files (real-only, see the header).
  "files-list": {
    realOnly: true, suiteApps: true, path: "/files",
    ready: FILE_ITEM, pane: FILES_PANE,
    note: "the root: Menus, Invoices, Kitchen (shared), Archive (empty), a CSV, a text file, a deck; the list layout",
    steps: (page) => page.getByRole("radio", { name: "List view" }).click(),
  },
  "files-grid": {
    realOnly: true, suiteApps: true, path: "/files",
    ready: FILE_ITEM, pane: FILES_PANE,
    note: "the root in the grid layout",
    steps: (page) => page.getByRole("radio", { name: "Grid view" }).click(),
  },
  "files-details": {
    realOnly: true, suiteApps: true, path: filesPath(["Menus"]),
    ready: '[data-resource="Tasting menu.pdf"]', pane: FILES_PANE,
    note: "Menus, with Tasting menu.pdf picked and the details panel open",
    steps: async (page) => {
      await page.getByRole("radio", { name: "List view" }).click();
      await page.locator('[data-resource="Tasting menu.pdf"]').first().click();
      const details = page.getByRole("button", { name: "Details", exact: true });
      if ((await details.getAttribute("aria-pressed")) !== "true") await details.click();
      await page.getByRole("complementary", { name: "Details" }).waitFor({ timeout: 30000 });
    },
  },
  "files-preview-image": {
    realOnly: true, suiteApps: true, path: filesPath(["Menus", "Dish photos"], "Fish moilee.png"),
    ready: filePreview("Fish moilee.png"), pane: filePreview("Fish moilee.png"),
    note: "the preview of a picture (a dish on a plate, drawn by the seed)",
    steps: (page) => page.locator(`${filePreview("Fish moilee.png")} img`).first().waitFor({ timeout: 30000 }),
  },
  "files-preview-pdf": {
    realOnly: true, suiteApps: true, path: filesPath(["Menus"], "Tasting menu.pdf"),
    ready: filePreview("Tasting menu.pdf"), pane: filePreview("Tasting menu.pdf"),
    note: "the preview of a one-page PDF (the tasting menu); headless Chromium may draw no PDF viewer",
  },
  "files-preview-eml": {
    realOnly: true, suiteApps: true, path: filesPath(["Invoices"], "Quote from Malabar Estates.eml"),
    ready: filePreview("Quote from Malabar Estates.eml"), pane: filePreview("Quote from Malabar Estates.eml"),
    note: "the preview of a saved e-mail: the Malabar Estates quote",
    // the body is drawn in a sandboxed frame
    steps: (page) => page.frameLocator(`${filePreview("Quote from Malabar Estates.eml")} iframe`).first()
      .getByText("Namaskaram Anitha,").first().waitFor({ timeout: 30000 }),
  },
  "files-picker": {
    realOnly: true, suiteApps: true, path: "/mail",
    ready: ROW, pane: '[data-testid="file-picker-dialog"]',
    note: "Mail's composer, Attach > Attach from Files: the picker at the root",
    steps: async (page) => {
      await page.keyboard.press("c");
      await page.waitForSelector('[data-testid="email-composer"]', { timeout: 30000 });
      await page.locator('[data-testid="composer-attach-menu"]').click();
      await page.getByText("Attach from Files", { exact: true }).click();
      await page.locator('[data-testid="file-picker-dialog"]').getByText("Menus", { exact: true }).first().waitFor({ timeout: 30000 });
    },
  },
  "files-phone-list": {
    realOnly: true, suiteApps: true, path: "/files", viewport: PHONE,
    ready: FILE_ITEM, // the whole window
  },
  "files-phone-preview": {
    realOnly: true, suiteApps: true, path: filesPath(["Menus", "Dish photos"], "Fish moilee.png"), viewport: PHONE,
    ready: filePreview("Fish moilee.png"),
    steps: (page) => page.locator(`${filePreview("Fish moilee.png")} img`).first().waitFor({ timeout: 30000 }),
  },
  "files-office-unavailable": {
    realOnly: true, suiteApps: true, path: filesPath(["Menus"]),
    ready: `${FILE_ITEM}[data-resource="Winter menu 2026.docx"]`, pane: '[data-testid="file-no-preview"]',
    note: "63039b87: Winter menu 2026.docx opened where the server has no office editor: the no-preview card says office editing isn't available on this server, with Download (no editor frame)",
    steps: async (page) => {
      // the one availability check (a HEAD of office-host.js) has answered: the New office bar is gone
      await page.waitForFunction(() => !document.querySelector('[data-testid="xs-office-newbar"]'), null, { timeout: 30000 });
      await page.locator(`${FILE_ITEM}[data-resource="Winter menu 2026.docx"]`).first().dblclick();
      await page.locator('[data-testid="file-office-unavailable"]').waitFor({ timeout: 30000 });
    },
  },
  "tasks-list": {
    realOnly: true, suiteApps: true, path: "/tasks",
    ready: "[data-task-id]", pane: '[data-task-id] >> xpath=ancestor::div[contains(@class,"overflow-y-auto")][1]',
  },
  // Restores of the layout-clash sweep (real-only, see the header): each screen reaches the state a
  // restore changed; the note says what to look at.
  "mail-compose-templates": {
    realOnly: true, path: "/mail", ready: ROW, pane: TEMPLATE_PICKER,
    note: "K2 (e17677e2): the composer's Templates > Insert template…: the picker's search box is the library SearchField (its search icon inside the field, the text clear of it)",
    steps: async (page) => {
      await openComposer(page);
      await page.locator(`${COMPOSER} [data-testid="composer-templates-menu"]`).first().click();
      await page.getByText("Insert template…", { exact: true }).click();
      // the field's label, which the old plain input and the library SearchField both carry
      await page.locator(`${TEMPLATE_PICKER} input[placeholder="Search templates..."]`).waitFor({ timeout: 30000 });
    },
  },
  "settings-templates": {
    realOnly: true, path: "/settings/mail/composing", ready: 'button:has-text("Manage templates")', pane: '[data-testid="template-manager"]',
    note: "K2 (e17677e2): Settings > Mail > Composing > Manage templates: the manager's search box is the library SearchField (its search icon inside the field, the text clear of it)",
    steps: async (page) => {
      await page.locator('button:has-text("Manage templates")').first().click();
      await page.locator('[data-testid="template-manager"] input[placeholder^="Search"]').waitFor({ timeout: 30000 });
    },
  },
  "contact-form-address": {
    realOnly: true, suiteApps: true, path: "/contacts/ct-rajesh/edit",
    ready: CONTACT_ROW, pane: "[data-address-layout]",
    note: "K2 (e17677e2): Rajesh Pillai's work address in the editor: the card's remove X in its top end corner, the Street field (Spice Board Road 12) ending clear of it",
    steps: async (page) => {
      await page.locator('[data-address-layout] input[aria-label="Street"]').first().waitFor({ timeout: 30000 });
      await page.locator("[data-address-layout]").first().scrollIntoViewIfNeeded();
    },
  },
  "contacts-merge": {
    realOnly: true, suiteApps: true, path: "/contacts",
    ready: CONTACT_ROW, pane: '[role="dialog"]:has([data-testid="merge-preview"])',
    note: "K2 (e17677e2): Possible duplicates > Merge… on the Rajesh Pillai pair: the merge preview's rows inset (12px) inside the box's border",
    steps: async (page) => {
      await page.getByRole("button", { name: /^Possible duplicates/ }).click();
      await page.getByRole("button", { name: "Merge…", exact: true }).first().click();
      await page.locator('[data-testid="merge-preview"]').waitFor({ timeout: 30000 });
    },
  },
  "filters-rule-editor-phone": {
    realOnly: true, suiteApps: true, // Sieve: the emulator's seeded stub
    path: "/settings/mail/filters", viewport: PHONE,
    ready: 'button[data-search-label="New rule"]', pane: RULE_EDITOR,
    note: "K2 (f13a02d9): Settings > Mail > Filters > New rule at 390x844: a condition's value field keeps 10rem and the forward address 12rem, the row wraps under them instead of crushing them",
    steps: (page) => openRuleEditor(page),
  },
  "filters-rule-editor-narrow": {
    realOnly: true, suiteApps: true, // Sieve: the emulator's seeded stub
    path: "/settings/mail/filters", viewport: NARROW, touch: false,
    ready: 'button[data-search-label="New rule"]', pane: RULE_EDITOR,
    note: "K2 (f13a02d9): the same rule editor at 700x900 with a mouse: the value field (10rem minimum) and the forward address (12rem minimum)",
    steps: (page) => openRuleEditor(page),
  },
  "mail-reader-skeleton": {
    realOnly: true, path: "/mail", ready: ROW, pane: READER,
    // one message per open: with the conversation view the reader waits for the whole thread and
    // shows the page skeleton instead, so the viewer's body skeleton never appears
    settings: { disableThreading: true },
    note: "K4 (b884eeb4): a message opened while its body is held back (the body fetch never answers): the reader's skeleton lines at their widths (full, 83%, 67%, full, 75%), not all full",
    steps: async (page) => {
      // every Email/get that asks for the body stays unanswered
      await holdJmap(page, "fetchAllBodyValues");
      await (await singleMessageRow(page)).click();
      await page.locator(`${READER} [data-slot="skeleton-group"]`).first().waitFor({ timeout: 60000 });
      await page.mouse.move(2, 2);
    },
  },
  "mail-reader-offline": {
    realOnly: true, path: "/mail", ready: ROW, pane: READER,
    note: "K4 (b884eeb4): a message opened with the browser offline (nothing kept on the device): the reader's \"You're offline\" pane, its CloudOff icon at the library xl size (22px)",
    steps: async (page) => {
      await page.context().setOffline(true);
      await (await singleMessageRow(page)).click();
      await page.locator("[data-reader-open-failure]").waitFor({ timeout: 60000 });
      await page.mouse.move(2, 2);
    },
  },
  "contacts-loading": {
    realOnly: true, suiteApps: true, path: "/contacts",
    ready: CONTACT_ROW, pane: CONTACTS_PANE,
    note: "contacts K1/K4 (c3d84254): the contacts page reloaded with its cards held back (ContactCard calls never answer): the list's loading rows (the boot skeleton's ContactRowsSkeleton) beside the real sidebar",
    steps: async (page) => {
      await holdJmap(page, '"ContactCard/');
      await page.reload({ waitUntil: "domcontentloaded", timeout: 900000 });
      await page.locator('[data-testid="contact-list-skeleton"]').first().waitFor({ timeout: 60000 });
    },
  },
  "mail-compose-image": {
    realOnly: true, path: "/mail", ready: ROW, pane: `${COMPOSER} .ProseMirror`,
    note: "L4 (e169472d): a picture pasted into a new message: its \"Add description\" button on the picture's bottom start corner",
    steps: async (page) => {
      await openComposer(page);
      await pasteImage(page);
      await page.mouse.move(2, 2);
    },
  },
  "mail-compose-image-selected": {
    realOnly: true, path: "/mail", ready: ROW, pane: `${COMPOSER} .ProseMirror`,
    note: "L4 (e169472d): the pasted picture selected: its ALT button on the picture's top start corner",
    steps: async (page) => {
      await openComposer(page);
      await pasteImage(page);
      await page.locator(`${COMPOSER} .xs-reader-img img`).first().click();
      await page.locator(`${COMPOSER} [data-testid="image-alt-edit"]`).waitFor({ timeout: 30000 });
    },
  },
  "mail-transfer-chip": {
    realOnly: true, path: "/settings/backup", ready: '[data-testid="settings-mail-import"]',
    pane: '[data-testid="mail-transfer-chip"] >> xpath=..',
    note: "L4 (e169472d): Settings > Backup > Import… of one .eml, its upload held back (never answered) and Run in background: the progress chip (Importing mail: 0%) floating at the window's bottom end corner",
    steps: async (page) => {
      await pickImportFile(page);
      // the upload never answers, so the import keeps running
      await page.route((u) => u.pathname.includes("/jmap/upload/"), () => {});
      await page.locator('[data-testid="mail-import-start"]').click();
      await page.getByRole("button", { name: "Run in background", exact: true }).click();
      await page.locator('[data-testid="mail-transfer-chip"]').waitFor({ timeout: 30000 });
      await page.mouse.move(2, 2);
    },
  },
  "mail-import-files": {
    realOnly: true, path: "/settings/backup", ready: '[data-testid="settings-mail-import"]', pane: IMPORT_DIALOG,
    note: "L4 (e169472d): Settings > Backup > Import… with one .eml chosen: the chosen-files list 12px under Choose files…",
    steps: (page) => pickImportFile(page),
  },
  "option-rows-phone": {
    realOnly: true, path: "/settings/language", viewport: PHONE,
    ready: `${TIME_ZONE} [aria-haspopup="listbox"]`, pane: `${TIME_ZONE} .xs-listbox`,
    note: "ea701a66: Settings > Language & region > Time zone opened at 390x844 on a touch screen: each option row 44px tall (.xs-option under a coarse pointer)",
    steps: async (page) => {
      await page.locator(`${TIME_ZONE} [aria-haspopup="listbox"]`).first().click();
      await page.locator(`${TIME_ZONE} [role="listbox"] [role="option"]`).first().waitFor({ timeout: 30000 });
    },
  },
  "search-picker-desktop": {
    realOnly: true, path: "/settings/language", viewport: { width: 1440, height: 900 }, touch: false,
    ready: `${TIME_ZONE} [aria-haspopup="listbox"]`, pane: `${TIME_ZONE} .xs-listbox`,
    note: "c72a1e43: the Time zone picker open on a desktop (mouse), its search field focused: the focus ring drawn inside the search row, whole",
    steps: async (page) => {
      await page.locator(`${TIME_ZONE} [aria-haspopup="listbox"]`).first().click();
      await page.locator(`${TIME_ZONE} [role="listbox"] [role="option"]`).first().waitFor({ timeout: 30000 });
      await page.locator(`${TIME_ZONE} .xs-listbox-search input`).focus();
    },
  },
  "calendar-sidebar-row": {
    realOnly: true, suiteApps: true, get path() { return `/calendar/week/${calendarDay(0)}`; },
    ready: "[data-calendar-name]", pane: "[data-calendar-name] >> xpath=../..",
    note: "calendar C3 (a2e9f8f1): the sidebar's calendars with the first row hovered: the rows' start inset, and the row's ⋮ menu button as the row's last item at its end",
    steps: async (page) => {
      await page.locator(CALENDAR_ROW).first().hover();
      await page.locator(`${CALENDAR_ROW} [aria-haspopup="menu"]`).first().waitFor({ timeout: 30000 });
    },
  },
  ...settingsScreens(),
};



/** The run's today in IST (the e2e clock; the real date elsewhere), `days` on, as YYYY-MM-DD. */
function calendarDay(days) {
  const now = new Date((SERVER === "e2e" ? SEED_NOW : Date.now()) + 5.5 * 3600_000);
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + days)).toISOString().slice(0, 10);
}
/** Days from today to this week's Wednesday (weeks start on Monday), as mock-calendar.ts counts. */
function weekMidOffset() {
  const dow = new Date((SERVER === "e2e" ? SEED_NOW : Date.now()) + 5.5 * 3600_000).getUTCDay();
  return 2 - ((dow + 6) % 7);
}
/** Clicks the first event card whose text has `title`, and waits for its detail card. */
async function openEventCard(page, title) {
  const card = page.locator("[data-event-id]").filter({ hasText: title }).first();
  if ((await card.count()) === 0) fail(`no event "${title}" on the screen`);
  await card.click();
  await page.waitForSelector(eventCard(title), { timeout: 30000 });
}

/** Opens a new message (C, as a user does) and waits for the composer. */
async function openComposer(page) {
  await page.keyboard.press("c");
  await page.waitForSelector(COMPOSER, { timeout: 30000 });
}
/**
 * Pastes a picture (320x180, drawn here on a canvas: a dish on a plate) into the composer's body,
 * as a user pastes one, and waits for it with its "Add description" button. The composer uploads
 * it to the server as an inline image.
 */
async function pasteImage(page) {
  const body = `${COMPOSER} .ProseMirror`;
  await page.locator(body).first().click();
  await page.evaluate(async (sel) => {
    const canvas = document.createElement("canvas");
    canvas.width = 320;
    canvas.height = 180;
    const g = canvas.getContext("2d");
    g.fillStyle = "#e9dcc4";
    g.fillRect(0, 0, 320, 180);
    g.fillStyle = "#f7f3ea";
    g.beginPath(); g.arc(160, 90, 72, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#d08a2e";
    g.beginPath(); g.arc(160, 90, 46, 0, Math.PI * 2); g.fill();
    const blob = await new Promise((ok) => canvas.toBlob(ok, "image/png"));
    const data = new DataTransfer();
    data.items.add(new File([blob], "fish-moilee.png", { type: "image/png" }));
    document.querySelector(sel).dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }, body);
  await page.locator(`${COMPOSER} [data-testid="image-alt-add"]`).waitFor({ timeout: 30000 });
}
/**
 * Leaves every JMAP call whose request body has `marker` unanswered, so the screen stays in its
 * loading state; every other call goes through.
 */
async function holdJmap(page, marker) {
  await page.route((u) => /\/jmap\/?$/.test(u.pathname), (route) => {
    if ((route.request().postData() || "").includes(marker)) return; // never answered
    return route.continue();
  });
}
/** The first list row that holds one message (no conversation count), once the list has settled. */
async function singleMessageRow(page) {
  await page.waitForTimeout(1500);
  const rows = page.locator(ROW);
  const n = await rows.count();
  for (let i = 0; i < n; i++) {
    if (!(await rows.nth(i).locator("[data-thread-count]").count())) return rows.nth(i);
  }
  fail("no row with a single message in the inbox");
}
/** Settings > Filters > New rule, and waits for the rule editor. */
async function openRuleEditor(page) {
  await page.locator('button[data-search-label="New rule"]').first().click();
  await page.locator(RULE_EDITOR).first().waitFor({ timeout: 30000 });
  await page.mouse.move(2, 2);
}
/** Settings > Backup > Import…, with IMPORT_EML chosen; waits for the chosen-files list. */
async function pickImportFile(page) {
  await page.locator('[data-testid="settings-mail-import"]').click();
  await page.locator(`${IMPORT_DIALOG} [data-testid="mail-import-file"]`).setInputFiles(IMPORT_EML);
  await page.locator(`${IMPORT_DIALOG} [aria-label="Chosen files"]`).waitFor({ timeout: 30000 });
}

// --flow=<name>: a screen that only exists after a user action, in place of --screen (same fields).
const EXTERNAL_CONFIRM = '[data-external-recipient-confirm] [role="alertdialog"]';
const FLOWS = {
  // compose to an outside address and press Send: the confirm before sending outside the
  // organisation (components/email/external-recipient-confirm.tsx). Needs --org-policy=demo, which
  // turns the warning on and makes spicetraders.example external.
  "external-send": {
    path: "/mail", ready: ROW, pane: EXTERNAL_CONFIRM,
    note: "flow external-send (--flow=external-send): compose to vikram.shah@spicetraders.example, subject and body typed, Send pressed; the confirm it raises",
    steps: async (page) => {
      if (!ORG_POLICY) fail("--flow=external-send needs --org-policy=demo (it turns the recipient warning on)");
      const composer = '[data-testid="email-composer"]';
      await page.keyboard.press("c");
      await page.waitForSelector(composer, { timeout: 30000 });
      const to = page.locator(`${composer} [data-testid="composer-to"] input`).first();
      await to.click();
      await to.pressSequentially("vikram.shah@spicetraders.example", { delay: 20 });
      await to.press("Enter");
      await page.locator(`${composer} [data-testid="composer-subject"]`).first().fill("Pepper order for December");
      await page.locator(`${composer} .ProseMirror`).first().click();
      await page.keyboard.type("Please confirm 200 kg at the quoted rate.", { delay: 10 });
      await page.locator(`${composer} [data-testid="composer-send"]:visible`).first().click();
      await page.waitForSelector(EXTERNAL_CONFIRM, { timeout: 60000 });
      await page.mouse.move(2, 2);
    },
  },
};

/** Opens the list row whose text has `text` (else the first row) in the reading pane. */
async function openRow(page, text) {
  // the list can still re-order as it loads: click, then check the reader shows that row's subject
  for (let attempt = 0; attempt < 4; attempt++) {
    await page.waitForTimeout(1500);
    const matching = page.locator(ROW).filter({ hasText: text });
    const found = (await matching.count()) > 0;
    const row = found ? matching.first() : page.locator(ROW).first();
    await row.click();
    await page.waitForSelector(`${READER} h1, ${READER} h2, ${READER} [data-testid="thread-email-row"]`, { timeout: 60000 });
    await page.mouse.move(2, 2); // no hover state left on a row
    await page.waitForTimeout(800);
    const shown = await page.locator(READER).innerText().catch(() => "");
    if (args.debug) console.log(`openRow ${text}: found ${found}, url ${page.url()}, reader: ${shown.slice(0, 200).replace(/\s+/g, " ")}`);
    if (found && shown.includes(text)) return;
  }
  throw new Error(`could not open the row "${text}" in the reading pane`);
}

// The app's own list settings (stores/settings-store.ts, persisted as 'settings-storage') set to what
// the mock shows, for the seeded e2e session only (never on a real account: they would sync to it).
// --list-settings=default keeps the app's defaults.
const MOCK_LIST_SETTINGS = {
  density: "regular-no-avatars", // the mock's rows: no avatar, regular spacing
  showAttachmentChips: false,
  showTagChips: false,
  onboardingCompleted: true, // no first-run welcome card in the reading pane
  tourCompleted: true,
};
const LIST_SETTINGS = SERVER === "e2e" && args["list-settings"] !== "default"
  ? { ...MOCK_LIST_SETTINGS, ...(args["tag-chips"] === "on" ? { showTagChips: true } : {}),
      ...(args["light-paper"] === "on" ? { emailAlwaysLightMode: true } : {}) }
  : null;

// --org-policy=demo (e2e only): the deployment's policy file (the bundle's /policy.json, which the app
// reads in Lite) with an organisation policy that turns on the external-sender label and warning
// (internal domain kovalamspice.example) and one classification label, Confidential (SIO-Label
// marking), so those parts show on real screens. Off by default: the mock shows neither.
const ORG_POLICY_DEMO = {
  externalMail: { senderLabel: true, recipientWarning: true, domains: ["kovalamspice.example"], trustContacts: false },
  labels: {
    list: [{ id: "confidential", name: "Confidential", color: "#b42318", description: "Kovalam Spice business only",
      marking: "Confidential", sensitivity: "Company-Confidential", subjectPrefix: "", extraHeaderValue: "" }],
    defaultId: "", required: false, extraHeader: "",
  },
};
const ORG_POLICY = SERVER === "e2e" && args["org-policy"] === "demo" ? ORG_POLICY_DEMO : null;
// --suite-apps=on (e2e only): the emulator offers the calendar, contacts and files capabilities;
// =seeded adds the calendar seed. The calendar screens ask for it themselves.
if (args["suite-apps"] && !["on", "seeded"].includes(args["suite-apps"])) fail("--suite-apps takes on or seeded");
const SUITE_APPS = SERVER !== "e2e" ? null
  : SCREENS[args.screen]?.suiteApps ? "seeded"
  : args["suite-apps"] || null;
if (args["org-policy"] && args["org-policy"] !== "demo") fail("--org-policy takes demo");

function fail(msg) {
  console.error(`ui-real-shots: ${msg}`);
  process.exit(2);
}

function credentials() {
  const file = process.env.XS_CREDENTIALS || join(here, "..", "..", "run", "credentials.env");
  const c = {};
  for (const l of readFileSync(file, "utf8").split("\n")) {
    const m = l.match(/^([A-Z_]+)='?(.*?)'?$/);
    if (m) c[m[1]] = m[2];
  }
  const who = (args.user || "rahul").toUpperCase();
  if (!c[`${who}_EMAIL`] || !c[`${who}_PASSWORD`]) fail(`no ${who} account in ${file}`);
  return { user: c[`${who}_EMAIL`], password: c[`${who}_PASSWORD`] };
}

const htmlTheme = (page) =>
  page.evaluate(() => [document.documentElement.getAttribute("data-xs-theme"), document.documentElement.getAttribute("data-xs-mode")]);

async function signIn(page) {
  if (BUNDLE) return signInOAuth(page);
  const { user, password } = credentials();
  await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded", timeout: 900000 });
  await page.waitForSelector("#password", { state: "visible", timeout: 180000 });
  const u = page.locator("#username");
  if ((await u.isVisible()) && !(await u.inputValue())) await u.fill(user);
  await page.locator("#password").fill(password);
  await page.locator("#password").press("Enter");
  // the first sign-in after a dev-server start compiles the auth routes: minutes on a loaded server
  try {
    await page.waitForURL((x) => !/\/login\/?$/.test(x.pathname), { timeout: 900000 });
  } catch (e) {
    const err = await page.locator('[data-testid="login-error"]').textContent().catch(() => null);
    if (args.out) await page.screenshot({ path: resolve(args.out).replace(/\.png$/, "") + ".signin-failed.png" }).catch(() => {});
    throw new Error(`sign-in did not finish${err ? `: ${err.trim()}` : ""} (still at ${page.url()})`);
  }
  await page.waitForLoadState("load");
}

// Bundle: the shipped sign-in. The app hands off to the server's own sign-in form (OAuth
// authorize), as in scripts/theme-screens.cjs (instance A) and web/e2e/support/fixtures.ts (emulator).
async function signInOAuth(page) {
  await page.goto(`${BASE}${MOUNT}/`, { waitUntil: "load", timeout: 180000 });
  if (SERVER === "e2e") {
    for (let i = 0; i < 60 && !/\/auth\/authorize$/.test(new URL(page.url()).pathname); i++) {
      const b = page.getByRole("button", { name: /^sign in$/i });
      if ((await b.isVisible().catch(() => false)) && (await b.isEnabled().catch(() => false))) await b.click().catch(() => {});
      await page.waitForTimeout(500);
    }
    await page.getByLabel("Email").fill("admin@example.test"); // the emulator's test account (e2e/support/env.ts)
    await page.getByLabel("Password").fill("xs-e2e-password");
    await page.getByRole("button", { name: /^sign in$/i }).click();
  } else {
    const { user, password } = credentials();
    await page.waitForSelector("#password", { state: "visible", timeout: 60000 });
    const u = page.locator("#username");
    if ((await u.isVisible()) && !(await u.inputValue())) await u.fill(user);
    await page.locator("#password").fill(password);
    await page.locator("#submit-btn").click();
    try { await page.waitForSelector("#allow-btn", { timeout: 4000 }); await page.locator("#allow-btn").click(); } catch { /* no consent step */ }
  }
  await page.waitForURL((x) => x.pathname.startsWith(MOUNT) && !/oauth|\/auth\/|\/login\/?$/.test(x.pathname), { timeout: 60000 });
  await page.waitForLoadState("load");
}

// Bundle on instance A: the browser talks to instance A (its sign-in, its JMAP, its data); only the
// app's own files below the mounts come from the bundle, answered as Stalwart answers them
// (scripts/lite/lib.mjs emulateStalwartRequest, with A's OAuth client id). Nothing on A changes.
async function serveBundleOnA(ctx) {
  const { emulateStalwartRequest, readZipFiles, collectZipEntries } = await import("./lite/lib.mjs");
  const { statSync } = await import("node:fs");
  const entries = statSync(BUNDLE).isFile()
    ? readZipFiles(readFileSync(BUNDLE))
    : new Map(collectZipEntries(BUNDLE).map(({ name, data }) => [name, data]));
  const live = await (await fetch(`${A_ORIGIN}/webmail/`)).text();
  const clientId = (live.match(/<meta[^>]+name="oauth-client-id"[^>]+content="([^"]*)"/) || [])[1] || "";
  const prefixes = ["/webmail", "/admin", "/account"];
  await ctx.route((u) => u.origin === A_ORIGIN && prefixes.some((p) => u.pathname === p || u.pathname.startsWith(p + "/")), (route) => {
    const r = emulateStalwartRequest({ pathname: new URL(route.request().url()).pathname, entries, prefixes, oauthClientId: clientId });
    return route.fulfill({ status: r.status, headers: r.headers, body: r.body });
  });
}

// The e2e run's clock: 11:30 IST on the latest day where that has passed, for the browser and the
// seeded mail alike, so the mock's "10:42" row is today and in the past at any hour of the run.
// --date=YYYY-MM-DD: 11:30 IST on that day instead. The calendar screens default to Saturday
// 2026-12-05, so before and after shots show the same week whatever day they are taken.
if (args.date && !/^\d{4}-\d{2}-\d{2}$/.test(args.date)) fail("--date takes YYYY-MM-DD");
const FIXED_DATE = args.date || (SCREENS[args.screen]?.suiteApps ? "2026-12-05" : null);
const SEED_NOW = FIXED_DATE ? Date.parse(`${FIXED_DATE}T06:00:00Z`) : (() => {
  const istNow = Date.now() + 5.5 * 3600_000;
  const day = Math.floor(istNow / 86400_000) * 86400_000;
  const at = day + 11.5 * 3600_000 <= istNow ? day : day - 86400_000;
  return at + 11.5 * 3600_000 - 5.5 * 3600_000;
})();

// Bundle on the e2e emulator (web/e2e/support/xs-stalwart.mjs), seeded in memory with the mock's
// sample mail (web/e2e/support/mock-mailbox.ts, or --seed=<module>); gone when the run ends.
// The emulator ends with this run: on success, error, Ctrl-C or a timeout's SIGTERM.
let emulator = null;
function stopEmulator() {
  if (emulator && emulator.exitCode === null) emulator.kill("SIGTERM");
  emulator = null;
}
process.on("exit", stopEmulator);
for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(sig, () => { stopEmulator(); process.exit(1); });

async function startE2eServer() {
  const child = spawn(process.execPath, [join(here, "..", "e2e", "support", "xs-stalwart.mjs"), `--bundle=${BUNDLE}`, `--port=${E2E_PORT}`,
    "--prefixes=/webmail,/admin,/account", "--oauth-client-id=xploresuite-web",
    `--seed=${resolve(args.seed || join(here, "..", "e2e", "support", "mock-mailbox.ts"))}`,
    ...(SUITE_APPS === "seeded" ? ["--suite-apps=seeded"] : SUITE_APPS ? ["--suite-apps"] : [])],
    { stdio: ["ignore", "ignore", "inherit"], env: { ...process.env, XS_SEED_NOW: String(SEED_NOW), NODE_NO_WARNINGS: "1" } });
  emulator = child;
  for (let i = 0; i < 120; i++) {
    if (child.exitCode !== null) fail(`the e2e emulator stopped at start (exit ${child.exitCode})`);
    if (await fetch(`${BASE}/webmail/`).then((r) => r.ok, () => false)) return child;
    await new Promise((r) => setTimeout(r, 500));
  }
  stopEmulator();
  fail(`the e2e emulator did not answer on ${BASE}`);
}

// The theme as a user picks it, when the account's own pick won over 'xs-style'.
async function pickTheme(page, id) {
  await page.goto(`${BASE}${MOUNT}/settings/appearance`, { waitUntil: "domcontentloaded", timeout: 900000 });
  await page.waitForSelector("[data-testid=xs-theme-picker]", { timeout: 180000 });
  await page.locator(`[data-testid=xs-theme-picker] [data-theme-id="${id}"]`).click();
  await page.waitForFunction((t) => document.documentElement.getAttribute("data-xs-theme") === t, id, { timeout: 15000 });
  await page.waitForTimeout(2500); // the pick is sent to the account after a short delay
}

async function settle(page, ready) {
  try {
    await page.waitForSelector(ready, { timeout: 180000 });
  } catch (e) {
    // what the page showed instead: its address, a screen and the start of its text
    const text = await page.evaluate(() => document.body?.innerText.replace(/\s+/g, " ").slice(0, 600)).catch(() => "?");
    console.error(`settle: no ${ready} at ${page.url()}; page text: ${text}`);
    if (args.out) await page.screenshot({ path: resolve(args.out).replace(/\.png$/, "") + ".settle-failed.png" }).catch(() => {});
    throw e;
  }
  await page.evaluate(() => document.fonts.ready);
  // no loading skeleton left, then a quiet moment for transitions
  await page.waitForFunction(() => !document.querySelector('[data-testid="email-list-skeleton"],[data-testid="email-list-loading"],[data-testid="folders-loading"]'), null, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(Number(args.wait_ms || 1200));
}

async function resolvePane(page, sel) {
  return page.locator(sel).first();
}

async function shoot(page, out) {
  const clip = args.clip === "pane" ? screenDef().pane : args.clip;
  if (!clip || args.clip === "1") {
    await page.screenshot({ path: out });
    return;
  }
  const loc = await resolvePane(page, clip);
  if ((await loc.count()) === 0) fail(`nothing matches --clip ${clip}`);
  const pad = Number(args.pad || 0);
  const box = await loc.boundingBox();
  await page.screenshot({
    path: out,
    clip: { x: Math.max(0, box.x - pad), y: Math.max(0, box.y - pad), width: box.width + 2 * pad, height: box.height + 2 * pad },
  });
}

function screenDef() {
  if (args.url) return { path: args.url, ready: args.wait || "body", pane: args.clip };
  if (args.flow) {
    if (!FLOWS[args.flow]) fail(`unknown flow ${args.flow}; flows: ${Object.keys(FLOWS).join(", ")}`);
    return FLOWS[args.flow];
  }
  const s = SCREENS[args.screen];
  if (!s) fail(`unknown screen ${args.screen}; screens: ${Object.keys(SCREENS).join(", ")} (or --url=<path> --wait=<selector>)`);
  return s;
}

async function realShot(out) {
  const screen = screenDef();
  if (SERVER === "e2e") await startE2eServer();
  const browser = await chromium.launch();
  const problems = [];
  let page;
  let signedIn = false;
  let accountTheme = null;
  try {
    const ctx = await browser.newContext({
      viewport: { width: Number(args.width || screen.viewport?.width || 1440), height: Number(args.height || screen.viewport?.height || 900) },
      // a screen with its own window is a touch screen (a coarse pointer), unless it says touch: false
      ...(screen.viewport && screen.touch !== false ? { hasTouch: true } : {}),
      deviceScaleFactor: Number(args.scale || 1),
      colorScheme: mode,
      serviceWorkers: "block", // every request through the routes below, none from a worker's cache
      timezoneId: "Asia/Kolkata", // times as the owner reads them (and as the e2e suite runs)
      locale: "en-US",
    });
    // --trace=<zip>: a Playwright trace of the run (screens, DOM, network), and the page's console
    // errors and failed requests listed with the problems, to find out why a screen did not settle
    if (args.trace) {
      await ctx.tracing.start({ screenshots: true, snapshots: true, sources: false });
      ctx.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") problems.push(`console ${m.type()}: ${m.text().slice(0, 300)}`); });
      ctx.on("requestfailed", (r) => problems.push(`request failed: ${r.method()} ${r.url()} ${r.failure()?.errorText ?? ""}`));
      ctx.on("response", (r) => { if (r.status() >= 400) problems.push(`response ${r.status()}: ${r.request().method()} ${r.url()}`); });
    }
    if (SERVER === "e2e") await ctx.clock.install({ time: SEED_NOW });
    if (SERVER === "a") await serveBundleOnA(ctx);
    await ctx.addInitScript(([t, m]) => {
      try {
        localStorage.setItem("xs-style", t);
        if (!localStorage.getItem("xs-theme-stamp")) localStorage.setItem("xs-theme", m);
      } catch { /* storage off */ }
    }, [theme, mode]);
    if (ORG_POLICY) {
      await ctx.route((u) => u.origin === BASE && u.pathname === `${MOUNT}/policy.json`, async (route) => {
        const res = await route.fetch();
        const policy = await res.json().catch(() => ({}));
        await route.fulfill({ response: res, json: { ...policy, organisation: { ...(policy.organisation ?? {}), ...ORG_POLICY } } });
      });
    }
    // a screen's own app settings (screen.settings) go on top of the list settings
    const appSettings = LIST_SETTINGS || screen.settings ? { ...(LIST_SETTINGS ?? {}), ...(screen.settings ?? {}) } : null;
    if (appSettings) {
      await ctx.addInitScript((settings) => {
        try {
          const stored = JSON.parse(localStorage.getItem("settings-storage") || "null");
          const state = { ...(stored?.state ?? {}), ...settings };
          localStorage.setItem("settings-storage", JSON.stringify({ state, version: stored?.version ?? 18 }));
        } catch { /* storage off */ }
      }, appSettings);
    }
    page = await ctx.newPage();
    page.on("pageerror", (e) => problems.push(`page error: ${e.message.split("\n")[0]}`));
    await signIn(page);
    signedIn = true;
    await page.goto(BASE + MOUNT + screen.path, { waitUntil: "domcontentloaded", timeout: 900000 });
    await settle(page, screen.ready);
    const [shownTheme] = await htmlTheme(page);
    if (shownTheme !== theme) {
      accountTheme = shownTheme;
      await pickTheme(page, theme);
      await page.goto(BASE + MOUNT + screen.path, { waitUntil: "domcontentloaded", timeout: 900000 });
      await settle(page, screen.ready);
    }
    if (screen.steps) {
      await screen.steps(page);
      await page.waitForTimeout(Number(args.wait_ms || 1200));
    }
    if (args.probe) await probe(page);
    const got = await htmlTheme(page);
    if (got[0] !== theme || got[1] !== mode) problems.push(`shows ${got[0]}/${got[1]}, wanted ${theme}/${mode}`);
    await shoot(page, out);
    console.log(out);
  } finally {
    if (page && signedIn && SERVER !== "e2e") { // the emulator forgets everything when it stops
      if (accountTheme) {
        try { await pickTheme(page, accountTheme); } catch (e) { problems.push(`theme not put back to ${accountTheme}: ${e.message.split("\n")[0]}`); }
      }
      try {
        await putModeBack(page);
      } catch (e) { problems.push(`mode not put back to system: ${e.message.split("\n")[0]}`); }
    }
    if (args.trace && page) await page.context().tracing.stop({ path: resolve(args.trace) }).catch((e) => problems.push(`trace not saved: ${e.message}`));
    await browser.close();
    stopEmulator();
    for (const p of problems) console.error(`PROBLEM ${p}`);
  }
}

// The account's light/dark back to "system": through the shared bar when the page has it
// (scripts/account-mode.cjs), else as a user does in Settings > Appearance; either way only once the
// web app has sent it to the account.
async function putModeBack(page) {
  if (!page.url().startsWith(BASE + MOUNT + "/mail")) await page.goto(`${BASE}${MOUNT}/mail`, { waitUntil: "domcontentloaded", timeout: 900000 });
  const hasBar = await page.evaluate(() => typeof window.XploreSuiteShell?.setThemePreference === "function").catch(() => false);
  if (hasBar) return restoreSystemMode(page, BASE);
  await page.goto(`${BASE}${MOUNT}/settings/appearance`, { waitUntil: "domcontentloaded", timeout: 900000 });
  // Settings > Appearance > Theme: a row of buttons, the chosen one pressed (settings-section RadioGroup)
  const system = page.locator('button[data-option-value="system"]').filter({ hasText: /^\s*system\s*$/i }).first();
  await system.waitFor({ timeout: 180000 });
  if ((await system.getAttribute("aria-pressed")) === "true") return;
  const sent = page.waitForResponse((r) => {
    const body = r.request().postData() || "";
    return /\/jmap\/?$/.test(new URL(r.url()).pathname) && body.includes('"Mailbox/set"') && body.includes("settings.shard") && r.ok();
  }, { timeout: 30000 });
  await system.click();
  await sent;
}

// Prints the page's landmarks and test ids: for writing a new SCREENS entry.
async function probe(page) {
  const info = await page.evaluate(() => {
    const ids = [...new Set([...document.querySelectorAll("[data-testid]")].map((e) => e.getAttribute("data-testid")))];
    const land = [...document.querySelectorAll("main,nav,aside,header,section,[role=region],[role=navigation],[role=main],[role=complementary],[role=listbox],[role=list],[role=grid]")]
      .map((e) => { const r = e.getBoundingClientRect(); return `${e.tagName.toLowerCase()}${e.getAttribute("role") ? "[role=" + e.getAttribute("role") + "]" : ""}${e.getAttribute("aria-label") ? '[aria-label="' + e.getAttribute("aria-label") + '"]' : ""}${e.getAttribute("data-testid") ? "[data-testid=" + e.getAttribute("data-testid") + "]" : ""} ${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.width)}x${Math.round(r.height)}`; });
    return { url: location.href, ids, land };
  });
  console.log(JSON.stringify(info, null, 1));
}

async function pairReal() {
  if (!args.url && !args.flow && SCREENS[args.screen]?.realOnly) fail(`${args.screen} is real-only (the mock has no such screen): use shot, not pair-real`);
  const out = resolve(args.out);
  const stem = out.replace(/\.png$/, "");
  const real = `${stem}.real.png`;
  const mock = `${stem}.mock.png`;
  await realShot(real);
  const node = process.execPath;
  const shots = join(here, "ui-shots.mjs");
  const mockFile = args["mock-file"] || process.env.XS_UI_MOCK_FILE || join(here, "..", "..", "brand", "style-options", "index.html");
  const sel = args["mock-selector"];
  execFileSync(node, [shots, "mock", `--file=${mockFile}`, `--theme=${THEMES.indexOf(theme) + 1}`, `--mode=${mode}`,
    ...(sel ? [`--selector=${sel}`] : []), ...(args["mock-open"] ? [`--open=${args["mock-open"]}`] : []), `--pad=${args["mock-pad"] || 0}`, "--scale=1", `--out=${mock}`], { stdio: "inherit" });
  const label = args.label || caption(sel);
  await sideBySide(mock, real, label, out);
  console.log(out);
}

// What a reviewer needs to know about a pair: screen, theme, mode, viewport, code, settings, gaps.
function caption(sel) {
  const lines = [`${args.flow ? `flow ${args.flow}` : args.screen || args.url} · ${THEME_NAMES[theme]} ${mode} · viewport ${args.width || 1440}x${args.height || 900} · mock ${sel || "whole page"}`];
  let code = args.commit ? `commit ${args.commit}` : "";
  if (!code && BUNDLE) {
    try {
      const meta = JSON.parse(execFileSync("unzip", ["-p", BUNDLE, "lite-build.json"], { encoding: "utf8" }));
      code = `bundle ${meta.commit !== "local" ? `commit ${meta.commit}` : meta.buildId}, built ${meta.builtAt}`;
    } catch { code = `bundle ${BUNDLE}`; }
  }
  if (!code) code = `dev server ${BASE}`;
  lines.push(`${code} · server ${SERVER === "e2e" ? `e2e emulator, mock mailbox, clock ${new Date(SEED_NOW + 5.5 * 3600_000).toISOString().slice(0, 10)} 11:30` : SERVER === "a" ? "instance A" : "dev"} · times IST`);
  lines.push((LIST_SETTINGS
    ? `app settings: density ${LIST_SETTINGS.density}, attachment chips off, tag chips ${LIST_SETTINGS.showTagChips ? "ON (--tag-chips=on)" : "off"}${LIST_SETTINGS.emailAlwaysLightMode ? ", light paper ON (--light-paper=on)" : ""}, onboarding done`
    : "app settings: defaults")
    + (ORG_POLICY ? " · org policy demo (--org-policy=demo): external-sender label + warning (internal: kovalamspice.example), label Confidential" : "")
    + (SUITE_APPS === "seeded" ? " · suite apps ON, seeded (--suite-apps=seeded): a week of events and tasks round the clock, address books, contacts, groups and the directory"
      : SUITE_APPS ? " · suite apps ON (--suite-apps=on): calendars, contacts and files offered, empty" : ""));
  const note = !args.url && (args.flow ? FLOWS[args.flow]?.note : SCREENS[args.screen]?.note);
  if (note) lines.push(note);
  return lines.join("\n");
}

// Mock on the left, real screen on the right, each at its own pixel size, labelled.
async function sideBySide(left, right, label, out) {
  const img = (f) => `data:image/png;base64,${readFileSync(f).toString("base64")}`;
  const esc = (t) => t.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
  const html = `<!doctype html><body style="margin:0;font:14px system-ui;background:#888">
<div style="display:inline-flex;gap:16px;padding:12px;align-items:flex-start">
<div style="display:flex;flex-direction:column;gap:8px">
<div style="background:#fff;padding:8px;white-space:pre-line;max-width:1400px">${esc(label)}</div>
<div style="display:flex;gap:16px;align-items:flex-start">
<figure style="margin:0;background:#fff;padding:8px"><figcaption style="margin-bottom:6px"><b>MOCK</b></figcaption><img style="display:block" src="${img(left)}"></figure>
<figure style="margin:0;background:#fff;padding:8px"><figcaption style="margin-bottom:6px"><b>REAL</b></figcaption><img style="display:block" src="${img(right)}"></figure>
</div></div></div></body>`;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 3200, height: 1200 } });
    await page.setContent(html);
    await page.waitForTimeout(100);
    await page.locator("body > div").screenshot({ path: out });
  } finally {
    await browser.close();
  }
}

if (args.list) {
  console.log(Object.keys(SCREENS).join("\n"));
} else if (!args.out) {
  fail("--out=<png> is needed (see the header)");
} else {
  mkdirSync(dirname(resolve(args.out)), { recursive: true });
  const run = { shot: () => realShot(resolve(args.out)), "pair-real": pairReal }[cmd];
  if (!run) fail(`unknown command ${cmd} (shot is the default, or pair-real)`);
  run().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
