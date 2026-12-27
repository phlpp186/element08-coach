/**
 * An athlete's season on one page: phases, sessions per week on land and in
 * the water, easy and competition weeks, goals. The coach looks at it from the
 * plan maker (Philipp's pick B of element08-app/docs/mockups/
 * portal-season-overview-options.html, 2026-12-27). PURE.
 *
 * A season belongs to the ATHLETE, not to a plan, and is read by DATE: week 2
 * of a four-week plan shows whatever week of the season that Monday falls in.
 */
import { addDays, mondayOf } from './e08plan';
import { daysBetween } from './planHelpers';

export const SEASON_FORMAT = 'e08-season';
export const MAX_WEEKS = 60;
const MAX_LOAD = 14;

export type SeasonSide = 'land' | 'water';
/** Weeks that are not a normal training week. */
export const SEASON_TAGS = ['easy', 'sim', 'test', 'retest', 'taper', 'comp'] as const;
export type SeasonTag = (typeof SEASON_TAGS)[number];

/** A kind of session the season counts: Strength, Dry holds, Pool… */
export interface SeasonKind {
  id: string;
  name: string;
  side: SeasonSide;
  color: string;
}

/** Sessions of one kind in a week: [planned, on top when it fits]. "2-3" = [2, 1]. */
export type SeasonLoad = Record<string, [number, number]>;

export interface SeasonPhase {
  id: string;
  name: string;
  focus: string;
  color: string;
  land: string[];
  water: string[];
  load: SeasonLoad;
}

/** A run of weeks in one phase. A phase can come back later in the season. */
export interface SeasonBlock {
  phase: string;
  weeks: number;
  /** Its own name here, e.g. "Build again". */
  label?: string;
}

export interface Season {
  id: string;
  title: string;
  /** Monday of week 1. */
  start: string;
  goals: { label: string; value: string }[];
  events: { name: string; from: string; to?: string; note?: string }[];
  kinds: SeasonKind[];
  phases: SeasonPhase[];
  blocks: SeasonBlock[];
  /** Weeks (1-based) that differ from their phase. `load` replaces only the
   *  kinds it names. */
  marks: Record<number, { tag?: SeasonTag; load?: SeasonLoad }>;
  /** "How we work": lines for the athlete, on the PDF only. */
  rules?: string[];
}

export interface SeasonWeek {
  /** 1-based. */
  n: number;
  monday: string;
  phase: SeasonPhase;
  /** The block's own label, else the phase's name. */
  name: string;
  /** Week x of y in its block. */
  inBlock: number;
  blockWeeks: number;
  tag: SeasonTag | null;
  load: SeasonLoad;
  events: Season['events'];
}

export const seasonLength = (s: Season): number => s.blocks.reduce((n, b) => n + b.weeks, 0);
export const seasonEnd = (s: Season): string => addDays(s.start, seasonLength(s) * 7 - 1);

export function seasonWeeks(s: Season): SeasonWeek[] {
  const out: SeasonWeek[] = [];
  for (const b of s.blocks) {
    const phase = s.phases.find((p) => p.id === b.phase);
    if (!phase) continue;
    for (let i = 1; i <= b.weeks; i++) {
      const n = out.length + 1;
      const monday = addDays(s.start, (n - 1) * 7);
      const sunday = addDays(monday, 6);
      const mark = s.marks[n];
      out.push({
        n,
        monday,
        phase,
        name: b.label?.trim() || phase.name,
        inBlock: i,
        blockWeeks: b.weeks,
        tag: mark?.tag ?? null,
        load: { ...phase.load, ...mark?.load },
        events: s.events.filter((e) => e.from <= sunday && (e.to ?? e.from) >= monday),
      });
    }
  }
  return out;
}

/** The season's week (1-based) a date falls in, null before or after it. */
export function seasonWeekOf(s: Season, date: string): number | null {
  const n = Math.floor(daysBetween(s.start, date) / 7) + 1;
  return n >= 1 && n <= seasonLength(s) ? n : null;
}

/** The week the plan maker shows: the open week's, if the season has it. With
 *  no week open it is today's, or the nearest: a season that starts next
 *  Monday opens on its first week. */
export function seasonWeekToShow(s: Season, openMonday: string | null, today: string): number | null {
  if (openMonday) return seasonWeekOf(s, openMonday);
  return seasonWeekOf(s, today) ?? (today < s.start ? 1 : seasonLength(s));
}

/** The season to show for a date: the one running then, else the next one,
 *  else the last one that ended. */
export function seasonFor(list: Season[] | undefined, date: string): Season | null {
  if (!list?.length) return null;
  const sorted = [...list].sort((a, b) => a.start.localeCompare(b.start));
  return (
    sorted.filter((s) => seasonWeekOf(s, date) != null).pop() ?? sorted.find((s) => s.start > date) ?? sorted[sorted.length - 1]
  );
}

