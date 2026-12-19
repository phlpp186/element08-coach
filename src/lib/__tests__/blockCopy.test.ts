import { describe, expect, it } from 'vitest';
import { flatWeeks, type BlockPlan, type BlockSession, type HerState } from '../appBlock';
import {
  blockToBuilder,
  fillFromTests,
  firstCopyWeek,
  herNumbers,
  herNumbersLine,
  kgText,
  tableParts,
  zoneText,
  type CopyOptions,
} from '../blockCopy';
import { builderParts, withBuilderParts } from '../coachTemplates/portal';
import { builderToDefinition, definitionToBuilder, isAppPlan } from '../planLibrary';
import type { Tr } from '../coachTemplates/deliver';
import { templateTr } from '../coachTemplates/tr';

// Everything here is invented: a toy block in the shape the block service
// returns (the real block is never in this repo).

const sq = (sets: number, pct: [number, number]) => ({
  id: 'back-squat',
  name: 'Back squat',
  measure: 'reps',
  sets,
  reps: 5,
  repsHigh: 6,
  restSec: 150,
  rpe: '7',
  pct,
});

function strength(week: number, pct: [number, number], extra: Partial<BlockSession> = {}): BlockSession {
  const id = `sc-w0${week}-d0-str`;
  return {
    id,
    dayOfWeek: 0,
    label: 'Strength A',
    mode: 'general',
    completedAt: null,
    exercises: [
      {
        id: `${id}-1`,
        description: `Back squat: 3 x 5-6, RPE 7, ${pct[0]}-${pct[1]}% e1RM, rest 2:30`,
        ref: 'back-squat',
        target: { e1rm: { ex: 'back-squat', pct } },
      },
      { id: `${id}-2`, description: 'Farmer carry: 2 x 30 m, rest 1:30', ref: 'farmer-carry' },
      { id: `${id}-3`, description: 'Zone 2 bike: 10 min after', target: { zone: 2 } },
    ],
    workout: {
      id: `plan:${id}`,
      name: 'Strength A',
      blocks: [
        {
          kind: 'sets',
          items: [
            sq(3, pct),
            { id: 'farmer-carry', name: 'Farmer carry', measure: 'distance', sets: 2, m: 30, restSec: 90 },
            { id: 'copenhagen-plank', name: 'Copenhagen plank', measure: 'time', sets: 2, sec: 20, restSec: 60, perSide: true },
          ],
        },
        { kind: 'timed', segments: [{ kind: 'steady', sec: 600, zone: '2' }] },
      ],
    },
    sessionNotes: 'Same weights as last week.',
    ...extra,
  };
}

function week(n: number, start: string, sessions: BlockSession[], extra: Record<string, unknown> = {}) {
  return { weekStart: start, focus: n === 0 ? 'Tests' : `Week ${n} focus`, intensity: 6, notes: '', plannedSessions: sessions, ...extra };
}

const intervals = (n: number): BlockSession => ({
  id: `sc-w0${n}-d1-int`,
  dayOfWeek: 1,
  label: 'Intervals',
  mode: 'general',
  completedAt: null,
  exercises: [{ id: 'i1', description: '4 x 30 s hard at about 90% of your sprint power', target: { power: 90 } }],
  workout: {
    id: `plan:sc-w0${n}-d1-int`,
    blocks: [
      {
        kind: 'timed',
        segments: [
          { kind: 'warmup', sec: 600, zone: '1', open: true },
          { kind: 'hard', sec: 30, powerPct: 90 },
          { kind: 'easy', sec: 30, zone: '1' },
          { kind: 'sprint', sec: 30 },
        ],
      },
    ],
  },
});

const co2 = (n: number): BlockSession => ({
  id: `sc-w0${n}-d2-dry`,
  dayOfWeek: 2,
  label: 'Morning: CO2 table',
  mode: 'dry',
  sessionType: 'co2_table',
  dryRun: 'co2',
  completedAt: null,
  exercises: [{ id: 'c1', description: 'CO2 table: 8 holds at about 50% of your dry static' }],
});

const water = (n: number, k: number): BlockSession => ({
  id: `sc-w0${n}-d3-water${k}`,
  dayOfWeek: 3,
  label: 'Easy pool session',
  mode: 'pool',
  floating: true,
  placed: false,
  optional: true,
  completedAt: null,
  sessionNotes: 'Optional, on a day that suits you.',
  exercises: [{ id: `w${k}`, description: 'Easy DYN, technique' }],
});

