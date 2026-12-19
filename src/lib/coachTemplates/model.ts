/**
 * Coach session templates: the model, validation and the cloud wire wrapper.
 * ONE library for the phone and the coach portal (Philipp, 2026-11-18): this
 * file and its siblings listed in scripts/shared-templates.txt are copied
 * byte-identical into element08-coach (`npm run check:shared` there fails on
 * drift). Edit them here, then copy.
 *
 * THE FORMAT. A template is a reusable session:
 *   name, type (dry | pool | depth | fitness | general), target effort 1-10,
 *   notes for the athlete, what to report back (ask), and `blocks`: its PARTS,
 *   run in the order they are stored. A part is a TemplateBlock whose
 *   `exercise.kind` says what it is. Any type may hold any mix of the four
 *   kinds a coach can add:
 *     text     exercises as free text, ONE PER LINE of `text`. Each line
 *              becomes one tick-box line of the athlete's session.
 *     dry      a table the breath-hold timer runs: `rows` are the Free
 *              Session's own TrainingBlocks, the block's `reps` its rounds.
 *     breath   breathwork the timer runs in its breathing mode: `rows` read
 *              Rest = inhale, Hold = hold, Recover = exhale, the block's
 *              `reps` the breaths. Never mixed into the dry table: there a
 *              4 s breath would be announced and counted as a hold.
 *     program  a fitness programme the fitness timer runs: `items` (a name,
 *              then work seconds, OR `reps`, OR metres `m` on a machine or
 *              a run, and rest seconds), the
 *              block's `reps` its rounds, and optionally `restAfterSec`, the
 *              rest before the next part.
 *   Kinds only older templates hold. They are read, sent and inserted as
 *   before, shown read-only in the editor, and never created again:
 *     depth, pool  a target that may be relative to the athlete's PB
 *                  (TargetKind) and a rest rule
 *     fitness      one of the app's own workouts by id, plus text
 *     dry.holdTarget  hold length relative to the athlete's STA PB
 *   A reader that does not know a kind skips that block (parseExercise), so
 *   a new kind never breaks an older build; it only does not show there.
 *
 * Sending and inserting into a plan: deliver.ts and planInsert.ts turn a
 * template into plain PlannedSessions (text lines, plus the table as
 * coachRun.program, the breathwork as coachRun.breath and the programme as
 * `workout`). Nothing relative ever
 * reaches a student: PB targets of older templates are resolved per athlete
 * first (resolve.ts).
 *
 * Storage: a template lives in the coach's own `plans` row, its definition
 * wrapped as { format: 'e08template', version, template } (templateDefinition).
 * plans RLS already limits the row to its coach, and a template row is never
 * assigned, so no student can read it. Every list of plans must drop these
 * rows (isTemplateDefinition).
 *
 * Units: depth and distance in metres, times in seconds, like the rest of the
 * app. Imperial is a display concern (resolve.ts formatValue).
 */
import type { Discipline, LungVolume, SessionTag, TrainingBlock, TrainingMode } from './deps';
import { validHr, type HrTarget } from './hrTarget';
import {
  defaultDistanceM,
  distanceSec,
  isCoachExercise,
  recognizeExercise,
  takesDistance,
} from './exercises';

export const TEMPLATE_FORMAT = 'e08template';
/** 2 added the type 'general', the 'program' kind and many lines per text
 *  block. Readers do not gate on it (see parseExercise). */
export const TEMPLATE_VERSION = 2;

export type TemplateType = 'dry' | 'pool' | 'depth' | 'fitness' | 'general';
export const TEMPLATE_TYPES: TemplateType[] = ['dry', 'pool', 'depth', 'fitness', 'general'];

/** fixed: the value itself (m or s). pct: percent of the athlete's PB.
 *  minus: the athlete's PB less `value` (m or s). */
export type TargetKind = 'fixed' | 'pct' | 'minus';
export interface TemplateTarget {
  kind: TargetKind;
  value: number;
}

/** Rest between reps: none, a fixed time, or a multiple of the dive's own time
 *  (the usual depth rule, "rest 3 × dive time"). */
export type RestRule =
  | { kind: 'none' }
  | { kind: 'fixed'; sec: number }
  | { kind: 'diveTimes'; factor: number };

export type DepthDiscipline = Exclude<Discipline, 'MIX'>;
export const DEPTH_DISCIPLINES: DepthDiscipline[] = ['CWT', 'CWTB', 'CNF', 'FIM', 'VWT', 'NLT'];

export type PoolTplDiscipline = 'DYN' | 'DYNB' | 'DNF' | 'STA';
export const POOL_DISCIPLINES: PoolTplDiscipline[] = ['DYN', 'DYNB', 'DNF', 'STA'];

/** The app's own fitness workouts a template can point at. The route is what
 *  a student's app opens; the title key lives in trainingPlans. */
export type FitnessWorkoutId = 'circuit:body-core' | 'hiit:hiit' | 'hiit:apnea';
export const FITNESS_WORKOUTS: {
  id: FitnessWorkoutId;
  route: string;
  titleKey: 'courses.circuit.title' | 'courses.hiit.title' | 'courses.apneaHiit.title';
}[] = [
  {
    id: 'circuit:body-core',
    route: '/training/circuit?lesson=body-core',
    titleKey: 'courses.circuit.title',
  },
  { id: 'hiit:hiit', route: '/training/hiit-workout?pool=hiit', titleKey: 'courses.hiit.title' },
  {
    id: 'hiit:apnea',
    route: '/training/hiit-workout?pool=apnea',
    titleKey: 'courses.apneaHiit.title',
  },
];

