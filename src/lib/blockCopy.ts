/**
 * An app block copied into a normal plan for the plan builder, from a week
 * the coach picks (Philipp, 2026-11-29: the block editor is not as versatile
 * as the builder, and his athlete keeps her exercises and progression).
 *
 * The builder's model has no "% e1RM" lines, tests, daily list or "any day"
 * sessions, so the copy writes them out with her numbers as they are now:
 * - "% e1RM" lines get her kg: her working e1RM (what her phone last sent)
 *   times the line's band, rounded to the plate as her phone rounds it; the
 *   first upcoming line of a lift takes the weight her phone said her next
 *   session asks for. From then on the coach raises the weights.
 * - Zone and sprint-power lines get her bpm, watts or split.
 * - A block workout becomes a fitness program (one part per exercise, its
 *   sets as rounds) so she still presses Start, the lines with their weights
 *   in the session's notes. Its "% e1RM" lifts get her kg as start weight and
 *   "↑ auto" at her plan's weight step (Philipp, 2026-11-29), so her phone
 *   keeps raising them from her logs, except in a deload week; the other
 *   lifts stay at her last weight.
 * - A CO2 or O2 table is sized from her dry static, as her phone sizes it.
 * - Optional "any day" sessions and the daily list go in the week's notes;
 *   an "any day" session that is not optional keeps its day.
 * - The block's tests stay on the plan and the test sessions keep theirs, so
 *   her phone offers "Enter results" there. What the copy left without her
 *   numbers is noted on each session (CoachFill): once her results are in,
 *   fillFromTests completes it (Philipp picked 1A + 2A of the app repo's
 *   docs/mockups/test-results-options.html, 2026-12-02).
 *
 * Pure: no React, no Supabase, so every rule has a test.
 */
import {
  addedAsBuilder,
  flatPhases,
  isUnplaced,
  type FlatPhase,
  linesLocked,
  modeOf,
  type BlockExercise,
  type BlockPlan,
  type BlockSession,
  type BlockTest,
  type BlockWeek,
  type FlatWeek,
  type HerState,
} from './appBlock';
import {
  addDays,
  DEFAULT_INTENSITY,
  dowOf,
  mondayOf,
  emptyDay,
  emptyWeek,
  MESO_TYPES,
  normIntensity,
  normalizePlan,
  uid,
  runMark,
  type BuilderPhase,
  type BuilderPlan,
  type BuilderSession,
  type BuilderWeek,
  type CoachFill,
  type MesoType,
  type PlanTestDef,
} from './e08plan';
import { calWeeks, weekMonday, withCalWeeks } from './planCalendar';
import type { Tr } from './coachTemplates/deliver';
import type { LungVolume, TrainingBlock } from './coachTemplates/deps';
import { isCoachExercise } from './coachTemplates/exercises';
import { AUTO_STEPS, DEFAULT_AUTO_STEP, type ProgramItem, type TemplateBlock } from './coachTemplates/model';
import { HR_ZONE_COUNT, hrBpmText, type HrTarget } from './coachTemplates/hrTarget';
import { builderParts, withBuilderParts } from './coachTemplates/portal';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const pos = (v: unknown): number | null => {
  const n = num(v);
  return n != null && n > 0 ? n : null;
};
/** `{slot}`s filled in a translated string (the i18n module's fill, without
 *  pulling React into this file). */
const fill = (s: string, vars: Record<string, string | number>) =>
  s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));

// ── Her numbers, the way her phone works them out ────────────────────────────

/** e1RM from a 3RM (the app's planTests.E1RM_FROM_3RM). */
const E1RM_FROM_3RM = 1.08;

/** Plates come in 2.5 kg steps (the app's planTests.roundKg). */
const roundKg = (kg: number) => Math.round(kg / 2.5) * 2.5;
const fmtKg = (n: number) => String(Math.round(n * 100) / 100);

export function kgText([lo, hi]: [number, number]): string {
  return lo === hi ? `${fmtKg(lo)} kg` : `${fmtKg(lo)}-${fmtKg(hi)} kg`;
}

/** Zones by % of LTHR, as the app's planTests has them. */
const LTHR_ZONES: [number | null, number | null][] = [
  [null, 0.81],
  [0.81, 0.89],
  [0.9, 0.93],
  [0.94, 0.99],
  [1.0, null],
];

/** "158-166", "< 136", "168+" (the app's zoneText). */
export function zoneText(zone: number, lthr: number): string {
  const [lo, hi] = LTHR_ZONES[Math.max(1, Math.min(5, Math.round(zone))) - 1].map((x) =>
    x == null ? null : Math.round(lthr * x),
  );
  if (lo == null) return `< ${hi}`;
  if (hi == null) return `${lo}+`;
  return `${lo}-${hi}`;
}

