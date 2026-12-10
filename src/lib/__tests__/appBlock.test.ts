import { describe, expect, it } from 'vitest';
import { isAppPlan } from '../planLibrary';
import {
  accessories,
  addedAsBuilder,
  addExercise,
  addLocalLine,
  applyAddedEdit,
  dayOf,
  linesLocked,
  testPrefixes,
  blankSession,
  blockDefinition,
  newBlockDefinition,
  BLOCK_FOR_SELF,
  blockCoachFor,
  blockForOf,
  blockPlanName,
  canRemoveLine,
  copySession,
  currentWeekIndex,
  deleteSession,
  editCovers,
  flatPhases,
  flatWeeks,
  fmtClock,
  herState,
  insertEveryWeek,
  insertSession,
  isMonday,
  isThisWeek,
  itemLine,
  nextMonday,
  parseClock,
  phoneStatus,
  removedLines,
  removedSessionsInWeek,
  removeLine,
  removeLocalLine,
  NO_INFO,
  phaseOfWeek,
  reportsBySession,
  sessionInfoOf,
  sessionMetas,
  sessionSlot,
  sessionSources,
  sessionsByDay,
  setSessionInfo,
  slugId,
  testValue,
  toggleRemoved,
  undoDrop,
  withInfo,
  withSwap,
  type BlockPlan,
  type BlockSession,
  type SetsItem,
} from '../appBlock';
import { newPart } from '../coachTemplates/model';
import { builderParts, withBuilderParts } from '../coachTemplates/portal';
import { templateTr } from '../coachTemplates/tr';

// A made-up two-slot block, three weeks: a test week and two training weeks.
const sess = (week: number, slot: string, label: string, day: number, lines: { ref?: string; text: string; edit?: string }[]) => ({
  id: `sc-w${String(week).padStart(2, '0')}-${slot}`,
  dayOfWeek: day,
  label,
  exercises: lines.map((l, i) => ({
    id: `sc-w${String(week).padStart(2, '0')}-${slot}-${i + 1}`,
    description: l.text,
    ...(l.ref ? { ref: l.ref } : {}),
    ...(l.edit ? { edit: l.edit } : {}),
  })),
});

const planOf = (over: Partial<BlockPlan> = {}): BlockPlan => ({
  id: 7,
  name: 'Test block',
  phases: [
    {
      weeks: [
        { weekStart: '2026-11-09', flag: 'test', plannedSessions: [sess(0, 'd0-a', 'Session A', 0, [{ text: 'Test day' }])] },
        {
          weekStart: '2026-11-16',
          plannedSessions: [
            sess(1, 'd0-a', 'Session A', 0, [
              { ref: 'squat', text: 'Squat: 3 x 5' },
              { ref: 'row', text: 'Row: 3 x 8' },
              { text: 'Easy bike 10 min' },
            ]),
            { ...sess(1, 'fl-swim', 'Easy swim', 5, [{ text: 'Swim 20 min' }]), floating: true, placed: false },
          ],
        },
      ],
    },
    {
      weeks: [
        {
          weekStart: '2026-11-23',
          plannedSessions: [
            sess(2, 'd0-a', 'Session A', 0, [
              { ref: 'squat', text: 'Squat: 3 x 5' },
              { ref: 'row', text: 'Row: 3 x 8' },
            ]),
            sess(2, 'd2-b', 'Session B', 2, [{ ref: 'plank', text: 'Plank: 3 x 30 s' }]),
          ],
        },
      ],
    },
  ],
  source: { id: 'test-block', v: 1, start: '2026-11-09' },
  ...over,
});

const item = (over: Partial<SetsItem> = {}): SetsItem => ({
  id: 'curl',
  name: 'Curl',
  measure: 'reps',
  sets: 3,
  reps: 10,
  restSec: 60,
  ...over,
});

describe('slots and scopes', () => {
  it('reads week and slot from a block session id', () => {
    expect(sessionSlot('sc-w03-d0-str')).toEqual({ week: 3, slot: 'd0-str' });
    expect(sessionSlot('c-abc')).toBeNull();
  });

  it('a slot scope covers its slot from the week on', () => {
    expect(editCovers({ slot: 'd0-a', from: 2 }, 'sc-w02-d0-a')).toBe(true);
    expect(editCovers({ slot: 'd0-a', from: 2 }, 'sc-w01-d0-a')).toBe(false);
    expect(editCovers({ slot: 'd0-a', from: 2 }, 'sc-w02-d2-b')).toBe(false);
    expect(editCovers({ session: 'sc-w01-d0-a' }, 'sc-w01-d0-a')).toBe(true);
  });

  it('numbers weeks from the test week', () => {
    const w = flatWeeks(planOf());
    expect(w.map((x) => [x.index, x.number, x.isTest])).toEqual([
      [0, 0, true],
      [1, 1, false],
      [2, 2, false],
    ]);
    const noTest = planOf();
    noTest.phases[0].weeks[0].flag = undefined;
    expect(flatWeeks(noTest)[0].number).toBe(1);
  });

  it('opens on the week today falls in', () => {
    const w = flatWeeks(planOf());
    expect(currentWeekIndex(w, '2026-11-01')).toBe(0);
    expect(currentWeekIndex(w, '2026-11-18')).toBe(1);
    expect(currentWeekIndex(w, '2027-01-01')).toBe(2);
  });

  it('keeps unplaced floating sessions out of the days', () => {
    const week = flatWeeks(planOf())[1].week;
    expect(sessionsByDay(week).map((d) => [d.day, d.sessions.map((s) => s.label)])).toEqual([[0, ['Session A']]]);
  });
});