/** One exercise of a fitness programme: work on the clock, a number of
 *  repetitions the athlete ticks off, or a distance, then rest. */
export interface ProgramItem {
  name: string;
  /** Work seconds. Kept but not used while `reps` or `m` is set, so
   *  switching an exercise back to time finds its old value. */
  workSec: number;
  /** Set = done for this many repetitions instead of on the clock. */
  reps?: number;
  /** Top of a rep range when `reps` is its bottom ("8-12"): the app's player
   *  counts up to it, as in its own routines (SetsItem.repsHigh). */
  repsHigh?: number;
  /** Set = done over this many metres instead of on the clock: a row erg,
   *  bike erg, ski erg or run (exercises.ts takesDistance). Never together
   *  with `reps`; a reader that finds both keeps the reps. Builds before it
   *  read such an exercise as a timed one. */
  m?: number;
  /** 0 = straight into the next exercise. */
  restSec: number;
  /** An exercise from the app's list (exercises.ts): the athlete sees its
   *  name in their language and its clip. Absent = the coach's own name. */
  exerciseId?: string;
  /** Kg for an exercise done for reps, the first time the athlete does it;
   *  after that her logbook says. Absent = she picks. */
  startKg?: number;
  /** "↑ auto": the weight goes up by this many kg after a session whose
   *  heaviest set reached the top of the reps, else stays (Philipp picked
   *  per exercise, option B of docs/mockups/auto-weights-options.html,
   *  2026-11-29). Absent = her last weight, as the player always did. */
  autoStep?: number;
  /** Done on each side (a Copenhagen plank, a split squat): a hold runs its
   *  clock once per side with a switch between (the player's SetsItem
   *  perSide), reps read "per side". */
  perSide?: boolean;
  /** A heart-rate zone to hold, on an exercise on the clock (hrTarget.ts):
   *  her phone shows it on its cardio screen. Kept on reps or a distance, not
   *  sent there. */
  hr?: HrTarget;
}

/** The zone a row sends: only an exercise on the clock has one. */
export function sentHr(it: Pick<ProgramItem, 'hr' | 'reps' | 'm'>): HrTarget | undefined {
  return it.hr && it.reps == null && it.m == null ? it.hr : undefined;
}

/** The rest between two programme sets (different exercises) when the
 *  coach typed none: 3 min "for now" (Philipp, 2026-11-30). Unset used to
 *  mean none, and an athlete went from one exercise straight into the next. */
export const DEFAULT_REST_BETWEEN_SEC = 180;

/** The rest after a programme set's last round, before the next set: what
 *  the coach typed (0 = none), else DEFAULT_REST_BETWEEN_SEC. */
export function programRestAfter(ex: { restAfterSec?: number }): number {
  return ex.restAfterSec ?? DEFAULT_REST_BETWEEN_SEC;
}

/** The steps a coach can pick for "↑ auto" (microplates and dumbbells
 *  need the small ones). */
export const AUTO_STEPS = [1, 1.25, 2, 2.5];
export const DEFAULT_AUTO_STEP = 2.5;
export const MAX_START_KG = 500;

const autoStepOf = (v: unknown): number | null =>
  typeof v === 'number' && AUTO_STEPS.includes(v) ? v : null;
const startKgOf = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= MAX_START_KG
    ? Math.round(v * 100) / 100
    : null;

/** A reps exercise's start weight and "↑ auto", as stored: only what is
 *  valid, and nothing on an exercise on the clock (it carries no weight). */
export function liftFields(it: {
  reps?: number | null;
  measure?: string;
  startKg?: unknown;
  autoStep?: unknown;
}): Pick<ProgramItem, 'startKg' | 'autoStep'> {
  const byReps = it.measure != null ? it.measure === 'reps' : it.reps != null;
  if (!byReps) return {};
  const kg = startKgOf(it.startKg);
  const step = autoStepOf(it.autoStep);
  return { ...(kg != null ? { startKg: kg } : {}), ...(step != null ? { autoStep: step } : {}) };
}

/** The step a programme card shows: its first "↑ auto" exercise's, else the
 *  default, which a chip switched on takes. */
export function programStep(blocks: TemplateBlock[]): number {
  for (const b of blocks)
    if (b.exercise.kind === 'program')
      for (const it of b.exercise.items) if (it.autoStep != null) return it.autoStep;
  return DEFAULT_AUTO_STEP;
}

/** Every "↑ auto" exercise of a programme card on a new step. */
export function withProgramStep(blocks: TemplateBlock[], step: number): TemplateBlock[] {
  return blocks.map((b) =>
    b.exercise.kind === 'program'
      ? {
          ...b,
          exercise: {
            ...b.exercise,
            items: b.exercise.items.map((it) =>
              it.autoStep != null ? { ...it, autoStep: step } : it,
            ),
          },
        }
      : b,
  );
}

/** The exercise with "↑ auto" on (at the card's step) or off. */
export function withAuto(it: ProgramItem, on: boolean, step: number): ProgramItem {
  const { autoStep: _old, ...rest } = it;
  void _old;
  return on ? { ...rest, autoStep: step } : rest;
}