const staticByFeel = (n: number): BlockSession => ({
  id: `sc-w0${n}-d6-sta`,
  dayOfWeek: 6,
  label: 'Dry static',
  mode: 'dry',
  floating: true,
  placed: false,
  completedAt: null,
  exercises: [{ id: 's1', description: 'One dry static by feel' }],
});

const plan: BlockPlan = {
  id: 7,
  name: 'Toy Block',
  phases: [
    { id: 'p0', name: 'Test week', type: 'transition', weeks: [week(0, '2026-11-02', [], { flag: 'test' })] },
    {
      id: 'p1',
      name: 'Phase 1: Base',
      type: 'base',
      weeks: [
        week(1, '2026-11-09', [strength(1, [70, 75])]),
        week(2, '2026-11-16', [strength(2, [70, 75])]),
        week(3, '2026-11-23', [strength(3, [75, 80])]),
      ],
    },
    {
      id: 'p2',
      name: 'Phase 2: Build',
      type: 'build',
      weeks: [
        week(4, '2026-11-30', [strength(4, [75, 80]), intervals(4), co2(4), water(4, 1), water(4, 2), staticByFeel(4)], {
          flag: 'deload',
          notes: 'Deload week.',
        }),
        week(5, '2026-12-07', [strength(5, [80, 85]), { ...strength(5, [80, 85]), id: 'sc-w05-d4-str', dayOfWeek: 4 }]),
      ],
    },
  ],
  source: { id: 'toy-block', v: 1 },
  tests: [
    { id: 'squat_3rm', name: 'Squat 3RM', fields: [{ key: 'kg', unit: 'kg' }], derives: { e1rm: 'back-squat' } },
    { id: 'tt', name: 'Time trial', fields: [{ key: 'lthr', unit: 'bpm' }], derives: { lthr: true } },
    { id: 'sprint', name: 'Sprint', fields: [{ key: 'avg', unit: 'W' }], derives: { power: true } },
    { id: 'static', name: 'Dry static', fields: [{ key: 's', unit: 's' }], derives: { static: true } },
  ] as unknown as BlockPlan['tests'],
  daily: [
    {
      id: 'sc-daily',
      dayOfWeek: 0,
      label: 'Daily mobility (10 min)',
      exercises: [
        { id: 'd1', description: 'Open book: 2 x 8 per side' },
        { id: 'd2', description: 'Hip flexor stretch: 2 x 45 s' },
      ],
    },
  ],
  coachFor: { studentId: 'mia', name: 'Mia' },
};

const her: HerState = {
  at: '2026-11-28T18:00:00Z',
  planUpdatedAt: null,
  baseline: { tt: { lthr: 170 }, sprint: { avg: 400 }, static: { s: 200 } },
  retest: {},
  lifts: [
    { id: 'back-squat', name: 'Back squat', e1rm: 70, working: 80, next: 62.5 },
    { id: 'weighted-pull-up', name: 'Weighted pull-up', e1rm: 110, working: 110, next: null },
  ],
};

const t: Tr = templateTr('en');
const opts = (over: Partial<CopyOptions> = {}): CopyOptions => ({
  fromIndex: 4,
  name: 'Mia from week 4',
  author: 'Coach',
  her,
  today: '2026-11-29',
  tr: (s) => s,
  t,
  ...over,
});

const sessionsOf = (p: ReturnType<typeof blockToBuilder>) => p.phases.flatMap((ph) => ph.weeks.flatMap((w) => w.sessions));

describe('her numbers', () => {
  it('reads the working e1RM over week 0, and results from the first round, else the retest', () => {
    const n = herNumbers({ ...her, baseline: { tt: { lthr: 170 } }, retest: { static: { s: 180 } } }, plan.tests ?? []);
    expect(n.lifts.get('back-squat')).toEqual({ e1rm: 80, next: 62.5 });
    expect(n.lthr).toBe(170);
    expect(n.staticSec).toBe(180);
    expect(n.sprintAvg).toBeNull();
  });

  it("writes zones and kg as her phone does", () => {
    expect(zoneText(1, 170)).toBe('< 138');
    expect(zoneText(4, 170)).toBe('160-168');
    expect(zoneText(5, 170)).toBe('170+');
    expect(kgText([60, 60])).toBe('60 kg');
    expect(kgText([57.5, 60])).toBe('57.5-60 kg');
  });
});

