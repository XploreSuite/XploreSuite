import { describe, expect, it, vi } from 'vitest';
import type { IJMAPClient } from '@/lib/jmap/client-interface';
import type { NoteEntry } from '../note-format';
import type { TeamRef } from '../team';
import { messageOfNote } from '../note-message';

const REF = { loginId: 'bob@one', accountId: 'g' } as TeamRef;

function note(partial: Partial<NoteEntry> = {}): NoteEntry {
  return { id: 'n1', messageId: null, key: 'jmap:g/offer', threadId: null, kind: 'note', author: { id: 'mabel', name: 'Mabel' }, at: 0, mentions: [], ...partial } as NoteEntry;
}

describe('the message a note is about', () => {
  it('reads the id straight from a key in the team account', async () => {
    expect(await messageOfNote({} as IJMAPClient, REF, note())).toBe('offer');
  });

  it('finds it by Message-ID in the note thread, else takes the newest there', async () => {
    const client = {
      getThread: vi.fn(async () => ({ emailIds: ['m1', 'm2', 'm3'] })),
      getTeamNotes: vi.fn(async () => ({ list: [{ id: 'm2', messageId: ['offer@example.org'] }] })),
    } as unknown as IJMAPClient;
    expect(await messageOfNote(client, REF, note({ key: 'offer@example.org', threadId: 't1' }))).toBe('m2');
    expect(await messageOfNote(client, REF, note({ key: 'other@example.org', threadId: 't1' }))).toBe('m3');
  });

  it('gives up without a thread, or when the server fails', async () => {
    expect(await messageOfNote({} as IJMAPClient, REF, note({ key: 'offer@example.org' }))).toBeUndefined();
    const failing = { getThread: vi.fn(async () => { throw new Error('down'); }) } as unknown as IJMAPClient;
    expect(await messageOfNote(failing, REF, note({ key: 'offer@example.org', threadId: 't1' }))).toBeUndefined();
  });
});
