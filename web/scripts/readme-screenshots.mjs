#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
//
// The README's screenshots (docs/screenshots/*.png) of the REAL product: the server binary with its
// embedded office editor and admin, our web app, and a small business's demo data. Run on the build
// server, never on the Mac.
//
//   node scripts/readme-screenshots.mjs --dir=build/readme/instance --out=build/readme/shots \
//        [--binary=<path to the xploresuite binary>] [--port=18480] [--bundle=<web bundle zip>] \
//        [--only=mail,calendar,...] [--keep-running] [--debug]
//
// --dir: a throwaway instance of its own (data, config, logs, credentials.json, all below --dir).
//   The first run makes it: bootstrap, listeners moved to 127.0.0.1:<port> (HTTP) and <port>+1..+6
//   (SMTP, submissions, IMAPS, POP3S, ManageSieve, HTTPS), five users of kovalamspice.example, the
//   web app and office registered, then the demo data below. Later runs reuse it (and start it when
//   it is not running). Nothing outside --dir is touched; dev instance A (8080) is never used, and
//   its ports are refused. The bootstrap's own default listeners bind 127.0.0.2 so they never meet
//   instance A's.
// --bundle: the web app's files below /webmail, /admin and /account come from this Lite bundle
//   (Stalwart target) by request interception, as ui-real-shots.mjs --server=a does; without it the
//   binary's embedded web app is shown. The office editor is always the binary's.
// --keep-running: leave the instance up after the run (for another run); else it is stopped.
//
// Demo data (fictional; every address is at a reserved .example domain): Kovalam Spice Traders, a
// spice trading company in Kerala. Mail (a supplier's quote conversation, a GST invoice with its
// PDF and XLSX, a customer order, a team lunch invitation, a parcel notice, ...), two calendars
// with this week's meetings and deliveries, and Files with folders and office documents made from
// the editor's own blank templates (office/asset/templates).
//
// Output (--out): mail.png, mail-dark.png, calendar.png, files.png, docs.png, sheets.png,
// slides.png, admin.png, themes.png, palette-quantised by sharp (libimagequant) to stay small; the
// unprocessed captures are kept in <out>/raw/. 1440x900 CSS px at device scale 2, IST, en-US.
// Every run puts itself in the server's test slot ($XS_RUN test; default ~/bin/xs-run when it exists).
import { chromium } from "playwright";
import sharp from "sharp";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createServer } from "node:net";
import { homedir } from "node:os";
import { existsSync, mkdirSync, openSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { crc32, deflateRawSync } from "node:zlib";
import { collectZipEntries, emulateStalwartRequest, readZipFiles } from "./lite/lib.mjs";

const here = dirname(fileURLToPath(import.meta.url));

// Into the server's test slot first (xs-run waits for a free one); the inner run is marked.
const XS_RUN = process.env.XS_RUN || join(homedir(), "bin/xs-run");
if (!process.env.XS_README_SHOTS_IN_SLOT && existsSync(XS_RUN)) {
  const inner = spawn(XS_RUN, ["test", process.execPath, ...process.argv.slice(1)], {
    stdio: "inherit", detached: true, env: { ...process.env, XS_README_SHOTS_IN_SLOT: "1" },
  });
  for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) {
    process.on(sig, () => {
      try { process.kill(-inner.pid, sig); } catch { /* already gone */ }
      setTimeout(() => process.exit(1), 5000).unref();
    });
  }
  inner.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
  await new Promise(() => {});
}

const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const m = a.match(/^--([^=]+)(?:=(.*))?$/);
  return m ? [m[1], m[2] ?? "1"] : [a, "1"];
}));
function fail(msg) { console.error(`readme-screenshots: ${msg}`); process.exit(2); }
const log = (msg) => console.log(`readme-screenshots: ${msg}`);
if (!args.dir) fail("--dir=<instance dir> is needed (see the header)");
const DIR = resolve(args.dir);
const OUT = resolve(args.out || join(DIR, "..", "shots"));
const BINARY = resolve(args.binary || process.env.XS_BINARY || "../server/target/release/xploresuite");
const PORT = Number(args.port || 18480);
const BUNDLE = args.bundle ? resolve(args.bundle) : null;
const ONLY = args.only ? new Set(args.only.split(",")) : null;
const SCALE = Number(args.scale || 2);
if ([8080, 3077, 3078].includes(PORT) || PORT < 1024 || PORT > 65000) fail(`--port ${PORT} is not allowed (8080 is instance A)`);
const PORTS = { http: PORT, smtp: PORT + 1, submissions: PORT + 2, imaps: PORT + 3, pop3s: PORT + 4, sieve: PORT + 5, https: PORT + 6 };
const BASE = `http://127.0.0.1:${PORT}`; // scripts talk to the server here
const PUBLIC = `http://localhost:${PORT}`; // the browser's origin (the server's public URL)
const DOMAIN = "kovalamspice.example";
const CREDS_FILE = join(DIR, "credentials.json");
const PID_FILE = join(DIR, "server.pid");
const TEMPLATES = join(here, "..", "..", "office", "asset", "templates");

// ---- the instance ----------------------------------------------------------------------------

function portFree(port, host = "127.0.0.1") {
  return new Promise((ok) => {
    const srv = createServer();
    srv.once("error", () => ok(false));
    srv.listen(port, host, () => srv.close(() => ok(true)));
  });
}
function serverPid() {
  try {
    const pid = Number(readFileSync(PID_FILE, "utf8").trim());
    process.kill(pid, 0);
    return pid;
  } catch { return null; }
}
function startServer(env) {
  mkdirSync(join(DIR, "logs"), { recursive: true });
  mkdirSync(join(DIR, "tmp"), { recursive: true });
  const out = openSync(join(DIR, "logs", "server.out"), "a", 0o600);
  const child = spawn(BINARY, ["--config", join(DIR, "config.json")], {
    cwd: DIR, detached: true, stdio: ["ignore", out, out],
    env: {
      PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: join(DIR, "tmp") + "/",
      STALWART_HOSTNAME: "localhost", STALWART_PUBLIC_URL: PUBLIC,
      STALWART_RECOVERY_MODE_PORT: String(PORT), STALWART_RECOVERY_MODE_BIND: "127.0.0.1",
      // the default listeners of a new configuration: never on instance A's address
      XPLORESUITE_DEFAULT_BIND: "127.0.0.2",
      ...env,
    },
  });
  child.unref();
  writeFileSync(PID_FILE, String(child.pid));
  log(`server started (pid ${child.pid}), log ${join(DIR, "logs", "server.out")}`);
}
async function stopServer() {
  const pid = serverPid();
  if (!pid) return;
  process.kill(pid, "SIGTERM");
  for (let i = 0; i < 100 && serverPid(); i++) await sleep(300);
  if (serverPid()) process.kill(pid, "SIGKILL");
  await sleep(1000);
  log("server stopped");
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitUp(base, path = "/", timeout = 90_000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    try { await fetch(base + path, { signal: AbortSignal.timeout(3000) }); return; } catch { await sleep(500); }
  }
  fail(`the server did not answer on ${base} within ${timeout / 1000}s (see ${join(DIR, "logs", "server.out")})`);
}

