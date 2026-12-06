// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite e2e: a week of calendar events and a task list in the design mock's Kovalam Spice
// world, for photographs of the real calendar screens (web/scripts/ui-real-shots.mjs --server=e2e
// --suite-apps=seeded). The e2e emulator loads it only with --suite-apps=seeded (xs-stalwart.mjs),
// in memory, per run; the e2e suite (and plain --suite-apps) runs without it.
//
// Around "now" (XS_SEED_NOW, the run's clock: 11:30 IST): timed events today before and after now,
// two that overlap; the rest across this week (Monday to Sunday, the app's default week, so a week
// view of today is full on any weekday the run falls on): an all-day day, a three-day all-day event, a timed event across midnight, two
// recurring series (a daily briefing, a weekly planning hour), an invitation awaiting my answer with
// attendees in every reply state, and one I organise with answers in. Tasks: due today, overdue,
// upcoming, in progress, done. Three calendars: Kovalam Spice (default), Personal, Tasks (tasks
// only). All people and addresses are fictional, on .example domains.
//
// Plain data with erasable types only: node loads this file directly (type stripping).

/** The clock the seed is built around (calendarSeed sets it while it builds). */
let NOW = Number(process.env.XS_SEED_NOW) || Date.now();
const TZ = "Asia/Kolkata";
const IST = 5.5 * 3600_000;

const ME = { name: "Anitha Nair", email: "admin@example.test" };
const PRIYA = { name: "Priya Menon", email: "priya@kovalamspice.example" };
const ARUN = { name: "Arun Thomas", email: "arun@kovalamspice.example" };
const RAJESH = { name: "Rajesh Pillai", email: "rajesh@malabarestates.example" };
const LEELA = { name: "Leela Varma", email: "leela@kovalamspice.example" };

/** Today's IST date `days` from now, as YYYY-MM-DD. */
function day(days: number): string {
  const now = new Date(NOW + IST);
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + days)).toISOString().slice(0, 10);
}
/** An IST wall-clock time `days` from today, as a JSCalendar LocalDateTime. */
function at(days: number, hh: number, mm = 0): string {
  return `${day(days)}T${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:00`;
}
/** The UTC instant of an IST LocalDateTime, plus an ISO 8601 duration (PnD, PTnHnM). */
function utc(local: string, duration = "PT0S"): string {
  const m = duration.match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/) ?? [];
  const ms = (Number(m[1] ?? 0) * 24 * 60 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0)) * 60_000;
  return new Date(Date.parse(`${local}Z`) - IST + ms).toISOString().replace(/\.\d+Z$/, "Z");
}
/** Days from today to this week's Wednesday (the week starts on Monday): the other events sit around it. */
function midOffset(): number {
  const dow = new Date(NOW + IST).getUTCDay(); // 0 Sunday
  return 2 - ((dow + 6) % 7);
}
/** An IST wall-clock time `days` from this week's Wednesday. */
const wk = (days: number, hh: number, mm = 0) => at(midOffset() + days, hh, mm);

/** The weekday of an IST date as JSCalendar's two letters. */
function weekday(days: number): string {
  return ["su", "mo", "tu", "we", "th", "fr", "sa"][new Date(`${day(days)}T00:00:00Z`).getUTCDay()];
}

const RIGHTS = { mayReadFreeBusy: true, mayReadItems: true, mayWriteAll: true, mayWriteOwn: true, mayUpdatePrivate: true, mayRSVP: true, mayShare: true, mayDelete: true };

function calendar(id: string, name: string, color: string, sortOrder: number, isDefault = false) {
  return {
    id, name, description: null, color, sortOrder, isSubscribed: true, isVisible: true, isDefault,
    includeInAvailability: "all", defaultAlertsWithTime: null, defaultAlertsWithoutTime: null,
    timeZone: TZ, shareWith: null, myRights: RIGHTS,
  };
}

type Reply = "accepted" | "declined" | "tentative" | "needs-action";
interface Person { name: string; email: string }

function participant(p: Person, reply: Reply, owner = false) {
  return {
    "@type": "Participant", name: p.name, email: p.email, calendarAddress: `mailto:${p.email}`, description: null,
    sendTo: { imip: `mailto:${p.email}` }, kind: "individual",
    roles: owner ? { owner: true, attendee: true, chair: true } : { attendee: true },
    participationStatus: reply, participationComment: null, expectReply: !owner, scheduleAgent: "server",
    scheduleForceSend: false, scheduleId: null, scheduleSequence: 0, scheduleStatus: null, scheduleUpdated: null,
    invitedBy: null, delegatedTo: null, delegatedFrom: null, memberOf: null, locationId: null, language: null, links: null,
  };
}