/** The exercise with this start weight; null or 0 takes it off. */
export function withStartKg(it: ProgramItem, kg: number | null): ProgramItem {
  const { startKg: _old, ...rest } = it;
  void _old;
  const v = startKgOf(kg);
  return v != null ? { ...rest, startKg: v } : rest;
}

/** "10", or a range "8-12". */
export function repsText(it: Pick<ProgramItem, 'reps' | 'repsHigh'>): string {
  return it.repsHigh != null && it.reps != null && it.repsHigh > it.reps
    ? `${it.reps}-${it.repsHigh}`
    : String(it.reps ?? '');
}

/** What a programme exercise is done for. */
export type ProgramMeasure = 'time' | 'reps' | 'distance';

export function programMeasure(it: Pick<ProgramItem, 'reps' | 'm'>): ProgramMeasure {
  if (it.reps != null) return 'reps';
  return it.m != null ? 'distance' : 'time';
}

/** The exercise after a tap on its unit (option A of
 *  docs/mockups/coach-distance-options.html, Philipp 2026-11-28): time,
 *  reps, then a distance on a machine or a run, then time again. Its time is
 *  kept for the way back; new reps are 10, a new distance the machine's
 *  usual piece. */
export function nextProgramMeasure(it: ProgramItem): ProgramItem {
  const { reps: _reps, repsHigh: _high, m: _m, ...rest } = it;
  void _reps;
  void _high;
  void _m;
  const timed = { ...rest, workSec: rest.workSec > 0 ? rest.workSec : 30 };
  switch (programMeasure(it)) {
    case 'time':
      return { ...rest, reps: 10 };
    case 'reps':
      return takesDistance(it.exerciseId) ? { ...rest, m: defaultDistanceM(it.exerciseId) } : timed;
    case 'distance':
      return timed;
  }
}

/** A programme exercise renamed: the app's exercise while the name is one of
 *  that exercise's names (`names` gives them in every language the editor
 *  has), else the coach's own. What it is done for stays: a typo fixed in
 *  "Row erg" must not throw its 500 m away. */
export function renamedProgramItem(
  it: ProgramItem,
  name: string,
  names: (id: string) => readonly string[],
): ProgramItem {
  const { exerciseId: _was, ...rest } = it;
  void _was;
  const id = recognizeExercise(name, names);
  return id ? { ...rest, name, exerciseId: id } : { ...rest, name };
}

/** Dry rows are the Free Session's own TrainingBlocks, so a dry part is a
 *  table the timer can run. `holdTarget` (older templates only) replaces the
 *  length of every timed Hold row with the athlete's resolved STA value. */
export type TemplateExercise =
  | { kind: 'depth'; discipline: DepthDiscipline; target: TemplateTarget; rest: RestRule }
  | { kind: 'pool'; discipline: PoolTplDiscipline; target: TemplateTarget; rest: RestRule }
  | {
      kind: 'dry';
      rows: TrainingBlock[];
      holdTarget: TemplateTarget | null;
      /** The lung volume the coach asks for (option A of the app repo's
       *  docs/mockups/coach-lung-volume-options.html, Philipp 2026-12-19):
       *  one per set, the set's TrainingGroup.lungVol. */
      lungVol: LungVolume | null;
      /** A partial inhale on full lungs (80 = about 80 % of a full breath,
       *  50 = half lungs), the logbook's "FL 80%". Only with lungVol 'FL'
       *  (lungFillOf); an app that does not know it reads full lungs. */
      lungFillPct?: number;
    }
  | { kind: 'breath'; rows: TrainingBlock[] }
  | {
      kind: 'program';
      items: ProgramItem[];
      /** Rest after the last round, before whatever part comes next; 0 =
       *  none, absent = programRestAfter's default. */
      restAfterSec?: number;
    }
  | { kind: 'fitness'; workout: FitnessWorkoutId | null; text: string }
  | { kind: 'text'; text: string };

export type DryExercise = Extract<TemplateExercise, { kind: 'dry' }>;

/** The inhale levels a coach picks below a full breath; 50 is half lungs. */
export const LUNG_FILLS = [90, 80, 70, 60, 50] as const;

/** The inhale level of a partial inhale, or null: one only exists on full
 *  lungs, and 100 or more is a full breath. */
export function lungFillOf(lungVol: unknown, pct: unknown): number | null {
  if (lungVol !== 'FL' || typeof pct !== 'number' || !Number.isFinite(pct)) return null;
  const p = Math.round(pct);
  return p >= 1 && p <= 99 ? p : null;
}

/** A table set at another lung volume. `pct` is the inhale level on full
 *  lungs (null = a full breath); any other volume drops it. */
export function withLung(
  ex: DryExercise,
  lungVol: LungVolume | null,
  pct: number | null = null,
): DryExercise {
  const { lungFillPct: _was, ...rest } = ex;
  void _was;
  const fill = lungFillOf(lungVol, pct);
  return { ...rest, lungVol, ...(fill != null ? { lungFillPct: fill } : {}) };
}

/** The lung volume as the athlete reads it: "FRC", "RV", "FL", "FL 80%".
 *  The same in every language, like the logbook's. Null for none. */
export function lungLabel(lungVol: LungVolume | null | undefined, pct?: unknown): string | null {
  if (!lungVol) return null;
  const fill = lungFillOf(lungVol, pct);
  return fill != null ? `FL ${fill}%` : lungVol;
}

/** The kinds a coach adds in the editor. */
export type PartKind = 'text' | 'dry' | 'breath' | 'program';
export const PART_KINDS: PartKind[] = ['text', 'dry', 'breath', 'program'];

