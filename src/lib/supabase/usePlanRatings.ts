/**
 * The efforts one athlete reported on a plan (lib/planStrip ratingsById),
 * for the plan calendar's strip. Null when there is no single assignment to
 * read (not signed in, a plan nobody has, or one shared with several
 * athletes, whose efforts would mix). Live via the `completions` table.
 */
import { useCallback, useEffect, useState } from 'react';
import { listCompletionSummaries, subscribeToTables, unsubscribeChannel } from './coachData';
import { ratingsById } from '../planStrip';

export function usePlanRatings(assignmentId: string | null): Map<string, number> | null {
  const [ratings, setRatings] = useState<Map<string, number> | null>(null);

  const refresh = useCallback(async () => {
    if (!assignmentId) {
      setRatings(null);
      return;
    }
    try {
      setRatings(ratingsById(await listCompletionSummaries([assignmentId])));
    } catch {
      // Offline or a failed read: the strip simply shows no efforts.
      setRatings(null);
    }
  }, [assignmentId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!assignmentId) return;
    const ch = subscribeToTables(['completions'], () => void refresh());
    return () => unsubscribeChannel(ch);
  }, [assignmentId, refresh]);

  return ratings;
}