describe('first week to copy', () => {
  const weeks = flatWeeks(plan);
  it('is the week today falls in, or the next one on its Sunday', () => {
    expect(firstCopyWeek(weeks, '2026-11-25')).toBe(3);
    expect(firstCopyWeek(weeks, '2026-11-29')).toBe(4);
    expect(firstCopyWeek(weeks, '2026-11-30')).toBe(4);
    expect(firstCopyWeek(weeks, '2027-03-01')).toBe(5);
  });
});

describe('block to a normal plan', () => {
  it('starts at the picked week, keeps the phases left, with fresh ids', () => {
    const p = blockToBuilder(plan, opts());
    expect(p.kind).toBe('season');
    expect(p.startDate).toBe('2026-11-30');
    expect(p.phases.map((ph) => [ph.name, ph.type, ph.weeks.length])).toEqual([['Phase 2: Build', 'build', 2]]);
    expect(p.phases[0].weeks[0].focus).toBe('Week 4 focus');
    expect(sessionsOf(p).every((s) => !s.id.startsWith('sc-'))).toBe(true);
    expect(p.description).toContain('Copied from Toy Block, week 4.');
    expect(p.description).toContain('Back squat e1RM 80 kg');
    // No line loads the pull-up by %: its body-and-load e1RM is left out.
    expect(p.description).not.toContain('pull-up');
  });

  it("writes her kg into % lines: her next weight first, then her e1RM's band", () => {
    const [w4, w5] = sessionsOf(blockToBuilder(plan, opts())).filter((s) => s.label === 'Strength A');
    expect(w4.body).toContain('Same weights as last week.');
    expect(w4.body).toContain('Back squat: 3 x 5-6, RPE 7, 62.5 kg (75-80% e1RM), rest 2:30');
    // 80 x 80-85 % = 64-68, to the plate.
    expect(w5.body).toContain('65-67.5 kg (80-85% e1RM)');
    expect(w4.body).toContain('Zone 2 bike: 10 min after (Zone 2: 138-151 bpm)');
  });

  it('keeps the % when her phone sent no numbers', () => {
    const s = sessionsOf(blockToBuilder(plan, opts({ her: null })))[0];
    expect(s.body).toContain('75-80% e1RM, rest 2:30');
    expect(s.body).not.toContain(' kg');
  });

  it('turns a lift workout into a program: a part per exercise, its sets as rounds', () => {
    const s = sessionsOf(blockToBuilder(plan, opts()))[0];
    const w = s.app?.workout as unknown as { id: string; programme: boolean; blocks: Record<string, unknown>[] };
    expect(w.id).toBe(`plan:${s.id}`);
    expect(w.programme).toBe(true);
    // A part with one exercise runs as that exercise's straight sets.
    const first = (b: Record<string, unknown>) => (b.items as Record<string, unknown>[])[0];
    expect(w.blocks.map((b) => [b.kind, b.rounds, first(b).sets])).toEqual([
      ['sets', undefined, 3],
      ['sets', undefined, 2],
      ['sets', undefined, 2],
      ['sets', undefined, 1],
    ]);
    expect(first(w.blocks[0])).toMatchObject({ id: 'back-squat', measure: 'reps', reps: 5, repsHigh: 6, restSec: 150 });
    expect(first(w.blocks[3])).toMatchObject({ name: 'Zone 2 (138-151 bpm)', measure: 'time', sec: 600 });
    // Her lines are the notes now; the session's lines are the program's.
    expect(s.exercises.length).toBeGreaterThan(0);
    expect(s.exercises.every((e) => e.run === 'program')).toBe(true);
  });

  it('starts her "% e1RM" lifts at her kg with "↑ auto" on, the others at her last weight', () => {
    const items = (p: ReturnType<typeof blockToBuilder>, label: string, i: number) =>
      (sessionsOf(p).filter((s) => s.label === label)[i].app?.workout as unknown as {
        blocks: { items?: Record<string, unknown>[]; moves?: Record<string, unknown>[] }[];
      }).blocks.map((b) => (b.items ?? b.moves)![0]);
    const p = blockToBuilder(plan, opts());
    const [w4squat, carry, plank] = items(p, 'Strength A', 0);
    // Week 4 is a deload: her next weight, held. Week 5: her e1RM's band
    // (low end), going up.
    expect(w4squat).toMatchObject({ id: 'back-squat', startKg: 62.5 });
    expect(w4squat).not.toHaveProperty('autoStep');
    expect(items(p, 'Strength A', 1)[0]).toMatchObject({ startKg: 65, autoStep: 2.5 });
    expect(carry).not.toHaveProperty('autoStep');
    expect(plank).not.toHaveProperty('autoStep');
    // Her plan's weight jump is the step.
    const small = blockToBuilder({ ...plan, source: { id: 'toy-block', kgStep: 1.25 } }, opts());
    expect(items(small, 'Strength A', 1)[0]).toMatchObject({ autoStep: 1.25 });
    // No numbers from her phone: "↑ auto" on, no start weight.
    const bare = items(blockToBuilder(plan, opts({ her: null })), 'Strength A', 1)[0];
    expect(bare).toMatchObject({ autoStep: 2.5 });
    expect(bare).not.toHaveProperty('startKg');
  });

  it('names timed segments with her targets', () => {
    const s = sessionsOf(blockToBuilder(plan, opts())).find((x) => x.label === 'Intervals')!;
    const moves = ((s.app?.workout as unknown as { blocks: { moves: { name: string; sec: number }[] }[] }).blocks[0].moves).map(
      (m) => [m.name, m.sec],
    );
    expect(moves).toEqual([
      ['Warm-up, Zone 1 (< 138 bpm)', 600],
      ['Hard, 90% sprint power (360 W)', 30],
      ['Easy, Zone 1 (< 138 bpm)', 30],
      ['Sprint, all out', 30],
    ]);
    expect(s.body).toContain('(90%: 360 W)');
  });

  // Philipp chose 1A + 2B of the app's docs/mockups/sprint-distance-options.html (2026-12-05).
  it('her sprint typed in miles: a distance per rep, as her phone shows it', () => {
    const paced = {
      ...plan,
      tests: (plan.tests ?? []).map((x) => (x.id === 'sprint' ? { ...x, fields: [{ key: 'avg', unit: 'W', pace: { sec: 30 } }] } : x)),
    };
    const miles: HerState = { ...her, baseline: { ...her.baseline, sprint: { avg: 1186, avg_split: 66.6, avg_mi: 0.14 } } };
    expect(herNumbers(miles, paced.tests ?? []).sprintDist).toEqual({ unit: 'mi', dist: 0.14, sec: 30 });
    const p = blockToBuilder(paced, opts({ her: miles }));
    const s = sessionsOf(p).find((x) => x.label === 'Intervals')!;
    const moves = (s.app?.workout as unknown as { blocks: { moves: { name: string }[] }[] }).blocks[0].moves.map((m) => m.name);
    // 90% of the power is 96.5% of the distance.
    expect(moves).toContain('Hard, 90% sprint power (0.135 mi in 30 s)');
    expect(s.body).toContain('(90%: 0.135 mi per 30 s)');
    expect(herNumbersLine(p, miles, (x) => x)).toContain('sprint 0.140 mi in 30 s');
    // Timed over a set distance: 0.20 mi in 45 s is 0.133 mi in 30 s.
    const timed: HerState = { ...her, baseline: { sprint: { avg: 900, avg_mi: 0.2, avg_sec: 45 } } };
    expect(herNumbers(timed, paced.tests ?? []).sprintDist?.dist).toBeCloseTo(0.1333, 4);
    // In metres, metres; a split stays a split.
    const metres: HerState = { ...her, baseline: { sprint: { avg: 359, avg_m: 151 } } };
    const ms = sessionsOf(blockToBuilder(paced, opts({ her: metres }))).find((x) => x.label === 'Intervals')!;
    expect(ms.body).toContain('(90%: 146 m per 30 s)');
    const split: HerState = { ...her, baseline: { sprint: { avg: 1186, avg_split: 66.6 } } };
    expect(herNumbers(split, paced.tests ?? []).sprintDist).toBeNull();
    expect(sessionsOf(blockToBuilder(paced, opts({ her: split }))).find((x) => x.label === 'Intervals')!.body).toContain('(90%: 1:09 /500 m)');
  });

  it('sizes a CO2 table from her dry static, and leaves it as text without one', () => {
    const s = sessionsOf(blockToBuilder(plan, opts())).find((x) => x.sessionType === 'co2_table')!;
    const groups = (s.app?.coachRun?.program as { content: { groups: { blocks: { type: string; seconds: number }[] }[] } }).content.groups;
    expect(groups).toHaveLength(8);
    expect(groups[0].blocks).toEqual([
      { type: 'Rest', seconds: 120 },
      { type: 'Hold', seconds: 100 },
    ]);
    expect(groups[7].blocks[0].seconds).toBe(15);
    expect(s.exercises.every((e) => e.run === 'dry')).toBe(true);

    const bare = sessionsOf(blockToBuilder(plan, opts({ her: { ...her, baseline: {} } }))).find((x) => x.sessionType === 'co2_table')!;
    // No table to run yet: "Fill from her tests" sizes it once her static is in.
    expect(bare.app).toEqual({ coachFill: { table: 'co2' } });
    expect(bare.exercises.map((e) => e.description)).toEqual(['CO2 table: 8 holds at about 50% of your dry static']);
  });

  it('puts optional "any day" sessions and the daily list in the week notes', () => {
    const w4 = blockToBuilder(plan, opts()).phases[0].weeks[0];
    expect(w4.sessions.some((s) => s.label.startsWith('Easy pool'))).toBe(false);
    expect(w4.notes).toContain('Deload week.');
    expect(w4.notes).toContain('Daily mobility (10 min), every day:\n• Open book: 2 x 8 per side\n• Hip flexor stretch: 2 x 45 s');
    expect(w4.notes).toContain('Optional this week, on a day that suits you:\n• Easy pool session: Easy DYN, technique\n• Easy pool session: Easy DYN, technique');
    // The same rule once, not per session.
    expect(w4.notes.match(/Optional, on a day that suits you\./g)).toHaveLength(1);
    // Not optional: it keeps its day.
    expect(w4.sessions.find((s) => s.label === 'Dry static')?.dayOfWeek).toBe(6);
    expect(blockToBuilder(plan, opts()).phases[0].weeks[1].notes).toContain('Daily mobility (10 min)');
  });

  it('opens in the builder: the saved plan is not app-only and reads back with its programs', () => {
    const p = blockToBuilder(plan, opts());
    const def = builderToDefinition(p, 1, null, '2026-11-29T10:00:00Z');
    expect(isAppPlan(def)).toBe(false);
    const sessions = (def.phases as { weeks: { plannedSessions: { id: string; workout?: { id: string } }[] }[] }[]).flatMap((ph) =>
      ph.weeks.flatMap((w) => w.plannedSessions),
    );
    for (const s of sessions) if (s.workout) expect(s.workout.id).toBe(`plan:${s.id}`);
    // Without the web's own copy, the app's Plan alone still reads back.
    const { library: _stamp, ...appSide } = def;
    const back = definitionToBuilder(appSide);
    expect(back.phases.flatMap((ph) => ph.weeks.flatMap((w) => w.sessions)).filter((s) => s.app?.workout)).toHaveLength(4);
  });
});