function location(name: string) {
  return { loc1: { "@type": "Location", name, description: null, locationTypes: null, coordinates: null, timeZone: null, links: null, relativeTo: null } };
}

interface SeedEvent {
  id: string; title: string; start: string; duration: string; calendar: string; allDay?: boolean;
  description?: string; where?: string; status?: "confirmed" | "tentative" | "cancelled";
  organizer?: Person; attendees?: Array<[Person, Reply]>; weekly?: string[]; daily?: boolean; color?: string;
}

function event(e: SeedEvent) {
  const organizer = e.organizer ?? ME;
  const mine = organizer === ME;
  const participants = e.attendees
    ? Object.fromEntries([
      [`p-${organizer.email}`, participant(organizer, "accepted", true)],
      ...e.attendees.map(([p, reply]) => [`p-${p.email}`, participant(p, reply)]),
    ])
    : null;
  const recurrenceRules = e.daily || e.weekly
    ? [{
      "@type": "RecurrenceRule", frequency: "weekly", interval: 1, firstDayOfWeek: "mo",
      byDay: e.weekly ? e.weekly.map((d) => ({ day: d })) : e.daily ? ["mo", "tu", "we", "th", "fr", "sa"].map((d) => ({ day: d })) : null,
      byMonthDay: null, byMonth: null, byYearDay: null, byWeekNo: null, byHour: null, byMinute: null, bySecond: null,
      bySetPosition: null, count: null, until: null,
    }]
    : null;
  return {
    id: e.id, baseEventId: e.id, calendarIds: { [e.calendar]: true }, isDraft: false, isOrigin: mine,
    utcStart: utc(e.start), utcEnd: utc(e.start, e.duration),
    "@type": "Event", uid: `${e.id}@kovalamspice.example`, title: e.title,
    description: e.description ?? "", descriptionContentType: "text/plain",
    created: utc(at(-10, 9)), updated: utc(at(-1, 9)), sequence: 0,
    start: e.start, duration: e.duration, timeZone: e.allDay ? null : TZ, showWithoutTime: !!e.allDay,
    status: e.status ?? "confirmed", freeBusyStatus: e.allDay ? "free" : "busy", privacy: "public", color: e.color ?? null,
    keywords: null, categories: null, locale: null,
    replyTo: participants ? { imip: `mailto:${organizer.email}` } : null,
    organizerCalendarAddress: participants ? `mailto:${organizer.email}` : null,
    participants, mayInviteSelf: false, mayInviteOthers: mine, hideAttendees: false,
    recurrenceId: null, recurrenceIdTimeZone: null, recurrenceRules, recurrenceOverrides: null, excludedRecurrenceRules: null,
    useDefaultAlerts: false, alerts: null, locations: e.where ? location(e.where) : null,
    virtualLocations: null, links: null, relatedTo: null,
  };
}

interface SeedTask {
  id: string; title: string; due: string | null; progress?: "needs-action" | "in-process" | "completed" | "cancelled";
  priority?: number; description?: string; allDay?: boolean;
}

function task(t: SeedTask) {
  return {
    id: t.id, calendarIds: { "cal-tasks": true }, "@type": "Task", uid: `${t.id}@kovalamspice.example`,
    title: t.title, description: t.description ?? "", due: t.due, start: null, duration: null,
    timeZone: t.allDay ? null : TZ, showWithoutTime: !!t.allDay, progress: t.progress ?? "needs-action",
    progressUpdated: t.progress === "completed" ? utc(at(-1, 18)) : null, priority: t.priority ?? 0,
    privacy: "public", keywords: null, categories: null, color: null,
    created: utc(at(-7, 10)), updated: utc(at(-1, 10)), recurrenceRules: null, alerts: null, relatedTo: null,
  };
}

