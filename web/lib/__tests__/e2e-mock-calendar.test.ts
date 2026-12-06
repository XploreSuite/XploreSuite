// @vitest-environment node
//
// The e2e emulator's calendar seed (e2e/support/mock-calendar.ts, --suite-apps=seeded) and the
// emulator's CalendarEvent/query: what the calendar screens of ui-real-shots.mjs are shot from.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expandRecurringEvents } from '@/lib/recurrence-expansion';
import type { CalendarEvent } from '@/lib/jmap/types';

// 11:30 IST on Saturday 5 Dec 2026, and on the Sunday after
const SATURDAY = Date.parse('2026-12-05T06:00:00Z');
const SUNDAY = Date.parse('2026-12-06T06:00:00Z');

type Seed = typeof import('../../e2e/support/mock-calendar');

async function seedAt(now: number): Promise<Seed> {
  vi.resetModules();
  vi.stubEnv('XS_SEED_NOW', String(now));
  return import('../../e2e/support/mock-calendar');
}

afterEach(() => {
  vi.unstubAllEnvs();
});

const events = (seed: Seed) => seed.fixtures.CalendarEvent.filter((r) => r['@type'] === 'Event') as unknown as CalendarEvent[];
const tasks = (seed: Seed) => seed.fixtures.CalendarEvent.filter((r) => r['@type'] === 'Task') as unknown as Array<{ title: string; due: string | null; progress: string }>;
const byTitle = (seed: Seed, title: string) => events(seed).find((e) => e.title === title)!;

