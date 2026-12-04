// SPDX-License-Identifier: AGPL-3.0-only
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { IJMAPClient } from '@/lib/jmap/client-interface';
import { FILE_CREATE_KEY_PAUSE_MS, isFileCreateKeyPaused, resetFileCreateKeyPauseForTest } from '@/lib/jmap/bulwark-metadata';
import { CREATE_KEY_NAMESPACE, OfficeFileError, createOfficeFile, creationIdOf, renameOfficeFile, resetCreateKeysForTest, settleTargetKey, targetKey, toBase64 } from '../xs-office-jmap';

type Call = [string, Record<string, unknown>, string];
type Reply = [string, Record<string, unknown>, string];

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/** A client as Files has it: own files account "A", Stalwart 1.0's filenode capability (draft 18). */
function fakeClient(opts: {
  replies?: (calls: Call[], n: number) => Reply[] | Promise<Reply[]>;
  blob?: boolean;
  draft18?: boolean;
  maxUpload?: number;
  /** FileNode metadata in the account's metadata capability (vendor namespaces; private or not). */
  metadata?: { private: boolean };
} = {}) {
  const requests: { calls: Call[]; using?: string[]; opts?: unknown }[] = [];
  const cap: Record<string, unknown> = opts.draft18 === false
    ? { forbiddenNameChars: '/', forbiddenNodeNames: ['.', '..'], maxSizeFileNodeName: 255 }
    : { forbiddenNameChars: '/', forbiddenNodeNames: ['.', '..'], maxSizeFileNodeName: 255, supportedNodeTypes: ['File', 'Directory'] };
  const client = {
    getAccountId: () => 'A',
    getFilesAccountId: () => 'A',
    hasCapability: (c: string) => c === 'urn:ietf:params:jmap:blob' ? opts.blob !== false : true,
    getAccountCapability: (c: string) => (c === 'urn:ietf:params:jmap:filenode' ? cap
      : c === 'urn:ietf:params:jmap:metadata' && opts.metadata
        ? { dataTypes: { FileNode: { supportsVendorNamespaces: true, supportsPrivate: opts.metadata.private } } }
        : undefined),
    getFileNameRules: () => ({ forbiddenChars: '/', forbiddenNames: ['.', '..'], maxNameBytes: 255 }),
    getMaxSizeUpload: () => opts.maxUpload ?? 50_000_000,
    request: vi.fn(async (calls: Call[], using?: string[], o?: unknown) => {
      requests.push({ calls, using, opts: o });
      return { methodResponses: await (opts.replies ?? (() => []))(calls, requests.length) };
    }),
    uploadBlob: vi.fn(async () => ({ blobId: 'Bup', type: DOCX, size: 3 })),
    createFileNode: vi.fn(async (name: string) => ({ id: 'N9', name })),
  };
  return { client: client as unknown as IJMAPClient, raw: client, requests };
}

const okReplies = (name = 'Untitled document.docx'): ((calls: Call[]) => Reply[]) => () => [
  ['Blob/upload', { accountId: 'A', created: { b: { id: 'Bnew', size: 3 } } }, 'u'],
  ['FileNode/set', { accountId: 'A', created: { n: { id: 'N1' } } }, 'c'],
  ['FileNode/get', { accountId: 'A', state: 's1', list: [{ id: 'N1', name, blobId: 'Bstored', size: 3, mediaType: DOCX, parentId: 'P1', modified: '2026-12-04T10:00:00Z' }] }, 'g'],
];

