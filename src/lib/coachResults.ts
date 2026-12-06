/**
 * Her test results typed by the coach, for an athlete who tells them rather
 * than entering them on her phone (Philipp picked 1A + 2A of the app repo's
 * docs/mockups/portal-enter-results-options.html, 2026-12-06): the form on
 * her plan and in the block's "Copy to a normal plan". They are kept on the
 * plan (BuilderPlan.coachResults), never sent to her phone, in the shape her
 * phone sends (HerState), so the fill and the copy read them as they read
 * her phone's.
 *
 * Typing mirrors her phone's results sheet (the app's TestResultsSheet and
 * season/paceEntry.ts): the same units, a clock for seconds and splits, and
 * a sprint field as watts, a /500 m split, a distance, or miles over a set
 * distance with the time it took. A distance is saved beside the watts in
 * her unit ("avg_mi", "avg_sec"), which is what makes her targets a
 * distance per rep.
 *
 * Pure: no React, so every rule has a test.
 */
import type { BlockTest, HerState } from './appBlock';
import { zoneText } from './blockCopy';

export type Round = 'baseline' | 'retest';
type Results = Record<string, Record<string, number>>;

export interface CoachResults {
  /** When the coach last saved them (ISO): a newer set from her phone wins. */
  at: string;
  baseline: Results;
  retest: Results;
}

export type TestField = BlockTest['fields'][number];

// ── Which fields the form shows, and where ───────────────────────────────────

/** The field a test fills her plan from (the app's PlanTest.derives). */
export function fillField(test: BlockTest): string | null {
  const d = test.derives ?? {};
  if (d.e1rm) return 'kg';
  if (d.lthr) return 'lthr';
  if (d.power) return 'avg';
  if (d.static) return 's';
  return null;
}

export interface FormRow {
  test: BlockTest;
  field: TestField;
  label: string;
}

const lowerFirst = (s: string) => (s === s.toUpperCase() ? s : s.charAt(0).toLowerCase() + s.slice(1));

function rowLabel(test: BlockTest, f: TestField): string {
  if (test.fields.length === 1) return test.name;
  return f.card ?? (f.label ? `${test.name}, ${lowerFirst(f.label)}` : test.name);
}

/** The form's rows: what fills her plan (the 3RM lifts, the threshold heart
 *  rate, the sprint's average, the dry static) first, then the rest, which
 *  only the retest compares. */
export function formRows(tests: BlockTest[]): { fills: FormRow[]; compare: FormRow[] } {
  const fills: FormRow[] = [];
  const compare: FormRow[] = [];
  for (const test of tests)
    for (const field of test.fields)
      (fillField(test) === field.key ? fills : compare).push({ test, field, label: rowLabel(test, field) });
  return { fills, compare };
}

// ── Typing a value ───────────────────────────────────────────────────────────

/** Watts, a /500 m split, metres or miles in the field's own time, or miles
 *  over a set distance with the time it took (the app's PaceMode). */
export type PaceMode = 'W' | 'split' | 'm' | 'mi' | 'miTime';

export interface Entry {
  v: string;
  mode?: PaceMode;
  /** 'miTime': the seconds the typed distance took. */
  secs?: string;
}
export type Entries = Record<string, Entry>;

export const entryKey = (test: string, field: string) => `${test}.${field}`;

export const METRES_PER_MILE = 1609.344;

const isClock = (unit: string) => unit === 's' || unit === 'split';

/** The modes a field takes: a sprint field with a time also a distance. */
export function paceModes(f: TestField): PaceMode[] {
  if (!f.pace) return [];
  return ['W', 'split', ...(f.pace.sec ? (['m', 'mi', 'miTime'] as const) : [])];
}

const isDistMode = (m: PaceMode) => m === 'm' || m === 'mi' || m === 'miTime';

export function parseDecimal(raw: string): number {
  return parseFloat(raw.trim().replace(/\s+/g, '').replace(',', '.'));
}

/** Seconds from "3:00", "1:52.4" or "180" (the app's parseClockSec): a
 *  colon is a clock, "3.45" with two digits under 60 is one too (a number
 *  pad has no colon), anything else is plain seconds. */