/** "1:09 /500 m" (the app's splitText). */
function splitText(split500: number): string {
  const s = Math.round(split500);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} /500 m`;
}

/** Her sprint typed as a distance (the app's planSprintDistance): in her
 *  unit, worked out to the test's own time. Her erg shows nothing else, so
 *  her targets are a distance per rep (Philipp chose this, 2026-12-05). */
export interface SprintDistance {
  unit: 'm' | 'mi';
  dist: number;
  sec: number;
}

/** "0.091 mi" to the thousandth, as an erg shows a sprint; "146 m". */
const distText = (n: number, unit: SprintDistance['unit']) => (unit === 'mi' ? `${n.toFixed(3)} mi` : `${Math.round(n)} m`);

const secText = (sec: number) => (sec >= 60 && sec % 60 === 0 ? `${sec / 60} min` : `${Math.round(sec)} s`);

/** The distance for `sec` seconds at a share of her sprint power: power goes
 *  with the cube of speed, 90% of it is 96.5% of the distance. */
const distanceAtPower = (d: SprintDistance, pct: number, sec: number = d.sec) => (d.dist / d.sec) * sec * Math.cbrt(pct / 100);

const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec) % 60).padStart(2, '0')}`;

/** What the copy reads her numbers from. */
export interface HerNumbers {
  /** Lift id → the e1RM her logs moved it to (else week 0's) and the weight
   *  her next session of it asks for. */
  lifts: Map<string, { e1rm: number; next: number | null }>;
  lthr: number | null;
  sprintAvg: number | null;
  sprintSplit: number | null;
  sprintDist: SprintDistance | null;
  staticSec: number | null;
}

const derives = (t: BlockTest): Obj => {
  const d = (t as unknown as { derives?: unknown }).derives;
  return isObj(d) ? d : {};
};

/** The first round with a distance, as her phone reads it. */
function sprintDistance(her: HerState | null, tests: BlockTest[]): SprintDistance | null {
  const t = tests.find((x) => !!derives(x).power);
  const sec = pos(t?.fields.find((f) => f.key === 'avg')?.pace?.sec);
  if (!t || !her || sec == null) return null;
  for (const round of [her.baseline, her.retest]) {
    const v = round[t.id];
    if (!v) continue;
    const took = pos(v.avg_sec);
    for (const unit of ['m', 'mi'] as const) {
      const d = pos(v[`avg_${unit}`]);
      if (d != null) return { unit, dist: took ? (d * sec) / took : d, sec };
    }
  }
  return null;
}

/** Her numbers from what her phone sent (null when it sent nothing yet).
 *  Results: the first test round, else the retest, as her phone reads them. */
export function herNumbers(her: HerState | null, tests: BlockTest[]): HerNumbers {
  const value = (pick: (d: Obj) => boolean, field: string): number | null => {
    const t = tests.find((x) => pick(derives(x)));
    if (!t || !her) return null;
    return pos(her.baseline[t.id]?.[field]) ?? pos(her.retest[t.id]?.[field]);
  };
  const lifts = new Map<string, { e1rm: number; next: number | null }>();
  for (const l of her?.lifts ?? []) {
    const e1rm = pos(l.working) ?? pos(l.e1rm);
    if (e1rm != null) lifts.set(l.id, { e1rm, next: pos(l.next) });
  }
  // A lift her phone sent no e1RM for: 3RM x 1.08 from her result. Not for a
  // 3RM that adds load to the body (weighted pull-up): her phone counts the
  // body in, and no line loads it.
  for (const t of tests) {
    const lift = derives(t).e1rm;
    if (!her || typeof lift !== 'string' || lifts.has(lift)) continue;
    const fields = (t as unknown as { fields?: { key?: string; added?: boolean }[] }).fields ?? [];
    if (fields.find((f) => f.key === 'kg')?.added) continue;
    const kg = pos(her.baseline[t.id]?.kg) ?? pos(her.retest[t.id]?.kg);
    if (kg != null) lifts.set(lift, { e1rm: kg * E1RM_FROM_3RM, next: null });
  }
  return {
    lifts,
    lthr: value((d) => !!d.lthr, 'lthr'),
    sprintAvg: value((d) => !!d.power, 'avg'),
    sprintSplit: value((d) => !!d.power, 'avg_split'),
    sprintDist: sprintDistance(her, tests),
    staticSec: value((d) => !!d.static, 's'),
  };
}

const NO_NUMBERS: HerNumbers = { lifts: new Map(), lthr: null, sprintAvg: null, sprintSplit: null, sprintDist: null, staticSec: null };

/** "250 W", or "1:09 /500 m" when her sprint was entered as a split (her
 *  phone paces those targets by split: power goes with the cube of speed),
 *  or "0.091 mi per 30 s" when typed as a distance; a rep of `repSec` reads
 *  "0.091 mi in 30 s". */
function powerText(pct: number, n: HerNumbers, repSec?: number): string | null {
  const d = n.sprintDist;
  if (d) {
    return repSec
      ? `${distText(distanceAtPower(d, pct, repSec), d.unit)} in ${secText(repSec)}`
      : `${distText(distanceAtPower(d, pct), d.unit)} per ${secText(d.sec)}`;
  }
  if (n.sprintSplit) return splitText(n.sprintSplit * Math.cbrt(100 / pct));
  if (n.sprintAvg) return `${Math.round((n.sprintAvg * pct) / 100)} W`;
  return null;
}

// ── One line with her numbers in it ──────────────────────────────────────────

interface E1rmTarget {
  ex: string;
  pct: [number, number];
}

