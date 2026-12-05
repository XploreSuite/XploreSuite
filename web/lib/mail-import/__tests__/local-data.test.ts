import { describe, it, expect, vi } from 'vitest';
import { runImport, type ImportOptions, type ImportProgress } from '@/lib/mail-import/engine';
import { checkpointKey, deleteCheckpoint, readCheckpoint } from '@/lib/mail-import/checkpoints';
import { durationWords, importHours } from '@/lib/mail-import/estimate';
import { mboxSource, type ImportItem, type SourceOptions } from '@/lib/mail-import/sources';
import { JMAPClient } from '@/lib/jmap/client';
import type { IJMAPClient, UploadedEmailImport } from '@/lib/jmap/client-interface';
import type { Mailbox } from '@/lib/jmap/types';

const message = (name: string, extra = '') =>
  `Message-ID: <${name}@example.org>\r\nDate: Tue, 05 May 2020 10:00:00 +0000\r\nSubject: ${name}\r\n${extra}\r\nbody of ${name}\r\n`;
const mbox = (names: string[]) => names.map((name) => `From - Tue May 05 10:00:00 2020\r\n${message(name)}\r\n`).join('');
const file = (content: string, name: string, lastModified = 1000) => new File([content], name, { lastModified });

const box = (id: string, name: string, role?: string): Mailbox => ({
  id, name, role, sortOrder: 0, totalEmails: 0, unreadEmails: 0, totalThreads: 0, unreadThreads: 0, isSubscribed: true,
  myRights: {} as Mailbox['myRights'],
} as Mailbox);

/** A server that keeps what it was given, where it was told to put it. */
function fakeServer() {
  const blobs: string[] = [];
  const imported: { text: string; mailboxId: string }[] = [];
  const mailboxes = [box('inbox', 'Inbox', 'inbox'), box('sent', 'Sent', 'sent')];
  const client = {
    getMaxSizeUpload: () => 0,
    getCapabilities: () => ({}),
    getMaxConcurrentRequests: () => 4,
    getAccountId: () => 'acc',
    getMailboxes: async () => mailboxes,
    createMailbox: async (name: string, parentId?: string) => {
      const created = { ...box(`m${mailboxes.length}`, name), parentId };
      mailboxes.push(created);
      return created;
    },
    uploadBlob: async (data: Blob) => {
      blobs.push(await data.text());
      return { blobId: String(blobs.length - 1) };
    },
    importUploadedEmails: async (entries: UploadedEmailImport[]) => entries.map((entry) => {
      imported.push({ text: blobs[Number(entry.blobId)], mailboxId: Object.keys(entry.mailboxIds)[0] });
      return { id: `e${imported.length}` };
    }),
  } as unknown as IJMAPClient;
  const subjects = () => imported.map((m) => /Subject: (.*)/.exec(m.text)?.[1]).sort();
  return { client, imported, mailboxes, subjects };
}

function run(options: Partial<ImportOptions> & Pick<ImportOptions, 'client' | 'files'>): Promise<ImportProgress> {
  // Time that passes when the import sleeps: a pause has to end without the test waiting for it.
  let clock = Date.now();
  return runImport({
    accountId: 'acc',
    targetMailboxId: null,
    keepFolders: true,
    scope: 'scope-a',
    resume: false,
    signal: new AbortController().signal,
    onProgress: () => {},
    now: () => clock,
    sleep: async (ms) => { clock += ms; },
    ...options,
  });
}

let scopeCounter = 0;
const freshScope = () => `scope-${++scopeCounter}`;

describe('a file with its folder given from outside', () => {
  it('mboxSource keeps the folder it was given, and stays at the top without one', async () => {
    const options: SourceOptions = { maxMessageBytes: Infinity, skipBefore: 0 };
    const collect = async (folder?: string[]) => {
      const out: ImportItem[] = [];
      for await (const item of mboxSource(file(mbox(['a']), 'x'), options, folder)) out.push(item);
      return out;
    };
    expect((await collect(['Archives', '2020']))[0]).toMatchObject({ kind: 'message', folder: ['Archives', '2020'] });
    expect((await collect())[0]).toMatchObject({ kind: 'message', folder: [] });
  });

  it('maps folders onto the account: Inbox to its own, a nested one created under its parent', async () => {
    const server = fakeServer();
    const result = await run({
      client: server.client,
      files: [
        { file: file(mbox(['one']), 'p/Inbox'), format: 'mbox', folder: ['Inbox'] },
        { file: file(mbox(['two']), 'p/Sent'), format: 'mbox', folder: ['Sent'] },
        { file: file(mbox(['three']), 'p/Projects/Alpha'), format: 'mbox', folder: ['Projects', 'Alpha'] },
      ],
    });
    expect(result.phase).toBe('done');
    const where = Object.fromEntries(server.imported.map((m) => [/Subject: (.*)/.exec(m.text)![1], m.mailboxId]));
    expect(where.one).toBe('inbox');
    expect(where.two).toBe('sent');
    const projects = server.mailboxes.find((m) => m.name === 'Projects')!;
    const alpha = server.mailboxes.find((m) => m.name === 'Alpha')!;
    expect(where.three).toBe(alpha.id);
    expect(alpha.parentId).toBe(projects.id);
  });
});