const basic = (user, pw) => "Basic " + Buffer.from(`${user}:${pw}`).toString("base64");
async function http(base, method, path, auth, body, ctype = "application/json", soft = false) {
  const data = body === undefined ? undefined : (Buffer.isBuffer(body) || typeof body === "string" ? body : JSON.stringify(body));
  const r = await fetch(base + path, { method, headers: { Authorization: auth, ...(data !== undefined ? { "Content-Type": ctype } : {}) }, body: data });
  const text = await r.text();
  if (!r.ok && soft && text.includes("unknownCapability")) return { unknownCapability: true };
  if (!r.ok) fail(`${method} ${path} -> HTTP ${r.status}: ${text.slice(0, 400)}`);
  return text ? JSON.parse(text) : null;
}
const CORE = ["urn:ietf:params:jmap:core"];
// The server's own objects (x:...): urn:xploresuite:jmap, or urn:stalwart:jmap on a binary built
// before the rename; the first refused one is not tried again.
let ADMIN_CAPS = ["urn:xploresuite:jmap", "urn:stalwart:jmap"];
async function jmap(auth, calls, using = null, base = BASE) {
  let res;
  if (using) res = await http(base, "POST", "/jmap", auth, { using, methodCalls: calls });
  else {
    for (;;) {
      res = await http(base, "POST", "/jmap", auth, { using: [...CORE, ADMIN_CAPS[0]], methodCalls: calls }, "application/json", ADMIN_CAPS.length > 1);
      if (!res?.unknownCapability) break;
      ADMIN_CAPS = ADMIN_CAPS.slice(1);
    }
  }
  for (const [name, a, tag] of res.methodResponses) {
    if (name === "error") fail(`JMAP error in call ${tag}: ${JSON.stringify(a).slice(0, 400)}`);
    for (const key of ["notCreated", "notUpdated", "notDestroyed"]) {
      if (a[key] && Object.keys(a[key]).length) fail(`${name} (${tag}) ${key}: ${JSON.stringify(a[key]).slice(0, 600)}`);
    }
  }
  return res.methodResponses;
}

const USERS = [
  ["anitha", "Anitha Nair"], ["priya", "Priya Menon"], ["anil", "Anil Kumar"], ["suresh", "Suresh Babu"], ["meera", "Meera Krishnan"],
];
const pw = () => randomBytes(18).toString("base64").replace(/[^A-Za-z0-9]/g, "").slice(0, 24).padEnd(24, "x");

async function provision() {
  if (existsSync(join(DIR, "config.json"))) fail(`${DIR} has a config.json but no credentials.json: use a new --dir`);
  for (const [name, p] of Object.entries(PORTS)) if (!(await portFree(p))) fail(`port ${p} (${name}) is in use; choose another --port`);
  mkdirSync(DIR, { recursive: true, mode: 0o700 });
  const creds = { recovery: { user: "recovery", password: pw() }, admin: null, users: {} };
  for (const [u] of USERS) creds.users[u] = pw();
  const save = () => writeFileSync(CREDS_FILE, JSON.stringify(creds, null, 1), { mode: 0o600 });

  // 1. bootstrap mode (no config yet): the recovery admin sets up the domain and the data store
  startServer({ STALWART_RECOVERY_ADMIN: `${creds.recovery.user}:${creds.recovery.password}` });
  await waitUp(BASE);
  await sleep(2000);
  mkdirSync(join(DIR, "logs", "trace"), { recursive: true });
  const boot = await jmap(basic(creds.recovery.user, creds.recovery.password), [["x:Bootstrap/set", { update: { singleton: {
    defaultHostname: `mail.${DOMAIN}`, defaultDomain: DOMAIN, requestTlsCertificate: false, generateDkimKeys: true,
    dataStore: { "@type": "RocksDb", path: join(DIR, "data") + "/" },
    tracer: { "@type": "Log", path: join(DIR, "logs", "trace") + "/", prefix: "stalwart.log", ansi: false, enable: true },
  } } }, "0"]]);
  const extra = boot[0][1].updated.singleton || {};
  creds.admin = { user: extra.username || `admin@${DOMAIN}`, password: extra.secret };
  if (!creds.admin.password) fail("the bootstrap returned no admin password");
  save();
  await stopServer();
  if (!existsSync(join(DIR, "config.json"))) fail("the bootstrap wrote no config.json");

  // 2. configured: its default listeners are on 127.0.0.2 (8080 among them); move them all to ours
  startServer({});
  const boot2 = "http://127.0.0.2:8080";
  await waitUp(boot2);
  await sleep(3000);
  const adm = basic(creds.admin.user, creds.admin.password);
  const listeners = (await jmap(adm, [["x:NetworkListener/get", { properties: ["name", "bind"] }, "g"]], undefined, boot2))[0][1].list;
  const update = {};
  for (const l of listeners) {
    const port = PORTS[l.name];
    if (!port) fail(`unexpected listener ${l.name}`);
    update[l.id] = { bind: { [`127.0.0.1:${port}`]: true } };
  }
  await jmap(adm, [["x:NetworkListener/set", { update }, "u"]], undefined, boot2);
  await stopServer();
  startServer({});
  await waitUp(BASE);
  await sleep(3000);

  // 3. users, the web app and office, the OAuth client
  const domains = (await jmap(adm, [["x:Domain/query", {}, "q"], ["x:Domain/get", { "#ids": { resultOf: "q", name: "x:Domain/query", path: "/ids" }, properties: ["name"] }, "g"]]))[1][1].list;
  const domainId = domains.find((d) => d.name === DOMAIN)?.id || fail(`domain ${DOMAIN} not found`);
  const users = {};
  for (const [u, name] of USERS) {
    users[u] = { "@type": "User", name: u, domainId, description: name, credentials: { 0: { "@type": "Password", secret: creds.users[u] } }, roles: { "@type": "User" } };
  }
  await jmap(adm, [
    ["x:Account/set", { create: users }, "u"],
    ["x:OAuthClient/set", { create: { c0: { clientId: "xploresuite-web", description: "XploreSuite",
      redirectUris: { [`${PUBLIC}/webmail/oauth/callback`]: true }, postLogoutRedirectUris: { [`${PUBLIC}/webmail/`]: true },
      scopes: { mail: true, contacts: true, calendars: true, files: true } } } }, "o"],
    ["x:Application/set", { create: {
      webmail: { description: "XploreSuite", enable: true, resourceUrl: "embedded://xploresuite-web",
        urlPrefix: { "/webmail": true, "/admin": true, "/account": true }, unpackDirectory: join(DIR, "apps", "webmail"), oauthClientId: "xploresuite-web" },
      office: { description: "XploreSuite Office", enable: true, resourceUrl: "embedded://xploresuite-office",
        urlPrefix: { "/office": true }, unpackDirectory: join(DIR, "apps", "office") },
    } }, "a"],
    ["x:Action/set", { create: { up: { "@type": "UpdateApps" } } }, "x"],
  ]);
  save();
  log("users, applications and OAuth client registered");
  for (let i = 0; i < 120; i++) {
    const ok = await Promise.all(["/webmail/", "/office/"].map((p) => fetch(BASE + p).then((r) => r.ok, () => false)));
    if (ok.every(Boolean)) break;
    await sleep(1000);
  }
  await seed(creds);
  writeFileSync(join(DIR, "seeded"), new Date().toISOString() + "\n");
  return creds;
}

// ---- demo data ---------------------------------------------------------------------------------

const ME = { name: "Anitha Nair", email: `anitha@${DOMAIN}` };
const at = (domain, local, name) => ({ name, email: `${local}@${domain}` });
const RAJESH = at("malabarestates.example", "rajesh", "Rajesh Pillai");
const NOW = Date.now();
/** `daysAgo` days back at hh:mm IST; today's times are kept in the past. */
function ist(daysAgo, hh, mm) {
  const now = new Date(NOW + 5.5 * 3600_000);
  let t = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - daysAgo, hh, mm) - 5.5 * 3600_000;
  if (t > NOW - 10 * 60_000) t = NOW - (20 + hh) * 60_000; // later today: a little while ago instead
  return new Date(t);
}
/** The Monday of this week (IST) plus `day` days, at hh:mm, as a local JSCalendar date-time. */
function weekday(day, hh, mm) {
  const now = new Date(NOW + 5.5 * 3600_000);
  const monday = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - ((now.getUTCDay() + 6) % 7) + day, hh, mm);
  return new Date(monday).toISOString().slice(0, 19);
}

