/**
 * The athlete's season page over the plan maker, for a quick look while
 * writing: what this week is for, how many sessions, what comes next. It lies
 * OVER the right side and moves nothing underneath, so closing it puts the
 * coach back exactly where they were (Philipp, 2026-12-27: "take a look, then
 * close it again for writing"). Esc, the cross or the button closes it.
 *
 * A click on a week in the chart only shows that week here; the week that is
 * open in the calendar stays open.
 */
import { useEffect, useRef, useState } from 'react';
import { fill, tr, useT } from '../../i18n';
import { addDays, calendarFormat, formatIso, todayIso, uid } from '../../lib/e08plan';
import {
  loadText,
  parseSeason,
  putSeason,
  seasonEnd,
  seasonFile,
  seasonFor,
  seasonWeekOf,
  seasonWeekToShow,
  seasonWeeks,
  type SeasonSide,
  type SeasonTag,
} from '../../lib/season';
import { SeasonChart, TAG_LABEL } from './SeasonChart';
import { saveSeasons, type SeasonPerson } from './people';

const FMT = calendarFormat({ day: 'numeric', month: 'short' });
const fmt = (iso: string) => formatIso(FMT, iso);

const TAG_NOTE: Record<SeasonTag, string> = {
  easy: 'Same sessions, lighter',
  sim: 'Competition rehearsal',
  test: 'Test week',
  retest: 'Same tests again',
  taper: 'Less volume, fresh and sharp',
  comp: 'Competition week',
};

