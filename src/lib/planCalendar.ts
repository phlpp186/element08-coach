/**
 * The plan as the calendar shows it: one flat run of weeks, each with its
 * phase or none (combination 1 of element08-app/docs/mockups/
 * portal-plan-a-plus-b.html, details in portal-plan-calendar-step3.html,
 * Philipp 2026-11-21).
 *
 * The builder's saved shape (BuilderPlan) stays what it was, so the library,
 * the .e08plan file and the athlete's phone see nothing new: a plan with
 * phases is a season plan, one without is a training plan of weeks. A plan
 * saved as numbered days opens here as the weeks its dates fall in.
 *
 * Pure: no React, so every rule has a test (__tests__/planCalendar.test.ts).
 */
import {
  addDays,
  copyWeek,
  dayDate,
  DEFAULT_INTENSITY,
  dowOf,
  emptyDay,
  emptyPhase,
  emptyWeek,
  intensityPreset,
  MESO_LABEL,
  mondayOf,
  skeletonPhaseSizes,
  uid,
  type BuilderPhase,
  type BuilderPlan,
  type BuilderSession,
  type BuilderWeek,
  type MesoType,
  type IntensityPreset,
} from './e08plan';

export interface CalPhase {
  id: string;
  name: string;
  type: MesoType;
}

export interface CalWeek {
  week: BuilderWeek;
  phase: CalPhase | null;
}

export interface PlanCompetition {
  id: string;
  /** YYYY-MM-DD. */
  date: string;
  name: string;
}

const daysBetween = (a: string, b: string) =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5);

/** Monday of week 1 (week 1 may start later in the week). */
export const firstMonday = (plan: Pick<BuilderPlan, 'startDate'>): string => mondayOf(plan.startDate);

/** The Monday of week `index` (0-based). */
export const weekMonday = (plan: Pick<BuilderPlan, 'startDate'>, index: number): string =>
  addDays(firstMonday(plan), index * 7);

/** The week (0-based) a date falls in, counted from week 1's Monday. */
export const weekIndexOf = (plan: Pick<BuilderPlan, 'startDate'>, date: string): number =>
  Math.floor(daysBetween(firstMonday(plan), date) / 7);

/** A day of week 1 before the start date: no sessions there. */
export const beforeStart = (plan: Pick<BuilderPlan, 'startDate'>, index: number, day: number): boolean =>
  index === 0 && day < dowOf(plan.startDate);

// ── Reading and writing the builder's shape ──────────────────────────────────

/** A numbered-day plan as the Monday weeks its days' dates fall in. Sessions
 *  keep their ids (the athlete's ticks follow them) and land on their date's
 *  weekday. */
function daysAsWeeks(plan: BuilderPlan): CalWeek[] {
  const weeks: BuilderWeek[] = [];
  plan.days.forEach((d, i) => {
    const date = dayDate(plan.startDate, d, i);
    const w = Math.max(0, weekIndexOf(plan, date));
    while (weeks.length <= w) weeks.push(emptyWeek());
    const dow = dowOf(date);
    weeks[w] = { ...weeks[w], sessions: [...weeks[w].sessions, ...d.sessions.map((s) => ({ ...s, dayOfWeek: dow }))] };
  });
  if (!weeks.length) weeks.push(emptyWeek());
  return weeks.map((week) => ({ week, phase: null }));
}

export function calWeeks(plan: BuilderPlan): CalWeek[] {
  if (plan.kind === 'season')
    return plan.phases.flatMap((ph) =>
      ph.weeks.map((week) => ({ week, phase: { id: ph.id, name: ph.name, type: ph.type } })),
    );
  if (plan.structure === 'days') return daysAsWeeks(plan);
  return plan.weeks.map((week) => ({ week, phase: null }));
}

/** Weeks back into the builder's shape: phases (season) when any week has
 *  one, else plain weeks (training). The containers the plan does not use
 *  are reset, so nothing hidden comes back later. */
export function withCalWeeks(plan: BuilderPlan, rows: CalWeek[]): BuilderPlan {
  const list = rows.length ? rows : [{ week: emptyWeek(), phase: null }];
  const filled = fillPhases(list);
  if (!filled.some((r) => r.phase))
    return {
      ...plan,
      kind: 'training',
      structure: 'weeks',
      weeks: filled.map((r) => r.week),
      days: [emptyDay()],
      phases: [emptyPhase('base')],
    };
  const phases: BuilderPhase[] = [];
  for (const r of filled) {
    const ph = r.phase!;
    const last = phases[phases.length - 1];
    if (last && last.id === ph.id) last.weeks.push(r.week);
    else phases.push({ id: ph.id, name: ph.name, type: ph.type, weeks: [r.week] });
  }
  return { ...plan, kind: 'season', structure: 'weeks', phases, weeks: [emptyWeek()], days: [emptyDay()] };
}