const MAILS = [
  // the quote: a conversation of four, newest first in the list and open in the reading pane
  { id: "quote-1", from: ME, to: [RAJESH], date: ist(4, 11, 20), subject: "Cardamom for December", seen: true, answered: true,
    text: "Namaskaram Rajesh,\n\nWe need about 500 kg of 8 mm bold green cardamom for December, with pepper and cloves if you have them. Could you send your rates?\n\nAnitha" },
  { id: "quote-2", from: RAJESH, to: [ME], date: ist(2, 16, 5), subject: "Re: Cardamom for December", seen: true, reply: "quote-1",
    text: "Namaskaram Anitha,\n\nYes, the December lot is good. I will send the revised rates after we speak tomorrow.\n\nRajesh" },
  { id: "quote-3", from: ME, to: [RAJESH], date: ist(1, 9, 40), subject: "Re: Cardamom for December", seen: true, answered: true, reply: "quote-2",
    text: "Thank you, Rajesh. Please include freight to the Kovalam warehouse in the quote.\n\nAnitha" },
  { id: "quote-4", from: RAJESH, to: [ME], date: ist(0, 10, 42), subject: "Re: Cardamom for December", seen: true, flagged: true, tags: ["green"], reply: "quote-3",
    text: "Namaskaram Anitha,\n\nFollowing our call, here are the revised rates for the December lot. Prices hold until 15 December, and freight to the Kovalam warehouse is included.\n\nCloves are short this month, so we can send 30 kg now and the rest in the second week. Please confirm by Friday so we can book the truck.\n\nGreen cardamom 8 mm: 500 kg at ₹2,180/kg = ₹10,90,000 (in stock)\nBlack pepper 550 GL: 200 kg at ₹640/kg = ₹1,28,000 (price up 4%)\nCloves: 50 kg at ₹1,120/kg = ₹56,000 (short 20 kg)\n\nWarm regards,\nRajesh Pillai\nMalabar Estates, Kumily" },
  { id: "gst", from: at(DOMAIN, "anil", "Anil Kumar"), to: [ME], date: ist(0, 9, 15), subject: "GST invoice KST/26-27/0187", tags: ["orange"],
    text: "Hi Anitha,\n\nThe invoice for ₹1,42,380 including 5% GST is attached, with the November purchases sheet. Please file it against the November purchases so it is in this month's GST return.\n\nAnil",
    attach: ["invoice-pdf", "purchases-xlsx"] },
  { id: "seabreeze", from: at("seabreezeresort.example", "kitchen", "Sea Breeze Resort Kitchen"), to: [ME], date: ist(1, 18, 20), subject: "Order: 25 kg cardamom, 10 kg pepper",
    text: "Hello,\n\nPlease send 25 kg of green cardamom and 10 kg of black pepper by Saturday morning, at the same rates as last month. Payment by bank transfer on delivery.\n\nChef Thomas\nSea Breeze Resort" },
  { id: "lunch", from: at(DOMAIN, "priya", "Priya Menon"), to: [at(DOMAIN, "team", "Team")], date: ist(1, 12, 5), subject: "Team lunch on Friday at 1:00", seen: true,
    text: "Hi all,\n\nI have booked a table for 9 near the lighthouse for Friday at 1:00. Reply by Thursday if you are vegetarian or bringing someone.\n\nPriya", attach: ["invite"] },
  { id: "labels", from: at(DOMAIN, "meera", "Meera Krishnan"), to: [ME], date: ist(2, 11, 30), subject: "New labels for the 100 g pepper packs", seen: true,
    text: "Anitha,\n\nThe printer sent the proofs for the new 100 g labels. They look right to me; comments by Wednesday please.\n\nMeera", attach: ["label-pdf"] },
  { id: "ship", from: at("packright.example", "dispatch", "PackRight Supplies"), to: [ME], date: ist(2, 15, 10), subject: "Shipped: order CC-77120, vacuum sealer bags", seen: true,
    text: "Your order CC-77120 has left our Kochi hub with Coastline Couriers. Tracking number CLC4471209IN; expected delivery in two days." },
  { id: "fssai", from: at(DOMAIN, "suresh", "Suresh Babu"), to: [ME], date: ist(3, 17, 45), subject: "FSSAI licence renewal due in January", seen: true, flagged: true, tags: ["red"],
    text: "Anitha,\n\nOur FSSAI licence is due for renewal on 14 January. I have the lab reports; can you sign the form this week?\n\nSuresh" },
  { id: "export", from: at("gulfharvest.example", "buying", "Gulf Harvest Foods"), to: [ME], date: ist(3, 14, 15), subject: "Enquiry: 2 tonnes of cardamom for Dubai",
    text: "Dear Ms Nair,\n\nWe are looking for 2 tonnes of 7 mm cardamom for January shipment to Jebel Ali. Please quote CIF with your lead time.\n\nBest regards,\nOmar Haddad\nGulf Harvest Foods" },
  { id: "bank", from: at("coastalbank.example", "alerts", "Coastal Co-operative Bank"), to: [ME], date: ist(4, 8, 0), subject: "Statement for November is ready", seen: true,
    text: "Your current account statement for November is ready in online banking. Closing balance ₹6,84,215." },
  { id: "dmarc", from: at(DOMAIN, "dmarc-reports", "DMARC reports"), to: [ME], date: ist(5, 5, 30), subject: `DMARC report for ${DOMAIN}`, seen: true,
    text: "Aggregate report for last week: 1,248 messages from your domain were checked and 100% passed SPF and DKIM alignment. No failures and no unknown senders." },
  { id: "weekly", from: at(DOMAIN, "priya", "Priya Menon"), to: [at(DOMAIN, "team", "Team")], date: ist(5, 18, 0), subject: "This week: 1,240 kg dispatched", seen: true,
    text: "Hi all,\n\n1,240 kg went out this week: 31 hotel orders, 14 retail restocks and the online shop. Thank you, everyone.\n\nPriya" },
  { id: "tasting", from: at("lighthousecafe.example", "hello", "Lighthouse Beach Cafe"), to: [ME], date: ist(6, 13, 25), subject: "Spice tasting evening on the 19th?", seen: true,
    text: "Hi Anitha,\n\nWould Kovalam Spice like to host a small tasting table at our Saturday evening market on the 19th? We would provide the table and the lights.\n\nDevika" },
];

