/**
 * Everyone who can have a season page: the coach's notebook athletes and the
 * athletes connected on the app without a notebook entry. A person is one row:
 * a linked athlete is their notebook entry.
 */
import { useMemo } from 'react';
import type { Season } from '../../lib/season';
import { updateAthlete, updateCoachNote, useAthletes, useCoachNotes } from '../../lib/store';
import { useRoster } from '../../lib/supabase/useRoster';

export interface SeasonPerson {
  /** a:<notebook id> or s:<connected student id>. */
  key: string;
  name: string;
  studentId?: string;
  seasons: Season[];
}

export function useSeasonPeople(): SeasonPerson[] {
  const athletes = useAthletes();
  const notes = useCoachNotes();
  const { athletes: connected } = useRoster();
  return useMemo(() => {
    const linked = new Set(athletes.map((a) => a.studentId).filter(Boolean));
    return [
      ...athletes.map((a) => ({ key: `a:${a.id}`, name: a.name.trim(), studentId: a.studentId, seasons: a.seasons ?? [] })),
      ...connected
        .filter((c) => !linked.has(c.studentId))
        .map((c) => ({
          key: `s:${c.studentId}`,
          name: c.name,
          studentId: c.studentId,
          seasons: notes.find((n) => n.studentId === c.studentId)?.seasons ?? [],
        })),
    ].sort((a, b) => a.name.localeCompare(b.name));
  }, [athletes, notes, connected]);
}

export function saveSeasons(key: string, seasons: Season[]): void {
  if (key.startsWith('a:')) updateAthlete(key.slice(2), { seasons });
  else updateCoachNote(key.slice(2), { seasons });
}

/** Whose season a plan is written for: its notebook athlete, or the athletes
 *  it is out with. One who has a season page first; null when it is not clear. */
export function planPerson(people: SeasonPerson[], athleteId: string | null, studentIds: string[]): SeasonPerson | null {
  const mine = people.filter((p) => p.key === `a:${athleteId}` || (p.studentId && studentIds.includes(p.studentId)));
  const own = mine.find((p) => p.key === `a:${athleteId}`);
  if (own?.seasons.length) return own;
  const withPage = mine.filter((p) => p.seasons.length);
  if (withPage.length === 1) return withPage[0];
  return own ?? (mine.length === 1 ? mine[0] : null);
}