function e1rmOf(line: BlockExercise): E1rmTarget | null {
  const t = line.target;
  if (!isObj(t) || !isObj(t.e1rm)) return null;
  const { ex, pct } = t.e1rm as { ex?: unknown; pct?: unknown };
  if (typeof ex !== 'string' || !Array.isArray(pct) || pct.length !== 2) return null;
  const [lo, hi] = pct.map(num);
  return lo != null && hi != null ? { ex, pct: [lo, hi] } : null;
}

/** The copy as it goes along: which lifts already had their next weight. */
interface Ctx {
  numbers: HerNumbers;
  today: string;
  /** Lifts whose first upcoming line took `next`. */
  started: Set<string>;
  /** Lifts a copied "% e1RM" line loads. */
  used: Set<string>;
  /** The kg each "% e1RM" lift of the session being copied asks for. */
  kgs: Map<string, [number, number]>;
  /** "↑ auto" step: her plan's smallest weight jump. */
  step: number;
  /** The week being copied is a deload: its lifts keep her last weight,
   *  as the block keeps them (the app's planLoads). */
  deload: boolean;
  /** What the session being copied leaves for "Fill from her tests". */
  fill: CoachFill;
  names: Record<string, string>;
  tr: (s: string) => string;
}

/** A line's text with her kg, bpm or pace written in. */
function lineWithNumbers(line: BlockExercise, date: string, ctx: Ctx): string {
  const text = line.description.trim();
  const t = isObj(line.target) ? line.target : {};
  const e1rm = e1rmOf(line);
  if (e1rm) {
    const lift = ctx.numbers.lifts.get(e1rm.ex);
    if (!lift) return text;
    ctx.used.add(e1rm.ex);
    let band: [number, number] = [roundKg((lift.e1rm * e1rm.pct[0]) / 100), roundKg((lift.e1rm * e1rm.pct[1]) / 100)];
    if (date >= ctx.today && !ctx.started.has(e1rm.ex)) {
      ctx.started.add(e1rm.ex);
      if (lift.next != null) band = [lift.next, lift.next];
    }
    ctx.kgs.set(e1rm.ex, band);
    const pct = `${e1rm.pct[0]}-${e1rm.pct[1]}% e1RM`;
    return text.includes(pct) ? text.replace(pct, `${kgText(band)} (${pct})`) : `${text} (${kgText(band)})`;
  }
  const zone = num(t.zone);
  if (zone != null && ctx.numbers.lthr) return `${text} (Zone ${zone}: ${zoneText(zone, ctx.numbers.lthr)} bpm)`;
  const power = pos(t.power);
  if (power != null) {
    const v = powerText(power, ctx.numbers);
    if (v) return `${text} (${power}%: ${v})`;
  }
  return text;
}

// ── A block workout as a fitness program ─────────────────────────────────────

interface WorkoutItem {
  id?: string;
  name?: string;
  measure?: string;
  sets?: number;
  reps?: number;
  repsHigh?: number;
  sec?: number;
  m?: number;
  restSec?: number;
  /** Set on a "% e1RM" lift. */
  pct?: unknown;
  perSide?: boolean;
}

interface Segment {
  kind?: string;
  sec?: number;
  zone?: string | number;
  powerPct?: number;
}

/** A segment's single zone 1..5 ("2", 2); null for a range or none. */
function zoneOf(zone: unknown): number | null {
  const z = num(typeof zone === 'string' && zone.trim() ? Number(zone) : zone);
  return z != null && Number.isInteger(z) && z >= 1 && z <= HR_ZONE_COUNT ? z : null;
}

/** "Zone 4": the bpm go on the row as its zone (hrTarget), which her phone
 *  shows on its cardio screen (Philipp picked 1B + 2A of the app repo's
 *  docs/mockups/hr-target-options.html, 2026-12-06). */
function zoneName(zone: unknown): string | null {
  const z = zoneOf(zone);
  return z == null ? null : `Zone ${z}`;
}

/** A row's zone, with her threshold when it is known. */
function rowHr(zone: number, ctx: Ctx): HrTarget {
  return { zone, ...(ctx.numbers.lthr ? { lthr: Math.round(ctx.numbers.lthr) } : {}) };
}

/** A timed segment as a program exercise on the clock, named with its target. */
function segmentName(s: Segment, ctx: Ctx): string {
  const zone = zoneName(s.zone);
  const withZone = (what: string) => (zone ? `${what}, ${zone}` : what);
  switch (s.kind) {
    case 'warmup':
      return withZone(ctx.tr('Warm-up'));
    case 'easy':
      return withZone(ctx.tr('Easy'));
    case 'break':
      return withZone(ctx.tr('Break'));
    case 'sprint':
      return ctx.tr('Sprint, all out');
    default: {
      const pct = pos(s.powerPct);
      if (pct != null) {
        const v = powerText(pct, ctx.numbers, pos(s.sec) ?? undefined);
        const what = fill(ctx.tr('Hard, {pct}% sprint power'), { pct });
        return v ? `${what} (${v})` : what;
      }
      return zone ?? ctx.tr('Hard');
    }
  }
}

