/**
 * The page the athlete gets: one A4 sheet, printed or saved as a PDF from the
 * browser's print dialog. In the page it is invisible (index.css, .season-print).
 */
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { fill, useT } from '../../i18n';
import { calendarFormat, formatIso } from '../../lib/e08plan';
import { loadText, seasonEnd, seasonWeeks, type Season, type SeasonPhase } from '../../lib/season';
import { SeasonChart } from './SeasonChart';

const DAY = calendarFormat({ day: 'numeric', month: 'short' });
const FULL = calendarFormat({ day: 'numeric', month: 'short', year: 'numeric' });
/** A4 less the page margins, in CSS px (190 x 277 mm at 96 dpi). */
const W = 718;
const H = 1040;

export function SeasonSheet({ name, coach, season: s, onDone }: { name: string; coach: string; season: Season; onDone: () => void }) {
  const t = useT();
  const sheet = useRef<HTMLDivElement>(null);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const el = sheet.current;
    if (!el) return;
    const title = document.title;
    // Measure off screen, then shrink a long page onto one sheet.
    const host = el.parentElement!;
    host.style.cssText = 'display:block;position:absolute;left:-9999px;top:0';
    const zoom = Math.min(1, H / el.scrollHeight);
    host.style.cssText = '';
    el.style.zoom = String(zoom);
    el.style.width = `${W / zoom}px`;
    document.title = `${name} - ${s.title || 'Season'}`; // the PDF's file name
    document.body.classList.add('printing-season');
    const end = () => done.current();
    window.addEventListener('afterprint', end);
    const go = window.setTimeout(() => window.print(), 80);
    return () => {
      window.clearTimeout(go);
      window.removeEventListener('afterprint', end);
      document.body.classList.remove('printing-season');
      document.title = title;
    };
    // One print per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const weeks = seasonWeeks(s);
  const used = s.phases.filter((p) => s.blocks.some((b) => b.phase === p.id));
  const runs = (p: SeasonPhase) => {
    let n = 1;
    return s.blocks
      .flatMap((b) => {
        const from = n;
        n += b.weeks;
        return b.phase === p.id ? [b.weeks > 1 ? `${from}-${n - 1}` : `${from}`] : [];
      })
      .join(', ');
  };
  const half = (p: SeasonPhase, side: 'land' | 'water', title: string, ink: string) => {
    const kinds = s.kinds.filter((k) => k.side === side && loadText(p.load[k.id]));
    if (!kinds.length && !p[side].length) return null;
    return (
      <div className="mt-2">
        <b className="text-[11px] font-black" style={{ color: ink }}>
          {title}
        </b>
        {kinds.map((k) => (
          <div key={k.id} className="text-[12px] font-bold">
            <span className="mr-1 inline-block h-2 w-2.5 rounded-[2px]" style={{ background: k.color }} />
            {loadText(p.load[k.id])}× {k.name}
          </div>
        ))}
        <ul className="list-disc pl-4 text-[12px] leading-snug">
          {p[side].map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ul>
      </div>
    );
  };
  return createPortal(
    <div className="season-print">
      <div ref={sheet} style={{ width: W, color: '#0f3a47', fontFamily: 'Nunito, system-ui, sans-serif', background: '#fff' }}>
        <div className="mb-4 flex justify-between text-[11px] font-black text-[#557b85]">
          <span>
            <span className="text-[#0f3a47]">
              E<span className="text-[#f3774f]">|</span>08
            </span>{' '}
            {t('Coach')}
          </span>
          <span>{fill(t('{from} to {to}'), { from: formatIso(FULL, s.start), to: formatIso(FULL, seasonEnd(s)) })}</span>
        </div>
        <div className="mb-4 flex items-end justify-between gap-6">
          <div>
            <div className="season-name text-[40px]">{name}</div>
            <div className="text-[15px] font-bold text-[#557b85]">{s.title}</div>
          </div>
          <div className="flex gap-5">
            {s.goals
              .filter((g) => g.label || g.value)
              .map((g, i) => (
                <div key={i} className="text-right">
                  <div className="text-[11px] font-black text-[#557b85]">{g.label}</div>
                  <div className="whitespace-nowrap text-[22px] font-black leading-tight">{g.value}</div>
                </div>
              ))}
          </div>
        </div>
        <div className="rounded-lg border border-[#b9dbe3] p-3">
          <SeasonChart season={s} weeks={weeks} selected={null} current={null} large />
          <div className="mt-2 flex flex-wrap gap-x-4 text-[11px] font-bold text-[#557b85]">
            {s.kinds.map((k) => (
              <span key={k.id}>
                <span className="mr-1 inline-block h-2 w-2.5 rounded-[2px]" style={{ background: k.color }} />
                {k.name}
              </span>
            ))}
            <span className="ml-auto font-normal">{t('One block is one session. Pale: when it fits, or an easy week.')}</span>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-3 gap-5">
          {used.map((p) => (
            <div key={p.id} className="min-w-0 border-t-4 pt-1.5" style={{ borderColor: p.color }}>
              <div className="text-[11px] font-bold text-[#557b85]">{fill(t('Weeks {list}'), { list: runs(p) })}</div>
              <div className="text-[20px] font-black leading-tight">{p.name}</div>
              <div className="text-[12px] font-bold">{p.focus}</div>
              {half(p, 'land', t('On land'), '#96660d')}
              {half(p, 'water', t('In the water'), '#1b7f95')}
            </div>
          ))}
        </div>
        <div className="mt-5 grid grid-cols-2 gap-5 border-t border-[#b9dbe3] pt-3">
          {s.events.length > 0 && (
            <div>
              <div className="mb-1 text-[13px] font-black">{t('Competitions')}</div>
              {s.events.map((e, i) => (
                <div key={i} className="mb-1 text-[13px]">
                  <b className="font-black">{e.name}</b>
                  <br />
                  {e.to ? fill(t('{from} to {to}'), { from: formatIso(DAY, e.from), to: formatIso(DAY, e.to) }) : formatIso(DAY, e.from)}
                  {e.note && ` · ${e.note}`}
                </div>
              ))}
            </div>
          )}
          {!!s.rules?.length && (
            <div>
              <div className="mb-1 text-[13px] font-black">{t('How we work')}</div>
              <ul className="list-disc pl-4 text-[12px] leading-snug">
                {s.rules.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
        {coach && <div className="mt-5 text-[11px] font-bold text-[#557b85]">{fill(t('Coach: {name}'), { name: coach })}</div>}
      </div>
    </div>,
    document.body,
  );
}
