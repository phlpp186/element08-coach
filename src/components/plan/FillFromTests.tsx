/**
 * "Fill from her tests" in the plan builder, option 2A of the app repo's
 * docs/mockups/test-results-options.html (Philipp, 2026-12-02): once an
 * athlete on this plan has sent her test results (the "Enter results" sheet
 * on her phone, the same state row an app block sends), a banner says so and
 * a preview lists every start weight, bpm, watts and table the fill puts in
 * before anything changes. Nothing reaches her until the coach saves.
 *
 * While her phone has sent nothing, the banner asks whether she told the
 * coach her results, and "Enter her results" opens the form that keeps them
 * with the plan (1A of the app repo's docs/mockups/portal-enter-results-
 * options.html, Philipp, 2026-12-06). "Save and fill" then opens the same
 * preview; the newer of her phone's results and the typed ones is used.
 */
import { useEffect, useMemo, useState } from 'react';
import { fill, tr, useT } from '../../i18n';
import { herState, type BlockTest, type HerState } from '../../lib/appBlock';
import { fillFromTests, herNumbers, herNumbersLine, type FillChange } from '../../lib/blockCopy';
import { hasResults, herFromTyped, pickHer, type CoachResults } from '../../lib/coachResults';
import { templateTr } from '../../lib/coachTemplates/tr';
import { calendarFormat, DAY_LABELS, dowOf, formatIso, todayIso, type BuilderPlan } from '../../lib/e08plan';
import { listCompletions, subscribeToTables, unsubscribeChannel } from '../../lib/supabase/coachData';
import { calWeeks } from '../../lib/planCalendar';
import { Modal } from '../Modal';
import type { PlanThreshold } from '../templates/HrZone';
import { ResultsForm } from './ResultsForm';

const DATE_FMT = calendarFormat({ weekday: 'short', day: 'numeric', month: 'short' });
const DAY_FMT = calendarFormat({ day: 'numeric', month: 'short' });

