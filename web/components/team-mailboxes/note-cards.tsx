'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Avatar } from '@/components/ui/avatar';
import { LinkifiedText } from '@/components/ui/linkified-text';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { Lock, RotateCcw, Trash2 } from '@/components/icons';
import { cn } from '@/lib/utils';
import type { NoteEntry } from '@/lib/team-mailboxes/note-format';
import type { PendingNote } from '@/stores/team-mailbox-store';

/** A person's name as notes show it: the name, else the address's local part. */
export function displayName(author: { name?: string; email: string }): string {
  return author.name?.trim() || author.email.split('@')[0];
}

/** "14:02" today, else "20 Nov, 14:02" (with the year when it isn't this year). */
export function noteTime(at: number, locale: string, now = Date.now()): string {
  const date = new Date(at);
  const today = new Date(now);
  const sameDay = date.toDateString() === today.toDateString();
  const time = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(date);
  if (sameDay) return time;
  const day = new Intl.DateTimeFormat(locale, {
    day: 'numeric', month: 'short', ...(date.getFullYear() !== today.getFullYear() ? { year: 'numeric' } : {}),
  }).format(date);
  return `${day}, ${time}`;
}

function fullTime(at: number, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeStyle: 'short' }).format(new Date(at));
}

interface NoteCardProps {
  note: NoteEntry;
  /** Shown only on the user's own notes. */
  onDelete?: () => void;
  /** The note a notification pointed at. */
  highlighted?: boolean;
}

/** One note: avatar, name, time, text (links clickable, never HTML). */
export function NoteCard({ note, onDelete, highlighted }: NoteCardProps) {
  const t = useTranslations('team_mailboxes');
  const locale = useLocale();
  const name = displayName(note.author);
  const time = noteTime(note.at, locale);
  return (
    <li
      className="xs-note flex gap-3 px-3 py-2.5"
      data-highlighted={highlighted ? '' : undefined}
      aria-label={t('note_from', { name, time })}
      data-team-note={note.id}
      tabIndex={-1}
    >
      <Avatar name={name} email={note.author.email} size="sm" disableFavicon className="mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <Text weight="semibold" truncate>{name}</Text>
          <Text size="xs" tone="muted" className="shrink-0"><time dateTime={new Date(note.at).toISOString()} title={fullTime(note.at, locale)}>{time}</time></Text>
        </div>
        <p dir="auto" className="mt-0.5 whitespace-pre-wrap break-words">
          {note.text === undefined
            ? <Skeleton className="inline-block h-3 w-40 max-w-full align-middle" />
            : <LinkifiedText text={note.text} />}
        </p>
      </div>
      {onDelete && (
        <IconButton label={t('delete')} onClick={onDelete} className="-me-1 -mt-0.5 shrink-0">
          <Trash2 className="xs-ic" />
        </IconButton>
      )}
    </li>
  );
}

/** A note on its way to the server, or one that couldn't be saved (with Retry). */
export function PendingNoteCard({ pending, author, onRetry, onEdit }: {
  pending: PendingNote;
  author: { name: string; email: string };
  onRetry: () => void;
  /** Takes the card away and puts its text back into the note field. */
  onEdit?: () => void;
}) {
  const t = useTranslations('team_mailboxes');
  const tCommon = useTranslations('common');
  const name = displayName(author);
  const failed = pending.status === 'error';
  return (
    <li
      className={cn('xs-note flex gap-3 px-3 py-2.5', !failed && 'opacity-80')}
      data-state={failed ? 'error' : undefined}
      aria-label={t('note_from', { name, time: failed ? t('save_failed') : t('sending') })}
      data-team-note-pending={pending.localId}
    >
      <Avatar name={name} email={author.email} size="sm" disableFavicon className="mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <Text weight="semibold" truncate>{name}</Text>
          <Text size="xs" tone="muted" className="shrink-0">{failed ? null : t('sending')}</Text>
        </div>
        <p dir="auto" className="mt-0.5 whitespace-pre-wrap break-words">{pending.text}</p>
        {failed && (
          <div className="mt-2 flex flex-wrap items-center gap-2" role="alert">
            <Text tone="bad">{pending.error === 'overQuota' ? t('full') : pending.error === 'forbidden' ? t('read_only') : pending.error === 'offline' ? t('offline') : t('save_failed')}</Text>
            {pending.error !== 'forbidden' && pending.error !== 'overQuota' && (
              <Button variant="secondary" size="sm" onClick={onRetry} leadingIcon={<RotateCcw className="xs-ic" />}>
                {t('retry')}
              </Button>
            )}
            {onEdit && (
              <Button variant="secondary" size="sm" onClick={onEdit}>
                {tCommon('edit')}
              </Button>
            )}
          </div>
        )}
      </div>
    </li>
  );
}

/** A timeline entry: one grey line, "Linus assigned this to Josh". */
export function TimelineLine({ note, nameOf }: { note: NoteEntry; nameOf: (principalId: string) => string | null }) {
  const t = useTranslations('team_mailboxes');
  const locale = useLocale();
  const name = displayName(note.author);
  const assignee = note.mentions[0] ? nameOf(note.mentions[0]) : null;
  // The writer's own id: notes from before 1.22 carry none, then the name decides.
  const self = (id: string) => (note.author.id ? note.author.id.toLowerCase() === id.toLowerCase() : assignee === name);
  const about = note.mentions[0];
  const text = note.kind === 'assigned'
    ? (about && self(about) ? t('timeline_took', { name }) : t('timeline_assigned', { name, assignee: assignee ?? t('someone') }))
    : note.kind === 'unassigned'
      ? (!about ? t('timeline_unassigned', { name })
        : self(about) ? t('timeline_left', { name })
          : t('timeline_unassigned_person', { name, assignee: assignee ?? t('someone') }))
      : note.kind === 'done' ? t('timeline_done', { name })
        : t('timeline_reopened', { name });
  return (
    <Text as="li" size="xs" tone="muted" className="flex items-center justify-center gap-2 px-2 py-1 text-center" data-team-timeline={note.id}>
      <span>{text}</span>
      <time className="opacity-75" dateTime={new Date(note.at).toISOString()} title={fullTime(note.at, locale)}>· {noteTime(note.at, locale)}</time>
    </Text>
  );
}

/** "Only your team sees this", above the first notes of a conversation. */
export function TeamOnlyLine() {
  const t = useTranslations('team_mailboxes');
  return (
    <Text as="p" size="xs" tone="muted" className="flex items-center gap-1.5 px-1" data-team-only="">
      <Lock className="xs-ic" data-size="xs" aria-hidden="true" />
      {t('team_only')}
    </Text>
  );
}
