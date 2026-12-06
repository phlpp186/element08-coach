/**
 * Her test results typed by the coach (lib/coachResults), as mocked in the
 * app repo's docs/mockups/portal-enter-results-options.html (Philipp picked
 * 1A + 2A, 2026-12-06): her phone's tests and units, what fills her plan
 * first, the rest folded away for the retest's comparison. Used on her plan
 * ("Enter her results") and in the block's "Copy to a normal plan".
 */
import { useMemo, useState } from 'react';
import { fill, useT } from '../../i18n';
import type { BlockTest } from '../../lib/appBlock';
import {
  entriesToResults,
  entryKey,
  hasResults,
  hintFor,
  paceModes,
  resultsToEntries,
  type CoachResults,
  type Entries,
  type Entry,
  type FormRow,
  formRows,
  type Hint,
  type PaceMode,
  type Round,
} from '../../lib/coachResults';
import { Modal } from '../Modal';

const pill = (on: boolean) => `pill px-2 py-0.5 text-xs ${on ? 'pill-on' : ''}`;
const box = 'field w-20 px-2 py-1 text-right';

export function ResultsForm({
  name,
  tests,
  saved,
  retestWeek,
  saveLabel,
  onClose,
  onSave,
}: {
  /** Her name, when the plan is for someone. */
  name: string | null;
  tests: BlockTest[];
  saved: CoachResults | undefined;
  /** The plan's week of the retest (1-based), when it has one. */
  retestWeek: number | null;
  saveLabel: string;
  onClose: () => void;
  /** Null: every field emptied. */
  onSave: (results: CoachResults | null) => void;
}) {
  const t = useT();
  const { fills, compare } = useMemo(() => formRows(tests), [tests]);
  const [round, setRound] = useState<Round>('baseline');
  const [entries, setEntries] = useState<Record<Round, Entries>>(() => ({
    baseline: resultsToEntries(tests, saved?.baseline),
    retest: resultsToEntries(tests, saved?.retest),
  }));
  const typed = entries[round];
  const set = (k: string, e: Entry) => setEntries((x) => ({ ...x, [round]: { ...x[round], [k]: e } }));

  const hintText = (h: Hint) =>
    h.kind === 'e1rm'
      ? fill(t('e1RM {n} kg'), { n: h.kg })
      : h.kind === 'zones'
        ? fill(t('Zone 2: {z2} · zone 4: {z4} bpm'), { z2: h.z2, z4: h.z4 })
        : fill(t('= {d} mi in {s} s'), { d: h.miles.toFixed(3), s: h.sec });

  const unitText = (unit: string) => (unit === 's' ? t('min:s') : unit === 'split' ? '/500 m' : unit);

  const row = ({ test, field: f, label }: FormRow) => {
    const k = entryKey(test.id, f.key);
    const e = typed[k] ?? { v: '' };
    const modes = paceModes(f);
    const mode: PaceMode = e.mode ?? 'W';
    const hint = hintFor(test, f, e);
    const input = (
      <input
        className={box}
        inputMode="decimal"
        aria-label={label}
        value={e.v}
        placeholder={f.unit === 's' || (modes.length && mode === 'split') ? '0:00' : ''}
        onChange={(ev) => set(k, { ...e, v: ev.target.value })}
      />
    );
    const modeUnit =
      mode === 'W' ? 'W' : mode === 'split' ? '/500 m' : fill(t('{unit} in {s} s'), { unit: mode, s: f.pace?.sec ?? '' });
    return (
      <div key={k} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 text-sm">
        <span className="min-w-0">{label}</span>
        <span className="flex flex-wrap items-center justify-end gap-1">
          {modes.length ? (
            <span className="flex flex-wrap justify-end gap-1">
              {modes.map((m) => (
                <button
                  key={m}
                  type="button"
                  className={pill(m === mode)}
                  // The typed number meant the old unit: the field starts over.
                  onClick={() => m !== mode && set(k, { v: '', mode: m, secs: '' })}
                >
                  {m === 'miTime' ? t('mi + time') : m === 'split' ? '/500 m' : m}
                </button>
              ))}
            </span>
          ) : f.unit === 'pass' ? (
            <>
              <button type="button" className={pill(e.v === '1')} onClick={() => set(k, { v: e.v === '1' ? '' : '1' })}>
                {t('Yes')}
              </button>
              <button type="button" className={pill(e.v === '0')} onClick={() => set(k, { v: e.v === '0' ? '' : '0' })}>
                {t('No')}
              </button>
            </>
          ) : (
            <>
              {f.added && <span className="text-textDim">+</span>}
              {input}
              <span className="w-10 text-xs text-textDim">{unitText(f.unit)}</span>
            </>
          )}
        </span>
        {modes.length > 0 && (
          <>
            <span />
            <span className="flex items-center justify-end gap-1">
              {input}
              {mode === 'miTime' ? (
                <>
                  <span className="text-xs text-textDim">{t('mi in')}</span>
                  <input
                    className={`${box} w-16`}
                    inputMode="decimal"
                    aria-label={fill(t('{label}: seconds'), { label })}
                    value={e.secs ?? ''}
                    onChange={(ev) => set(k, { ...e, secs: ev.target.value })}
                  />
                  <span className="text-xs text-textDim">s</span>
                </>
              ) : (
                <span className="text-xs text-textDim">{modeUnit}</span>
              )}
            </span>
          </>
        )}
        {mode === 'miTime' && (
          <span className="col-span-2 text-right text-xs text-textDim">
            {fill(t('All-out over a set distance, such as 0.10 mi, then the time it took. Worked out to {s} s.'), {
              s: f.pace?.sec ?? '',
            })}
          </span>
        )}
        {hint && <span className="col-span-2 text-right text-xs text-recover">{hintText(hint)}</span>}
      </div>
    );
  };

  const save = () => {
    const out = {
      at: new Date().toISOString(),
      baseline: entriesToResults(tests, entries.baseline),
      retest: entriesToResults(tests, entries.retest),
    };
    onSave(hasResults(out) ? out : null);
  };

  const compareNames = [...new Set(compare.map((r) => r.test.name))].join(' · ');

  return (
    <Modal title={name ? fill(t("{name}'s test results"), { name }) : t('Her test results')} onClose={onClose}>
      <div className="flex flex-wrap gap-1">
        <button type="button" className={pill(round === 'baseline')} onClick={() => setRound('baseline')}>
          {t('Test week')}
        </button>
        <button type="button" className={pill(round === 'retest')} onClick={() => setRound('retest')}>
          {retestWeek ? fill(t('Retest, week {n}'), { n: retestWeek }) : t('Retest')}
        </button>
      </div>
      {fills.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs font-bold uppercase tracking-wide text-textDim">{t('Fills her plan')}</div>
          {fills.map(row)}
        </div>
      )}
      {compare.length > 0 && (
        // Open for the retest, where the comparison is the point.
        <details key={round} className="space-y-2" open={round === 'retest'}>
          <summary className="cursor-pointer text-xs text-textDim">
            <span className="font-bold uppercase tracking-wide">
              {retestWeek ? fill(t('For the week {n} comparison'), { n: retestWeek }) : t('For the retest comparison')}
            </span>
            : {compareNames}
          </summary>
          <div className="mt-2 space-y-2">{compare.map(row)}</div>
        </details>
      )}
      <p className="text-xs text-textDim">{t('Kept with this plan, for the fill and the retest. Her phone does not see them.')}</p>
      <div className="flex justify-end gap-2">
        <button onClick={onClose} className="pill px-4 py-1.5 text-sm">
          {t('Cancel')}
        </button>
        <button onClick={save} className="pill pill-on btn-raised px-4 py-1.5 text-sm">
          {saveLabel}
        </button>
      </div>
    </Modal>
  );
}
