/**
 * ConnectedPlanView — read-only detail for ONE plan a coach assigned to a paired
 * (cloud) athlete. Walks the stored `plans.definition` (the app's Plan shape:
 * phases → weeks → plannedSessions → exercises) and overlays the athlete's
 * completions: which sessions are done, when, their rating/note, and any logbook
 * session they attached. Completions are keyed by `exercise_id === plannedSession.id`
 * (the app marks completion at the session level). Student-owned, coach-readable;
 * live via the same completions Realtime channel the roster uses.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { navigate } from '../hooks/useHashRoute';
import { normIntensity, todayIso } from '../lib/e08plan';
import { splitAtCurrentWeek } from '../lib/planWeekOrder';
import { AttachedSessionDetail } from '../components/AttachedSessionDetail';
import { useT, tr } from '../i18n';
import { HYPOXIA_FLAG_MIN, HYPOXIA_LABEL, hypoxiaLevel, hypoxiaTone } from '../lib/hypoxia';
import { effortHex } from '../lib/effortColor';
import { isNotDone, SKIP_REASON_LABEL } from '../lib/notDone';
import { mentalChip } from '../lib/mental';
import { useAuth } from '../lib/supabase/AuthProvider';
import {
  getPlan,
  listCoachAssignments,
  listCompletions,
  subscribeToTables,
  unsubscribeChannel,
  type CompletionRow,
} from '../lib/supabase/coachData';

// ─── Stored-plan shape (mirrors the app's wire Plan; all fields defensive) ────
interface PlannedExercise {
  id: string;
  description?: string;
}
interface PlannedSession {
  id: string;
  dayOfWeek?: number;
  label?: string;
  exercises?: PlannedExercise[];
  mode?: string;
  sessionType?: string;
  coachTarget?: number;
  sessionNotes?: string;
}
interface MicroCycle {
  weekStart?: string;
  focus?: string;
  /** 1-10 number (legacy plans may still hold the enum string). */
  intensity?: number | string;
  notes?: string;
  plannedSessions?: PlannedSession[];
}
interface MesoCycle {
  id?: string;
  name?: string;
  type?: string;
  weeks?: MicroCycle[];
}
interface PlanDef {
  id?: number;
  name?: string;
  kind?: 'training' | 'season';
  competitionDate?: string | null;
  startDate?: string | null;
  mode?: string;
  phases?: MesoCycle[];
}