/** In a plan with phases every week has one: a week without takes the phase
 *  before it (the first ones the first phase after them). */
function fillPhases(rows: CalWeek[]): CalWeek[] {
  const firstPhase = rows.find((r) => r.phase)?.phase;
  if (!firstPhase) return rows;
  let cur: CalPhase = firstPhase;
  return rows.map((r) => {
    if (r.phase) cur = r.phase;
    return r.phase ? r : { ...r, phase: cur };
  });
}

// ── Phases ───────────────────────────────────────────────────────────────────

const newPhase = (type: MesoType): CalPhase => ({ id: uid('phase'), name: MESO_LABEL[type], type });

/** A new phase of `type` starts at week `at` and runs to where the phase it
 *  replaces ended. In a plan without phases the weeks before become Base. A
 *  run that ends up next to one of the same type joins it. */
export function phaseFrom(rows: CalWeek[], at: number, type: MesoType): CalWeek[] {
  if (at < 0 || at >= rows.length) return rows;
  const ph = newPhase(type);
  if (!rows.some((r) => r.phase)) {
    const base = newPhase('base');
    return joinRuns(rows.map((r, i) => ({ ...r, phase: i < at ? base : ph })));
  }
  const filled = fillPhases(rows);
  const old = filled[at].phase!.id;
  // A phase's weeks are one run, so "the same id from here on" is the rest of it.
  return joinRuns(filled.map((r, i) => (i >= at && r.phase!.id === old ? { ...r, phase: ph } : r)));
}

/** Neighbouring runs of the same type become one phase (the earlier one's). */
function joinRuns(rows: CalWeek[]): CalWeek[] {
  let prev: CalPhase | null = null;
  return rows.map((r) => {
    let ph = r.phase;
    if (ph && prev && prev.type === ph.type && prev.id !== ph.id) ph = prev;
    prev = ph;
    return ph === r.phase ? r : { ...r, phase: ph };
  });
}

export const withoutPhases = (rows: CalWeek[]): CalWeek[] => rows.map((r) => ({ ...r, phase: null }));

/** Base → Peak across the weeks there are (the season map's suggestion). */
export function suggestPhases(rows: CalWeek[]): CalWeek[] {
  const out: CalWeek[] = [];
  let i = 0;
  for (const s of skeletonPhaseSizes(rows.length)) {
    const ph = newPhase(s.type);
    for (let k = 0; k < s.len && i < rows.length; k++) out.push({ ...rows[i++], phase: ph });
  }
  const last = out[out.length - 1]?.phase ?? newPhase('base');
  while (i < rows.length) out.push({ ...rows[i++], phase: last });
  return out;
}

export function withIntensityCurve(rows: CalWeek[], kind: IntensityPreset): CalWeek[] {
  const curve = intensityPreset(kind, rows.length);
  return rows.map((r, i) => ({ ...r, week: { ...r.week, intensity: curve[i] ?? r.week.intensity } }));
}

// ── Weeks ────────────────────────────────────────────────────────────────────

const blankWeek = (): BuilderWeek => ({ ...emptyWeek(), intensity: DEFAULT_INTENSITY });

/** A new empty week before week `at`, in the phase of the week it pushes on. */
export function insertWeek(rows: CalWeek[], at: number): CalWeek[] {
  const i = Math.max(0, Math.min(at, rows.length));
  const phase = rows[i]?.phase ?? rows[i - 1]?.phase ?? null;
  return [...rows.slice(0, i), { week: blankWeek(), phase }, ...rows.slice(i)];
}

export function addWeeks(rows: CalWeek[], n: number): CalWeek[] {
  const phase = rows[rows.length - 1]?.phase ?? null;
  return [...rows, ...Array.from({ length: Math.max(0, n) }, () => ({ week: blankWeek(), phase }))];
}

/** Week `at` gone; the weeks after it move one week earlier. A plan keeps at
 *  least one week. */
