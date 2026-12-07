// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite e2e: address books, contacts, groups and a company directory in the design mock's
// Kovalam Spice world (the same people as mock-calendar.ts), for photographs of the real contacts
// screens (web/scripts/ui-real-shots.mjs --server=e2e --suite-apps=seeded) and for
// e2e/contacts.spec.ts (POST /__xs-mock/contacts). The e2e emulator loads it only with
// --suite-apps=seeded or that control call, in memory, per run or per test.
//
// - three address books: Kovalam Spice (default), Suppliers, Personal
// - people with and without a photo (Stalwart 1.0's shape: a `blobId`, served at /jmap/download; a
//   small PNG portrait drawn here, as the app shows raster photos only: an SVG one stays inert),
//   with work and private details, an organisation card, one with a phone only
// - groups: Kitchen team, Spice suppliers, Family (members keyed by the cards' uids)
// - one duplicate pair: Rajesh Pillai in Suppliers and in Personal (the same name and phone)
// - the directory (RFC 9670 principals): the restaurant's people, a group address and a room
// All people and addresses are fictional, on .example domains.
//
// Plain data with erasable types only: node loads this file directly (type stripping).
import { deflateSync } from "node:zlib";

/** A portrait's colours: background, skin, hair, clothes (#rrggbb). */
type Palette = [string, string, string, string];

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Uint8Array): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, "latin1");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, crc]);
}
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** A 96x96 PNG head-and-shoulders portrait in four flat colours (antialiased edges). */
function portrait([bg, skin, hair, clothes]: Palette): Buffer {
  const size = 96;
  const [B, S, H, C] = [bg, skin, hair, clothes].map(rgb);
  const raw = Buffer.alloc(size * (size * 3 + 1));
  const inside = (x: number, y: number, cx: number, cy: number, rx: number, ry: number) =>
    ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      // 2x2 supersampling for soft edges
      const sum = [0, 0, 0];
      for (const [dx, dy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
        const px = x + dx, py = y + dy;
        let c = B;
        if (inside(px, py, 48, 104, 38, 30)) c = C; // shoulders
        if (inside(px, py, 48, 70, 9, 10)) c = S; // neck
        if (inside(px, py, 48, 44, 18, 21)) c = S; // face
        if (inside(px, py, 48, 34, 20, 15) && py < 38) c = H; // hair
        for (let i = 0; i < 3; i++) sum[i] += c[i];
      }
      const o = y * (size * 3 + 1) + 1 + x * 3;
      for (let i = 0; i < 3; i++) raw[o + i] = Math.round(sum[i] / 4);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", new Uint8Array(0)),
  ]);
}

type Book = "ab-team" | "ab-suppliers" | "ab-personal";

interface SeedContact {
  id: string; given?: string; surname?: string; prefix?: string; full?: string; book: Book;
  kind?: "individual" | "org";
  email?: string; email2?: string; phone?: string; mobile?: string;
  org?: string; unit?: string; title?: string;
  address?: { street: string; locality: string; region?: string; postcode: string; country: string };
  note?: string; birthday?: string; portrait?: Palette; keywords?: string[];
}

const uid = (id: string) => `urn:uuid:7c1e${id.replace(/[^a-z0-9]/g, "").padEnd(28, "0").slice(0, 28)}`;

