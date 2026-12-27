import { describe, expect, it } from 'vitest';
import { parseSeason, seasonFile, seasonLength, seasonWeekOf, seasonWeeks, type Season } from '../season';
import {
  clearWeekLoad,
  extendTo,
  newPhaseAt,
  removeBlock,
  removeKind,
  resizeBlock,
  setBlockPhase,
  setEvents,
  setStart,
  setTag,
  setWeekLoad,
  splitBlock,
  suggestSeason,
  type SeasonAnswers,
  type SeasonWords,
} from '../seasonMaker';

const phase = (name: string) => ({ name, focus: '', land: ['a'], water: ['b'] });
const words: SeasonWords = {
  title: (n, c) => `${n} weeks${c ? ` to ${c}` : ''}`,
  kinds: { str: 'Strength', cond: 'Conditioning', dry: 'Dry holds', pool: 'Pool', depth: 'Depth' },
  phases: { base: phase('Base'), build: phase('Build'), peak: phase('Peak') },
  buildAgain: 'Build again',
  competition: 'Competition',
  rules: ['Log it'],
};
const ask = (extra: Partial<SeasonAnswers> = {}): SeasonAnswers => ({
  start: '2027-01-13',
  competitions: [
    { name: 'Nationals', date: '2027-06-05' },
    { name: 'Spring Cup', date: '2027-04-10' },
  ],
  weeks: 12,
  goals: [{ label: 'DYN', value: '150 m' }, { label: ' ', value: '' }],
  sessions: { str: 2, cond: 1, dry: 2, pool: 3, depth: 0 },
  easyEvery: 4,
  ...extra,
});
const make = (extra: Partial<SeasonAnswers> = {}) => suggestSeason(ask(extra), words, 'x');
const blocks = (s: Season) => s.blocks.map((b) => `${b.label ?? b.phase} ${b.weeks}`);
const tags = (s: Season) => seasonWeeks(s).flatMap((w) => (w.tag ? [`${w.n} ${w.tag}`] : []));
const compDates = (s: Season) => seasonWeeks(s).filter((w) => w.tag === 'comp').map((w) => w.monday);

describe('the first page', () => {
  const s = make();
  it('runs from the Monday of the start to the last competition, a peak before each', () => {
    expect(s.start).toBe('2027-01-11');
    expect(blocks(s)).toEqual(['base 6', 'build 5', 'peak 2', 'Build again 6', 'peak 2']);
    expect(s.title).toBe('21 weeks to Nationals');
    expect(s.events.map((e) => e.name)).toEqual(['Spring Cup', 'Nationals']);
  });
  it('marks easy, rehearsal and competition weeks; easy counts anew after a competition', () => {
    expect(tags(s)).toEqual(['4 easy', '8 easy', '12 sim', '13 comp', '14 easy', '18 easy', '20 sim', '21 comp']);
  });
  it('counts only the kinds that are trained, and the competition in its week', () => {
    expect(s.kinds.map((k) => k.id)).toEqual(['str', 'cond', 'dry', 'pool', 'comp']);
    expect(seasonWeeks(s)[12].load).toEqual({ str: [1, 0], cond: [1, 0], dry: [1, 0], pool: [2, 0], comp: [1, 0] });
  });
  it('every competition week holds its competition', () => {
    expect(seasonWeeks(s).filter((w) => w.events.length).map((w) => w.tag)).toEqual(['comp', 'comp']);
  });
  it('without a competition: Base and Build for the weeks asked', () => {
    const n = make({ competitions: [{ name: 'Old', date: '2026-05-01' }, { name: 'No date', date: '' }] });
    expect(blocks(n)).toEqual(['base 6', 'build 6']);
    expect(tags(n)).toEqual(['4 easy', '8 easy', '12 easy']);
    expect(n.events).toEqual([]);
  });
  it('holds for a competition in week 1, in the next week, twice in one week, or far away', () => {
    const c = (...d: string[]) => make({ competitions: d.map((date) => ({ name: '', date })) });
    expect(blocks(c('2027-01-16'))).toEqual(['peak 1']);
    expect(blocks(c('2027-04-10', '2027-04-17'))).toEqual(['base 6', 'build 5', 'peak 2', 'peak 1']);
    expect(c('2027-04-10', '2027-04-11').events).toHaveLength(2);
    expect(seasonLength(c('2029-01-01'))).toBe(12);
    for (let i = 0; i < 60; i++) {
      const s2 = make({ competitions: [{ name: 'A', date: new Date(Date.UTC(2027, 0, 11 + i * 7)).toISOString().slice(0, 10) }] });
      expect(seasonLength(s2)).toBe(i + 1);
      expect(s2.blocks.every((b) => b.weeks > 0)).toBe(true);
    }
  });
  it('survives its own file', () => expect(parseSeason(seasonFile(s), () => '')).toEqual(s));
});

