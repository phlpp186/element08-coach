/**
 * Making a season page: a first page from a few answers, then the edits a
 * coach does on it (Philipp, 2026-12-27: "questions fill a first page, then
 * coaches adjust it on the page"; element08-app/docs/mockups/
 * portal-season-maker-options.html). PURE.
 *
 * One rule runs through the edits: weeks keep their DATE. A longer phase takes
 * its week from the next one, so a competition stays in the week it is in.
 */
import { addDays, mondayOf } from './e08plan';
import { daysBetween } from './planHelpers';
import {
  MAX_WEEKS,
  seasonLength,
  seasonWeekOf,
  type Season,
  type SeasonBlock,
  type SeasonKind,
  type SeasonLoad,
  type SeasonPhase,
  type SeasonTag,
} from './season';

export const SEASON_COLORS = ['#1fb894', '#3bafc6', '#f3774f', '#8f7fd1', '#e8a838', '#1f6f8b'];

const COMP = 'comp';
type PhaseId = 'base' | 'build' | 'peak';
/** The kinds the questions ask about. */
export const ASKED: Pick<SeasonKind, 'id' | 'side' | 'color'>[] = [
  { id: 'str', side: 'land', color: '#e8a838' },
  { id: 'cond', side: 'land', color: '#f3ca78' },
  { id: 'dry', side: 'land', color: '#1fb894' },
  { id: 'pool', side: 'water', color: '#3bafc6' },
  { id: 'depth', side: 'water', color: '#1f6f8b' },
];

export interface SeasonAnswers {
  start: string;
  competitions: { name: string; date: string }[];
  /** Used when there is no competition ahead. */
  weeks: number;
  goals: { label: string; value: string }[];
  /** Sessions in a full training week, by kind id. */
  sessions: Record<string, number>;
  /** An easy week every n weeks, 0 for none. */
  easyEvery: number;
}

/** The words of a first page, in the coach's language. */
export interface SeasonWords {
  title: (weeks: number, competition: string | null) => string;
  kinds: Record<string, string>;
  phases: Record<PhaseId, { name: string; focus: string; land: string[]; water: string[] }>;
  buildAgain: string;
  competition: string;
  rules: string[];
}

const PHASE_COLOR: Record<PhaseId, string> = { base: '#1fb894', build: '#3bafc6', peak: '#f3774f' };

/** Base and Build up to the first competition, Build again up to each one
 *  after it, the last two weeks before each as Peak. */
export function suggestSeason(a: SeasonAnswers, words: SeasonWords, id: string): Season {
  const start = mondayOf(a.start);
  const weekOf = (d: string) => Math.floor(daysBetween(start, d) / 7) + 1;
  const comps = a.competitions
    .filter((c) => c.date && c.date >= start && weekOf(c.date) <= MAX_WEEKS)
    .sort((x, y) => x.date.localeCompare(y.date));
  const compWeeks = [...new Set(comps.map((c) => weekOf(c.date)))];
  const total = compWeeks.length ? compWeeks[compWeeks.length - 1] : Math.min(MAX_WEEKS, Math.max(1, Math.round(a.weeks) || 1));

  const blocks: SeasonBlock[] = [];
  const marks: Season['marks'] = {};
  const add = (phase: PhaseId, weeks: number, label?: string) => {
    if (weeks > 0) blocks.push({ phase, weeks, ...(label ? { label } : {}) });
  };
  let at = 0;
  for (const end of compWeeks.length ? compWeeks : [total]) {
    const len = end - at;
    const race = compWeeks.length > 0;
    const peak = race ? Math.min(2, len) : 0;
    const base = at === 0 ? Math.round((len - peak) / 2) : 0;
    add('base', base);
    add('build', len - peak - base, at === 0 ? undefined : words.buildAgain);
    add('peak', peak);
    // Easy weeks count from the start of this stretch; the week after a
    // competition is one, unless the next rehearsal is already there.
    const free = race ? end - 2 : end;
    if (at > 0 && at + 1 <= free) marks[at + 1] = { tag: 'easy' };
    if (a.easyEvery > 0)
      for (let w = at + a.easyEvery + (at > 0 ? 1 : 0); w <= free; w += a.easyEvery) marks[w] = { tag: 'easy' };
    if (race) {
      if (len > 1) marks[end - 1] = { tag: 'sim' };
      marks[end] = { tag: 'comp', load: { [COMP]: [1, 0] } };
    }
    at = end;
  }

  const kinds: SeasonKind[] = ASKED.filter((k) => (a.sessions[k.id] ?? 0) > 0).map((k) => ({ ...k, name: words.kinds[k.id] }));
  if (comps.length) kinds.push({ id: COMP, name: words.competition, side: 'water', color: '#f3774f' });
  const load = (less: string[]): SeasonLoad =>
    Object.fromEntries(
      kinds
        .filter((k) => k.id !== COMP)
        .map((k) => {
          const n = a.sessions[k.id];
          return [k.id, [less.includes(k.id) ? Math.max(1, n - 1) : n, 0]];
        }),
    );
  const loads: Record<PhaseId, SeasonLoad> = {
    base: load(['pool', 'depth']),
    build: load([]),
    peak: load(['str', 'cond', 'dry', 'pool', 'depth']),
  };
  const phases: SeasonPhase[] = (['base', 'build', 'peak'] as PhaseId[])
    .filter((p) => blocks.some((b) => b.phase === p))
    .map((p) => ({ id: p, color: PHASE_COLOR[p], load: loads[p], ...words.phases[p] }));

  return {
    id,
    title: words.title(total, comps.length ? comps[comps.length - 1].name.trim() || null : null),
    start,
    goals: a.goals.filter((g) => g.label.trim()).map((g) => ({ label: g.label.trim(), value: g.value.trim() })),
    events: comps.map((c) => ({ name: c.name.trim() || words.competition, from: c.date })),
    kinds,
    phases,
    blocks,
    marks,
    rules: words.rules,
  };
}

