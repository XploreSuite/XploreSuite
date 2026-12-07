// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite e2e: address books, contacts, groups and a company directory in the design mock's
// Kovalam Spice world (the same people as mock-calendar.ts), for photographs of the real contacts
// screens (web/scripts/ui-real-shots.mjs --server=e2e --suite-apps=seeded) and for
// e2e/contacts.spec.ts (POST /__xs-mock/contacts). The e2e emulator loads it only with
// --suite-apps=seeded or that control call, in memory, per run or per test.
//
// - three address books: Kovalam Spice (default), Suppliers, Personal
// - people with and without a photo (Stalwart 1.0's shape: a `blobId`, served at /jmap/download),
//   with work and private details, an organisation card, one with a phone only
// - groups: Kitchen team, Spice suppliers, Family (members keyed by the cards' uids)
// - one duplicate pair: Rajesh Pillai in Suppliers and in Personal (the same name and phone)
// - the directory (RFC 9670 principals): the restaurant's people, a group address and a room
// All people and addresses are fictional, on .example domains; the portraits are the demo's own
// (web/public/demo/portraits).
//
// Plain data with erasable types only: node loads this file directly (type stripping).
import { readFileSync } from "node:fs";

const PORTRAITS = new URL("../../public/demo/portraits/", import.meta.url);

type Book = "ab-team" | "ab-suppliers" | "ab-personal";

interface SeedContact {
  id: string; given?: string; surname?: string; prefix?: string; full?: string; book: Book;
  kind?: "individual" | "org";
  email?: string; email2?: string; phone?: string; mobile?: string;
  org?: string; unit?: string; title?: string;
  address?: { street: string; locality: string; region?: string; postcode: string; country: string };
  note?: string; birthday?: string; portrait?: string; keywords?: string[];
}

const uid = (id: string) => `urn:uuid:7c1e${id.replace(/[^a-z0-9]/g, "").padEnd(28, "0").slice(0, 28)}`;

const CONTACTS: SeedContact[] = [
  // the restaurant (Kovalam Spice)
  { id: "ct-priya", given: "Priya", surname: "Menon", book: "ab-team", email: "priya@kovalamspice.example",
    mobile: "+91 94470 10101", org: "Kovalam Spice", unit: "Kitchen", title: "Head chef", portrait: "priya-sharma",
    keywords: ["Kitchen"] },
  { id: "ct-arun", given: "Arun", surname: "Thomas", book: "ab-team", email: "arun@kovalamspice.example",
    mobile: "+91 94470 10202", org: "Kovalam Spice", unit: "Kitchen", title: "Sous chef", portrait: "david-park",
    keywords: ["Kitchen"] },
  { id: "ct-leela", given: "Leela", surname: "Varma", book: "ab-team", email: "leela@kovalamspice.example",
    phone: "+91 471 248 0303", org: "Kovalam Spice", title: "Front of house manager", portrait: "maria-lopez" },
  { id: "ct-meera", given: "Meera", surname: "Nambiar", book: "ab-team", email: "meera@kovalamspice.example",
    org: "Kovalam Spice", unit: "Kitchen", title: "Pastry chef", keywords: ["Kitchen"] },
  { id: "ct-joseph", given: "Joseph", surname: "Kurian", book: "ab-team", email: "accounts@kovalamspice.example",
    phone: "+91 471 248 0404", org: "Kovalam Spice", unit: "Accounts", title: "Accountant",
    note: "GST returns by the 20th of each month." },
  // suppliers
  { id: "ct-rajesh", given: "Rajesh", surname: "Pillai", book: "ab-suppliers", email: "rajesh@malabarestates.example",
    phone: "+91 484 266 0505", org: "Malabar Estates", title: "Sales manager", portrait: "ahmed-hassan",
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
    birthday: "1958-12-06", portrait: "lena-hoffmann",
    address: { street: "TC 14/220, Vazhuthacaud", locality: "Thiruvananthapuram", region: "Kerala", postcode: "695014", country: "India" } },
  { id: "ct-deepa", given: "Deepa", surname: "Krishnan", book: "ab-personal", email: "deepa.k@mail.example",
    mobile: "+91 98460 51111" },
  { id: "ct-suresh", prefix: "Dr.", given: "Suresh", surname: "Babu", book: "ab-personal", phone: "+91 471 232 1212",
    org: "Vazhuthacaud Dental Clinic", title: "Dentist" },
  { id: "ct-kavya", given: "Kavya", surname: "Raman", book: "ab-personal", email: "kavya@mail.example", portrait: "sofia-russo" },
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
    ...(c.portrait ? { media: { m1: { "@type": "Media", kind: "photo", blobId: `blob-${c.id}`, mediaType: "image/svg+xml" } } } : {}),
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

const principal = (id: string, type: string, name: string, email: string | null, description: string | null = null) =>
  ({ id, type, name, description, email, timeZone: "Asia/Kolkata" });

/** The seed: {fixtures, blobs} as the emulator's --seed and POST /__xs-mock/seed take them. */
export function contactsSeed() {
  return {
    fixtures: {
      AddressBook: [book("ab-team", "Kovalam Spice", 1, true), book("ab-suppliers", "Suppliers", 2), book("ab-personal", "Personal", 3)],
      ContactCard: [...CONTACTS.map(card), ...GROUPS.map(group)],
      Principal: [
        principal("pr-anitha", "individual", "Anitha Nair", "admin@example.test", "Owner"),
        principal("pr-priya", "individual", "Priya Menon", "priya@kovalamspice.example", "Head chef"),
        principal("pr-arun", "individual", "Arun Thomas", "arun@kovalamspice.example", "Sous chef"),
        principal("pr-leela", "individual", "Leela Varma", "leela@kovalamspice.example", "Front of house manager"),
        principal("pr-meera", "individual", "Meera Nambiar", "meera@kovalamspice.example", "Pastry chef"),
        principal("pr-joseph", "individual", "Joseph Kurian", "accounts@kovalamspice.example", "Accounts"),
        principal("pr-sanjay", "individual", "Sanjay Warrier", "sanjay@kovalamspice.example", "IT and bookings"),
        principal("pr-nisha", "individual", "Nisha Paul", "nisha@kovalamspice.example", "Marketing"),
        principal("pr-kitchen", "group", "Kitchen", "kitchen@kovalamspice.example", "Everyone in the kitchen"),
        principal("pr-tasting", "location", "Tasting room", null, "First floor, seats 8"),
      ],
    },
    blobs: Object.fromEntries(CONTACTS.filter((c) => c.portrait).map((c) => [
      `blob-${c.id}`, { type: "image/svg+xml", data: readFileSync(new URL(`${c.portrait}.svg`, PORTRAITS), "utf8") },
    ])),
  };
}

const seed = contactsSeed();
/** The seed for --suite-apps=seeded (xs-stalwart.mjs). */
export const fixtures = seed.fixtures;
export const blobs = seed.blobs;