function addr(a) { return `"${a.name.replace(/"/g, "")}" <${a.email}>`; }
const b64 = (buf) => Buffer.from(buf).toString("base64").replace(/.{76}/g, "$&\r\n");
const hdr = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s).toString("base64")}?=`);
function rawMail(m, files) {
  const boundary = `b-${m.id}-${randomBytes(6).toString("hex")}`;
  const lines = [
    `From: ${addr(m.from)}`, `To: ${m.to.map(addr).join(", ")}`, `Subject: ${hdr(m.subject)}`, `Date: ${m.date.toUTCString().replace("GMT", "+0000")}`,
    `Message-ID: <${m.id}@${DOMAIN}>`, "MIME-Version: 1.0",
  ];
  if (m.reply) lines.push(`In-Reply-To: <${m.reply}@${DOMAIN}>`, `References: ${refs(m).map((r) => `<${r}@${DOMAIN}>`).join(" ")}`);
  const text = ["Content-Type: text/plain; charset=utf-8", "Content-Transfer-Encoding: base64", "", b64(m.text)].join("\r\n");
  if (!m.attach) return Buffer.from([...lines, text].join("\r\n") + "\r\n");
  const parts = [text, ...m.attach.map((k) => {
    const f = files[k];
    return [`Content-Type: ${f.type}; name="${f.name}"`, `Content-Disposition: attachment; filename="${f.name}"`, "Content-Transfer-Encoding: base64", "", b64(f.data)].join("\r\n");
  })];
  return Buffer.from([...lines, `Content-Type: multipart/mixed; boundary="${boundary}"`, "", ...parts.map((p) => `--${boundary}\r\n${p}`), `--${boundary}--`, ""].join("\r\n"));
}
function refs(m) {
  const out = [];
  for (let r = m.reply; r; r = MAILS.find((x) => x.id === r)?.reply) out.unshift(r);
  return out;
}

/** The team lunch invitation (iMIP REQUEST); Friday of this week. */
function inviteIcs() {
  const stamp = (s) => s.replace(/[-:]/g, "");
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Kovalam Spice//Team//EN", "METHOD:REQUEST", "BEGIN:VEVENT",
    `UID:team-lunch@${DOMAIN}`, `DTSTAMP:${stamp(new Date(NOW).toISOString().slice(0, 19))}Z`,
    `DTSTART;TZID=Asia/Kolkata:${stamp(weekday(4, 13, 0))}`, `DTEND;TZID=Asia/Kolkata:${stamp(weekday(4, 14, 30))}`,
    "SUMMARY:Team lunch on Friday at 1:00", "LOCATION:Lighthouse Beach Cafe\\, Kovalam",
    `ORGANIZER;CN=Priya Menon:mailto:priya@${DOMAIN}`, `ATTENDEE;CN=${ME.name};PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:${ME.email}`,
    "END:VEVENT", "END:VCALENDAR", ""].join("\r\n");
}

// A small zip writer (deflate) for the office files.
function zip(entries) {
  const locals = []; const centrals = []; let off = 0;
  for (const [name, data] of entries) {
    const n = Buffer.from(name); const c = deflateRawSync(data); const crc = crc32(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(8, 8);
    lh.writeUInt16LE(0, 10); lh.writeUInt16LE(0x21, 12); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(c.length, 18);
    lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(n.length, 26); lh.writeUInt16LE(0, 28);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(8, 10);
    ch.writeUInt16LE(0, 12); ch.writeUInt16LE(0x21, 14); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(c.length, 20);
    ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(n.length, 28); ch.writeUInt32LE(off, 42);
    locals.push(lh, n, c); centrals.push(ch, n); off += 30 + n.length + c.length;
  }
  const cd = Buffer.concat(centrals); const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, end]);
}
/** A blank template with some parts replaced or added. */
function fromTemplate(file, parts) {
  const entries = readZipFiles(readFileSync(join(TEMPLATES, file)));
  for (const [k, v] of Object.entries(parts)) entries.set(k, Buffer.from(v));
  return zip([...entries]);
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// Word: paragraphs and one table, in direct formatting (the template has only Normal).
function docx(blocks) {
  const run = (t, o = {}) => `<w:r><w:rPr>${o.b ? "<w:b/>" : ""}${o.color ? `<w:color w:val="${o.color}"/>` : ""}${o.sz ? `<w:sz w:val="${o.sz}"/><w:szCs w:val="${o.sz}"/>` : ""}</w:rPr><w:t xml:space="preserve">${esc(t)}</w:t></w:r>`;
  const para = (t, o = {}) => `<w:p><w:pPr><w:spacing w:before="${o.before ?? 0}" w:after="${o.after ?? 160}" w:line="300" w:lineRule="auto"/>${o.jc ? `<w:jc w:val="${o.jc}"/>` : ""}</w:pPr>${run(t, o)}</w:p>`;
  const body = blocks.map((b) => {
    if (b.title) return para(b.title, { b: true, sz: 44, color: "1F3A5F", after: 80 });
    if (b.sub) return para(b.sub, { sz: 22, color: "5B6474", after: 320 });
    if (b.h) return para(b.h, { b: true, sz: 28, color: "1F3A5F", before: 240, after: 120 });
    if (b.table) {
      const widths = b.widths;
      const border = '<w:top w:val="single" w:sz="4" w:color="C9D1DE"/><w:left w:val="nil"/><w:bottom w:val="single" w:sz="4" w:color="C9D1DE"/><w:right w:val="nil"/><w:insideH w:val="single" w:sz="4" w:color="C9D1DE"/><w:insideV w:val="nil"/>';
      const rows = b.table.map((row, i) => `<w:tr>${row.map((cell, j) => `<w:tc><w:tcPr><w:tcW w:w="${widths[j]}" w:type="dxa"/>${i === 0 ? '<w:shd w:val="clear" w:color="auto" w:fill="E8EEF7"/>' : ""}</w:tcPr><w:p><w:pPr><w:spacing w:before="60" w:after="60"/>${j >= b.right ? '<w:jc w:val="right"/>' : ""}</w:pPr>${run(cell, { b: i === 0, sz: 20 })}</w:p></w:tc>`).join("")}</w:tr>`).join("");
      return `<w:tbl><w:tblPr><w:tblW w:w="${widths.reduce((a, c) => a + c, 0)}" w:type="dxa"/><w:tblBorders>${border}</w:tblBorders><w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${widths.map((w) => `<w:gridCol w:w="${w}"/>`).join("")}</w:tblGrid>${rows}</w:tbl>`;
    }
    return para(b.p, { sz: 22 });
  }).join("");
  return fromTemplate("blank.docx", {
    "word/document.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1300" w:bottom="1440" w:left="1300" w:header="720" w:footer="720" w:gutter="0"/><w:cols w:space="720"/><w:docGrid w:linePitch="360"/></w:sectPr></w:body></w:document>`,
  });
}