export function SeasonPanel({
  people,
  person,
  onPerson,
  monday,
  onClose,
}: {
  people: SeasonPerson[];
  person: SeasonPerson | null;
  onPerson: (key: string | null) => void;
  /** The Monday of the week open in the calendar, null when none is. */
  monday: string | null;
  onClose: () => void;
}) {
  const t = useT();
  const today = todayIso();
  const date = monday ?? today;
  const [pick, setPick] = useState<number | null>(null);
  const [err, setErr] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const close = useRef<HTMLButtonElement>(null);

  useEffect(() => setPick(null), [date, person?.key]);
  useEffect(() => setErr(false), [person?.key]);
  useEffect(() => close.current?.focus({ preventScroll: true }), []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onClose]);

  const season = seasonFor(person?.seasons, date);
  const weeks = season ? seasonWeeks(season) : [];
  const own = season ? seasonWeekToShow(season, monday, today) : null;
  const shown = weeks.find((w) => w.n === (pick ?? own)) ?? null;

  const load = async (f: File | undefined) => {
    if (!f || !person) return;
    const s = parseSeason(await f.text(), () => uid('season'));
    setErr(!s);
    if (s) saveSeasons(person.key, putSeason(person.seasons, s));
  };
  const save = () => {
    if (!season || !person) return;
    const url = URL.createObjectURL(new Blob([seasonFile(season)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${person.name || 'season'}.e08season`;
    a.click();
    URL.revokeObjectURL(url);
  };
  const remove = () => {
    if (!season || !person || !confirm(tr('Remove this season page?'))) return;
    saveSeasons(person.key, person.seasons.filter((s) => s.id !== season.id));
  };

  const side = (which: SeasonSide, title: string, ink: string, lines: string[]) => {
    if (!season || !shown) return null;
    const kinds = season.kinds.filter((k) => k.side === which && loadText(shown.load[k.id]));
    if (!kinds.length && !lines.length) return null;
    return (
      <section className="mt-2.5">
        <h4 className="text-xs font-black" style={{ color: ink }}>
          {title}
        </h4>
        <p className="flex flex-wrap gap-x-3 text-[13px] font-bold">
          {kinds.map((k) => (
            <span key={k.id} className="whitespace-nowrap">
              <span className="mr-1 inline-block h-2 w-2.5 rounded-[2px]" style={{ background: k.color }} />
              {loadText(shown.load[k.id])}× {k.name}
            </span>
          ))}
        </p>
        <ul className="list-disc pl-4 text-[13px] leading-snug">
          {lines.map((x, i) => (
            <li key={i}>{x}</li>
          ))}
        </ul>
      </section>
    );
  };

  const quiet = 'font-bold text-[#557b85] underline-offset-2 hover:text-[#0f3a47] hover:underline';
  return (
    <aside
      role="dialog"
      aria-label={t('Season page')}
      className="fixed bottom-3 right-3 top-3 z-40 w-[min(400px,calc(100vw-1.5rem))] overflow-y-auto rounded-xl border border-[#b9dbe3] bg-[#f7fdff] p-4 text-[#0f3a47] shadow-2xl [color-scheme:light]"
    >
      <header className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-2xl font-black leading-tight" style={{ fontFamily: 'Nunito, sans-serif', color: '#0f3a47' }}>
            {person?.name || t('Season page')}
          </h3>
          {season?.title && <p className="text-[13px] font-bold text-[#557b85]">{season.title}</p>}
        </div>
        <button ref={close} onClick={onClose} aria-label={t('Close')} title={`${t('Close')} (Esc)`} className="px-1.5 text-lg font-black text-[#557b85] hover:text-[#0f3a47]">
          ✕
        </button>
      </header>

      {!person && (
        <p className="mt-2 text-[13px]">{t('This plan is not linked to one athlete. Whose season do you want to see?')}</p>
      )}
      {(!person || !season) && (
        <select
          aria-label={t('Choose an athlete')}
          className="mt-2 w-full rounded-md border border-[#b9dbe3] bg-white px-2 py-1.5 text-sm text-[#0f3a47]"
          value={person?.key ?? ''}
          onChange={(e) => onPerson(e.target.value || null)}
        >
          <option value="">{t('Choose an athlete')}</option>
          {people.map((p) => (
            <option key={p.key} value={p.key}>
              {p.name || t('Unnamed athlete')}
            </option>
          ))}
        </select>
      )}
      {person && !season && (
        <p className="mt-3 text-[13px]">
          {fill(t('No season page for {name} yet.'), { name: person.name || t('Unnamed athlete') })}
          <a href={`#/season/${person.key}?new=1`} target="_blank" rel="noreferrer" className="mt-2 block w-fit rounded-lg bg-[#0f3a47] px-4 py-1.5 font-extrabold text-white">
            {t('Make a season page')}
          </a>
          <span className="mt-1 block text-xs text-[#557b85]">{t('Opens in a new tab, this plan stays as it is.')}</span>
        </p>
      )}

      {season && (
        <>
          {season.goals.length > 0 && (
            <p className="mb-2 mt-1 flex flex-wrap gap-x-4 text-[13px] font-bold text-[#557b85]">
              {season.goals.map((g, i) => (
                <span key={i}>
                  {g.label} <b className="font-black text-[#0f3a47]">{g.value}</b>
                </span>
              ))}
            </p>
          )}
          <SeasonChart season={season} weeks={weeks} selected={shown?.n ?? null} current={seasonWeekOf(season, today)} onSelect={setPick} />
          <p className="mt-1 text-[11px] text-[#557b85]">{t('One block is one session. Pale: when it fits, or an easy week.')}</p>

          {shown ? (
            <div className="mt-2.5 border-t-4 pt-2" style={{ borderColor: shown.phase.color }}>
              <div className="flex flex-wrap items-baseline gap-x-2">
                <b className="text-lg font-black leading-tight">{fill(t('Week {n}: {name}'), { n: shown.n, name: shown.name })}</b>
                {shown.tag && <b className="text-[13px] font-black text-[#b04a22]">{t(TAG_LABEL[shown.tag])}</b>}
                {pick != null && own != null && pick !== own && (
                  <button onClick={() => setPick(null)} className={`ml-auto text-xs ${quiet}`}>
                    {fill(t('Back to week {n}'), { n: own })}
                  </button>
                )}
              </div>
              <p className="text-xs font-bold text-[#557b85]">
                {fill(t('{from} to {to}'), { from: fmt(shown.monday), to: fmt(addDays(shown.monday, 6)) })} ·{' '}
                {fill(t('week {a} of {b} in this phase'), { a: shown.inBlock, b: shown.blockWeeks })}
              </p>
              {shown.phase.focus && <p className="mt-1 text-[13px] font-bold">{shown.phase.focus}</p>}
              {shown.tag && <p className="text-[13px] font-bold text-[#b04a22]">{t(TAG_NOTE[shown.tag])}</p>}
              {side('land', t('On land'), '#96660d', shown.phase.land)}
              {side('water', t('In the water'), '#1b7f95', shown.phase.water)}
            </div>
          ) : (
            <p className="mt-2.5 text-[13px] font-bold">
              {fill(t('This season runs {from} to {to}, the open week is outside it.'), { from: fmt(season.start), to: fmt(seasonEnd(season)) })}
            </p>
          )}

          {season.events.length > 0 && (
            <section className="mt-2.5">
              <h4 className="text-xs font-black">{t('Competitions')}</h4>
              {season.events.map((e, i) => (
                <p key={i} className="text-[13px]">
                  <b>{e.name}</b> · {e.to ? fill(t('{from} to {to}'), { from: fmt(e.from), to: fmt(e.to) }) : fmt(e.from)}
                  {e.note && ` · ${e.note}`}
                </p>
              ))}
            </section>
          )}
        </>
      )}

      {err && (
        <p role="alert" className="mt-3 text-[13px] font-bold text-[#b91c1c]">
          {t('That is not a season file.')}
        </p>
      )}
      {person && (
        <footer className="mt-4 flex flex-wrap gap-x-4 gap-y-1 border-t border-[#cfe6ec] pt-2 text-xs">
          <button onClick={() => file.current?.click()} className={quiet}>
            {t(season ? 'Load another file' : 'Load a season file')}
          </button>
          {season && (
            <>
              <a
                href={`#/season/${person.key}?id=${encodeURIComponent(season.id)}`}
                target="_blank"
                rel="noreferrer"
                title={t('Opens in a new tab, this plan stays as it is.')}
                className={quiet}
              >
                {t('Edit')}
              </a>
              <button onClick={save} className={quiet}>
                {t('Save as file')}
              </button>
              <button onClick={() => onPerson(null)} className={quiet}>
                {t('Other athlete')}
              </button>
              <button onClick={remove} className={`ml-auto ${quiet}`}>
                {t('Remove')}
              </button>
            </>
          )}
          <input
            ref={file}
            type="file"
            accept=".e08season,application/json"
            className="hidden"
            onChange={(e) => {
              void load(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </footer>
      )}
    </aside>
  );
}