describe('mock-calendar seed', () => {
  it('puts today\'s events on the clock\'s day, before and after 11:30, two overlapping', async () => {
    const seed = await seedAt(SATURDAY);
    expect(byTitle(seed, 'Call with Rajesh: cardamom rates').start).toBe('2026-12-05T10:00:00');
    expect(byTitle(seed, 'Supplier tasting: Malabar Estates').start).toBe('2026-12-05T12:00:00');
    expect(byTitle(seed, 'GST filing review').start).toBe('2026-12-05T13:00:00'); // inside the tasting (12:00-13:30)
    expect(byTitle(seed, 'Supplier tasting: Malabar Estates').utcStart).toBe('2026-12-05T06:30:00Z');
  });

  it.each([['Saturday', SATURDAY, '2026-11-30'], ['Sunday', SUNDAY, '2026-11-30']])(
    'keeps the rest of the week inside this Monday-to-Sunday week (%s)', async (_day, now, monday) => {
      const seed = await seedAt(now);
      const sunday = '2026-12-06T23:59:59';
      for (const title of ['Team lunch', 'Night shipment to Dubai', 'Website photo shoot', 'Stock count', 'Spice Board expo, Kochi', "Amma's birthday", 'Dentist', 'Yoga']) {
        const e = byTitle(seed, title);
        expect(e.start >= `${monday}T00:00:00`, title).toBe(true);
        expect(e.start <= sunday, title).toBe(true);
      }
      expect(byTitle(seed, 'Team lunch').start).toBe('2026-12-04T13:00:00'); // Friday
      expect(byTitle(seed, 'Spice Board expo, Kochi')).toMatchObject({ start: '2026-12-04T00:00:00', duration: 'P3D', showWithoutTime: true });
      expect(byTitle(seed, 'Night shipment to Dubai')).toMatchObject({ start: '2026-12-01T22:00:00', duration: 'PT4H' }); // into Wednesday
    });

  it('has an invitation awaiting my answer, its attendees in every reply state', async () => {
    const seed = await seedAt(SATURDAY);
    const lunch = byTitle(seed, 'Team lunch');
    expect(lunch.isOrigin).toBe(false);
    expect(lunch.replyTo).toEqual({ imip: 'mailto:priya@kovalamspice.example' });
    const states = Object.values(lunch.participants!).map((p) => [p.email, p.participationStatus]);
    expect(states).toEqual(expect.arrayContaining([
      ['admin@example.test', 'needs-action'], ['arun@kovalamspice.example', 'accepted'],
      ['leela@kovalamspice.example', 'tentative'], ['rajesh@malabarestates.example', 'declined'],
    ]));
  });

  it('repeats the briefing Monday to Saturday and the planning hour on Wednesdays', async () => {
    const seed = await seedAt(SATURDAY);
    const week = expandRecurringEvents(events(seed), '2026-11-30T00:00:00', '2026-12-07T00:00:00');
    const days = (title: string) => week.filter((e) => e.title === title).map((e) => e.start.slice(0, 10));
    expect(days('Kitchen briefing')).toEqual(['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
    expect(days('Weekly menu planning')).toEqual(['2026-12-02']);
  });

  it('has tasks due today, overdue, upcoming, undated, in progress and done', async () => {
    const seed = await seedAt(SATURDAY);
    const list = tasks(seed);
    const due = (title: string) => list.find((t) => t.title === title)!;
    expect(due('Send GST invoice to Malabar Estates').due).toBe('2026-12-05T17:00:00');
    expect(due('Renew FSSAI licence').due! < '2026-12-05').toBe(true);
    expect(due('Order vacuum sealer bags').due! < '2026-12-05').toBe(true);
    expect(due('Pack samples for the expo').due! > '2026-12-06').toBe(true);
    expect(due('Pick photos for the website').due).toBeNull();
    expect(list.map((t) => t.progress)).toEqual(expect.arrayContaining(['needs-action', 'in-process', 'completed']));
  });

  it('uses only fictional addresses', async () => {
    const seed = await seedAt(SATURDAY);
    const text = JSON.stringify(seed.fixtures);
    const addresses = [...text.matchAll(/[\w.+-]+@([\w-]+(?:\.[\w-]+)+)/g)].map((m) => m[1]);
    expect(addresses.length).toBeGreaterThan(0);
    for (const domain of addresses) expect(domain, domain).toMatch(/\.example$|^example\.test$/);
  });
});

describe('the emulator with the seed', () => {
  async function emulator() {
    const seed = await seedAt(SATURDAY);
    const server = await import('../../e2e/support/xs-stalwart.mjs');
    server.seedMailbox(seed);
    return server;
  }
  const query = (server: Awaited<ReturnType<typeof emulator>>, filter?: unknown) =>
    server.jmapAnswer({ methodCalls: [['CalendarEvent/query', { accountId: 'c1', ...(filter ? { filter } : {}) }, 'q']] })
      .methodResponses[0][1].ids as string[];

  it('answers inCalendar (Stalwart\'s singular condition), so Tasks reads as tasks-only', async () => {
    const server = await emulator();
    const tasksOnly = query(server, { inCalendar: 'cal-tasks' });
    expect(tasksOnly.length).toBe(8);
    expect(tasksOnly.every((id) => id.startsWith('tk-'))).toBe(true);
    expect(query(server, { inCalendar: 'cal-personal' })).toEqual(['ev-yoga', 'ev-dentist', 'ev-amma']);
    expect(query(server, { operator: 'OR', conditions: [{ inCalendar: 'cal-personal' }, { inCalendar: 'cal-tasks' }] })).toHaveLength(11);
    expect(query(server, { operator: 'NOT', conditions: [{ inCalendar: 'cal-tasks' }] }).some((id) => id.startsWith('tk-'))).toBe(false);
  });

  it('matches every object without a calendar condition (the client expands and places them)', async () => {
    const server = await emulator();
    expect(query(server)).toHaveLength(22);
    expect(query(server, { after: '2026-12-05T00:00:00', before: '2026-12-06T00:00:00' })).toHaveLength(22);
  });

  it('gets the calendars and the participant identity', async () => {
    const server = await emulator();
    const answer = server.jmapAnswer({ methodCalls: [
      ['Calendar/get', { accountId: 'c1', ids: null }, 'c'],
      ['ParticipantIdentity/get', { accountId: 'c1' }, 'i'],
    ] });
    expect(answer.methodResponses[0][1].list.map((c: { name: string }) => c.name)).toEqual(['Kovalam Spice', 'Personal', 'Tasks']);
    expect(answer.methodResponses[1][1].list).toEqual([{ id: 'pi-1', name: 'Anitha Nair', calendarAddress: 'mailto:admin@example.test', isDefault: true }]);
  });

  it('builds the same seed for a given clock as for XS_SEED_NOW (POST /__xs-mock/calendar?now=)', async () => {
    const seed = await seedAt(SUNDAY);
    const built = seed.calendarSeed(SATURDAY);
    expect(built.fixtures).toEqual((await seedAt(SATURDAY)).fixtures);
    expect(built.mid).toBe(-3);
    expect(seed.MID).toBe(-4); // the module's own clock is untouched
  });

  it('keeps CalendarEvent/set: creates with utcStart/utcEnd, patches, destroys, and refuses unknown ids', async () => {
    const server = await emulator();
    const set = (args: Record<string, unknown>) =>
      server.jmapAnswer({ methodCalls: [['CalendarEvent/set', { accountId: 'c1', ...args }, 's']] }).methodResponses[0][1];
    const get = (id: string) =>
      server.jmapAnswer({ methodCalls: [['CalendarEvent/get', { accountId: 'c1', ids: [id] }, 'g']] }).methodResponses[0][1].list[0];

    const created = set({ create: { a: { '@type': 'Event', title: 'Pepper sorting', start: '2026-12-06T10:00:00', duration: 'PT1H',
      timeZone: 'Asia/Kolkata', calendarIds: { 'cal-team': true } } } }).created.a;
    expect(created).toEqual({ id: expect.stringMatching(/^new-/), utcStart: '2026-12-06T04:30:00Z', utcEnd: '2026-12-06T05:30:00Z' });
    expect(get(created.id)).toMatchObject({ title: 'Pepper sorting', baseEventId: created.id, utcStart: '2026-12-06T04:30:00Z' });
    expect(query(server)).toContain(created.id);

    const answer = set({ update: {
      'ev-team-lunch': { 'participants/p-admin@example.test/participationStatus': 'accepted' },
      'ev-briefing': { 'recurrenceOverrides/2026-12-03T09:00:00': { title: 'Kitchen briefing (late)' } },
      [created.id]: { start: '2026-12-06T11:00:00', title: null },
      'ev-missing': { title: 'x' },
    } });
    expect(Object.keys(answer.updated).sort()).toEqual([created.id, 'ev-briefing', 'ev-team-lunch'].sort());
    expect(answer.notUpdated).toEqual({ 'ev-missing': { type: 'notFound' } });
    expect(get('ev-team-lunch').participants['p-admin@example.test'].participationStatus).toBe('accepted');
    expect(get('ev-briefing').recurrenceOverrides).toEqual({ '2026-12-03T09:00:00': { title: 'Kitchen briefing (late)' } });
    expect(get(created.id)).toMatchObject({ utcStart: '2026-12-06T05:30:00Z', utcEnd: '2026-12-06T06:30:00Z' });
    expect(get(created.id)).not.toHaveProperty('title');

    const gone = set({ destroy: [created.id, 'ev-missing'] });
    expect(gone.destroyed).toEqual([created.id]);
    expect(gone.notDestroyed).toEqual({ 'ev-missing': { type: 'notFound' } });
    expect(query(server)).not.toContain(created.id);
  });

  it('reads ~1 and ~0 in a patch path as / and ~', async () => {
    const server = await emulator();
    expect(server.applyPatch({ participants: {} }, { 'participants/a~1b~0c/name': 'X' })).toEqual({ participants: { 'a/b~c': { name: 'X' } } });
  });
});