// Excel: one sheet; styles 0 normal, 1 header, 2 number, 3 rupees, 4 title, 5 total label, 6 total rupees.
function xlsx(sheetName, title, header, rows, widths, totals) {
  const col = (i) => String.fromCharCode(65 + i);
  const cell = (r, i, v, s) => {
    if (v && typeof v === "object") return `<c r="${col(i)}${r}" s="${s}"><f>${esc(v.f)}</f><v>${v.v}</v></c>`;
    if (typeof v === "number") return `<c r="${col(i)}${r}" s="${s}"><v>${v}</v></c>`;
    return `<c r="${col(i)}${r}" t="inlineStr" s="${s}"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
  };
  const xml = [];
  xml.push(`<row r="1" ht="24" customHeight="1">${cell(1, 0, title, 4)}</row>`);
  xml.push(`<row r="3">${header.map((h, i) => cell(3, i, h.label, 1)).join("")}</row>`);
  rows.forEach((row, k) => {
    const r = 4 + k;
    xml.push(`<row r="${r}">${row.map((v, i) => cell(r, i, v(r), header[i].style ?? 0)).join("")}</row>`);
  });
  const last = 3 + rows.length; const tr = last + 2;
  xml.push(`<row r="${tr}">${totals(last, tr).map(([i, v, s]) => cell(tr, i, v, s)).join("")}</row>`);
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><dimension ref="A1:${col(header.length - 1)}${tr}"/><sheetViews><sheetView tabSelected="1" workbookViewId="0"><pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="J2" sqref="J2"/></sheetView></sheetViews><sheetFormatPr baseColWidth="10" defaultRowHeight="18.5" customHeight="1"/><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${xml.join("")}</sheetData><pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/></worksheet>`;
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="3"><numFmt numFmtId="164" formatCode="#,##0"/><numFmt numFmtId="165" formatCode="&quot;₹&quot;#,##0"/><numFmt numFmtId="166" formatCode="dd mmm"/></numFmts><fonts count="3"><font><sz val="11"/><color theme="1"/><name val="Inter"/><family val="2"/></font><font><b/><sz val="11"/><color theme="1"/><name val="Inter"/><family val="2"/></font><font><b/><sz val="15"/><color rgb="FF1F3A5F"/><name val="Inter"/><family val="2"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8EEF7"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="3"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FF9AA8BD"/></bottom><diagonal/></border><border><left/><right/><top style="thin"><color rgb="FF1F3A5F"/></top><bottom style="double"><color rgb="FF1F3A5F"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"><alignment vertical="center"/></xf></cellStyleXfs><cellXfs count="8"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"><alignment vertical="center"/></xf><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"><alignment vertical="center"/></xf><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"><alignment vertical="center"/></xf><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"><alignment vertical="center"/></xf><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"><alignment vertical="center"/></xf><xf numFmtId="0" fontId="1" fillId="0" borderId="2" xfId="0" applyFont="1" applyBorder="1"><alignment vertical="center"/></xf><xf numFmtId="165" fontId="1" fillId="0" borderId="2" xfId="0" applyFont="1" applyBorder="1" applyNumberFormat="1"><alignment vertical="center"/></xf><xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"><alignment horizontal="left" vertical="center"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets><sheet name="${esc(sheetName)}" sheetId="1" r:id="rId1"/></sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`;
  return fromTemplate("blank.xlsx", { "xl/worksheets/sheet1.xml": sheet, "xl/styles.xml": styles, "xl/workbook.xml": workbook });
}

function purchasesXlsx() {
  const data = [
    [2, "Malabar Estates", "Green cardamom 8 mm", 120, 2150], [4, "Idukki Growers Co-op", "Black pepper 550 GL", 180, 615],
    [6, "Wayanad Spice Farm", "Cinnamon quills", 60, 370], [8, "Malabar Estates", "Green cardamom 7 mm", 90, 1980],
    [11, "Idukki Growers Co-op", "Cloves", 35, 1090], [13, "Wayanad Spice Farm", "Nutmeg with mace", 40, 705],
    [15, "Malabar Estates", "Green cardamom 8 mm", 150, 2165], [18, "Idukki Growers Co-op", "Black pepper 550 GL", 140, 628],
    [19, "Thekkady Organics", "Turmeric fingers", 200, 145], [21, "Malabar Estates", "Black pepper 500 GL", 100, 598],
    [23, "Thekkady Organics", "Dry ginger", 75, 260], [25, "Wayanad Spice Farm", "Cinnamon quills", 45, 375],
    [27, "Malabar Estates", "Green cardamom 8 mm", 110, 2180], [29, "Idukki Growers Co-op", "Cloves", 25, 1120],
  ];
  const header = [{ label: "Date", style: 7 }, { label: "Supplier" }, { label: "Item" }, { label: "Qty (kg)", style: 2 }, { label: "Rate (₹/kg)", style: 3 },
    { label: "Amount", style: 3 }, { label: "GST 5%", style: 3 }, { label: "Total", style: 3 }];
  const rows = data.map(([d, s, item, q, rate]) => {
    const amount = q * rate; const gst = Math.round(amount * 0.05);
    return [() => (Date.UTC(2026, 10, d) - Date.UTC(1899, 11, 30)) / 86400000, () => s, () => item, () => q, () => rate, (r) => ({ f: `D${r}*E${r}`, v: amount }), (r) => ({ f: `ROUND(F${r}*5%,0)`, v: gst }), (r) => ({ f: `F${r}+G${r}`, v: amount + gst })];
  });
  const sum = (i) => data.reduce((a, [, , , q, rate]) => { const amt = q * rate; const g = Math.round(amt * 0.05); return a + [q, 0, amt, g, amt + g][i]; }, 0);
  return xlsx("November", "Kovalam Spice Traders: November purchases", header, rows, [9, 21, 21, 9, 11, 12, 10, 12],
    (last, tr) => [[0, "Total", 5], [1, "", 5], [2, "", 5], [3, { f: `SUM(D4:D${last})`, v: sum(0) }, 5], [4, "", 5],
      [5, { f: `SUM(F4:F${last})`, v: sum(2) }, 6], [6, { f: `SUM(G4:G${last})`, v: sum(3) }, 6], [7, { f: `SUM(H4:H${last})`, v: sum(4) }, 6]].map(([i, v, s]) => [i, v, s]));
}
function priceListXlsx() {
  const data = [["Green cardamom 8 mm", "1 kg", 2650], ["Green cardamom 7 mm", "1 kg", 2420], ["Black pepper 550 GL", "1 kg", 790], ["Cloves", "1 kg", 1390],
    ["Cinnamon quills", "1 kg", 480], ["Nutmeg with mace", "1 kg", 890], ["Turmeric fingers", "1 kg", 210], ["Dry ginger", "1 kg", 340]];
  const header = [{ label: "Item" }, { label: "Pack" }, { label: "Price", style: 3 }];
  return xlsx("2027", "Hotel price list 2027", header, data.map(([a, b, c]) => [() => a, () => b, () => c]), [26, 10, 12], () => [[0, "Prices exclude GST", 0]]);
}

// PowerPoint: a title slide and bullet slides on the template's layouts 1 and 2.
function pptx(slides) {
  const P = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
  const grp = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';
  const sp = (id, name, ph, paras, rpr = "") => `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr>${ph}</p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>${paras.map((t) => `<a:p><a:r><a:rPr lang="en-GB" dirty="0"${rpr}/><a:t>${esc(t)}</a:t></a:r></a:p>`).join("")}</p:txBody></p:sp>`;
  const parts = {}; const ct = []; const ids = []; const rels = [];
  slides.forEach((s, i) => {
    const n = i + 1;
    const tree = s.subtitle !== undefined
      ? sp(2, "Title 1", '<p:ph type="ctrTitle"/>', [s.title], ' b="1"') + sp(3, "Subtitle 2", '<p:ph type="subTitle" idx="1"/>', [s.subtitle])
      : sp(2, "Title 1", '<p:ph type="title"/>', [s.title], ' b="1"') + sp(3, "Content 2", '<p:ph idx="1"/>', s.bullets);
    parts[`ppt/slides/slide${n}.xml`] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sld ${P}><p:cSld><p:spTree>${grp}${tree}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
    parts[`ppt/slides/_rels/slide${n}.xml.rels`] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout${s.subtitle !== undefined ? 1 : 2}.xml"/></Relationships>`;
    ct.push(`<Override PartName="/ppt/slides/slide${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`);
    ids.push(`<p:sldId id="${255 + n}" r:id="rId${100 + n}"/>`);
    rels.push(`<Relationship Id="rId${100 + n}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${n}.xml"/>`);
  });
  const t = readZipFiles(readFileSync(join(TEMPLATES, "blank.pptx")));
  parts["[Content_Types].xml"] = t.get("[Content_Types].xml").toString().replace(/<Override PartName="\/ppt\/slides\/slide1\.xml"[^>]*\/>/, ct.join(""));
  parts["ppt/presentation.xml"] = t.get("ppt/presentation.xml").toString().replace(/<p:sldIdLst>.*<\/p:sldIdLst>/, `<p:sldIdLst>${ids.join("")}</p:sldIdLst>`);
  parts["ppt/_rels/presentation.xml.rels"] = t.get("ppt/_rels/presentation.xml.rels").toString()
    .replace(/<Relationship Id="rId2"[^>]*slides\/slide1\.xml"\/>/, rels.join(""));
  return fromTemplate("blank.pptx", parts);
}
function exportPlanPptx() {
  return pptx([
    { title: "Export plan 2027", subtitle: "Kovalam Spice Traders · board review, December" },
    { title: "Where we sell today", bullets: ["Hotels and resorts in Kerala: 46% of revenue", "Retail packs (100 g, 250 g) in 38 stores", "Online shop: 1,900 orders this year", "First export trial: 400 kg of cardamom to Dubai"] },
    { title: "Targets for 2027", bullets: ["Gulf: 2 tonnes of cardamom a quarter through Jebel Ali", "Spices Board registration and an organic certificate for pepper", "A cold room for 8 tonnes at the Kovalam warehouse", "Two new growers in Idukki under contract"] },
    { title: "Next steps", bullets: ["Quote CIF Jebel Ali to Gulf Harvest Foods by 15 December", "FSSAI renewal and lab tests in January", "Hire an export coordinator"] },
  ]);
}
function procurementDocx() {
  return docx([
    { title: "December procurement plan" },
    { sub: "Kovalam Spice Traders · prepared by Anitha Nair for the operations team" },
    { h: "Summary" },
    { p: "December is our busiest month: the Christmas and New Year orders from hotels, and the first export lot for Gulf Harvest Foods. This plan sets what we buy, from whom, and when each lot reaches the Kovalam warehouse." },
    { h: "Purchases" },
    { table: [["Item", "Supplier", "Quantity", "Rate", "Delivery"],
      ["Green cardamom 8 mm", "Malabar Estates", "500 kg", "₹2,180/kg", "12 Dec"],
      ["Black pepper 550 GL", "Malabar Estates", "200 kg", "₹640/kg", "12 Dec"],
      ["Cloves", "Idukki Growers Co-op", "50 kg", "₹1,120/kg", "9 and 16 Dec"],
      ["Cinnamon quills", "Wayanad Spice Farm", "80 kg", "₹380/kg", "15 Dec"],
      ["Nutmeg with mace", "Wayanad Spice Farm", "60 kg", "₹720/kg", "15 Dec"]], widths: [2600, 2500, 1300, 1500, 1400], right: 2 },
    { h: "Deliveries and storage" },
    { p: "Every lot is checked at the warehouse on arrival: moisture under 10%, colour and size grading, and samples for the FSSAI lab. Pepper and cloves go to the dry store; cardamom goes to the cold room until it is packed." },
    { h: "Open questions" },
    { p: "Cloves are short this month: Rajesh can send 30 kg now and the rest in the second week. Confirm the truck booking with Malabar Estates by Friday, and ask Wayanad Spice Farm for a sample of the new cinnamon grade." },
  ]);
}
function simpleDocx(title, sub, paras) {
  return docx([{ title }, { sub }, ...paras.flatMap(([h, p]) => [{ h }, { p }])]);
}

/** A one-page PDF with a few lines of text (Helvetica). */
function pdf(lines) {
  const text = lines.map(([size, t], i) => `BT /F1 ${size} Tf 56 ${780 - i * 26} Td (${t.replace(/[()\\]/g, "\\$&")}) Tj ET`).join("\n");
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    `<< /Length ${Buffer.byteLength(text)} >>\nstream\n${text}\nendstream`,
  ];
  let out = "%PDF-1.4\n"; const offs = [];
  objs.forEach((o, i) => { offs.push(Buffer.byteLength(out)); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = Buffer.byteLength(out);
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}
const invoicePdf = () => pdf([[20, "Kovalam Spice Traders"], [12, "Tax invoice KST/26-27/0187"], [11, "Lighthouse Road, Kovalam, Kerala 695527"], [11, ""],
  [11, "November purchases, 14 lots, 1,370 kg"], [11, "Taxable value: Rs 1,35,600"], [11, "GST 5%: Rs 6,780"], [12, "Total: Rs 1,42,380"]]);

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const PPTX = "application/vnd.openxmlformats-officedocument.presentationml.presentation";

async function seed(creds) {
  const me = basic(`anitha@${DOMAIN}`, creds.users.anitha);
  const session = await http(BASE, "GET", "/jmap/session", me);
  const acc = session.primaryAccounts["urn:ietf:params:jmap:mail"];
  const upload = async (data, type) => (await http(BASE, "POST", `/jmap/upload/${acc}/`, me, data, type)).blobId;
  const MAIL = [...CORE, "urn:ietf:params:jmap:mail", "urn:ietf:params:jmap:submission"];

  // mail: the folders, the messages (imported as received), the sender name
  const boxes = (await jmap(me, [["Mailbox/get", { accountId: acc, properties: ["name", "role"] }, "m"]], MAIL))[0][1].list;
  const role = (r) => boxes.find((b) => b.role === r)?.id || fail(`no ${r} mailbox`);
  await jmap(me, [["Mailbox/set", { accountId: acc, create: { s: { name: "Suppliers" }, g: { name: "GST filings" }, e: { name: "Export" } } }, "c"]], MAIL);
  const files = {
    "invoice-pdf": { name: "KST-26-27-0187.pdf", type: "application/pdf", data: invoicePdf() },
    "purchases-xlsx": { name: "November purchases.xlsx", type: XLSX, data: purchasesXlsx() },
    "label-pdf": { name: "Pepper 100 g label proof.pdf", type: "application/pdf", data: pdf([[22, "Kovalam Spice"], [14, "Black pepper 550 GL, 100 g"], [11, "Proof 2 for print"]]) },
    invite: { name: "invite.ics", type: "text/calendar; method=REQUEST", data: Buffer.from(inviteIcs()) },
  };
  const create = {};
  for (const m of MAILS) {
    const blobId = await upload(rawMail(m, files), "message/rfc822");
    const keywords = {};
    if (m.seen || m.from === ME) keywords.$seen = true;
    if (m.flagged) keywords.$flagged = true;
    if (m.answered) keywords.$answered = true;
    for (const t of m.tags ?? []) keywords[`$label:${t}`] = true;
    create[m.id] = { blobId, mailboxIds: { [role(m.from === ME ? "sent" : "inbox")]: true }, keywords, receivedAt: m.date.toISOString().replace(/\.\d+Z$/, "Z") };
  }
  await jmap(me, [["Email/import", { accountId: acc, emails: create }, "i"]], MAIL);
  const ident = (await jmap(me, [["Identity/get", { accountId: acc }, "g"]], MAIL))[0][1].list;
  if (ident[0]) await jmap(me, [["Identity/set", { accountId: acc, update: { [ident[0].id]: { name: ME.name } } }, "s"]], MAIL);
  log(`mail: ${MAILS.length} messages`);

  // calendar: the default calendar renamed, a second one for deliveries, this week's events
  const CAL = [...CORE, "urn:ietf:params:jmap:calendars"];
  const cals = (await jmap(me, [["Calendar/get", { accountId: acc, properties: ["name"] }, "c"]], CAL))[0][1].list;
  const work = cals[0].id;
  const made = await jmap(me, [["Calendar/set", { accountId: acc, update: { [work]: { name: "Kovalam Spice", color: "#4f46e5" } },
    create: { d: { name: "Deliveries", color: "#d97706" } } }, "c"]], CAL);
  const deliveries = made[0][1].created.d.id;
  const ev = (cal, day, hh, mm, dur, title, location, extra = {}) => ({
    "@type": "Event", calendarIds: { [cal]: true }, title, start: weekday(day, hh, mm), timeZone: "Asia/Kolkata", duration: dur,
    ...(location ? { locations: { l: { "@type": "Location", name: location } } } : {}), ...extra,
  });
  const events = [
    ev(work, 0, 9, 30, "PT30M", "Morning dispatch check", "Warehouse", { recurrenceRules: [{ "@type": "RecurrenceRule", frequency: "weekly", byDay: ["mo", "tu", "we", "th", "fr"].map((day) => ({ "@type": "NDay", day })), count: 15 }] }),
    ev(work, 0, 11, 0, "PT1H", "Call with Rajesh: December rates", "Phone"),
    ev(work, 0, 15, 0, "PT1H", "GST filing review with Anil", "Office"),
    ev(deliveries, 1, 10, 30, "PT1H30M", "Quality check: cardamom lot 14", "Warehouse"),
    ev(work, 1, 14, 0, "PT1H", "Label proofs: 100 g pepper packs", "Office"),
    ev(work, 2, 11, 0, "PT1H30M", "Sea Breeze Resort: tasting menu", "Sea Breeze Resort"),
    ev(work, 2, 16, 0, "PT1H", "FSSAI renewal: lab reports", "Office"),
    ev(work, 3, 10, 0, "PT1H", "Export call: Gulf Harvest Foods", "Video call"),
    ev(deliveries, 3, 15, 30, "PT1H", "Truck booking: Malabar Estates lot", "Warehouse"),
    ev(work, 4, 13, 0, "PT1H30M", "Team lunch", "Lighthouse Beach Cafe"),
    ev(work, 4, 16, 0, "PT1H", "Weekly accounts close", "Office"),
    ev(deliveries, 5, 8, 0, "PT1H", "Sea Breeze delivery: cardamom, pepper", "Sea Breeze Resort"),
    ev(deliveries, 5, 11, 30, "PT1H", "PackRight bags arrive", "Warehouse"),
  ];
  await jmap(me, [["CalendarEvent/set", { accountId: acc, create: Object.fromEntries(events.map((e, i) => [`e${i}`, e])) }, "e"]], CAL);
  log(`calendar: ${events.length} events`);

  // files: folders, office documents, PDFs
  const FILES = [...CORE, "urn:ietf:params:jmap:filenode"];
  const docs = [
    [null, "December procurement plan.docx", DOCX, procurementDocx()],
    [null, "November purchases.xlsx", XLSX, purchasesXlsx()],
    [null, "Export plan 2027.pptx", PPTX, exportPlanPptx()],
    [null, "Hotel price list 2027.xlsx", XLSX, priceListXlsx()],
    [null, "Warehouse checklist.docx", DOCX, simpleDocx("Warehouse checklist", "For every lot that arrives", [["On arrival", "Weigh the lot, check the seal and the supplier's slip, and note the moisture reading."], ["Storage", "Cardamom to the cold room; pepper, cloves and cinnamon to the dry store."]])],
    ["Invoices", "KST-26-27-0187.pdf", "application/pdf", invoicePdf()],
    ["Invoices", "KST-26-27-0186.pdf", "application/pdf", pdf([[20, "Kovalam Spice Traders"], [12, "Tax invoice KST/26-27/0186"]])],
    ["Suppliers", "Supplier agreement - Malabar Estates.docx", DOCX, simpleDocx("Supply agreement", "Kovalam Spice Traders and Malabar Estates", [["Term", "One year from 1 January, renewed unless either side gives 60 days' notice."], ["Quality", "Green cardamom of 7 mm and above, moisture under 10%."]])],
    ["Marketing", "Label proof - pepper 100 g.pdf", "application/pdf", files["label-pdf"].data],
    ["Team", "Leave plan December.xlsx", XLSX, xlsx("Leave", "Leave plan, December", [{ label: "Name" }, { label: "From" }, { label: "To" }],
      [["Priya Menon", "22 Dec", "26 Dec"], ["Suresh Babu", "29 Dec", "2 Jan"], ["Meera Krishnan", "24 Dec", "25 Dec"]].map((r) => r.map((v) => () => v)), [22, 10, 10], () => [[0, "", 0]])],
  ];
  const create2 = {};
  for (const name of ["Invoices", "Suppliers", "Marketing", "Team"]) create2[`dir-${name}`] = { "@type": "Directory", name, parentId: null };
  let k = 0;
  for (const [dir, name, type, data] of docs) {
    create2[`f${k++}`] = { "@type": "File", name, parentId: dir ? `#dir-${dir}` : null, blobId: await upload(data, type), mediaType: type };
  }
  await jmap(me, [["FileNode/set", { accountId: acc, create: create2 }, "f"]], FILES);
  log(`files: 4 folders, ${docs.length} files`);
}

// ---- capture -----------------------------------------------------------------------------------

const ROW = '[data-testid="email-list-item"], [data-thread-keys]';
const READER = 'section[aria-label="Reading pane"]';
const THEMES = [["calm-indigo", "Calm Indigo"], ["crisp-grid", "Crisp Grid"], ["friendly-rounded", "Friendly Rounded"], ["bold-navy", "Bold Navy"], ["paper-ink", "Paper Ink"]];
const problems = [];

async function bundleRoutes(ctx) {
  if (!BUNDLE) return;
  const entries = statSync(BUNDLE).isFile() ? readZipFiles(readFileSync(BUNDLE)) : new Map(collectZipEntries(BUNDLE).map(({ name, data }) => [name, data]));
  const live = await (await fetch(`${BASE}/webmail/`)).text();
  const clientId = (live.match(/<meta[^>]+name="oauth-client-id"[^>]+content="([^"]*)"/) || [])[1] || "xploresuite-web";
  const prefixes = ["/webmail", "/admin", "/account"];
  await ctx.route((u) => u.origin === PUBLIC && prefixes.some((p) => u.pathname === p || u.pathname.startsWith(p + "/")), (route) => {
    const r = emulateStalwartRequest({ pathname: new URL(route.request().url()).pathname, entries, prefixes, oauthClientId: clientId });
    return route.fulfill({ status: r.status, headers: r.headers, body: r.body });
  });
}

async function newPage(browser, theme, mode) {
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 }, deviceScaleFactor: SCALE, colorScheme: mode,
    serviceWorkers: "block", timezoneId: "Asia/Kolkata", locale: "en-US",
  });
  await bundleRoutes(ctx);
  await ctx.addInitScript(([t, m]) => {
    try {
      localStorage.setItem("xs-style", t);
      if (!localStorage.getItem("xs-theme-stamp")) localStorage.setItem("xs-theme", m);
      localStorage.setItem("pwa-install-dismissed", "1");
      const stored = JSON.parse(localStorage.getItem("settings-storage") || "null");
      const state = { ...(stored?.state ?? {}), onboardingCompleted: true, tourCompleted: true };
      localStorage.setItem("settings-storage", JSON.stringify({ state, version: stored?.version ?? 18 }));
    } catch { /* storage off */ }
  }, [theme, mode]);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => problems.push(`${theme}/${mode} page error: ${e.message.split("\n")[0]}`));
  return page;
}

