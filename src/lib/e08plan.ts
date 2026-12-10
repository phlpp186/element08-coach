/**
 * .e08plan wire format: must stay byte-compatible with the mobile app's
 * importer (Deeptimerapp/src/lib/planSharing/{schema,PlanValidator}.ts).
 *
 * Hard requirements the app's validatePlanFile() enforces (we satisfy all):
 *   - format === 'e08plan', version <= 1, type in {training_plan, season_plan}
 *   - metadata.title + metadata.author non-empty
 *   - content.kind in {training, season}
 *   - content.phases non-empty; each phase has an id + non-empty weeks
 *   - each week has a weekStart; each session has an id
 *
 * Keep this file in sync if the app bumps PLAN_FILE_VERSION.
 */
import { tr } from '../i18n';
import type { CoachResults } from './coachResults';
import { isTimerKind, type TimerKind } from './coachTemplates/model';

export const PLAN_FILE_FORMAT = 'e08plan';
export const PLAN_FILE_VERSION = 1;

export type PlanMode = 'depth' | 'pool' | 'dry' | 'general';
/** @deprecated Week intensity is now a 1-10 number. This enum only describes /
 *  maps LEGACY stored values via `normIntensity`. */
export type LegacyIntensity = 'recovery' | 'low' | 'medium' | 'high' | 'max';

const LEGACY_INTENSITY: Record<LegacyIntensity, number> = {
  recovery: 2,
  low: 4,
  medium: 6,
  high: 8,
  max: 10,
};

/** Default week intensity when none is set (was 'medium'). */
export const DEFAULT_INTENSITY = 6;

/** Coerce any stored intensity (legacy string enum OR a 1-10 number / numeric
 *  string) to a 1-10 integer, or null if absent / unrecognized. Matches the
 *  app's src/lib/season/intensity.ts so both sides read old + new data. */
export function normIntensity(v: unknown): number | null {
  if (typeof v === 'number') return v >= 1 && v <= 10 ? Math.round(v) : null;
  if (typeof v === 'string') {
    const s = v.trim().toLowerCase();
    if (s in LEGACY_INTENSITY) return LEGACY_INTENSITY[s as LegacyIntensity];
    const n = Number(s);
    if (Number.isFinite(n) && n >= 1 && n <= 10) return Math.round(n);
  }
  return null;
}
export type MesoType = 'base' | 'build' | 'specific' | 'taper' | 'competition' | 'transition';

// ── Wire types (subset we emit) ──────────────────────────────────────────────

export interface PlannedExercise {
  /** See BuilderExercise.run. */
  run?: TimerKind;
  id: string;
  description: string;
}

export interface PlannedSession {
  id: string;
  /** 0=Mon … 6=Sun */
  dayOfWeek: number;
  label: string;
  exercises: PlannedExercise[];
  mode?: PlanMode;
  sessionType?: string;
  /** Coach's target perceived effort for this session, 1-10 (same scale the
   *  athlete rates on). Absent = no target set. */
  coachTarget?: number;
  /** Free-text body for the session (the coach's full-text plan). */
  sessionNotes?: string;
}

export interface MicroCycle {
  /** ISO date (YYYY-MM-DD) of the Monday that starts this week. */
  weekStart: string;
  focus: string;
  targetSessions: number;
  targetMix: Record<string, number>;
  intensity: number;
  notes: string;
  plannedSessions: PlannedSession[];
}

export interface MesoCycle {
  id: string;
  name: string;
  type: MesoType;
  weeks: MicroCycle[];
}

export interface PlanContent {
  name: string;
  kind: 'training' | 'season';
  competitionDate: string | null;
  startDate: string | null;
  phases: MesoCycle[];
  schemaVersion: number;
  mode?: PlanMode;
}

export interface PlanFileMetadata {
  title: string;
  author: string;
  description?: string;
  created: string;
}

export interface PlanFileV1 {
  format: typeof PLAN_FILE_FORMAT;
  version: 1;
  type: 'training_plan' | 'season_plan';
  metadata: PlanFileMetadata;
  content: PlanContent;
}

// ── Builder model (the editor's working state) ───────────────────────────────

/** A dose part: one measured aspect of an exercise. A dose is an ORDERED LIST
 *  of any mix of parts — hold + distance + rest in one exercise is fine (mixed
 *  DYN/STA work needs exactly that). Values are free text ("2:00", "8", "50m",
 *  "moderate"); 'other' carries its own label. Doses are always optional: an
 *  exercise without one is exactly the free-text exercise it always was. */
export type DoseUnit = 'sets' | 'reps' | 'hold' | 'rest' | 'distance' | 'depth' | 'time' | 'other';

