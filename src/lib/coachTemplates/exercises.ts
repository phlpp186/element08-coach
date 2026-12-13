/**
 * The app's exercise list (lib/fitness/catalogue) as a coach's fitness
 * programme can name it. A programme exercise with one of these ids runs as
 * that exercise in the app: its name in the athlete's language, and its clip
 * or photo (lib/fitness/media) above the timer when `media` is set. A name
 * that is not on the list stays the coach's own (id custom:<name>).
 *
 * Shared with the coach portal, which has no catalogue of its own: the coach
 * types a name, the portal finds the exercise (recognizeExercise) and the
 * programme carries its id (ProgramItem.exerciseId; Philipp, 2026-11-22).
 * coachExercises.test.ts keeps this list equal to the catalogue and its media.
 */

export interface CoachExercise {
  id: string;
  /** The app has a clip or a photo for it. */
  media: boolean;
  /** Done on a machine or running (the app's CARDIO_MACHINE): a coach can
   *  give it a distance. */
  machine?: CoachMachine;
  /** Done on each side (catalogue perSide): a programme exercise named so
   *  starts with "per side" on. */
  perSide?: true;
}

export type CoachMachine = 'row' | 'skierg' | 'bike' | 'run';

export const COACH_EXERCISES: readonly CoachExercise[] = [
  { id: 'back-squat', media: true },
  { id: 'front-squat', media: true },
  { id: 'goblet-squat', media: true },
  { id: 'air-squat', media: true },
  { id: 'leg-press', media: true },
  { id: 'lunge', media: true, perSide: true },
  { id: 'walking-lunge', media: true, perSide: true },
  { id: 'bulgarian-split-squat', media: true, perSide: true },
  { id: 'deadlift', media: true },
  { id: 'romanian-deadlift', media: true },
  { id: 'hip-thrust', media: true },
  { id: 'glute-bridge', media: true },
  { id: 'calf-raise', media: true },
  { id: 'box-jump', media: true },
  { id: 'donkey-kick', media: true, perSide: true },
  { id: 'trap-bar-deadlift', media: true },
  { id: 'broad-jump', media: true },
  { id: 'squat-jump', media: false },
  { id: 'jumping-lunge', media: false },
  { id: 'nordic-curl', media: false },
  { id: 'single-leg-ball-hamstring-curl', media: true, perSide: true },
  { id: 'ffe-split-squat', media: false, perSide: true },
  { id: 'kettlebell-swing', media: false },
  { id: 'bench-press', media: true },
  { id: 'overhead-press', media: false },
  { id: 'landmine-press', media: true, perSide: true },
  { id: 'push-up', media: true },
  { id: 'pike-push-up', media: true },
  { id: 'dips', media: true },
  { id: 'assisted-dips', media: true },
  { id: 'triceps-pushdown', media: true },
  { id: 'arms-out-hold', media: true },
  { id: 'arms-out-fists', media: true },
  { id: 'arms-out-up-down', media: true },
  { id: 'arms-out-rotation', media: true },
  { id: 'band-lateral-raise', media: true, perSide: true },
  { id: 'scapular-push-up', media: true },
  { id: 'pull-up', media: true },
  { id: 'weighted-pull-up', media: true },
  { id: 'assisted-pull-up', media: true },
  { id: 'chin-up', media: true },
  { id: 'lat-pulldown', media: true },
  { id: 'single-arm-cable-pulldown', media: false, perSide: true },
  { id: 'row', media: true },
  { id: 'barbell-row', media: true },
  { id: 'dumbbell-row', media: true, perSide: true },
  { id: 'dumbbell-pullover', media: true },
  { id: 'standing-lat-pushdown', media: true },
  { id: 'face-pull', media: true },
  { id: 'prone-y-raise', media: false },
  { id: 'chest-supported-row', media: false },
  { id: 'rope-pull', media: false },
  { id: 'ring-muscle-up', media: true },
  { id: 'bar-muscle-up', media: true },
  { id: 'band-pull-apart', media: true },
  { id: 'band-external-rotation', media: true, perSide: true },
  { id: 'wall-slide', media: true },
  { id: 'prone-y-raise-floor', media: true },
  { id: 'prone-y-to-w', media: true },
  { id: 'prone-block-lift-over', media: true },
  { id: 'ball-arm-sweep', media: true, perSide: true },
  { id: 'plank', media: true },
  { id: 'side-plank-left', media: true },
  { id: 'side-plank-right', media: true },
  { id: 'alternate-plank', media: true },
  { id: 'reverse-plank', media: false },
  { id: 'inchworm', media: true },
  { id: 'superman', media: true },
  { id: 'swimmers', media: true },
  { id: 'leg-raises', media: true },
  { id: 'hanging-leg-raise', media: true },
  { id: 'hanging-leg-raise-straight', media: true },
  { id: 'flutter-kicks', media: true },
  { id: 'crunches', media: true },
  { id: 'sit-up-crossover', media: true },
  { id: 'crisscross-crunch', media: false },
  { id: 'russian-twist', media: false },
  { id: 'boat-hold', media: true },
  { id: 'windshield-wipers', media: true },
  { id: 'jack-knives', media: true },
  { id: 'copenhagen-plank', media: true, perSide: true },
  { id: 'pallof-press', media: true, perSide: true },
  { id: 'suitcase-carry', media: true, perSide: true },
  { id: 'neck-isometrics', media: false },
  { id: 'reverse-tabletop', media: true },
  { id: 'burpee', media: true },
  { id: 'bar-facing-burpee', media: true },
  { id: 'stand-up-lay-down', media: false },
  { id: 'mountain-climbers', media: true },
  { id: 'in-and-out-jump', media: true },
  { id: 'high-knees', media: false },
  { id: 'knee-kicks', media: true },
  { id: 'hand-to-foot-reach', media: false },
  { id: 'ball-slam', media: true },
  { id: 'ski-erg', media: true, machine: 'skierg' },
  { id: 'ski-erg-straight', media: true, machine: 'skierg' },
  { id: 'stationary-bike', media: true, machine: 'bike' },
  { id: 'row-erg', media: false, machine: 'row' },
  { id: 'bike-erg', media: false, machine: 'bike' },
  { id: 'run', media: false, machine: 'run' },
  { id: 'treadmill', media: false, machine: 'run' },
  { id: 'assault-bike', media: false, machine: 'bike' },
  { id: 'jump-rope', media: false },
  { id: 'farmer-carry', media: true },
  { id: 'ribcage-stretch', media: true },
  { id: 'diaphragm-stretch', media: false },
  { id: 'thoracic-extension', media: true },
  { id: 'open-book', media: true, perSide: true },
  { id: 'hip-flexor-stretch', media: false, perSide: true },
  { id: 'ankle-stretch', media: false },
  { id: 'chin-tucks', media: false },
  { id: 'arm-circles', media: true },
  { id: 'arm-circles-opposite', media: true },
  { id: 'elbow-circles', media: true },
  { id: 'wrist-circles', media: true },
  { id: 'streamline-hold', media: true },
  { id: 'triceps-stretch', media: true, perSide: true },
  { id: 'cross-body-stretch-left', media: true },
  { id: 'cross-body-stretch-right', media: true },
  { id: 'upper-back-stretch', media: true },
  { id: 'cat-cow', media: true },
  { id: 'thread-the-needle', media: true, perSide: true },
  { id: 'thread-the-needle-low', media: true, perSide: true },
  { id: 'puppy-pose', media: true },
  { id: 'pike-shoulder-stretch', media: true },
  { id: 'scorpion', media: true, perSide: true },
  { id: 'band-pass-through', media: true },
  { id: 'kneeling-reverse-snow-angel', media: true },
  { id: 'eq-practice', media: false },
];