describe('createOfficeFile: one JMAP request', () => {
  it('uploads inline, creates with the #b blob and reads the node back (#n) in one request', async () => {
    const { client, requests, raw } = fakeClient({ replies: okReplies() });
    const bytes = new Uint8Array([0x50, 0x4b, 3]).buffer;
    const info = await createOfficeFile(client, 'P1', 'Untitled document.docx', DOCX, bytes);
    expect(requests).toHaveLength(1);
    const [up, set, get] = requests[0].calls;
    expect(up[0]).toBe('Blob/upload');
    expect((up[1].create as Record<string, { data: { 'data:asBase64': string }[] }>).b.data[0]['data:asBase64']).toBe(btoa('PK\u0003'));
    expect(set[0]).toBe('FileNode/set');
    expect(set[1].onExists).toBe('rename');
    expect((set[1].create as Record<string, Record<string, unknown>>).n).toEqual({ '@type': 'File', name: 'Untitled document.docx', blobId: '#b', mediaType: DOCX, parentId: 'P1' });
    expect(get[0]).toBe('FileNode/get');
    expect(get[1].ids).toEqual(['#n']);
    expect(requests[0].using).toContain('urn:ietf:params:jmap:blob');
    expect(requests[0].opts).toEqual({ networkOnly: true });
    expect(info).toMatchObject({ storeId: 'N1', id: 'N1', accountId: 'A', name: 'Untitled document.docx', blobId: 'Bstored', parentStoreId: 'P1', canWrite: true });
    expect(raw.uploadBlob).not.toHaveBeenCalled();
    expect(raw.createFileNode).not.toHaveBeenCalled();
  });

  it('sends `type` (not @type/mediaType) to a server of the older draft, and no parentId at the top', async () => {
    const { client, requests } = fakeClient({ draft18: false, replies: okReplies() });
    await createOfficeFile(client, null, 'Untitled document.docx', DOCX, new ArrayBuffer(4));
    const create = (requests[0].calls[1][1].create as Record<string, Record<string, unknown>>).n;
    expect(create).toEqual({ name: 'Untitled document.docx', blobId: '#b', type: DOCX });
  });

  it('takes the name the server gave on a clash ("(2)")', async () => {
    const { client } = fakeClient({ replies: okReplies('Untitled document (2).docx') });
    const info = await createOfficeFile(client, null, 'Untitled document.docx', DOCX, new ArrayBuffer(4));
    expect(info.name).toBe('Untitled document (2).docx');
  });

  it('tries "name (2)" itself when a server ignores onExists and refuses the clash', async () => {
    const { client, requests } = fakeClient({
      replies: (calls, n) => n === 1
        ? [
          ['Blob/upload', { created: { b: { id: 'B' } } }, 'u'],
          ['FileNode/set', { notCreated: { n: { type: 'alreadyExists' } } }, 'c'],
          ['error', { type: 'invalidResultReference' }, 'g'],
        ]
        : okReplies('Untitled document (2).docx')(calls),
    });
    const info = await createOfficeFile(client, null, 'Untitled document.docx', DOCX, new ArrayBuffer(4));
    expect(requests).toHaveLength(2);
    expect((requests[1].calls[1][1].create as Record<string, { name: string }>).n.name).toBe('Untitled document (2).docx');
    expect(info.name).toBe('Untitled document (2).docx');
  });

  const madeN9: Reply[] = [
    ['FileNode/set', { created: { n: { id: 'N9' } } }, 'c'],
    ['FileNode/get', { state: 's', list: [{ id: 'N9', name: 'x.docx', blobId: 'B9', size: 4, parentId: null }] }, 'g'],
  ];

  it('falls back to an upload, then create + read in one request, when the server has no Blob/upload', async () => {
    const { client, raw, requests } = fakeClient({ blob: false, replies: () => madeN9 });
    const info = await createOfficeFile(client, null, 'x.docx', DOCX, new ArrayBuffer(4));
    expect(raw.uploadBlob).toHaveBeenCalledTimes(1);
    expect(raw.createFileNode).not.toHaveBeenCalled();
    expect(requests).toHaveLength(1);
    expect(requests[0].calls.map((c) => c[0])).toEqual(['FileNode/set', 'FileNode/get']);
    expect((requests[0].calls[0][1].create as Record<string, Record<string, unknown>>).n.blobId).toBe('Bup');
    expect(info.storeId).toBe('N9');
  });

  it('falls back when the server answers Blob/upload with unknownMethod', async () => {
    const { client, raw } = fakeClient({
      replies: (calls) => calls[0][0] === 'Blob/upload'
        ? [['error', { type: 'unknownMethod' }, 'u'], ['error', { type: 'invalidResultReference' }, 'c'], ['error', { type: 'invalidResultReference' }, 'g']]
        : madeN9,
    });
    const info = await createOfficeFile(client, null, 'x.docx', DOCX, new ArrayBuffer(4));
    expect(raw.uploadBlob).toHaveBeenCalledTimes(1);
    expect(info.storeId).toBe('N9');
  });

  it.each([
    ['forbidden', 'noPermission'],
    ['overQuota', 'tooLarge'],
    ['notFound', 'notFound'],
  ])('a refused create (%s) is "%s", and nothing is retried', async (type, reason) => {
    const { client, requests } = fakeClient({
      replies: () => [
        ['Blob/upload', { created: { b: { id: 'B' } } }, 'u'],
        ['FileNode/set', { notCreated: { n: { type, description: 'no' } } }, 'c'],
        ['error', { type: 'invalidResultReference' }, 'g'],
      ],
    });
    await expect(createOfficeFile(client, 'P', 'a.docx', DOCX, new ArrayBuffer(4))).rejects.toMatchObject({ reason });
    expect(requests).toHaveLength(1);
  });

  it('a refused upload (over quota) is "tooLarge"', async () => {
    const { client } = fakeClient({
      replies: () => [
        ['Blob/upload', { notCreated: { b: { type: 'overQuota' } } }, 'u'],
        ['FileNode/set', { notCreated: { n: { type: 'notFound' } } }, 'c'],
        ['error', { type: 'invalidResultReference' }, 'g'],
      ],
    });
    await expect(createOfficeFile(client, null, 'a.docx', DOCX, new ArrayBuffer(4))).rejects.toMatchObject({ reason: 'tooLarge' });
  });

  it('a lost connection is "network" (the editor offers Try again)', async () => {
    const { client } = fakeClient({ replies: () => { throw new TypeError('Failed to fetch'); } });
    await expect(createOfficeFile(client, null, 'a.docx', DOCX, new ArrayBuffer(4))).rejects.toMatchObject({ reason: 'network' });
  });

  it('an ended session is "unauthorized"', async () => {
    const { client } = fakeClient({ replies: () => { throw new Error('HTTP 401 Unauthorized'); } });
    await expect(createOfficeFile(client, null, 'a.docx', DOCX, new ArrayBuffer(4))).rejects.toMatchObject({ reason: 'unauthorized' });
  });

  it('refuses a file over the server upload limit before sending anything', async () => {
    const { client, requests } = fakeClient({ maxUpload: 10, replies: okReplies() });
    await expect(createOfficeFile(client, null, 'a.docx', DOCX, new ArrayBuffer(11))).rejects.toBeInstanceOf(OfficeFileError);
    expect(requests).toHaveLength(0);
  });

  it("makes a file in another account's shared folder there, with the folder's rights", async () => {
    const { client, requests } = fakeClient({
      replies: (calls) => calls[0][0] === 'Blob/upload'
        ? [
          ['Blob/upload', { created: { b: { id: 'B' } } }, 'u'],
          ['FileNode/set', { created: { n: { id: 'F1' } } }, 'c'],
          ['FileNode/get', { list: [{ id: 'F1', name: 'a.docx', blobId: 'B2', size: 4, parentId: 'D1' }] }, 'g'],
        ]
        : [['FileNode/get', { list: [{ id: 'D1', parentId: null, myRights: { mayRead: true, mayModifyContent: true } }] }, 'p0']],
    });
    const info = await createOfficeFile(client, 'X:D1', 'a.docx', DOCX, new ArrayBuffer(4));
    expect(requests[0].calls[0][1].accountId).toBe('X');
    expect(info).toMatchObject({ storeId: 'X:F1', accountId: 'X', parentStoreId: 'X:D1', canWrite: true });
  });
});

