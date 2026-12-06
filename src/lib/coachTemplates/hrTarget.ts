/**
 * A heart-rate zone on a coach's timed exercise ("Zone 2 for 20:00"), and the
 * bpm it stands for. The coach picks the zone on the row; the bpm come from
 * the threshold heart rate the coach's plan knows for her (typed by the coach
 * or sent by her phone), which her phone may not know, so it travels with the
 * row (Philipp picked 1B + 2A of docs/mockups/hr-target-options.html,
 * 2026-12-06).
 *
 * Her phone shows such a row on its cardio screen (HeartRateHero), judged on
 * zones of that threshold. An app without that reads the bpm in the row's
 * name, which is why the name she gets carries them.
 *
 * No imports: shared with the coach portal (scripts/shared-templates.txt) and
 * read by the fitness player and catalogue, so it must not pull anything in.
 */

export interface HrTarget {
  /** 1..5. */
  zone: number;
  /** The threshold (LTHR, bpm) the zone's bpm come from; absent while the
   *  coach's plan has none for her. */
  lthr?: number;
}

/** Zones by share of the threshold: the app's season/planTests LTHR_ZONES
 *  (hrTarget.test.ts holds the two together). */
const ZONES: [number | null, number | null][] = [
  [null, 0.81],
  [0.81, 0.89],
  [0.9, 0.93],
  [0.94, 0.99],
  [1.0, null],
];

export const HR_ZONE_COUNT = ZONES.length;

const clampZone = (z: number) => Math.max(1, Math.min(HR_ZONE_COUNT, Math.round(z)));

/** A target as stored: a zone 1..5 and a positive threshold, else nothing. */
export function validHr(v: unknown): HrTarget | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const { zone, lthr } = v as { zone?: unknown; lthr?: unknown };
  if (typeof zone !== 'number' || !Number.isFinite(zone)) return undefined;
  const ok = typeof lthr === 'number' && Number.isFinite(lthr) && lthr > 0;
  return { zone: clampZone(zone), ...(ok ? { lthr: Math.round(lthr) } : {}) };
}

/** "129-142", "< 129", "159+": a zone on a threshold. */
export function zoneBpmText(zone: number, lthr: number): string {
  const [lo, hi] = ZONES[clampZone(zone) - 1].map((x) => (x == null ? null : Math.round(lthr * x)));
  if (lo == null) return `< ${hi}`;
  if (hi == null) return `${lo}+`;
  return `${lo}-${hi}`;
}

/** "129-142 bpm", or null while the threshold is not known. */
export function hrBpmText(hr: HrTarget | undefined): string | null {
  return hr?.lthr ? `${zoneBpmText(hr.zone, hr.lthr)} bpm` : null;
}

/** The name her phone gets: "Zone 2 (129-142 bpm)", so an app without the
 *  cardio screen for it still tells her the bpm. */
export function nameWithHr(name: string, hr: HrTarget | undefined): string {
  const bpm = hrBpmText(hr);
  return bpm ? `${name} (${bpm})` : name;
}

/** The coach's own name back from the one her phone got. */
export function nameWithoutHr(name: string, hr: HrTarget | undefined): string {
  const bpm = hrBpmText(hr);
  const tail = bpm ? ` (${bpm})` : '';
  return tail && name.endsWith(tail) ? name.slice(0, -tail.length) : name;
}