function programItem(it: WorkoutItem, ctx: Ctx): ProgramItem {
  const id = typeof it.id === 'string' ? it.id : '';
  const name = (typeof it.name === 'string' && it.name.trim()) || ctx.names[id] || id || ctx.tr('Exercise');
  // A Copenhagen plank or a split squat is done on each side.
  const listed = { ...(isCoachExercise(id) ? { exerciseId: id } : {}), ...(it.perSide ? { perSide: true } : {}) };
  // Between exercises she rests the program's default, 3:00
  // (programRestAfter), where the block rested this same rest.
  const restSec = Math.max(0, Math.round(num(it.restSec) ?? 0));
  if (it.measure === 'time') return { name, workSec: Math.round(pos(it.sec) ?? 30), restSec, ...listed };
  // A program counts reps or a clock: a carry is one "rep" of its distance.
  if (it.measure === 'distance') return { name: `${name} ${fmtKg(pos(it.m) ?? 0)} m`, workSec: 0, reps: 1, restSec, ...listed };
  const reps = Math.max(1, Math.round(pos(it.reps) ?? 1));
  const high = pos(it.repsHigh);
  const kg = ctx.kgs.get(id);
  const band = Array.isArray(it.pct) ? it.pct.map(num) : [];
  // The name too: a lift that is not on the app's list has no exerciseId.
  if (id && band.length === 2 && band[0] != null && band[1] != null)
    (ctx.fill.lifts ??= []).push({ ex: id, pct: [band[0], band[1]], name });
  const lift = Array.isArray(it.pct)
    ? { ...(kg ? { startKg: kg[0] } : {}), ...(ctx.deload ? {} : { autoStep: ctx.step }) }
    : {};
  return {
    name,
    workSec: 0,
    reps,
    ...(high != null && high > reps ? { repsHigh: Math.round(high) } : {}),
    restSec,
    ...listed,
    ...lift,
  };
}

/** The workout as program parts: each exercise its own part with its sets as
 *  rounds (the builder's "one card with sets inside"), each run of timed
 *  segments one part on the clock. Null for a block kind a program cannot
 *  hold: the session then keeps its lines as text. */
function programParts(workout: unknown, ctx: Ctx): TemplateBlock[] | null {
  const blocks = isObj(workout) && Array.isArray(workout.blocks) ? workout.blocks : [];
  const parts: TemplateBlock[] = [];
  const part = (reps: number, items: ProgramItem[]): TemplateBlock => ({
    id: `fit-${parts.length}`,
    name: '',
    reps,
    exercise: { kind: 'program', items },
  });
  for (const b of blocks) {
    if (!isObj(b)) return null;
    if (b.kind === 'sets' && Array.isArray(b.items)) {
      for (const it of b.items as WorkoutItem[])
        parts.push(part(Math.max(1, Math.round(pos(it.sets) ?? 1)), [programItem(it, ctx)]));
    } else if (b.kind === 'timed' && Array.isArray(b.segments)) {
      const items = (b.segments as Segment[])
        .filter((s) => pos(s.sec) != null)
        .map((s): ProgramItem => {
          const name = segmentName(s, ctx);
          // Sprint power is in the name; a zone is the row's own target.
          if (pos(s.powerPct) != null) (ctx.fill.items ??= []).push({ name, seg: { ...s } });
          const zone = pos(s.powerPct) == null ? zoneOf(s.zone) : null;
          return { name, workSec: Math.round(s.sec!), restSec: 0, ...(zone != null ? { hr: rowHr(zone, ctx) } : {}) };
        });
      if (items.length) parts.push(part(1, items));
    } else return null;
  }
  return parts.length ? parts : null;
}

// ── Dry tables sized from her dry static ─────────────────────────────────────

const holdRow = (sec: number, rest: number): TrainingBlock[] => [
  { type: 'Rest', seconds: rest },
  { type: 'Hold', seconds: sec },
];

/** The table her phone runs for this session (the app's planExtras): CO2 = 8
 *  holds at 50 % of her static, recovery 2:00 down to 0:15; O2 = 8 holds
 *  rising from 50 % to 80 %, recovery 2:00. Null without her static. */
export function tableParts(dryRun: unknown, staticSec: number | null): TemplateBlock[] | null {
  const dry = (
    rows: TrainingBlock[],
    i: number,
    reps = 1,
    lungVol: LungVolume | null = null,
  ): TemplateBlock => ({
    id: `dry-${i}`,
    name: '',
    reps,
    exercise: { kind: 'dry', rows, holdTarget: null, lungVol },
  });
  // FRC on the set too: reading a sent table the app keeps only the set's
  // lung volume, so the row's alone never reached her timer.
  if (dryRun === 'bikeExhale')
    return [
      dry([{ type: 'Hold', seconds: 15, lungVol: 'FRC' }, { type: 'Rest', seconds: 45 }], 0, 8, 'FRC'),
    ];
  if (!staticSec) return null;
  if (dryRun === 'co2') {
    const h = Math.round(staticSec * 0.5);
    return Array.from({ length: 8 }, (_, i) => dry(holdRow(h, 120 - 15 * i), i));
  }
  if (dryRun === 'o2') {
    const lo = staticSec * 0.5;
    const hi = staticSec * 0.8;
    return Array.from({ length: 8 }, (_, i) => dry(holdRow(Math.round(lo + ((hi - lo) * i) / 7), 120), i));
  }
  return null;
}