describe('her phone runs it as the block did (her first session, 2026-11-30)', () => {
  // What her phone plays for the first Strength A after the copy.
  const played = () => {
    const s = sessionsOf(blockToBuilder(plan, opts())).find((x) => x.label === 'Strength A')!;
    return (s.app?.workout as unknown as {
      blocks: { kind: string; rounds?: number; restAfterSec?: number; items?: Record<string, unknown>[] }[];
    }).blocks;
  };

  it('counts each exercise\'s sets 1, 2, 3 of 3, not "Set 1 of 1" round by round', () => {
    const [squat, carry, plank] = played();
    expect([squat.kind, squat.rounds, squat.items!.length, squat.items![0].sets]).toEqual(['sets', undefined, 1, 3]);
    expect([carry.items![0].sets, plank.items![0].sets]).toEqual([2, 2]);
  });

  it('holds the Copenhagen plank on each side', () => {
    const plank = played()[2].items![0];
    expect(plank).toMatchObject({ id: 'copenhagen-plank', measure: 'time', sec: 20, perSide: true });
    expect(played()[0].items![0]).not.toHaveProperty('perSide');
  });

  it('rests 3:00 between exercises (Philipp: "3min default for now")', () => {
    expect(played().map((b) => b.restAfterSec)).toEqual([180, 180, 180, 180]);
  });
});