describe('removing a line', () => {
  const plan = planOf();
  const a1 = flatWeeks(plan)[1].week.plannedSessions[0] as BlockSession;

  it('only block lines with a ref (or added ones) can go from a block session', () => {
    expect(canRemoveLine(a1, a1.exercises[0])).toBe(true);
    expect(canRemoveLine(a1, a1.exercises[2])).toBe(false);
    const mine = blankSession('c-1', 'Mine', ['Anything'], 1);
    expect(canRemoveLine(mine, mine.exercises[0])).toBe(true);
  });

  it('drops a block line from this session or from the slot on', () => {
    expect(removeLine(undefined, a1, a1.exercises[1], null)).toEqual({
      drop: [{ session: 'sc-w01-d0-a', ex: 'row' }],
    });
    expect(removeLine(undefined, a1, a1.exercises[1], 1)).toEqual({
      drop: [{ slot: 'd0-a', from: 1, ex: 'row' }],
    });
  });

  it('a slot drop takes in the narrower drops of the same exercise', () => {
    const edits = {
      drop: [
        { session: 'sc-w02-d0-a', ex: 'row' },
        { slot: 'd0-a', from: 2, ex: 'row' },
        { session: 'sc-w02-d0-a', ex: 'squat' },
      ],
    };
    expect(removeLine(edits, a1, a1.exercises[1], 1).drop).toEqual([
      { session: 'sc-w02-d0-a', ex: 'squat' },
      { slot: 'd0-a', from: 1, ex: 'row' },
    ]);
  });

  it('an add for this session alone is deleted with its drops', () => {
    const edits = {
      add: [{ session: 'sc-w01-d0-a', id: 'a1', item: item() }],
      drop: [{ session: 'sc-w01-d0-a', ex: 'squat' }],
    };
    const line = { id: 'x', description: 'Curl: 3 x 10', ref: 'curl', edit: 'a1' };
    expect(removeLine(edits, a1, line, null)).toEqual({ drop: [{ session: 'sc-w01-d0-a', ex: 'squat' }] });
  });

  it('an add for the slot is dropped here only, or deleted when removed from its first week on', () => {
    const edits = { add: [{ slot: 'd0-a', from: 1, id: 'a1', item: item() }] };
    const line = { id: 'x', description: 'Curl: 3 x 10', ref: 'curl', edit: 'a1' };
    expect(removeLine(edits, a1, line, null)).toEqual({
      add: edits.add,
      drop: [{ session: 'sc-w01-d0-a', ex: 'a1' }],
    });
    expect(removeLine(edits, a1, line, 1)).toEqual({});
    const a2 = flatWeeks(plan)[2].week.plannedSessions[0] as BlockSession;
    expect(removeLine(edits, a2, line, 2)).toEqual({
      add: edits.add,
      drop: [{ slot: 'd0-a', from: 2, ex: 'a1' }],
    });
  });

  it('undo takes that one drop back', () => {
    const edits = { drop: [{ session: 'sc-w01-d0-a', ex: 'row' }, { slot: 'd0-a', from: 1, ex: 'row' }] };
    expect(undoDrop(edits, { slot: 'd0-a', from: 1, ex: 'row' })).toEqual({
      drop: [{ session: 'sc-w01-d0-a', ex: 'row' }],
    });
  });

  it('lists what was taken out of a session, named', () => {
    const p = planOf({
      source: {
        id: 'test-block',
        edits: {
          drop: [
            { slot: 'd0-a', from: 1, ex: 'row' },
            { session: 'sc-w02-d0-a', ex: 'a1' },
            { session: 'sc-w01-d0-a', ex: 'squat' },
          ],
          add: [{ slot: 'd0-a', from: 1, id: 'a1', item: item() }],
        },
      },
    });
    expect(removedLines(p, 'sc-w02-d0-a', { row: 'Row' })).toEqual([
      { drop: { slot: 'd0-a', from: 1, ex: 'row' }, name: 'Row', fromWeek: 1 },
      { drop: { session: 'sc-w02-d0-a', ex: 'a1' }, name: 'Curl', fromWeek: null },
    ]);
  });
});

