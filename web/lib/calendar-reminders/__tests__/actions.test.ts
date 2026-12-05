import { describe, expect, it, vi } from 'vitest';
import type { ReminderAlert } from '@/lib/store/reminders/ledger';
import { joinLabel, joinMeeting, missedBody } from '../actions';

function alert(partial: Partial<ReminderAlert> = {}): ReminderAlert {
  return {
    key: 'j1:uid-1:a:1', jmap: 'j1', uid: 'uid-1', kind: 'event', baseEventId: 'e1', recurrenceId: null, alertId: 'a', fireTimeMs: 1,
    title: 'Board meeting', start: '2026-11-10T10:00:00', startMs: 2, joinUrl: null, joinHost: null, timeZone: 'Europe/Berlin', calendarId: 'cal1', calendarName: 'Personal',
    ...partial,
  };
}

describe('what a summary says', () => {
  it('names three at most, and an untitled one by the neutral title', () => {
    const labels = { untitled: 'UNTITLED', missedMore: (count: number) => `and ${count} more` };
    const alerts = ['A', '', 'C', 'D', 'E'].map((title) => alert({ title, key: title || 'none' }));
    expect(missedBody(alerts, labels)).toBe('A, UNTITLED, C, and 2 more');
    expect(missedBody(alerts.slice(0, 2), labels)).toBe('A, UNTITLED');
  });

  it('says where a link to an unknown service goes', () => {
    const labels = { join: 'Join', joinHost: (host: string) => `Join (${host})` };
    expect(joinLabel(alert(), labels)).toBe('Join');
    expect(joinLabel(alert({ joinHost: 'meet.example' }), labels)).toBe('Join (meet.example)');
  });
});

describe('Join is only ever a web link', () => {
  for (const url of ['ms-msdt:/id PCWDiagnostic', 'search-ms:query=x', 'smb://evil.example/share', 'https://meet.google.com@evil.example/x', 'javascript:alert(1)', 'not a link']) {
    it(`opens nothing for ${url}`, async () => {
      const open = vi.spyOn(window, 'open').mockImplementation(() => null);
      expect(await joinMeeting(url)).toBe(false);
      expect(open).not.toHaveBeenCalled();
      open.mockRestore();
    });
  }

  it('opens a web link in a new tab', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    expect(await joinMeeting('https://meet.jit.si/y')).toBe(true);
    expect(open).toHaveBeenCalledWith('https://meet.jit.si/y', '_blank', 'noopener,noreferrer');
    open.mockRestore();
  });
});