/** The kinds that give the athlete a start button and a timer. */
export type TimerKind = Exclude<PartKind, 'text'>;
export const TIMER_KINDS: TimerKind[] = ['dry', 'breath', 'program'];

export const isTimerKind = (kind: string): kind is TimerKind =>
  (TIMER_KINDS as string[]).includes(kind);

/** True for a part only older templates hold: read-only in the editor. */
export function isLegacyExercise(ex: TemplateExercise): boolean {
  return ex.kind === 'depth' || ex.kind === 'pool' || ex.kind === 'fitness';
}

/** The exercises of a text part, one per line, blanks dropped. */
export function textLines(text: string): string[] {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
}

export interface TemplateBlock {
  id: string;
  /** A heading older templates gave a block ("Warm-up"). New parts have none. */
  name: string;
  /** Rounds of a table or programme; repetitions of an older exercise. A
   *  text part is always 1. */
  reps: number;
  exercise: TemplateExercise;
}

/** No longer shown or sent (Philipp, 2026-11-18: the app always asks for
 *  effort and always has a notes field). Still written, with its defaults,
 *  because builds before that read it. */
export interface TemplateAsk {
  effort: boolean;
  eq: boolean;
  notes: boolean;
}

export interface CoachTemplate {
  id: string;
  name: string;
  type: TemplateType;
  blocks: TemplateBlock[];
  /** Target effort 1-10, or null for none. Becomes PlannedSession.coachTarget. */
  effort: number | null;
  ask: TemplateAsk;
  /** Notes for the student. */
  notes: string;
  /** Dry only: how the timer runs the table. */
  trainingMode?: TrainingMode;
  sessionTag?: SessionTag | null;
  /** The session subtype the portal's plan builder shows (a session type id).
   *  Set there; the phone keeps it and passes it on to the session. */
  sessionType?: string;
  /** How many times the coach has sent it. */
  useCount: number;
  createdAt: string;
  updatedAt: string;
}

export const MAX_REPS = 50;
/** Breaths in one breathwork set: a 10 s breath for 10 minutes is 60 of them,
 *  and the training file holds up to 99 rounds. */
export const MAX_BREATHS = 99;
/** A breath or a hold between two breaths, in seconds. */
export const MAX_BREATH_SEC = 600;
export const MAX_BLOCKS = 20;
export const MAX_PCT = 150;
export const MAX_NAME = 80;
export const MAX_TEXT = 500;
/** A text part: several exercises, one per line. */
export const MAX_PART_TEXT = 2000;
export const MAX_ITEMS = 20;
export const MAX_ITEM_SEC = 3600;
export const MAX_ITEM_REPS = 999;
/** 100 km, the workout builder's own top. */
export const MAX_ITEM_M = 100000;

let seq = 0;
/** Client-side id. Templates are created offline too, so the id cannot wait
 *  for the server. */
export function newId(prefix: string, now = Date.now()): string {
  seq += 1;
  return `${prefix}-${now.toString(36)}-${seq.toString(36)}${Math.floor(Math.random() * 1296)
    .toString(36)
    .padStart(2, '0')}`;
}

export const DEFAULT_ASK: TemplateAsk = { effort: true, eq: false, notes: true };

/** What "+ Exercise", "+ Dry table", "+ Breathwork" and "+ Fitness" add. */
const inhale = (seconds: number): TrainingBlock => ({ type: 'Rest', seconds });
const hold = (seconds: number): TrainingBlock => ({ type: 'Hold', seconds });
const exhale = (seconds: number): TrainingBlock => ({ type: 'Recover', seconds });

/** The rows a breath is made of, and what each is called there. */
export const BREATH_ROWS = { Rest: 'Inhale', Hold: 'Hold', Recover: 'Exhale' } as const;
export type BreathRow = keyof typeof BREATH_ROWS;

export const isBreathRow = (r: TrainingBlock): boolean => r.type in BREATH_ROWS;

/** Ready patterns a coach can start from, about five minutes each. `id` is
 *  the editors' name for it; its seconds ("4-8") are read off the rows. */
export type BreathPatternId = 'calm' | 'even' | '478' | 'box' | 'triangle';
export const BREATH_PATTERNS: { id: BreathPatternId; reps: number; rows: TrainingBlock[] }[] = [
  { id: 'calm', reps: 25, rows: [inhale(4), exhale(8)] },
  { id: 'even', reps: 30, rows: [inhale(5), exhale(5)] },
  { id: '478', reps: 16, rows: [inhale(4), hold(7), exhale(8)] },
  { id: 'box', reps: 15, rows: [inhale(5), hold(5), exhale(5), hold(5)] },
  { id: 'triangle', reps: 17, rows: [inhale(6), exhale(6), hold(6)] },
];

/** "4-7-8": a breath's seconds, as divers write a pattern. */
export const breathSeconds = (rows: TrainingBlock[]): string =>
  rows.map((r) => r.seconds).join('-');

/** The pattern a set's rows are, whatever its number of breaths. */
export function breathPatternOf(rows: TrainingBlock[]): BreathPatternId | null {
  const key = (rs: TrainingBlock[]) => rs.map((r) => `${r.type}${r.seconds}`).join();
  return BREATH_PATTERNS.find((p) => key(p.rows) === key(rows))?.id ?? null;
}