/** The ISO day of an instant, on the coach's clock. */
function localDay(at: string): string {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return at.slice(0, 10);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** The plan's week (1-based) with the retest session, if it has one. */
function retestWeekOf(plan: BuilderPlan): number | null {
  const i = calWeeks(plan).findIndex((r) => r.week.sessions.some((s) => s.app?.testRound === 'retest'));
  return i >= 0 ? i + 1 : null;
}

export type Found = { name: string; her: HerState } | null;

/** The first athlete on the plan whose phone sent test results; null when
 *  none did, undefined while that is not known (loading, offline): "nothing
 *  from her phone" is only said when her phone was asked. */
export function useHerResults(assignments: { id: string; studentName: string }[]): Found | undefined {
  const [found, setFound] = useState<{ key: string; value: Found | undefined }>({ key: '', value: null });
  // The list is rebuilt on every render of the builder; its ids are what count.
  const key = assignments.map((a) => `${a.id}:${a.studentName}`).join(',');
  useEffect(() => {
    if (!key) return;
    const list = key.split(',').map((x) => {
      const i = x.indexOf(':');
      return { id: x.slice(0, i), name: x.slice(i + 1) };
    });
    let live = true;
    const load = async () => {
      let failed = false;
      for (const a of list) {
        try {
          const her = herState(await listCompletions(a.id));
          if (her && hasResults(her)) {
            if (live) setFound({ key, value: { name: a.name, her } });
            return;
          }
        } catch {
          // Offline: the banner waits for the next change.
          failed = true;
        }
      }
      if (live) setFound((f) => (failed && f.key === key ? f : { key, value: failed ? undefined : null }));
    };
    void load();
    const ch = subscribeToTables(['completions'], () => void load());
    return () => {
      live = false;
      unsubscribeChannel(ch);
    };
  }, [key]);
  // Dev only (?fillDemo=1): made-up results for the dev toy block, which has
  // no athlete behind it; ?fillDemo=none: her phone sent nothing. Dropped
  // from a build.
  const demo = import.meta.env.DEV ? new URLSearchParams(location.search).get('fillDemo') : null;
  if (demo === 'none') return null;
  if (demo)
    return {
      name: 'Mia',
      her: { at: todayIso(), planUpdatedAt: null, baseline: { sq3: { kg: 80 }, sta: { s: 180 } }, retest: {}, lifts: [] },
    };
  if (!key) return null;
  return found.key === key ? found.value : undefined;
}

/** Her threshold on the plan, for the heart-rate zones on its rows
 *  (HrZone): from the results the fill uses, typed or from her phone. */
export function planThreshold(plan: BuilderPlan, found: Found | undefined): PlanThreshold | null {
  if (!plan.tests?.length) return null;
  const picked = pickHer(found?.her ?? null, plan.coachResults);
  const lthr = picked ? herNumbers(picked.her, plan.tests as unknown as BlockTest[]).lthr : null;
  if (!picked || !lthr) return null;
  const at = localDay(picked.her.at);
  return {
    bpm: Math.round(lthr),
    typed: picked.typed,
    date: /^\d{4}-\d{2}-\d{2}$/.test(at) ? formatIso(DAY_FMT, at) : at,
  };
}

export function FillFromTests({
  plan,
  found,
  assignments,
  athleteName,
  onFill,
}: {
  plan: BuilderPlan;
  /** Her phone's results (useHerResults, called by the plan page, which
   *  shares them with the rows' zones). */
  found: Found | undefined;
  /** The athletes on this plan (its assignments). */
  assignments: { id: string; studentName: string }[];
  /** The athlete the plan is for on this computer, before it is sent. */
  athleteName: string | null;
  onFill: (next: BuilderPlan) => void;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [typing, setTyping] = useState(false);
  const picked = useMemo(() => pickHer(found?.her ?? null, plan.coachResults), [found, plan.coachResults]);
  const demoName = import.meta.env.DEV && new URLSearchParams(location.search).get('fillDemo') ? 'Mia' : null;
  const result = useMemo(
    () =>
      picked
        ? fillFromTests(plan, picked.her, { author: plan.coach, today: todayIso(), tr, t: templateTr() })
        : null,
    [plan, picked],
  );
  if (!plan.tests?.length) return null;
  const name = found?.name ?? assignments[0]?.studentName ?? athleteName ?? demoName;
  const fills = result?.changes.filter((c) => !c.kept) ?? [];

  const form = typing && (
    <ResultsForm
      name={name}
      tests={(plan.tests ?? []) as unknown as BlockTest[]}
      saved={plan.coachResults}
      retestWeek={retestWeekOf(plan)}
      saveLabel={t('Save and fill')}
      onClose={() => setTyping(false)}
      onSave={(typed: CoachResults | null) => {
        const { coachResults: _old, ...rest } = plan;
        const next: BuilderPlan = typed ? { ...rest, coachResults: typed } : rest;
        onFill(next);
        setTyping(false);
        // Just saved, so newer than anything her phone sent.
        const willFill =
          typed &&
          fillFromTests(next, herFromTyped(typed), { author: plan.coach, today: todayIso(), tr, t: templateTr() }).changes.some(
            (c) => !c.kept,
          );
        setOpen(!!willFill);
      }}
    />
  );
  const enter = (label: string, amber = false) => (
    <button
      onClick={() => setTyping(true)}
      className={`pill px-3 py-1 text-sm ${amber ? '!border-amber !text-amber' : ''}`}
    >
      {label}
    </button>
  );

  // Nothing from her phone and nothing typed: ask, when the plan is for someone.
  if (!picked) {
    if (!name || found === undefined) return null;
    return (
      <>
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber/45 bg-amber/10 px-3 py-2 text-sm">
          <span className="min-w-[12rem] flex-1">
            {fill(t("Nothing from {name}'s phone yet. Has she told you her results?"), { name })}
          </span>
          {enter(t('Enter her results'), true)}
        </div>
        {form}
      </>
    );
  }

  const at = localDay(picked.her.at);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(at) ? formatIso(DATE_FMT, at) : at;
  const inText = picked.typed
    ? name
      ? fill(t("{name}'s test results are in (typed by you, {date})."), { name, date })
      : fill(t('Her test results are in (typed by you, {date}).'), { date })
    : fill(t("{name}'s test results are in ({date})."), { name: name ?? '', date });
  // Filled already: typed results stay reachable for the retest.
  if (!result || !fills.length) {
    if (!picked.typed) return null;
    return (
      <>
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border px-3 py-1.5 text-sm text-textDim">
          <span className="min-w-[12rem] flex-1">{inText}</span>
          {enter(t('Edit her results'))}
        </div>
        {form}
      </>
    );
  }

  const weeks = new Map<number, FillChange[]>();
  for (const c of result.changes) weeks.set(c.week, [...(weeks.get(c.week) ?? []), c]);
  const [firstWeek] = [...weeks.keys()];
  const row = (c: FillChange, i: number) => (
    <li key={i} className={`flex gap-2 text-xs ${c.kept ? 'text-textDim' : ''}`}>
      <span className="w-24 flex-none text-textDim">
        {t(DAY_LABELS[dowOf(c.date)])} · {c.label}
      </span>
      <span className={c.kept ? '' : 'text-recover'}>{c.what}</span>
    </li>
  );

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-recover/60 bg-recover/10 px-3 py-2 text-sm">
        <span className="min-w-[12rem] flex-1">{inText}</span>
        {picked.typed && enter(t('Edit her results'))}
        <button onClick={() => setOpen(true)} className="pill pill-on btn-raised px-3 py-1 text-sm">
          {t('Fill from her tests')}
        </button>
      </div>
      {form}
      {open && (
        <Modal
          title={name ? fill(t("Fill from {name}'s tests"), { name }) : t('Fill from her tests')}
          onClose={() => setOpen(false)}
        >
          <p className="text-sm text-textDim">{herNumbersLine(plan, picked.her, tr)}</p>
          <div className="space-y-2 border-t border-border pt-2">
            {[...weeks].map(([w, list]) =>
              w === firstWeek ? (
                <div key={w}>
                  <div className="mb-1 text-xs font-bold text-textDim">{fill(t('Week {n}'), { n: w + 1 })}</div>
                  <ul className="space-y-1">{list.map(row)}</ul>
                </div>
              ) : (
                <details key={w}>
                  <summary className="cursor-pointer text-xs font-bold text-textDim">
                    {fill(t('Week {n}'), { n: w + 1 })} ·{' '}
                    {fill(t('{n} changes'), { n: list.filter((c) => !c.kept).length })}
                  </summary>
                  <ul className="mt-1 space-y-1">{list.map(row)}</ul>
                </details>
              ),
            )}
          </div>
          <p className="text-xs text-textDim">
            {t('A start weight you typed yourself stays. Nothing reaches her until you save.')}
          </p>
          <div className="flex justify-end gap-2">
            <button onClick={() => setOpen(false)} className="pill px-4 py-1.5 text-sm">
              {t('Cancel')}
            </button>
            <button
              onClick={() => {
                onFill(result.plan);
                setOpen(false);
              }}
              className="pill pill-on btn-raised px-4 py-1.5 text-sm"
            >
              {fill(t('Fill {n} changes'), { n: fills.length })}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