describe('resuming', () => {
  it('stopping mid-way leaves a checkpoint, and the next run neither repeats nor loses a message', async () => {
    const server = fakeServer();
    const scope = freshScope();
    const big = mbox(Array.from({ length: 60 }, (_, i) => `m${i}`));
    const theFile = file(big, 'p/Inbox');
    const controller = new AbortController();
    let uploads = 0;
    const upload = server.client.uploadBlob.bind(server.client);
    server.client.uploadBlob = (async (data: Blob, options: { signal?: AbortSignal }) => {
      if (++uploads === 25) controller.abort();
      return upload(data as File, options as never);
    }) as typeof server.client.uploadBlob;
    const first = await run({ client: server.client, scope, signal: controller.signal, files: [{ file: theFile, format: 'mbox', folder: ['Inbox'] }] });
    expect(first.phase).toBe('cancelled');
    const done = server.imported.length;
    expect(done).toBeGreaterThan(0);
    expect(done).toBeLessThan(60);
    const key = checkpointKey({ scope, accountId: 'acc', target: null, keepFolders: true, file: theFile });
    expect(await readCheckpoint(key)).not.toBeNull();

    const second = await run({ client: server.client, scope, resume: true, files: [{ file: theFile, format: 'mbox', folder: ['Inbox'] }] });
    expect(second.phase).toBe('done');
    const subjects = server.subjects();
    expect(subjects).toHaveLength(60);
    expect(new Set(subjects).size).toBe(60);
    await deleteCheckpoint(key);
  });
});

