/**
 * The coach's plan library, shared with the ELEMENT | 08 app: every plan is one
 * row in the coach's `plans` table, and the row's definition is the app's Plan
 * shape (the app reads it as a Plan, as is). `definition.library` stamps where and when it was
 * last saved, carries a delete as a tombstone, and, when the web saved it, the
 * builder's own model (`portal`) so the plan reopens here exactly as built.
 * The app drops `portal` when it saves, and the builder then rebuilds its
 * model from the Plan (definitionToBuilder).
 *
 * The app keeps the same rules in src/lib/planLibrary/stamp.ts: change both
 * together.
 */
import {
  DEFAULT_INTENSITY,
  addDays,
  buildPlanFile,
  emptyWeek,
  mondayOf,
  normIntensity,
  normalizePlan,
  todayIso,
  uid,
  type BuilderPhase,
  type BuilderPlan,
  type BuilderSession,
  type BuilderWeek,
  type MesoType,
  type PlanMode,
  type CoachFill,
  type PlanTestDef,
} from './e08plan';

export type LibraryDevice = 'iphone' | 'ipad' | 'android' | 'web';

export interface LibraryStamp {
  v: 1;
  editedOn: LibraryDevice;
  editedAt: string;
  deletedAt?: string;
  portal?: BuilderPlan;
  /** On a frozen "(previous version)" copy: the library plan it was copied
   *  from, so assigning that plan again replaces the copy (coachData.assignPlan). */
  copyOf?: string;
}

/** The plan a frozen "(previous version)" copy was taken from, if any. */
export function copyOfPlan(definition: unknown): string | null {
  const s = stampOf(definition);
  return s && typeof s.copyOf === 'string' ? s.copyOf : null;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);

export function stampOf(definition: unknown): LibraryStamp | null {
  if (!isObj(definition) || !isObj(definition.library)) return null;
  const s = definition.library as Partial<LibraryStamp>;
  return typeof s.editedOn === 'string' && typeof s.editedAt === 'string'
    ? (s as LibraryStamp)
    : null;
}

/** A plan row, not a coach template and not an athlete's "Sessions from"
 *  inbox (both share the table). */
export function isLibraryDefinition(definition: unknown): boolean {
  if (!isObj(definition)) return false;
  if (definition.format === 'e08template') return false;
  if (isObj(definition.coachInbox)) return false;
  return Array.isArray(definition.phases);
}

/** A plan only the app can edit: built from an app template (the S&C block),
 *  a coach's copy for one athlete, or one with workouts, "% e1RM" loads,
 *  tests or a daily list. The builder's model has none of these, so a web save
 *  would drop them from every athlete's copy. */
/** A fitness programme a coach wrote (in a template or on the session in the
 *  app's plan editor), under the session's own id: marked `programme`, or,
 *  written before that mark existed, circuits only. It rides along untouched
 *  (BuilderSession.app), so it does not make a plan app-only, unlike a
 *  plan's own strength workout with sets and loads. Same rule as the app's
 *  src/lib/coachTemplates/sessionParts.ts. */
function isCoachProgramme(s: Obj): boolean {
  const w = s.workout;
  if (!isObj(w) || w.id !== `plan:${String(s.id)}`) return false;
  if (!Array.isArray(w.blocks) || w.blocks.length === 0) return false;
  if (w.programme === true) return true;
  return w.blocks.every((b) => isObj(b) && b.kind === 'circuit');
}

export function isAppPlan(definition: unknown): boolean {
  if (!isObj(definition)) return false;
  const d = definition;
  if (isObj(d.source) || isObj(d.coachFor)) return true;
  if ((Array.isArray(d.tests) && d.tests.length) || (Array.isArray(d.daily) && d.daily.length))
    return true;
  const phases = Array.isArray(d.phases) ? d.phases : [];
  return phases.some((ph) =>
    (isObj(ph) && Array.isArray(ph.weeks) ? ph.weeks : []).some((w) =>
      (isObj(w) && Array.isArray(w.plannedSessions) ? w.plannedSessions : []).some(
        (s) =>
          isObj(s) &&
          ((isObj(s.workout) && !isCoachProgramme(s)) ||
            (Array.isArray(s.exercises) && s.exercises.some((e) => isObj(e) && isObj(e.target)))),
      ),
    ),
  );
}

export function isTemplateDefinition(definition: unknown): boolean {
  return isObj(definition) && definition.format === 'e08template';
}

export const isDeletedDefinition = (definition: unknown): boolean =>
  !!stampOf(definition)?.deletedAt;

export function tombstone(definition: unknown, at: string): Obj {
  return {
    ...(isObj(definition) ? definition : {}),
    library: { v: 1, editedOn: 'web', editedAt: at, deletedAt: at },
  };
}

// ── App Plan → builder model ─────────────────────────────────────────────────