// ── Sessions and weeks ───────────────────────────────────────────────────────

export interface CopyOptions {
  /** Position (0-based) of the first week to copy. */
  fromIndex: number;
  /** The day the copy starts, any weekday; absent = that week's Monday. */
  startDate?: string;
  name: string;
  author: string;
  her: HerState | null;
  today: string;
  /** Block exercise id → name, for an item without one. */
  names?: Record<string, string>;
  /** The portal's translator, for the words the copy writes. */
  tr: (s: string) => string;
  /** The shared template translator the program and table lines use. */
  t: Tr;
}

const joinText = (...parts: (string | undefined | null)[]) =>
  parts
    .map((p) => (p ?? '').trim())
    .filter(Boolean)
    .join('\n\n');

const notesOf = (s: BlockSession) => (typeof s.sessionNotes === 'string' ? s.sessionNotes : '');

function copySession(s: BlockSession, date: string, ctx: Ctx, opts: CopyOptions): BuilderSession {
  const copied = copySessionBody(s, date, ctx, opts);
  const tests = Array.isArray(s.tests) ? (s.tests as unknown[]).filter((x): x is string => typeof x === 'string') : [];
  const extras = {
    ...(tests.length ? { tests, testRound: s.testRound === 'retest' ? ('retest' as const) : ('baseline' as const) } : {}),
    ...(Object.keys(ctx.fill).length ? { coachFill: ctx.fill } : {}),
  };
  return Object.keys(extras).length ? { ...copied, app: { ...copied.app, ...extras } } : copied;
}

/** A line with a target her numbers complete ("% e1RM", a zone, a share of
 *  sprint power). */
function hasTarget(line: BlockExercise): boolean {
  const t = isObj(line.target) ? line.target : {};
  return !!e1rmOf(line) || num(t.zone) != null || pos(t.power) != null;
}

function copySessionBody(s: BlockSession, date: string, ctx: Ctx, opts: CopyOptions): BuilderSession {
  ctx.kgs.clear();
  ctx.fill = {};
  const lines = (s.exercises ?? []).map((e) => lineWithNumbers(e, date, ctx));
  (s.exercises ?? []).forEach((e, i) => {
    if (hasTarget(e) && lines[i] === e.description.trim())
      (ctx.fill.lines ??= []).push({ text: lines[i], line: { description: e.description, target: e.target } });
  });
  const own = (s.label ?? '').trim();
  const label = s.optional && own ? fill(ctx.tr('{label} (optional)'), { label: own }) : own;
  const target = num(s.coachTarget);
  const base: BuilderSession = {
    id: uid('sess'),
    dayOfWeek: Math.min(6, Math.max(0, Math.floor(s.dayOfWeek ?? 0))),
    label,
    body: notesOf(s),
    exercises: [],
    mode: modeOf(s),
    sessionType: typeof s.sessionType === 'string' ? s.sessionType : '',
    ...(target != null && target >= 1 && target <= 10 ? { coachTarget: Math.round(target) } : {}),
  };
  // A block workout (or a table her phone sizes) becomes the builder's own
  // program or table; the lines, with her numbers, are the notes above it.
  const parts = s.workout && linesLocked(s) ? programParts(s.workout, ctx) : tableParts(s.dryRun, ctx.numbers.staticSec);
  if (!parts && (s.dryRun === 'co2' || s.dryRun === 'o2')) ctx.fill.table = s.dryRun;
  if (parts) {
    const session = { ...base, body: joinText(base.body, lines.join('\n')) };
    return { ...session, ...withBuilderParts(session, parts, { author: opts.author, t: opts.t }) };
  }
  // The coach's own table or program on a session she added rides along.
  const app = s.workout && linesLocked(s) ? undefined : addedAsBuilder(s).app;
  return {
    ...base,
    exercises: (s.exercises ?? []).flatMap((e, i) =>
      lines[i] ? [{ id: uid('ex'), description: lines[i], ...runMark(e.run) }] : [],
    ),
    ...(app ? { app } : {}),
  };
}

function bulletList(title: string, lines: string[]): string {
  return lines.length ? `${title}\n${lines.map((l) => `• ${l}`).join('\n')}` : '';
}

/** The daily list, as written into each week's notes. */
function dailyText(plan: BlockPlan, tr: (s: string) => string): string {
  const daily = Array.isArray(plan.daily) ? (plan.daily as BlockSession[]) : [];
  return daily
    .map((d) => {
      const label = (d.label ?? '').trim();
      return bulletList(
        label ? fill(tr('{label}, every day:'), { label }) : tr('Every day:'),
        (d.exercises ?? []).map((e) => e.description.trim()).filter(Boolean),
      );
    })
    .filter(Boolean)
    .join('\n\n');
}

/** One block week as copied: its sessions with the date each now falls on,
 *  and what the week says (focus, intensity, notes). */