export interface DosePart {
  unit: DoseUnit;
  value: string;
  /** Custom name shown for 'other' parts (e.g. "charge depth", "effort"). */
  label?: string;
}

export const DOSE_UNITS: DoseUnit[] = ['sets', 'reps', 'hold', 'rest', 'distance', 'depth', 'time', 'other'];

/** How a part reads in text (wire format + chips). Unit words go through the
 *  translator at compose time so the plan reads in the coach's language. */
export function dosePartText(p: DosePart, t: (s: string) => string = (s) => s): string {
  const v = p.value.trim();
  if (!v) return '';
  const carriesUnit = /[a-z%]/i.test(v);
  switch (p.unit) {
    case 'sets':
      return `${v}×`;
    case 'reps':
      return `${v} ${t('reps')}`;
    case 'hold':
      return `${t('hold')} ${v}`;
    case 'rest':
      return `${t('rest')} ${v}`;
    case 'distance':
      return carriesUnit ? v : `${v} m`;
    case 'depth':
      return `@ ${carriesUnit ? v : `${v} m`}`;
    case 'time':
      return v;
    case 'other':
      return p.label?.trim() ? `${p.label.trim()} ${v}` : v;
  }
}

export function doseText(dose: DosePart[] | undefined, t: (s: string) => string = (s) => s): string {
  return (dose ?? [])
    .map((p) => dosePartText(p, t))
    .filter(Boolean)
    .join(' · ');
}

/** Drop empty parts; return undefined when nothing usable remains. */
export function normDose(dose: unknown): DosePart[] | undefined {
  if (!Array.isArray(dose)) return undefined;
  const out: DosePart[] = [];
  for (const p of dose) {
    if (!p || typeof p !== 'object') continue;
    const { unit, value, label } = p as DosePart;
    if (typeof value !== 'string' || !value.trim()) continue;
    if (!DOSE_UNITS.includes(unit)) continue;
    out.push({ unit, value: value.trim(), ...(unit === 'other' && typeof label === 'string' && label.trim() ? { label: label.trim() } : {}) });
  }
  return out.length ? out : undefined;
}

/** The timer mark of a line read from a file or the cloud, spread into the
 *  line: every reader goes through this, so no kind is lost on a reload. */
export const runMark = (run: unknown): { run?: TimerKind } =>
  typeof run === 'string' && isTimerKind(run) ? { run } : {};

export interface BuilderExercise {
  id: string;
  description: string;
  /** Optional structured dose. On export it renders INTO the description text,
   *  so the .e08plan wire format (and the app that validates it) is unchanged. */
  dose?: DosePart[];
  /** This line is the readable copy of the session's dry table, breathwork
   *  or fitness programme. The app draws that as a timer block with a start
   *  button in the line's place, so the mark travels with the line. */
  run?: TimerKind;
}

export interface BuilderSession {
  id: string;
  dayOfWeek: number;
  label: string;
  /** Free-text body (authoring mode #1). Maps to PlannedSession.sessionNotes. */
  body: string;
  /** Structured exercise rows (authoring mode #2). Maps to PlannedSession.exercises. */
  exercises: BuilderExercise[];
  mode: PlanMode;
  sessionType: string;
  /** Coach's target perceived effort for this session, 1-10. 0/undefined = none. */
  coachTarget?: number;
  /** What a shared template brought that the builder does not edit: the link
   *  to the template, its dry table (coachRun.program, started in the app's
   *  breath-hold timer), its breathwork (coachRun.breath, the same timer
   *  breathing) and its fitness programme (workout, run by the app's fitness
   *  timer). Written into the session as it is. */
  app?: {
    templateRef?: { id: string; name: string };
    coachRun?: { program?: unknown; breath?: unknown; route?: string };
    workout?: { id: string; [k: string]: unknown };
    /** A test session (copied from an app block): which of the plan's tests
     *  her phone's "Enter results" asks for, and in which round. */
    tests?: string[];
    testRound?: 'baseline' | 'retest';
    /** What "Fill from her tests" completes on this session (blockCopy). */
    coachFill?: CoachFill;
  };
}

/** A test from an app block, as the app's PlanTest: her phone draws its
 *  "Enter results" fields from it. */
export interface PlanTestDef {
  id: string;
  name: string;
  [k: string]: unknown;
}

/** The places a copy from an app block left without her numbers, so "Fill
 *  from her tests" can complete them once her results are in. Filled only
 *  where the place still reads as the copy wrote it: an edit by the coach
 *  wins. */
