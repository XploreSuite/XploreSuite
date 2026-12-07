#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite e2e: one dependency-free process on 127.0.0.1 that plays the
// mail server for the web bundle, so the browser tests need no real server and
// never leave the machine.
//
//   node e2e/support/xs-stalwart.mjs --bundle=<zip or unpacked export> --port=14190
//     [--prefixes=/webmail,/admin,/account] [--oauth-client-id=xploresuite-web] [--seed=<module>]
//     [--suite-apps[=seeded]]
//
// --seed: a module whose `fixtures` (records by JMAP type: Mailbox, Email, Thread, ...) replace the
// built-in ones of those types and whose `blobs` ({blobId: {type, data}}) are served for download,
// e.g. e2e/support/mock-mailbox.ts (the design mock's sample mail, for web/scripts/ui-real-shots.mjs).
// Without it the mailbox holds no mail, as the e2e suite expects.
//
// --suite-apps (opt-in, off by default so no spec changes): the session also offers the calendars,
// contacts and FileNode capabilities (server-wide, on the account, and as primary accounts), so the
// web app lists Calendar, Contacts and Files (and Docs, Sheets, Slides with an office build) in its
// rail and app grid. Their calls get the generic responder's answers: empty /get and /query lists,
// /changes with nothing changed, /set that accepts; each app opens on its empty state.
// --suite-apps=seeded: the same, with a week of calendar events and a task list around XS_SEED_NOW
// (e2e/support/mock-calendar.ts: timed, overlapping, all-day, multi-day, across midnight, recurring,
// an invitation with attendees in every reply state; tasks due today, overdue, upcoming, done).
// CalendarEvent/query honours `inCalendar` (Stalwart's singular condition, under AND/OR/NOT), so the
// Tasks calendar reads as tasks-only; other conditions match all and the client expands recurrences.
// --suite-apps=seeded also seeds the contacts (e2e/support/mock-contacts.ts: address books, people with
// and without photos, groups, a duplicate pair) and the directory: with Principal records seeded the
// session offers urn:ietf:params:jmap:principals, Principal/query lists them (text, name, email and
// type conditions) and Principal/getAvailability answers with no busy time. ContactCard/query honours
// inAddressBook and text (name, e-mail, phone, organisation), under AND/OR/NOT.
// --suite-apps=seeded also seeds Files (e2e/support/mock-files.ts: folders, nested ones, pictures, PDFs,
// a saved e-mail, text and office documents, a shared folder) and the storage quota: with a Quota record
// seeded the session offers urn:ietf:params:jmap:quota and Quota/get lists it. FileNode/query honours
// parentId and name; FileNode/set keeps what it is sent (Stalwart 1.0's shape: a create gets `@type`,
// `mediaType`, its blob's size and server dates; onExists "rename" numbers a clashing name; a folder with
// children is destroyed only with onDestroyRemoveChildren), and an upload's bytes are kept as a blob
// (until the next reset), so a test can upload a file and open it.
// --suite-apps=seeded also offers Sieve (urn:ietf:params:jmap:sieve, with Stalwart's extensions) over an
// empty script list: SieveScript/get lists, /set keeps (create, update, destroy) until the next reset and
// /validate accepts every script, enough for Settings > Filters and its rule editor (ui-real-shots).
// CalendarEvent/set, ContactCard/set, AddressBook/set (and FileNode/set, above) keep what they are sent (create, update by JMAP patch, destroy) until the next
// reset, with utcStart/utcEnd worked out for created and moved events, so a test can create, edit,
// answer and delete events and tasks and see the result after a reload.
//
// Two halves, one origin (as with a real Stalwart, the app is same-origin with
// its server):
//
//   - The Application host: every path whose first segment is a mount prefix
//     is answered by emulateStalwartRequest (scripts/lite/lib.mjs, the same
//     code scripts/lite/serve.mjs --stalwart uses): exact zip-entry lookup,
//     otherwise the root index.html with <base href> and the OAuth client id
//     meta tag rewritten, Stalwart's MIME map and cache headers. The first
//     prefix is the home mount (/webmail); /admin and /account are the
//     section mounts of the one bundle.
//   - A stand-in for Stalwart's own routes (the reserved first segments:
//     /.well-known, /auth, /api, /jmap): OAuth 2 authorization code + PKCE
//     with a small sign-in form, token and refresh (rotating), revocation;
//     the JMAP session and a generic JMAP method responder with a little mail
//     data; the admin console's /api/schema and /api/account.
//
// Test control (not a Stalwart route, never mounted): /__xs-mock/
//   POST /__xs-mock/reset              forget tokens and the log, scenario "admin"
//   POST /__xs-mock/scenario?name=...  admin | setup | forbidden | schema-error
//   POST /__xs-mock/suite-apps?on=1|0  the --suite-apps session (calendars, contacts, files) for this
//                                      test; the next reset puts back what the server started with
//   POST /__xs-mock/expire-access      every access token stops working (refresh tokens still do)
//   POST /__xs-mock/expire-all         every access and refresh token stops working
//   GET  /__xs-mock/log                requests seen (method, path, status), revoked and live refresh tokens
//   GET  /__xs-mock/metadata           the Inbox's metadata: {metadata, privateMetadata}, by namespace
//   POST /__xs-mock/metadata           replaces it (JSON body of the same shape; missing parts empty)
//   POST /__xs-mock/seed               seeds the mailbox for this test (JSON {fixtures, blobs}, as --seed
//                                      takes); the next reset puts back the mailbox the server started with
//   POST /__xs-mock/contacts           suite apps on and the contacts seed (mock-contacts.ts) with its
//                                      directory, for this test; the next reset puts back what the server
//                                      started with
//   POST /__xs-mock/files              suite apps on and the Files seed (mock-files.ts) with its quota,
//                                      for this test; the next reset puts back what the server started with
//   POST /__xs-mock/appearance         the organisation appearance GET /api/xploresuite/appearance answers
//                                      (JSON {defaultTheme, lockTheme}; missing keys: null / false) for
//                                      this test; the next reset puts back none set
//   POST /__xs-mock/calendar?now=<ms>  suite apps on and the calendar seed (mock-calendar.ts) built around
//                                      that clock, for this test (the browser's clock is set to the same
//                                      instant); the next reset puts back what the server started with
//
// Mailbox metadata (urn:ietf:params:jmap:metadata, vendor namespaces, private too) is kept for the
// Inbox, as Stalwart 1.0 does: Mailbox/get returns `metadata` / `privateMetadata` when asked,
// Mailbox/set takes patches of them ("privateMetadata/<namespace>[/<member>...]", null removes),
// and a patch below an entry that does not exist is refused with invalidPatch. The web app keeps
// settings there that follow the user across browsers (the light/dark mode among them). Reset
// with everything else.
//
// The organisation appearance (web/lib/xploresuite/org-appearance.ts, the server contract):
// GET /api/xploresuite/appearance, no authentication, Cache-Control: no-cache, application/json
// {"defaultTheme": string | null, "lockTheme": boolean}; none set ({null, false}) unless a test sets it.
//
// Scenarios: "admin" (a set-up server, full rights), "setup" (a server that
// waits for its first-run setup: only the bootstrap object is visible),
// "forbidden" (the account may not administer: /api/schema and /api/account
// answer 403), "schema-error" (/api/schema answers 500, as a server mid-restart).
//
// It binds 127.0.0.1 only and makes no outgoing connection.
/* global Buffer, URL, URLSearchParams, setInterval, clearInterval, process, console, structuredClone */
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { collectZipEntries, emulateStalwartRequest, isReservedStalwartSegment, readZipFiles } from "../../scripts/lite/lib.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const HOST = "127.0.0.1";

