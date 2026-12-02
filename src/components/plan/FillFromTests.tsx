/**
 * "Fill from her tests" in the plan builder, option 2A of the app repo's
 * docs/mockups/test-results-options.html (Philipp, 2026-12-02): once an
 * athlete on this plan has sent her test results (the "Enter results" sheet
 * on her phone, the same state row an app block sends), a banner says so and
 * a preview lists every start weight, bpm, watts and table the fill puts in
 * before anything changes. Nothing reaches her until the coach saves.
 */
import { useEffect, useMemo, useState } from 'react';
import { fill, tr, useT } from '../../i18n';
import { herState, type HerState } from '../../lib/appBlock';
import { fillFromTests, herNumbersLine, type FillChange } from '../../lib/blockCopy';
import { templateTr } from '../../lib/coachTemplates/tr';
import { calendarFormat, DAY_LABELS, dowOf, formatIso, todayIso, type BuilderPlan } from '../../lib/e08plan';
import { listCompletions, subscribeToTables, unsubscribeChannel } from '../../lib/supabase/coachData';
import { Modal } from '../block/BlockDialogs';

const DATE_FMT = calendarFormat({ weekday: 'short', day: 'numeric', month: 'short' });

const hasResults = (h: HerState) => Object.keys(h.baseline).length + Object.keys(h.retest).length > 0;

/** The first athlete on the plan whose phone sent test results. */
function useHerResults(assignments: { id: string; studentName: string }[]): { name: string; her: HerState } | null {
  const [found, setFound] = useState<{ name: string; her: HerState } | null>(null);
  // The list is rebuilt on every render of the builder; its ids are what count.
  const key = assignments.map((a) => `${a.id}:${a.studentName}`).join(',');
  useEffect(() => {
    if (!key) {
      setFound(null);
      return;
    }
    const list = key.split(',').map((x) => {
      const i = x.indexOf(':');
      return { id: x.slice(0, i), name: x.slice(i + 1) };
    });
    let live = true;
    const load = async () => {
      for (const a of list) {
        try {
          const her = herState(await listCompletions(a.id));
          if (her && hasResults(her)) {
            if (live) setFound({ name: a.name, her });
            return;
          }
        } catch {
          /* offline: the banner waits for the next change */
        }
      }
      if (live) setFound(null);
    };
    void load();
    const ch = subscribeToTables(['completions'], () => void load());
    return () => {
      live = false;
      unsubscribeChannel(ch);
    };
  }, [key]);
  // Dev only (?fillDemo=1): made-up results for the dev toy block, which has
  // no athlete behind it. Dropped from a build.
  if (import.meta.env.DEV && new URLSearchParams(location.search).get('fillDemo'))
    return {
      name: 'Mia',
      her: { at: todayIso(), planUpdatedAt: null, baseline: { sq3: { kg: 80 }, sta: { s: 180 } }, retest: {}, lifts: [] },
    };
  return found;
}

export function FillFromTests({
  plan,
  assignments,
  onFill,
}: {
  plan: BuilderPlan;
  /** The athletes on this plan (its assignments). */
  assignments: { id: string; studentName: string }[];
  onFill: (next: BuilderPlan) => void;
}) {
  const t = useT();
  const found = useHerResults(plan.tests?.length ? assignments : []);
  const [open, setOpen] = useState(false);
  const result = useMemo(
    () =>
      found
        ? fillFromTests(plan, found.her, { author: plan.coach, today: todayIso(), tr, t: templateTr() })
        : null,
    [plan, found],
  );
  const fills = result?.changes.filter((c) => !c.kept) ?? [];
  if (!found || !result || !fills.length) return null;

  const at = found.her.at.slice(0, 10);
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
        <span className="min-w-[12rem] flex-1">
          {fill(t("{name}'s test results are in ({date})."), {
            name: found.name,
            date: /^\d{4}-\d{2}-\d{2}$/.test(at) ? formatIso(DATE_FMT, at) : at,
          })}
        </span>
        <button onClick={() => setOpen(true)} className="pill pill-on btn-raised px-3 py-1 text-sm">
          {t('Fill from her tests')}
        </button>
      </div>
      {open && (
        <Modal title={fill(t("Fill from {name}'s tests"), { name: found.name })} onClose={() => setOpen(false)}>
          <p className="text-sm text-textDim">{herNumbersLine(plan, found.her, tr)}</p>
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