interface CopiedWeek {
  phase: FlatPhase;
  /** The day the week now starts on (its Monday, moved by the offset). */
  firstDay: string;
  info: Pick<BuilderWeek, 'focus' | 'intensity' | 'notes'>;
  sessions: { date: string; session: BuilderSession }[];
}

function copyWeekOf(w: FlatWeek, phase: FlatPhase, offset: number, ctx: Ctx, opts: CopyOptions, daily: string): CopiedWeek {
  const week: BlockWeek = w.week;
  const all = [...(week.plannedSessions ?? [])].sort(
    (a, b) => (a.dayOfWeek ?? 0) - (b.dayOfWeek ?? 0),
  );
  ctx.deload = week.flag === 'deload';
  const firstDay = addDays(week.weekStart, offset);
  const optional = all.filter((s) => isUnplaced(s) && s.optional);
  const sessions = all
    .filter((s) => !(isUnplaced(s) && s.optional))
    .map((s) => {
      const date = addDays(firstDay, s.dayOfWeek ?? 0);
      return { date, session: copySession(s, date, ctx, opts) };
    });
  const optNotes = [...new Set(optional.map(notesOf).map((n) => n.trim()).filter(Boolean))];
  const optText = joinText(
    bulletList(
      ctx.tr('Optional this week, on a day that suits you:'),
      optional.map((s) => {
        const what = (s.exercises ?? []).map((e) => lineWithNumbers(e, firstDay, ctx)).join('; ');
        return what ? `${(s.label ?? '').trim()}: ${what}` : (s.label ?? '').trim();
      }),
    ),
    optNotes.join('\n'),
  );
  return {
    phase,
    firstDay,
    info: {
      focus: typeof week.focus === 'string' ? week.focus : '',
      intensity: normIntensity(week.intensity) ?? DEFAULT_INTENSITY,
      notes: joinText(typeof week.notes === 'string' ? week.notes : '', daily, optText),
    },
    sessions,
  };
}

const dayMs = 24 * 3600 * 1000;
const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / dayMs);

/** The copied weeks laid on the calendar from `start`: a session sits in the
 *  Monday-to-Sunday week its date falls in, on its weekday. With the start on
 *  a Monday that is the block's own weeks; on another day each block week
 *  spans two calendar weeks, and a calendar week takes the focus, notes and
 *  phase of the block week that starts in it (the last one runs on). */
function onCalendar(copied: CopiedWeek[], start: string): { phase: FlatPhase; week: BuilderWeek }[] {
  const first = mondayOf(start);
  const at = (date: string) => Math.floor(daysBetween(first, date) / 7);
  const n = Math.max(0, ...copied.flatMap((c) => [at(c.firstDay), ...c.sessions.map((x) => at(x.date))])) + 1;
  const owner: (CopiedWeek | undefined)[] = new Array(n).fill(undefined);
  for (const c of copied) owner[at(c.firstDay)] = c;
  for (let i = 0; i < n; i++) owner[i] ??= owner[i - 1] ?? copied[0];
  const days: { date: string; session: BuilderSession }[][] = Array.from({ length: n }, () => []);
  for (const c of copied) for (const x of c.sessions) days[at(x.date)].push(x);
  return owner.map((c, i) => ({
    phase: c!.phase,
    week: {
      ...emptyWeek(),
      ...c!.info,
      sessions: days[i]
        .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
        .map((x) => ({ ...x.session, dayOfWeek: dowOf(x.date) })),
    },
  }));
}

/** The first week worth copying: the one today falls in, or the next one on
 *  its last day (Sunday), so a copy made at the weekend starts on Monday. */
export function firstCopyWeek(weeks: FlatWeek[], today: string): number {
  const i = weeks.findIndex((w) => !!w.week.weekStart && addDays(w.week.weekStart, 6) > today);
  return i >= 0 ? i : Math.max(0, weeks.length - 1);
}

/** A lift's name: as her phone sent it, else its test's without "3RM". */
function liftName(her: HerState | null, tests: BlockTest[], lift: string): string {
  return (
    her?.lifts.find((l) => l.id === lift)?.name ??
    tests.find((t) => derives(t).e1rm === lift)?.name.replace(/\s*3RM$/, '') ??
    lift
  );
}

/** What her numbers were when the copy was made, for the plan's description:
 *  the lifts the copy loads by %, not one an e1RM counts the body in
 *  (weighted pull-up), which no line loads. */
function numbersLine(
  her: HerState | null,
  n: HerNumbers,
  used: Set<string>,
  tests: BlockTest[],
  tr: (s: string) => string,
): string {
  const parts: string[] = [];
  // A lift's e1RM from her phone, or from a 3RM (typed by the coach).
  for (const [id, lift] of n.lifts)
    if (used.has(id)) parts.push(`${liftName(her, tests, id)} e1RM ${fmtKg(Math.round(lift.e1rm * 10) / 10)} kg`);
  if (n.lthr) parts.push(`LTHR ${Math.round(n.lthr)} bpm`);
  const sprint = n.sprintDist
    ? distText(n.sprintDist.dist, n.sprintDist.unit)
    : n.sprintSplit
      ? splitText(n.sprintSplit)
      : n.sprintAvg
        ? `${Math.round(n.sprintAvg)} W`
        : null;
  if (sprint) parts.push(fill(tr('30 s sprint {v}'), { v: sprint }));
  if (n.staticSec) parts.push(fill(tr('Dry static {v}'), { v: clock(n.staticSec) }));
  return parts.join(', ');
}

