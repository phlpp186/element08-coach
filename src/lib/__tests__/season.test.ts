import { describe, expect, it } from 'vitest';
import {
  loadText,
  mergeSeasons,
  parseSeason,
  putSeason,
  seasonEnd,
  seasonFile,
  seasonFor,
  seasonWeekOf,
  seasonWeekToShow,
  seasonWeeks,
  type Season,
} from '../season';

const make = (extra: Partial<Season> = {}): Season => ({
  id: 's1',
  title: 'Six weeks',
  start: '2026-11-09',
  goals: [{ label: 'DYN', value: '150 m' }],
  events: [{ name: 'Nationals', from: '2026-12-19', to: '2026-12-20' }],
  kinds: [
    { id: 'str', name: 'Strength', side: 'land', color: '#e8a838' },
    { id: 'pool', name: 'Pool', side: 'water', color: '#3bafc6' },
  ],
  phases: [
    { id: 'base', name: 'Base', focus: 'Fitness', color: '#1fb894', land: ['Full body'], water: ['Turns'], load: { str: [2, 1], pool: [2, 0] } },
    { id: 'peak', name: 'Peak', focus: 'Sharp', color: '#f3774f', land: [], water: [], load: { str: [1, 0], pool: [1, 2] } },
  ],
  blocks: [
    { phase: 'base', weeks: 4 },
    { phase: 'peak', weeks: 1 },
    { phase: 'base', weeks: 1, label: 'Base again' },
  ],
  marks: { 4: { tag: 'easy', load: { pool: [1, 0] } } },
  ...extra,
});
const id = () => 'new';

describe('season weeks', () => {
  const s = make();
  const w = seasonWeeks(s);
  it('lays the blocks out in order, a phase can come back', () => {
    expect(w.map((x) => x.name)).toEqual(['Base', 'Base', 'Base', 'Base', 'Peak', 'Base again']);
    expect(w[3]).toMatchObject({ n: 4, monday: '2026-11-30', inBlock: 4, blockWeeks: 4, tag: 'easy' });
  });
  it('a marked week changes only the kinds it names', () => {
    expect(w[3].load).toEqual({ str: [2, 1], pool: [1, 0] });
    expect(w[2].load).toEqual({ str: [2, 1], pool: [2, 0] });
  });
  it('a competition shows in the week its days fall in', () => {
    expect(w.filter((x) => x.events.length).map((x) => x.n)).toEqual([6]);
  });
  it('finds the week by date, Monday to Sunday, and nothing outside', () => {
    expect(seasonWeekOf(s, '2026-11-08')).toBeNull();
    expect(seasonWeekOf(s, '2026-11-09')).toBe(1);
    expect(seasonWeekOf(s, '2026-11-15')).toBe(1);
    expect(seasonWeekOf(s, '2026-11-16')).toBe(2);
    expect(seasonWeekOf(s, seasonEnd(s))).toBe(6);
    expect(seasonWeekOf(s, '2026-12-21')).toBeNull();
  });
  it('shows the open week, and with none open the one nearest today', () => {
    expect(seasonWeekToShow(s, '2026-11-16', '2026-11-09')).toBe(2);
    expect(seasonWeekToShow(s, '2026-11-02', '2026-11-09')).toBeNull();
    expect(seasonWeekToShow(s, null, '2026-11-08')).toBe(1);
    expect(seasonWeekToShow(s, null, '2026-11-16')).toBe(2);
    expect(seasonWeekToShow(s, null, '2027-01-10')).toBe(6);
  });
});

describe('which season', () => {
  const now = make();
  const next = make({ id: 's2', start: '2027-02-01' });
  it('the running one, else the next, else the last', () => {
    expect(seasonFor([next, now], '2026-11-20')?.id).toBe('s1');
    expect(seasonFor([next, now], '2027-01-10')?.id).toBe('s2');
    expect(seasonFor([next, now], '2028-01-10')?.id).toBe('s2');
    expect(seasonFor(undefined, '2026-11-20')).toBeNull();
  });
  it('a new version of the same season replaces it, another one is added', () => {
    expect(putSeason([now], make({ id: 'x', title: 'v2' })).map((x) => x.title)).toEqual(['v2']);
    expect(putSeason([next], now).map((x) => x.id)).toEqual(['s1', 's2']);
  });
  it('joining two records keeps both', () => {
    expect(mergeSeasons([now], [now, next])?.map((x) => x.id)).toEqual(['s1', 's2']);
    expect(mergeSeasons(undefined, [])).toBeUndefined();
  });
});

describe('the season file', () => {
  it('comes back as it was written', () => {
    expect(parseSeason(seasonFile(make()), id)).toEqual(make());
  });
  it('refuses what is not a season', () => {
    expect(parseSeason('nope', id)).toBeNull();
    expect(parseSeason('{"format":"e08-plan"}', id)).toBeNull();
    expect(parseSeason(JSON.stringify({ format: 'e08-season', season: { start: '2026-11-09' } }), id)).toBeNull();
  });
  it('cleans a hand-written one: Monday start, sane counts, no loose ends', () => {
    const s = parseSeason(
      JSON.stringify({
        format: 'e08-season',
        season: {
          ...make({ start: '2026-11-11', id: '' }),
          kinds: [{ id: 'str', name: 'Strength', side: 'land', color: 'red;background:url(x)' }],
          phases: [{ id: 'base', name: 'Base', load: { str: [99, -1], gone: [1, 1] } }],
          blocks: [{ phase: 'base', weeks: 500 }, { phase: 'missing', weeks: 2 }],
          marks: { 3: { tag: 'holiday' }, 900: { tag: 'easy' } },
        },
      }),
      id,
    )!;
    expect(s).toMatchObject({ id: 'new', start: '2026-11-09', blocks: [{ phase: 'base', weeks: 60 }], marks: { 3: {} } });
    expect(s.phases[0].load).toEqual({ str: [14, 0] });
    expect(s.kinds[0].color).toBe('#7d93a8');
    expect(s.marks[900]).toBeUndefined();
  });
});

it('writes a load as the coach says it', () => {
  expect([loadText([2, 1]), loadText([2, 0]), loadText([0, 1]), loadText([0, 0]), loadText(undefined)]).toEqual(['2-3', '2', '0-1', null, null]);
});