describe('adding an exercise', () => {
  const a1 = flatWeeks(planOf())[1].week.plannedSessions[0] as BlockSession;

  it('adds for this session or for the slot from the week on', () => {
    expect(addExercise(undefined, a1, 'a1', item(), null)).toEqual({
      add: [{ session: 'sc-w01-d0-a', id: 'a1', item: item() }],
    });
    expect(addExercise({ drop: [{ session: 'x', ex: 'y' }] }, a1, 'a2', item(), 1)).toEqual({
      drop: [{ session: 'x', ex: 'y' }],
      add: [{ slot: 'd0-a', from: 1, id: 'a2', item: item() }],
    });
  });

  it('writes the line she sees', () => {
    expect(itemLine(item({ rpe: '7', restSec: 90 }))).toBe('Curl: 3 x 10, RPE 7, rest 1:30');
    expect(itemLine(item({ reps: 6, repsHigh: 8, pct: [70, 75], restSec: 120, note: 'slow' }))).toBe(
      'Curl: 3 x 6-8, 70-75% e1RM, rest 2:00 (slow)',
    );
    expect(itemLine(item({ measure: 'time', reps: undefined, sec: 30, perSide: true, restSec: 0 }))).toBe(
      'Curl: 3 x 30 s per side',
    );
    expect(itemLine(item({ kg: 12.5, restSec: 45 }))).toBe('Curl: 3 x 10, 12.5 kg, rest 0:45');
  });

  it('reads and writes rest times', () => {
    expect(parseClock('1:30')).toBe(90);
    expect(parseClock('90')).toBe(90);
    expect(parseClock('45s')).toBe(45);
    expect(parseClock('1:75')).toBeNull();
    expect(parseClock('soon')).toBeNull();
    expect(fmtClock(125)).toBe('2:05');
  });

  it('makes an id from a free name', () => {
    expect(slugId('Wall sit')).toBe('wall-sit');
    expect(slugId('  Böse Übung! ')).toBe('bose-ubung');
    expect(slugId('!!!')).toBe('exercise');
  });
});

describe('deleted block sessions', () => {
  it('shows a deleted session with its label and day, from what was seen or its slot', () => {
    const before = planOf();
    const known = sessionMetas(before);
    const after = deleteSession(planOf({ source: { id: 'test-block', removed: ['sc-w02-d2-b', 'sc-w05-d0-a'] } }), 'sc-w02-d2-b');
    expect(removedSessionsInWeek(after, 2, known)).toEqual([
      { id: 'sc-w02-d2-b', label: 'Session B', dayOfWeek: 2, floating: false },
    ]);
    // Never seen here: takes the slot's label and day from another week.
    expect(removedSessionsInWeek(after, 5, sessionMetas(after))).toEqual([
      { id: 'sc-w05-d0-a', label: 'Session A', dayOfWeek: 0, floating: false },
    ]);
  });

  it('toggles an id in source.removed', () => {
    expect(toggleRemoved(['a'], 'b', true)).toEqual(['a', 'b']);
    expect(toggleRemoved(['a', 'b'], 'a', false)).toEqual(['b']);
    expect(toggleRemoved(undefined, 'a', true)).toEqual(['a']);
  });
});