/** The block from week `fromIndex` on as a normal plan (a season of its
 *  phases), with fresh ids: a separate plan to her phone and the library. */
export function blockToBuilder(plan: BlockPlan, opts: CopyOptions): BuilderPlan {
  const numbers = opts.her ? herNumbers(opts.her, plan.tests ?? []) : NO_NUMBERS;
  const kgStep = plan.source?.kgStep;
  const ctx: Ctx = {
    numbers,
    today: opts.today,
    started: new Set(),
    used: new Set(),
    kgs: new Map(),
    step: typeof kgStep === 'number' && AUTO_STEPS.includes(kgStep) ? kgStep : DEFAULT_AUTO_STEP,
    deload: false,
    fill: {},
    names: opts.names ?? {},
    tr: opts.tr,
  };
  const daily = dailyText(plan, opts.tr);
  const copied: CopiedWeek[] = [];
  let first: FlatWeek | null = null;
  let offset = 0;
  for (const ph of flatPhases(plan)) {
    for (const w of ph.weeks) {
      if (w.index < opts.fromIndex) continue;
      if (!first) {
        first = w;
        // Any day: every session moves by the same number of days, so the
        // days between sessions stay as the block has them.
        offset = opts.startDate ? daysBetween(w.week.weekStart, opts.startDate) : 0;
      }
      copied.push(copyWeekOf(w, ph, offset, ctx, opts, daily));
    }
  }
  const startDate = first ? addDays(first.week.weekStart, offset) : opts.today;
  const phases: BuilderPhase[] = [];
  for (const { phase, week } of copied.length ? onCalendar(copied, startDate) : []) {
    const last = phases[phases.length - 1];
    if (last && last.id === `copy-${phase.index}`) last.weeks.push(week);
    else {
      const type: MesoType = MESO_TYPES.includes(phase.type as MesoType) ? (phase.type as MesoType) : 'base';
      phases.push({ id: `copy-${phase.index}`, name: phase.name, type, weeks: [week] });
    }
  }
  for (const ph of phases) ph.id = uid('phase');
  const herLine = numbersLine(opts.her, numbers, ctx.used, plan.tests ?? [], opts.tr);
  const at = opts.her?.at ? opts.her.at.slice(0, 10) : '';
  return normalizePlan({
    name: opts.name.trim(),
    coach: opts.author,
    description: joinText(
      fill(opts.tr('Copied from {name}, week {n}.'), { name: (plan.name ?? '').trim(), n: first?.number ?? '' }),
      herLine ? fill(opts.tr('Her numbers on {date}: {list}.'), { date: at, list: herLine }) : '',
    ),
    mode: 'general',
    kind: 'season',
    startDate,
    competitionDate: '',
    structure: 'weeks',
    weeks: [emptyWeek()],
    days: [emptyDay()],
    phases,
    ...(plan.tests?.length ? { tests: plan.tests as unknown as PlanTestDef[] } : {}),
  });
}

// ── Fill from her tests ──────────────────────────────────────────────────────

/** One thing "Fill from her tests" puts in, or a start weight it leaves. */
export interface FillChange {
  /** 0-based week of the plan's calendar. */
  week: number;
  date: string;
  label: string;
  what: string;
  /** A start weight the coach typed: it stays. */
  kept?: boolean;
}

/** A session with a fitness programme row that has a zone. */
function hasZones(s: BuilderSession): boolean {
  if (!s.app?.workout) return false;
  return builderParts(s).parts.some(
    (p) => p.exercise.kind === 'program' && p.exercise.items.some((it) => !!it.hr),
  );
}

/** Her numbers in the places the copy left without them (CoachFill), each
 *  only while it still reads as the copy wrote it: start weights on the "%
 *  e1RM" lifts where none is set, bpm and watts on lines and timed items,
 *  CO2 and O2 tables sized from her static. Pure; the coach saves. */
