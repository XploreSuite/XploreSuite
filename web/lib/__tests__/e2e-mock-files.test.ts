// @vitest-environment node
//
// The e2e emulator's Files seed (e2e/support/mock-files.ts, --suite-apps=seeded and
// POST /__xs-mock/files) and what the emulator does with it: the quota capability, Quota/get,
// FileNode/query conditions and FileNode/set as Stalwart 1.0 answers it, kept until the next reset.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fromDraftFileNode, fileNodeKind } from '@/lib/jmap/filenode-kind';
import { toFilesQuota, type JMAPQuota } from '@/lib/quota';
import type { FileNode } from '@/lib/jmap/types';

type Seed = typeof import('../../e2e/support/mock-files');
type Server = typeof import('../../e2e/support/xs-stalwart.mjs');

let seed: Seed;
let server: Server;

beforeEach(async () => {
  vi.resetModules();
  seed = await import('../../e2e/support/mock-files');
  server = await import('../../e2e/support/xs-stalwart.mjs');
  server.seedMailbox({ fixtures: seed.fixtures, blobs: seed.blobs });
});

type Node = FileNode & { '@type': string; mediaType?: string };
const nodes = () => seed.fixtures.FileNode as unknown as Node[];
const byName = (name: string) => nodes().find((n) => n.name === name)!;
const call = (name: string, args: Record<string, unknown>) =>
  server.jmapAnswer({ methodCalls: [[name, { accountId: 'c1', ...args }, 'x']] }).methodResponses[0];
const bytes = (blobId: string) => seed.blobs[blobId].data as Buffer;

