// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it, vi } from 'vitest';
import type { IJMAPClient } from '@/lib/jmap/client-interface';
import { OfficeFileError, createOfficeFile, renameOfficeFile, toBase64 } from '../xs-office-jmap';

type Call = [string, Record<string, unknown>, string];
type Reply = [string, Record<string, unknown>, string];

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/** A client as Files has it: own files account "A", Stalwart 1.0's filenode capability (draft 18). */
function fakeClient(opts: {
  replies?: (calls: Call[], n: number) => Reply[] | Promise<Reply[]>;
  blob?: boolean;
  draft18?: boolean;
  maxUpload?: number;
} = {}) {
  const requests: { calls: Call[]; using?: string[]; opts?: unknown }[] = [];
  const cap: Record<string, unknown> = opts.draft18 === false
    ? { forbiddenNameChars: '/', forbiddenNodeNames: ['.', '..'], maxSizeFileNodeName: 255 }
    : { forbiddenNameChars: '/', forbiddenNodeNames: ['.', '..'], maxSizeFileNodeName: 255, supportedNodeTypes: ['File', 'Directory'] };
  const client = {
    getAccountId: () => 'A',
    getFilesAccountId: () => 'A',
    hasCapability: (c: string) => c === 'urn:ietf:params:jmap:blob' ? opts.blob !== false : true,
    getAccountCapability: (c: string) => (c === 'urn:ietf:params:jmap:filenode' ? cap : undefined),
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

  it('falls back to upload + create + read when the server has no Blob/upload', async () => {
    const { client, raw, requests } = fakeClient({
      blob: false,
      replies: () => [['FileNode/get', { state: 's', list: [{ id: 'N9', name: 'x.docx', blobId: 'B9', size: 4, parentId: null }] }, 'g0']],
    });
    const info = await createOfficeFile(client, null, 'x.docx', DOCX, new ArrayBuffer(4));
    expect(raw.uploadBlob).toHaveBeenCalledTimes(1);
    expect(raw.createFileNode).toHaveBeenCalledTimes(1);
    expect(requests.every((r) => r.calls[0][0] !== 'Blob/upload')).toBe(true);
    expect(info.storeId).toBe('N9');
  });

  it('falls back when the server answers Blob/upload with unknownMethod', async () => {
    const { client, raw } = fakeClient({
      replies: (calls) => calls[0][0] === 'Blob/upload'
        ? [['error', { type: 'unknownMethod' }, 'u'], ['error', { type: 'invalidResultReference' }, 'c'], ['error', { type: 'invalidResultReference' }, 'g']]
        : [['FileNode/get', { state: 's', list: [{ id: 'N9', name: 'x.docx', blobId: 'B9', size: 4, parentId: null }] }, 'g0']],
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