// ── Edits ────────────────────────────────────────────────────────────────────

/** Marks moved by `by` weeks, the ones outside 1..total dropped. */
function shiftMarks(marks: Season['marks'], by: number, total: number): Season['marks'] {
  const out: Season['marks'] = {};
  for (const [k, m] of Object.entries(marks)) {
    const n = Number(k) + by;
    if (n >= 1 && n <= total) out[n] = m;
  }
  return out;
}

const setWeeks = (s: Season, blocks: SeasonBlock[], by = 0): Season => {
  const next = { ...s, blocks };
  return { ...next, marks: shiftMarks(s.marks, by, seasonLength(next)) };
};

/** A phase longer or shorter. The week comes from, or goes to, the next one;
 *  only the last phase changes how long the season is. */
export function resizeBlock(s: Season, i: number, by: number): Season {
  const b = s.blocks[i];
  const next = s.blocks[i + 1];
  if (!b || b.weeks + by < 1 || (next ? next.weeks - by < 1 : seasonLength(s) + by > MAX_WEEKS)) return s;
  return setWeeks(
    s,
    s.blocks.map((x, k) => (k === i ? { ...x, weeks: x.weeks + by } : k === i + 1 ? { ...x, weeks: x.weeks - by } : x)),
  );
}

/** A phase cut in two, so one half can become another phase. */
export function splitBlock(s: Season, i: number): Season {
  const b = s.blocks[i];
  if (!b || b.weeks < 2) return s;
  const second = Math.floor(b.weeks / 2);
  return { ...s, blocks: s.blocks.flatMap((x, k) => (k === i ? [{ ...x, weeks: x.weeks - second }, { ...x, weeks: second }] : [x])) };
}

/** A phase gone; its weeks go to the one before it (the first one's to the next). */
export function removeBlock(s: Season, i: number): Season {
  const b = s.blocks[i];
  if (!b || s.blocks.length < 2) return s;
  const to = i > 0 ? i - 1 : 1;
  return { ...s, blocks: s.blocks.map((x, k) => (k === to ? { ...x, weeks: x.weeks + b.weeks } : x)).filter((_, k) => k !== i) };
}

/** Which phase a stretch of weeks is. Its own label belonged to the old one. */
export const setBlockPhase = (s: Season, i: number, phase: string): Season => ({
  ...s,
  blocks: s.blocks.map((x, k) => (k === i ? { phase, weeks: x.weeks } : x)),
});