describe('where the copy starts', () => {
  it('can start at the test week, for a new athlete', () => {
    const p = blockToBuilder(plan, opts({ fromIndex: 0, her: null }));
    expect(p.startDate).toBe('2026-11-02');
    expect(p.phases.map((ph) => [ph.name, ph.weeks.length])).toEqual([
      ['Test week', 1],
      ['Phase 1: Base', 3],
      ['Phase 2: Build', 2],
    ]);
    expect(p.description).toContain('week 0.');
  });

  it('starts on any day: every session moves by the same number of days', () => {
    // Week 4 starts Monday 30 Nov; start it on Thursday 3 Dec instead.
    const p = blockToBuilder(plan, opts({ startDate: '2026-12-03' }));
    expect(p.startDate).toBe('2026-12-03');
    const weeks = p.phases.flatMap((ph) => ph.weeks);
    const days = weeks.map((w) => w.sessions.map((x) => `${x.dayOfWeek} ${x.label}`));
    expect(days).toEqual([
      // Mon, Tue, Wed of week 4 -> Thu, Fri, Sat.
      ['3 Strength A', '4 Intervals', '5 Morning: CO2 table'],
      // Week 4's Sunday -> Wednesday; week 5's Monday -> Thursday.
      ['2 Dry static', '3 Strength A'],
      // Week 5's Friday -> Monday.
      ['0 Strength A'],
    ]);
    // A calendar week takes the block week that starts in it; the last runs on.
    expect(weeks.map((w) => w.focus)).toEqual(['Week 4 focus', 'Week 5 focus', 'Week 5 focus']);
    // Her next weight still goes on her first squat after today.
    expect(weeks[0].sessions[0].body).toContain('62.5 kg (75-80% e1RM)');
  });

  it('can start before the week\'s Monday too', () => {
    const p = blockToBuilder(plan, opts({ startDate: '2026-11-28' }));
    const first = p.phases[0].weeks[0].sessions[0];
    expect([p.startDate, first.dayOfWeek, first.label]).toEqual(['2026-11-28', 5, 'Strength A']);
  });
});

