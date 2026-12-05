/**
 * The message a team note is about, in the team's account: what a mention's Show opens.
 */

import type { IJMAPClient } from '@/lib/jmap/client-interface';
import type { NoteEntry } from '@/lib/team-mailboxes/note-format';
import type { TeamRef } from '@/lib/team-mailboxes/team';

export async function messageOfNote(client: IJMAPClient, ref: TeamRef, note: NoteEntry): Promise<string | undefined> {
  const own = `jmap:${ref.accountId}/`;
  if (note.key.startsWith(own)) return note.key.slice(own.length) || undefined;
  if (!note.threadId) return undefined;
  try {
    // Header queries find nothing on Stalwart: the note's thread says where it is.
    const thread = await client.getThread(note.threadId, ref.accountId);
    const ids = thread?.emailIds ?? [];
    if (ids.length === 0) return undefined;
    const { list } = client.getTeamNotes ? await client.getTeamNotes(ref.accountId, ids, ['id', 'messageId']) : { list: [] };
    const match = list.find((raw) => Array.isArray(raw.messageId)
      && raw.messageId.some((value) => typeof value === 'string' && value.replace(/^\s*<|>\s*$/g, '') === note.key));
    // Thread/get lists the messages oldest first.
    return typeof match?.id === 'string' ? match.id : ids[ids.length - 1];
  } catch {
    return undefined;
  }
}
