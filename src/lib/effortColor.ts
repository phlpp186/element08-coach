/**
 * One colour per point of the 1-10 effort scale, the app's own ramp
 * (RATING_COLORS in element08-app src/lib/models/types.ts), so a 7 is the
 * same orange on the athlete's phone and in the portal. Used for every
 * 1-10 difficulty here: a week's intensity, a session's target effort and
 * the effort an athlete reported. Mid-tones that carry white numbers and
 * read on every portal theme, light and dark.
 */
export const EFFORT_HEX: Record<number, string> = {
  1: '#0E8FCE',
  2: '#0E93AB',
  3: '#0E9B84',
  4: '#2E9E56',
  5: '#6F9A16',
  6: '#BC7A0C',
  7: '#D6720F',
  8: '#E0692A',
  9: '#DD3B48',
  10: '#DB2E54',
};

/** The colour of an effort or intensity, rounded onto the scale (an average
 *  of 7.4 is a 7). Null for anything that is not a number from 1 to 10, so
 *  an unset value draws as unset, never as a guess. */
export function effortHex(value: unknown): string | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const n = Math.round(value);
  return n >= 1 && n <= 10 ? EFFORT_HEX[n] : null;
}