/** Add a season; one that starts in the same week is replaced. */
export const putSeason = (list: Season[] | undefined, s: Season): Season[] =>
  [...(list ?? []).filter((x) => x.id !== s.id && x.start !== s.start), s].sort((a, b) => a.start.localeCompare(b.start));

/** Both lists, for joining two records of one athlete: nothing is dropped. */
export function mergeSeasons(a: Season[] | undefined, b: Season[] | undefined): Season[] | undefined {
  if (!a?.length && !b?.length) return undefined;
  return [...(a ?? []), ...(b ?? []).filter((x) => !(a ?? []).some((y) => y.id === x.id))];
}

/** "2", "2-3", or null for none. */
export function loadText(l: [number, number] | undefined): string | null {
  if (!l || l[0] + l[1] <= 0) return null;
  return l[1] ? `${l[0]}-${l[0] + l[1]}` : `${l[0]}`;
}

// ── The season file ──────────────────────────────────────────────────────────

export function seasonFile(s: Season): string {
  return JSON.stringify({ format: SEASON_FORMAT, version: 1, season: s }, null, 2);
}

const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const strs = (v: unknown): string[] => arr(v).map(str).filter(Boolean);
const color = (v: unknown): string => (/^#[0-9a-f]{6}$/i.test(str(v)) ? str(v) : '#7d93a8');
const isDate = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
const count = (v: unknown): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(MAX_LOAD, Math.max(0, Math.round(v))) : 0;

function readLoad(v: unknown, kinds: SeasonKind[]): SeasonLoad {
  const o = obj(v);
  const out: SeasonLoad = {};
  for (const k of kinds) if (k.id in o) out[k.id] = [count(arr(o[k.id])[0]), count(arr(o[k.id])[1])];
  return out;
}

/** A season from a file's text, or null when it is not one. Everything is
 *  read field by field: a file can be written by hand. */
export function parseSeason(text: string, newId: () => string): Season | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  const file = obj(raw);
  if (file.format !== SEASON_FORMAT) return null;
  const s = obj(file.season);
  if (!isDate(s.start)) return null;
  const kinds: SeasonKind[] = arr(s.kinds).flatMap((x) => {
    const k = obj(x);
    return str(k.id) && str(k.name)
      ? [{ id: str(k.id), name: str(k.name), side: k.side === 'water' ? ('water' as const) : ('land' as const), color: color(k.color) }]
      : [];
  });
  const phases: SeasonPhase[] = arr(s.phases).flatMap((x) => {
    const p = obj(x);
    return str(p.id) && str(p.name)
      ? [
          {
            id: str(p.id),
            name: str(p.name),
            focus: str(p.focus),
            color: color(p.color),
            land: strs(p.land),
            water: strs(p.water),
            load: readLoad(p.load, kinds),
          },
        ]
      : [];
  });
  let left = MAX_WEEKS;
  const blocks: SeasonBlock[] = arr(s.blocks).flatMap((x) => {
    const b = obj(x);
    const weeks = typeof b.weeks === 'number' && Number.isFinite(b.weeks) ? Math.min(left, Math.floor(b.weeks)) : 0;
    if (weeks < 1 || !phases.some((p) => p.id === str(b.phase))) return [];
    left -= weeks;
    return [{ phase: str(b.phase), weeks, ...(str(b.label) ? { label: str(b.label) } : {}) }];
  });
  if (!blocks.length) return null;
  const marks: Season['marks'] = {};
  for (const [k, x] of Object.entries(obj(s.marks))) {
    const n = Number(k);
    if (!Number.isInteger(n) || n < 1 || n > MAX_WEEKS - left) continue;
    const m = obj(x);
    const tag = SEASON_TAGS.find((t) => t === m.tag);
    const load = readLoad(m.load, kinds);
    marks[n] = { ...(tag ? { tag } : {}), ...(Object.keys(load).length ? { load } : {}) };
  }
  return {
    id: str(s.id) || newId(),
    title: str(s.title),
    start: mondayOf(s.start),
    goals: arr(s.goals).flatMap((x) => (str(obj(x).label) ? [{ label: str(obj(x).label), value: str(obj(x).value) }] : [])),
    events: arr(s.events)
      .flatMap((x) => {
        const e = obj(x);
        if (!str(e.name) || !isDate(e.from)) return [];
        return [
          {
            name: str(e.name),
            from: e.from,
            ...(isDate(e.to) && e.to > e.from ? { to: e.to } : {}),
            ...(str(e.note) ? { note: str(e.note) } : {}),
          },
        ];
      })
      .sort((a, b) => a.from.localeCompare(b.from)),
    kinds,
    phases,
    blocks,
    marks,
    ...(strs(s.rules).length ? { rules: strs(s.rules) } : {}),
  };
}
