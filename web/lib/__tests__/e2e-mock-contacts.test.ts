// @vitest-environment node
//
// The e2e emulator's contacts seed (e2e/support/mock-contacts.ts, --suite-apps=seeded and
// POST /__xs-mock/contacts) and what the emulator does with it: the directory capability,
// ContactCard/query and Principal/query conditions, ContactCard/set kept until the next reset.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { findDuplicateGroups, memberKeys } from '@/lib/contacts/merge';
import type { ContactCard } from '@/lib/jmap/types';

type Seed = typeof import('../../e2e/support/mock-contacts');
type Server = typeof import('../../e2e/support/xs-stalwart.mjs');

let seed: Seed;
let server: Server;

beforeEach(async () => {
  vi.resetModules();
  seed = await import('../../e2e/support/mock-contacts');
  server = await import('../../e2e/support/xs-stalwart.mjs');
});

const cards = () => seed.fixtures.ContactCard as unknown as ContactCard[];
const byId = (id: string) => cards().find((c) => c.id === id)!;
const call = (name: string, args: Record<string, unknown>) =>
  server.jmapAnswer({ methodCalls: [[name, { accountId: 'c1', ...args }, 'x']] }).methodResponses[0];

describe('mock-contacts seed', () => {
  it('has three address books, the first the default', () => {
    expect(seed.fixtures.AddressBook.map((b) => [b.name, b.isDefault])).toEqual([
      ['Kovalam Spice', true], ['Suppliers', false], ['Personal', false],
    ]);
  });

  it('puts every card in a seeded address book, people with and without a photo', () => {
    const books = new Set<string>(seed.fixtures.AddressBook.map((b) => b.id));
    for (const card of cards()) expect(Object.keys(card.addressBookIds).every((id) => books.has(id))).toBe(true);
    const withPhoto = cards().filter((c) => c.media);
    expect(withPhoto.length).toBeGreaterThanOrEqual(5);
    expect(cards().filter((c) => c.kind === 'individual' && !c.media).length).toBeGreaterThanOrEqual(5);
    for (const card of withPhoto) {
      const blobId = Object.values(card.media!)[0].blobId!;
      expect(seed.blobs[blobId]?.type).toBe('image/png');
      expect([...seed.blobs[blobId].data.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      expect(seed.blobs[blobId].data.length).toBeGreaterThan(500);
    }
  });

  it('has groups whose members are seeded cards (by uid)', () => {
    const groups = cards().filter((c) => c.kind === 'group');
    expect(groups.map((g) => g.name?.full)).toEqual(['Kitchen team', 'Spice suppliers', 'Family']);
    const keys = new Set(cards().flatMap(memberKeys));
    for (const group of groups) {
      expect(Object.keys(group.members ?? {}).length).toBeGreaterThan(0);
      for (const member of Object.keys(group.members ?? {})) expect(keys.has(member)).toBe(true);
    }
    expect(Object.keys(byId('gr-kitchen').members!)).toEqual([byId('ct-priya').uid, byId('ct-arun').uid, byId('ct-meera').uid]);
  });

  it('has exactly one duplicate pair: Rajesh Pillai in Suppliers and in Personal', () => {
    const groups = findDuplicateGroups(cards());
    expect(groups.map((g) => g.map((c) => c.id).sort())).toEqual([['ct-rajesh', 'ct-rajesh-personal']]);
  });

  it('uses only fictional addresses', () => {
    const text = JSON.stringify(seed.fixtures);
    const domains = [...text.matchAll(/[\w.]@([a-z0-9.-]+)/g)].map((m) => m[1]);
    expect(domains.length).toBeGreaterThan(0);
    for (const domain of domains) expect(domain === 'example.test' || domain.endsWith('.example')).toBe(true);
  });
});

describe('the emulator with the contacts seed', () => {
  beforeEach(() => {
    server.seedMailbox(seed);
  });

  it('offers the directory in the session only with suite apps on and principals seeded', () => {
    const on = server.jmapSession({ suiteApps: true });
    expect(on.capabilities).toHaveProperty(['urn:ietf:params:jmap:principals']);
    // The directory key is spread in only when offered, so the inferred type does not name it.
    expect((on.primaryAccounts as Record<string, string>)['urn:ietf:params:jmap:principals']).toBe('c1');
    expect(server.jmapSession({ suiteApps: false }).capabilities).not.toHaveProperty(['urn:ietf:params:jmap:principals']);
  });

  it('answers ContactCard/query by address book and text, under AND/OR/NOT', () => {
    const ids = (filter?: unknown) => call('ContactCard/query', filter ? { filter } : {})[1].ids as string[];
    expect(ids()).toHaveLength(cards().length);
    expect(ids({ inAddressBook: 'ab-personal' })).toEqual(['ct-rajesh-personal', 'ct-saraswathi', 'ct-deepa', 'ct-suresh', 'ct-kavya', 'gr-family']);
    expect(ids({ text: 'malabar' })).toEqual(['ct-rajesh']);
    expect(ids({ text: '0505' })).toEqual(['ct-rajesh', 'ct-rajesh-personal']);
    expect(ids({ operator: 'AND', conditions: [{ text: 'rajesh' }, { inAddressBook: 'ab-suppliers' }] })).toEqual(['ct-rajesh']);
    expect(ids({ operator: 'NOT', conditions: [{ inAddressBook: 'ab-team' }, { inAddressBook: 'ab-suppliers' }] })).toHaveLength(6);
  });

  it('lists the directory with Principal/query and answers availability with no busy time', () => {
    const ids = (filter?: unknown) => call('Principal/query', filter ? { filter } : {})[1].ids as string[];
    expect(ids()).toHaveLength(10);
    expect(ids({ text: 'nambiar' })).toEqual(['pr-meera']);
    expect(ids({ name: 'kitchen' })).toEqual(['pr-kitchen']);
    expect(ids({ email: 'PRIYA@kovalamspice.example' })).toEqual(['pr-priya']);
    expect(ids({ type: 'location' })).toEqual(['pr-tasting']);
    expect(call('Principal/getAvailability', { id: 'pr-priya' })[1]).toEqual({ accountId: 'c1', list: [] });
  });

  it('keeps ContactCard/set and AddressBook/set', () => {
    const created = call('ContactCard/set', { create: { a: { kind: 'individual', addressBookIds: { 'ab-team': true }, name: { full: 'Sanjay Warrier' } } } })[1].created.a;
    expect(created.id).toMatch(/^new-card-/);
    expect(call('ContactCard/query', { filter: { text: 'sanjay' } })[1].ids).toEqual([created.id]);
    call('ContactCard/set', { update: { 'ct-priya': { 'titles/t1/name': 'Executive chef' } }, destroy: ['ct-kavya'] });
    const got = call('ContactCard/get', { ids: ['ct-priya', 'ct-kavya'] })[1];
    expect(got.list[0].titles.t1.name).toBe('Executive chef');
    expect(got.notFound).toEqual(['ct-kavya']);
    const book = call('AddressBook/set', { create: { b: { name: 'Events' } } })[1].created.b;
    expect(call('AddressBook/get', { ids: null })[1].list.map((b: { name: string }) => b.name)).toContain('Events');
    expect(book.id).toMatch(/^new-book-/);
  });
});
