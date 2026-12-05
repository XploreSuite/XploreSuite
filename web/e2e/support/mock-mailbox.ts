// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite e2e: a mailbox that mirrors the design mock's sample content (brand/style-options:
// Kovalam Spice, its senders, subjects and times), for photographs of the real screens next to the
// mock (web/scripts/ui-real-shots.mjs --server=e2e). The e2e emulator loads it only when asked
// (xs-stalwart.mjs --seed=<this file>), in memory, per run; the e2e suite runs without it.
//
// Inbox: the mock's five rows first (the same senders, subjects, times and unread rows; the quote is
// a 4-message conversation, flagged and tagged; the GST invoice carries a PDF, an XLSX and a ZIP;
// the team lunch is a calendar invitation), then a shipment notice with parcel markup and older
// mail. Times are today/yesterday/... in IST, counted from NOW below.
//
// Plain data with erasable types only: node loads this file directly (type stripping).

export interface SeedAddress { name: string; email: string }

const ME: SeedAddress = { name: "Anitha Nair", email: "admin@example.test" };
const ORDERS: SeedAddress = { name: "Orders", email: "orders@kovalamspice.example" };
const ACCOUNTS: SeedAddress = { name: "Accounts", email: "accounts@kovalamspice.example" };
const TEAM: SeedAddress = { name: "Team", email: "team@kovalamspice.example" };
const RAJESH: SeedAddress = { name: "Rajesh Pillai, Malabar Estates", email: "rajesh@malabarestates.example" };

/** "Now" for the sample times: XS_SEED_NOW (ms; ui-real-shots.mjs sets it and the browser's clock to
 *  the same late-morning moment, so today's 10:42 is in the past) or the real time. */
const NOW = Number(process.env.XS_SEED_NOW) || Date.now();

/** A time `daysAgo` days back at hh:mm IST, as an ISO UTC string. */
function ist(daysAgo: number, hh: number, mm: number): string {
  const now = new Date(NOW + 5.5 * 3600_000); // IST wall clock, read through the UTC getters
  const d = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - daysAgo, hh, mm) - 5.5 * 3600_000;
  return new Date(d).toISOString().replace(/\.\d+Z$/, "Z");
}
/** Days back to the last Monday before yesterday (the mock's "Mon"). */
function lastMonday(): number {
  const dow = new Date(NOW + 5.5 * 3600_000).getUTCDay(); // 0 Sunday
  const back = (dow + 6) % 7 || 7;
  return back < 2 ? back + 7 : back;
}

const AUTH_PASS = (domain: string) =>
  `mx.example.test; spf=pass smtp.mailfrom=${domain}; dkim=pass header.d=${domain}; dmarc=pass header.from=${domain}`;

interface Part { partId?: string; blobId: string; size: number; name: string | null; type: string; disposition: string | null; cid?: string | null }
interface SeedMail {
  id: string; thread: string; from: SeedAddress; to: SeedAddress[]; cc?: SeedAddress[]; at: string; subject: string;
  text: string; html?: string; unread?: boolean; flagged?: boolean; tags?: string[]; mailbox?: string;
  attachments?: Part[]; answered?: boolean; inReplyTo?: string; extraHeaders?: { name: string; value: string }[];
}

const pdf = (id: string, name: string, size: number): Part => ({ blobId: id, size, name, type: "application/pdf", disposition: "attachment" });

const SHIPMENT_HTML = `<html><head><script type="application/ld+json">${JSON.stringify({
  "@context": "http://schema.org", "@type": "ParcelDelivery",
  deliveryAddress: { "@type": "PostalAddress", streetAddress: "Kovalam Spice warehouse, Lighthouse Road", addressLocality: "Kovalam", addressRegion: "Kerala", postalCode: "695527", addressCountry: "IN" },
  expectedArrivalUntil: ist(-2, 18, 0),
  carrier: { "@type": "Organization", name: "Coastline Couriers" },
  itemShipped: { "@type": "Product", name: "Vacuum sealer bags, 500 pcs" },
  partOfOrder: { "@type": "Order", orderNumber: "CC-77120", merchant: { "@type": "Organization", name: "PackRight Supplies" } },
  trackingNumber: "CLC4471209IN",
})}</script></head><body><p>Your order CC-77120 has left our Kochi hub with Coastline Couriers. Tracking number CLC4471209IN; expected delivery in two days.</p></body></html>`;