const CONTACTS: SeedContact[] = [
  // the restaurant (Kovalam Spice)
  { id: "ct-priya", given: "Priya", surname: "Menon", book: "ab-team", email: "priya@kovalamspice.example",
    mobile: "+91 94470 10101", org: "Kovalam Spice", unit: "Kitchen", title: "Head chef", portrait: ["#f3d9c4", "#a86b4a", "#1f1a17", "#b4411f"],
    keywords: ["Kitchen"] },
  { id: "ct-arun", given: "Arun", surname: "Thomas", book: "ab-team", email: "arun@kovalamspice.example",
    mobile: "+91 94470 10202", org: "Kovalam Spice", unit: "Kitchen", title: "Sous chef", portrait: ["#d6e4ef", "#8d5a3b", "#191512", "#2f5d8a"],
    keywords: ["Kitchen"] },
  { id: "ct-leela", given: "Leela", surname: "Varma", book: "ab-team", email: "leela@kovalamspice.example",
    phone: "+91 471 248 0303", org: "Kovalam Spice", title: "Front of house manager", portrait: ["#e7dcf2", "#b9805c", "#2b211c", "#6b3f8f"] },
  { id: "ct-meera", given: "Meera", surname: "Nambiar", book: "ab-team", email: "meera@kovalamspice.example",
    org: "Kovalam Spice", unit: "Kitchen", title: "Pastry chef", keywords: ["Kitchen"] },
  { id: "ct-joseph", given: "Joseph", surname: "Kurian", book: "ab-team", email: "accounts@kovalamspice.example",
    phone: "+91 471 248 0404", org: "Kovalam Spice", unit: "Accounts", title: "Accountant",
    note: "GST returns by the 20th of each month." },
  // suppliers
  { id: "ct-rajesh", given: "Rajesh", surname: "Pillai", book: "ab-suppliers", email: "rajesh@malabarestates.example",
    phone: "+91 484 266 0505", org: "Malabar Estates", title: "Sales manager", portrait: ["#dcebd8", "#7a4b2f", "#242424", "#3f6b3a"],
    address: { street: "Spice Board Road 12", locality: "Kochi", region: "Kerala", postcode: "682003", country: "India" },
    note: "Cardamom 8 mm bold; December lot booked." },
  { id: "ct-fatima", given: "Fatima", surname: "Rahman", book: "ab-suppliers", email: "fatima@cochinseafood.example",
    mobile: "+91 98950 20606", org: "Cochin Seafood Co.", title: "Orders" },
  { id: "ct-vinod", given: "Vinod", surname: "Iyer", book: "ab-suppliers", email: "vinod@iyerrice.example",
    email2: "orders@iyerrice.example", phone: "+91 487 233 0707", org: "Iyer Rice Mills", title: "Owner" },
  { id: "ct-thomas", given: "Thomas", surname: "George", book: "ab-suppliers", mobile: "+91 94960 30808",
    org: "Kerala Packaging" },
  { id: "ct-lighthouse", full: "Lighthouse Beach Cafe", kind: "org", book: "ab-suppliers", phone: "+91 471 248 0909",
    email: "hello@lighthousecafe.example",
    address: { street: "Lighthouse Beach", locality: "Kovalam", region: "Kerala", postcode: "695527", country: "India" } },
  // personal
  { id: "ct-rajesh-personal", given: "Rajesh", surname: "Pillai", book: "ab-personal", mobile: "0484 266 0505",
    email: "rajesh.pillai@mail.example", note: "From the Kochi spice fair." },
  { id: "ct-saraswathi", given: "Saraswathi", surname: "Nair", book: "ab-personal", mobile: "+91 94470 41010",
    birthday: "1958-12-06", portrait: ["#f6e7c8", "#c08d6b", "#d9d6d2", "#a2652f"],
    address: { street: "TC 14/220, Vazhuthacaud", locality: "Thiruvananthapuram", region: "Kerala", postcode: "695014", country: "India" } },
  { id: "ct-deepa", given: "Deepa", surname: "Krishnan", book: "ab-personal", email: "deepa.k@mail.example",
    mobile: "+91 98460 51111" },
  { id: "ct-suresh", prefix: "Dr.", given: "Suresh", surname: "Babu", book: "ab-personal", phone: "+91 471 232 1212",
    org: "Vazhuthacaud Dental Clinic", title: "Dentist" },
  { id: "ct-kavya", given: "Kavya", surname: "Raman", book: "ab-personal", email: "kavya@mail.example", portrait: ["#f5d6dc", "#c58f6e", "#3a2418", "#c2546e"] },
];

const GROUPS: Array<{ id: string; name: string; book: Book; members: string[] }> = [
  { id: "gr-kitchen", name: "Kitchen team", book: "ab-team", members: ["ct-priya", "ct-arun", "ct-meera"] },
  { id: "gr-spice", name: "Spice suppliers", book: "ab-suppliers", members: ["ct-rajesh", "ct-vinod", "ct-fatima"] },
  { id: "gr-family", name: "Family", book: "ab-personal", members: ["ct-saraswathi"] },
];

const STAMP = "2026-11-20T09:00:00Z";