describe('sessions the coach adds', () => {
  it('copies a session with fresh ids and nothing of hers', () => {
    const src: BlockSession = {
      ...(flatWeeks(planOf())[1].week.plannedSessions[0] as BlockSession),
      completedAt: '2026-11-16T10:00:00Z',
      effort: 7,
      workout: { id: 'plan:sc-w01-d0-a', name: 'Session A', blocks: [{ kind: 'sets', items: [{ id: 'squat' }] }] },
    };
    src.exercises[0] = { ...src.exercises[0], completedAt: '2026-11-16T10:00:00Z', edit: 'a9' };
    const c = copySession(src, 'c-x', 'any');
    expect(c.id).toBe('c-x');
    expect(c.completedAt).toBeNull();
    expect(c.effort).toBeUndefined();
    expect(c.floating).toBe(true);
    expect(c.placed).toBe(false);
    expect(c.workout?.id).toBe('plan:c-x');
    expect(c.exercises.map((e) => [e.id, e.completedAt, e.edit])).toEqual([
      ['c-x-1', null, undefined],
      ['c-x-2', null, undefined],
      ['c-x-3', null, undefined],
    ]);
    expect(c.exercises[0].ref).toBe('squat');
    // The original is untouched.
    expect(src.exercises[0].id).toBe('sc-w01-d0-a-1');
    expect(copySession(src, 'c-y', 3)).toMatchObject({ dayOfWeek: 3 });
    expect(copySession({ ...src, floating: true, placed: false }, 'c-z', 3).floating).toBeUndefined();
  });

  it('makes a blank session from text lines', () => {
    expect(blankSession('c-1', ' Mine ', ['Run 5 km', '', ' Stretch '], 4)).toEqual({
      id: 'c-1',
      dayOfWeek: 4,
      label: 'Mine',
      mode: 'general',
      completedAt: null,
      exercises: [
        { id: 'c-1-1', description: 'Run 5 km', completedAt: null },
        { id: 'c-1-2', description: 'Stretch', completedAt: null },
      ],
    });
  });

  it('inserts into a week and deletes again', () => {
    const s = blankSession('c-1', 'Mine', ['Run'], 1);
    const p = insertSession(planOf(), 2, s);
    expect(flatWeeks(p)[2].week.plannedSessions.map((x) => x.id)).toEqual(['sc-w02-d0-a', 'sc-w02-d2-b', 'c-1']);
    expect(flatWeeks(deleteSession(p, 'c-1'))[2].week.plannedSessions).toHaveLength(2);
  });

  it('adds and removes lines, keeping the workout in step', () => {
    const s: BlockSession = {
      ...blankSession('c-1', 'Mine', ['Warm up'], 1),
      workout: { id: 'plan:c-1', name: 'Mine', blocks: [{ kind: 'sets', items: [{ id: 'squat' }] }] },
    };
    let p = insertSession(planOf(), 1, s);
    p = addLocalLine(p, 'c-1', item({ pct: [60, 70] }), ['squat']);
    let got = flatWeeks(p)[1].week.plannedSessions.find((x) => x.id === 'c-1')!;
    expect(got.exercises[1]).toEqual({ id: 'c-1-2', description: 'Curl: 3 x 10, rest 1:00', completedAt: null, ref: 'curl' });
    expect(got.workout?.blocks).toEqual([{ kind: 'sets', items: [{ id: 'squat' }, item()] }]);
    p = removeLocalLine(p, 'c-1', 'c-1-2');
    got = flatWeeks(p)[1].week.plannedSessions.find((x) => x.id === 'c-1')!;
    expect(got.exercises).toHaveLength(1);
    expect(got.workout?.blocks).toEqual([{ kind: 'sets', items: [{ id: 'squat' }] }]);
  });
});

describe('how it works', () => {
  it('lists the accessories in the plan and those switched off', () => {
    const p = planOf({ source: { id: 'test-block', swaps: { squat: 'goblet' }, excluded: ['band'] } });
    expect(accessories(p, ['squat'])).toEqual(['row', 'plank', 'band']);
  });

  it('sets and clears one swap, keeping the others', () => {
    expect(withSwap({ squat: 'goblet', pull: 'band-pull' }, 'squat', null)).toEqual({ pull: 'band-pull' });
    expect(withSwap({ pull: 'band-pull' }, 'squat', 'goblet')).toEqual({ pull: 'band-pull', squat: 'goblet' });
  });
});