const IDS = new Set(COACH_EXERCISES.map((e) => e.id));

export function isCoachExercise(id: string | null | undefined): boolean {
  return !!id && IDS.has(id);
}

const MACHINE = new Map(
  COACH_EXERCISES.filter((e) => e.machine).map((e) => [e.id, e.machine as CoachMachine]),
);

export function machineOfExercise(id: string | null | undefined): CoachMachine | null {
  return (id && MACHINE.get(id)) || null;
}

/** Only a machine or a run takes a distance in a programme: metres mean
 *  nothing on a plank. */
export function takesDistance(id: string | null | undefined): boolean {
  return machineOfExercise(id) != null;
}

/** A distance as the coach and the athlete read it: metres on a rower, ski
 *  erg or bike (the monitors show metres), km on a run, miles on a run with
 *  Display imperial. The app's builder reads the same (cardioExercises
 *  distUnit; coachExercises.test.ts pins the two together). */
export type DistanceUnit = 'm' | 'km' | 'mi';
export const METRES_PER: Record<DistanceUnit, number> = { m: 1, km: 1000, mi: 1609.344 };

export function distanceUnitOf(id: string | null | undefined, imperial: boolean): DistanceUnit {
  if (machineOfExercise(id) !== 'run') return 'm';
  return imperial ? 'mi' : 'km';
}