function card(c: SeedContact) {
  const name = c.full
    ? { full: c.full }
    : { components: [
      ...(c.prefix ? [{ kind: "title", value: c.prefix }] : []),
      { kind: "given", value: c.given ?? "" },
      { kind: "surname", value: c.surname ?? "" },
    ], isOrdered: true, full: [c.prefix, c.given, c.surname].filter(Boolean).join(" ") };
  const emails: Record<string, unknown> = {};
  if (c.email) emails.e1 = { "@type": "EmailAddress", address: c.email, contexts: { [c.book === "ab-personal" ? "private" : "work"]: true }, pref: 1 };
  if (c.email2) emails.e2 = { "@type": "EmailAddress", address: c.email2, contexts: { work: true } };
  const phones: Record<string, unknown> = {};
  if (c.phone) phones.p1 = { "@type": "Phone", number: c.phone, features: { voice: true }, contexts: { work: true } };
  if (c.mobile) phones.p2 = { "@type": "Phone", number: c.mobile, features: { mobile: true }, contexts: { private: true } };
  return {
    "@type": "Card", version: "1.0", id: c.id, uid: uid(c.id), kind: c.kind ?? "individual",
    addressBookIds: { [c.book]: true }, created: STAMP, updated: STAMP, name,
    ...(Object.keys(emails).length ? { emails } : {}),
    ...(Object.keys(phones).length ? { phones } : {}),
    ...(c.org ? { organizations: { o1: { "@type": "Organization", name: c.org, ...(c.unit ? { units: [{ "@type": "OrgUnit", name: c.unit }] } : {}) } } } : {}),
    ...(c.title ? { titles: { t1: { "@type": "Title", name: c.title, kind: "title", organizationId: c.org ? "o1" : undefined } } } : {}),
    ...(c.address ? { addresses: { a1: { "@type": "Address", contexts: { [c.book === "ab-personal" ? "private" : "work"]: true }, isOrdered: true, components: [
      { kind: "name", value: c.address.street },
      { kind: "locality", value: c.address.locality },
      ...(c.address.region ? [{ kind: "region", value: c.address.region }] : []),
      { kind: "postcode", value: c.address.postcode },
      { kind: "country", value: c.address.country },
    ] } } } : {}),
    ...(c.note ? { notes: { n1: { "@type": "Note", note: c.note, created: STAMP } } } : {}),
    ...(c.birthday ? { anniversaries: { b1: { "@type": "Anniversary", kind: "birth", date: { "@type": "PartialDate", year: Number(c.birthday.slice(0, 4)), month: Number(c.birthday.slice(5, 7)), day: Number(c.birthday.slice(8, 10)) } } } } : {}),
    ...(c.portrait ? { media: { m1: { "@type": "Media", kind: "photo", blobId: `blob-${c.id}`, mediaType: "image/png" } } } : {}),
    ...(c.keywords ? { keywords: Object.fromEntries(c.keywords.map((k) => [k, true])) } : {}),
  };
}

function group(g: (typeof GROUPS)[number]) {
  return {
    "@type": "Card", version: "1.0", id: g.id, uid: uid(g.id), kind: "group", addressBookIds: { [g.book]: true },
    created: STAMP, updated: STAMP, name: { full: g.name }, members: Object.fromEntries(g.members.map((m) => [uid(m), true])),
  };
}

const RIGHTS = { mayRead: true, mayWrite: true, mayShare: true, mayDelete: true };

function book(id: Book, name: string, sortOrder: number, isDefault = false) {
  return { id, name, description: null, sortOrder, isDefault, isSubscribed: true, myRights: { ...RIGHTS, mayDelete: !isDefault }, shareWith: null };
}

const principal = (id: string, type: string, name: string, email: string | null, description: string) =>
  ({ id, type, name, description, email, timeZone: "Asia/Kolkata" });

/** The seed: {fixtures, blobs} as the emulator's --seed and POST /__xs-mock/seed take them. */
export function contactsSeed() {
  return {
    fixtures: {
      AddressBook: [book("ab-team", "Kovalam Spice", 1, true), book("ab-suppliers", "Suppliers", 2), book("ab-personal", "Personal", 3)],
      ContactCard: [...CONTACTS.map(card), ...GROUPS.map(group)],
      Principal: [
        // Stalwart's shape: `name` is the login, `description` the person's (or the room's) name.
        principal("pr-anitha", "individual", "admin", "admin@example.test", "Anitha Nair"),
        principal("pr-priya", "individual", "priya", "priya@kovalamspice.example", "Priya Menon"),
        principal("pr-arun", "individual", "arun", "arun@kovalamspice.example", "Arun Thomas"),
        principal("pr-leela", "individual", "leela", "leela@kovalamspice.example", "Leela Varma"),
        principal("pr-meera", "individual", "meera", "meera@kovalamspice.example", "Meera Nambiar"),
        principal("pr-joseph", "individual", "accounts", "accounts@kovalamspice.example", "Joseph Kurian"),
        principal("pr-sanjay", "individual", "sanjay", "sanjay@kovalamspice.example", "Sanjay Warrier"),
        principal("pr-nisha", "individual", "nisha", "nisha@kovalamspice.example", "Nisha Paul"),
        principal("pr-kitchen", "group", "kitchen", "kitchen@kovalamspice.example", "Kitchen"),
        principal("pr-tasting", "location", "tasting-room", null, "Tasting room"),
      ],
    },
    blobs: Object.fromEntries(CONTACTS.filter((c) => c.portrait).map((c) => [
      `blob-${c.id}`, { type: "image/png", data: portrait(c.portrait!) },
    ])),
  };
}

const seed = contactsSeed();
/** The seed for --suite-apps=seeded (xs-stalwart.mjs). */
export const fixtures = seed.fixtures;
export const blobs = seed.blobs;