export const E2E_USER = "admin@example.test";
export const E2E_PASSWORD = "xs-e2e-password";
export const E2E_ACCOUNT_ID = "c1";

function argValue(argv, name) {
  const hit = argv.find((a) => a.startsWith(`--${name}=`));
  return hit === undefined ? undefined : hit.slice(name.length + 3);
}

function loadEntries(source) {
  const stat = statSync(source);
  if (stat.isFile()) {
    return readZipFiles(readFileSync(source)); // directory entries left out, as the server does
  }
  return new Map(collectZipEntries(source).map(({ name, data }) => [name, data]));
}

// ---------------------------------------------------------------------------
// Mail data and the admin schema
// ---------------------------------------------------------------------------

const RIGHTS = {
  mayReadItems: true, mayAddItems: true, mayRemoveItems: true, maySetSeen: true, maySetKeywords: true,
  mayCreateChild: true, mayRename: true, mayDelete: true, maySubmit: true,
};

function mailbox(id, name, role, sortOrder, total = 0, unread = 0) {
  return {
    id, name, parentId: null, role, sortOrder, totalEmails: total, unreadEmails: unread,
    totalThreads: total, unreadThreads: unread, myRights: RIGHTS, isSubscribed: true,
  };
}

const FIXTURES = {
  Mailbox: [
    mailbox("mb-inbox", "Inbox", "inbox", 1),
    mailbox("mb-drafts", "Drafts", "drafts", 2),
    mailbox("mb-sent", "Sent", "sent", 3),
    mailbox("mb-archive", "Archive", "archive", 4),
    mailbox("mb-junk", "Junk", "junk", 5),
    mailbox("mb-trash", "Trash", "trash", 6),
  ],
  Identity: [
    { id: "id-1", name: "E2E Admin", email: E2E_USER, replyTo: null, bcc: null, textSignature: "", htmlSignature: "", mayDelete: false },
  ],
  "x:Domain": [
    { id: "d1", name: "example.test", description: "Primary domain" },
    { id: "d2", name: "example.org", description: null },
  ],
};

const SINGLETONS = {
  VacationResponse: { isEnabled: false, fromDate: null, toDate: null, subject: null, textBody: null, htmlBody: null },
  "x:SystemSettings": { defaultHostname: "mail.example.test" },
  "x:Bootstrap": { serverHostname: "", defaultDomain: "" },
};

const SCHEMA = JSON.parse(readFileSync(join(HERE, "fixtures", "admin-schema.json"), "utf8"));
delete SCHEMA._comment;

const ADMIN_PERMISSIONS = SCHEMA.enums.Permission.map((p) => p.name).filter((p) => !p.startsWith("bootstrap"));
const SETUP_PERMISSIONS = ["bootstrapGet", "bootstrapUpdate"];

/** The capabilities --suite-apps adds, each with the account-level object the web app reads. */
const SUITE_APP_CAPABILITIES = {
  "urn:ietf:params:jmap:calendars": {},
  "urn:ietf:params:jmap:contacts": {},
  "urn:ietf:params:jmap:filenode": {},
};

/** The directory capability, offered while Principal records are seeded (mock-contacts.ts). */
const PRINCIPALS_CAPABILITY = "urn:ietf:params:jmap:principals";

/** Sieve, offered while SieveScript records are seeded (an empty list under --suite-apps=seeded). */
const SIEVE_CAPABILITY = "urn:ietf:params:jmap:sieve";
const SIEVE_ACCOUNT_CAPABILITY = {
  implementation: "Stalwart", maxSizeScriptName: 512, maxSizeScript: 102400, maxNumberScripts: 256, maxNumberRedirects: 1,
  sieveExtensions: [
    "body", "comparator-i;ascii-casemap", "comparator-i;ascii-numeric", "comparator-i;octet", "convert", "copy", "date",
    "duplicate", "editheader", "enclose", "encoded-character", "enotify", "envelope", "envelope-deliverby", "envelope-dsn",
    "environment", "ereject", "extlists", "extracttext", "fcc", "fileinto", "foreverypart", "ihave", "imap4flags",
    "imapsieve", "include", "index", "mailbox", "mailboxid", "mboxmetadata", "mime", "redirect-deliverby", "redirect-dsn",
    "regex", "reject", "relational", "replace", "servermetadata", "spamtest", "spamtestplus", "special-use", "subaddress",
    "vacation", "vacation-seconds", "variables", "virustest",
  ],
  notificationMethods: ["mailto"], externalLists: null,
};

/** The quota capability, offered while a Quota record is seeded (mock-files.ts). */
const QUOTA_CAPABILITY = "urn:ietf:params:jmap:quota";

export function jmapSession({ suiteApps = false } = {}) {
  // What the seeds bring: the directory (Principal records) and the quota (a Quota record).
  const seeded = {
    ...(suiteApps && recordsOf("Principal").length > 0 ? { [PRINCIPALS_CAPABILITY]: {} } : {}),
    ...(suiteApps && recordsOf("Quota").length > 0 ? { [QUOTA_CAPABILITY]: {} } : {}),
  };
  const sieve = suiteApps && FIXTURES.SieveScript !== undefined;
  const mailCapability = {
    maxMailboxesPerEmail: null, maxMailboxDepth: 10, maxSizeMailboxName: 255,
    maxSizeAttachmentsPerEmail: 50_000_000, emailQuerySortOptions: ["receivedAt", "from", "to", "subject", "size"],
    mayCreateTopLevelMailbox: true,
  };
  return {
    capabilities: {
      "urn:ietf:params:jmap:core": {
        maxSizeUpload: 50_000_000, maxConcurrentUpload: 4, maxSizeRequest: 10_000_000, maxConcurrentRequests: 4,
        maxCallsInRequest: 32, maxObjectsInGet: 500, maxObjectsInSet: 500, collationAlgorithms: ["i;ascii-casemap", "i;unicode-casemap"],
      },
      "urn:ietf:params:jmap:mail": {},
      "urn:ietf:params:jmap:submission": {},
      "urn:ietf:params:jmap:vacationresponse": {},
      "urn:stalwart:jmap": {},
      "urn:ietf:params:jmap:metadata": {},
      ...(suiteApps ? SUITE_APP_CAPABILITIES : {}),
      ...seeded,
      ...(sieve ? { [SIEVE_CAPABILITY]: {} } : {}),
    },
    accounts: {
      [E2E_ACCOUNT_ID]: {
        name: E2E_USER,
        isPersonal: true,
        isReadOnly: false,
        accountCapabilities: {
          "urn:ietf:params:jmap:mail": mailCapability,
          "urn:ietf:params:jmap:submission": { maxDelayedSend: 0, submissionExtensions: {} },
          "urn:ietf:params:jmap:vacationresponse": {},
          "urn:stalwart:jmap": {},
          "urn:ietf:params:jmap:metadata": { dataTypes: { Mailbox: { supportsVendorNamespaces: true, supportsPrivate: true } } },
          ...(suiteApps ? SUITE_APP_CAPABILITIES : {}),
          ...seeded,
          ...(sieve ? { [SIEVE_CAPABILITY]: SIEVE_ACCOUNT_CAPABILITY } : {}),
        },
      },
    },
    primaryAccounts: {
      "urn:ietf:params:jmap:core": E2E_ACCOUNT_ID,
      "urn:ietf:params:jmap:mail": E2E_ACCOUNT_ID,
      "urn:ietf:params:jmap:submission": E2E_ACCOUNT_ID,
      "urn:ietf:params:jmap:vacationresponse": E2E_ACCOUNT_ID,
      "urn:stalwart:jmap": E2E_ACCOUNT_ID,
      ...(suiteApps ? Object.fromEntries([...Object.keys(SUITE_APP_CAPABILITIES), ...Object.keys(seeded), ...(sieve ? [SIEVE_CAPABILITY] : [])].map((c) => [c, E2E_ACCOUNT_ID])) : {}),
    },
    username: E2E_USER,
    apiUrl: "/jmap/",
    downloadUrl: "/jmap/download/{accountId}/{blobId}/{name}?accept={type}",
    uploadUrl: "/jmap/upload/{accountId}/",
    eventSourceUrl: "/jmap/eventsource/?types={types}&closeafter={closeafter}&ping={ping}",
    state: "s1",
  };
}