export interface WireSession {
  id?: string;
  dayOfWeek?: number;
  label?: string;
  exercises?: { id?: string; description?: string; run?: unknown }[];
  mode?: string;
  sessionType?: string;
  coachTarget?: number;
  sessionNotes?: string;
  templateRef?: { id: string; name: string };
  coachRun?: { program?: unknown; route?: string };
  workout?: { id: string; [k: string]: unknown };
  tests?: unknown[];
  testRound?: unknown;
  coachFill?: unknown;
}
interface WireWeek {
  weekStart?: string;
  focus?: string;
  intensity?: unknown;
  notes?: string;
  plannedSessions?: WireSession[];
}
interface WirePhase {
  id?: string;
  name?: string;
  type?: string;
  weeks?: WireWeek[];
}

const MODES: PlanMode[] = ['depth', 'pool', 'dry', 'general'];
const MESO: MesoType[] = ['base', 'build', 'specific', 'taper', 'competition', 'transition'];

/** A session as the app stores it, as the builder's session. Also the week
 *  builder's way into the session editor. */
export function toSession(s: WireSession, planMode: PlanMode): BuilderSession {
  return {
    id: s.id || uid('sess'),
    dayOfWeek: typeof s.dayOfWeek === 'number' ? Math.min(6, Math.max(0, s.dayOfWeek)) : 0,
    label: s.label ?? '',
    body: s.sessionNotes ?? '',
    exercises: (s.exercises ?? []).map((e) => ({
      id: e.id || uid('ex'),
      description: e.description ?? '',
      ...(e.run === 'dry' || e.run === 'program' ? { run: e.run } : {}),
    })),
    mode: MODES.includes(s.mode as PlanMode) ? (s.mode as PlanMode) : planMode,
    sessionType: s.sessionType ?? '',
    ...(typeof s.coachTarget === 'number' ? { coachTarget: s.coachTarget } : {}),
    // Kept on the builder session too, so a copied week carries them.
    ...(isObj(s.templateRef) || isObj(s.coachRun) || isCoachProgramme(s as Obj) || Array.isArray(s.tests) || isObj(s.coachFill)
      ? {
          app: {
            ...(isObj(s.templateRef) ? { templateRef: s.templateRef } : {}),
            ...(isObj(s.coachRun) ? { coachRun: s.coachRun } : {}),
            ...(isObj(s.workout) ? { workout: s.workout } : {}),
            ...(Array.isArray(s.tests) ? { tests: s.tests.filter((x): x is string => typeof x === 'string') } : {}),
            ...(s.testRound === 'baseline' || s.testRound === 'retest' ? { testRound: s.testRound } : {}),
            ...(isObj(s.coachFill) ? { coachFill: s.coachFill as CoachFill } : {}),
          },
        }
      : {}),
  };
}

function toWeek(w: WireWeek | undefined, planMode: PlanMode): BuilderWeek {
  if (!w) return emptyWeek();
  return {
    focus: w.focus ?? '',
    intensity: normIntensity(w.intensity) ?? DEFAULT_INTENSITY,
    notes: w.notes ?? '',
    sessions: (w.plannedSessions ?? []).map((s) => toSession(s, planMode)),
  };
}

/** The app's weeks keyed by their Monday, laid out from `firstMonday` with no
 *  gaps (an empty week fills a missing one), so every week keeps its date. */
function weeksFrom(weeks: WireWeek[], firstMonday: string, planMode: PlanMode): BuilderWeek[] {
  const byStart = new Map(weeks.filter((w) => w.weekStart).map((w) => [w.weekStart!, w]));
  const last = [...byStart.keys()].sort().pop();
  if (!last) return [emptyWeek()];
  const out: BuilderWeek[] = [];
  for (let d = firstMonday; d <= last; d = addDays(d, 7)) out.push(toWeek(byStart.get(d), planMode));
  return out;
}

/** The builder model for a library row: the web's own copy when the web saved
 *  last, else rebuilt from the app's Plan. */
export function definitionToBuilder(definition: unknown): BuilderPlan {
  const stamp = stampOf(definition);
  if (stamp?.portal) return normalizePlan(stamp.portal);
  const def = (isObj(definition) ? definition : {}) as Obj & {
    name?: string;
    author?: string;
    kind?: string;
    mode?: string;
    startDate?: string | null;
    competitionDate?: string | null;
    phases?: WirePhase[];
    coachTests?: unknown;
  };
  const phases = def.phases ?? [];
  const allWeeks = phases.flatMap((p) => p.weeks ?? []);
  const firstStart = allWeeks.map((w) => w.weekStart).filter(Boolean).sort()[0];
  const startDate = def.startDate || firstStart || todayIso();
  const firstMonday = mondayOf(firstStart ?? startDate);
  const mode: PlanMode = MODES.includes(def.mode as PlanMode) ? (def.mode as PlanMode) : 'depth';
  const season = def.kind === 'season';

  const base = normalizePlan({
    name: def.name ?? '',
    coach: def.author ?? '',
    description: '',
    mode,
    kind: season ? 'season' : 'training',
    startDate,
    competitionDate: def.competitionDate ?? '',
    structure: 'weeks',
  });
  const tests = Array.isArray(def.coachTests) ? { tests: (def.coachTests as unknown[]).filter(isObj) as unknown as PlanTestDef[] } : {};
  if (!season) return { ...base, ...tests, weeks: weeksFrom(allWeeks, firstMonday, mode) };

  // Phases run back to back in the builder, so each phase takes its weeks in
  // calendar order from where the previous one ended.
  let cursor = firstMonday;
  const built: BuilderPhase[] = phases.map((p) => {
    const ws = [...(p.weeks ?? [])].sort((a, b) =>
      (a.weekStart ?? '').localeCompare(b.weekStart ?? ''),
    );
    const lastStart = ws[ws.length - 1]?.weekStart;
    const weeks = lastStart ? weeksFrom(ws, cursor, mode) : [emptyWeek()];
    cursor = addDays(cursor, weeks.length * 7);
    const type = MESO.includes(p.type as MesoType) ? (p.type as MesoType) : 'base';
    return { id: p.id || uid('phase'), name: p.name ?? '', type, weeks };
  });
  return { ...base, ...tests, phases: built.length ? built : base.phases };
}

