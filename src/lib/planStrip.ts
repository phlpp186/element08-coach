/**
 * The plan calendar's strip of weeks (Philipp's pick 2B of element08-app/docs/
 * mockups/portal-effort-options.html, 2026-12-12): every week as a bar of its
 * intensity, its phase under it, and for a plan that is out with one athlete
 * the average effort she reported that week. PURE.
 */
import { addDays, normIntensity, type BuilderPlan, type MesoType } from './e08plan';
import { weekMonday, type CalWeek } from './planCalendar';

export interface StripWeek {
  /** The week's intensity 1-10, null when it has none. */
  level: number | null;
  /** Her average reported effort that week, null without a rated report. */
  felt: number | null;
  /** How many of the week's sessions she rated. */
  rated: number;
  monday: string;
  isThisWeek: boolean;
  isPast: boolean;
}

export interface StripPhase {
  type: MesoType;
  name: string;
  /** Weeks this phase runs, from `first` (0-based). */
  first: number;
  weeks: number;
}

/** A session's reported effort, from the latest report under its id (or,
 *  for older app builds that reported per exercise, under an exercise id). */
export type Ratings = ReadonlyMap<string, number>;

export function stripWeeks(plan: Pick<BuilderPlan, 'startDate'>, rows: CalWeek[], ratings: Ratings | null, todayIso: string): StripWeek[] {
  return rows.map((row, w) => {
    const monday = weekMonday(plan, w);
    const felt: number[] = [];
    if (ratings)
      for (const s of row.week.sessions) {
        const own = ratings.get(s.id);
        const r = own ?? s.exercises.map((e) => ratings.get(e.id)).find((v) => v != null);
        if (r != null) felt.push(r);
      }
    return {
      level: normIntensity(row.week.intensity),
      felt: felt.length ? felt.reduce((a, b) => a + b, 0) / felt.length : null,
      rated: felt.length,
      monday,
      isThisWeek: monday <= todayIso && todayIso <= addDays(monday, 6),
      isPast: addDays(monday, 6) < todayIso,
    };
  });
}

/** Consecutive weeks of one phase as one band; weeks without a phase make none. */
export function stripPhases(rows: CalWeek[]): StripPhase[] {
  const out: StripPhase[] = [];
  rows.forEach((row, w) => {
    const last = out[out.length - 1];
    if (!row.phase) return;
    if (last && last.first + last.weeks === w && rows[w - 1]?.phase?.id === row.phase.id) last.weeks += 1;
    else out.push({ type: row.phase.type, name: row.phase.name, first: w, weeks: 1 });
  });
  return out;
}

/** The latest rated report per id, from an assignment's completion rows. */
export function ratingsById(
  rows: { exercise_id: string; completed_at: string | null; rating?: number | null }[],
): Map<string, number> {
  const at = new Map<string, string>();
  const out = new Map<string, number>();
  for (const c of rows) {
    if (!c.completed_at || typeof c.rating !== 'number' || c.rating < 1 || c.rating > 10) continue;
    const seen = at.get(c.exercise_id);
    if (seen && seen >= c.completed_at) continue;
    at.set(c.exercise_id, c.completed_at);
    out.set(c.exercise_id, c.rating);
  }
  return out;
}