const seedEvents = (): SeedEvent[] => [
  // recurring: the kitchen's morning briefing, Monday to Saturday (weekly on six days), since two weeks ago
  { id: "ev-briefing", title: "Kitchen briefing", start: at(-14, 9, 0), duration: "PT30M", calendar: "cal-team", daily: true,
    where: "Kovalam Spice kitchen", description: "Today's covers, specials and deliveries." },
  // recurring: weekly menu planning on Wednesdays, since two weeks ago
  { id: "ev-menu", title: "Weekly menu planning", start: wk(-14, 16, 0), duration: "PT1H", calendar: "cal-team", weekly: [weekday(midOffset())],
    attendees: [[PRIYA, "accepted"], [ARUN, "accepted"]] },
  // today, before now: the call I organised, answers in
  { id: "ev-rajesh-call", title: "Call with Rajesh: cardamom rates", start: at(0, 10, 0), duration: "PT45M", calendar: "cal-team",
    attendees: [[RAJESH, "accepted"], [ARUN, "declined"]], description: "December lot, 8 mm bold, freight to the Kovalam warehouse." },
  // today, after now: two that overlap
  { id: "ev-tasting", title: "Supplier tasting: Malabar Estates", start: at(0, 12, 0), duration: "PT1H30M", calendar: "cal-team",
    where: "Tasting room", attendees: [[RAJESH, "tentative"], [LEELA, "accepted"]] },
  { id: "ev-gst", title: "GST filing review", start: at(0, 13, 0), duration: "PT1H", calendar: "cal-team",
    where: "Office", description: "November returns with Accounts." },
  // the invitation awaiting my answer (the mock's team lunch), attendees in every state
  { id: "ev-team-lunch", title: "Team lunch", start: wk(2, 13, 0), duration: "PT1H30M", calendar: "cal-team",
    organizer: PRIYA, where: "Lighthouse Beach Cafe, Kovalam",
    attendees: [[ME, "needs-action"], [ARUN, "accepted"], [LEELA, "tentative"], [RAJESH, "declined"]] },
  // across midnight: Tuesday night's shipment
  { id: "ev-shipment", title: "Night shipment to Dubai", start: wk(-1, 22, 0), duration: "PT4H", calendar: "cal-team",
    where: "Vizhinjam port" },
  // the rest of the week
  { id: "ev-photo", title: "Website photo shoot", start: wk(-2, 15, 0), duration: "PT2H", calendar: "cal-team", where: "Terrace" },
  { id: "ev-lease", title: "Warehouse lease call", start: wk(1, 11, 0), duration: "PT30M", calendar: "cal-team", status: "tentative" },
  // all day: one day (Thursday) and three days (Friday to Sunday)
  { id: "ev-stock-count", title: "Stock count", start: wk(1, 0, 0), duration: "P1D", calendar: "cal-team", allDay: true },
  { id: "ev-expo", title: "Spice Board expo, Kochi", start: wk(2, 0, 0), duration: "P3D", calendar: "cal-team", allDay: true,
    where: "Bolgatty Palace, Kochi" },
  // personal
  { id: "ev-yoga", title: "Yoga", start: wk(-2, 6, 30), duration: "PT1H", calendar: "cal-personal" },
  { id: "ev-dentist", title: "Dentist", start: wk(0, 17, 30), duration: "PT45M", calendar: "cal-personal", where: "Vazhuthacaud" },
  { id: "ev-amma", title: "Amma's birthday", start: wk(4, 0, 0), duration: "P1D", calendar: "cal-personal", allDay: true },
];

const seedTasks = (): SeedTask[] => [
  { id: "tk-invoice", title: "Send GST invoice to Malabar Estates", due: at(0, 17, 0), priority: 1 },
  { id: "tk-menu-card", title: "Print the new menu card", due: at(0, 0, 0), allDay: true },
  { id: "tk-sealer", title: "Order vacuum sealer bags", due: at(-2, 12, 0) },
  { id: "tk-fssai", title: "Renew FSSAI licence", due: at(-5, 0, 0), allDay: true, priority: 1,
    description: "Upload the kitchen inspection report first." },
  { id: "tk-onam", title: "Draft the Onam sadya menu", due: at(2, 18, 0), progress: "in-process", priority: 5 },
  { id: "tk-expo-samples", title: "Pack samples for the expo", due: at(3, 9, 0) },
  { id: "tk-photos", title: "Pick photos for the website", due: null },
  { id: "tk-electricity", title: "Pay the electricity bill", due: at(-1, 0, 0), allDay: true, progress: "completed" },
];

/**
 * The seed around a given clock (ms since the epoch): what an e2e test seeds through
 * POST /__xs-mock/calendar?now=..., with the browser's clock set to the same instant.
 */
export function calendarSeed(now: number) {
  const before = NOW;
  NOW = now;
  try {
    return {
      mid: midOffset(),
      fixtures: {
        Calendar: [
          calendar("cal-team", "Kovalam Spice", "#c2410c", 1, true),
          calendar("cal-personal", "Personal", "#2563eb", 2),
          calendar("cal-tasks", "Tasks", "#16a34a", 3),
        ],
        CalendarEvent: [...seedEvents().map(event), ...seedTasks().map(task)],
        ParticipantIdentity: [{ id: "pi-1", name: ME.name, calendarAddress: `mailto:${ME.email}`, isDefault: true }],
      },
    };
  } finally {
    NOW = before;
  }
}

const seed = calendarSeed(NOW);
/** Days from today to this week's Wednesday, for the clock the module loaded with (XS_SEED_NOW). */
export const MID = seed.mid;
/** The seed for that clock (--suite-apps=seeded). */
export const fixtures = seed.fixtures;

export const blobs: Record<string, { type: string; data: string }> = {};