// ---------------------------------------------------------------------------
// Generic JMAP responder
// ---------------------------------------------------------------------------

/** RFC 8620 3.7 result reference path: a JSON pointer where `*` maps over an array. */
function evaluatePointer(value, path) {
  const tokens = String(path).split("/").slice(1).map((t) => t.replace(/~1/g, "/").replace(/~0/g, "~"));
  let current = [value];
  let mapped = false;
  for (const token of tokens) {
    const next = [];
    for (const item of current) {
      if (token === "*") {
        if (!Array.isArray(item)) throw new Error("not an array");
        mapped = true;
        for (const element of item) next.push(element);
      } else {
        if (item === null || typeof item !== "object" || !(token in item)) throw new Error(`no ${token}`);
        next.push(item[token]);
      }
    }
    current = next;
  }
  if (!mapped) return current[0];
  return current.flatMap((v) => (Array.isArray(v) ? v : [v]));
}

function resolveReferences(args, previous) {
  const out = {};
  for (const [key, value] of Object.entries(args ?? {})) {
    if (!key.startsWith("#")) {
      out[key] = value;
      continue;
    }
    const ref = previous.get(value?.resultOf);
    if (!ref || ref.name !== value.name) throw new Error("invalidResultReference");
    out[key.slice(1)] = evaluatePointer(ref.result, value.path);
  }
  return out;
}

/** A CalendarEvent/query filter over one record: AND/OR/NOT and inCalendar; other terms match all. */
function calendarEventMatches(filter, record) {
  if (!filter) return true;
  const conditions = filter.conditions ?? [];
  if (filter.operator === "AND") return conditions.every((c) => calendarEventMatches(c, record));
  if (filter.operator === "OR") return conditions.some((c) => calendarEventMatches(c, record));
  if (filter.operator === "NOT") return !conditions.some((c) => calendarEventMatches(c, record));
  if (filter.inCalendar && !record.calendarIds?.[filter.inCalendar]) return false;
  return true;
}