/** A breathwork set on a pattern, for as long as the set ran before. */
export function withBreathPattern(b: TemplateBlock, id: BreathPatternId): TemplateBlock {
  const p = BREATH_PATTERNS.find((x) => x.id === id);
  if (!p || b.exercise.kind !== 'breath') return b;
  const rows = p.rows.map((r) => ({ ...r }));
  return withBreathTime(
    { ...b, exercise: { kind: 'breath', rows } },
    timerSeconds([b]).sec || p.reps * rowsSec(rows),
  );
}

/** A breathwork set with as many whole breaths as fit `sec` best. */
export function withBreathTime(b: TemplateBlock, sec: number): TemplateBlock {
  if (b.exercise.kind !== 'breath') return b;
  const one = rowsSec(b.exercise.rows);
  if (one <= 0) return b;
  return { ...b, reps: Math.max(1, Math.min(MAX_BREATHS, Math.round(sec / one))) };
}

const rowsSec = (rows: TrainingBlock[]): number =>
  rows.reduce((n, r) => n + Math.max(0, r.seconds), 0);

/** The most rounds a part can have. */
export const maxRounds = (ex: TemplateExercise): number =>
  ex.kind === 'breath' ? MAX_BREATHS : MAX_REPS;

export function defaultPart(kind: PartKind): TemplateExercise {
  switch (kind) {
    case 'text':
      return { kind: 'text', text: '' };
    case 'dry':
      return {
        kind: 'dry',
        rows: [
          { type: 'Rest', seconds: 90 },
          { type: 'Hold', seconds: 120 },
        ],
        holdTarget: null,
        lungVol: null,
      };
    case 'breath':
      return { kind: 'breath', rows: BREATH_PATTERNS[0].rows.map((r) => ({ ...r })) };
    case 'program':
      return { kind: 'program', items: [{ name: '', workSec: 45, restSec: 15 }] };
  }
}

export function newPart(kind: PartKind): TemplateBlock {
  const reps = kind === 'text' ? 1 : kind === 'breath' ? BREATH_PATTERNS[0].reps : 3;
  return { id: newId('b'), name: '', reps, exercise: defaultPart(kind) };
}

/** A new template: one empty Exercises part, since most templates are text
 *  only. The type is a label (it sets the session's mode); parts are free. */
export function blankTemplate(
  type: TemplateType,
  name = '',
  now = new Date().toISOString(),
): CoachTemplate {
  return {
    id: newId('tpl'),
    name,
    type,
    blocks: [newPart('text')],
    effort: null,
    ask: { ...DEFAULT_ASK },
    notes: '',
    useCount: 0,
    createdAt: now,
    updatedAt: now,
  };
}

/** A copy with fresh ids that has never been sent. */
export function duplicateTemplate(
  t: CoachTemplate,
  name: string,
  now = new Date().toISOString(),
): CoachTemplate {
  return {
    ...t,
    id: newId('tpl'),
    name,
    blocks: t.blocks.map((b) => ({ ...b, id: newId('b') })),
    useCount: 0,
    createdAt: now,
    updatedAt: now,
  };
}

/** True when any target depends on the athlete's PB. Drives the "relative to
 *  PB" tag and the per-athlete preview. */
export function usesPB(t: CoachTemplate): boolean {
  return t.blocks.some((b) => {
    const tg = blockTarget(b.exercise);
    return !!tg && tg.kind !== 'fixed';
  });
}

/** The target an exercise carries, if any. */
export function blockTarget(ex: TemplateExercise): TemplateTarget | null {
  if (ex.kind === 'depth' || ex.kind === 'pool') return ex.target;
  if (ex.kind === 'dry') return ex.holdTarget;
  return null;
}

// ─── Validation ─────────────────────────────────────────────────────────────

export type TemplateIssueCode =
  | 'name'
  | 'noBlocks'
  | 'tooManyBlocks'
  | 'reps'
  | 'items'
  | 'target'
  | 'rest'
  | 'dryRows'
  | 'text'
  | 'effort';

export interface TemplateIssue {
  code: TemplateIssueCode;
  blockId?: string;
}

function targetOk(t: TemplateTarget | null | undefined): boolean {
  if (!t || !Number.isFinite(t.value)) return false;
  if (t.kind === 'fixed') return t.value > 0;
  if (t.kind === 'pct') return t.value > 0 && t.value <= MAX_PCT;
  if (t.kind === 'minus') return t.value >= 0;
  return false;
}

function restOk(r: RestRule): boolean {
  if (r.kind === 'none') return true;
  if (r.kind === 'fixed') return Number.isFinite(r.sec) && r.sec > 0 && r.sec <= 3600;
  if (r.kind === 'diveTimes') return Number.isFinite(r.factor) && r.factor > 0 && r.factor <= 20;
  return false;
}

/** Everything that stops a template from being saved, in display order. An
 *  empty list means it is valid. */