async function signIn(page, user, password) {
  await page.goto(`${PUBLIC}/webmail/`, { waitUntil: "load", timeout: 120_000 });
  for (let i = 0; i < 60 && !(await page.locator("#password").isVisible().catch(() => false)); i++) {
    const b = page.getByRole("button", { name: /^sign in$/i });
    if ((await b.isVisible().catch(() => false)) && (await b.isEnabled().catch(() => false))) await b.click().catch(() => {});
    await page.waitForTimeout(500);
  }
  await page.waitForSelector("#password", { state: "visible", timeout: 60_000 });
  const u = page.locator("#username");
  if ((await u.isVisible()) && !(await u.inputValue())) await u.fill(user);
  await page.locator("#password").fill(password);
  await page.locator("#submit-btn").click();
  try { await page.waitForSelector("#allow-btn", { timeout: 4000 }); await page.locator("#allow-btn").click(); } catch { /* no consent step */ }
  await page.waitForURL((x) => x.pathname.startsWith("/webmail") && !/oauth|\/auth\/|\/login\/?$/.test(x.pathname), { timeout: 60_000 });
  await page.waitForLoadState("load");
}

/** No spinner, skeleton or busy region left, then a quiet moment. */
async function quiet(page, ms = 1500) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => {
    const busy = [...document.querySelectorAll('.animate-spin, [aria-busy="true"], [data-testid$="skeleton"], [data-testid$="-loading"], [data-testid="loading"]')];
    return !busy.some((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
  }, null, { timeout: 60_000 }).catch(() => problems.push(`${page.url()}: something still loading after 60 s`));
  await page.mouse.move(2, 898);
  await page.waitForTimeout(ms);
}