// ── builder model → App Plan ─────────────────────────────────────────────────

/** Session and week fields the builder writes; anything else on the old row
 *  (set by the app: template links, run targets, filler...) is kept. */
const BUILDER_SESSION_KEYS = new Set([
  'id',
  'dayOfWeek',
  'label',
  'exercises',
  'mode',
  'sessionType',
  'coachTarget',
  'sessionNotes',
]);

const BUILDER_AND_RUN_KEYS = new Set([
  ...BUILDER_SESSION_KEYS,
  'templateRef',
  'coachRun',
  'workout',
  'tests',
  'testRound',
  'coachFill',
]);

function appOnly(o: unknown, keys: Set<string>): Obj {
  if (!isObj(o)) return {};
  return Object.fromEntries(Object.entries(o).filter(([k]) => !keys.has(k)));
}

/** The row definition for a web save. `old` is the row's current definition:
 *  what the app added that the builder doesn't know about survives. */
export function builderToDefinition(
  plan: BuilderPlan,
  defId: number,
  old: unknown,
  at: string,
): Obj {
  const file = buildPlanFile(plan);
  const prev = isObj(old) ? old : {};
  const oldWeeks = new Map<string, Obj>();
  const oldSessions = new Map<string, Obj>();
  for (const ph of (prev.phases as WirePhase[] | undefined) ?? []) {
    for (const w of ph.weeks ?? []) {
      if (w.weekStart) oldWeeks.set(w.weekStart, w as Obj);
      for (const s of w.plannedSessions ?? []) if (s.id) oldSessions.set(s.id, s as Obj);
    }
  }
  const phases = file.content.phases.map((ph) => ({
    ...ph,
    weeks: ph.weeks.map((w) => {
      const ow = oldWeeks.get(w.weekStart);
      const mix = isObj(ow?.targetMix) && !Object.keys(w.targetMix).length ? ow.targetMix : w.targetMix;
      return {
        ...w,
        targetMix: mix,
        plannedSessions: w.plannedSessions.map((s) => {
          const old = oldSessions.get(s.id);
          // A table or a coach's programme on the old row is something the
          // builder shows and edits (toSession puts it in `app`), so what the
          // builder now says wins: removed there means removed here. Anything
          // else the app set stays.
          const owned =
            old &&
            (isObj(old.templateRef) || isObj(old.coachRun) || isCoachProgramme(old) || Array.isArray(old.tests));
          return {
            ...appOnly(old, owned ? BUILDER_AND_RUN_KEYS : BUILDER_SESSION_KEYS),
            ...s,
          };
        }),
      };
    }),
  }));

  const stamp: LibraryStamp = { v: 1, editedOn: 'web', editedAt: at, portal: plan };
  return {
    ...appOnly(prev, new Set(['library', 'phases'])),
    ...file.content,
    phases,
    id: defId,
    active: false,
    createdAt: typeof prev.createdAt === 'string' ? prev.createdAt : at,
    author: file.metadata.author,
    lockedAt: typeof prev.lockedAt === 'string' ? prev.lockedAt : at,
    importedFrom: { coach: file.metadata.author, at },
    // A row the app wrote is already at the app's schema; a plan new from the
    // web is .e08plan v3 content, which the app migrates on load.
    schemaVersion: typeof prev.schemaVersion === 'number' ? prev.schemaVersion : 3,
    library: stamp,
  };
}

/** A fresh, stable app Plan id for a plan first saved on the web. */
export const newDefId = (): number => Date.now() + Math.floor(Math.random() * 1000);

/** A Plan id the app can keep: a positive number. The app never matches
 *  plans by any other (app src/lib/planLibrary/stamp.ts isUsablePlanId). */
export function isUsablePlanId(id: unknown): id is number {
  return typeof id === 'number' && Number.isFinite(id) && id > 0;
}