export function validateTemplate(t: CoachTemplate): TemplateIssue[] {
  const out: TemplateIssue[] = [];
  if (!t.name.trim()) out.push({ code: 'name' });
  if (t.blocks.length === 0) out.push({ code: 'noBlocks' });
  if (t.blocks.length > MAX_BLOCKS) out.push({ code: 'tooManyBlocks' });
  if (t.effort != null && !(Number.isInteger(t.effort) && t.effort >= 1 && t.effort <= 10)) {
    out.push({ code: 'effort' });
  }
  for (const b of t.blocks) {
    const ex = b.exercise;
    if (!(Number.isInteger(b.reps) && b.reps >= 1 && b.reps <= maxRounds(ex))) {
      out.push({ code: 'reps', blockId: b.id });
    }
    switch (ex.kind) {
      case 'depth':
        if (!DEPTH_DISCIPLINES.includes(ex.discipline) || !targetOk(ex.target)) {
          out.push({ code: 'target', blockId: b.id });
        }
        if (!restOk(ex.rest)) out.push({ code: 'rest', blockId: b.id });
        break;
      case 'pool':
        if (!POOL_DISCIPLINES.includes(ex.discipline) || !targetOk(ex.target)) {
          out.push({ code: 'target', blockId: b.id });
        }
        if (!restOk(ex.rest)) out.push({ code: 'rest', blockId: b.id });
        break;
      case 'dry':
        if (
          ex.rows.length === 0 ||
          ex.rows.some((r) => !Number.isFinite(r.seconds) || r.seconds < 0 || r.seconds > 3600) ||
          !ex.rows.some((r) => r.seconds > 0 || r.endMode === 'signal')
        ) {
          out.push({ code: 'dryRows', blockId: b.id });
        }
        if (ex.holdTarget && !targetOk(ex.holdTarget)) {
          out.push({ code: 'target', blockId: b.id });
        }
        break;
      case 'breath':
        if (
          ex.rows.length === 0 ||
          ex.rows.some((r) => !isBreathRow(r) || !(r.seconds >= 1 && r.seconds <= MAX_BREATH_SEC))
        ) {
          out.push({ code: 'dryRows', blockId: b.id });
        }
        break;
      case 'program':
        if (
          ex.items.length === 0 ||
          ex.items.length > MAX_ITEMS ||
          ex.items.some(
            (it) =>
              !it.name.trim() ||
              (it.reps != null
                ? !(Number.isInteger(it.reps) && it.reps >= 1 && it.reps <= MAX_ITEM_REPS) ||
                  (it.repsHigh != null &&
                    !(
                      Number.isInteger(it.repsHigh) &&
                      it.repsHigh > it.reps &&
                      it.repsHigh <= MAX_ITEM_REPS
                    ))
                : it.m != null
                  ? !(Number.isInteger(it.m) && it.m >= 1 && it.m <= MAX_ITEM_M)
                  : !(
                      Number.isFinite(it.workSec) &&
                      it.workSec > 0 &&
                      it.workSec <= MAX_ITEM_SEC
                    )) ||
              !(Number.isFinite(it.restSec) && it.restSec >= 0 && it.restSec <= MAX_ITEM_SEC),
          )
        ) {
          out.push({ code: 'items', blockId: b.id });
        }
        break;
      case 'fitness':
        if (!ex.workout && !ex.text.trim()) out.push({ code: 'text', blockId: b.id });
        break;
      case 'text':
        if (!ex.text.trim()) out.push({ code: 'text', blockId: b.id });
        break;
    }
  }
  return out;
}

// ─── Cloud wire wrapper + defensive parsing ─────────────────────────────────

export interface TemplateDefinition {
  format: typeof TEMPLATE_FORMAT;
  version: number;
  template: CoachTemplate;
}

export function templateDefinition(t: CoachTemplate): TemplateDefinition {
  return { format: TEMPLATE_FORMAT, version: TEMPLATE_VERSION, template: t };
}

/** True for a plans.definition that holds a template, not a plan. The ONE
 *  test every plan list uses to drop template rows. */
export function isTemplateDefinition(def: unknown): boolean {
  return (
    !!def &&
    typeof def === 'object' &&
    !Array.isArray(def) &&
    (def as { format?: unknown }).format === TEMPLATE_FORMAT
  );
}

const num = (v: unknown, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback;
const str = (v: unknown, max = MAX_TEXT): string => (typeof v === 'string' ? v.slice(0, max) : '');

function parseTarget(v: unknown): TemplateTarget | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const kind = o.kind === 'fixed' || o.kind === 'pct' || o.kind === 'minus' ? o.kind : null;
  if (!kind) return null;
  return { kind, value: num(o.value, 0) };
}

function parseRest(v: unknown): RestRule {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  if (o.kind === 'fixed') return { kind: 'fixed', sec: num(o.sec, 0) };
  if (o.kind === 'diveTimes') return { kind: 'diveTimes', factor: num(o.factor, 0) };
  return { kind: 'none' };
}

const ROW_TYPES = ['Rest', 'Hold', 'Recover', 'Attempt', 'Swim'];

function parseRows(v: unknown): TrainingBlock[] {
  if (!Array.isArray(v)) return [];
  const out: TrainingBlock[] = [];
  for (const r of v) {
    if (!r || typeof r !== 'object') continue;
    const o = r as Record<string, unknown>;
    if (!ROW_TYPES.includes(o.type as string)) continue;
    // Keep every TrainingBlock field the timer knows (label, cues, stepSec,
    // endMode...); only the two required ones are coerced.
    out.push({
      ...(o as unknown as TrainingBlock),
      seconds: Math.max(0, Math.round(num(o.seconds, 0))),
    });
  }
  return out;
}