describe('her side', () => {
  const rows = [
    { exercise_id: 'sc-w01-d0-a', completed_at: '2026-11-16T09:00:00Z', rating: 7 },
    { exercise_id: 'sc-w01-d2-b', completed_at: null, rating: null },
    {
      exercise_id: '__plan',
      completed_at: null,
      updated_at: '2026-11-16T10:00:00Z',
      session: {
        kind: 'planState',
        v: 1,
        at: '2026-11-16T10:00:00Z',
        planUpdatedAt: '2026-11-15T08:00:00+00:00',
        testResults: { baseline: { squat3rm: { kg: 80, bad: 'x' } }, retest: {} },
        lifts: [{ id: 'squat', name: 'Squat', e1rm: 90, working: 70, next: 72.5 }, 'junk'],
      },
    },
  ];

  it('reads her reports by session', () => {
    const m = reportsBySession(rows);
    expect([...m.keys()]).toEqual(['sc-w01-d0-a']);
    expect(m.get('sc-w01-d0-a')).toEqual({ at: '2026-11-16T09:00:00Z', rating: 7 });
  });

  it('reads what her phone reported', () => {
    expect(herState(rows)).toEqual({
      at: '2026-11-16T10:00:00Z',
      planUpdatedAt: '2026-11-15T08:00:00+00:00',
      baseline: { squat3rm: { kg: 80 } },
      retest: {},
      lifts: [{ id: 'squat', name: 'Squat', e1rm: 90, working: 70, next: 72.5 }],
    });
    expect(herState(rows.slice(0, 2))).toBeNull();
  });

  it('says whether her phone has this version', () => {
    const s = herState(rows);
    expect(phoneStatus(s, '2026-11-15T08:00:00.000Z')).toBe('onPhone');
    expect(phoneStatus(s, '2026-11-15T09:00:00Z')).toBe('waiting');
    expect(phoneStatus(null, '2026-11-15T08:00:00Z')).toBe('none');
  });

  it('writes a test result with its unit', () => {
    const test = { id: 't', name: 'Squat 3RM', fields: [{ key: 'kg', unit: 'kg' }] };
    expect(testValue(test, { kg: 80 })).toBe('80 kg');
    expect(testValue(test, undefined)).toBeNull();
    const two = { id: 'h', name: 'Heart', fields: [{ key: 'rest', unit: 'bpm', label: 'Resting' }, { key: 'v', unit: 'ms', label: 'HRV' }] };
    expect(testValue(two, { rest: 52, v: 60 })).toBe('Resting 52 bpm · HRV 60 ms');
  });

  it('shows a sprint typed as a distance as her erg showed it', () => {
    const sprint = {
      id: 'sprint_30s',
      name: '30 s sprint',
      fields: [
        { key: 'peak', unit: 'W', label: 'Peak power', pace: {} },
        { key: 'avg', unit: 'W', label: 'Average power', pace: { sec: 30 } },
      ],
    };
    expect(testValue(sprint, { avg: 1186, avg_split: 66.6, avg_mi: 0.14 })).toBe('Average power 1186 W (0.14 mi in 30 s)');
    expect(testValue(sprint, { avg: 900, avg_mi: 0.2, avg_sec: 45 })).toBe('Average power 900 W (0.2 mi in 45 s)');
    expect(testValue(sprint, { avg: 359, avg_m: 151 })).toBe('Average power 359 W (151 m in 30 s)');
    expect(testValue(sprint, { peak: 900, avg: 720 })).toBe('Peak power 900 W · Average power 720 W');
  });
});

describe('saving and creating', () => {
  it('stamps the definition for the web without a builder model', () => {
    const p = { ...planOf(), library: { v: 1, editedOn: 'iphone', editedAt: 'x', portal: {} } } as BlockPlan;
    const d = blockDefinition(p, { studentId: 's1', name: 'Ana' }, '2026-11-07T10:00:00Z');
    expect(d.library).toEqual({ v: 1, editedOn: 'web', editedAt: '2026-11-07T10:00:00Z' });
    expect(d.coachFor).toEqual({ studentId: 's1', name: 'Ana' });
    expect(d.phases).toBe(p.phases);
  });

  it('gives a new block a real plan id, never the template’s 0', () => {
    const p = { ...planOf(), id: 0 } as BlockPlan;
    const d = newBlockDefinition(p, { studentId: 's1', name: 'Ana' }, '2026-11-08T10:00:00Z', 1762596000123);
    expect(d.id).toBe(1762596000123);
    expect(d.active).toBe(false);
    expect(d.coachFor).toEqual({ studentId: 's1', name: 'Ana' });
    expect(d.library).toEqual({ v: 1, editedOn: 'web', editedAt: '2026-11-08T10:00:00Z' });
  });

  it('a block for the coach is her own plan: no athlete, no coachFor, the block’s name', () => {
    // Philipp is his own coach and could not make one (2026-11-23).
    const me = blockForOf(BLOCK_FOR_SELF, [{ studentId: 's1', name: 'Ana' }])!;
    expect(me).toEqual({ self: true });
    expect(blockPlanName(me, 'S&C Base Block')).toBe('S&C Base Block');
    // Even a plan that came back with an athlete on it.
    const withAna = { ...planOf(), id: 0, coachFor: { studentId: 's1', name: 'Ana' } } as BlockPlan;
    const d = newBlockDefinition(withAna, blockCoachFor(me), '2026-11-23T07:00:00Z', 1763881200000);
    expect('coachFor' in d).toBe(false);
    expect(isAppPlan(d)).toBe(true);
  });

  it('a block for an athlete is her coach’s copy, named after her', () => {
    const ana = blockForOf('s1', [{ studentId: 's1', name: 'Ana' }])!;
    expect(blockPlanName(ana, 'S&C Base Block')).toBe('Ana · S&C Base Block');
    expect(blockCoachFor(ana)).toEqual({ studentId: 's1', name: 'Ana' });
    expect(blockForOf('', [{ studentId: 's1', name: 'Ana' }])).toBeNull();
  });

  it('picks and checks the test-week Monday', () => {
    expect(nextMonday('2026-11-07')).toBe('2026-11-09');
    expect(nextMonday('2026-11-09')).toBe('2026-11-09');
    expect(isMonday('2026-11-09')).toBe(true);
    expect(isMonday('2026-11-10')).toBe(false);
    expect(isMonday('nope')).toBe(false);
  });
});