const INVITE_ICS = [
  "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Kovalam Spice//Team//EN", "METHOD:REQUEST",
  "BEGIN:VEVENT", "UID:team-lunch-friday@kovalamspice.example",
  `DTSTAMP:${ist(1, 12, 5).replace(/[-:]/g, "")}`,
  `DTSTART:${ist(-2, 13, 0).replace(/[-:]/g, "")}`, `DTEND:${ist(-2, 14, 30).replace(/[-:]/g, "")}`,
  "SUMMARY:Team lunch on Friday at 1:00", "LOCATION:Lighthouse Beach Cafe, Kovalam",
  "ORGANIZER;CN=Priya Menon:mailto:priya@kovalamspice.example",
  `ATTENDEE;CN=${ME.name};PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:${ME.email}`,
  "END:VEVENT", "END:VCALENDAR", "",
].join("\r\n");

const MAILS: SeedMail[] = [
  // the quote: a conversation of four, newest is the mock's selected row
  { id: "m-quote-1", thread: "t-quote", from: ME, to: [RAJESH], at: ist(lastMonday(), 11, 20), subject: "Cardamom for December",
    text: "Namaskaram Rajesh, we need about 500 kg of 8 mm bold green cardamom for December, with pepper and cloves if you have them. Could you send your rates?", answered: true },
  { id: "m-quote-2", thread: "t-quote", from: RAJESH, to: [ORDERS], at: ist(2, 16, 5), subject: "Re: Cardamom for December",
    text: "Namaskaram Anitha, yes, the December lot is good. I will send the revised rates after we speak tomorrow.", inReplyTo: "m-quote-1" },
  { id: "m-quote-3", thread: "t-quote", from: ME, to: [RAJESH], at: ist(1, 9, 40), subject: "Re: Cardamom for December",
    text: "Thank you. Please include freight to the Kovalam warehouse in the quote.", inReplyTo: "m-quote-2" },
  { id: "m-quote-4", thread: "t-quote", from: RAJESH, to: [ORDERS], at: ist(0, 10, 42), subject: "Quote: 500 kg green cardamom, 8 mm bold",
    text: "Namaskaram Anitha, following our call, here are the revised rates for the December lot. Prices hold until 15 December, and freight to the Kovalam warehouse is included.\n\nCloves are short this month, so we can send 30 kg now and the rest in the second week. Please confirm by Friday so we can book the truck.\n\nGreen cardamom 8 mm: 500 kg at ₹2,180/kg = ₹10,90,000 (in stock)\nBlack pepper 550 GL: 200 kg at ₹640/kg = ₹1,28,000 (price up 4%)\nCloves: 50 kg at ₹1,120/kg = ₹56,000 (short 20 kg)",
    flagged: true, tags: ["green"], inReplyTo: "m-quote-3" },
  { id: "m-gst", thread: "t-gst", from: { name: "Anil Kumar (Accounts)", email: "anil@kovalamspice.example" }, to: [ACCOUNTS], at: ist(0, 9, 15),
    subject: "GST invoice KST/24-25/0187", unread: true, tags: ["orange"],
    text: "Invoice for ₹1,42,380 including 5% GST is attached. Please file it against the November purchases so it is in this month's GST return.",
    attachments: [
      pdf("b-gst-pdf", "KST-24-25-0187.pdf", 184_320),
      { blobId: "b-gst-xlsx", size: 48_128, name: "November purchases.xlsx", type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", disposition: "attachment" },
      { blobId: "b-gst-zip", size: 1_310_720, name: "Supplier bills Nov.zip", type: "application/zip", disposition: "attachment" },
    ] },
  { id: "m-seabreeze", thread: "t-seabreeze", from: { name: "Sea Breeze Resort Kitchen", email: "kitchen@seabreezeresort.example" }, to: [ORDERS], at: ist(1, 18, 20),
    subject: "Order: 25 kg cardamom, 10 kg pepper", unread: true,
    text: "Please deliver by Saturday morning, same rates as last month. Please send 25 kg of green cardamom and 10 kg of black pepper by Saturday morning, at the same rates as last month. Payment by bank transfer on delivery." },
  { id: "m-lunch", thread: "t-lunch", from: { name: "Priya Menon", email: "priya@kovalamspice.example" }, to: [TEAM], at: ist(1, 12, 5),
    subject: "Team lunch on Friday at 1:00",
    text: "Table for 9 booked near the lighthouse. Tell me if you are vegetarian. I have booked a table for 9 near the lighthouse for Friday at 1:00. Reply by Thursday if you are vegetarian or bringing someone.",
    attachments: [{ blobId: "b-lunch-ics", size: INVITE_ICS.length, name: "invite.ics", type: "text/calendar", disposition: "attachment" }] },
  { id: "m-dmarc", thread: "t-dmarc", from: { name: "DMARC reports", email: "dmarc-reports@kovalamspice.example" }, to: [ME], at: ist(lastMonday(), 5, 30),
    subject: "DMARC report for kovalamspice.example",
    text: "1,248 messages checked, 100% aligned (SPF and DKIM). Aggregate report for 1 December: 1,248 messages from your domain were checked and 100% passed SPF and DKIM alignment. No failures and no unknown senders." },
  { id: "m-ship", thread: "t-ship", from: { name: "PackRight Supplies", email: "dispatch@packright.example" }, to: [ORDERS], at: ist(lastMonday() + 1, 15, 10),
    subject: "Shipped: order CC-77120, vacuum sealer bags",
    text: "Your order CC-77120 has left our Kochi hub with Coastline Couriers. Tracking number CLC4471209IN; expected delivery in two days.", html: SHIPMENT_HTML },
  { id: "m-bank", thread: "t-bank", from: { name: "Federal Bank", email: "alerts@federalbank.example" }, to: [ACCOUNTS], at: ist(lastMonday() + 2, 8, 0),
    subject: "Statement for November is ready", text: "Your current account statement for November is ready in net banking. Closing balance ₹6,84,215." },
  { id: "m-fssai", thread: "t-fssai", from: { name: "Suresh Babu", email: "suresh@kovalamspice.example" }, to: [ME], at: ist(lastMonday() + 3, 17, 45),
    subject: "FSSAI licence renewal due in January", tags: ["red"], flagged: true,
    text: "Our FSSAI licence is due for renewal on 14 January. I have the lab reports; can you sign the form this week?" },
  { id: "m-packaging", thread: "t-packaging", from: { name: "Meera Krishnan", email: "meera@kovalamspice.example" }, to: [TEAM], at: ist(lastMonday() + 4, 11, 30),
    subject: "New labels for the 100 g pepper packs", text: "The printer sent the proofs for the new 100 g labels. They look right to me; comments by Wednesday please.",
    attachments: [pdf("b-labels", "Pepper 100 g label proof.pdf", 912_384)] },
  { id: "m-export", thread: "t-export", from: { name: "Gulf Fresh Trading", email: "buying@gulffresh.example" }, to: [ORDERS], at: ist(lastMonday() + 5, 14, 15),
    subject: "Enquiry: 2 tonnes of cardamom for Dubai", text: "We are looking for 2 tonnes of 7 mm cardamom for January shipment to Jebel Ali. Please quote CIF with your lead time." },
  // Below the first screen of rows, for the external-sender and classification-label parts (shown
  // with ui-real-shots.mjs --org-policy=demo, which makes kovalamspice.example the internal domain):
  { id: "m-external", thread: "t-external", from: { name: "Vikram Shah", email: "vikram.shah@spicetraders.example" }, to: [ORDERS],
    at: ist(lastMonday() + 6, 10, 5), subject: "Bulk pepper at a special price",
    text: "Dear Sir/Madam, we can supply 5 tonnes of Malabar black pepper at ₹590/kg this week only. Reply with your GST number to book." },
  { id: "m-label", thread: "t-label", from: { name: "Suresh Babu", email: "suresh@kovalamspice.example" }, to: [ME], at: ist(lastMonday() + 7, 16, 40),
    subject: "Salary revision for 2025", text: "The salary revision sheet for 2025 is ready for your review. Please keep it within the management team.",
    extraHeaders: [{ name: "SIO-Label", value: ' type=":ess"; marking="Confidential"; fgcolor=black; bgcolor=red' }] },
];

function emailRecord(m: SeedMail) {
  const mailbox = m.mailbox ?? (m.from === ME ? "mb-sent" : "mb-inbox");
  const keywords: Record<string, true> = {};
  if (!m.unread) keywords.$seen = true;
  if (m.flagged) keywords.$flagged = true;
  if (m.answered) keywords.$answered = true;
  for (const t of m.tags ?? []) keywords[`$label:${t}`] = true;
  const domain = m.from.email.slice(m.from.email.indexOf("@") + 1);
  const auth = AUTH_PASS(domain);
  const received = `from mail.${domain} by mx.example.test with ESMTPS; ${new Date(m.at).toUTCString()}`;
  const text = { partId: "1", blobId: `${m.id}-text`, size: m.text.length, name: null, type: "text/plain", disposition: null, charset: "utf-8" };
  const html = m.html ? { partId: "2", blobId: `${m.id}-html`, size: m.html.length, name: null, type: "text/html", disposition: null, charset: "utf-8" } : null;
  const attachments = (m.attachments ?? []).map((a, i) => ({ partId: String(3 + i), cid: null, ...a }));
  const bodyValues: Record<string, { value: string; isEncodingProblem: boolean; isTruncated: boolean }> = {
    "1": { value: m.text, isEncodingProblem: false, isTruncated: false },
  };
  if (m.html) bodyValues["2"] = { value: m.html, isEncodingProblem: false, isTruncated: false };
  const messageId = `${m.id}@kovalamspice.example`;
  return {
    id: m.id, blobId: `${m.id}-raw`, threadId: m.thread, mailboxIds: { [mailbox]: true }, keywords,
    size: 2048 + m.text.length + attachments.reduce((n, a) => n + a.size, 0),
    receivedAt: m.at, sentAt: m.at,
    from: [m.from], to: m.to, cc: m.cc ?? null, bcc: null, replyTo: null, sender: null,
    subject: m.subject, preview: m.text.replace(/\s+/g, " ").slice(0, 256),
    hasAttachment: attachments.length > 0, attachments,
    textBody: [text], htmlBody: [html ?? text],
    bodyStructure: { partId: null, type: "multipart/mixed", subParts: [text, ...(html ? [html] : []), ...attachments] },
    bodyValues,
    messageId: [messageId], inReplyTo: m.inReplyTo ? [`${m.inReplyTo}@kovalamspice.example`] : null,
    references: m.inReplyTo ? [`${m.inReplyTo}@kovalamspice.example`] : null,
    headers: [
      { name: "Received", value: ` ${received}` },
      { name: "Authentication-Results", value: ` ${auth}` },
      { name: "From", value: ` ${m.from.name} <${m.from.email}>` },
      { name: "Subject", value: ` ${m.subject}` },
      { name: "Message-ID", value: ` <${messageId}>` },
      ...(m.extraHeaders ?? []),
    ],
    "header:Authentication-Results:all": [` ${auth}`],
    "header:Received:all": [` ${received}`],
    "header:X-Priority:asText": null, "header:Importance:asText": null,
  };
}

const emails = MAILS.map(emailRecord);
const threads = [...new Set(MAILS.map((m) => m.thread))].map((id) => ({
  id, emailIds: emails.filter((e) => e.threadId === id).sort((a, b) => a.receivedAt.localeCompare(b.receivedAt)).map((e) => e.id),
}));
const count = (box: string, unreadOnly: boolean) =>
  emails.filter((e) => e.mailboxIds[box] && (!unreadOnly || !e.keywords.$seen)).length;

function mailbox(id: string, name: string, role: string | null, sortOrder: number) {
  return {
    id, name, parentId: null, role, sortOrder,
    totalEmails: count(id, false), unreadEmails: count(id, true),
    totalThreads: count(id, false), unreadThreads: count(id, true),
    myRights: { mayReadItems: true, mayAddItems: true, mayRemoveItems: true, maySetSeen: true, maySetKeywords: true, mayCreateChild: true, mayRename: true, mayDelete: true, maySubmit: true },
    isSubscribed: true,
  };
}

/** Records by JMAP type, merged over the emulator's own (xs-stalwart.mjs seedMailbox). */
export const fixtures = {
  Mailbox: [
    mailbox("mb-inbox", "Inbox", "inbox", 1),
    mailbox("mb-drafts", "Drafts", "drafts", 2),
    mailbox("mb-sent", "Sent", "sent", 3),
    mailbox("mb-archive", "Archive", "archive", 4),
    mailbox("mb-junk", "Junk", "junk", 5),
    mailbox("mb-trash", "Trash", "trash", 6),
    mailbox("mb-suppliers", "Suppliers", null, 7),
    mailbox("mb-gst", "GST filings", null, 8),
  ],
  Email: emails,
  Thread: threads,
  Identity: [{ id: "id-1", name: ME.name, email: ME.email, replyTo: null, bcc: null, textSignature: "", htmlSignature: "", mayDelete: false }],
};

/** Downloadable blobs by blob id (attachments the screens read: the invitation). */
export const blobs: Record<string, { type: string; data: string }> = {
  "b-lunch-ics": { type: "text/calendar", data: INVITE_ICS },
};