export function deleteWeek(rows: CalWeek[], at: number): CalWeek[] {
  if (rows.length < 2 || at < 0 || at >= rows.length) return rows;
  return rows.filter((_, i) => i !== at);
}

export const clearWeek = (rows: CalWeek[], at: number): CalWeek[] =>
  rows.map((r, i) => (i === at ? { ...r, week: { ...r.week, sessions: [] } } : r));

/** Week `at`'s sessions copied into the week after it (added beside what is
 *  there; a new week when it is the last). Focus and intensity fill in only
 *  where the next week has none. */
export function copyToNextWeek(rows: CalWeek[], at: number): CalWeek[] {
  if (at < 0 || at >= rows.length) return rows;
  const out = at === rows.length - 1 ? addWeeks(rows, 1) : rows.slice();
  const src = copyWeek(rows[at].week);
  const next = out[at + 1].week;
  out[at + 1] = {
    ...out[at + 1],
    week: {
      ...next,
      focus: next.focus.trim() ? next.focus : src.focus,
      intensity: next.sessions.length ? next.intensity : src.intensity,
      sessions: [...next.sessions, ...src.sessions],
    },
  };
  return out;
}

export const updateWeek = (rows: CalWeek[], at: number, patch: Partial<BuilderWeek>): CalWeek[] =>
  rows.map((r, i) => (i === at ? { ...r, week: { ...r.week, ...patch } } : r));

// ── Sessions ─────────────────────────────────────────────────────────────────

export interface SessionAt {
  week: number;
  session: BuilderSession;
}

export function findSession(rows: CalWeek[], id: string): SessionAt | null {
  for (let w = 0; w < rows.length; w++) {
    const s = rows[w].week.sessions.find((x) => x.id === id);
    if (s) return { week: w, session: s };
  }
  return null;
}

/** A copy with its own session and exercise ids: a new session to the app,
 *  whose completions key on the session id. */
export const copySession = (s: BuilderSession): BuilderSession =>
  copyWeek({ ...emptyWeek(), sessions: [s] }).sessions[0];

export function addSession(rows: CalWeek[], week: number, s: BuilderSession): CalWeek[] {
  return rows.map((r, i) => (i === week ? { ...r, week: { ...r.week, sessions: [...r.week.sessions, s] } } : r));
}

export function patchSession(rows: CalWeek[], id: string, patch: Partial<BuilderSession>): CalWeek[] {
  return rows.map((r) =>
    r.week.sessions.some((s) => s.id === id)
      ? { ...r, week: { ...r.week, sessions: r.week.sessions.map((s) => (s.id === id ? { ...s, ...patch } : s)) } }
      : r,
  );
}

export function removeSession(rows: CalWeek[], id: string): CalWeek[] {
  return rows.map((r) =>
    r.week.sessions.some((s) => s.id === id)
      ? { ...r, week: { ...r.week, sessions: r.week.sessions.filter((s) => s.id !== id) } }
      : r,
  );
}

/** The session on another day (last of that day's sessions). */
export function moveSession(rows: CalWeek[], id: string, week: number, day: number): CalWeek[] {
  const at = findSession(rows, id);
  if (!at || week < 0 || week >= rows.length) return rows;
  if (at.week === week && at.session.dayOfWeek === day) return rows;
  return addSession(removeSession(rows, id), week, { ...at.session, dayOfWeek: day });
}

/** A copy of the session on another day, before `before` (a session of that
 *  day) or last; the original stays. */
export function copySessionTo(
  rows: CalWeek[],
  id: string,
  week: number,
  day: number,
  before: string | null = null,
): CalWeek[] {
  const at = findSession(rows, id);
  if (!at || week < 0 || week >= rows.length) return rows;
  return insertSession(rows, week, { ...copySession(at.session), dayOfWeek: day }, before);
}

/** A day's sessions in their order: the order the athlete's app lists them
 *  in (it keeps the plan's order). */
export function dayOrder(rows: CalWeek[], week: number, day: number): string[] {
  return (rows[week]?.week.sessions ?? []).filter((s) => s.dayOfWeek === day).map((s) => s.id);
}

/** The session on a day, before `before` (another session of that day) or
 *  last. It keeps its id, so a report stays with it. On its own day this
 *  reorders the day (Philipp, 2026-11-22). */