function parseExercise(v: unknown): TemplateExercise | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  switch (o.kind) {
    case 'depth': {
      const target = parseTarget(o.target);
      const d = o.discipline as DepthDiscipline;
      if (!target || !DEPTH_DISCIPLINES.includes(d)) return null;
      return { kind: 'depth', discipline: d, target, rest: parseRest(o.rest) };
    }
    case 'pool': {
      const target = parseTarget(o.target);
      const d = o.discipline as PoolTplDiscipline;
      if (!target || !POOL_DISCIPLINES.includes(d)) return null;
      return { kind: 'pool', discipline: d, target, rest: parseRest(o.rest) };
    }
    case 'dry': {
      const lungVol =
        o.lungVol === 'FL' || o.lungVol === 'FRC' || o.lungVol === 'RV' ? o.lungVol : null;
      const fill = lungFillOf(lungVol, o.lungFillPct);
      return {
        kind: 'dry',
        rows: parseRows(o.rows),
        holdTarget: parseTarget(o.holdTarget),
        lungVol,
        ...(fill != null ? { lungFillPct: fill } : {}),
      };
    }
    case 'breath':
      return { kind: 'breath', rows: parseRows(o.rows).filter(isBreathRow) };
    case 'fitness': {
      const w = FITNESS_WORKOUTS.find((x) => x.id === o.workout)?.id ?? null;
      return { kind: 'fitness', workout: w, text: str(o.text) };
    }
    case 'program': {
      const items: ProgramItem[] = [];
      for (const it of Array.isArray(o.items) ? o.items : []) {
        if (!it || typeof it !== 'object') continue;
        const io = it as Record<string, unknown>;
        const reps =
          typeof io.reps === 'number' && Number.isFinite(io.reps)
            ? Math.max(0, Math.min(MAX_ITEM_REPS, Math.round(io.reps)))
            : null;
        const high =
          reps != null && typeof io.repsHigh === 'number' && Number.isFinite(io.repsHigh)
            ? Math.min(MAX_ITEM_REPS, Math.round(io.repsHigh))
            : null;
        const m =
          reps == null && typeof io.m === 'number' && Number.isFinite(io.m)
            ? Math.max(0, Math.min(MAX_ITEM_M, Math.round(io.m)))
            : null;
        items.push({
          name: str(io.name, MAX_NAME),
          workSec: Math.max(0, Math.round(num(io.workSec, 0))),
          restSec: Math.max(0, Math.round(num(io.restSec, 0))),
          ...(reps != null ? { reps } : {}),
          ...(reps != null && high != null && high > reps ? { repsHigh: high } : {}),
          ...(m != null ? { m } : {}),
          ...(isCoachExercise(str(io.exerciseId)) ? { exerciseId: str(io.exerciseId) } : {}),
          ...liftFields({ reps, startKg: io.startKg, autoStep: io.autoStep }),
          ...(io.perSide === true ? { perSide: true } : {}),
          ...(validHr(io.hr) ? { hr: validHr(io.hr) } : {}),
        });
      }
      // 0 is kept: it is the coach's "no rest", not the default.
      const after =
        typeof o.restAfterSec === 'number' && Number.isFinite(o.restAfterSec)
          ? Math.max(0, Math.min(MAX_ITEM_SEC, Math.round(o.restAfterSec)))
          : null;
      return {
        kind: 'program',
        items: items.slice(0, MAX_ITEMS),
        ...(after != null ? { restAfterSec: after } : {}),
      };
    }
    case 'text':
      return { kind: 'text', text: str(o.text, MAX_PART_TEXT) };
    default:
      // A kind this build does not know: the block is skipped, the rest of
      // the template still reads.
      return null;
  }
}

/** Parse a template from untrusted JSON (a cloud row, the local cache).
 *  Returns null when it is not a template at all; repairs what it can. */
export function parseTemplate(v: unknown): CoachTemplate | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const type = TEMPLATE_TYPES.includes(o.type as TemplateType) ? (o.type as TemplateType) : null;
  const id = typeof o.id === 'string' && o.id ? o.id : null;
  if (!type || !id) return null;
  const blocks: TemplateBlock[] = [];
  if (Array.isArray(o.blocks)) {
    for (const b of o.blocks) {
      if (!b || typeof b !== 'object') continue;
      const bo = b as Record<string, unknown>;
      let exercise = parseExercise(bo.exercise);
      if (!exercise) continue;
      // A breathing table saved as a template before there was a breathwork
      // part: a dry table of a template in breathing mode.
      if (exercise.kind === 'dry' && o.trainingMode === 'breathwork') {
        exercise = { kind: 'breath', rows: exercise.rows.filter(isBreathRow) };
      }
      blocks.push({
        id: typeof bo.id === 'string' && bo.id ? bo.id : newId('b'),
        name: str(bo.name, MAX_NAME),
        reps: Math.max(1, Math.min(maxRounds(exercise), Math.round(num(bo.reps, 1)))),
        exercise,
      });
    }
  }
  const ask = (o.ask && typeof o.ask === 'object' ? o.ask : {}) as Record<string, unknown>;
  const effort = num(o.effort, NaN);
  const now = new Date().toISOString();
  return {
    id,
    name: str(o.name, MAX_NAME),
    type,
    blocks,
    effort: Number.isFinite(effort) && effort >= 1 && effort <= 10 ? Math.round(effort) : null,
    ask: {
      effort: ask.effort !== false,
      eq: ask.eq === true,
      notes: ask.notes !== false,
    },
    notes: str(o.notes, 2000),
    // Not 'breathwork': its tables are breath parts now, and a dry table
    // added beside them must run as a table.
    ...(o.trainingMode === 'static' || o.trainingMode === 'device'
      ? { trainingMode: o.trainingMode }
      : {}),
    ...(typeof o.sessionTag === 'string' ? { sessionTag: o.sessionTag as SessionTag } : {}),
    ...(typeof o.sessionType === 'string' && o.sessionType.trim()
      ? { sessionType: o.sessionType.trim().slice(0, MAX_NAME) }
      : {}),
    useCount: Math.max(0, Math.round(num(o.useCount, 0))),
    createdAt: typeof o.createdAt === 'string' ? o.createdAt : now,
    updatedAt: typeof o.updatedAt === 'string' ? o.updatedAt : now,
  };
}

