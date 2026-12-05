/**
 * A team note is one small plain-text message in the "Team notes" folder of a
 * team mailbox (lib/team-mailboxes/hidden-folders.ts), created with
 * Email/set and never sent:
 *
 *   From: the person who wrote it          To: the group's address
 *   Subject: Note: <subject of the message it is about>
 *   Message-ID: <uuid@notes.xploresuite.invalid>
 *   X-XploreSuite-Note-For: <Message-ID of that message>
 *   X-XploreSuite-Note-Thread: <its thread id in the group account>
 *   X-XploreSuite-Note-Kind: note | assigned | unassigned | done | reopened
 *   X-XploreSuite-Note-Mentions: <principal ids, comma-separated>
 *   X-XploreSuite-Note-Author: <the writer's principal id>, so members can be
 *     mentioned once they wrote a note, where no names list or directory
 *     knows their id
 *   keywords $seen, $xploresuite-note, and $xploresuite-mention-<id> per mention
 *   (notes written before the rename have the old keywords and header
 *   names, LEGACY_KEYWORD_PREFIX and LEGACY_HEADER_PREFIX; they are read
 *   and matched the same)
 *
 * The For header ties the note to its message by Message-ID, which survives
 * moves between folders and accounts; a message without one is keyed
 * `jmap:<accountId>/<emailId>`. The thread header only lets list rows count
 * their notes without loading the conversation. No In-Reply-To or References,
 * so the server never threads a note into the customer's conversation.
 * Timeline entries (assigned, done, ...) are notes of that kind with no text;
 * for `assigned` and `unassigned` the mentions header names the person, but
 * only kind `note` ever notifies anyone.
 *
 * Kind `member` says only "I am in this team": a member writes one, keyed
 * MEMBER_KEY and about no message, the first time they open the team
 * mailbox on a server that keeps no names list (Stalwart 0.16), so the
 * others can @ them and assign them before they wrote anything. It shows
 * nowhere; clients before it drop the unknown kind.
 */

import { HEADER_PREFIX, LEGACY_HEADER_PREFIX, LEGACY_KEYWORD_PREFIX } from '@/lib/legacy-data-names';
import { NOTE_KEYWORD, anyKeyword } from './hidden-folders';

export type NoteKind = 'note' | 'assigned' | 'unassigned' | 'done' | 'reopened' | 'member';
export const NOTE_KINDS: readonly NoteKind[] = ['note', 'assigned', 'unassigned', 'done', 'reopened', 'member'];

/**
 * The domain of a note's own Message-ID and of MEMBER_KEY. Notes from before
 * the rename have the old product's domain there; nothing looks a note up by
 * it (notes are found by folder, keyword and headers), so they read the same.
 */
const NOTES_DOMAIN = 'notes.xploresuite.invalid';

/** The For value of a `member` entry: no message has it, so no conversation shows it. */
export const MEMBER_KEY = `member@${NOTES_DOMAIN}`;

/** Longest note that can be written. Longer ones from other clients are shown cut. */
export const MAX_NOTE_CHARS = 4000;

const MENTION_PREFIX = '$xploresuite-mention-';
const LEGACY_MENTION_PREFIX = `${LEGACY_KEYWORD_PREFIX}mention-`;

/** The keyword a note carries for each member it mentions. */
export function mentionKeyword(principalId: string): string {
  return `${MENTION_PREFIX}${principalId.toLowerCase()}`;
}

/** On a message that has notes (for the With notes filter). */
export const NOTES_KEYWORD = '$xploresuite-notes';
/** NOTES_KEYWORD on messages marked before the rename: recognised, never written. */
export const LEGACY_NOTES_KEYWORD = `${LEGACY_KEYWORD_PREFIX}notes`;

/** A filter condition: a message (or, with someInThreadHaveKeyword, its conversation) mentions `principalId`, under either name. */
export function mentionCondition(principalId: string, condition: 'hasKeyword' | 'someInThreadHaveKeyword' = 'hasKeyword'): Record<string, unknown> {
  const id = principalId.toLowerCase();
  return anyKeyword(condition, [`${MENTION_PREFIX}${id}`, `${LEGACY_MENTION_PREFIX}${id}`]);
}

/** A filter condition: a conversation has notes, under either name. */
export function withNotesCondition(): Record<string, unknown> {
  return anyKeyword('someInThreadHaveKeyword', [NOTES_KEYWORD, LEGACY_NOTES_KEYWORD]);
}

/** Whether a keyword is one the notes put on the message they are about (With notes, a mention), under either name. */
export function isNoteMarkKeyword(keyword: string): boolean {
  return keyword === NOTES_KEYWORD || keyword === LEGACY_NOTES_KEYWORD
    || keyword.startsWith(MENTION_PREFIX) || keyword.startsWith(LEGACY_MENTION_PREFIX);
}

const NOTE_HEADERS = { for: 'Note-For', thread: 'Note-Thread', kind: 'Note-Kind', mentions: 'Note-Mentions', author: 'Note-Author' } as const;
export type NoteHeader = keyof typeof NOTE_HEADERS;