export function placeSession(
  rows: CalWeek[],
  id: string,
  week: number,
  day: number,
  before: string | null,
): CalWeek[] {
  const at = findSession(rows, id);
  if (!at || week < 0 || week >= rows.length || before === id) return rows;
  return insertSession(removeSession(rows, id), week, { ...at.session, dayOfWeek: day }, before);
}

function insertSession(rows: CalWeek[], week: number, s: BuilderSession, before: string | null): CalWeek[] {
  return rows.map((r, i) => {
    if (i !== week) return r;
    const list = r.week.sessions;
    const k = before ? list.findIndex((x) => x.id === before && x.dayOfWeek === s.dayOfWeek) : -1;
    const sessions = k < 0 ? [...list, s] : [...list.slice(0, k), s, ...list.slice(k)];
    return { ...r, week: { ...r.week, sessions } };
  });
}

/** The date a session is planned on (YYYY-MM-DD), or null. */
export function sessionDate(plan: Pick<BuilderPlan, 'startDate'>, rows: CalWeek[], id: string): string | null {
  const at = findSession(rows, id);
  return at ? addDays(weekMonday(plan, at.week), at.session.dayOfWeek) : null;
}

/** A session on a day before today is history, done or missed. The
 *  athlete's report is stored under its id, so moving it would carry that
 *  report to the new day (Sarang's plan, 2026-11-22): it is copied instead. */
export function isPastSession(
  plan: Pick<BuilderPlan, 'startDate'>,
  rows: CalWeek[],
  id: string,
  today: string,
): boolean {
  const date = sessionDate(plan, rows, id);
  return !!date && date < today;
}

/** A week whose first day is today or earlier. Inserting a week before it or
 *  deleting it would shift every later session, ids and the athlete's
 *  reports with them, by a week: last week's reports would land on this
 *  week's days (as Sarang's did by a drag, 2026-11-22). Such a week stays put. */
export function weekStarted(plan: Pick<BuilderPlan, 'startDate'>, index: number, today: string): boolean {
  if (!plan.startDate) return false;
  const first = index === 0 ? plan.startDate : weekMonday(plan, index);
  return first <= today;
}

/** Weeks every session moves when the start date changes (sessions sit on
 *  week 1's Monday plus their weekday, so a new start in the same week moves
 *  nothing). Negative = earlier. */
export const startShiftWeeks = (from: string, to: string): number =>
  from && to ? Math.round(daysBetween(mondayOf(from), mondayOf(to)) / 7) : 0;

// ── One session on several days (Philipp, 2026-11-22) ──────────────────────

/** The session open in the panel and its copies on other days of its week.
 *  Each is a session of its own (own id, so each day has its own report);
 *  while the panel is open an edit there goes to all of them. */
export interface DayLink {
  anchor: string;
  ids: string[];
}

/** `onto` with the content of `from`; its id, day and exercise ids stay. */
export function mirrorSession(from: BuilderSession, onto: BuilderSession): BuilderSession {
  return {
    ...from,
    id: onto.id,
    dayOfWeek: onto.dayOfWeek,
    exercises: from.exercises.map((e, i) => ({
      ...e,
      id: onto.exercises[i]?.id ?? uid('ex'),
      ...(e.dose ? { dose: e.dose.map((p) => ({ ...p })) } : {}),
    })),
  };
}

/** The linked copies made like the anchor again, after an edit. */
export function syncLinked(rows: CalWeek[], link: DayLink): CalWeek[] {
  const a = findSession(rows, link.anchor);
  if (!a || !link.ids.length) return rows;
  const ids = new Set(link.ids);
  return rows.map((r) =>
    r.week.sessions.some((s) => ids.has(s.id))
      ? { ...r, week: { ...r.week, sessions: r.week.sessions.map((s) => (ids.has(s.id) ? mirrorSession(a.session, s) : s)) } }
      : r,
  );
}

/** The linked copies still in the anchor's week. */
function linkedCopies(rows: CalWeek[], link: DayLink): SessionAt[] {
  const a = findSession(rows, link.anchor);
  if (!a) return [];
  return link.ids
    .map((id) => findSession(rows, id))
    .filter((c): c is SessionAt => !!c && c.week === a.week);
}

/** The days the session is on, in its week: its own and its copies'. */
export function linkedDays(rows: CalWeek[], link: DayLink): number[] {
  const a = findSession(rows, link.anchor);
  if (!a) return [];
  return [a.session.dayOfWeek, ...linkedCopies(rows, link).map((c) => c.session.dayOfWeek)];
}