/** The template inside a plans.definition, or null when the row is a plan. */
export function templateFromDefinition(def: unknown): CoachTemplate | null {
  if (!isTemplateDefinition(def)) return null;
  return parseTemplate((def as { template?: unknown }).template);
}

/** Library search + type filter. Matches the name, the notes and the block
 *  names, case-insensitively. */
export function filterTemplates(
  list: CoachTemplate[],
  query: string,
  type: TemplateType | 'all',
): CoachTemplate[] {
  const q = query.trim().toLowerCase();
  return list.filter((t) => {
    if (type !== 'all' && t.type !== type) return false;
    if (!q) return true;
    return (
      t.name.toLowerCase().includes(q) ||
      t.notes.toLowerCase().includes(q) ||
      t.blocks.some(
        (b) =>
          b.name.toLowerCase().includes(q) ||
          (b.exercise.kind === 'text' && b.exercise.text.toLowerCase().includes(q)) ||
          (b.exercise.kind === 'program' &&
            b.exercise.items.some((it) => it.name.toLowerCase().includes(q))),
      )
    );
  });
}

/** Most used first, then most recently edited. */
export function sortTemplates(list: CoachTemplate[]): CoachTemplate[] {
  return [...list].sort(
    (a, b) => b.useCount - a.useCount || b.updatedAt.localeCompare(a.updatedAt),
  );
}

// ─── Parts as the editors show them ─────────────────────────────────────────

/**
 * The parts as cards (Philipp picked this layout, 2026-11-19, mockup
 * docs/mockups/session-parts-2a-vs-2b.html, option 2A). All dry tables of a
 * session run as ONE timer, one after the other, and so do all its
 * breathwork and all fitness programmes, wherever they sit in `blocks`. So
 * the editors show ONE card per timer, holding its blocks as sets, and every
 * other block as its own card. A timer card sits where its first block is.
 * Nothing about the stored format changes.
 */
export interface PartGroup {
  kind: PartKind | 'legacy';
  /** Its kind for a timer card, else the block's id. */
  id: string;
  blocks: TemplateBlock[];
}

export function groupParts(blocks: TemplateBlock[]): PartGroup[] {
  const out: PartGroup[] = [];
  const timers: Partial<Record<TimerKind, PartGroup>> = {};
  for (const b of blocks) {
    const k = b.exercise.kind;
    if (isTimerKind(k)) {
      const have = timers[k];
      if (have) have.blocks.push(b);
      else {
        const g: PartGroup = { kind: k, id: k, blocks: [b] };
        timers[k] = g;
        out.push(g);
      }
    } else {
      out.push({ kind: k === 'text' ? 'text' : 'legacy', id: b.id, blocks: [b] });
    }
  }
  return out;
}

/** The blocks of the cards, in card order: a timer card's sets end up next
 *  to each other. A timer card with no sets left is gone. */
export function ungroupParts(groups: PartGroup[]): TemplateBlock[] {
  return groups.flatMap((g) => g.blocks);
}

/** True when the parts hold a dry table (breathwork, a programme) already: the
 *  editors then offer "+ Set" inside its card instead of a second card. */
export function hasTimer(blocks: TemplateBlock[], kind: TimerKind): boolean {
  return blocks.some((b) => b.exercise.kind === kind);
}

/** Seconds a set of repetitions is counted as when estimating a programme
 *  (the fitness player's own figure, lib/fitness/model estimateSec). */
const REPS_SET_SEC = 40;

/** How long a timer card runs, for its header. A dry table is exact unless a
 *  row is open-ended or progressive; a programme with exercises for reps is
 *  an estimate. */
export function timerSeconds(blocks: TemplateBlock[]): { sec: number; approx: boolean } {
  let sec = 0;
  let approx = false;
  blocks.forEach((b, bi) => {
    const ex = b.exercise;
    const rounds = Math.max(1, b.reps);
    if (ex.kind === 'dry' || ex.kind === 'breath') {
      for (const r of ex.rows) {
        if (r.endMode === 'signal' || r.endMode === 'signalPlus' || r.stepSec) approx = true;
        sec += rounds * Math.max(0, r.seconds);
      }
    } else if (ex.kind === 'program') {
      const round = ex.items.reduce((n, it, i) => {
        if (it.reps != null || it.m != null) approx = true;
        const work =
          it.reps != null
            ? REPS_SET_SEC
            : it.m != null
              ? distanceSec(it.exerciseId, it.m)
              : it.workSec;
        // The last exercise's rest runs between rounds, not after the last.
        return n + work + (i < ex.items.length - 1 ? it.restSec : 0);
      }, 0);
      const last = ex.items[ex.items.length - 1];
      sec += rounds * round + (rounds - 1) * (last?.restSec ?? 0);
      if (bi < blocks.length - 1) sec += programRestAfter(ex);
    }
  });
  return { sec, approx };
}