const headerProperties = (prefix: string) => Object.fromEntries(
  Object.entries(NOTE_HEADERS).map(([key, name]) => [key, `header:${prefix}${name}:asText`]),
) as Record<NoteHeader, string>;

/** The note headers as Email/get properties, under the names a note is written with. */
export const NOTE_HEADER_PROPERTIES: Readonly<Record<NoteHeader, string>> = headerProperties(HEADER_PREFIX);
/** The same headers on notes written before the rename. */
const LEGACY_NOTE_HEADER_PROPERTIES: Readonly<Record<NoteHeader, string>> = headerProperties(LEGACY_HEADER_PREFIX);

/** Every note header under both names: what a read of notes asks for (the push preview asks for these without the rest). */
export const NOTE_HEADER_READ_PROPERTIES: readonly string[] = [
  ...Object.values(NOTE_HEADER_PROPERTIES), ...Object.values(LEGACY_NOTE_HEADER_PROPERTIES),
];

/** A note header of an Email/get answer (NOTE_HEADER_READ_PROPERTIES): the current name, else the one from before the rename. */
export function noteHeader(raw: Record<string, unknown>, header: NoteHeader): unknown {
  const value = raw[NOTE_HEADER_PROPERTIES[header]];
  return typeof value === 'string' && value.trim() ? value : raw[LEGACY_NOTE_HEADER_PROPERTIES[header]];
}

const H_FOR = NOTE_HEADER_PROPERTIES.for;
const H_THREAD = NOTE_HEADER_PROPERTIES.thread;
const H_KIND = NOTE_HEADER_PROPERTIES.kind;
const H_MENTIONS = NOTE_HEADER_PROPERTIES.mentions;
const H_AUTHOR = NOTE_HEADER_PROPERTIES.author;

/** What the index reads of a note: no body, no preview (megabytes for a big team). */
export const NOTE_INDEX_PROPERTIES: readonly string[] = [
  'id', 'receivedAt', 'from', 'keywords', 'mailboxIds', 'messageId', 'subject', ...NOTE_HEADER_READ_PROPERTIES,
];

export interface NoteAuthor {
  name: string;
  email: string;
  /** The writer's principal id, where the note names it. */
  id?: string;
}

export interface NoteEntry {
  /** The note message's JMAP id in the group account. */
  id: string;
  /** Its own Message-ID (kept so Undo can bring it back the same). */
  messageId: string | null;
  /** Message-ID of the message it is about, or `jmap:<accountId>/<emailId>`. */
  key: string;
  /** Thread id of that message in the group account, when the writer knew it. */
  threadId: string | null;
  kind: NoteKind;
  author: NoteAuthor;
  /** When it was written (server receivedAt), ms. */
  at: number;
  /** Principal ids, lower case. */
  mentions: string[];
  /** The text, once loaded; '' for timeline entries. */
  text?: string;
  /** The note was longer than MAX_NOTE_CHARS and is shown cut. */
  truncated?: boolean;
  /** Subject of the message it is about (from "Note: <subject>"), kept for Undo. */
  subject?: string;
}

/** `<abc@x>` → `abc@x`; trims and drops one pair of brackets. */
export function stripAngles(value: string): string {
  const trimmed = value.trim();
  return trimmed.startsWith('<') && trimmed.endsWith('>') ? trimmed.slice(1, -1).trim() : trimmed;
}

/**
 * The key notes about this message use: its Message-ID, or
 * `jmap:<accountId>/<emailId>` when it has none.
 */
export function noteKeyFor(email: { id: string; messageId?: readonly string[] | string | null }, accountId: string): string {
  // The server sends an array; some store types call it a string.
  const ids = Array.isArray(email.messageId) ? email.messageId : [email.messageId];
  const first = ids.find((id): id is string => typeof id === 'string' && !!id.trim());
  return first ? stripAngles(first) : `jmap:${accountId}/${email.id}`;
}

/** "Note: <subject>", one line, at most 200 characters. */
export function noteSubject(subject: string | null | undefined): string {
  const line = (subject ?? '').replace(/\s+/g, ' ').trim();
  return `Note: ${line}`.slice(0, 200).trimEnd();
}

/** How a text fits the limit: characters left, or how many too many. */
export function noteLength(text: string): { left: number; over: number } {
  const length = [...text].length;
  return { left: Math.max(0, MAX_NOTE_CHARS - length), over: Math.max(0, length - MAX_NOTE_CHARS) };
}

function newMessageId(): string {
  const random = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  return `${random}@${NOTES_DOMAIN}`;
}

export interface NoteDraft {
  mailboxId: string;
  author: NoteAuthor;
  groupAddress: string;
  /** Subject of the message the note is about. */
  subject: string | null | undefined;
  key: string;
  threadId?: string | null;
  kind: NoteKind;
  /** Principal ids already checked against the team (mentions.ts). */
  mentions?: readonly string[];
  text?: string;
  /** Kept on Undo so the note comes back with the same key and time. */
  messageId?: string;
  receivedAt?: string;
}

/**
 * The Email/set create object for a note. Throws on text over the limit or a
 * kind that isn't known: the caller checks first, so this is a bug guard.
 */