/** A new distance: a 500 m piece on a rower or ski erg, a kilometre on a
 *  bike or a run (the builder's defaultMetres). */
export function defaultDistanceM(id: string | null | undefined): number {
  const m = machineOfExercise(id);
  return m === 'bike' || m === 'run' ? 1000 : 500;
}

/** Seconds a metre takes at an easy pace, for "about N min" (the builder's
 *  distanceSetSec): 2:00 /500 m rowing, 2:10 on the ski erg, 30 km/h on a
 *  bike, 6:00 /km running. */
const SEC_PER_M: Record<CoachMachine, number> = { row: 0.24, skierg: 0.26, bike: 0.12, run: 0.36 };

export function distanceSec(id: string | null | undefined, m: number): number {
  const machine = machineOfExercise(id);
  return Math.round(m * (machine ? SEC_PER_M[machine] : SEC_PER_M.row));
}

const PER_SIDE = new Set(COACH_EXERCISES.filter((e) => e.perSide).map((e) => e.id));

export function isPerSideExercise(id: string | null | undefined): boolean {
  return !!id && PER_SIDE.has(id);
}

/** Gym names that are no catalogue name in any language, as exerciseKey()s. */
const ALIASES: Record<string, string> = {
  barbellsquat: 'back-squat',
  barbellbacksquat: 'back-squat',
  bench: 'bench-press',
  rdl: 'romanian-deadlift',
  ohp: 'overhead-press',
  militarypress: 'overhead-press',
  shoulderpress: 'overhead-press',
  plank: 'plank',
  kbswing: 'kettlebell-swing',
};

/** Lower case, letters and digits only, accents dropped: "Pull-up", "pull
 *  up" and "Pullup" are one name. */
export function exerciseKey(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

/** A plural "s" or "es" does not make another exercise ("Lunge", "Lunges"). */
const loose = (key: string) => key.replace(/e?s$/, '');

/** The list exercise a typed name is, or null. `names(id)` gives its names
 *  in every language the caller has; the id itself counts as one ("ski-erg").
 *  Whole names only: "Squat" alone could be several. */
export function recognizeExercise(
  name: string,
  names: (id: string) => readonly string[],
): string | null {
  const key = exerciseKey(name);
  if (!key) return null;
  if (ALIASES[key]) return ALIASES[key];
  const want = loose(key);
  for (const ex of COACH_EXERCISES) {
    if ([ex.id, ...names(ex.id)].some((n) => loose(exerciseKey(n)) === want)) return ex.id;
  }
  return null;
}