export function fillFromTests(
  plan: BuilderPlan,
  her: HerState,
  opts: { author: string; today: string; tr: (s: string) => string; t: Tr },
): { plan: BuilderPlan; changes: FillChange[] } {
  const numbers = herNumbers(her, (plan.tests ?? []) as unknown as BlockTest[]);
  const lthr = numbers.lthr ? Math.round(numbers.lthr) : null;
  const ctx: Ctx = {
    numbers,
    today: opts.today,
    started: new Set(),
    used: new Set(),
    kgs: new Map(),
    step: DEFAULT_AUTO_STEP,
    deload: false,
    fill: {},
    names: {},
    tr: opts.tr,
  };
  const changes: FillChange[] = [];
  const rows = calWeeks(plan).map((row, wi) => ({
    ...row,
    week: {
      ...row.week,
      sessions: row.week.sessions.map((session) => {
        // A row with a zone takes her threshold wherever it came from: the
        // copy, or a zone the coach picked on a session of their own.
        const zoned = hasZones(session);
        const f = session.app?.coachFill ?? (zoned ? {} : null);
        if (!f) return session;
        const date = addDays(weekMonday(plan, wi), session.dayOfWeek);
        const note = (what: string, kept = false) =>
          changes.push({ week: wi, date, label: session.label, what, ...(kept ? { kept } : {}) });
        let s = session;

        for (const l of f.lines ?? []) {
          const filled = lineWithNumbers(l.line as BlockExercise, date, ctx);
          if (filled === l.text) continue;
          const body = s.body.split('\n');
          const bi = body.indexOf(l.text);
          if (bi >= 0) {
            body[bi] = filled;
            s = { ...s, body: body.join('\n') };
            note(filled);
            continue;
          }
          const ei = s.exercises.findIndex((e) => e.description === l.text);
          if (ei >= 0) {
            s = { ...s, exercises: s.exercises.map((e, j) => (j === ei ? { ...e, description: filled } : e)) };
            note(filled);
          }
        }

        let touched = false;
        const parts = builderParts(s).parts.map((p): TemplateBlock => {
          if (p.exercise.kind !== 'program') return p;
          const items = p.exercise.items.map((it): ProgramItem => {
            let out = it;
            const lift = (f.lifts ?? []).find((x) => x.ex === it.exerciseId || (!!x.name && x.name === it.name));
            const e1rm = lift ? numbers.lifts.get(lift.ex)?.e1rm : undefined;
            if (lift && e1rm != null && it.reps != null) {
              const kg = roundKg((e1rm * lift.pct[0]) / 100);
              const pct = `${lift.pct[0]}-${lift.pct[1]}`;
              if (it.startKg == null) {
                out = { ...out, startKg: kg };
                touched = true;
                note(fill(opts.tr('{name} start {kg} kg ({pct}% e1RM)'), { name: it.name, kg: fmtKg(kg), pct }));
              } else if (it.startKg !== kg) {
                note(fill(opts.tr('{name} start {kg} kg: kept, you typed it'), { name: it.name, kg: fmtKg(it.startKg) }), true);
              }
            }
            // Her new threshold on a row with a zone, from today on: a done
            // session keeps the bpm she trained to.
            if (out.hr && lthr != null && out.hr.lthr !== lthr && date >= opts.today) {
              const hr = { ...out.hr, lthr };
              out = { ...out, hr };
              touched = true;
              note(fill(opts.tr('{name}: {bpm}'), { name: it.name, bpm: hrBpmText(hr) ?? '' }));
            }
            const item = (f.items ?? []).find((x) => x.name === it.name);
            if (item) {
              const name = segmentName(item.seg as Segment, ctx);
              if (name !== it.name) {
                out = { ...out, name };
                touched = true;
                note(name);
              }
            }
            return out;
          });
          return { ...p, exercise: { ...p.exercise, items } };
        });
        let next = parts;
        if (f.table && numbers.staticSec && !parts.some((p) => p.exercise.kind === 'dry')) {
          const dry = tableParts(f.table, numbers.staticSec);
          if (dry) {
            next = [...dry, ...parts];
            touched = true;
            note(fill(opts.tr('{table} table sized from her static {time}'), {
              table: f.table === 'co2' ? 'CO2' : 'O2',
              time: clock(numbers.staticSec),
            }));
          }
        }
        if (touched) s = { ...s, ...withBuilderParts(s, next, { author: opts.author, t: opts.t }) };
        return s;
      }),
    },
  }));
  return { plan: changes.some((c) => !c.kept) ? withCalWeeks(plan, rows) : plan, changes };
}

/** Her numbers in a line for the fill dialog: "Back squat e1RM 64.8 kg ·
 *  LTHR 166 bpm · sprint 278 W · static 3:00". */
export function herNumbersLine(plan: BuilderPlan, her: HerState, tr: (s: string) => string): string {
  return testsNumbersLine((plan.tests ?? []) as unknown as BlockTest[], her, tr);
}

/** The same line from a block's tests ("Copy to a normal plan"). */
export function testsNumbersLine(tests: BlockTest[], her: HerState, tr: (s: string) => string): string {
  const n = herNumbers(her, tests);
  return [
    ...[...n.lifts].map(([lift, l]) =>
      fill(tr('{name} e1RM {kg} kg'), { name: liftName(her, tests, lift), kg: fmtKg(Math.round(l.e1rm * 10) / 10) }),
    ),
    n.lthr ? fill(tr('LTHR {n} bpm'), { n: Math.round(n.lthr) }) : '',
    n.sprintDist
      ? fill(tr('sprint {dist} in {s} s'), { dist: distText(n.sprintDist.dist, n.sprintDist.unit), s: n.sprintDist.sec })
      : n.sprintSplit
        ? fill(tr('sprint {split}'), { split: splitText(n.sprintSplit) })
        : n.sprintAvg
          ? fill(tr('sprint {n} W'), { n: Math.round(n.sprintAvg) })
          : '',
    n.staticSec ? fill(tr('static {time}'), { time: clock(n.staticSec) }) : '',
  ]
    .filter(Boolean)
    .join(' · ');
}