/** A phase of the coach's own on this stretch, with the numbers it had. */
export function newPhaseAt(s: Season, i: number, id: string, name: string): Season {
  const old = s.phases.find((p) => p.id === s.blocks[i]?.phase);
  if (!old) return s;
  const used = s.phases.map((p) => p.color);
  const color = SEASON_COLORS.find((c) => !used.includes(c)) ?? SEASON_COLORS[0];
  return setBlockPhase({ ...s, phases: [...s.phases, { id, name, focus: '', color, land: [], water: [], load: old.load }] }, i, id);
}

/** Another first week. The other weeks keep their dates: the first phase gets
 *  longer or shorter. Unchanged when that is not possible. */
export function setStart(s: Season, date: string): Season {
  const start = mondayOf(date);
  const by = daysBetween(start, s.start) / 7;
  const first = s.blocks[0];
  if (!by || !first || first.weeks + by < 1 || seasonLength(s) + by > MAX_WEEKS) return s;
  return { ...setWeeks(s, [{ ...first, weeks: first.weeks + by }, ...s.blocks.slice(1)], by), start };
}

/** The last phase longer, up to the week of `date`. */
export function extendTo(s: Season, date: string): Season {
  const need = Math.floor(daysBetween(s.start, date) / 7) + 1;
  return resizeBlock(s, s.blocks.length - 1, Math.max(0, need - seasonLength(s)));
}

const tidyMark = (s: Season, n: number, m: Season['marks'][number]): Season => {
  const marks = { ...s.marks };
  const load = m.load && Object.keys(m.load).length ? m.load : undefined;
  if (m.tag || load) marks[n] = { ...(m.tag ? { tag: m.tag } : {}), ...(load ? { load } : {}) };
  else delete marks[n];
  return { ...s, marks };
};

export const setTag = (s: Season, n: number, tag: SeasonTag | null): Season =>
  tidyMark(s, n, { ...s.marks[n], tag: tag ?? undefined });

/** This week's own number for a kind. */
export const setWeekLoad = (s: Season, n: number, kind: string, v: [number, number]): Season =>
  tidyMark(s, n, { ...s.marks[n], load: { ...s.marks[n]?.load, [kind]: v } });

/** The week back to its phase's numbers. */
export const clearWeekLoad = (s: Season, n: number): Season => tidyMark(s, n, { ...s.marks[n], load: undefined });

export const patchPhase = (s: Season, id: string, p: Partial<SeasonPhase>): Season => ({
  ...s,
  phases: s.phases.map((x) => (x.id === id ? { ...x, ...p } : x)),
});

const eventWeeks = (s: Season, events: Season['events']): Set<number> =>
  new Set(events.map((e) => seasonWeekOf(s, e.from)).filter((n) => n != null));

/** Competitions added, moved or removed: their weeks become competition
 *  weeks, and a week that lost its last one stops being one. */
export function setEvents(s: Season, events: Season['events']): Season {
  const was = eventWeeks(s, s.events);
  const now = eventWeeks(s, events);
  let out: Season = { ...s, events };
  for (const n of was)
    if (!now.has(n) && s.marks[n]?.tag === 'comp') {
      const { [COMP]: _gone, ...load } = s.marks[n].load ?? {};
      out = tidyMark(out, n, { load });
    }
  const counted = s.kinds.some((k) => k.id === COMP);
  for (const n of now)
    if (!was.has(n) && (!s.marks[n]?.tag || s.marks[n].tag === 'easy')) {
      out = setTag(out, n, 'comp');
      if (counted) out = setWeekLoad(out, n, COMP, [1, 0]);
    }
  return out;
}

export function removeKind(s: Season, id: string): Season {
  const drop = (l: SeasonLoad): SeasonLoad => Object.fromEntries(Object.entries(l).filter(([k]) => k !== id));
  let out: Season = {
    ...s,
    kinds: s.kinds.filter((k) => k.id !== id),
    phases: s.phases.map((p) => ({ ...p, load: drop(p.load) })),
  };
  for (const [n, m] of Object.entries(s.marks)) if (m.load) out = tidyMark(out, Number(n), { ...m, load: drop(m.load) });
  return out;
}

/** Monday of the week after a season, where the next one can start. */
export const afterSeason = (s: Season): string => addDays(s.start, seasonLength(s) * 7);