export interface CoachFill {
  /** A notes or exercise line and the block line it came from (its target:
   *  "% e1RM", a zone, a share of sprint power). */
  lines?: { text: string; line: { description: string; target?: unknown } }[];
  /** A program item on the clock named without bpm or watts, and its segment. */
  items?: { name: string; seg: Record<string, unknown> }[];
  /** A "% e1RM" lift of the program: its start weight is e1RM x the bottom
   *  of the band. */
  lifts?: { ex: string; pct: [number, number]; name?: string }[];
  /** A CO2 or O2 table to size from her dry static. */
  table?: 'co2' | 'o2';
}

/** The app finds a session's workout by this id (its PLAN_WORKOUT_PREFIX plus
 *  the session id), so a copied session's workout must follow its new id. */
export function sessionExtras(s: Pick<BuilderSession, 'id' | 'app'>): BuilderSession['app'] {
  if (!s.app) return undefined;
  return s.app.workout ? { ...s.app, workout: { ...s.app.workout, id: `plan:${s.id}` } } : s.app;
}

export interface BuilderWeek {
  focus: string;
  intensity: number;
  notes: string;
  sessions: BuilderSession[];
}

/** A single numbered day in a day-based plan. Without an explicit `date` it
 *  falls on startDate + its index (Day 1 = startDate, Day 2 = +1, …); the coach
 *  can override the calendar date per day (no past dates, no duplicates). */