describe('phases', () => {
  it('lays the weeks out by phase with their dates', () => {
    const p = planOf();
    p.phases[0].name = 'Start';
    p.phases[1].type = 'build';
    const ph = flatPhases(p);
    expect(ph.map((x) => [x.index, x.name, x.type, x.weeks.map((w) => w.number), x.start, x.end])).toEqual([
      [0, 'Start', null, [0, 1], '2026-11-09', '2026-11-22'],
      [1, '', 'build', [2], '2026-11-23', '2026-11-29'],
    ]);
    expect(phaseOfWeek(ph, 2)).toBe(1);
    expect(phaseOfWeek(ph, 9)).toBe(0);
  });

  it('knows whether today falls in a week', () => {
    const w = flatWeeks(planOf())[1];
    expect(isThisWeek(w, '2026-11-16')).toBe(true);
    expect(isThisWeek(w, '2026-11-22')).toBe(true);
    expect(isThisWeek(w, '2026-11-23')).toBe(false);
  });
});

describe('a session in every week', () => {
  const now = Date.UTC(2026, 10, 7);
  const base = `c-${now.toString(36)}`;

  it('gives each week from the start its own copy and ids', () => {
    const src: BlockSession = {
      ...(flatWeeks(planOf())[1].week.plannedSessions[0] as BlockSession),
      workout: { id: 'plan:sc-w01-d0-a', blocks: [] },
    };
    const p = insertEveryWeek(planOf(), 1, (id) => copySession(src, id, 2), now);
    const added = flatWeeks(p).map((w) => w.week.plannedSessions.filter((s) => s.id.startsWith('c-')));
    expect(added[0]).toEqual([]);
    expect(added[1].map((s) => [s.id, s.dayOfWeek, s.workout?.id, s.exercises[0].id])).toEqual([
      [`${base}-w1`, 2, `plan:${base}-w1`, `${base}-w1-1`],
    ]);
    expect(added[2].map((s) => s.id)).toEqual([`${base}-w2`]);
    // Deleting one leaves the other weeks' copies.
    const after = deleteSession(p, `${base}-w1`);
    expect(flatWeeks(after).flatMap((w) => w.week.plannedSessions.map((s) => s.id)).filter((id) => id.startsWith('c-'))).toEqual([
      `${base}-w2`,
    ]);
  });

  it('makes blank ones of a kind, floating when any day', () => {
    const p = insertEveryWeek(planOf(), 2, (id) => blankSession(id, 'Swim', ['Easy 20 min'], 'any', 'pool'), now);
    const s = flatWeeks(p)[2].week.plannedSessions.find((x) => x.id === `${base}-w2`)!;
    expect(s).toMatchObject({ mode: 'pool', floating: true, placed: false, label: 'Swim' });
  });
});

describe('sessions to copy from', () => {
  it('one per label, this week first, dry ones first', () => {
    const p = planOf();
    const w2 = p.phases[1].weeks[0].plannedSessions;
    w2.push({ ...blankSession('sc-w02-d4-t', 'Table', ['Hold table'], 4), mode: 'dry' });
    w2.push({ ...blankSession('sc-w02-d5-p', 'session a', ['Dup by label'], 5), mode: 'pool' });
    const got = sessionSources(p, 2).map((g) => [g.mode, g.sessions.map((s) => s.id)]);
    expect(got).toEqual([
      ['dry', ['sc-w02-d4-t']],
      ['general', ['sc-w02-d0-a', 'sc-w02-d2-b', 'sc-w01-fl-swim']],
    ]);
  });
});

