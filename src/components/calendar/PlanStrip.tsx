/**
 * The whole plan as a strip over the calendar (Philipp's pick 2B of
 * element08-app/docs/mockups/portal-effort-options.html, 2026-12-12): every
 * week a bar as tall as its intensity, in the effort colours of the app, the
 * number on top and the phases underneath, so the shape of a long plan shows
 * without scrolling. A click on a bar opens that week. For a plan that is out
 * with one athlete, a ring marks the average effort she reported that week.
 * It folds away to one line, remembered in this browser.
 */
import { useState } from 'react';
import { fill, useT } from '../../i18n';
import { effortHex } from '../../lib/effortColor';
import { MESO_LABEL } from '../../lib/e08plan';
import { PHASE_HEX, PHASE_INK } from '../../lib/phaseColor';
import type { StripPhase, StripWeek } from '../../lib/planStrip';

const FOLD_KEY = 'element08.coach.planStrip.folded';
/** Bar height at intensity 10, px. */
const H = 72;
const one = (v: number) => (Math.round(v * 10) / 10).toFixed(1);

export function PlanStrip({
  weeks,
  phases,
  open,
  athlete,
  onOpen,
}: {
  weeks: StripWeek[];
  phases: StripPhase[];
  open: number;
  /** Whose reported efforts the rings show; null hides the rings' legend. */
  athlete: string | null;
  onOpen: (week: number) => void;
}) {
  const t = useT();
  const [folded, setFolded] = useState(() => {
    try {
      return localStorage.getItem(FOLD_KEY) === '1';
    } catch {
      return false;
    }
  });
  const fold = (v: boolean) => {
    setFolded(v);
    try {
      localStorage.setItem(FOLD_KEY, v ? '1' : '0');
    } catch {
      // Private mode: it stays as chosen until the page reloads.
    }
  };
  if (!weeks.length) return null;
  if (folded)
    return (
      <button onClick={() => fold(false)} className="text-xs text-textDim hover:text-text">
        ▸ {t('Weeks at a glance')}
      </button>
    );

  const short = weeks.length <= 16;
  const anyFelt = weeks.some((w) => w.felt != null);
  return (
    <section className="rounded-lg border border-border bg-panel px-3 pb-2 pt-1.5" aria-label={t('Weeks at a glance')}>
      <div className="flex">
        {weeks.map((w, i) => {
          const hex = effortHex(w.level);
          const label = `${t('Week')} ${i + 1}: ${t('Intensity')} ${w.level ?? '–'}${
            w.felt != null && athlete ? ` · ${fill(t('{name} felt {n}'), { name: athlete, n: one(w.felt) })}` : ''
          }`;
          return (
            <button
              key={i}
              onClick={() => onOpen(i)}
              title={label}
              aria-label={label}
              aria-current={w.isThisWeek ? 'date' : undefined}
              className={`group relative flex min-w-0 flex-1 flex-col items-center rounded-md px-0.5 pt-1 hover:bg-accent/10 ${
                w.isThisWeek ? 'bg-highlight/10 outline outline-1 outline-highlight' : ''
              }`}
            >
              <div className="relative flex w-full flex-col items-center justify-end" style={{ height: H + 18 }}>
                {hex ? (
                  <>
                    <span className="font-num text-sm font-bold leading-[18px] text-text">{w.level}</span>
                    <span
                      className={`block w-full max-w-[3.5rem] rounded-t ${w.isPast ? 'opacity-80' : ''}`}
                      style={{ height: (w.level! / 10) * H, background: hex }}
                    />
                  </>
                ) : (
                  <span className="mb-0.5 block h-0.5 w-3/5 bg-textDim/50" />
                )}
                {w.felt != null && (
                  <span
                    className="pointer-events-none absolute left-1/2 h-3 w-3 -translate-x-1/2 rounded-full border-2 border-text shadow-[0_0_0_1px_rgba(0,0,0,0.45)]"
                    style={{ bottom: (w.felt / 10) * H - 6 }}
                  />
                )}
              </div>
              <span
                className={`mt-0.5 whitespace-nowrap text-[10px] font-bold ${
                  i === open ? 'text-accent' : w.isThisWeek ? 'text-highlight' : 'text-textDim'
                }`}
              >
                {short ? fill(t('Wk {n}'), { n: i + 1 }) : i + 1}
              </span>
            </button>
          );
        })}
      </div>
      {phases.length > 0 && (
        <div className="relative mt-1 h-3.5">
          {phases.map((p) => (
            <span
              key={p.first}
              className="absolute top-0 h-full overflow-hidden whitespace-nowrap rounded px-1.5 text-[9px] font-bold uppercase leading-[14px] tracking-wide"
              style={{
                left: `calc(${(p.first / weeks.length) * 100}% + 2px)`,
                width: `calc(${(p.weeks / weeks.length) * 100}% - 4px)`,
                background: PHASE_HEX[p.type],
                color: PHASE_INK,
              }}
            >
              {p.name.trim() || t(MESO_LABEL[p.type])}
            </span>
          ))}
        </div>
      )}
      <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-textDim">
        <span>{t('Bar = the week’s intensity. Click a bar to open that week.')}</span>
        {athlete && anyFelt && (
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-full border-2 border-text" />
            {fill(t('{name}’s average felt effort'), { name: athlete })}
          </span>
        )}
        <button onClick={() => fold(true)} className="ml-auto hover:text-text">
          ▾ {t('Fold away')}
        </button>
      </div>
    </section>
  );
}
