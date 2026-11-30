import { describe, expect, it } from 'vitest';
import { flatWeeks, type BlockPlan, type BlockSession, type HerState } from '../appBlock';
import { blockToBuilder, firstCopyWeek, herNumbers, kgText, tableParts, zoneText, type CopyOptions } from '../blockCopy';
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
    expect(bare.app).toBeUndefined();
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

  it('rests the exercise\'s own rest before the next one, as the block did', () => {
    expect(played().map((b) => b.restAfterSec)).toEqual([150, 90, 60, 0]);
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
});
