import { describe, expect, it } from 'vitest';
import { emptyWeek, newSession, type BuilderSession } from '../e08plan';
import type { CalWeek } from '../planCalendar';
import { ratingsById, stripPhases, stripWeeks } from '../planStrip';

const plan = { startDate: '2026-11-02' }; // a Monday

function session(id: string, day: number, exerciseIds: string[] = []): BuilderSession {
  return {
    ...newSession(day, 'pool'),
    id,
    exercises: exerciseIds.map((e) => ({ id: e, description: 'x' }) as BuilderSession['exercises'][number]),
  };
}

function week(intensity: unknown, sessions: BuilderSession[], phase: CalWeek['phase'] = null): CalWeek {
  return { week: { ...emptyWeek(), intensity: intensity as number, sessions }, phase };
}

describe('stripWeeks', () => {
  it('gives each week its intensity, dates and where today is', () => {
    const rows = [week(4, []), week('high', []), week(undefined, [])];
    const out = stripWeeks(plan, rows, null, '2026-11-10');
    expect(out.map((w) => w.level)).toEqual([4, 8, null]);
    expect(out.map((w) => w.monday)).toEqual(['2026-11-02', '2026-11-09', '2026-11-16']);
    expect(out.map((w) => w.isThisWeek)).toEqual([false, true, false]);
    expect(out.map((w) => w.isPast)).toEqual([true, false, false]);
  });

  it('averages her rated sessions, an older per-exercise report counting for its session', () => {
    const rows = [week(6, [session('a', 0), session('b', 2, ['b1', 'b2']), session('c', 4)])];
    const ratings = new Map([
      ['a', 8],
      ['b2', 5],
    ]);
    const [w] = stripWeeks(plan, rows, ratings, '2026-11-20');
    expect(w.felt).toBeCloseTo(6.5);
    expect(w.rated).toBe(2);
  });

  it('has no felt effort without reports', () => {
    const [w] = stripWeeks(plan, [week(6, [session('a', 0)])], new Map(), '2026-11-20');
    expect(w.felt).toBeNull();
    expect(w.rated).toBe(0);
  });
});

describe('stripPhases', () => {
  it('joins consecutive weeks of one phase and skips weeks without one', () => {
    const base = { id: 'p1', name: '', type: 'base' as const };
    const build = { id: 'p2', name: 'Depth', type: 'build' as const };
    const rows = [week(4, [], base), week(5, [], base), week(6, [], build), week(3, [], null)];
    expect(stripPhases(rows)).toEqual([
      { type: 'base', name: '', first: 0, weeks: 2 },
      { type: 'build', name: 'Depth', first: 2, weeks: 1 },
    ]);
  });
});

describe('ratingsById', () => {
  it('keeps the latest rated report per id and ignores not-done and unrated rows', () => {
    const m = ratingsById([
      { exercise_id: 'a', completed_at: '2026-11-03T10:00:00Z', rating: 5 },
      { exercise_id: 'a', completed_at: '2026-11-04T10:00:00Z', rating: 7 },
      { exercise_id: 'b', completed_at: null, rating: 9 },
      { exercise_id: 'c', completed_at: '2026-11-04T10:00:00Z', rating: null },
      { exercise_id: 'd', completed_at: '2026-11-04T10:00:00Z', rating: 11 },
    ]);
    expect([...m.entries()]).toEqual([['a', 7]]);
  });
});
