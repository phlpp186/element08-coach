/** Dev-only harness: the plan calendar's strip of weeks with phases, this
 *  week and an athlete's reported efforts, run through lib/planStrip, so the
 *  rings can be checked without a signed-in plan. ?preview=planstrip. */
import { useState } from 'react';
import { PlanStrip } from '../components/calendar/PlanStrip';
import { stripPhases, stripWeeks } from '../lib/planStrip';
import { addDays, emptyWeek, mondayOf, newSession, todayIso } from '../lib/e08plan';
import type { CalWeek } from '../lib/planCalendar';

const today = todayIso();
// Week 6 holds today, as in the mockup.
const startDate = addDays(mondayOf(today), -5 * 7);
const LEVELS = [4, 5, 6, 3, 6, 7, 8, 4, 7, 8, 9, 5];
const PHASE = (i: number) =>
  i < 4
    ? { id: 'p1', name: '', type: 'base' as const }
    : i < 8
      ? { id: 'p2', name: '', type: 'build' as const }
      : i < 11
        ? { id: 'p3', name: '', type: 'specific' as const }
        : { id: 'p4', name: '', type: 'taper' as const };

const rows: CalWeek[] = LEVELS.map((level, i) => ({
  week: {
    ...emptyWeek(),
    intensity: level,
    sessions: [0, 1, 3, 5].map((d) => ({ ...newSession(d, 'pool'), id: `w${i}d${d}` })),
  },
  phase: PHASE(i),
}));

// She felt each session about 1.5 below the week's level, up to today.
const ratings = new Map<string, number>();
rows.forEach((r, i) =>
  r.week.sessions.forEach((s) => {
    if (addDays(startDate, i * 7 + s.dayOfWeek) <= today) ratings.set(s.id, Math.max(1, LEVELS[i] - 1 - (s.dayOfWeek % 2)));
  }),
);

export function PlanStripPreview() {
  const [open, setOpen] = useState(5);
  return (
    <main className="mx-auto max-w-[1200px] space-y-4 px-4 py-6">
      <PlanStrip weeks={stripWeeks({ startDate }, rows, ratings, today)} phases={stripPhases(rows)} open={open} athlete="Aiko" onOpen={setOpen} />
      <PlanStrip weeks={stripWeeks({ startDate }, rows, null, today)} phases={[]} open={-1} athlete={null} onOpen={setOpen} />
    </main>
  );
}