/**
 * A server with FileNode metadata that keeps its files: applies FileNode/set creates (with the
 * "(2)" rename of onExists), answers FileNode/query on a metadata key and FileNode/get.
 * `drop(n)`: request n is applied but its answer is lost (a fetch error); `fail(n)`: request n
 * never reaches the server.
 */
function keepingServer(opts: { drop?: number[]; fail?: number[]; queryError?: boolean; existing?: string[]; changeBeforeSave?: boolean } = {}) {
  const nodes: { id: string; name: string; parentId: string | null; meta: Record<string, unknown>; blobId: string }[] =
    (opts.existing ?? []).map((name, i) => ({ id: `E${i}`, name, parentId: 'P1', meta: {}, blobId: 'Bold' }));
  let seq = 0;
  const replies = (calls: Call[], n: number): Reply[] => {
    if (opts.fail?.includes(n)) throw new TypeError('Failed to fetch');
    const out: Reply[] = [];
    const created: Record<string, string> = {};
    let queried: string[] = [];
    for (const [method, args, tag] of calls) {
      if (method === 'Blob/upload') out.push([method, { created: { b: { id: 'Bnew' } } }, tag]);
      else if (method === 'FileNode/set') {
        const done: Record<string, { id: string }> = {};
        for (const [cid, props] of Object.entries((args.create ?? {}) as Record<string, Record<string, unknown>>)) {
          let name = props.name as string;
          for (let k = 2; nodes.some((x) => x.name === name); k++) name = (props.name as string).replace(/\.docx$/, ` (${k}).docx`);
          const id = `N${++seq}`;
          nodes.push({ id, name, parentId: (props.parentId as string) ?? null, meta: (props.privateMetadata ?? props.metadata ?? {}) as Record<string, unknown>, blobId: `B${id}` });
          done[cid] = { id };
          created[cid] = id;
        }
        const updated: Record<string, null> = {};
        for (const [id, patch] of Object.entries((args.update ?? {}) as Record<string, { blobId?: string }>)) {
          const node = nodes.find((x) => x.id === id)!;
          if (patch.blobId) node.blobId = `${patch.blobId}@${id}`;
          updated[id] = null;
        }
        out.push([method, { created: done, updated }, tag]);
      } else if (method === 'FileNode/query') {
        if (opts.queryError) { out.push(['error', { type: 'unsupportedFilter', description: 'no metadata here' }, tag]); continue; }
        const f = args.filter as Record<string, { path: string; value: string }>;
        const cond = f.privateMetadataTextEquals ?? f.metadataTextEquals;
        const [ns, member] = cond.path.split('/');
        queried = nodes.filter((x) => (x.meta[ns] as Record<string, unknown> | undefined)?.[member] === cond.value).map((x) => x.id);
        out.push([method, { ids: queried }, tag]);
      } else if (method === 'FileNode/get') {
        const ids = args['#ids'] ? queried : (args.ids as string[]).map((id) => (id.startsWith('#') ? created[id.slice(1)] : id));
        // Someone else saves the copy between the lookup and our save (the save reads it with state).
        if (opts.changeBeforeSave && tag === 'g0' && nodes[0]) nodes[0].blobId = 'Bsomeone';
        const list = nodes.filter((x) => ids.includes(x.id)).map((x) => ({ id: x.id, name: x.name, blobId: x.blobId, size: 3, parentId: x.parentId, modified: '2026-12-05T10:00:00Z' }));
        out.push([method, { list, state: 's1' }, tag]);
      }
    }
    if (opts.drop?.includes(n)) throw new TypeError('Failed to fetch');
    return out;
  };
  return { nodes, replies };
}

