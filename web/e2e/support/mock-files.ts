// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite e2e: the Files seed of the emulator (--suite-apps=seeded, POST /__xs-mock/files), in the
// design mock's world (Kovalam Spice, a restaurant in Kerala). FileNodes in Stalwart 1.0's shape
// (File Storage draft 18: `@type` File or Directory, `mediaType`), with their contents as blobs:
// - folders, one inside another (Menus > Dish photos, Invoices > 2026), and an empty one
// - pictures (PNG, drawn here), PDFs (a page of text each), a saved e-mail (.eml), plain text,
//   Markdown, CSV, and office documents (.docx, .xlsx, .pptx: a name, a type and a size only;
//   their bytes are a placeholder, as no screen opens them in the office editor)
// - a folder shared with two colleagues (shareWith, the directory's principals of mock-contacts.ts)
// - the account's storage quota (Quota/get: one octets quota over mail, files, calendars and
//   contacts, as Stalwart 1.0 sends it), offered with urn:ietf:params:jmap:quota
// The dates fall in the weeks before 5 December 2026, the day the screens are shot on.
// All names and addresses are fictional, on .example domains.
import { png, rgb } from "./mock-png.ts";

type Rights = { mayRead: boolean; mayAddChildren: boolean; mayRename: boolean; mayDelete: boolean; mayModifyContent: boolean; mayShare: boolean };

const ALL: Rights = { mayRead: true, mayAddChildren: true, mayRename: true, mayDelete: true, mayModifyContent: true, mayShare: true };
const EDIT: Rights = { ...ALL, mayShare: false };
const READ: Rights = { mayRead: true, mayAddChildren: false, mayRename: false, mayDelete: false, mayModifyContent: false, mayShare: false };

/** A dish on a plate, seen from above: table, plate, rim, the food in two colours. */
function dish(table: string, food: string, garnish: string, width = 480, height = 320): Buffer {
  const [T, P, R, F, G] = [table, "#f7f4ee", "#e2dccf", food, garnish].map(rgb);
  const cx = width / 2, cy = height / 2, plate = height * 0.42;
  return png(width, height, (x, y) => {
    const d = Math.hypot(x - cx, y - cy);
    if (d > plate) return (Math.floor(x / 24) + Math.floor(y / 24)) % 2 ? T : T.map((v) => Math.max(0, v - 10)) as typeof T;
    if (d > plate * 0.86) return R;
    if (d > plate * 0.62) return P;
    // garnish: a few round leaves on the food
    for (const [gx, gy] of [[-0.25, -0.2], [0.22, -0.1], [0.05, 0.28], [-0.1, 0.05]]) {
      if (Math.hypot(x - (cx + gx * plate), y - (cy + gy * plate)) < plate * 0.07) return G;
    }
    return F;
  });
}

/** A one-page PDF: a title and lines of text in Helvetica (A4), with a correct xref table. */
function pdf(title: string, lines: string[]): Buffer {
  const esc = (s: string) => s.replace(/[\\()]/g, (c) => `\\${c}`);
  const text = [
    "BT /F1 22 Tf 64 770 Td", `(${esc(title)}) Tj`, "/F1 12 Tf 0 -36 Td 16 TL",
    ...lines.map((l) => `(${esc(l)}) '`), "ET",
  ].join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${Buffer.byteLength(text, "latin1")} >>\nstream\n${text}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(Buffer.byteLength(out, "latin1"));
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out, "latin1");
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  out += offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

const EML = [
  "From: Rajesh Pillai <rajesh@malabarestates.example>",
  "To: Anitha Nair <admin@example.test>",
  "Subject: Quote: 500 kg green cardamom, 8 mm bold",
  "Date: Thu, 03 Dec 2026 10:42:00 +0530",
  "Message-ID: <quote-0187@malabarestates.example>",
  "MIME-Version: 1.0",
  "Content-Type: text/plain; charset=utf-8",
  "Content-Transfer-Encoding: 8bit",
  "",
  "Namaskaram Anitha,",
  "",
  "following our call, here is our quote for the winter season:",
  "",
  "  Green cardamom, 8 mm bold, 500 kg     Rs 1,240 per kg",
  "  Black pepper, Malabar garbled, 200 kg  Rs 690 per kg",
  "",
  "Delivery to Kovalam within five working days of your order. Prices hold until 31 December.",
  "",
  "Warm regards,",
  "Rajesh Pillai",
  "Malabar Estates, Kochi",
  "",
].join("\r\n");

