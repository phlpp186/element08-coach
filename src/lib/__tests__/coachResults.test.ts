import { describe, expect, it } from 'vitest';
import type { BlockTest, HerState } from '../appBlock';
import { herNumbers, testsNumbersLine } from '../blockCopy';
import {
  entriesToResults,
  entryKey,
  entryValue,
  formRows,
  hintFor,
  herFromTyped,
  paceModes,
  parseClockSec,
  pickHer,
  resultsToEntries,
  withRound,
  withTyped,
  type CoachResults,
  type Entries,
} from '../coachResults';
import { buildPlanFile, copyPlan, initialPlan } from '../e08plan';
import { builderToDefinition, definitionToBuilder } from '../planLibrary';

// The test list in the app block's shape (the real block is never in this
// repo): what fills her plan, and what only the retest compares.
const tests: BlockTest[] = [
  { id: 'body_mass', name: 'Body mass', fields: [{ key: 'kg', unit: 'kg' }] },
  { id: 'back_squat_3rm', name: 'Back squat 3RM', fields: [{ key: 'kg', unit: 'kg' }], derives: { e1rm: 'back-squat' } },
  {
    id: 'weighted_pullup_3rm',
    name: 'Weighted pull-up 3RM',
    fields: [{ key: 'kg', unit: 'kg', label: 'Added load', added: true }],
    derives: { e1rm: 'weighted-pull-up' },
  },
  {
    id: 'tt_30min',
    name: '30 min time trial',
    fields: [
      { key: 'power', unit: 'W', label: 'Average power (bike)', card: '30 min bike' },
      { key: 'split', unit: 'split', label: 'Average split /500 m (row)', card: '30 min row' },
      { key: 'lthr', unit: 'bpm', label: 'LTHR', card: 'Threshold heart rate' },
    ],
    derives: { lthr: true },
  },
  {
    id: 'sprint_30s',
    name: '30 s sprint',
    fields: [
      { key: 'peak', unit: 'W', label: 'Peak power', card: '30 s sprint, peak', pace: {} },
      { key: 'avg', unit: 'W', label: 'Average power', card: '30 s sprint, average', pace: { sec: 30 } },
    ],
    derives: { power: true },
  },
  { id: 'dry_static', name: 'Dry static', fields: [{ key: 's', unit: 's' }], derives: { static: true } },
  {
    id: 'overhead_reach',
    name: 'Overhead reach',
    fields: [
      { key: 'pass', unit: 'pass', label: 'Reaches the wall' },
      { key: 'cm', unit: 'cm', label: 'Gap to the wall' },
    ],
  },
];

const field = (test: string, key: string) => tests.find((x) => x.id === test)!.fields.find((f) => f.key === key)!;
const testOf = (id: string) => tests.find((x) => x.id === id)!;

// Mia's test week as she told it to her coach (the mockup's numbers).
const typed: Entries = {
  [entryKey('back_squat_3rm', 'kg')]: { v: '60' },
  [entryKey('weighted_pullup_3rm', 'kg')]: { v: '10' },
  [entryKey('tt_30min', 'lthr')]: { v: '166' },
  [entryKey('sprint_30s', 'avg')]: { v: '0.10', mode: 'miTime', secs: '32' },
  [entryKey('dry_static', 's')]: { v: '3:00' },
  [entryKey('overhead_reach', 'pass')]: { v: '0' },
  [entryKey('overhead_reach', 'cm')]: { v: '0' },
};