describe('createOfficeFile: a creation key per click (idempotent retry)', () => {
  beforeEach(() => { resetCreateKeysForTest(); resetFileCreateKeyPauseForTest(); });
  const KEY = '0b9c2f4e-6a1d-4c3b-9e8f-1a2b3c4d5e6f';

  it('stores the key in the new node\'s private metadata and uses it as the creation id', async () => {
    const server = keepingServer();
    const { client, requests } = fakeClient({ metadata: { private: true }, replies: server.replies });
    await createOfficeFile(client, 'P1', 'Untitled document.docx', DOCX, new ArrayBuffer(4), { key: KEY });
    const set = requests[0].calls[1];
    const cid = creationIdOf(KEY);
    expect(cid).toMatch(/^n[A-Za-z0-9]+$/);
    expect((set[1].create as Record<string, Record<string, unknown>>)[cid].privateMetadata).toEqual({ [CREATE_KEY_NAMESPACE]: { key: KEY } });
    expect(requests[0].calls[2][1].ids).toEqual([`#${cid}`]);
    expect(requests[0].using).toContain('urn:ietf:params:jmap:metadata');
  });

  it('a lost answer after the server made the file: the retry finds and opens it, exactly one file', async () => {
    const server = keepingServer({ drop: [1] });
    const { client, requests } = fakeClient({ metadata: { private: true }, replies: server.replies });
    const first = createOfficeFile(client, 'P1', 'Untitled document.docx', DOCX, new ArrayBuffer(4), { key: KEY });
    await expect(first).rejects.toMatchObject({ reason: 'network' });
    expect(server.nodes).toHaveLength(1);
    const info = await createOfficeFile(client, 'P1', 'Untitled document.docx', DOCX, new ArrayBuffer(4), { key: KEY });
    expect(server.nodes).toHaveLength(1);
    expect(info.id).toBe(server.nodes[0].id);
    expect(requests).toHaveLength(2);
    expect(requests[1].calls.map((c) => c[0])).toEqual(['FileNode/query', 'FileNode/get']);
    expect(requests[1].calls[0][1].filter).toEqual({ privateMetadataTextEquals: { path: `${CREATE_KEY_NAMESPACE}/key`, value: KEY } });
  });

  it('finds the file even when the server renamed it "(2)" on a clash', async () => {
    const server = keepingServer({ drop: [1], existing: ['Untitled document.docx'] });
    const { client } = fakeClient({ metadata: { private: true }, replies: server.replies });
    await expect(createOfficeFile(client, 'P1', 'Untitled document.docx', DOCX, new ArrayBuffer(4), { key: KEY })).rejects.toBeInstanceOf(OfficeFileError);
    const info = await createOfficeFile(client, 'P1', 'Untitled document.docx', DOCX, new ArrayBuffer(4), { key: KEY });
    expect(info.name).toBe('Untitled document (2).docx');
    expect(server.nodes).toHaveLength(2);
  });

  it('the first try never reached the server (offline): the retry looks, finds nothing, creates once', async () => {
    const server = keepingServer({ fail: [1] });
    const { client, requests } = fakeClient({ metadata: { private: true }, replies: server.replies });
    await expect(createOfficeFile(client, 'P1', 'Untitled document.docx', DOCX, new ArrayBuffer(4), { key: KEY })).rejects.toMatchObject({ reason: 'network' });
    expect(server.nodes).toHaveLength(0);
    const info = await createOfficeFile(client, 'P1', 'Untitled document.docx', DOCX, new ArrayBuffer(4), { key: KEY });
    expect(server.nodes).toHaveLength(1);
    expect(info.id).toBe(server.nodes[0].id);
    expect(requests.map((r) => r.calls[0][0])).toEqual(['Blob/upload', 'FileNode/query', 'Blob/upload']);
  });

  it('a failed lookup is an error, never a second create', async () => {
    const server = keepingServer({ drop: [1], queryError: true });
    const { client, requests } = fakeClient({ metadata: { private: true }, replies: server.replies });
    await expect(createOfficeFile(client, 'P1', 'Untitled document.docx', DOCX, new ArrayBuffer(4), { key: KEY })).rejects.toBeInstanceOf(OfficeFileError);
    await expect(createOfficeFile(client, 'P1', 'Untitled document.docx', DOCX, new ArrayBuffer(4), { key: KEY })).rejects.toThrow(/already made/);
    expect(server.nodes).toHaveLength(1);
    expect(requests.filter((r) => r.calls.some((c) => c[0] === 'FileNode/set'))).toHaveLength(1);
  });

  it('the lookup offline (still no connection) is a network error, no create', async () => {
    const server = keepingServer({ drop: [1], fail: [2] });
    const { client, requests } = fakeClient({ metadata: { private: true }, replies: server.replies });
    await expect(createOfficeFile(client, 'P1', 'Untitled document.docx', DOCX, new ArrayBuffer(4), { key: KEY })).rejects.toBeInstanceOf(OfficeFileError);
    await expect(createOfficeFile(client, 'P1', 'Untitled document.docx', DOCX, new ArrayBuffer(4), { key: KEY })).rejects.toMatchObject({ reason: 'network' });
    // back online: found, still one file
    const info = await createOfficeFile(client, 'P1', 'Untitled document.docx', DOCX, new ArrayBuffer(4), { key: KEY });
    expect(info.id).toBe(server.nodes[0].id);
    expect(server.nodes).toHaveLength(1);
    expect(requests).toHaveLength(3);
  });

  it('a fresh key creates at once (no lookup); two clicks are two keys and two files', async () => {
    const server = keepingServer();
    const { client, requests } = fakeClient({ metadata: { private: true }, replies: server.replies });
    const a = await createOfficeFile(client, 'P1', 'Untitled document.docx', DOCX, new ArrayBuffer(4), { key: KEY });
    const b = await createOfficeFile(client, 'P1', 'Untitled document.docx', DOCX, new ArrayBuffer(4), { key: '7d3e1c2b-0000-4000-8000-000000000002' });
    expect(a.id).not.toBe(b.id);
    expect(server.nodes.map((x) => x.name)).toEqual(['Untitled document.docx', 'Untitled document (2).docx']);
    expect(requests.map((r) => r.calls[0][0])).toEqual(['Blob/upload', 'Blob/upload']);
  });

  it.each([
    ['a file too large to send inline (> 4 MB)', { blob: true, size: 5 * 1024 * 1024 }],
    ['a server without Blob/upload', { blob: false, size: 4 }],
  ])('separate upload path, %s: the key is on the create; a lost answer, then the retry finds the file, exactly one file', async (_what, o) => {
    const server = keepingServer({ drop: [1] });
    const { client, raw, requests } = fakeClient({ metadata: { private: true }, blob: o.blob, replies: server.replies });
    const bytes = new ArrayBuffer(o.size);
    await expect(createOfficeFile(client, 'P1', 'Big.docx', DOCX, bytes, { key: KEY })).rejects.toMatchObject({ reason: 'network' });
    expect(server.nodes).toHaveLength(1);
    expect(requests[0].calls.map((c) => c[0])).toEqual(['FileNode/set', 'FileNode/get']);
    expect((requests[0].calls[0][1].create as Record<string, Record<string, unknown>>)[creationIdOf(KEY)]).toMatchObject({ blobId: 'Bup', privateMetadata: { [CREATE_KEY_NAMESPACE]: { key: KEY } } });
    const info = await createOfficeFile(client, 'P1', 'Big.docx', DOCX, bytes, { key: KEY });
    expect(info.id).toBe(server.nodes[0].id);
    expect(server.nodes).toHaveLength(1);
    expect(raw.uploadBlob).toHaveBeenCalledTimes(1);
    expect(requests[1].calls.map((c) => c[0])).toEqual(['FileNode/query', 'FileNode/get']);
  });

  it('copy / Save-as: a lost answer, then the retry finds the copy and writes the newer bytes into it, exactly one copy', async () => {
    const server = keepingServer({ drop: [1] });
    const { client, raw } = fakeClient({ metadata: { private: true }, replies: server.replies });
    const slot = 'saveAs:P1:Report copy.docx';
    const key = () => targetKey(slot, () => KEY);
    const first = createOfficeFile(client, 'P1', 'Report copy.docx', DOCX, new Uint8Array([1]).buffer, { key: key(), ifFound: 'overwrite' });
    await expect(first).rejects.toMatchObject({ reason: 'network' });
    settleTargetKey(slot, await first.catch((e) => e));
    expect(server.nodes).toHaveLength(1);
    const madeBlob = server.nodes[0].blobId;
    // the user typed more; the retry of the same Save-as sends newer bytes with the same key
    const info = await createOfficeFile(client, 'P1', 'Report copy.docx', DOCX, new Uint8Array([1, 2]).buffer, { key: key(), ifFound: 'overwrite' });
    settleTargetKey(slot);
    expect(server.nodes).toHaveLength(1);
    expect(info.id).toBe(server.nodes[0].id);
    expect(raw.uploadBlob).toHaveBeenCalledTimes(1);
    expect(server.nodes[0].blobId).not.toBe(madeBlob);
    expect(info.blobId).toBe(server.nodes[0].blobId);
    expect(info.size).toBe(2);
    // done: the next Save-as to the same name is a new copy with a new key
    expect(targetKey(slot, () => 'another')).toBe('another');
  });

  it('copy / Save-as: the copy found was changed by someone else meanwhile: a conflict, no second copy', async () => {
    const server = keepingServer({ drop: [1], changeBeforeSave: true });
    const { client } = fakeClient({ metadata: { private: true }, replies: server.replies });
    const slot = 'copy:A:N0:copy';
    await expect(createOfficeFile(client, 'P1', 'Report (copy).docx', DOCX, new ArrayBuffer(3), { key: targetKey(slot, () => KEY), ifFound: 'overwrite' })).rejects.toMatchObject({ reason: 'network' });
    const retry = createOfficeFile(client, 'P1', 'Report (copy).docx', DOCX, new ArrayBuffer(5), { key: targetKey(slot, () => 'unused'), ifFound: 'overwrite' });
    const err = await retry.catch((e) => e);
    expect(err).toMatchObject({ reason: 'conflict' });
    expect(server.nodes).toHaveLength(1);
    expect(server.nodes[0].blobId).toBe('Bsomeone');
    // the conflict was shown: the key is let go, a further try is a new copy (never silent)
    settleTargetKey(slot, err);
    expect(targetKey(slot, () => 'fresh')).toBe('fresh');
  });

  it('a key stays for the retry after a lost connection and goes after a refusal', () => {
    expect(targetKey('t', () => 'k1')).toBe('k1');
    settleTargetKey('t', new TypeError('Failed to fetch'));
    expect(targetKey('t', () => 'k2')).toBe('k1');
    settleTargetKey('t', new OfficeFileError('noPermission', 'no'));
    expect(targetKey('t', () => 'k3')).toBe('k3');
  });

  it.each([
    ['a serverFail method error', 'method'],
    ['an HTTP 500', 'http'],
  ])('a server that breaks on the key (%s): exactly one unkeyed create, and later clicks in the pause go unkeyed', async (_what, how) => {
    const server = keepingServer();
    const keyed = (calls: Call[]) => calls.some((c) => c[0] === 'FileNode/set' && Object.values((c[1].create ?? {}) as Record<string, Record<string, unknown>>).some((p) => 'privateMetadata' in p));
    const { client, requests } = fakeClient({
      metadata: { private: true },
      replies: (calls, n) => {
        if (keyed(calls)) {
          if (how === 'http') throw new Error('Request failed: 500 - internal error');
          return [['Blob/upload', { created: { b: { id: 'B' } } }, 'u'], ['error', { type: 'serverFail' }, 'c'], ['error', { type: 'serverFail' }, 'g']];
        }
        return server.replies(calls, n);
      },
    });
    const a = await createOfficeFile(client, 'P1', 'Untitled document.docx', DOCX, new ArrayBuffer(4), { key: KEY });
    expect(server.nodes).toHaveLength(1);
    expect(a.id).toBe(server.nodes[0].id);
    // an HTTP 500 is ambiguous: the key is looked up first (nothing found); a method error is not
    expect(requests.map((r) => r.calls[0][0])).toEqual(how === 'http' ? ['Blob/upload', 'FileNode/query', 'Blob/upload'] : ['Blob/upload', 'Blob/upload']);
    const sent = requests.length;
    expect(keyed(requests[0].calls)).toBe(true);
    expect(keyed(requests[sent - 1].calls)).toBe(false);
    expect(isFileCreateKeyPaused('A')).toBe(true);
    // a later click in the pause: no key, one request
    await createOfficeFile(client, 'P1', 'Untitled document.docx', DOCX, new ArrayBuffer(4), { key: '7d3e1c2b-0000-4000-8000-000000000003' });
    expect(requests).toHaveLength(sent + 1);
    expect(keyed(requests[sent].calls)).toBe(false);
    expect(requests[sent].using).not.toContain('urn:ietf:params:jmap:metadata');
    // after the pause the key is back
    expect(isFileCreateKeyPaused('A', Date.now() + FILE_CREATE_KEY_PAUSE_MS + 1)).toBe(false);
  });

  it('an HTTP 500 after the server applied the create: the lookup finds it, exactly one file, no unkeyed resend', async () => {
    const server = keepingServer();
    const { client, requests } = fakeClient({
      metadata: { private: true },
      replies: (calls, n) => {
        const out = server.replies(calls, n);
        if (n === 1) throw new Error('Request failed: 500 - internal error');
        return out;
      },
    });
    const info = await createOfficeFile(client, 'P1', 'Untitled document.docx', DOCX, new ArrayBuffer(4), { key: KEY });
    expect(server.nodes).toHaveLength(1);
    expect(info.id).toBe(server.nodes[0].id);
    expect(requests.map((r) => r.calls[0][0])).toEqual(['Blob/upload', 'FileNode/query']);
    expect(isFileCreateKeyPaused('A')).toBe(false);
  });

  it('an HTTP 500, then the lookup without a connection: the error, no resend, no pause', async () => {
    const server = keepingServer({ fail: [2] });
    const { client, requests } = fakeClient({
      metadata: { private: true },
      replies: (calls, n) => {
        if (n === 1) throw new Error('Request failed: 500 - internal error');
        return server.replies(calls, n);
      },
    });
    await expect(createOfficeFile(client, 'P1', 'Untitled document.docx', DOCX, new ArrayBuffer(4), { key: KEY })).rejects.toMatchObject({ reason: 'network' });
    expect(requests).toHaveLength(2);
    expect(server.nodes).toHaveLength(0);
    expect(isFileCreateKeyPaused('A')).toBe(false);
  });

  it('an HTTP 500, then the lookup fails on the server too: pause and one unkeyed create', async () => {
    const server = keepingServer({ queryError: true });
    const { client, requests } = fakeClient({
      metadata: { private: true },
      replies: (calls, n) => {
        if (n === 1) throw new Error('Request failed: 500 - internal error');
        return server.replies(calls, n);
      },
    });
    const info = await createOfficeFile(client, 'P1', 'Untitled document.docx', DOCX, new ArrayBuffer(4), { key: KEY });
    expect(info.id).toBe(server.nodes[0].id);
    expect(server.nodes).toHaveLength(1);
    expect(requests.map((r) => r.calls[0][0])).toEqual(['Blob/upload', 'FileNode/query', 'Blob/upload']);
    expect(isFileCreateKeyPaused('A')).toBe(true);
  });

  it('a network error keeps the key and does not pause', async () => {
    const server = keepingServer({ fail: [1] });
    const { client, requests } = fakeClient({ metadata: { private: true }, replies: server.replies });
    await expect(createOfficeFile(client, 'P1', 'Untitled document.docx', DOCX, new ArrayBuffer(4), { key: KEY })).rejects.toMatchObject({ reason: 'network' });
    expect(isFileCreateKeyPaused('A')).toBe(false);
    expect(requests).toHaveLength(1);
    await createOfficeFile(client, 'P1', 'Untitled document.docx', DOCX, new ArrayBuffer(4), { key: KEY });
    expect(requests[1].calls[0][0]).toBe('FileNode/query');
    const set = requests[2].calls.find((c) => c[0] === 'FileNode/set')!;
    expect((set[1].create as Record<string, Record<string, unknown>>)[creationIdOf(KEY)].privateMetadata).toEqual({ [CREATE_KEY_NAMESPACE]: { key: KEY } });
  });

  it('shared metadata when the server keeps no private metadata', async () => {
    const server = keepingServer();
    const { client, requests } = fakeClient({ metadata: { private: false }, replies: server.replies });
    await createOfficeFile(client, 'P1', 'Untitled document.docx', DOCX, new ArrayBuffer(4), { key: KEY });
    const props = (requests[0].calls[1][1].create as Record<string, Record<string, unknown>>)[creationIdOf(KEY)];
    expect(props.metadata).toEqual({ [CREATE_KEY_NAMESPACE]: { key: KEY } });
    expect(props.privateMetadata).toBeUndefined();
  });

  it('metadata refused for this user: made without the key (nothing was created by the refused try)', async () => {
    let n = 0;
    const { client, requests } = fakeClient({
      metadata: { private: true },
      replies: (calls) => {
        n += 1;
        const cid = Object.keys(calls[1][1].create as object)[0];
        if (n === 1) return [['Blob/upload', { created: { b: { id: 'B' } } }, 'u'], ['FileNode/set', { notCreated: { [cid]: { type: 'invalidProperties', properties: ['privateMetadata'] } } }, 'c'], ['FileNode/get', { list: [] }, 'g']];
        return [['Blob/upload', { created: { b: { id: 'B' } } }, 'u'], ['FileNode/set', { created: { [cid]: { id: 'N1' } } }, 'c'], ['FileNode/get', { list: [{ id: 'N1', name: 'Untitled document.docx', blobId: 'B', size: 3 }] }, 'g']];
      },
    });
    const info = await createOfficeFile(client, 'P1', 'Untitled document.docx', DOCX, new ArrayBuffer(4), { key: KEY });
    expect(info.id).toBe('N1');
    expect(requests).toHaveLength(2);
    expect((requests[1].calls[1][1].create as Record<string, Record<string, unknown>>).n.privateMetadata).toBeUndefined();
  });
});