/** A day clicked in the panel's day picker: a day it is not on gets a copy,
 *  a copy's day loses it. Its own day, while it is on others too: it takes
 *  the place of its first copy (one day always stays). */
export function toggleLinkedDay(rows: CalWeek[], link: DayLink, day: number): { rows: CalWeek[]; link: DayLink } {
  const a = findSession(rows, link.anchor);
  if (!a) return { rows, link };
  const copies = linkedCopies(rows, link);
  const without = (id: string) => ({ anchor: link.anchor, ids: link.ids.filter((x) => x !== id) });
  if (a.session.dayOfWeek === day) {
    const c = copies[0];
    if (!c) return { rows, link };
    const order = dayOrder(rows, a.week, c.session.dayOfWeek);
    const after = order[order.indexOf(c.session.id) + 1] ?? null;
    const next = placeSession(removeSession(rows, c.session.id), link.anchor, a.week, c.session.dayOfWeek, after);
    return { rows: next, link: without(c.session.id) };
  }
  const there = copies.find((c) => c.session.dayOfWeek === day);
  if (there) return { rows: removeSession(rows, there.session.id), link: without(there.session.id) };
  const copy = { ...copySession(a.session), dayOfWeek: day };
  return { rows: addSession(rows, a.week, copy), link: { anchor: link.anchor, ids: [...link.ids, copy.id] } };
}

/** A move turned into a copy: the original goes back to its day (with
 *  whatever was reported on it), a fresh copy stays on the new day. */
export function keepBoth(
  rows: CalWeek[],
  id: string,
  from: { week: number; day: number; before?: string | null },
  to: { week: number; day: number },
): CalWeek[] {
  // Both keep their places: the original its old one in its day's order, the
  // copy the one the original was dropped on.
  const order = dayOrder(rows, to.week, to.day);
  const i = order.indexOf(id);
  const after = i >= 0 ? (order[i + 1] ?? null) : null;
  const back = placeSession(rows, id, from.week, from.day, from.before ?? null);
  return copySessionTo(back, id, to.week, to.day, after);
}

/** Copies of the session in each of `weeks`, on its weekday or on each of
 *  `days` (the days its linked copies are on: an evening routine goes to
 *  every evening of those weeks, not only the open one). */
export function copyToWeeks(rows: CalWeek[], id: string, weeks: number[], days?: number[]): CalWeek[] {
  const at = findSession(rows, id);
  if (!at) return rows;
  let out = rows;
  for (const w of [...new Set(weeks)].sort((a, b) => a - b))
    if (w !== at.week && w >= 0 && w < rows.length)
      for (const dayOfWeek of days?.length ? days : [at.session.dayOfWeek])
        out = addSession(out, w, { ...copySession(at.session), dayOfWeek });
  return out;
}

/** A session with nothing in it yet: closing its editor leaves no trace. */
export const isBlankSession = (s: BuilderSession): boolean =>
  !s.label.trim() &&
  !s.body.trim() &&
  !s.exercises.some((e) => e.description.trim() || e.dose?.length) &&
  !s.app;

// ── Competitions ─────────────────────────────────────────────────────────────

/** The plan's competitions. Plans from before the calendar have at most the
 *  season plan's one competition date. */
export function planCompetitions(plan: BuilderPlan): PlanCompetition[] {
  if (Array.isArray(plan.competitions)) return plan.competitions;
  return plan.kind === 'season' && plan.competitionDate
    ? [{ id: 'comp-main', date: plan.competitionDate, name: '' }]
    : [];
}

/** The competitions, sorted by date. The last one is the plan's target: it is
 *  what the athlete's app shows (the plan file has one competition date). */
export function withCompetitions(plan: BuilderPlan, list: PlanCompetition[]): BuilderPlan {
  const competitions = [...list].sort((a, b) => a.date.localeCompare(b.date));
  return { ...plan, competitions, competitionDate: competitions[competitions.length - 1]?.date ?? '' };
}

/** Weeks the plan needs so the date falls inside it. */
export const weeksToReach = (plan: Pick<BuilderPlan, 'startDate'>, date: string): number =>
  weekIndexOf(plan, date) + 1;

// ── A new plan ───────────────────────────────────────────────────────────────

/** The Monday a new plan starts on: today when it is a Monday, else the next. */
export function nextMonday(today: string): string {
  const d = dowOf(today);
  return d === 0 ? today : addDays(today, 7 - d);
}