/** Folded text for the text conditions: lower case, no accents. */
const fold = (value) => String(value ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** A card's searchable text: names, e-mail addresses, phones, organisations, titles, notes. */
function contactText(card) {
  const parts = [card.name?.full, ...(card.name?.components ?? []).map((c) => c.value)];
  for (const e of Object.values(card.emails ?? {})) parts.push(e?.address);
  for (const p of Object.values(card.phones ?? {})) parts.push(p?.number);
  for (const o of Object.values(card.organizations ?? {})) parts.push(o?.name, ...(o?.units ?? []).map((u) => u?.name));
  for (const t of Object.values(card.titles ?? {})) parts.push(t?.name);
  for (const n of Object.values(card.notes ?? {})) parts.push(n?.note);
  return fold(parts.filter(Boolean).join(" "));
}

/** A ContactCard/query filter over one card: AND/OR/NOT, inAddressBook, text, name, email, kind. */
function contactMatches(filter, card) {
  if (!filter) return true;
  const conditions = filter.conditions ?? [];
  if (filter.operator === "AND") return conditions.every((c) => contactMatches(c, card));
  if (filter.operator === "OR") return conditions.some((c) => contactMatches(c, card));
  if (filter.operator === "NOT") return !conditions.some((c) => contactMatches(c, card));
  if (filter.inAddressBook && !card.addressBookIds?.[filter.inAddressBook]) return false;
  if (filter.kind && card.kind !== filter.kind) return false;
  for (const key of ["text", "name", "email"]) {
    if (typeof filter[key] === "string" && !contactText(card).includes(fold(filter[key]))) return false;
  }
  return true;
}

/** A Principal/query filter over one principal: AND/OR/NOT, text, name, email, type. */
function principalMatches(filter, principal) {
  if (!filter) return true;
  const conditions = filter.conditions ?? [];
  if (filter.operator === "AND") return conditions.every((c) => principalMatches(c, principal));
  if (filter.operator === "OR") return conditions.some((c) => principalMatches(c, principal));
  if (filter.operator === "NOT") return !conditions.some((c) => principalMatches(c, principal));
  if (filter.type && principal.type !== filter.type) return false;
  if (typeof filter.email === "string" && fold(principal.email) !== fold(filter.email)) return false;
  if (typeof filter.name === "string" && !fold(principal.name).includes(fold(filter.name))) return false;
  if (typeof filter.text === "string" && !fold(`${principal.name} ${principal.email ?? ""} ${principal.description ?? ""}`).includes(fold(filter.text))) return false;
  return true;
}

function recordsOf(type) {
  return FIXTURES[type] ?? [];
}

/** Downloadable blobs of a seeded mailbox, by blob id. */
const BLOBS = new Map();

/** Seeds the mailbox (see --seed in the header): replaces the fixtures of the given types. */
export function seedMailbox({ fixtures = {}, blobs = {} } = {}) {
  for (const [type, records] of Object.entries(fixtures)) FIXTURES[type] = structuredClone(records);
  for (const [id, blob] of Object.entries(blobs)) BLOBS.set(id, blob);
}

/** The mailbox the server started with (after --seed), kept once a test seeds its own (POST /seed). */
let startingMailbox = null;

/** Keeps the mailbox the server started with, once, before a test changes it. */
function rememberStartingMailbox() {
  startingMailbox ??= { fixtures: structuredClone(FIXTURES), blobs: new Map(BLOBS) };
}

/** A test's own mail (POST /__xs-mock/seed), until the next reset. */
function seedForTest(seed) {
  rememberStartingMailbox();
  seedMailbox(seed);
}

/** Back to the mailbox the server started with (reset): a test's seed and changes are gone. */
function restoreStartingMailbox() {
  if (!startingMailbox) return;
  for (const type of Object.keys(FIXTURES)) delete FIXTURES[type];
  Object.assign(FIXTURES, structuredClone(startingMailbox.fixtures));
  BLOBS.clear();
  for (const [id, blob] of startingMailbox.blobs) BLOBS.set(id, blob);
}

/** An Email/query filter over one seeded mail: AND/OR/NOT, mailboxes and keywords; other terms match all. */
function emailMatches(filter, email) {
  if (!filter) return true;
  const conditions = filter.conditions ?? [];
  if (filter.operator === "AND") return conditions.every((c) => emailMatches(c, email));
  if (filter.operator === "OR") return conditions.some((c) => emailMatches(c, email));
  if (filter.operator === "NOT") return !conditions.some((c) => emailMatches(c, email));
  const boxes = Object.keys(email.mailboxIds ?? {});
  const keywords = email.keywords ?? {};
  if (filter.inMailbox && !boxes.includes(filter.inMailbox)) return false;
  if (filter.inMailboxOtherThan && !boxes.some((b) => !filter.inMailboxOtherThan.includes(b))) return false;
  if (filter.hasKeyword && !keywords[filter.hasKeyword]) return false;
  if (filter.notKeyword && keywords[filter.notKeyword]) return false;
  return true;
}

/** Email/query over seeded mail: the filter, newest first, one row per thread when asked. */
function queryEmails(args) {
  let list = recordsOf("Email").filter((e) => emailMatches(args.filter, e));
  list = [...list].sort((a, b) => String(b.receivedAt).localeCompare(String(a.receivedAt)));
  if (args.collapseThreads) {
    const seen = new Set();
    list = list.filter((e) => !seen.has(e.threadId) && seen.add(e.threadId));
  }
  return list.map((e) => e.id);
}

// ---------------------------------------------------------------------------
// Mailbox metadata of the Inbox (see the header)
// ---------------------------------------------------------------------------

const INBOX_ID = "mb-inbox";
const METADATA_PROPERTIES = ["metadata", "privateMetadata"];
const metadataStore = { metadata: {}, privateMetadata: {} };

function resetMetadata(replacement = {}) {
  for (const property of METADATA_PROPERTIES) {
    const value = replacement[property];
    metadataStore[property] = value && typeof value === "object" && !Array.isArray(value) ? structuredClone(value) : {};
  }
}

const unescapeSegment = (segment) => segment.replace(/~1/g, "/").replace(/~0/g, "~");

/** Applies one Mailbox/set patch of the Inbox's metadata; returns an error type or null. */
function patchMetadata(path, value) {
  const [property, ...rest] = path.split("/");
  const segments = rest.map(unescapeSegment);
  if (!METADATA_PROPERTIES.includes(property)) return null; // other properties are not kept here
  if (segments.length === 0) {
    if (value === null || typeof value !== "object" || Array.isArray(value)) return "invalidProperties";
    metadataStore[property] = structuredClone(value);
    return null;
  }
  let parent = metadataStore[property];
  for (const segment of segments.slice(0, -1)) {
    const next = parent[segment];
    if (next === null || typeof next !== "object" || Array.isArray(next)) return "invalidPatch";
    parent = next;
  }
  const last = segments[segments.length - 1];
  if (value === null) delete parent[last];
  else parent[last] = structuredClone(value);
  return null;
}

let setCounter = 0;

/** Applies a JMAP /set patch to a record: "a/b/c" paths (~1 and ~0 escaped), null removes; missing parents are made. */
export function applyPatch(record, patch) {
  for (const [path, value] of Object.entries(patch ?? {})) {
    const segments = path.split("/").map(unescapeSegment);
    let parent = record;
    for (const segment of segments.slice(0, -1)) {
      if (parent[segment] === null || typeof parent[segment] !== "object") parent[segment] = {};
      parent = parent[segment];
    }
    const last = segments[segments.length - 1];
    if (value === null) delete parent[last];
    else parent[last] = structuredClone(value);
  }
  return record;
}

const ZONE_OFFSET_MS = { "Asia/Kolkata": 5.5 * 3600_000, UTC: 0, "Etc/UTC": 0 };

/** utcStart/utcEnd of a timed or all-day event (the zones the tests use; floating and all-day as UTC). */
export function eventUtcBounds(record) {
  if (record["@type"] !== "Event" || typeof record.start !== "string") return {};
  const offset = ZONE_OFFSET_MS[record.timeZone] ?? 0;
  const m = String(record.duration ?? "PT0S").match(/^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/) ?? [];
  const ms = ((((Number(m[1] ?? 0) * 7 + Number(m[2] ?? 0)) * 24 + Number(m[3] ?? 0)) * 60 + Number(m[4] ?? 0)) * 60 + Number(m[5] ?? 0)) * 1000;
  const start = Date.parse(`${record.start.slice(0, 19)}Z`) - offset;
  if (Number.isNaN(start)) return {};
  const iso = (t) => new Date(t).toISOString().replace(/\.\d+Z$/, "Z");
  return { utcStart: iso(start), utcEnd: iso(start + ms) };
}

/** The types whose /set the emulator keeps until the next reset (see the header). */
const KEPT_TYPES = new Set(["CalendarEvent", "ContactCard", "AddressBook", "SieveScript"]);

/** SieveScript/set: kept as the other kept types, then RFC 9661's activation on success. */
function setSieveScripts(args, accountId) {
  const result = setKeptRecords("SieveScript", args, accountId);
  const scripts = FIXTURES.SieveScript;
  for (const script of scripts) script.isActive ??= false;
  if (args.onSuccessDeactivateScript) for (const script of scripts) script.isActive = false;
  const ref = args.onSuccessActivateScript;
  if (typeof ref === "string") {
    const id = ref.startsWith("#") ? result.created?.[ref.slice(1)]?.id : ref;
    if (id) for (const script of scripts) script.isActive = script.id === id;
  }
  return result;
}

/** A FileNode/query filter over one node: parentId (null: the root) and name (contains, any case). */
function fileNodeMatches(filter, node) {
  if (!filter || typeof filter !== "object") return true;
  if (filter.operator) {
    const conditions = Array.isArray(filter.conditions) ? filter.conditions : [];
    if (filter.operator === "AND") return conditions.every((c) => fileNodeMatches(c, node));
    if (filter.operator === "OR") return conditions.some((c) => fileNodeMatches(c, node));
    if (filter.operator === "NOT") return !conditions.some((c) => fileNodeMatches(c, node));
    return true;
  }
  if ("parentId" in filter && (node.parentId ?? null) !== (filter.parentId ?? null)) return false;
  if (typeof filter.name === "string" && !fold(node.name).includes(fold(filter.name))) return false;
  return true;
}

/** "Menu.pdf" -> "Menu (2).pdf", the next free one among `taken`. */
function numberedName(name, taken) {
  const dot = name.lastIndexOf(".");
  const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
  for (let n = 2; ; n++) {
    const candidate = `${stem} (${n})${ext}`;
    if (!taken.has(candidate)) return candidate;
  }
}

/** FileNode/set over the seeded nodes, as Stalwart 1.0 answers it (see the header). */
function setFileNodes(args, accountId) {
  rememberStartingMailbox();
  const nodes = (FIXTURES.FileNode ??= []);
  const now = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  const siblings = (parentId, except) => new Set(nodes.filter((n) => (n.parentId ?? null) === (parentId ?? null) && n.id !== except).map((n) => n.name));
  const isFolder = (id) => nodes.some((n) => n.id === id && n.blobId == null);
  const created = {};
  const notCreated = {};
  for (const [key, value] of Object.entries(args.create ?? {})) {
    const parentId = value.parentId ?? null;
    if (parentId !== null && !isFolder(parentId)) {
      notCreated[key] = { type: "invalidProperties", properties: ["parentId"], description: "Parent ID does not exist or is not a folder" };
      continue;
    }
    let name = String(value.name ?? "");
    const taken = siblings(parentId);
    if (taken.has(name)) {
      if (args.onExists !== "rename") {
        notCreated[key] = { type: "alreadyExists", description: `A node named ${name} already exists` };
        continue;
      }
      name = numberedName(name, taken);
    }
    const blobId = value.blobId ?? null;
    const blob = blobId === null ? null : BLOBS.get(blobId);
    const id = `fn-new-${++setCounter}`;
    const node = {
      "@type": blobId === null ? "Directory" : "File", id, parentId, name,
      ...(blobId === null
        ? { blobId: null, size: 0 }
        : { blobId, mediaType: value.mediaType ?? value.type ?? blob?.type ?? "application/octet-stream", size: blob ? Buffer.byteLength(blob.data) : 0 }),
      created: now, modified: now,
      myRights: { mayRead: true, mayAddChildren: true, mayRename: true, mayDelete: true, mayModifyContent: true, mayShare: true },
      shareWith: null,
    };
    nodes.push(node);
    created[key] = { id, name, size: node.size, created: now, modified: now };
  }
  const updated = {};
  const notUpdated = {};
  for (const [id, patch] of Object.entries(args.update ?? {})) {
    const node = nodes.find((n) => n.id === id);
    if (!node) {
      notUpdated[id] = { type: "notFound" };
      continue;
    }
    const parentId = "parentId" in patch ? patch.parentId ?? null : node.parentId ?? null;
    if ("parentId" in patch && parentId !== null && !isFolder(parentId)) {
      notUpdated[id] = { type: "invalidProperties", properties: ["parentId"], description: "Parent ID does not exist or is not a folder" };
      continue;
    }
    const name = "name" in patch ? String(patch.name) : node.name;
    if (siblings(parentId, id).has(name)) {
      notUpdated[id] = { type: "alreadyExists", description: `A node named ${name} already exists` };
      continue;
    }
    applyPatch(node, patch);
    if ("blobId" in patch) {
      const blob = BLOBS.get(patch.blobId);
      node.size = blob ? Buffer.byteLength(blob.data) : node.size;
    }
    node.modified = now;
    updated[id] = null;
  }
  const destroyed = [];
  const notDestroyed = {};
  for (const id of args.destroy ?? []) {
    if (!nodes.some((n) => n.id === id)) {
      notDestroyed[id] = { type: "notFound" };
      continue;
    }
    const below = new Set([id]);
    for (let grew = true; grew;) {
      grew = false;
      for (const n of nodes) if (n.parentId && below.has(n.parentId) && !below.has(n.id)) { below.add(n.id); grew = true; }
    }
    if (below.size > 1 && !args.onDestroyRemoveChildren) {
      notDestroyed[id] = { type: "nodeHasChildren", description: "The folder is not empty" };
      continue;
    }
    for (let i = nodes.length - 1; i >= 0; i--) if (below.has(nodes[i].id)) nodes.splice(i, 1);
    destroyed.push(id);
  }
  const orNull = (o) => (Object.keys(o).length ? o : null);
  return {
    accountId, oldState: "s1", newState: "s1",
    created: orNull(created), updated: orNull(updated), destroyed: destroyed.length ? destroyed : null,
    notCreated: orNull(notCreated), notUpdated: orNull(notUpdated), notDestroyed: orNull(notDestroyed),
  };
}

/** A kept type's /set over the seeded records: kept until the next reset (see the header). */
function setKeptRecords(type, args, accountId) {
  rememberStartingMailbox();
  const records = (FIXTURES[type] ??= []);
  const created = {};
  for (const [key, value] of Object.entries(args.create ?? {})) {
    const id = `${type === "CalendarEvent" ? "new" : type === "ContactCard" ? "new-card" : type === "SieveScript" ? "new-script" : "new-book"}-${++setCounter}`;
    const record = { ...structuredClone(value), id };
    if (record["@type"] === "Event") record.baseEventId ??= id;
    Object.assign(record, eventUtcBounds(record));
    records.push(record);
    created[key] = { id, ...eventUtcBounds(record) };
  }
  const updated = {};
  const notUpdated = {};
  for (const [id, patch] of Object.entries(args.update ?? {})) {
    const record = records.find((r) => r.id === id);
    if (!record) {
      notUpdated[id] = { type: "notFound" };
      continue;
    }
    applyPatch(record, patch);
    Object.assign(record, eventUtcBounds(record));
    updated[id] = null;
  }
  const destroyed = [];
  const notDestroyed = {};
  for (const id of args.destroy ?? []) {
    const index = records.findIndex((r) => r.id === id);
    if (index < 0) {
      notDestroyed[id] = { type: "notFound" };
      continue;
    }
    records.splice(index, 1);
    destroyed.push(id);
  }
  const orNull = (o) => (Object.keys(o).length ? o : null);
  return {
    accountId, oldState: "s1", newState: "s1",
    created: orNull(created), updated: orNull(updated), destroyed: destroyed.length ? destroyed : null,
    notCreated: null, notUpdated: orNull(notUpdated), notDestroyed: orNull(notDestroyed),
  };
}

function answer(type, method, args) {
  const accountId = args.accountId ?? E2E_ACCOUNT_ID;
  switch (method) {
    case "echo":
      return args;
    case "get": {
      const singleton = SINGLETONS[type];
      if (singleton) {
        const wanted = args.ids ?? ["singleton"];
        return {
          accountId, state: "s1",
          list: wanted.includes("singleton") ? [{ id: "singleton", ...singleton }] : [],
          notFound: wanted.filter((id) => id !== "singleton"),
        };
      }
      const records = recordsOf(type);
      const ids = args.ids ?? null;
      let list = ids === null ? records : records.filter((r) => ids.includes(r.id));
      const wantedMetadata = type === "Mailbox" && Array.isArray(args.properties)
        ? METADATA_PROPERTIES.filter((p) => args.properties.includes(p))
        : [];
      if (wantedMetadata.length > 0) {
        list = list.map((r) => {
          const out = { ...r };
          for (const p of wantedMetadata) out[p] = r.id === INBOX_ID ? structuredClone(metadataStore[p]) : {};
          return out;
        });
      }
      return {
        accountId, state: "s1",
        list,
        notFound: ids === null ? [] : ids.filter((id) => !records.some((r) => r.id === id)),
      };
    }
    case "query": {
      const role = type === "Mailbox" ? args.filter?.role : undefined;
      const all = type === "Email" ? queryEmails(args)
        : type === "CalendarEvent" ? recordsOf(type).filter((r) => calendarEventMatches(args.filter, r)).map((r) => r.id)
        : type === "ContactCard" ? recordsOf(type).filter((r) => contactMatches(args.filter, r)).map((r) => r.id)
        : type === "Principal" ? recordsOf(type).filter((r) => principalMatches(args.filter, r)).map((r) => r.id)
        : type === "FileNode" ? recordsOf(type).filter((r) => fileNodeMatches(args.filter, r)).map((r) => r.id)
        : recordsOf(type).filter((r) => role === undefined || r.role === role).map((r) => r.id);
      const position = Math.max(0, Number(args.position ?? 0));
      const limit = args.limit == null ? all.length : Number(args.limit);
      return {
        accountId, queryState: "q1", canCalculateChanges: false, position,
        ids: all.slice(position, position + limit),
        ...(args.calculateTotal ? { total: all.length } : {}),
      };
    }
    case "getAvailability":
      return { accountId, list: [] };
    case "validate":
      return { accountId, error: null };
    case "changes":
      return {
        accountId, oldState: args.sinceState ?? "s1", newState: "s1", hasMoreChanges: false,
        created: [], updated: [], destroyed: [], ...(type === "Mailbox" ? { updatedProperties: null } : {}),
      };
    case "queryChanges":
      return { accountId, oldQueryState: args.sinceQueryState ?? "q1", newQueryState: "q1", added: [], removed: [], total: recordsOf(type).length };
    case "set": {
      if (type === "FileNode") return setFileNodes(args, accountId);
      if (type === "SieveScript") return setSieveScripts(args, accountId);
      if (KEPT_TYPES.has(type)) return setKeptRecords(type, args, accountId);
      const created = {};
      for (const key of Object.keys(args.create ?? {})) created[key] = { id: `new-${++setCounter}` };
      const updated = {};
      const notUpdated = {};
      for (const [id, patch] of Object.entries(args.update ?? {})) {
        if (type === "Mailbox" && id === INBOX_ID && patch && typeof patch === "object") {
          // all or none, as one Mailbox/set update
          const before = structuredClone(metadataStore);
          let refused = null;
          for (const [path, value] of Object.entries(patch)) {
            refused = patchMetadata(path, value);
            if (refused) break;
          }
          if (refused) {
            Object.assign(metadataStore, before);
            notUpdated[id] = { type: refused, description: refused === "invalidPatch" ? "A parent of the patched value does not exist" : "Not an object" };
            continue;
          }
        }
        updated[id] = null;
      }
      return {
        accountId, oldState: "s1", newState: "s1",
        created: Object.keys(created).length ? created : null,
        updated: Object.keys(updated).length ? updated : null,
        destroyed: args.destroy?.length ? args.destroy : null,
        notCreated: null, notUpdated: Object.keys(notUpdated).length ? notUpdated : null, notDestroyed: null,
      };
    }
    default:
      return { error: { type: "unknownMethod", description: `${type}/${method} is not part of the test server` } };
  }
}

/** One JMAP request's answer from the generic responder (exported for its unit tests). */
export function jmapAnswer(request) {
  const previous = new Map();
  const methodResponses = [];
  for (const call of Array.isArray(request?.methodCalls) ? request.methodCalls : []) {
    const [name, rawArgs, callId] = call;
    let args;
    try {
      args = resolveReferences(rawArgs, previous);
    } catch {
      methodResponses.push(["error", { type: "invalidResultReference" }, callId]);
      continue;
    }
    const [type, method] = String(name).split("/");
    const result = answer(type, method, args);
    if (result && result.error) {
      methodResponses.push(["error", result.error, callId]);
      continue;
    }
    methodResponses.push([name, result, callId]);
    previous.set(callId, { name, result });
  }
  return { methodResponses, sessionState: "s1" };
}

// ---------------------------------------------------------------------------
// HTTP helpers
// ---------------------------------------------------------------------------

function readBody(req) {
  return readBodyBytes(req).then((bytes) => bytes.toString("utf8"));
}

/** A request's body as bytes (an upload's), up to 5 MB. */
function readBodyBytes(req) {
  return new Promise((resolveBody, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > 5_000_000) {
        reject(new Error("body too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolveBody(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

/** ORG_APPEARANCE_PATH of web/lib/xploresuite/org-appearance.ts. */
export const APPEARANCE_PATH = "/api/xploresuite/appearance";
const NO_APPEARANCE = Object.freeze({ defaultTheme: null, lockTheme: false });

/** A test's appearance in the contract's shape: a theme id string or null, a boolean lock. */
export function appearanceOf(raw) {
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  return {
    defaultTheme: typeof r.defaultTheme === "string" && r.defaultTheme ? r.defaultTheme : null,
    lockTheme: r.lockTheme === true,
  };
}

function sendJson(res, status, body, headers = {}) {
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store", ...headers });
  res.end(JSON.stringify(body));
}

function sendHtml(res, status, html) {
  res.writeHead(status, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
  res.end(html);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

const base64url = (buffer) => buffer.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const token = (prefix) => `${prefix}-${base64url(randomBytes(18))}`;

// ---------------------------------------------------------------------------
// The server
// ---------------------------------------------------------------------------

export function createXsStalwart({ entries, prefixes, oauthClientId, suiteApps = false }) {
  const home = prefixes[0];
  const state = {
    scenario: "admin",
    suiteApps,
    codes: new Map(),
    access: new Map(),
    refresh: new Map(),
    revoked: [],
    log: [],
    appearance: { ...NO_APPEARANCE },
  };

  function reset() {
    state.scenario = "admin";
    state.suiteApps = suiteApps;
    state.codes.clear();
    state.access.clear();
    state.refresh.clear();
    state.revoked.length = 0;
    state.log.length = 0;
    state.appearance = { ...NO_APPEARANCE };
    resetMetadata();
    restoreStartingMailbox();
  }

  function issueTokens(grant) {
    const access = token("at");
    const refresh = token("rt");
    state.access.set(access, { ...grant, expiresAt: Date.now() + 3600_000 });
    state.refresh.set(refresh, { ...grant, access });
    return { access_token: access, token_type: "Bearer", expires_in: 3600, refresh_token: refresh, scope: grant.scope };
  }

  function bearer(req) {
    const header = req.headers.authorization ?? "";
    const match = /^Bearer\s+(.+)$/i.exec(header);
    if (!match) return null;
    const grant = state.access.get(match[1].trim());
    if (!grant || grant.expiresAt < Date.now()) return null;
    return grant;
  }

  function signInPage(res, status, params, error) {
    const hidden = Object.entries(params)
      .map(([k, v]) => `<input type="hidden" name="${escapeHtml(k)}" value="${escapeHtml(v)}">`)
      .join("");
    sendHtml(res, status, `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Sign in - test identity provider</title></head>
<body><main>
<h1>Sign in</h1>
${error ? `<p role="alert">${escapeHtml(error)}</p>` : ""}
<form method="post" action="/auth/authorize">
${hidden}
<label>Email <input name="username" type="email" autocomplete="username" required></label>
<label>Password <input name="password" type="password" autocomplete="current-password" required></label>
<button type="submit">Sign in</button>
</form>
</main></body></html>`);
  }

  /** The authorization request's own problems (empty: fine). */
  function authorizeProblems(params, origin) {
    const problems = [];
    if (params.response_type !== "code") problems.push("response_type must be code");
    if (params.client_id !== oauthClientId) problems.push(`unknown client_id ${params.client_id}`);
    if (params.redirect_uri !== `${origin}${home}/oauth/callback`) problems.push(`redirect_uri ${params.redirect_uri} is not registered`);
    if (!params.code_challenge || params.code_challenge_method !== "S256") problems.push("PKCE S256 is required");
    if (!params.state) problems.push("state is required");
    return problems;
  }

  async function stalwartRoute(req, res, url, origin) {
    const path = url.pathname;
    const method = req.method ?? "GET";

    if ((method === "GET" || method === "HEAD") && path === APPEARANCE_PATH) {
      return sendJson(res, 200, state.appearance, { "cache-control": "no-cache" });
    }

    if (method === "GET" && (path === "/.well-known/oauth-authorization-server" || path === "/.well-known/openid-configuration")) {
      return sendJson(res, 200, {
        issuer: origin,
        authorization_endpoint: "/auth/authorize",
        token_endpoint: "/auth/token",
        revocation_endpoint: "/auth/revoke",
        scopes_supported: ["openid", "email", "profile", "offline_access"],
        response_types_supported: ["code"],
        grant_types_supported: ["authorization_code", "refresh_token"],
        code_challenge_methods_supported: ["S256"],
        token_endpoint_auth_methods_supported: ["none"],
      });
    }

    if (path === "/auth/authorize") {
      const params = method === "POST"
        ? Object.fromEntries(new URLSearchParams(await readBody(req)))
        : Object.fromEntries(url.searchParams);
      const { username, password, ...request } = params;
      const problems = authorizeProblems(request, origin);
      if (problems.length) return sendHtml(res, 400, `<!DOCTYPE html><title>Bad request</title><p role="alert">${escapeHtml(problems.join("; "))}</p>`);
      if (method === "GET") return signInPage(res, 200, request, null);
      if (method !== "POST") return sendJson(res, 405, { error: "method_not_allowed" });
      if (username !== E2E_USER || password !== E2E_PASSWORD) return signInPage(res, 401, request, "Wrong email or password.");
      const code = token("code");
      state.codes.set(code, {
        clientId: request.client_id, redirectUri: request.redirect_uri, challenge: request.code_challenge,
        scope: request.scope ?? "", user: username, expiresAt: Date.now() + 60_000,
      });
      const target = new URL(request.redirect_uri);
      target.searchParams.set("code", code);
      target.searchParams.set("state", request.state);
      res.writeHead(302, { location: target.toString(), "cache-control": "no-store" });
      return res.end();
    }

    if (path === "/auth/token" && method === "POST") {
      const form = new URLSearchParams(await readBody(req));
      const grantType = form.get("grant_type");
      if (grantType === "authorization_code") {
        const code = form.get("code") ?? "";
        const grant = state.codes.get(code);
        state.codes.delete(code); // one attempt per code, right or wrong
        if (!grant || grant.expiresAt < Date.now()) return sendJson(res, 400, { error: "invalid_grant" });
        if (form.get("client_id") !== grant.clientId || form.get("redirect_uri") !== grant.redirectUri) {
          return sendJson(res, 400, { error: "invalid_grant", error_description: "client or redirect_uri differs from the authorization request" });
        }
        const verifier = form.get("code_verifier") ?? "";
        if (base64url(createHash("sha256").update(verifier).digest()) !== grant.challenge) {
          return sendJson(res, 400, { error: "invalid_grant", error_description: "PKCE verification failed" });
        }
        return sendJson(res, 200, issueTokens({ user: grant.user, clientId: grant.clientId, scope: grant.scope }));
      }
      if (grantType === "refresh_token") {
        const refresh = form.get("refresh_token") ?? "";
        const grant = state.refresh.get(refresh);
        if (!grant || form.get("client_id") !== grant.clientId) return sendJson(res, 400, { error: "invalid_grant" });
        // Rotation: the old refresh token and its access token stop working.
        state.refresh.delete(refresh);
        state.access.delete(grant.access);
        return sendJson(res, 200, issueTokens({ user: grant.user, clientId: grant.clientId, scope: grant.scope }));
      }
      return sendJson(res, 400, { error: "unsupported_grant_type" });
    }

    if (path === "/auth/revoke" && method === "POST") {
      const revokedToken = new URLSearchParams(await readBody(req)).get("token") ?? "";
      const refresh = state.refresh.get(revokedToken);
      if (refresh) {
        state.access.delete(refresh.access);
        state.refresh.delete(revokedToken);
      }
      state.access.delete(revokedToken);
      state.revoked.push(revokedToken);
      res.writeHead(200, { "cache-control": "no-store" });
      return res.end();
    }

    // Push: an open stream with a comment now and then (EventSource sends no bearer token).
    if (path.startsWith("/jmap/eventsource")) {
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" });
      res.write(": xs-e2e\n\n");
      const timer = setInterval(() => res.write(": ping\n\n"), 15_000);
      req.on("close", () => clearInterval(timer));
      return;
    }

    // Everything below needs a valid access token.
    const grant = bearer(req);
    const unauthorized = () => sendJson(res, 401, { type: "about:blank", status: 401, title: "Unauthorized" }, { "www-authenticate": 'Bearer realm="XploreSuite"' });

    if (method === "GET" && (path === "/.well-known/jmap" || path === "/jmap/session")) {
      return grant ? sendJson(res, 200, jmapSession({ suiteApps: state.suiteApps })) : unauthorized();
    }
    if (method === "POST" && (path === "/jmap" || path === "/jmap/")) {
      if (!grant) return unauthorized();
      let body;
      try {
        body = JSON.parse(await readBody(req));
      } catch {
        return sendJson(res, 400, { type: "urn:ietf:params:jmap:error:notJSON", status: 400 });
      }
      return sendJson(res, 200, jmapAnswer(body));
    }
    if (method === "GET" && path.startsWith("/jmap/download/")) {
      if (!grant) return unauthorized();
      const blob = BLOBS.get(decodeURIComponent(path.split("/")[4] ?? ""));
      if (!blob) return sendJson(res, 404, { type: "about:blank", status: 404, title: "Not Found" });
      res.writeHead(200, { "content-type": blob.type, "cache-control": "no-store" });
      return res.end(blob.data);
    }
    if (method === "POST" && path.startsWith("/jmap/upload/")) {
      if (!grant) return unauthorized();
      const data = await readBodyBytes(req);
      const blobId = token("blob");
      const type = req.headers["content-type"] ?? "application/octet-stream";
      // Kept (until the next reset), so a file made from it can be downloaded and previewed.
      rememberStartingMailbox();
      BLOBS.set(blobId, { type, data });
      return sendJson(res, 201, { accountId: E2E_ACCOUNT_ID, blobId, type, size: data.length });
    }
    if (method === "GET" && path === "/api/schema") {
      if (!grant) return unauthorized();
      if (state.scenario === "forbidden") return sendJson(res, 403, { type: "about:blank", status: 403, title: "Forbidden" });
      if (state.scenario === "schema-error") return sendJson(res, 500, { type: "about:blank", status: 500, title: "Internal Server Error" });
      return sendJson(res, 200, SCHEMA);
    }
    if (method === "GET" && path === "/api/account") {
      if (!grant) return unauthorized();
      if (state.scenario === "forbidden") return sendJson(res, 403, { type: "about:blank", status: 403, title: "Forbidden" });
      return sendJson(res, 200, {
        permissions: state.scenario === "setup" ? SETUP_PERMISSIONS : ADMIN_PERMISSIONS,
        edition: "community",
        locale: "en",
      });
    }

    return sendJson(res, 404, { type: "about:blank", status: 404, title: "Not Found" });
  }

  async function control(req, res, url) {
    const path = url.pathname.slice("/__xs-mock".length);
    if (path === "/reset" && req.method === "POST") {
      reset();
      return sendJson(res, 200, { ok: true });
    }
    if (path === "/scenario" && req.method === "POST") {
      const name = url.searchParams.get("name") ?? "";
      if (!["admin", "setup", "forbidden", "schema-error"].includes(name)) return sendJson(res, 400, { error: `unknown scenario ${name}` });
      state.scenario = name;
      return sendJson(res, 200, { ok: true, scenario: name });
    }
    if (path === "/suite-apps" && req.method === "POST") {
      state.suiteApps = url.searchParams.get("on") === "1";
      return sendJson(res, 200, { ok: true, suiteApps: state.suiteApps });
    }
    if (path === "/expire-access" && req.method === "POST") {
      state.access.clear();
      return sendJson(res, 200, { ok: true });
    }
    if (path === "/expire-all" && req.method === "POST") {
      state.access.clear();
      state.refresh.clear();
      return sendJson(res, 200, { ok: true });
    }
    if (path === "/appearance" && req.method === "POST") {
      const body = JSON.parse((await readBodyBytes(req)).toString("utf8") || "{}");
      state.appearance = appearanceOf(body);
      return sendJson(res, 200, state.appearance);
    }
    if (path === "/metadata" && req.method === "GET") {
      return sendJson(res, 200, metadataStore);
    }
    if (path === "/metadata" && req.method === "POST") {
      let body;
      try {
        body = JSON.parse(await readBody(req));
      } catch {
        return sendJson(res, 400, { error: "not JSON" });
      }
      resetMetadata(body ?? {});
      return sendJson(res, 200, metadataStore);
    }
    if (path === "/seed" && req.method === "POST") {
      let body;
      try {
        body = JSON.parse(await readBody(req));
      } catch {
        return sendJson(res, 400, { error: "not JSON" });
      }
      if (!body || typeof body !== "object" || typeof body.fixtures !== "object") return sendJson(res, 400, { error: "expected {fixtures, blobs}" });
      seedForTest(body);
      return sendJson(res, 200, { ok: true, types: Object.keys(body.fixtures) });
    }
    if (path === "/contacts" && req.method === "POST") {
      const { contactsSeed } = await import(pathToFileURL(join(HERE, "mock-contacts.ts")).href);
      const { fixtures, blobs } = contactsSeed();
      seedForTest({ fixtures, blobs });
      state.suiteApps = true;
      return sendJson(res, 200, { ok: true, cards: fixtures.ContactCard.length, principals: fixtures.Principal.length });
    }
    if (path === "/files" && req.method === "POST") {
      const { filesSeed } = await import(pathToFileURL(join(HERE, "mock-files.ts")).href);
      const { fixtures, blobs } = filesSeed();
      seedForTest({ fixtures, blobs });
      state.suiteApps = true;
      return sendJson(res, 200, { ok: true, nodes: fixtures.FileNode.length });
    }
    if (path === "/calendar" && req.method === "POST") {
      const now = Number(url.searchParams.get("now"));
      if (!Number.isFinite(now) || now <= 0) return sendJson(res, 400, { error: "now=<ms since the epoch> is required" });
      const { calendarSeed } = await import(pathToFileURL(join(HERE, "mock-calendar.ts")).href);
      const { fixtures, mid } = calendarSeed(now);
      seedForTest({ fixtures });
      state.suiteApps = true;
      return sendJson(res, 200, { ok: true, mid, events: fixtures.CalendarEvent.length });
    }
    if (path === "/log" && req.method === "GET") {
      return sendJson(res, 200, { scenario: state.scenario, requests: state.log, revoked: state.revoked, issuedRefreshTokens: [...state.refresh.keys()] });
    }
    return sendJson(res, 404, { error: "unknown control endpoint" });
  }

  return createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://placeholder");
    const origin = `http://${req.headers.host ?? `${HOST}`}`;
    const first = url.pathname.split("/")[1] ?? "";
    if (first === "__xs-mock") {
      control(req, res, url).catch((err) => {
        if (!res.headersSent) sendJson(res, 500, { error: String(err?.message ?? err) });
        else res.end();
      });
      return;
    }
    if (isReservedStalwartSegment(first)) {
      res.on("finish", () => {
        state.log.push({ method: req.method, path: url.pathname, status: res.statusCode });
        if (state.log.length > 2000) state.log.splice(0, state.log.length - 2000);
      });
      stalwartRoute(req, res, url, origin).catch((err) => {
        if (!res.headersSent) sendJson(res, 500, { error: String(err?.message ?? err) });
        else res.end();
      });
      return;
    }
    const { status, headers, body } = emulateStalwartRequest({ pathname: url.pathname, entries, prefixes, oauthClientId });
    res.writeHead(status, headers);
    res.end(req.method === "HEAD" ? undefined : body);
  });
}

async function main() {
  const argv = process.argv.slice(2);
  const seed = argValue(argv, "seed");
  if (seed) seedMailbox(await import(pathToFileURL(resolve(seed)).href));
  const bundle = argValue(argv, "bundle");
  const port = Number(argValue(argv, "port") ?? 14190);
  const prefixes = (argValue(argv, "prefixes") ?? "/webmail,/admin,/account").split(",").map((p) => p.trim()).filter(Boolean);
  const oauthClientId = argValue(argv, "oauth-client-id") ?? "xploresuite-web";
  const suiteAppsSeeded = argValue(argv, "suite-apps") === "seeded";
  const suiteApps = suiteAppsSeeded || argv.includes("--suite-apps") || argValue(argv, "suite-apps") === "on";
  if (suiteAppsSeeded) {
    seedMailbox(await import(pathToFileURL(join(HERE, "mock-calendar.ts")).href));
    seedMailbox(await import(pathToFileURL(join(HERE, "mock-contacts.ts")).href));
    seedMailbox(await import(pathToFileURL(join(HERE, "mock-files.ts")).href));
    seedMailbox({ fixtures: { SieveScript: [] } });
  }
  if (!bundle) {
    console.error("[xs-stalwart] --bundle=<zip or unpacked export> is required");
    process.exit(2);
  }
  let entries;
  try {
    entries = loadEntries(resolve(bundle));
  } catch (err) {
    console.error(`[xs-stalwart] cannot read the bundle ${bundle}: ${err.message}`);
    process.exit(2);
  }
  if (!entries.has("index.html")) {
    console.error(`[xs-stalwart] ${bundle} has no index.html at its root: not a Stalwart Application bundle`);
    process.exit(2);
  }
  const server = createXsStalwart({ entries, prefixes, oauthClientId, suiteApps });
  server.on("error", (err) => {
    console.error(`[xs-stalwart] ${err.message}`);
    process.exit(1);
  });
  server.listen(port, HOST, () => {
    console.log(`[xs-stalwart] ${bundle} (${entries.size} entries) at ${prefixes.map((p) => `http://${HOST}:${port}${p}/`).join(", ")}, client id ${oauthClientId}${suiteApps ? `, suite apps (calendars, contacts, files${suiteAppsSeeded ? "; calendar, contacts, directory and files seeded" : ""})` : ""}`);
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`[xs-stalwart] ${err.message}`);
    process.exit(2);
  });
}