async function ensureTheme(page, theme, mode, path) {
  const got = await page.evaluate(() => [document.documentElement.getAttribute("data-xs-theme"), document.documentElement.getAttribute("data-xs-mode")]);
  if (got[0] === theme && got[1] === mode) return;
  if (got[0] !== theme) {
    await page.goto(`${PUBLIC}/webmail/settings/appearance`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("[data-testid=xs-theme-picker]", { timeout: 60_000 });
    await page.locator(`[data-testid=xs-theme-picker] [data-theme-id="${theme}"]`).click();
    await page.waitForFunction((t) => document.documentElement.getAttribute("data-xs-theme") === t, theme, { timeout: 15_000 });
    await page.waitForTimeout(2500);
    await page.goto(PUBLIC + path, { waitUntil: "domcontentloaded" });
  }
  const now = await page.evaluate(() => [document.documentElement.getAttribute("data-xs-theme"), document.documentElement.getAttribute("data-xs-mode")]);
  if (now[0] !== theme || now[1] !== mode) problems.push(`${path}: shows ${now.join("/")}, wanted ${theme}/${mode}`);
}

async function shoot(page, name) {
  mkdirSync(join(OUT, "raw"), { recursive: true });
  const raw = join(OUT, "raw", `${name}.png`);
  await page.screenshot({ path: raw });
  log(`captured ${raw}`);
  return raw;
}

async function mailShot(browser, creds, theme, mode, name) {
  const page = await newPage(browser, theme, mode);
  try {
    await signIn(page, `anitha@${DOMAIN}`, creds.users.anitha);
    await page.goto(`${PUBLIC}/webmail/mail`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector(ROW, { timeout: 120_000 });
    await ensureTheme(page, theme, mode, "/webmail/mail");
    await page.waitForSelector(ROW, { timeout: 120_000 });
    await quiet(page);
    for (let attempt = 0; attempt < 4; attempt++) {
      await page.locator(ROW).filter({ hasText: "Rajesh" }).first().click();
      await page.waitForSelector(`${READER} h1, ${READER} h2, ${READER} [data-testid="thread-email-row"]`, { timeout: 60_000 });
      await page.waitForTimeout(800);
      if ((await page.locator(READER).innerText().catch(() => "")).includes("Rajesh")) break;
    }
    await quiet(page, 2000);
    return await shoot(page, name);
  } finally { await page.context().close(); }
}

async function appShots(browser, creds, want) {
  const page = await newPage(browser, "calm-indigo", "light");
  const out = {};
  try {
    await signIn(page, `anitha@${DOMAIN}`, creds.users.anitha);
    await ensureTheme(page, "calm-indigo", "light", "/webmail/mail");
    if (want("calendar")) {
      await page.goto(`${PUBLIC}/webmail/calendar`, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(4000);
      const week = page.getByRole("button", { name: /^week$/i }).or(page.getByRole("radio", { name: /^week$/i })).or(page.getByRole("tab", { name: /^week$/i }));
      if (await week.count()) await week.first().click(); else await page.keyboard.press("w");
      await page.getByText("Call with Rajesh").first().waitFor({ timeout: 60_000 }).catch(() => problems.push("calendar: the seeded events did not show"));
      await quiet(page, 2000);
      out.calendar = await shoot(page, "calendar");
    }
    if (want("files") || want("docs") || want("sheets") || want("slides")) {
      const openFiles = async () => {
        await page.goto(`${PUBLIC}/webmail/files`, { waitUntil: "domcontentloaded" });
        await page.getByText("December procurement plan.docx").first().waitFor({ timeout: 60_000 });
        await quiet(page, 2000);
      };
      await openFiles();
      if (want("files")) out.files = await shoot(page, "files");
      for (const [key, file] of [["docs", "December procurement plan.docx"], ["sheets", "November purchases.xlsx"], ["slides", "Export plan 2027.pptx"]]) {
        if (!want(key)) continue;
        await openFiles();
        await page.getByText(file).first().dblclick();
        let ready = false;
        for (let i = 0; i < 240 && !ready; i++) {
          const e = page.locator("[data-testid=xs-office-editor]");
          ready = (await e.count()) > 0 && (await e.getAttribute("data-phase")) === "ready";
          if (!ready) await page.waitForTimeout(500);
        }
        if (!ready) problems.push(`${key}: the office editor did not report ready`);
        await page.waitForTimeout(5000);
        if (key === "docs") {
          // the editor opens at a large zoom (141%) and draws its own UI (no DOM controls): press its
          // status bar's zoom-out (-) a few times, slowly, as a pointer does
          for (let n = 0; n < Number(args["docs-zoom-steps"] || 4); n++) {
            await page.mouse.move(925, 875); await page.waitForTimeout(150);
            await page.mouse.down(); await page.waitForTimeout(120); await page.mouse.up();
            await page.waitForTimeout(600);
          }
          if (args.debug) await shoot(page, "docs-zoom");
          await page.mouse.move(1200, 600);
          await page.mouse.wheel(0, Number(args["docs-scroll"] || 0));
          await page.waitForTimeout(800);
          await page.mouse.move(2, 898);
          await page.waitForTimeout(1500);
        }
        await page.mouse.move(2, 898);
        out[key] = await shoot(page, key);
      }
    }
  } finally { await page.context().close(); }
  if (want("admin")) {
    const adm = await newPage(browser, "calm-indigo", "light");
    try {
      await signIn(adm, creds.admin.user, creds.admin.password);
      await adm.goto(`${PUBLIC}/admin`, { waitUntil: "domcontentloaded" });
      await adm.waitForTimeout(5000);
      await quiet(adm, 3000);
      out.admin = await shoot(adm, "admin");
    } finally { await adm.context().close(); }
  }
  return out;
}

/** The five themes' inboxes, light: three over two, each captioned. */
async function themesComposite(browser, shots) {
  const img = (f) => `data:image/png;base64,${readFileSync(f).toString("base64")}`;
  const tile = ([id, label]) => `<figure><img src="${img(shots[id])}"><figcaption>${label}</figcaption></figure>`;
  const html = `<!doctype html><html><head><style>
    body{margin:0;background:#eef0f4;font:600 15px/1.2 system-ui,sans-serif;color:#1f2937}
    .grid{display:flex;flex-wrap:wrap;justify-content:center;gap:22px 20px;padding:26px 24px;width:1440px;box-sizing:border-box}
    figure{margin:0;width:450px} img{display:block;width:450px;border-radius:8px;box-shadow:0 1px 3px rgba(0,0,0,.18),0 6px 18px rgba(0,0,0,.08)}
    figcaption{text-align:center;margin-top:9px}</style></head>
    <body><div class="grid">${THEMES.map(tile).join("")}</div></body></html>`;
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: SCALE });
  try {
    await page.setContent(html);
    await page.waitForTimeout(300);
    const raw = join(OUT, "raw", "themes.png");
    await page.locator(".grid").screenshot({ path: raw });
    return raw;
  } finally { await page.close(); }
}

/** Palette PNG (libimagequant), smaller quality until it is under the limit. */
async function optimise(raw, name) {
  const dest = join(OUT, `${name}.png`);
  for (const quality of [92, 85, 75, 65]) {
    await sharp(raw).png({ palette: true, quality, effort: 10, compressionLevel: 9 }).toFile(dest);
    const kb = Math.round(statSync(dest).size / 1024);
    if (kb <= 400 || quality === 65) { log(`${dest}: ${kb} KB (quality ${quality})`); return dest; }
  }
  return dest;
}

async function main() {
  let creds;
  if (existsSync(CREDS_FILE) && existsSync(join(DIR, "seeded"))) {
    creds = JSON.parse(readFileSync(CREDS_FILE, "utf8"));
    if (!serverPid()) {
      for (const [name, p] of Object.entries(PORTS)) if (!(await portFree(p))) fail(`port ${p} (${name}) is in use`);
      startServer({});
      await waitUp(BASE);
      await sleep(3000);
    }
  } else {
    creds = await provision();
  }
  mkdirSync(OUT, { recursive: true });
  const want = (k) => !ONLY || ONLY.has(k);
  const browser = await chromium.launch();
  const raws = {};
  try {
    if (want("mail")) raws.mail = await mailShot(browser, creds, "calm-indigo", "light", "mail");
    if (want("mail-dark")) raws["mail-dark"] = await mailShot(browser, creds, "calm-indigo", "dark", "mail-dark");
    Object.assign(raws, await appShots(browser, creds, want));
    if (want("themes")) {
      const t = {};
      for (const [id] of THEMES) t[id] = id === "calm-indigo" && raws.mail ? raws.mail : await mailShot(browser, creds, id, "light", `mail-${id}`);
      raws.themes = await themesComposite(browser, t);
    }
  } finally {
    await browser.close();
    if (!args["keep-running"]) await stopServer();
  }
  for (const [name, raw] of Object.entries(raws)) await optimise(raw, name);
  for (const p of problems) console.error(`PROBLEM ${p}`);
}

main().catch(async (e) => {
  console.error(e);
  if (!args["keep-running"]) await stopServer().catch(() => {});
  process.exit(1);
});