describe('when the server can not be reached', () => {
  const offlineError = () => Object.assign(new Error('Not available offline'), { name: 'OfflineUnavailableError' });

  it('never keeps the mail on this device: every upload says so', async () => {
    const server = fakeServer();
    const upload = vi.spyOn(server.client, 'uploadBlob');
    await run({ client: server.client, scope: freshScope(), files: [{ file: file(mbox(['a']), 'p/Inbox'), format: 'mbox', folder: ['Inbox'] }] });
    expect(upload).toHaveBeenCalledTimes(1);
    expect(upload.mock.calls[0][1]).toMatchObject({ noHold: true });
  });

  it('waits out an offline spell on uploads, without losing a message or using up its tries', async () => {
    const server = fakeServer();
    const real = server.client.uploadBlob.bind(server.client);
    let left = 15;
    server.client.uploadBlob = (async (data: File, options: never) => {
      if (left-- > 0) throw offlineError();
      return real(data, options);
    }) as typeof server.client.uploadBlob;
    let clock = Date.now();
    const seen: ImportProgress[] = [];
    const result = await run({
      client: server.client,
      scope: freshScope(),
      now: () => clock,
      sleep: async (ms) => { clock += ms; },
      onProgress: (p) => seen.push(p),
      files: [{ file: file(mbox(['a', 'b']), 'p/Inbox'), format: 'mbox', folder: ['Inbox'] }],
    });
    expect(result.phase).toBe('done');
    expect(result.failed).toBe(0);
    expect(server.subjects()).toEqual(['a', 'b']);
    expect(seen.some((p) => p.phase === 'paused')).toBe(true);
  });

  it('waits out an offline spell on Email/import too: the uploaded messages still go in', async () => {
    const server = fakeServer();
    const real = server.client.importUploadedEmails!.bind(server.client);
    let left = 8;
    server.client.importUploadedEmails = (async (entries: UploadedEmailImport[]) => {
      if (left-- > 0) throw offlineError();
      return real(entries);
    }) as typeof server.client.importUploadedEmails;
    const result = await run({ client: server.client, scope: freshScope(), files: [{ file: file(mbox(['a']), 'p/Inbox'), format: 'mbox', folder: ['Inbox'] }] });
    expect(result.failed).toBe(0);
    expect(server.subjects()).toEqual(['a']);
  });

  const dropped = () => Object.assign(new TypeError('Failed to fetch'), {});

  it('a connection lost while making a folder pauses: it does not count towards the failures that stop an import', async () => {
    const server = fakeServer();
    const real = server.client.createMailbox.bind(server.client);
    let left = 12;
    server.client.createMailbox = (async (...args: Parameters<typeof real>) => {
      if (left-- > 0) throw dropped();
      return real(...args);
    }) as typeof server.client.createMailbox;
    let clock = Date.now();
    const seen: ImportProgress[] = [];
    const result = await run({
      client: server.client,
      scope: freshScope(),
      now: () => clock,
      sleep: async (ms) => { clock += ms; },
      onProgress: (p) => seen.push(p),
      files: [{ file: file(mbox(['a', 'b', 'c']), 'p/New'), format: 'mbox', folder: ['New'] }],
    });
    expect(result.phase).toBe('done');
    expect(result.failed).toBe(0);
    expect(server.subjects()).toEqual(['a', 'b', 'c']);
    expect(seen.some((p) => p.phase === 'paused')).toBe(true);
  });

  it('a connection lost on Email/import pauses too, and the same messages go in after it', async () => {
    const server = fakeServer();
    const real = server.client.importUploadedEmails!.bind(server.client);
    let left = 12;
    server.client.importUploadedEmails = (async (entries: UploadedEmailImport[]) => {
      if (left-- > 0) throw dropped();
      return real(entries);
    }) as typeof server.client.importUploadedEmails;
    let clock = Date.now();
    const result = await run({
      client: server.client,
      scope: freshScope(),
      now: () => clock,
      sleep: async (ms) => { clock += ms; },
      files: [{ file: file(mbox(['a']), 'p/Inbox'), format: 'mbox', folder: ['Inbox'] }],
    });
    expect(result.failed).toBe(0);
    expect(server.subjects()).toEqual(['a']);
  });

  it('an error from the server itself still counts: that message may be the problem', async () => {
    const server = fakeServer();
    server.client.createMailbox = (async () => { throw new Error('forbidden name'); }) as typeof server.client.createMailbox;
    const result = await run({ client: server.client, scope: freshScope(), files: [{ file: file(mbox(['a']), 'p/New'), format: 'mbox', folder: ['New'] }] });
    expect(result.failed).toBe(1);
    expect(result.failures[0].reason).toBe('forbidden name');
  });

  it('the real Email/import call only takes the server\'s word', async () => {
    const client = new JMAPClient('https://mail.example.org', 'a@example.org', 'pw');
    const request = vi.fn(async () => ({ methodResponses: [['Email/import', { created: { imp0: { id: 'e1' } } }, '0']] }));
    (client as unknown as { request: typeof request }).request = request;
    const results = await client.importUploadedEmails([{ blobId: 'b', mailboxIds: { inbox: true }, keywords: {} }], 'acc');
    expect(results).toEqual([{ id: 'e1' }]);
    expect((request.mock.calls[0] as unknown[])[2]).toMatchObject({ networkOnly: true });
  });

  it('with the browser offline nothing is tried, not even the folder, until it is back', async () => {
    const server = fakeServer();
    const create = vi.spyOn(server.client, 'createMailbox');
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    let naps = 0;
    let clock = Date.now();
    const result = await run({
      client: server.client,
      scope: freshScope(),
      now: () => clock,
      sleep: async (ms) => {
        clock += ms;
        if (++naps <= 3) expect(create).not.toHaveBeenCalled();
        if (naps === 3) onLine.mockReturnValue(true);
      },
      files: [{ file: file(mbox(['a']), 'p/Folder'), format: 'mbox', folder: ['Folder'] }],
    });
    onLine.mockRestore();
    expect(naps).toBeGreaterThanOrEqual(3);
    expect(result.phase).toBe('done');
    expect(create).toHaveBeenCalled();
    expect(server.subjects()).toEqual(['a']);
  });

  it('stops at once on a client that can only answer from this device', async () => {
    const server = fakeServer();
    (server.client as unknown as { isOfflineOnly: () => boolean }).isOfflineOnly = () => true;
    const upload = vi.spyOn(server.client, 'uploadBlob');
    const result = await run({ client: server.client, scope: freshScope(), files: [{ file: file(mbox(['a']), 'p/Inbox'), format: 'mbox', folder: ['Inbox'] }] });
    expect(result).toMatchObject({ phase: 'failed', error: 'import:network' });
    expect(upload).not.toHaveBeenCalled();
  });
});

describe('how long it takes', () => {
  it('goes by whichever limit comes first', () => {
    expect(importHours({ bytes: 100_000_000 })).toBe(2);
    expect(importHours({ bytes: 1_000_000, messages: 3000 })).toBe(3);
    expect(importHours({ bytes: 100_000_000 }, { files: 10_000, bytes: 200_000_000 })).toBe(0.5);
  });

  it('says it in hours, then days, rounded up', () => {
    expect(durationWords(2.2)).toEqual({ unit: 'hours', count: 3 });
    expect(durationWords(47)).toEqual({ unit: 'hours', count: 47 });
    expect(durationWords(49)).toEqual({ unit: 'days', count: 3 });
  });
});