describe('renameOfficeFile', () => {
  it('renames without onExists (a clash is refused, not renamed) and returns the stored name', async () => {
    const { client, requests } = fakeClient({
      replies: () => [
        ['FileNode/set', { updated: { N1: null } }, 'r'],
        ['FileNode/get', { list: [{ id: 'N1', name: 'Plan.docx' }] }, 'g'],
      ],
    });
    await expect(renameOfficeFile(client, 'N1', 'Plan.docx')).resolves.toBe('Plan.docx');
    expect(requests[0].calls[0][1]).toEqual({ accountId: 'A', update: { N1: { name: 'Plan.docx' } } });
  });

  it('a name another file has is "exists"', async () => {
    const { client } = fakeClient({
      replies: () => [['FileNode/set', { notUpdated: { N1: { type: 'alreadyExists' } } }, 'r'], ['FileNode/get', { list: [] }, 'g']],
    });
    await expect(renameOfficeFile(client, 'N1', 'Taken.docx')).rejects.toMatchObject({ reason: 'exists' });
  });

  it('a file of a read-only share is "noPermission"', async () => {
    const { client } = fakeClient({
      replies: () => [['FileNode/set', { notUpdated: { F: { type: 'forbidden' } } }, 'r'], ['FileNode/get', { list: [] }, 'g']],
    });
    await expect(renameOfficeFile(client, 'X:F', 'b.docx')).rejects.toMatchObject({ reason: 'noPermission' });
  });
});

describe('toBase64', () => {
  it('encodes buffers larger than one argument list', () => {
    const big = new Uint8Array(200_000).map((_, i) => (i * 7) & 0xff);
    expect(toBase64(big.buffer)).toBe(Buffer.from(big).toString('base64'));
  });
});