describe('table parts', () => {
  it('builds an O2 table rising from 50 to 80 % of the static', () => {
    const parts = tableParts('o2', 200)!;
    const holds = parts.map((b) => (b.exercise.kind === 'dry' ? b.exercise.rows[1].seconds : 0));
    expect(holds[0]).toBe(100);
    expect(holds[7]).toBe(160);
    expect(tableParts('static', 200)).toBeNull();
  });

  it('the bike exhale holds are FRC on the set, where her app reads it', () => {
    const [b] = tableParts('bikeExhale', null)!;
    expect(b.exercise).toMatchObject({ kind: 'dry', lungVol: 'FRC' });
  });
});

// ── A new athlete: tests on her phone, then "Fill from her tests" ────────────

describe('a new athlete from the test week (1A + 2A of test-results-options.html)', () => {
  const testSession: BlockSession = {
    id: 'sc-w00-d2-test',
    dayOfWeek: 2,
    label: 'Tests: strength',
    mode: 'general',
    completedAt: null,
    exercises: [{ id: 't1', description: 'Squat 3RM: work up to a clean 3RM' }],
    tests: ['squat_3rm'],
    testRound: 'baseline',
  };
  const withTests: BlockPlan = {
    ...plan,
    phases: plan.phases!.map((ph, i) =>
      i === 0 ? { ...ph, weeks: [week(0, '2026-11-02', [testSession], { flag: 'test' })] } : ph,
    ),
  };
  const fresh = () => blockToBuilder(withTests, opts({ fromIndex: 0, her: null }));
  // Her test week results, as her phone sends them (no e1RM: 3RM x 1.08).
  const results: HerState = {
    at: '2026-11-08T18:00:00Z',
    planUpdatedAt: null,
    baseline: { squat_3rm: { kg: 60 }, tt: { lthr: 166 }, sprint: { avg: 278 }, static: { s: 180 } },
    retest: {},
    lifts: [],
  };
  const fillOpts = { author: 'Coach', today: '2026-11-08', tr: (x: string) => x, t };
  const session = (p: ReturnType<typeof blockToBuilder>, label: string, i = 0) =>
    sessionsOf(p).filter((x) => x.label === label)[i];
  const items = (s: ReturnType<typeof session>) =>
    builderParts(s).parts.flatMap((b) => (b.exercise.kind === 'program' ? b.exercise.items : []));

  it('keeps the tests on the plan and the test session, through a save', () => {
    const p = fresh();
    expect(p.tests?.map((x) => x.id)).toEqual(['squat_3rm', 'tt', 'sprint', 'static']);
    expect(session(p, 'Tests: strength').app).toMatchObject({ tests: ['squat_3rm'], testRound: 'baseline' });
    const def = builderToDefinition(p, 1, null, '2026-11-01T10:00:00Z') as {
      coachTests?: unknown[];
      phases: { weeks: { plannedSessions: Record<string, unknown>[] }[] }[];
    };
    // What her phone reads: the plan's tests, the session's tests and round.
    expect(def.coachTests).toHaveLength(4);
    expect(isAppPlan(def)).toBe(false);
    const wire = def.phases[0].weeks[0].plannedSessions[0];
    expect([wire.tests, wire.testRound]).toEqual([['squat_3rm'], 'baseline']);
    const { library: _stamp, ...appSide } = def as Record<string, unknown>;
    const back = definitionToBuilder(appSide);
    expect(back.tests).toHaveLength(4);
    expect(session(back, 'Tests: strength').app).toMatchObject({ tests: ['squat_3rm'], testRound: 'baseline' });
  });

  it('notes what it could not fill without her numbers', () => {
    const p = fresh();
    expect(session(p, 'Strength A').app?.coachFill).toMatchObject({
      lifts: [{ ex: 'back-squat', pct: [70, 75] }],
      lines: [
        { text: 'Back squat: 3 x 5-6, RPE 7, 70-75% e1RM, rest 2:30' },
        { text: 'Zone 2 bike: 10 min after' },
      ],
    });
    expect(session(p, 'Morning: CO2 table').app?.coachFill).toMatchObject({ table: 'co2' });
    // Sprint power waits in the name; a zone is the row's own target, its
    // bpm come with her threshold (hr-target-options.html, 1B + 2A).
    expect(session(p, 'Intervals').app?.coachFill?.items?.map((x) => x.name)).toEqual(['Hard, 90% sprint power']);
    const zoned = items(session(p, 'Intervals')).filter((x) => x.hr);
    expect(zoned.map((x) => [x.name, x.hr])).toEqual([
      ['Warm-up, Zone 1', { zone: 1 }],
      ['Easy, Zone 1', { zone: 1 }],
    ]);
  });

  it('fills start weights, bpm, watts and tables from her results', () => {
    const { plan: filled, changes } = fillFromTests(fresh(), results, fillOpts);
    // e1RM 64.8 kg: 70% = 45 kg in week 1, 75% = 47.5 kg in weeks 3-4.
    const a1 = session(filled, 'Strength A');
    expect(items(a1)[0]).toMatchObject({ exerciseId: 'back-squat', startKg: 45, autoStep: 2.5 });
    expect(a1.body).toContain('Back squat: 3 x 5-6, RPE 7, 45-47.5 kg (70-75% e1RM), rest 2:30');
    expect(a1.body).toContain('Zone 2 bike: 10 min after (Zone 2: 134-148 bpm)');
    expect(items(a1).find((x) => x.name === 'Zone 2')?.hr).toEqual({ zone: 2, lthr: 166 });
    expect(changes.some((c) => c.what === 'Zone 2: 134-148 bpm')).toBe(true);
    // Her phone gets the bpm in the name too, for an app without the zone screen.
    const sent = (a1.app?.workout as unknown as { blocks: { items?: { name: string; hr?: unknown }[] }[] }).blocks
      .flatMap((b) => b.items ?? [])
      .find((x) => x.hr);
    expect(sent).toMatchObject({ name: 'Zone 2 (134-148 bpm)', hr: { zone: 2, lthr: 166 } });
    const iv = session(filled, 'Intervals');
    expect(items(iv).map((x) => x.name)).toContain('Hard, 90% sprint power (250 W)');
    // The table is sized from her 3:00 static: holds of 1:30.
    expect(builderParts(session(filled, 'Morning: CO2 table')).parts.filter((b) => b.exercise.kind === 'dry')).toHaveLength(8);
    expect(changes.filter((c) => !c.kept).length).toBeGreaterThan(5);
    expect(changes[0]).toMatchObject({ week: 1, date: '2026-11-09', label: 'Strength A' });
    expect(changes.some((c) => c.what === 'Back squat start 45 kg (70-75% e1RM)')).toBe(true);
    expect(changes.some((c) => c.what === 'CO2 table sized from her static 3:00')).toBe(true);
    // Filled once: nothing left to fill.
    expect(fillFromTests(filled, results, fillOpts).changes.filter((c) => !c.kept)).toEqual([]);
  });

  it("gives every zone row her threshold, and her new one after it changes, from today on", () => {
    // A session the coach built: a zone row, no notes from the copy.
    const own = fresh();
    own.phases = own.phases.map((ph) => ({
      ...ph,
      weeks: ph.weeks.map((w) => ({
        ...w,
        sessions: w.sessions.map((x) =>
          x.label === 'Strength A' && x.app ? { ...x, app: { ...x.app, coachFill: undefined } } : x,
        ),
      })),
    }));
    const first = fillFromTests(own, results, fillOpts).plan;
    const zones = (p: ReturnType<typeof fresh>) =>
      sessionsOf(p).flatMap((x) => items(x).filter((it) => it.hr).map((it) => it.hr!.lthr));
    expect(zones(first).length).toBeGreaterThan(4);
    expect(new Set(zones(first))).toEqual(new Set([166]));
    // A new threshold on 23 Nov: done weeks keep 166, the rest take 170.
    const retest = { ...results, baseline: { ...results.baseline, tt: { lthr: 170 } } };
    const { plan: later, changes } = fillFromTests(first, retest, { ...fillOpts, today: '2026-11-23' });
    expect(new Set(zones(later))).toEqual(new Set([166, 170]));
    const moved = changes.filter((c) => c.what.endsWith('bpm') && !c.kept);
    expect(moved.every((c) => c.date >= '2026-11-23')).toBe(true);
    expect(moved.length).toBeGreaterThan(0);
  });

  it('keeps a start weight or a line the coach changed', () => {
    let p = fresh();
    const a1 = session(p, 'Strength A');
    const typed = builderParts(a1).parts.map((b) =>
      b.exercise.kind === 'program'
        ? { ...b, exercise: { ...b.exercise, items: b.exercise.items.map((it) => (it.exerciseId === 'back-squat' ? { ...it, startKg: 50 } : it)) } }
        : b,
    );
    const edited = { ...a1, ...withBuilderParts(a1, typed, { author: 'Coach', t }), body: a1.body.replace('Zone 2 bike: 10 min after', 'Easy spin, 10 min') };
    // An edit of the parts keeps the session's tests and fill notes.
    expect(edited.app?.coachFill?.lifts).toHaveLength(1);
    p = { ...p, phases: p.phases.map((ph) => ({ ...ph, weeks: ph.weeks.map((w) => ({ ...w, sessions: w.sessions.map((x) => (x.id === a1.id ? edited : x)) })) })) };
    const { plan: filled, changes } = fillFromTests(p, results, fillOpts);
    const after = session(filled, 'Strength A');
    expect(items(after)[0].startKg).toBe(50);
    expect(after.body).toContain('Easy spin, 10 min');
    expect(changes.find((c) => c.kept)).toMatchObject({ week: 1, what: 'Back squat start 50 kg: kept, you typed it' });
  });

  it('copies with results the coach typed (no lifts from her phone): kg from the 3RM, in the description too', () => {
    const p = blockToBuilder(withTests, opts({ fromIndex: 1, her: results }));
    expect(session(p, 'Strength A').body).toContain('Back squat: 3 x 5-6, RPE 7, 45-47.5 kg (70-75% e1RM), rest 2:30');
    expect(p.description).toContain('Her numbers on 2026-11-08: Squat e1RM 64.8 kg, LTHR 166 bpm');
  });

  it('works out e1RMs from a 3RM, and sums her numbers up', () => {
    expect(herNumbers(results, withTests.tests ?? []).lifts.get('back-squat')?.e1rm).toBeCloseTo(64.8);
    expect(herNumbersLine(fresh(), results, (x) => x)).toBe(
      'Squat e1RM 64.8 kg · LTHR 166 bpm · sprint 278 W · static 3:00',
    );
  });
});
