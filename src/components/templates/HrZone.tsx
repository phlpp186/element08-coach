/**
 * A heart-rate zone on a programme row on the clock, option 2A of the app
 * repo's docs/mockups/hr-target-options.html (Philipp picked 1B + 2A,
 * 2026-12-06): a heart on the row opens Zone 1 to 5, each with its bpm from
 * her threshold on this plan. Her phone shows the row on its cardio screen.
 *
 * The threshold comes from the plan the row sits on (PlanThreshold, set by
 * the plan builder from her results, typed or from her phone); a template
 * in the library has none, and its rows get bpm once they are on her plan
 * and "Fill from her tests" runs.
 */
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { fill, useT } from '../../i18n';
import { HR_ZONE_COUNT, hrBpmText, zoneBpmText, type HrTarget } from '../../lib/coachTemplates/hrTarget';

/** Her threshold on the plan being edited, and where it came from. */
export interface PlanThreshold {
  bpm: number;
  /** The coach typed her results (else her phone sent them). */
  typed: boolean;
  /** When, "Dec 6". */
  date: string;
}

export const PlanThresholdContext = createContext<PlanThreshold | null>(null);

/** Z1 to Z5 in the app's colours (its HeartRateLive ZONE_COLORS), so a zone
 *  looks the same here and on her phone. */
const ZONE_COLORS = ['#5B8DEF', '#33D17A', '#FFB020', '#FF8A3D', '#F50537'];

const Heart = () => (
  <svg viewBox="0 0 24 24" width="11" height="11" aria-hidden="true" className="flex-none fill-current">
    <path d="M12 21.4l-1.5-1.3C5.4 15.4 2 12.3 2 8.5 2 5.4 4.4 3 7.5 3c1.7 0 3.4.8 4.5 2.1C13.1 3.8 14.8 3 16.5 3 19.6 3 22 5.4 22 8.5c0 3.8-3.4 6.9-8.5 11.5L12 21.4z" />
  </svg>
);

export function HrZonePill({ value, onChange }: { value: HrTarget | undefined; onChange: (hr: HrTarget | undefined) => void }) {
  const t = useT();
  const plan = useContext(PlanThresholdContext);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', away);
    window.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', away);
      window.removeEventListener('keydown', esc);
    };
  }, [open]);

  // The plan's threshold first: a row copied earlier may hold an older one,
  // which the fill moves on.
  const lthr = plan?.bpm ?? value?.lthr;
  const bpm = value ? hrBpmText({ zone: value.zone, ...(lthr ? { lthr } : {}) }) : null;
  const pick = (zone: number | null) => {
    onChange(zone == null ? undefined : { zone, ...(lthr ? { lthr } : {}) });
    setOpen(false);
  };

  return (
    <span ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        title={t('A heart-rate zone: her phone shows her heart rate against it.')}
        className={`flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-extrabold ${
          value ? 'border-[#33D17A]/60 bg-[#33D17A]/10 text-[#7ff0ae]' : 'border-border text-textDim'
        }`}
      >
        <Heart />
        {value
          ? bpm
            ? fill(t('Zone {n} · {bpm}'), { n: value.zone, bpm })
            : fill(t('Zone {n}'), { n: value.zone })
          : t('Zone')}
        <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <div
          role="menu"
          className="board absolute left-0 top-full z-30 mt-1 w-60 space-y-0.5 p-1.5 shadow-lg"
        >
          <button
            type="button"
            role="menuitemradio"
            aria-checked={!value}
            onClick={() => pick(null)}
            className={`flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-xs ${!value ? 'bg-white/5' : 'hover:bg-white/5'}`}
          >
            <span className="h-2.5 w-2.5 flex-none rounded-sm border border-border" />
            <span className="flex-1 font-bold">{t('No target')}</span>
          </button>
          {Array.from({ length: HR_ZONE_COUNT }, (_, i) => i + 1).map((z) => (
            <button
              key={z}
              type="button"
              role="menuitemradio"
              aria-checked={value?.zone === z}
              onClick={() => pick(z)}
              className={`flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-xs ${
                value?.zone === z ? 'bg-[#33D17A]/15' : 'hover:bg-white/5'
              }`}
            >
              <span className="h-2.5 w-2.5 flex-none rounded-sm" style={{ background: ZONE_COLORS[z - 1] }} />
              <span className="flex-1 font-bold">{fill(t('Zone {n}'), { n: z })}</span>
              {lthr ? <span className="font-bold text-textDim">{zoneBpmText(z, lthr)}</span> : null}
            </button>
          ))}
          <p className="px-2 pb-1 pt-1.5 text-[11px] leading-snug text-textDim">
            {plan
              ? fill(
                  plan.typed
                    ? t('From her threshold {bpm} (typed by you, {date}).')
                    : t('From her threshold {bpm} (from her phone, {date}).'),
                  { bpm: plan.bpm, date: plan.date },
                )
              : t('No threshold yet: the bpm come with her results.')}
          </p>
        </div>
      )}
    </span>
  );
}