describe('edits keep every week on its date', () => {
  const s = make();
  it('a longer phase takes the week from the next one', () => {
    const r = resizeBlock(s, 0, 1);
    expect(blocks(r).slice(0, 2)).toEqual(['base 7', 'build 4']);
    expect(compDates(r)).toEqual(compDates(s));
    expect(resizeBlock(s, 2, 6)).toBe(s);
    expect(resizeBlock(s, 0, -6)).toBe(s);
  });
  it('the last phase changes the length, and marks past the end go', () => {
    expect(seasonLength(resizeBlock(s, 4, 1))).toBe(22);
    expect(tags(resizeBlock(s, 4, -1)).pop()).toBe('20 sim');
  });
  it('splits, changes and removes phases without moving a week', () => {
    const two = splitBlock(s, 0);
    expect(blocks(two).slice(0, 2)).toEqual(['base 3', 'base 3']);
    const own = newPhaseAt(two, 1, 'tech', 'Technique');
    expect(seasonWeeks(own)[3].name).toBe('Technique');
    expect(blocks(removeBlock(own, 1))[0]).toBe('base 6');
    expect(blocks(removeBlock(s, 0))[0]).toBe('build 11');
    expect(setBlockPhase(s, 3, 'base').blocks[3]).toEqual({ phase: 'base', weeks: 6 });
    expect(compDates(removeBlock(own, 1))).toEqual(compDates(s));
  });
  it('another start lengthens or shortens the first phase', () => {
    const early = setStart(s, '2026-12-30');
    expect(early.start).toBe('2026-12-28');
    expect(blocks(early)[0]).toBe('base 8');
    expect(compDates(early)).toEqual(compDates(s));
    expect(compDates(setStart(s, '2027-02-01'))).toEqual(compDates(s));
    expect(setStart(s, '2027-05-01')).toBe(s);
  });
});

describe('weeks and competitions', () => {
  const s = make();
  it('a week can have its own numbers, and give them up again', () => {
    const w = setWeekLoad(s, 2, 'pool', [1, 1]);
    expect(seasonWeeks(w)[1].load.pool).toEqual([1, 1]);
    expect(clearWeekLoad(w, 2)).toEqual(s);
    expect(setTag(setTag(s, 2, 'test'), 2, null)).toEqual(s);
  });
  it('a moved competition takes its week along', () => {
    const m = setEvents(s, [{ ...s.events[0], from: '2027-04-03' }, s.events[1]]);
    expect(tags(m)).not.toContain('13 comp');
    expect(m.marks[13]).toBeUndefined();
    // Week 12 was the coach's rehearsal: a tag that says something stays.
    expect(m.marks[12].tag).toBe('sim');
    const n = setEvents(s, [...s.events, { name: 'Club', from: '2027-02-06' }]);
    expect(n.marks[4]).toEqual({ tag: 'comp', load: { comp: [1, 0] } });
    expect(setEvents(n, s.events).marks[4]).toBeUndefined();
  });
  it('one after the end can make the season longer', () => {
    expect(seasonWeekOf(extendTo(s, '2027-07-03'), '2027-07-03')).toBe(25);
    expect(extendTo(s, '2027-03-01')).toEqual(s);
  });
  it('a removed kind leaves no numbers behind', () => {
    const r = removeKind(setWeekLoad(s, 2, 'pool', [1, 0]), 'pool');
    expect(JSON.stringify(r)).not.toContain('"pool"');
    expect(r.marks[2]).toBeUndefined();
  });
});