/** Placeholder bytes of an office document (a ZIP's signature and the name: never opened). */
const officeBytes = (name: string) => Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from(`xploresuite e2e placeholder: ${name}`)]);

interface SeedNode {
  id: string;
  name: string;
  parent?: string;
  /** Absent for a folder. */
  type?: string;
  data?: Buffer | string;
  /** The size shown, when the placeholder's own would mislead (office documents). */
  size?: number;
  created: string;
  modified?: string;
  shareWith?: Record<string, Rights>;
}

const NODES: SeedNode[] = [
  { id: "fn-menus", name: "Menus", created: "2026-09-02T05:10:00Z", modified: "2026-12-03T08:20:00Z" },
  { id: "fn-dish-photos", name: "Dish photos", parent: "fn-menus", created: "2026-10-11T07:00:00Z", modified: "2026-12-02T11:05:00Z" },
  { id: "fn-invoices", name: "Invoices", created: "2026-04-01T04:00:00Z", modified: "2026-12-04T06:45:00Z" },
  { id: "fn-invoices-2026", name: "2026", parent: "fn-invoices", created: "2026-04-01T04:01:00Z", modified: "2026-12-04T06:45:00Z" },
  { id: "fn-kitchen", name: "Kitchen", created: "2026-06-15T03:30:00Z", modified: "2026-12-04T02:10:00Z",
    shareWith: { "pr-priya": EDIT, "pr-sanjay": READ } },
  { id: "fn-archive", name: "Archive", created: "2025-12-31T12:00:00Z", modified: "2025-12-31T12:00:00Z" },

  { id: "fn-winter-menu", name: "Winter menu 2026.docx", parent: "fn-menus", created: "2026-11-18T09:15:00Z", modified: "2026-12-03T08:20:00Z",
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", size: 48_213 },
  { id: "fn-tasting-menu", name: "Tasting menu.pdf", parent: "fn-menus", created: "2026-11-20T10:00:00Z", modified: "2026-11-28T07:30:00Z",
    type: "application/pdf", data: pdf("Kovalam Spice - Tasting menu", [
      "Winter 2026, seven courses",
      "",
      "1  Kappa and meen curry, tapioca with Kerala fish curry",
      "2  Karimeen pollichathu, pearl spot in banana leaf",
      "3  Appam with vegetable stew",
      "4  Prawn moilee, coconut milk and turmeric",
      "5  Malabar biryani",
      "6  Ada pradhaman",
      "7  Cardamom tea and banana chips",
    ]) },
  { id: "fn-fish-moilee", name: "Fish moilee.png", parent: "fn-dish-photos", created: "2026-12-02T11:00:00Z",
    type: "image/png", data: dish("#7a4b2f", "#f2c14e", "#3f7d3a") },
  { id: "fn-appam-stew", name: "Appam and stew.png", parent: "fn-dish-photos", created: "2026-12-02T11:02:00Z",
    type: "image/png", data: dish("#2f4b5a", "#efe3c8", "#d9822b") },
  { id: "fn-payasam", name: "Ada pradhaman.png", parent: "fn-dish-photos", created: "2026-12-02T11:05:00Z",
    type: "image/png", data: dish("#5a2f3f", "#c98a4b", "#f4e9d8") },

  { id: "fn-gst-invoice", name: "KST-24-25-0187.pdf", parent: "fn-invoices-2026", created: "2026-12-04T06:45:00Z",
    type: "application/pdf", data: pdf("Tax invoice KST/24-25/0187", [
      "Kovalam Spice, Lighthouse Road, Kovalam, Kerala",
      "Billed to: Malabar Estates, Kochi",
      "",
      "Catering, 30 November 2026            Rs 1,35,600.00",
      "GST 5%                                Rs   6,780.00",
      "Total                                 Rs 1,42,380.00",
    ]) },
  { id: "fn-gst-summary", name: "GST summary Q3.xlsx", parent: "fn-invoices-2026", created: "2026-10-05T05:00:00Z", modified: "2026-10-07T09:40:00Z",
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", size: 22_871 },
  { id: "fn-quote-eml", name: "Quote from Malabar Estates.eml", parent: "fn-invoices", created: "2026-12-03T05:12:00Z",
    type: "message/rfc822", data: EML },

  { id: "fn-prep-checklist", name: "Prep checklist.txt", parent: "fn-kitchen", created: "2026-07-01T02:00:00Z", modified: "2026-12-04T02:10:00Z",
    type: "text/plain", data: "Morning prep, Kovalam Spice\n\n- Soak the rice for the appam batter (8 hours)\n- Grate six coconuts; first and second milk kept apart\n- Clean and score the karimeen\n- Roast and grind the moilee masala\n- Check the walk-in: fish on ice below 4 degrees\n" },
  { id: "fn-recipes", name: "House recipes.md", parent: "fn-kitchen", created: "2026-06-15T03:30:00Z", modified: "2026-11-30T12:00:00Z",
    type: "text/markdown", data: "# House recipes\n\n## Prawn moilee\n\n- 500 g prawns, cleaned\n- 400 ml coconut milk\n- 1 tsp turmeric, 4 green chillies, curry leaves\n\nCook the onions soft, add the spices, then the thin milk; the prawns last, the thick milk off the heat.\n" },
  { id: "fn-kitchen-team", name: "Kitchen team.png", parent: "fn-kitchen", created: "2026-08-20T13:00:00Z",
    type: "image/png", data: dish("#3a3a3a", "#9fb7c9", "#f29a1f", 320, 320) },

  { id: "fn-reservations", name: "Reservations December.csv", created: "2026-11-25T06:00:00Z", modified: "2026-12-05T04:30:00Z",
    type: "text/csv", data: "date,time,name,guests\n2026-12-05,19:30,Thomas,4\n2026-12-05,20:00,Fernandes,2\n2026-12-06,13:00,Menon,6\n" },
  { id: "fn-opening-hours", name: "Opening hours.txt", created: "2026-03-10T04:00:00Z",
    type: "text/plain", data: "Kovalam Spice\nLunch 12:00 to 15:00, dinner 18:30 to 22:30\nClosed on Mondays\n" },
  { id: "fn-welcome-deck", name: "Welcome deck.pptx", created: "2026-05-12T08:00:00Z", modified: "2026-11-02T10:10:00Z",
    type: "application/vnd.openxmlformats-officedocument.presentationml.presentation", size: 1_204_331 },
];

/** The account's storage: used and limit, in octets (4.2 GB of 10 GB). */
const QUOTA = {
  id: "q-storage", "@type": "Quota", resourceType: "octets", scope: "account", name: "Storage",
  types: ["Email", "SieveScript", "FileNode", "CalendarEvent", "ContactCard"],
  used: 4_200_000_000, hardLimit: 10_000_000_000, warnLimit: 9_000_000_000, softLimit: null,
};

function bytesOf(node: SeedNode): Buffer | null {
  if (!node.type) return null;
  if (node.data !== undefined) return typeof node.data === "string" ? Buffer.from(node.data, "utf8") : node.data;
  return officeBytes(node.name);
}

function fileNode(node: SeedNode) {
  const bytes = bytesOf(node);
  return {
    "@type": node.type ? "File" : "Directory",
    id: node.id,
    parentId: node.parent ?? null,
    name: node.name,
    ...(node.type ? { mediaType: node.type, blobId: `blob-${node.id}`, size: node.size ?? bytes!.length } : { blobId: null, size: 0 }),
    created: node.created,
    modified: node.modified ?? node.created,
    myRights: ALL,
    shareWith: node.shareWith ?? null,
  };
}

/** The records (by JMAP type) and blobs of the Files seed. */
export function filesSeed() {
  return {
    fixtures: { FileNode: NODES.map(fileNode), Quota: [QUOTA] },
    blobs: Object.fromEntries(NODES.filter((n) => n.type).map((n) => [`blob-${n.id}`, { type: n.type!, data: bytesOf(n)! }])),
  };
}

export const { fixtures, blobs } = filesSeed();