const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function ConnectedPlanView({
  studentId,
  assignmentId,
  focusSessionId = null,
}: {
  studentId: string;
  assignmentId: string;
  /** Session to scroll to (and open) once the plan has loaded, e.g. from the
   *  Activity feed's "Open session". */
  focusSessionId?: string | null;
}) {
  const t = useT();
  const { session } = useAuth();
  const userId = session?.user?.id ?? null;

  const [planTitle, setPlanTitle] = useState(t('Plan'));
  const [studentName, setStudentName] = useState(t('Athlete'));
  const [plan, setPlan] = useState<PlanDef | null>(null);
  const [completions, setCompletions] = useState<CompletionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!userId) return;
    setError(null);
    try {
      const assignments = await listCoachAssignments();
      const meta = assignments.find((a) => a.id === assignmentId);
      if (!meta) {
        setError(tr('This assignment is no longer active.'));
        setLoading(false);
        return;
      }
      setPlanTitle(meta.planTitle || tr('Plan'));
      setStudentName(meta.studentName || tr('Athlete'));
      const [planRow, comps] = await Promise.all([
        getPlan(meta.planId),
        listCompletions(assignmentId),
      ]);
      setPlan((planRow?.definition ?? null) as PlanDef | null);
      setCompletions(comps);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [assignmentId, userId]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  // Live: the athlete marking a session done reflects here.
  useEffect(() => {
    if (!userId) return;
    const ch = subscribeToTables(['completions'], () => load());
    return () => unsubscribeChannel(ch);
  }, [userId, load]);

  // Scroll once per requested session, after the cards exist. Live reloads keep
  // `loading` false, so they do not yank the page back.
  const scrolledTo = useRef<string | null>(null);
  useEffect(() => {
    if (loading || !focusSessionId || scrolledTo.current === focusSessionId) return;
    const el = document.getElementById(`ses-${focusSessionId}`);
    if (!el) return;
    scrolledTo.current = focusSessionId;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [loading, focusSessionId]);

  // exercise_id (session id) → its completion row, done-only.
  const doneBySession = useMemo(() => {
    const m = new Map<string, CompletionRow>();
    for (const c of completions) if (c.completed_at) m.set(c.exercise_id, c);
    return m;
  }, [completions]);
  // Sessions the athlete reported as NOT done (reason and note for the coach).
  const notDoneBySession = useMemo(() => {
    const m = new Map<string, CompletionRow>();
    for (const c of completions) if (isNotDone(c)) m.set(c.exercise_id, c);
    return m;
  }, [completions]);

  const flat = useMemo(() => flattenPlan(plan), [plan]);

  // Newest week on top. A coach opening an athlete's plan is checking in on the
  // latest finished session, and Week 1 → N meant scrolling the whole plan to
  // reach it. Weeks that have STARTED run newest → oldest; weeks still ahead
  // keep their natural order below, so the next one up reads first.
  const { pastWeeks, upcomingWeeks, currentKey } = useMemo(
    () => orderWeeksNewestFirst(flat, doneBySession),
    [flat, doneBySession],
  );

  const totalSessions = flat.reduce((n, w) => n + w.sessions.length, 0);
  const doneCount = doneBySession.size;
  const pct = totalSessions > 0 ? Math.round((doneCount / totalSessions) * 100) : 0;
  const multiPhase = (plan?.phases?.length ?? 0) > 1 || plan?.kind === 'season';

  // session id → display label, for citing which session a note came from.
  const sessionLabelById = useMemo(() => {
    const m = new Map<string, string>();
    for (const w of flat)
      for (const ses of w.sessions)
        m.set(ses.id, ses.label?.trim() || ses.sessionType || tr('Session'));
    return m;
  }, [flat]);

  // The athlete's most recent notes, newest first, across the whole plan —
  // surfaced up top so a coach can catch up without scanning every week.
  const recentNotes = useMemo(
    () =>
      completions
        .filter((c) => c.completed_at && c.remarks && c.remarks.trim())
        .sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? ''))
        .slice(0, 5),
    [completions],
  );

  if (!session) {
    return (
      <main className="mx-auto max-w-4xl px-5 py-6">
        <p className="text-textDim">{t('Sign in to view your connected athletes.')}</p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-4xl px-5 py-6 space-y-6">
      <button
        onClick={() => navigate(`/connected/${studentId}`)}
        className="text-sm text-textDim hover:text-text"
      >
        ← {studentName}
      </button>

      <div className="space-y-3">
        <h2 className="text-xl text-text">{planTitle}</h2>
        {!loading && totalSessions > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-textDim">
                {doneCount} {t('of')} {totalSessions}{' '}
                {totalSessions === 1 ? t('session') : t('sessions')} {t('done')}
              </span>
              <span className="text-accent font-heading">{pct}%</span>
            </div>
            <div className="h-1.5 rounded-full bg-abyss overflow-hidden">
              <div
                className="h-full rounded-full bg-accent transition-all"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {!loading && recentNotes.length > 0 && (
        <section className="board p-4 space-y-2.5">
          <h3 className="font-heading tracking-wide text-text text-sm">{t('Recent notes')}</h3>
          <ul className="space-y-3">
            {recentNotes.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() =>
                    document
                      .getElementById(`ses-${c.exercise_id}`)
                      ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                  }
                  className="w-full text-left group"
                >
                  <p className="text-sm text-text">“{c.remarks}”</p>
                  <p className="mt-0.5 text-xs text-textDim group-hover:text-text">
                    {sessionLabelById.get(c.exercise_id) ?? t('Session')}
                    {c.completed_at
                      ? ` · ${new Date(c.completed_at).toLocaleDateString()}`
                      : ''}
                    {typeof c.rating === 'number' && (
                      <>
                        {' · '}
                        <EffortChip mark="★" value={c.rating} title={t('Rating')} />
                      </>
                    )}
                    {mentalChip(c.mental, t) ? ` · ${mentalChip(c.mental, t)!.text}` : ''}
                    {(hypoxiaLevel(c.hypoxia) ?? 0) >= HYPOXIA_FLAG_MIN
                      ? ` · ${t(HYPOXIA_LABEL[hypoxiaLevel(c.hypoxia)!])}`
                      : ''}
                  </p>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {loading && <p className="text-textDim text-sm">{t('Loading…')}</p>}
      {error && <p className="text-red text-sm">{error}</p>}

      {!loading && !error && totalSessions === 0 && (
        <p className="text-textDim text-sm">{t('This plan has no sessions yet.')}</p>
      )}

      {!loading && (
        <>
          {pastWeeks.map((w) => (
            <WeekSection
              key={weekKey(w)}
              w={w}
              isCurrent={weekKey(w) === currentKey}
              multiPhase={multiPhase}
              doneBySession={doneBySession}
              notDoneBySession={notDoneBySession}
              focusSessionId={focusSessionId}
              t={t}
            />
          ))}

          {pastWeeks.length > 0 && upcomingWeeks.length > 0 && (
            <div className="flex items-center gap-3">
              <span className="font-heading tracking-wide text-xs uppercase text-textDim">
                {t('Upcoming')}
              </span>
              <span className="h-px flex-1 bg-border" />
            </div>
          )}

          {upcomingWeeks.map((w) => (
            <WeekSection
              key={weekKey(w)}
              w={w}
              isCurrent={false}
              multiPhase={multiPhase}
              doneBySession={doneBySession}
              notDoneBySession={notDoneBySession}
              focusSessionId={focusSessionId}
              t={t}
            />
          ))}
        </>
      )}
    </main>
  );
}

// ─── One week: heading, focus/notes, its session cards ───────────────────────
function WeekSection({
  w,
  isCurrent,
  multiPhase,
  doneBySession,
  notDoneBySession,
  focusSessionId,
  t,
}: {
  w: FlatWeek;
  isCurrent: boolean;
  multiPhase: boolean;
  doneBySession: Map<string, CompletionRow>;
  notDoneBySession: Map<string, CompletionRow>;
  focusSessionId: string | null;
  t: (s: string) => string;
}) {
  return (
    <section className="space-y-2">
      <div className="flex items-baseline gap-2 flex-wrap">
        <h3 className="font-heading tracking-wide text-text">
          {t('Week')} {w.globalWeek}
        </h3>
        {isCurrent && (
          <span className="rounded-full bg-accent/15 px-2 py-0.5 text-xs text-accent">
            {t('This week')}
          </span>
        )}
        {multiPhase && w.phaseName && <span className="text-xs text-accent">· {w.phaseName}</span>}
        {w.week.weekStart && <span className="text-xs text-textDim">· {w.week.weekStart}</span>}
        {normIntensity(w.week.intensity) != null && (
          <span className="inline-flex items-center gap-1.5 text-xs text-textDim uppercase tracking-wide">
            · {t('Intensity')}
            <span
              className="inline-block h-[18px] min-w-[18px] rounded px-1 text-center font-num text-[11px] font-bold leading-[18px] text-white"
              style={{ background: effortHex(normIntensity(w.week.intensity))! }}
            >
              {normIntensity(w.week.intensity)}
            </span>
          </span>
        )}
      </div>
      {(w.week.focus || w.week.notes) && (
        <p className="text-xs text-textDim">
          {[w.week.focus, w.week.notes].filter(Boolean).join(' · ')}
        </p>
      )}
      {w.sessions.length === 0 ? (
        <p className="text-xs text-textDim italic">{t('Rest week.')}</p>
      ) : (
        <div className="space-y-2">
          {w.sessions.map((ses) => (
            <SessionRow
              key={ses.id}
              session={ses}
              completion={doneBySession.get(ses.id) ?? null}
              notDone={notDoneBySession.get(ses.id) ?? null}
              focused={ses.id === focusSessionId}
              t={t}
            />
          ))}
        </div>
      )}
    </section>
  );
}

// ─── A 1-10 effort on its colour ─────────────────────────────────────────────
/** The coach's target (◎) or the effort she reported (★), white on the
 *  effort colour, the same ramp as the calendar and the Overview, so the two
 *  can be compared at a glance. A value off the scale stays plain text. */
function EffortChip({ mark, value, title }: { mark: string; value: number; title: string }) {
  const hex = effortHex(value);
  if (!hex) {
    return (
      <span className="text-amber" title={title}>
        {mark} {Math.max(0, Math.min(10, value))}/10
      </span>
    );
  }
  return (
    <span
      className="inline-block whitespace-nowrap rounded px-1.5 font-num text-[11px] font-bold leading-[18px] text-white"
      style={{ background: hex }}
      title={title}
    >
      {mark} {Math.round(value)}/10
    </span>
  );
}

// ─── One session card with completion overlay ────────────────────────────────
/** Exported for the dev preview (src/dev/NotDonePreview). */
export function SessionRow({
  session,
  completion,
  notDone,
  focused,
  t,
}: {
  session: PlannedSession;
  completion: CompletionRow | null;
  /** The athlete's "not done" report, when there is one and no done report. */
  notDone: CompletionRow | null;
  focused: boolean;
  t: (s: string) => string;
}) {
  // Arriving from the feed means "show me what she logged": open it.
  const [open, setOpen] = useState(focused);
  useEffect(() => {
    if (focused) setOpen(true);
  }, [focused]);
  const done = !!completion?.completed_at;
  const skipped = !done && !!notDone;
  const reason = notDone?.skip_reason ? SKIP_REASON_LABEL[notDone.skip_reason] : null;
  const hyp = hypoxiaLevel(completion?.hypoxia);
  const day = typeof session.dayOfWeek === 'number' ? DAY_LABELS[session.dayOfWeek] : null;
  const title = session.label?.trim() || session.sessionType || t('Session');
  const attached = completion?.session ?? null;

  return (
    <div
      id={`ses-${session.id}`}
      className={`scroll-mt-4 rounded-lg border p-3 ${done ? 'border-recover/50 bg-recover/5' : skipped ? 'border-dashed border-border bg-panel' : 'border-border bg-panel'} ${focused ? 'ring-2 ring-accent' : ''}`}
    >
      <div className="flex items-start gap-2">
        <span className={`mt-0.5 text-sm ${done ? 'text-recover' : 'text-textDim'}`}>
          {done ? '✓' : skipped ? '✕' : '○'}
        </span>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            {day && (
              <span className="rounded bg-abyss px-1.5 py-0.5 text-[10px] font-heading tracking-wide text-textDim">
                {day}
              </span>
            )}
            <span className="text-text">{title}</span>
            {session.sessionType && session.sessionType !== title && (
              <span className="text-xs text-textDim">{session.sessionType}</span>
            )}
            {effortHex(session.coachTarget) && (
              <EffortChip mark="◎" value={session.coachTarget!} title={t('Target effort')} />
            )}
          </div>

          {session.exercises && session.exercises.length > 0 && (
            <ul className="mt-1.5 space-y-0.5">
              {session.exercises.map((ex) => (
                <li key={ex.id} className="text-sm text-textDim flex gap-2">
                  <span className="text-border">–</span>
                  <span>{ex.description || t('(no description)')}</span>
                </li>
              ))}
            </ul>
          )}
          {session.sessionNotes && (
            <p className="mt-1 text-xs text-textDim italic">{session.sessionNotes}</p>
          )}

          {skipped && (
            <div className="mt-2 space-y-1.5 border-t border-border pt-2">
              <div className="flex items-center gap-2 flex-wrap text-xs">
                <span className="rounded-full bg-amber/15 px-2 py-0.5 text-amber">
                  {t('Not done')}
                  {reason ? ` · ${t(reason)}` : ''}
                </span>
                {notDone?.not_done_at && (
                  <span className="text-textDim">
                    {new Date(notDone.not_done_at).toLocaleDateString()}
                  </span>
                )}
              </div>
              {notDone?.remarks && <p className="text-sm text-text">“{notDone.remarks}”</p>}
            </div>
          )}

          {done && (
            <div className="mt-2 space-y-1.5 border-t border-border pt-2">
              <div className="flex items-center gap-2 flex-wrap text-xs">
                <span className="text-recover">
                  ✓ {t('Done')}
                  {completion?.completed_at
                    ? ` · ${new Date(completion.completed_at).toLocaleDateString()}`
                    : ''}
                </span>
                {typeof completion?.rating === 'number' && (
                  <EffortChip mark="★" value={completion.rating} title={t('Rating')} />
                )}
                {mentalChip(completion?.mental, t) && (
                  <span className="text-textDim" title={mentalChip(completion?.mental, t)!.title}>
                    {mentalChip(completion?.mental, t)!.text}
                  </span>
                )}
                {hyp != null && (
                  <span
                    className={`rounded-full px-2 py-0.5 ${hyp >= HYPOXIA_FLAG_MIN ? `font-bold ${hypoxiaTone(hyp)}` : 'text-textDim'}`}
                    title={t('Hypoxia')}
                  >
                    {t('Hypoxia')}: {t(HYPOXIA_LABEL[hyp])}
                  </span>
                )}
              </div>
              {completion?.remarks && (
                <p className="text-sm text-text">“{completion.remarks}”</p>
              )}
              {attached && (
                <div>
                  <button
                    onClick={() => setOpen((o) => !o)}
                    className="text-xs text-accent hover:underline"
                  >
                    📎 {t('Attached session')} {open ? '▲' : '▾'}
                  </button>
                  {open && (
                    <div className="mt-2 rounded-lg border border-border bg-abyss p-3">
                      <AttachedSessionDetail blob={attached} />
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Flatten phases → weeks into a single ordered list with context ──────────
interface FlatWeek {
  phaseIdx: number;
  weekIdx: number;
  globalWeek: number;
  phaseName: string | null;
  week: MicroCycle;
  sessions: PlannedSession[];
}
function flattenPlan(plan: PlanDef | null): FlatWeek[] {
  if (!plan?.phases) return [];
  const out: FlatWeek[] = [];
  let global = 0;
  plan.phases.forEach((phase, phaseIdx) => {
    (phase.weeks ?? []).forEach((week, weekIdx) => {
      global += 1;
      const sessions = [...(week.plannedSessions ?? [])].sort(
        (a, b) => (a.dayOfWeek ?? 0) - (b.dayOfWeek ?? 0),
      );
      out.push({
        phaseIdx,
        weekIdx,
        globalWeek: global,
        phaseName: phase.name ?? null,
        week,
        sessions,
      });
    });
  });
  return out;
}

// ─── Newest-first ordering ───────────────────────────────────────────────────
function weekKey(w: FlatWeek): string {
  return `${w.phaseIdx}-${w.weekIdx}`;
}

/** Apply the newest-first split to the flattened plan. Ordering rules live in
 *  lib/planWeekOrder; this only supplies the week shape and today's date. */
function orderWeeksNewestFirst(
  flat: FlatWeek[],
  doneBySession: Map<string, CompletionRow>,
): { pastWeeks: FlatWeek[]; upcomingWeeks: FlatWeek[]; currentKey: string | null } {
  const split = splitAtCurrentWeek(
    flat,
    (w) => w.week.weekStart,
    (w) => w.sessions.some((s) => doneBySession.has(s.id)),
    todayIso(),
  );
  return {
    pastWeeks: split.past,
    upcomingWeeks: split.upcoming,
    currentKey: split.currentIsThisWeek ? weekKey(flat[split.currentIdx]) : null,
  };
}
