/** Dev-only harness: the bell's panel with sample entries (efforts across the
 *  scale, an edit, an LMC, no effort), to check its rows without a login. */
import { BellEntry } from '../components/CompletionBell';
import type { FeedEntry } from '../lib/activity';

const ago = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();
const base = {
  assignmentId: 'a1', planId: 'p1', planTitle: 'Depth block, autumn', studentId: 's1', week: 3,
  kind: 'completed' as const, mental: null, hypoxia: null, remarks: null, session: null,
};
const entries: FeedEntry[] = [
  { ...base, id: 'e1', studentName: 'Mara', sessionId: 'x1', sessionLabel: 'CWT 4 x 30 m', at: ago(1), rating: 9, remarks: 'Ears tight at 28' },
  { ...base, id: 'e2', studentName: 'Luca', sessionId: 'x2', sessionLabel: 'FIM technique', at: ago(5), rating: 7, hypoxia: 3 },
  { ...base, id: 'e3', studentName: 'Aiko', sessionId: 'x3', sessionLabel: 'O2 table, 8 rounds', at: ago(20), rating: 4, kind: 'updated' },
  { ...base, id: 'e4', studentName: 'Mara', sessionId: 'x4', sessionLabel: 'Strength A', at: ago(30), rating: 2 },
  { ...base, id: 'e5', studentName: 'Ben', sessionId: 'x5', sessionLabel: 'Stretching', at: ago(50), rating: null },
  { ...base, id: 'e6', studentName: 'Luca', sessionId: 'x6', sessionLabel: 'CO2 table + 6 x 50 DYN', at: ago(70), rating: 10 },
];

export function BellPreview() {
  return (
    <main className="p-6">
      <div className="ml-auto w-80 glass-card rounded-xl p-2">
        <div className="px-2 py-1.5 text-xs uppercase tracking-wide text-textDim">Completed sessions</div>
        {entries.map((e, i) => (
          <BellEntry key={e.id} e={e} isNew={i < 2} onOpen={() => {}} />
        ))}
      </div>
    </main>
  );
}