describe('notes and target effort', () => {
  it('writes the plan builder fields, and leaves out empty ones', () => {
    const s = blankSession('c-1', 'Pool', ['8 x 50 m'], 2, 'pool', { notes: ' Easy, effort 5-6. \n', target: 5 });
    expect(s).toMatchObject({ sessionNotes: 'Easy, effort 5-6.', coachTarget: 5 });
    expect(s.effort).toBeUndefined();
    const plain = blankSession('c-2', 'Pool', ['8 x 50 m'], 2, 'pool');
    expect('sessionNotes' in plain || 'coachTarget' in plain).toBe(false);
    const cleared = withInfo(s, NO_INFO);
    expect('sessionNotes' in cleared || 'coachTarget' in cleared).toBe(false);
  });

  it('keeps a target to 1-10 whole numbers', () => {
    const s = blankSession('c-1', 'X', [], 0);
    expect(withInfo(s, { notes: '', target: 6.6 }).coachTarget).toBe(7);
    expect(withInfo(s, { notes: '', target: 11 }).coachTarget).toBeUndefined();
    expect(withInfo(s, { notes: '', target: 0 }).coachTarget).toBeUndefined();
    expect(sessionInfoOf({ ...s, coachTarget: 12, sessionNotes: 3 as unknown as string })).toEqual(NO_INFO);
  });

  it('a copy carries the original notes and target, which the coach can change', () => {
    const src = { ...blankSession('sc-w01-d4-t', 'CO2 table', ['Hold table'], 4, 'dry'), sessionNotes: 'Tidal breathing.', coachTarget: 6, effort: 8 };
    const c = copySession(src, 'c-x', 1);
    expect(sessionInfoOf(c)).toEqual({ notes: 'Tidal breathing.', target: 6 });
    expect(c.effort).toBeUndefined();
    expect(sessionInfoOf(withInfo(c, { notes: 'Comfortable.', target: null }))).toEqual({ notes: 'Comfortable.', target: null });
  });

  it('edits only the one session', () => {
    const now = Date.UTC(2026, 10, 7);
    let p = insertEveryWeek(planOf(), 1, (id) => blankSession(id, 'Swim', ['Easy'], 3, 'pool'), now);
    const ids = flatWeeks(p).flatMap((w) => w.week.plannedSessions.map((s) => s.id)).filter((id) => id.startsWith('c-'));
    expect(ids).toHaveLength(2);
    p = setSessionInfo(p, ids[0], { notes: 'Only this week.', target: 4 });
    const all = flatWeeks(p).flatMap((w) => w.week.plannedSessions);
    expect(sessionInfoOf(all.find((s) => s.id === ids[0])!)).toEqual({ notes: 'Only this week.', target: 4 });
    expect(sessionInfoOf(all.find((s) => s.id === ids[1])!)).toEqual(NO_INFO);
  });
});