export function buildNoteEmail(draft: NoteDraft): { email: Record<string, unknown>; messageId: string } {
  if (!NOTE_KINDS.includes(draft.kind)) throw new Error(`Unknown note kind ${draft.kind}`);
  const text = draft.kind === 'note' ? (draft.text ?? '').trim() : '';
  if (noteLength(text).over > 0) throw new Error('The note is too long');
  const messageId = draft.messageId ?? newMessageId();
  const mentions = [...new Set((draft.mentions ?? []).map((id) => id.toLowerCase()))];
  const keywords: Record<string, boolean> = { $seen: true, [NOTE_KEYWORD]: true };
  if (draft.kind === 'note') for (const id of mentions) keywords[mentionKeyword(id)] = true;
  const email: Record<string, unknown> = {
    mailboxIds: { [draft.mailboxId]: true },
    keywords,
    from: [{ name: draft.author.name || null, email: draft.author.email }],
    to: [{ name: null, email: draft.groupAddress }],
    subject: noteSubject(draft.subject),
    messageId: [messageId],
    [H_FOR]: `<${draft.key}>`,
    [H_KIND]: draft.kind,
    bodyStructure: { type: 'text/plain', partId: '1' },
    bodyValues: { '1': { value: text } },
  };
  if (draft.threadId) email[H_THREAD] = draft.threadId;
  if (mentions.length > 0) email[H_MENTIONS] = mentions.join(', ');
  const authorId = parseMentions(draft.author.id)[0];
  if (authorId) email[H_AUTHOR] = authorId;
  if (draft.receivedAt) email.receivedAt = draft.receivedAt;
  return { email, messageId };
}

function str(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

/** Ids from "cj, Mabel ,x" → ['cj', 'mabel', 'x']; anything that isn't an id is dropped. */
export function parseMentions(value: unknown): string[] {
  const raw = str(value);
  if (!raw) return [];
  return [...new Set(raw.split(/[\s,]+/).map((id) => id.trim().toLowerCase()).filter((id) => /^[a-z0-9][a-z0-9_.-]{0,100}$/.test(id)))];
}

/**
 * A note from an Email/get answer (NOTE_INDEX_PROPERTIES, plus bodyValues /
 * textBody when the text was asked for). Null when it isn't a usable note: no
 * For header, an unknown kind, or no sender.
 */
export function parseNote(raw: Record<string, unknown>): NoteEntry | null {
  const id = str(raw.id);
  const forValue = str(noteHeader(raw, 'for'));
  const kind = str(noteHeader(raw, 'kind'))?.toLowerCase() as NoteKind | undefined;
  if (!id || !forValue || !kind || !NOTE_KINDS.includes(kind)) return null;
  const key = stripAngles(forValue);
  if (!key) return null;
  const from = Array.isArray(raw.from) ? (raw.from[0] as { name?: unknown; email?: unknown } | undefined) : undefined;
  const authorEmail = str(from?.email);
  if (!authorEmail) return null;
  const at = Date.parse(String(raw.receivedAt ?? ''));
  const messageIds = Array.isArray(raw.messageId) ? raw.messageId : [];
  const entry: NoteEntry = {
    id,
    messageId: typeof messageIds[0] === 'string' ? stripAngles(messageIds[0]) : null,
    key,
    threadId: str(noteHeader(raw, 'thread')),
    kind,
    author: { name: str(from?.name) ?? '', email: authorEmail.toLowerCase(), ...(parseMentions(noteHeader(raw, 'author'))[0] ? { id: parseMentions(noteHeader(raw, 'author'))[0] } : {}) },
    at: Number.isFinite(at) ? at : 0,
    mentions: parseMentions(noteHeader(raw, 'mentions')),
  };
  const subject = typeof raw.subject === 'string' ? raw.subject.replace(/^\s*Note:\s?/, '') : undefined;
  if (subject !== undefined) entry.subject = subject;
  const text = noteTextOf(raw);
  if (text !== undefined) {
    const chars = [...text];
    entry.truncated = chars.length > MAX_NOTE_CHARS;
    entry.text = entry.truncated ? `${chars.slice(0, MAX_NOTE_CHARS).join('')}…` : text;
  }
  if (kind !== 'note') entry.text = '';
  return entry;
}

/** The plain text of a note from bodyValues, if the answer carried it. */
function noteTextOf(raw: Record<string, unknown>): string | undefined {
  const values = raw.bodyValues as Record<string, { value?: unknown }> | undefined;
  if (!values) return undefined;
  const parts = Array.isArray(raw.textBody) ? (raw.textBody as Array<{ partId?: string }>) : [];
  const partId = parts.find((p) => p.partId && values[p.partId])?.partId ?? Object.keys(values)[0];
  const value = partId ? values[partId]?.value : undefined;
  return typeof value === 'string' ? value.replace(/\r\n/g, '\n').trim() : '';
}

/** Whether `author` wrote this note (the address decides, case-insensitive). */
export function isOwnNote(entry: Pick<NoteEntry, 'author'>, ownEmail: string | null | undefined): boolean {
  return !!ownEmail && entry.author.email === ownEmail.trim().toLowerCase();
}