describe('mock-files seed', () => {
  it('has folders at the root, nested ones and an empty one, each parent a folder of the seed', () => {
    const folders = nodes().filter((n) => n['@type'] === 'Directory');
    expect(folders.filter((f) => f.parentId === null).map((f) => f.name)).toEqual(['Menus', 'Invoices', 'Kitchen', 'Archive']);
    expect(folders.filter((f) => f.parentId !== null).map((f) => f.name)).toEqual(['Dish photos', '2026']);
    for (const n of nodes()) {
      if (n.parentId !== null) expect(nodes().find((p) => p.id === n.parentId)?.['@type']).toBe('Directory');
    }
    expect(nodes().some((n) => n.parentId === byName('Archive').id)).toBe(false);
  });

  it('reads as the app reads Stalwart 1.0: folders without a blob, files with type and size', () => {
    for (const raw of nodes()) {
      const node = fromDraftFileNode(raw);
      if (raw['@type'] === 'Directory') {
        expect(fileNodeKind(node)).toBe('directory');
        expect(node.blobId).toBeNull();
      } else {
        expect(fileNodeKind(node)).toBe('file');
        expect(node.type).toBe(raw.mediaType);
        expect(node.size).toBeGreaterThan(0);
        expect(seed.blobs[node.blobId!]?.type).toBe(raw.mediaType);
      }
    }
  });

  it('holds a picture, a PDF, a saved e-mail, text and office documents of real shape', () => {
    const type = (name: string) => byName(name).mediaType;
    const png = bytes(byName('Fish moilee.png').blobId!);
    expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(png.readUInt32BE(16)).toBe(480); // IHDR width

    const pdf = bytes(byName('Tasting menu.pdf').blobId!).toString('latin1');
    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
    // every xref offset points at its object
    const start = Number(/startxref\n(\d+)/.exec(pdf)![1]);
    expect(pdf.slice(start, start + 4)).toBe('xref');
    const offsets = [...pdf.slice(start).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
    expect(offsets).toHaveLength(5);
    offsets.forEach((o, i) => expect(pdf.slice(o, o + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`));

    const eml = bytes(byName('Quote from Malabar Estates.eml').blobId!).toString('utf8');
    expect(type('Quote from Malabar Estates.eml')).toBe('message/rfc822');
    expect(eml).toMatch(/^From: Rajesh Pillai <rajesh@malabarestates\.example>\r\n/);
    expect(eml).toContain('\r\n\r\nNamaskaram Anitha,');

    expect(type('Prep checklist.txt')).toBe('text/plain');
    expect(type('Winter menu 2026.docx')).toBe('application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    expect(byName('Welcome deck.pptx').size).toBe(1_204_331);
  });

  it('shares the Kitchen folder with two people of the directory', () => {
    const shared = nodes().filter((n) => n.shareWith && Object.keys(n.shareWith).length > 0);
    expect(shared.map((n) => n.name)).toEqual(['Kitchen']);
    expect(Object.keys(byName('Kitchen').shareWith!)).toEqual(['pr-priya', 'pr-sanjay']);
    expect(byName('Kitchen').shareWith!['pr-sanjay'].mayModifyContent).toBe(false);
  });

  it('has a storage quota the Files app counts against', () => {
    const quota = toFilesQuota(seed.fixtures.Quota as JMAPQuota[]);
    expect(quota).toEqual({ used: 4_200_000_000, total: 10_000_000_000, warnAt: 9_000_000_000 });
  });

  it('uses fictional addresses on .example domains only', () => {
    const text = nodes().filter((n) => n.blobId).map((n) => bytes(n.blobId!).toString('latin1')).join('\n');
    for (const [, domain] of text.matchAll(/[\w.]@([a-z0-9.-]+)/g)) expect(domain).toMatch(/\.(example|test)$/);
  });
});

describe('the emulator with the Files seed', () => {
  it('offers the quota capability with suite apps on and lists the quota', () => {
    const on = server.jmapSession({ suiteApps: true });
    expect(on.capabilities).toHaveProperty(['urn:ietf:params:jmap:quota']);
    expect(server.jmapSession({ suiteApps: false }).capabilities).not.toHaveProperty(['urn:ietf:params:jmap:quota']);
    expect(call('Quota/get', {})[1].list.map((q: { id: string }) => q.id)).toEqual(['q-storage']);
  });

  it('answers FileNode/query by parentId and name', () => {
    const ids = (filter: unknown) => call('FileNode/query', { filter })[1].ids as string[];
    expect(ids({ parentId: null })).toEqual(nodes().filter((n) => n.parentId === null).map((n) => n.id));
    expect(ids({ parentId: 'fn-dish-photos' })).toEqual(['fn-fish-moilee', 'fn-appam-stew', 'fn-payasam']);
    expect(ids({ name: 'MENU' })).toEqual(['fn-menus', 'fn-winter-menu', 'fn-tasting-menu']);
    expect(ids({ operator: 'AND', conditions: [{ parentId: 'fn-menus' }, { name: 'pdf' }] })).toEqual(['fn-tasting-menu']);
  });

  it('creates folders and files as Stalwart 1.0 does, numbering a clashing name', () => {
    const [, folder] = call('FileNode/set', { onExists: 'rename', create: { a: { name: 'Suppliers', parentId: 'fn-invoices' } } });
    const folderId = folder.created.a.id as string;
    server.seedMailbox({ blobs: { 'up-1': { type: 'text/plain', data: Buffer.from('hello') } } });
    const [, file] = call('FileNode/set', {
      onExists: 'rename',
      create: { b: { name: 'Opening hours.txt', type: 'text/plain', blobId: 'up-1' }, c: { name: 'x.txt', blobId: 'up-1', parentId: 'fn-opening-hours' } },
    });
    expect(file.created.b).toMatchObject({ name: 'Opening hours (2).txt', size: 5 });
    expect(file.notCreated.c.type).toBe('invalidProperties');
    const [, got] = call('FileNode/get', { ids: [folderId, file.created.b.id] });
    expect(got.list.map((n: Node) => [n['@type'], n.parentId, n.mediaType ?? null])).toEqual([
      ['Directory', 'fn-invoices', null], ['File', null, 'text/plain'],
    ]);
    // without onExists the clash is refused
    expect(call('FileNode/set', { create: { d: { name: 'Menus' } } })[1].notCreated.d.type).toBe('alreadyExists');
  });

  it('renames and moves, refusing a clash or a file as the parent', () => {
    const [, res] = call('FileNode/set', {
      update: {
        'fn-opening-hours': { name: 'Hours.txt', parentId: 'fn-kitchen' },
        'fn-recipes': { name: 'Prep checklist.txt' },
        'fn-reservations': { parentId: 'fn-tasting-menu' },
      },
    });
    expect(Object.keys(res.updated)).toEqual(['fn-opening-hours']);
    expect(res.notUpdated['fn-recipes'].type).toBe('alreadyExists');
    expect(res.notUpdated['fn-reservations'].type).toBe('invalidProperties');
    const [, got] = call('FileNode/get', { ids: ['fn-opening-hours'] });
    expect(got.list[0]).toMatchObject({ name: 'Hours.txt', parentId: 'fn-kitchen' });
  });

  it('destroys a folder with what is in it only when asked to', () => {
    expect(call('FileNode/set', { destroy: ['fn-menus'] })[1].notDestroyed['fn-menus'].type).toBe('nodeHasChildren');
    const [, res] = call('FileNode/set', { destroy: ['fn-menus', 'fn-archive'], onDestroyRemoveChildren: true });
    expect(res.destroyed).toEqual(['fn-menus', 'fn-archive']);
    const left = call('FileNode/get', { ids: null })[1].list.map((n: Node) => n.id);
    for (const gone of ['fn-menus', 'fn-dish-photos', 'fn-fish-moilee', 'fn-tasting-menu', 'fn-archive']) expect(left).not.toContain(gone);
    expect(left).toContain('fn-invoices');
  });
});

describe('the emulator\'s Sieve stub (--suite-apps=seeded)', () => {
  it('offers Sieve only with SieveScript records seeded, with Stalwart\'s extensions', () => {
    expect(server.jmapSession({ suiteApps: true }).capabilities).not.toHaveProperty(['urn:ietf:params:jmap:sieve']);
    server.seedMailbox({ fixtures: { SieveScript: [] } });
    const session = server.jmapSession({ suiteApps: true });
    expect(session.capabilities).toHaveProperty(['urn:ietf:params:jmap:sieve']);
    const caps = (session.accounts.c1.accountCapabilities as Record<string, unknown>)['urn:ietf:params:jmap:sieve'] as { sieveExtensions: string[] };
    expect(caps.sieveExtensions).toEqual(expect.arrayContaining(['include', 'fileinto', 'copy', 'envelope', 'vacation']));
    expect((session.primaryAccounts as Record<string, string>)['urn:ietf:params:jmap:sieve']).toBe('c1');
    expect(server.jmapSession({ suiteApps: false }).capabilities).not.toHaveProperty(['urn:ietf:params:jmap:sieve']);
  });

  it('keeps a script, activates it on success and validates anything', () => {
    server.seedMailbox({ fixtures: { SieveScript: [] } });
    const [, set] = call('SieveScript/set', { create: { s: { name: 'managed', blobId: 'b1' } }, onSuccessActivateScript: '#s' });
    const id = set.created.s.id as string;
    const [, got] = call('SieveScript/get', {});
    expect(got.list).toEqual([expect.objectContaining({ id, name: 'managed', blobId: 'b1', isActive: true })]);
    call('SieveScript/set', { onSuccessDeactivateScript: true });
    expect(call('SieveScript/get', {})[1].list[0].isActive).toBe(false);
    expect(call('SieveScript/validate', { blobId: 'b1' })[1]).toEqual({ accountId: 'c1', error: null });
  });
});