describe('the form', () => {
  it('puts what fills her plan first, the rest after, named as her phone names them', () => {
    const { fills, compare } = formRows(tests);
    expect(fills.map((r) => r.label)).toEqual([
      'Back squat 3RM',
      'Weighted pull-up 3RM',
      'Threshold heart rate',
      '30 s sprint, average',
      'Dry static',
    ]);
    expect(compare.map((r) => r.label)).toEqual([
      'Body mass',
      '30 min bike',
      '30 min row',
      '30 s sprint, peak',
      'Overhead reach, reaches the wall',
      'Overhead reach, gap to the wall',
    ]);
  });

  it('offers a distance only for a sprint field with its own time', () => {
    expect(paceModes(field('sprint_30s', 'avg'))).toEqual(['W', 'split', 'm', 'mi', 'miTime']);
    expect(paceModes(field('sprint_30s', 'peak'))).toEqual(['W', 'split']);
    expect(paceModes(field('dry_static', 's'))).toEqual([]);
  });

  it('reads a clock as her phone does', () => {
    expect(parseClockSec('3:00')).toBe(180);
    expect(parseClockSec('1:52.4')).toBe(112.4);
    expect(parseClockSec('3.45')).toBe(225);
    expect(parseClockSec('180')).toBe(180);
    expect(parseClockSec('3:75')).toBeNull();
  });

  it('saves what her phone saves: watts, and the distance in her unit beside them', () => {
    const r = entriesToResults(tests, typed);
    expect(r.back_squat_3rm).toEqual({ kg: 60 });
    expect(r.dry_static).toEqual({ s: 180 });
    // 0 is a result: she did not reach the wall, no gap.
    expect(r.overhead_reach).toEqual({ pass: 0, cm: 0 });
    expect(r.body_mass).toBeUndefined();
    const sprint = r.sprint_30s;
    expect(sprint).toMatchObject({ avg_mi: 0.1, avg_sec: 32 });
    // 160.9 m in 32 s on a Concept2 monitor.
    expect(sprint.avg).toBe(Math.round(2.8 / (32 / 160.9344) ** 3));
    expect(sprint.avg_split).toBeCloseTo((32 / 160.9344) * 500, 6);
    expect(entryValue(field('sprint_30s', 'avg'), { v: '1:45', mode: 'split' })).toBe(Math.round(2.8 / (105 / 500) ** 3));
  });

  it('reopens as typed: miles with the time, a clock, yes or no', () => {
    const back = resultsToEntries(tests, entriesToResults(tests, typed));
    expect(back[entryKey('sprint_30s', 'avg')]).toEqual({ v: '0.1', mode: 'miTime', secs: '32' });
    expect(back[entryKey('dry_static', 's')]).toEqual({ v: '3:00' });
    expect(back[entryKey('overhead_reach', 'pass')]).toEqual({ v: '0' });
    expect(back[entryKey('back_squat_3rm', 'kg')]).toEqual({ v: '60' });
    expect(resultsToEntries(tests, { sprint_30s: { avg: 250, avg_split: 105.4 } })[entryKey('sprint_30s', 'avg')]).toEqual({
      v: '1:45.4',
      mode: 'split',
    });
  });

  it('shows what a value works out to', () => {
    expect(hintFor(testOf('back_squat_3rm'), field('back_squat_3rm', 'kg'), { v: '60' })).toEqual({ kind: 'e1rm', kg: 64.8 });
    // Added load: her phone counts the body in, no e1RM from the load alone.
    expect(hintFor(testOf('weighted_pullup_3rm'), field('weighted_pullup_3rm', 'kg'), { v: '10' })).toBeNull();
    expect(hintFor(testOf('tt_30min'), field('tt_30min', 'lthr'), { v: '166' })).toEqual({
      kind: 'zones',
      z2: '134-148',
      z4: '156-164',
    });
    const d = hintFor(testOf('sprint_30s'), field('sprint_30s', 'avg'), { v: '0.10', mode: 'miTime', secs: '32' });
    expect(d).toMatchObject({ kind: 'dist', sec: 30 });
    expect(d?.kind === 'dist' && d.miles.toFixed(3)).toBe('0.094');
  });
});

describe('read as her phone results', () => {
  const at = '2026-12-05T18:00:00.000Z';
  const typedSet: CoachResults = { at, baseline: entriesToResults(tests, typed), retest: {} };

  it('gives the copy and the fill her numbers: e1RM from the 3RM, sprint in miles', () => {
    const n = herNumbers(herFromTyped(typedSet), tests);
    expect(n.lifts.get('back-squat')?.e1rm).toBeCloseTo(64.8);
    expect(n.lifts.has('weighted-pull-up')).toBe(false);
    expect(n.lthr).toBe(166);
    expect(n.staticSec).toBe(180);
    expect(n.sprintDist?.unit).toBe('mi');
    expect(n.sprintDist?.dist.toFixed(3)).toBe('0.094');
    expect(testsNumbersLine(tests, herFromTyped(typedSet), (x) => x)).toBe(
      'Back squat e1RM 64.8 kg · LTHR 166 bpm · sprint 0.094 mi in 30 s · static 3:00',
    );
  });

  it('takes the newer of her phone and the coach', () => {
    const phone: HerState = { at: '2026-12-06T08:00:00Z', planUpdatedAt: null, baseline: { dry_static: { s: 200 } }, retest: {}, lifts: [] };
    expect(pickHer(phone, typedSet)).toMatchObject({ typed: false, her: { baseline: { dry_static: { s: 200 } } } });
    expect(pickHer({ ...phone, at: '2026-12-04T08:00:00Z' }, typedSet)?.typed).toBe(true);
    // A phone that sent its plan state but no results does not count.
    expect(pickHer({ ...phone, baseline: {} }, typedSet)?.typed).toBe(true);
    expect(pickHer(null, undefined)).toBeNull();
  });

  it('keeps the lifts her phone sent from her logs beside typed results', () => {
    const phone: HerState = {
      at: '2026-11-20T08:00:00Z',
      planUpdatedAt: null,
      baseline: {},
      retest: {},
      lifts: [{ id: 'back-squat', name: 'Back squat', e1rm: 66, working: 70, next: 52.5 }],
    };
    const h = withTyped(phone, typedSet);
    expect(h.at).toBe(at);
    expect(herNumbers(h, tests).lifts.get('back-squat')?.e1rm).toBe(70);
    expect(withTyped(null, typedSet).lifts).toEqual([]);
  });

  it('types the retest beside the test week', () => {
    const both = withRound(typedSet, 'retest', { back_squat_3rm: { kg: 67.5 } }, '2026-02-27T10:00:00Z');
    expect(both.baseline.back_squat_3rm).toEqual({ kg: 60 });
    expect(both.retest.back_squat_3rm).toEqual({ kg: 67.5 });
  });

  it('stays with her plan through a save, out of the plan file and out of a duplicate', () => {
    const plan = { ...initialPlan(), name: 'Mia from week 1', coach: 'Coach', coachResults: typedSet };
    const def = builderToDefinition(plan, 1, null, '2026-12-06T10:00:00Z');
    expect(JSON.stringify(buildPlanFile(plan))).not.toContain('coachResults');
    expect(definitionToBuilder(def).coachResults).toEqual(typedSet);
    expect(copyPlan(plan, 'For Ana').coachResults).toBeUndefined();
  });
});