export interface BuilderDay {
  id: string;
  sessions: BuilderSession[];
  /** ISO date (YYYY-MM-DD) override. Absent = positional (startDate + index). */
  date?: string;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** The effective calendar date of a plan day: its override, or startDate+index. */
export function dayDate(startDate: string, day: BuilderDay, index: number): string {
  return day.date && ISO_DATE_RE.test(day.date) ? day.date : addDays(startDate, index);
}

export type PlanStructure = 'weeks' | 'days';
export type PlanKind = 'training' | 'season';

/** A mesocycle in a season plan: a named, typed block of weeks (Base, Build,
 *  Specific, Taper, Competition…). Reuses the same week editor as training weeks. */
export interface BuilderPhase {
  id: string;
  name: string;
  type: MesoType;
  weeks: BuilderWeek[];
}

export interface BuilderPlan {
  name: string;
  coach: string;
  description: string;
  mode: PlanMode;
  /** 'training' = one block (weeks or days). 'season' = periodized phases toward a comp. */
  kind: PlanKind;
  /** ISO date (YYYY-MM-DD). Day 1 / week 1 begins here; any day is allowed. */
  startDate: string;
  /** ISO date of the target competition (season plans). '' = none. */
  competitionDate: string;
  /** Every competition in the plan (the calendar's "+ Competition"), by
   *  date. `competitionDate` is the last one, the only one the plan file and
   *  the athlete's app carry. Absent on plans from before the calendar. */
  competitions?: { id: string; date: string; name: string }[];
  /** 'weeks' = Mon–Sun weeks; 'days' = a flat numbered day list (one-off block). */
  structure: PlanStructure;
  weeks: BuilderWeek[];
  days: BuilderDay[];
  /** Season-mode phases (used when kind === 'season'). */
  phases: BuilderPhase[];
  /** The tests of the app block it was copied from: her phone's "Enter
   *  results" and "Fill from her tests" read them. */
  tests?: PlanTestDef[];
  /** Her test results as the coach typed them (lib/coachResults): portal
   *  only, never in the plan file, so her phone does not see them. */
  coachResults?: CoachResults;
}

export const MESO_TYPES: MesoType[] = [
  'base',
  'build',
  'specific',
  'taper',
  'competition',
  'transition',
];

export const MESO_LABEL: Record<MesoType, string> = {
  base: 'Base',
  build: 'Build',
  specific: 'Specific',
  taper: 'Taper',
  competition: 'Peak / Comp',
  transition: 'Transition',
};

// ── Helpers ──────────────────────────────────────────────────────────────────

let _idCounter = 0;
export function uid(prefix: string): string {
  _idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${_idCounter}`;
}

/** Return a copy of `arr` with the item at `index` swapped one slot in `dir`
 *  (-1 = up/earlier, +1 = down/later). Out-of-range moves (already at an edge)
 *  return the SAME array reference unchanged, so callers can no-op safely. */
export function moveInArray<T>(arr: T[], index: number, dir: -1 | 1): T[] {
  const to = index + dir;
  if (index < 0 || index >= arr.length || to < 0 || to >= arr.length) return arr;
  const next = arr.slice();
  [next[index], next[to]] = [next[to], next[index]];
  return next;
}

// All date math is done in UTC (parse with the `Z` suffix, use the getUTC*/
// setUTC* accessors, format via toISOString) so a non-UTC machine timezone
// can't shift a YYYY-MM-DD by a day.
export function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/**
 * TODAY, on the coach's own calendar.
 *
 * `isoDate(new Date())` is today in UTC, which is the wrong question: a coach
 * in Sydney opening the builder at 08:00 on Monday the 17th is at 22:00 Sunday
 * the 16th in UTC, so a new plan defaulted to STARTING on the 16th — and since
 * every week is snapped to its Monday, the whole plan then sat in the week
 * before the one they meant. The mirror error is a coach in Los Angeles at
 * 18:00, whose "today" would be tomorrow.
 *
 * A wall calendar is a local thing. Only the arithmetic ON dates is UTC.
 */
export function todayIso(): string {
  const d = new Date();
  const m = `${d.getMonth() + 1}`.padStart(2, '0');
  const day = `${d.getDate()}`.padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

export function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return isoDate(d);
}

/** Snap an ISO date back to the Monday of its week. */
export function mondayOf(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  const offset = (d.getUTCDay() + 6) % 7; // 0 if Monday
  d.setUTCDate(d.getUTCDate() - offset);
  return isoDate(d);
}

/** Day-of-week index for an ISO date: 0 = Mon … 6 = Sun (matches dayOfWeek). */
export function dowOf(iso: string): number {
  return (new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7;
}

/**
 * A formatter for CALENDAR dates — always UTC, never the viewer's zone.
 *
 * Every date in a plan is a bare YYYY-MM-DD, and all the math above parses it
 * at UTC midnight. Formatting that instant with the default (local) zone hands
 * a viewer west of Greenwich the day BEFORE the one stored, while the weekday
 * labels next to it do not move — so a plan starting Monday 17 Aug drew
 * "Mon 16" and every day of the week read one off (reported 2026-08-18).
 *
 * Use this for anything that came out of a date field. Real timestamps
 * (updatedAt, completed_at) are moments, not calendar dates, and stay local.
 */
export function calendarFormat(opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat(undefined, { ...opts, timeZone: 'UTC' });
}

/** Format a YYYY-MM-DD with a formatter from calendarFormat(). */
export function formatIso(fmt: Intl.DateTimeFormat, iso: string): string {
  return fmt.format(new Date(`${iso}T00:00:00Z`));
}

export const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

// ── Build + validate + download ──────────────────────────────────────────────

/** A builder exercise's full text: description plus its dose, if any. This is
 *  what the athlete's app receives — the wire shape stays `{id, description}`,
 *  which is exactly what the app's validator accepts today. */
export function exerciseText(e: BuilderExercise, t: (s: string) => string = (s) => s): string {
  const d = doseText(e.dose, t);
  return d ? `${e.description.trim()} · ${d}` : e.description.trim();
}

/** One BuilderSession → one wire PlannedSession at the given dayOfWeek + label. */
export function toPlanned(s: BuilderSession, dayOfWeek: number, label: string): PlannedSession {
  return {
    id: s.id,
    dayOfWeek,
    label: label.trim() || 'Session',
    exercises: s.exercises
      .filter((e) => e.description.trim() || doseText(e.dose))
      // tr(): unit words render in the coach's authoring language.
      .map((e) => ({
        id: e.id,
        description: exerciseText(e, tr),
        ...(e.run ? { run: e.run } : {}),
      })),
    ...(s.mode ? { mode: s.mode } : {}),
    ...(s.sessionType.trim() ? { sessionType: s.sessionType.trim() } : {}),
    ...(s.coachTarget && s.coachTarget >= 1 && s.coachTarget <= 10
      ? { coachTarget: Math.round(s.coachTarget) }
      : {}),
    sessionNotes: s.body.trim(),
    ...sessionExtras(s),
  };
}

/** A week's sessions Monday to Sunday, a day's own order kept (a stable
 *  sort). The app lists a week in the order it is stored, and the calendar
 *  adds a new or moved session at the end of its week: a coach's Monday
 *  session showed after Friday (Entrenamiento Gonzalo, 2026-11-24). */
export function byWeekday<T extends { dayOfWeek: number }>(sessions: T[]): T[] {
  return sessions
    .map((s, i) => [s, i] as const)
    .sort(([a, ia], [b, ib]) => a.dayOfWeek - b.dayOfWeek || ia - ib)
    .map(([s]) => s);
}

/** One BuilderWeek → one MicroCycle anchored at the given Monday. */
function weekToMicro(w: BuilderWeek, weekStart: string): MicroCycle {
  return {
    weekStart,
    focus: w.focus.trim(),
    targetSessions: w.sessions.length,
    targetMix: {},
    intensity: normIntensity(w.intensity) ?? DEFAULT_INTENSITY,
    notes: w.notes.trim(),
    plannedSessions: byWeekday(w.sessions).map((s) => toPlanned(s, s.dayOfWeek, s.label)),
  };
}

/** Weeks-mode → MicroCycles. weekStart stays a Monday; week 1 may be partial. */
function weeksToMicroCycles(plan: BuilderPlan): MicroCycle[] {
  const firstMonday = mondayOf(plan.startDate);
  return plan.weeks.map((w, wi) => weekToMicro(w, addDays(firstMonday, wi * 7)));
}

/** Days-mode → MicroCycles. Each Day N maps to a real calendar date
 *  (startDate + N-1); sessions are bucketed into the Monday-week that date falls
 *  in, at that date's dayOfWeek, with "Day N:" baked into the title so the
 *  athlete sees the day number (the app stores plans as weeks, not day cycles). */
function daysToMicroCycles(plan: BuilderPlan): MicroCycle[] {
  const buckets = new Map<string, PlannedSession[]>();
  plan.days.forEach((d, di) => {
    const date = dayDate(plan.startDate, d, di);
    const weekStart = mondayOf(date);
    const dow = dowOf(date);
    const arr = buckets.get(weekStart) ?? [];
    d.sessions.forEach((s) =>
      arr.push(toPlanned(s, dow, `Day ${di + 1}: ${s.label.trim() || 'Session'}`)),
    );
    buckets.set(weekStart, arr);
  });
  return [...buckets.keys()]
    .sort()
    .map((weekStart) => ({
      weekStart,
      focus: '',
      targetSessions: buckets.get(weekStart)!.length,
      targetMix: {},
      intensity: DEFAULT_INTENSITY,
      notes: '',
      plannedSessions: byWeekday(buckets.get(weekStart)!),
    }));
}

/** Season-mode → MesoCycles. Phases run back-to-back from week 1's Monday; the
 *  global week index drives each week's weekStart so the whole season lays out as
 *  one continuous Mon–Sun calendar (the app requires Monday weekStarts). */
function seasonToPhases(plan: BuilderPlan): MesoCycle[] {
  const firstMonday = mondayOf(plan.startDate);
  let g = 0; // running week index across all phases
  return plan.phases.map((ph) => ({
    id: ph.id,
    name: ph.name.trim() || MESO_LABEL[ph.type],
    type: ph.type,
    weeks: ph.weeks.map((w) => weekToMicro(w, addDays(firstMonday, g++ * 7))),
  }));
}

/** Map the editor state into a valid PlanFileV1. The plan can begin on ANY day:
 *  content.startDate is the raw chosen date, but each week's weekStart stays the
 *  Monday of its calendar week (the app requires weekStart to be a Monday and
 *  places sessions by dayOfWeek 0=Mon..6=Sun). */
export function buildPlanFile(plan: BuilderPlan): PlanFileV1 {
  const season = plan.kind === 'season';
  const phases: MesoCycle[] = season
    ? seasonToPhases(plan)
    : [
        {
          id: uid('phase'),
          name: 'Training',
          type: 'base',
          weeks: plan.structure === 'days' ? daysToMicroCycles(plan) : weeksToMicroCycles(plan),
        },
      ];

  return {
    format: PLAN_FILE_FORMAT,
    version: 1,
    type: season ? 'season_plan' : 'training_plan',
    metadata: {
      title: plan.name.trim(),
      author: plan.coach.trim(),
      description: plan.description.trim() || undefined,
      created: new Date().toISOString(),
    },
    content: {
      name: plan.name.trim(),
      kind: season ? 'season' : 'training',
      // A training plan with competitions (the calendar) carries its target
      // too; the app shows it on any plan. An older training plan may hold a
      // date from when it was a season plan, which stays out.
      competitionDate:
        (season || !!plan.competitions?.length) && plan.competitionDate ? plan.competitionDate : null,
      startDate: plan.startDate,
      // The app's Plan.mode only allows depth/pool/general; 'dry' is valid for
      // SESSIONS but not at the plan level (a 'dry' plan mode would silently fall
      // back to depth in the app's session editor). So we emit 'general' here while
      // each dry session keeps its own mode:'dry' — which is what drives the
      // correct (dry) session-type pills in the app.
      mode: plan.mode === 'dry' ? 'general' : plan.mode,
      schemaVersion: 3,
      phases,
      // Not `tests`: the portal takes a plan with those for one built in the
      // app (isAppPlan). Her phone's "Enter results" reads these.
      ...(plan.tests?.length ? { coachTests: plan.tests } : {}),
    },
  };
}

/** Human-readable blockers that stop a valid export (mirrors the app's hard
 *  errors so the coach sees problems before downloading). Empty = ready. */
function countSessions(plan: BuilderPlan): number {
  if (plan.kind === 'season') {
    return plan.phases.reduce(
      (n, ph) => n + ph.weeks.reduce((m, w) => m + w.sessions.length, 0),
      0,
    );
  }
  const containers = plan.structure === 'days' ? plan.days : plan.weeks;
  return containers.reduce((n, c) => n + c.sessions.length, 0);
}

export function planIssues(plan: BuilderPlan): string[] {
  const issues: string[] = [];
  if (!plan.name.trim()) issues.push('Add a plan name.');
  if (!plan.coach.trim()) issues.push('Add your coach name (shown to the athlete as the author).');
  if (!plan.startDate) issues.push('Pick a start date.');
  if (plan.kind === 'season' && plan.phases.length === 0) issues.push('Add at least one phase.');
  if (countSessions(plan) === 0) issues.push('Add at least one session.');
  return issues;
}

export function planStats(plan: BuilderPlan): { units: number; unitLabel: string; sessions: number } {
  if (plan.kind === 'season') {
    const weeks = plan.phases.reduce((n, ph) => n + ph.weeks.length, 0);
    return { units: weeks, unitLabel: 'week', sessions: countSessions(plan) };
  }
  const units = plan.structure === 'days' ? plan.days.length : plan.weeks.length;
  return {
    units,
    unitLabel: plan.structure === 'days' ? 'day' : 'week',
    sessions: countSessions(plan),
  };
}

/** Trigger a browser download of the plan as a `.e08plan` JSON file. */
export function downloadPlanFile(plan: BuilderPlan): void {
  const file = buildPlanFile(plan);
  const safe = plan.name.trim().replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '') || 'training-plan';
  const blob = new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safe}.e08plan`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ── Builder-state factories ───────────────────────────────────────────────────

export function emptyWeek(): BuilderWeek {
  return { focus: '', intensity: DEFAULT_INTENSITY, notes: '', sessions: [] };
}

/** A deep copy of `week` with fresh session + exercise ids, so the copy is a
 *  new week to the app (completions key on session id) and editing one week
 *  never reaches into the other. */
export function copyWeek(week: BuilderWeek): BuilderWeek {
  return {
    focus: week.focus,
    intensity: week.intensity,
    notes: week.notes,
    sessions: week.sessions.map((s) => ({
      ...s,
      id: uid('sess'),
      exercises: s.exercises.map((e) => ({
        ...e,
        id: uid('ex'),
        ...(e.dose ? { dose: e.dose.map((p) => ({ ...p })) } : {}),
      })),
    })),
  };
}

/** A deep copy of a whole plan under a new name, with fresh phase, day,
 *  session and exercise ids (copyWeek), so the copy is a separate plan to the
 *  app and to the library. */
export function copyPlan(plan: BuilderPlan, name: string): BuilderPlan {
  const copySessions = (sessions: BuilderSession[]) => copyWeek({ ...emptyWeek(), sessions }).sessions;
  // Her typed results stay with her plan: a copy is for someone else.
  const { coachResults: _typed, ...rest } = plan;
  return {
    ...rest,
    name,
    weeks: plan.weeks.map(copyWeek),
    days: plan.days.map((d) => ({ ...d, id: uid('day'), sessions: copySessions(d.sessions) })),
    phases: plan.phases.map((ph) => ({ ...ph, id: uid('phase'), weeks: ph.weeks.map(copyWeek) })),
  };
}

export function emptyDay(): BuilderDay {
  return { id: uid('day'), sessions: [] };
}

export function newSession(dayOfWeek: number, mode: PlanMode): BuilderSession {
  return { id: uid('sess'), dayOfWeek, label: '', body: '', exercises: [], mode, sessionType: '' };
}

export function emptyPhase(type: MesoType, weeks = 1): BuilderPhase {
  return {
    id: uid('phase'),
    name: MESO_LABEL[type],
    type,
    weeks: Array.from({ length: Math.max(1, weeks) }, emptyWeek),
  };
}

export function initialPlan(): BuilderPlan {
  return {
    name: '',
    coach: '',
    description: '',
    mode: 'depth',
    kind: 'training',
    startDate: todayIso(),
    competitionDate: '',
    structure: 'weeks',
    weeks: [emptyWeek()],
    days: [emptyDay()],
    phases: [emptyPhase('base')],
  };
}

/** Round-trip a saved/imported plan through the current shape so older saves
 *  gain any newly-added fields with sane defaults. */
export function normalizePlan(p: Partial<BuilderPlan> | undefined | null): BuilderPlan {
  const base = initialPlan();
  if (!p) return base;
  return {
    ...base,
    ...p,
    weeks: p.weeks?.length ? p.weeks : base.weeks,
    days: p.days?.length ? p.days : base.days,
    phases: p.phases?.length ? p.phases : base.phases,
  };
}

// ── Periodization skeleton ────────────────────────────────────────────────────

/** The phase types + week counts of a suggested Base→Peak periodization for a
 *  season of `totalWeeks`. Classic freediving weighting (Base 40% / Build 35% /
 *  Specific of the body, plus a one-week taper and a one-week peak); widths
 *  scale with the season length. Shared by the empty-skeleton generator and the
 *  non-destructive reslice so both draw the same phase shape. */
export function skeletonPhaseSizes(totalWeeks: number): { type: MesoType; len: number }[] {
  const n = Math.max(1, Math.min(52, Math.floor(totalWeeks) || 1));
  if (n <= 2) {
    // 1 week → just a peak; 2 weeks → specific + peak.
    return n <= 1 ? [{ type: 'competition', len: 1 }] : [{ type: 'specific', len: 1 }, { type: 'competition', len: 1 }];
  }
  if (n <= 4) {
    return [{ type: 'build', len: n - 2 }, { type: 'taper', len: 1 }, { type: 'competition', len: 1 }];
  }
  // Distribute the body across base/build/specific, reserve taper(1) + peak(1).
  const body = n - 2;
  const base = Math.max(1, Math.round(body * 0.4));
  const build = Math.max(1, Math.round(body * 0.35));
  const specific = Math.max(1, body - base - build);
  return [
    { type: 'base', len: base },
    { type: 'build', len: build },
    { type: 'specific', len: specific },
    { type: 'taper', len: 1 },
    { type: 'competition', len: 1 },
  ];
}

/** Suggest a back-to-back phase breakdown for a season of `totalWeeks`, ending in
 *  a Peak/Comp week, with fresh EMPTY weeks. Used when a season starts blank. To
 *  keep existing week content, use `repartitionWeeks` instead. */
export function generateSeasonSkeleton(totalWeeks: number): BuilderPhase[] {
  return skeletonPhaseSizes(totalWeeks).map((s) => emptyPhase(s.type, s.len));
}

/** Non-destructive "suggest phases": slice a flat run of EXISTING weeks into a
 *  Base→Peak phase structure. The weeks (and every session, focus, note in them)
 *  are preserved in order; only the phase boundaries and types are redrawn. This
 *  is what a coach wants after building many weeks from a template and then
 *  reaching for periodization — the empty-skeleton generator would discard them. */
export function repartitionWeeks(weeks: BuilderWeek[]): BuilderPhase[] {
  if (!weeks.length) return [emptyPhase('base')];
  const sizes = skeletonPhaseSizes(weeks.length);
  const phases: BuilderPhase[] = [];
  let cursor = 0;
  for (const s of sizes) {
    phases.push({ id: uid('phase'), name: MESO_LABEL[s.type], type: s.type, weeks: weeks.slice(cursor, cursor + s.len) });
    cursor += s.len;
  }
  // Rounding can leave a remainder; hand any leftover weeks to the last phase so
  // the week total is exactly preserved.
  if (cursor < weeks.length && phases.length) {
    phases[phases.length - 1].weeks = phases[phases.length - 1].weeks.concat(weeks.slice(cursor));
  }
  return phases;
}

/** Split phase `phaseIndex` into two at a week boundary: `weeksInFirst` weeks
 *  stay in the original phase, the rest move to a new phase inserted right after
 *  it. Every week (and its sessions) is kept. The new phase defaults to the next
 *  mesocycle type in the standard progression, so splitting a Base gives a Build,
 *  a Build gives a Specific, etc. — the coach can retype it. */
export function splitPhaseAtWeek(phases: BuilderPhase[], phaseIndex: number, weeksInFirst: number): BuilderPhase[] {
  const ph = phases[phaseIndex];
  if (!ph) return phases;
  const w = Math.round(weeksInFirst);
  if (w < 1 || w >= ph.weeks.length) return phases;
  const at = MESO_TYPES.indexOf(ph.type);
  const nextType = MESO_TYPES[Math.min(at + 1, MESO_TYPES.length - 1)] ?? ph.type;
  const first: BuilderPhase = { ...ph, weeks: ph.weeks.slice(0, w) };
  const second: BuilderPhase = {
    id: uid('phase'),
    name: MESO_LABEL[nextType],
    type: nextType,
    weeks: ph.weeks.slice(w),
  };
  const next = phases.slice();
  next.splice(phaseIndex, 1, first, second);
  return next;
}

// ── Season map operations ─────────────────────────────────────────────────────
// Pure helpers behind the visual season editor. They only redistribute existing
// BuilderWeek objects (sessions, focus and notes travel with their week), so a
// map interaction can never lose authored content except where the caller
// explicitly confirms dropping weeks.

/** Resize the boundary between phases[i] and phases[i+1] so phases[i] holds
 *  `newLen` weeks. The pair's total week count is preserved: growing phase i
 *  takes weeks from the head of phase i+1, shrinking gives its tail weeks to
 *  the head of phase i+1. Both phases keep at least one week. */
export function movePhaseBoundary(phases: BuilderPhase[], i: number, newLen: number): BuilderPhase[] {
  if (i < 0 || i >= phases.length - 1) return phases;
  const a = phases[i];
  const b = phases[i + 1];
  const pair = a.weeks.length + b.weeks.length;
  const len = Math.max(1, Math.min(pair - 1, Math.round(newLen)));
  if (len === a.weeks.length) return phases;
  const merged = [...a.weeks, ...b.weeks];
  const next = phases.slice();
  next[i] = { ...a, weeks: merged.slice(0, len) };
  next[i + 1] = { ...b, weeks: merged.slice(len) };
  return next;
}

export type IntensityPreset = 'linear' | 'wave' | 'double';

/** A whole-season intensity curve (1-10 per week). All presets end in a
 *  two-week wind-down (5, then 3) so the season lands, not stops. */
export function intensityPreset(kind: IntensityPreset, totalWeeks: number): number[] {
  const n = Math.max(1, Math.floor(totalWeeks));
  const clamp = (v: number) => Math.max(1, Math.min(10, Math.round(v)));
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    if (kind === 'linear') {
      out.push(clamp(4 + (i * 5) / Math.max(1, n - 3)));
    } else if (kind === 'wave') {
      // 3 weeks on, 1 deload, each block one step higher than the last.
      const cycle = [0, 1, 2, -2][i % 4];
      out.push(clamp(5 + Math.floor(i / 4) + cycle));
    } else {
      out.push(clamp(4 + 5 * Math.abs(Math.sin((i / Math.max(1, n - 1)) * Math.PI * 1.85))));
    }
  }
  if (n >= 3) {
    out[n - 2] = 5;
    out[n - 1] = 3;
  }
  return out;
}

/** Apply a per-week intensity curve across phases in global week order. */
export function applyIntensityCurve(phases: BuilderPhase[], curve: number[]): BuilderPhase[] {
  let g = 0;
  return phases.map((ph) => ({
    ...ph,
    weeks: ph.weeks.map((w) => {
      const v = curve[g++];
      return v == null ? w : { ...w, intensity: v };
    }),
  }));
}

/** Grow or shrink the season to `target` total weeks. Both directions work on
 *  the season's BODY (the last phase that is not taper/competition), so a fit
 *  never silently eats the taper/peak tail: growing appends empty weeks there,
 *  shrinking removes weeks from the body's end first (later body phases before
 *  earlier ones), touching the tail phases only when nothing else is left.
 *  `sessionsDropped` counts sessions in removed weeks so the caller can
 *  confirm before applying a destructive shrink. */
export function fitPhasesToWeeks(
  phases: BuilderPhase[],
  target: number,
): { phases: BuilderPhase[]; sessionsDropped: number } {
  const total = phases.reduce((a, p) => a + p.weeks.length, 0);
  const want = Math.max(1, Math.min(52, Math.round(target)));
  if (!phases.length || want === total) return { phases, sessionsDropped: 0 };

  const isTail = (ph: BuilderPhase) => ph.type === 'taper' || ph.type === 'competition';

  if (want > total) {
    let gi = phases.length - 1;
    while (gi > 0 && isTail(phases[gi])) gi--;
    const next = phases.slice();
    next[gi] = {
      ...next[gi],
      weeks: [...next[gi].weeks, ...Array.from({ length: want - total }, emptyWeek)],
    };
    return { phases: next, sessionsDropped: 0 };
  }

  let toDrop = total - want;
  let sessionsDropped = 0;
  const next = phases.map((ph) => ({ ...ph, weeks: ph.weeks.slice() }));
  // Body phases from the end backwards, then tail phases; each keeps >= 1 week.
  const order = [
    ...next.map((_, i) => i).filter((i) => !isTail(next[i])).reverse(),
    ...next.map((_, i) => i).filter((i) => isTail(next[i])).reverse(),
  ];
  for (const i of order) {
    while (toDrop > 0 && next[i].weeks.length > 1) {
      const w = next[i].weeks.pop()!;
      sessionsDropped += w.sessions.length;
      toDrop--;
    }
  }
  // Every phase is at one week and it is still too long: drop whole phases
  // from the end (never the last remaining one).
  while (toDrop > 0 && next.length > 1) {
    const ph = next.pop()!;
    sessionsDropped += ph.weeks.reduce((a, w) => a + w.sessions.length, 0);
    toDrop -= ph.weeks.length;
  }
  return { phases: next, sessionsDropped };
}