describe('editing an added session in the builder layout', () => {
  const find = (p: ReturnType<typeof planOf>, id: string) =>
    flatWeeks(p).flatMap((w) => w.week.plannedSessions).find((x) => x.id === id)!;

  it('round-trips through the builder fields and writes what changed', () => {
    const s = blankSession('c-1', 'Pool', ['8 x 50 m', '4 x 25 m'], 2, 'pool', { notes: 'Easy.', target: 5 });
    const p = insertSession(planOf(), 1, { ...s, exercises: s.exercises.map((e, i) => (i === 0 ? { ...e, ref: 'swim' } : e)) });
    const b = addedAsBuilder(find(p, 'c-1'));
    expect(b).toMatchObject({ label: 'Pool', body: 'Easy.', coachTarget: 5, mode: 'pool', sessionType: '' });
    const next = applyAddedEdit(
      p,
      'c-1',
      {
        ...b,
        label: ' Pool, technique ',
        body: '',
        coachTarget: undefined,
        sessionType: 'DYN',
        exercises: [
          { ...b.exercises[0], description: '10 x 50 m' },
          { id: b.exercises[1].id, description: ' ' },
          { id: 'ex-new', description: 'Relax', dose: [{ unit: 'sets', value: '2' }] },
        ],
      },
      4,
    );
    const e = find(next, 'c-1');
    expect(e).toMatchObject({ label: 'Pool, technique', sessionType: 'DYN', dayOfWeek: 4 });
    expect('sessionNotes' in e || 'coachTarget' in e).toBe(false);
    // The line keeps its id and what hung on it; an empty one goes; a dose is written into the text.
    expect(e.exercises.map((x) => x.id)).toEqual([s.exercises[0].id, 'ex-new']);
    expect(e.exercises[0]).toMatchObject({ description: '10 x 50 m', ref: 'swim' });
    expect(e.exercises[1].description).toMatch(/^Relax · /);
  });

  it('keeps the lines of a workout copy, the rest still changes', () => {
    const src = { ...blankSession('sc-w01-d0-str', 'Strength A', ['Back squat: 3 x 5'], 0, 'general'), workout: { id: 'plan:sc-w01-d0-str', blocks: [] } };
    const p = insertSession(planOf(), 1, copySession(src, 'c-w', 0));
    const c = find(p, 'c-w');
    expect(linesLocked(c)).toBe(true);
    const next = find(applyAddedEdit(p, 'c-w', { ...addedAsBuilder(c), label: 'Strength A, light', exercises: [] }, 'any'), 'c-w');
    expect(next.exercises.map((x) => x.description)).toEqual(['Back squat: 3 x 5']);
    expect(next).toMatchObject({ label: 'Strength A, light', floating: true, placed: false });
    expect(dayOf(next)).toBe('any');
  });

  // Reported 2026-11-21 (by reading the code): "+ Dry table" and "+ Fitness
  // programme" were offered here, but the save kept neither the table, the
  // programme nor the line's mark, so her phone had no START button.
  it('keeps a dry table and a fitness programme the coach adds, and reads them back', () => {
    const OPTS = { author: 'Coach', t: templateTr('en') };
    const p = insertSession(planOf(), 1, blankSession('c-1', 'Breath work', ['Stretch'], 2, 'dry'));
    const b = addedAsBuilder(find(p, 'c-1'));
    const withParts = { ...b, ...withBuilderParts(b, [newPart('dry'), newPart('program')], OPTS) };
    const next = applyAddedEdit(p, 'c-1', withParts, 2);
    const e = find(next, 'c-1');
    expect((e.coachRun as { program?: { type?: string } } | undefined)?.program?.type).toBe('training_program');
    expect(e.workout?.id).toBe('plan:c-1');
    expect(e.exercises.map((x) => [x.description, x.run])).toEqual([
      ['Stretch', undefined],
      ['3 × [Rest 1:30 · Hold 2:00]', 'dry'],
      ['3 × [ 45s, rest 15s]', 'program'],
    ]);
    // A coach's programme is not a block workout: the editor stays open for it.
    expect(linesLocked(e)).toBe(false);
    // Opened again, the editor finds both parts.
    const again = addedAsBuilder(e);
    expect(builderParts(again).parts.map((x) => x.exercise.kind)).toEqual(['dry', 'program']);
    expect(again.exercises.map((x) => x.run)).toEqual([undefined, 'dry', 'program']);
    // Both taken out again: nothing of them is left for the phone.
    const bare = find(applyAddedEdit(next, 'c-1', { ...again, ...withBuilderParts(again, [], OPTS) }, 2), 'c-1');
    expect('coachRun' in bare || 'workout' in bare).toBe(false);
    expect(bare.exercises.map((x) => x.description)).toEqual(['Stretch']);
  });

  it('keeps the breathwork the coach adds, and reads it back', () => {
    const OPTS = { author: 'Coach', t: templateTr('en') };
    const p = insertSession(planOf(), 1, blankSession('c-1', 'Evening routine', ['Stretch'], 2, 'dry'));
    const b = addedAsBuilder(find(p, 'c-1'));
    const e = find(applyAddedEdit(p, 'c-1', { ...b, ...withBuilderParts(b, [newPart('breath')], OPTS) }, 2), 'c-1');
    expect(e.exercises.map((x) => x.run)).toEqual([undefined, 'breath']);
    const again = addedAsBuilder(e);
    expect(builderParts(again).parts.map((x) => x.exercise.kind)).toEqual(['breath']);
    expect(again.exercises.map((x) => x.run)).toEqual([undefined, 'breath']);
  });

  it('an exercise from the list next to a programme is one more line, not part of it', () => {
    const OPTS = { author: 'Coach', t: templateTr('en') };
    const p = insertSession(planOf(), 1, blankSession('c-1', 'Circuit', [], 2));
    const b = addedAsBuilder(find(p, 'c-1'));
    const withProg = applyAddedEdit(p, 'c-1', { ...b, ...withBuilderParts(b, [newPart('program')], OPTS) }, 2);
    const workout = find(withProg, 'c-1').workout;
    const added = addLocalLine(withProg, 'c-1', item(), []);
    expect(find(added, 'c-1').workout).toEqual(workout);
    expect(find(added, 'c-1').exercises.map((x) => x.ref)).toEqual([undefined, 'curl']);
    const line = find(added, 'c-1').exercises[1];
    expect(find(removeLocalLine(added, 'c-1', line.id), 'c-1').workout).toEqual(workout);
  });

  it('leaves the workout of a block copy alone when the builder sends none', () => {
    const src = { ...blankSession('sc-w01-d0-str', 'Strength A', ['Back squat: 3 x 5'], 0, 'general'), workout: { id: 'plan:sc-w01-d0-str', blocks: [{ kind: 'sets', items: [{ id: 'squat' }] }] } };
    const p = insertSession(planOf(), 1, copySession(src, 'c-w', 0));
    const c = find(p, 'c-w');
    const b = addedAsBuilder(c);
    expect(b.app).toBeUndefined();
    const next = find(applyAddedEdit(p, 'c-w', { ...b, label: 'Strength A, light' }, 0), 'c-w');
    expect(next.workout).toEqual(c.workout);
  });

  it("keeps each test line's name in front, the text after it is the coach's", () => {
    const tests = [{ id: 'back_squat_3rm', name: 'Back squat 3RM', fields: [] }];
    const s = { ...blankSession('c-t', 'Tests', ['Back squat 3RM: Work up to a clean 3RM', 'Warm up well'], 1), tests: ['back_squat_3rm'] };
    expect(testPrefixes(tests, s)).toEqual({ [s.exercises[0].id]: 'Back squat 3RM:' });
    expect(testPrefixes(tests, { ...s, tests: [] })).toEqual({});
  });
});