export function parseClockSec(raw: string): number | null {
  const v = raw.trim().replace(/\s+/g, '');
  if (!v) return null;
  const tenth = (n: number) => Math.round(n * 10) / 10;
  const clock = v.match(/^(\d+):(\d{1,2})(?:[.,](\d))?$/);
  if (clock) {
    const sec = Number(clock[2]);
    if (sec >= 60) return null;
    const out = Number(clock[1]) * 60 + sec + (clock[3] ? Number(clock[3]) / 10 : 0);
    return out > 0 ? tenth(out) : null;
  }
  if (v.includes(':')) return null;
  const pad = v.match(/^(\d+)[.,](\d{2})$/);
  if (pad && Number(pad[2]) < 60) {
    const out = Number(pad[1]) * 60 + Number(pad[2]);
    return out > 0 ? out : null;
  }
  if (!/^\d+(?:[.,]\d+)?$/.test(v)) return null;
  const n = parseDecimal(v);
  return Number.isFinite(n) && n > 0 ? tenth(n) : null;
}

/** "3:00", "1:52.4". */
export function clockText(sec: number): string {
  const tenths = Math.round(sec * 10);
  const whole = Math.floor(tenths / 10);
  const rest = `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
  return tenths % 10 ? `${rest}.${tenths % 10}` : rest;
}

/** Watts from a pace in seconds per metre, as a Concept2 monitor works them
 *  out (the app's ergWatts). */
const ergWatts = (secPerM: number) => Math.round(2.8 / secPerM ** 3);

/** The typed distance in metres and the seconds it took. */
function paceDistance(f: TestField, e: Entry): { metres: number; sec: number } | null {
  const mode = e.mode ?? 'W';
  const sec = f.pace?.sec;
  const n = parseDecimal(e.v);
  if (!isDistMode(mode) || !Number.isFinite(n) || n <= 0 || !sec) return null;
  const took = mode === 'miTime' ? parseDecimal(e.secs ?? '') : sec;
  if (!Number.isFinite(took) || took <= 0) return null;
  return { metres: mode === 'm' ? n : n * METRES_PER_MILE, sec: took };
}

/** The number a field saves, null when it is empty or not a number. */
export function entryValue(f: TestField, e: Entry | undefined): number | null {
  const v = e?.v ?? '';
  if (!v.trim()) return null;
  if (f.unit === 'pass') return v === '1' ? 1 : 0;
  const mode = e?.mode ?? 'W';
  if (f.pace && mode === 'split') {
    const split = parseClockSec(v);
    return split ? ergWatts(split / 500) : null;
  }
  if (f.pace && mode !== 'W') {
    const d = paceDistance(f, e!);
    return d ? ergWatts(d.sec / d.metres) : null;
  }
  if (isClock(f.unit)) return parseClockSec(v);
  const n = parseDecimal(v);
  // 0 is a real result (no gap to the wall); an empty field is null above.
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** What a sprint field saves beside the watts (the app's paceValues): the
 *  split, and the distance in her unit with the time it took. */
function paceExtras(f: TestField, e: Entry | undefined): Record<string, number> {
  if (!f.pace || !e?.v.trim()) return {};
  const mode = e.mode ?? 'W';
  if (mode === 'W') return {};
  if (mode === 'split') {
    const split = parseClockSec(e.v);
    return split ? { [`${f.key}_split`]: split } : {};
  }
  const d = paceDistance(f, e);
  if (!d) return {};
  const out: Record<string, number> = {
    [`${f.key}_split`]: (d.sec / d.metres) * 500,
    [`${f.key}_${mode === 'm' ? 'm' : 'mi'}`]: parseDecimal(e.v),
  };
  if (mode === 'miTime') out[`${f.key}_sec`] = d.sec;
  return out;
}

/** The typed form as results: test id → field → number, empty tests left out. */
export function entriesToResults(tests: BlockTest[], entries: Entries): Results {
  const out: Results = {};
  for (const test of tests) {
    const vals: Record<string, number> = {};
    for (const f of test.fields) {
      const e = entries[entryKey(test.id, f.key)];
      const n = entryValue(f, e);
      if (n == null) continue;
      vals[f.key] = n;
      Object.assign(vals, paceExtras(f, e));
    }
    if (Object.keys(vals).length) out[test.id] = vals;
  }
  return out;
}

const numText = (n: number) => String(Math.round(n * 1000) / 1000);

/** Saved results back into the form, as they were typed: a distance in her
 *  unit, a split as the split (the app's paceSeed). */
export function resultsToEntries(tests: BlockTest[], results: Results | undefined): Entries {
  const out: Entries = {};
  for (const test of tests) {
    const saved = results?.[test.id];
    if (!saved) continue;
    for (const f of test.fields) {
      const k = entryKey(test.id, f.key);
      if (f.pace) {
        const mi = saved[`${f.key}_mi`];
        const m = saved[`${f.key}_m`];
        const took = saved[`${f.key}_sec`];
        const split = saved[`${f.key}_split`];
        if (mi) out[k] = took ? { v: numText(mi), mode: 'miTime', secs: numText(took) } : { v: numText(mi), mode: 'mi' };
        else if (m) out[k] = { v: numText(m), mode: 'm' };
        else if (split) out[k] = { v: clockText(split), mode: 'split' };
        if (out[k]) continue;
      }
      const v = saved[f.key];
      if (v == null) continue;
      out[k] = { v: f.unit === 'pass' ? (v ? '1' : '0') : isClock(f.unit) ? clockText(v) : numText(v) };
    }
  }
  return out;
}

// ── What a typed value works out to ─────────────────────────────────────────

const E1RM_FROM_3RM = 1.08;
const round1 = (n: number) => Math.round(n * 10) / 10;

export type Hint =
  | { kind: 'e1rm'; kg: number }
  | { kind: 'zones'; z2: string; z4: string }
  | { kind: 'dist'; miles: number; sec: number };

/** The green line under a field: the e1RM a 3RM gives (not for a load added
 *  to the body), the zones a threshold gives, and the miles in the test's
 *  own time for miles over a set distance. */
export function hintFor(test: BlockTest, f: TestField, e: Entry | undefined): Hint | null {
  if (!e?.v.trim()) return null;
  if (test.derives?.e1rm && f.key === 'kg' && !f.added) {
    const kg = entryValue(f, e);
    return kg ? { kind: 'e1rm', kg: round1(kg * E1RM_FROM_3RM) } : null;
  }
  if (test.derives?.lthr && f.key === 'lthr') {
    const bpm = entryValue(f, e);
    return bpm ? { kind: 'zones', z2: zoneText(2, bpm), z4: zoneText(4, bpm) } : null;
  }
  if (f.pace?.sec && e.mode === 'miTime') {
    const d = paceDistance(f, e);
    return d ? { kind: 'dist', miles: (d.metres / METRES_PER_MILE) * (f.pace.sec / d.sec), sec: f.pace.sec } : null;
  }
  return null;
}

// ── Kept on the plan, read as her phone's ───────────────────────────────────

const hasAny = (r: Results | undefined) => !!r && Object.keys(r).length > 0;

export const hasResults = (h: { baseline: Results; retest: Results } | null | undefined): boolean =>
  !!h && (hasAny(h.baseline) || hasAny(h.retest));

/** One round typed in, the other kept. */
export function withRound(prev: CoachResults | undefined, round: Round, results: Results, at: string): CoachResults {
  return { baseline: prev?.baseline ?? {}, retest: prev?.retest ?? {}, [round]: results, at };
}

/** The typed results as her phone sends them; no lifts, so the copy and the
 *  fill take a lift's e1RM from its 3RM. */
export function herFromTyped(r: CoachResults): HerState {
  return { at: r.at, planUpdatedAt: null, baseline: r.baseline, retest: r.retest, lifts: [] };
}

/** The results the fill reads: her phone's or the coach's, the newer when
 *  both have some (she may send hers after telling them). */
export function pickHer(
  phone: HerState | null,
  typed: CoachResults | undefined,
): { her: HerState; typed: boolean } | null {
  const fromPhone = phone && hasResults(phone) ? phone : null;
  const fromCoach = typed && hasResults(typed) ? typed : null;
  if (fromPhone && fromCoach)
    return Date.parse(fromCoach.at) > Date.parse(fromPhone.at)
      ? { her: herFromTyped(fromCoach), typed: true }
      : { her: fromPhone, typed: false };
  if (fromPhone) return { her: fromPhone, typed: false };
  if (fromCoach) return { her: herFromTyped(fromCoach), typed: true };
  return null;
}

/** The numbers a copy is made from when the coach typed her results: those,
 *  with the lifts her phone sent from her logs (a working e1RM her logs
 *  moved beats one from the test). */
export function withTyped(phone: HerState | null, typed: CoachResults): HerState {
  return phone ? { ...phone, at: typed.at, baseline: typed.baseline, retest: typed.retest } : herFromTyped(typed);
}
