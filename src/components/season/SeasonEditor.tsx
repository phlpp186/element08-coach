/**
 * Step 2 of a season page: the page itself, written on where it stands. Every
 * change is stored at once, Undo takes them back one by one.
 */
import { useState } from 'react';
import { fill, tr, useT } from '../../i18n';
import { addDays, calendarFormat, formatIso, todayIso, uid } from '../../lib/e08plan';
import {
  loadText,
  MAX_WEEKS,
  SEASON_TAGS,
  seasonEnd,
  seasonLength,
  seasonWeekOf,
  seasonWeeks,
  type Season,
  type SeasonPhase,
  type SeasonTag,
} from '../../lib/season';
import {
  clearWeekLoad,
  extendTo,
  newPhaseAt,
  patchPhase,
  removeBlock,
  removeKind,
  resizeBlock,
  SEASON_COLORS,
  setBlockPhase,
  setEvents,
  setStart,
  setTag,
  setWeekLoad,
  splitBlock,
} from '../../lib/seasonMaker';
import { PageText, Stepper } from './fields';
import { SeasonChart, TAG_LABEL } from './SeasonChart';

const FMT = calendarFormat({ day: 'numeric', month: 'short' });
const fmt = (iso: string) => formatIso(FMT, iso);
const NEW = '\u0000new';
const cap = 'mb-1.5 text-sm font-black';
const link = 'text-xs font-bold text-[#557b85] underline-offset-2 hover:text-[#0f3a47] hover:underline disabled:opacity-40';

export function SeasonEditor({ name, season: s, onChange }: { name: string; season: Season; onChange: (s: Season) => void }) {
  const t = useT();
  const today = todayIso();
  const [pick, setPick] = useState<number | null>(null);
  const [kindsOpen, setKindsOpen] = useState(false);
  const weeks = seasonWeeks(s);
  const week = weeks.find((w) => w.n === pick) ?? null;
  const total = seasonLength(s);
  const end = seasonEnd(s);
  const set = (p: Partial<Season>) => onChange({ ...s, ...p });
  const x = (label: string, run: () => void) => (
    <button onClick={run} aria-label={label} title={label} className="shrink-0 px-1 text-sm font-black text-[#86a4ac] hover:text-[#b91c1c]">
      ✕
    </button>
  );

  /** [planned, when it fits] of one kind, for a phase or a single week. */
  const loadRow = (kindId: string, v: [number, number] | undefined, save: (v: [number, number]) => void) => {
    const k = s.kinds.find((y) => y.id === kindId)!;
    const [a, b] = v ?? [0, 0];
    return (
      <div key={k.id} className="flex items-center gap-1.5 py-0.5 text-[13px] font-bold">
        <span className="h-2 w-2.5 shrink-0 rounded-[2px]" style={{ background: k.color }} />
        <span className="min-w-0 flex-1 truncate" title={k.name}>
          {k.name}
        </span>
        <Stepper label={k.name} value={a} min={0} max={14} onChange={(n) => save([n, b])} />
        <select
          className="season-pick"
          aria-label={`${k.name}: ${t('when it fits')}`}
          title={t('when it fits')}
          value={b}
          onChange={(e) => save([a, Number(e.target.value)])}
        >
          {[...new Set([0, 1, 2, 3, b])].map((n) => (
            <option key={n} value={n}>
              +{n}
            </option>
          ))}
        </select>
      </div>
    );
  };

  const textLines = (p: SeasonPhase, side: 'land' | 'water', title: string, ink: string) => (
    <div className="mt-2.5">
      <h5 className="text-xs font-black" style={{ color: ink }}>
        {title}
      </h5>
      {s.kinds
        .filter((k) => k.side === side)
        .map((k) => loadRow(k.id, p.load[k.id], (v) => onChange(patchPhase(s, p.id, { load: { ...p.load, [k.id]: v } }))))}
      <div className="mt-1 text-[13px]">
        <PageText
          lines
          label={`${p.name}, ${title}`}
          placeholder={t('What to work on, one per line')}
          value={p[side].join('\n')}
          onCommit={(v) => onChange(patchPhase(s, p.id, { [side]: v.split('\n').map((l) => l.trim()).filter(Boolean) }))}
        />
      </div>
    </div>
  );

  const used = s.phases.filter((p) => s.blocks.some((b) => b.phase === p.id));
  const outside = s.events.filter((e) => seasonWeekOf(s, e.from) == null);
  const event = (i: number, p: Partial<Season['events'][number]>) =>
    onChange(setEvents(s, s.events.map((e, k) => (k === i ? { ...e, ...p } : e))));

  return (
    <div className="season-paper space-y-5 p-5">
      <header className="flex flex-wrap items-start gap-x-8 gap-y-3">
        <div className="min-w-[16rem] flex-1">
          <h3 className="season-name text-3xl">{name}</h3>
          <div className="mt-1 font-bold text-[#557b85]">
            <PageText label={t('Title')} value={s.title} onCommit={(title) => set({ title: title.trim() })} />
          </div>
          <label className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs font-bold text-[#557b85]">
            {t('Starts')}
            <input
              type="date"
              className="season-pick"
              value={s.start}
              onChange={(e) => e.target.value && onChange(setStart(s, e.target.value))}
            />
            · {fill(t('{n} weeks'), { n: total })} · {fill(t('to {date}'), { date: fmt(end) })}
          </label>
        </div>
        <div>
          <h4 className={cap}>{t('Goals')}</h4>
          {s.goals.map((g, i) => (
            <div key={i} className="mb-1 flex items-center gap-2 text-sm font-bold">
              <span className="w-16">
                <PageText label={t('Discipline')} value={g.label} onCommit={(v) => set({ goals: s.goals.map((y, k) => (k === i ? { ...y, label: v } : y)) })} />
              </span>
              <span className="w-32">
                <PageText label={t('Goal')} value={g.value} onCommit={(v) => set({ goals: s.goals.map((y, k) => (k === i ? { ...y, value: v } : y)) })} />
              </span>
              {x(t('Remove'), () => set({ goals: s.goals.filter((_, k) => k !== i) }))}
            </div>
          ))}
          <button className={link} onClick={() => set({ goals: [...s.goals, { label: '', value: '' }] })}>
            + {t('Goal')}
          </button>
        </div>
      </header>

      <div className="overflow-x-auto pb-1">
        <div style={{ minWidth: Math.max(480, total * 24) }}>
          <SeasonChart
            season={s}
            weeks={weeks}
            selected={pick}
            current={seasonWeekOf(s, today)}
            onSelect={(n) => setPick((p) => (p === n ? null : n))}
            large
          />
        </div>
      </div>

      {week ? (
        <section className="rounded-lg border border-[#b9dbe3] bg-[#e9f6fa] p-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <b className="text-base font-black">{fill(t('Week {n}: {name}'), { n: week.n, name: week.name })}</b>
            <span className="text-xs font-bold text-[#557b85]">
              {fill(t('{from} to {to}'), { from: fmt(week.monday), to: fmt(addDays(week.monday, 6)) })}
            </span>
            <select
              className="season-pick"
              aria-label={t('Kind of week')}
              value={week.tag ?? ''}
              onChange={(e) => onChange(setTag(s, week.n, (e.target.value || null) as SeasonTag | null))}
            >
              <option value="">{t('Normal week')}</option>
              {SEASON_TAGS.map((g) => (
                <option key={g} value={g}>
                  {t(TAG_LABEL[g])}
                </option>
              ))}
            </select>
            {s.marks[week.n]?.load && (
              <button className={link} onClick={() => onChange(clearWeekLoad(s, week.n))}>
                {t('Same numbers as its phase')}
              </button>
            )}
            <span className="ml-auto">{x(t('Close'), () => setPick(null))}</span>
          </div>
          <div className="mt-2 grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
            {s.kinds.map((k) => loadRow(k.id, week.load[k.id], (v) => onChange(setWeekLoad(s, week.n, k.id, v))))}
          </div>
        </section>
      ) : (
        <p className="!mt-1 text-xs text-[#557b85]">{t('Click a week to make it easy, a test or a competition, or to give it its own numbers.')}</p>
      )}

      <section>
        <h4 className={cap}>{t('Phases')}</h4>
        <div className="space-y-1">
          {s.blocks.map((b, i) => {
            const p = s.phases.find((y) => y.id === b.phase)!;
            const from = s.blocks.slice(0, i).reduce((n, y) => n + y.weeks, 1);
            const next = s.blocks[i + 1];
            return (
              <div key={i} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] font-bold">
                <span className="h-4 w-1.5 rounded-sm" style={{ background: p.color }} />
                <select
                  className="season-pick w-36"
                  aria-label={fill(t('Phase of weeks {a} to {b}'), { a: from, b: from + b.weeks - 1 })}
                  value={b.phase}
                  onChange={(e) =>
                    onChange(e.target.value === NEW ? newPhaseAt(s, i, uid('phase'), tr('New phase')) : setBlockPhase(s, i, e.target.value))
                  }
                >
                  {s.phases.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.name}
                    </option>
                  ))}
                  <option value={NEW}>+ {t('New phase')}</option>
                </select>
                <span className="w-44">
                  <PageText
                    label={t('Name in the chart')}
                    placeholder={p.name}
                    value={b.label ?? ''}
                    onCommit={(v) =>
                      set({ blocks: s.blocks.map((y, k) => (k === i ? { phase: y.phase, weeks: y.weeks, ...(v.trim() ? { label: v.trim() } : {}) } : y)) })
                    }
                  />
                </span>
                <Stepper
                  label={b.label ?? p.name}
                  value={b.weeks}
                  min={1}
                  max={next ? b.weeks + next.weeks - 1 : b.weeks + MAX_WEEKS - total}
                  onChange={(n) => onChange(resizeBlock(s, i, n - b.weeks))}
                />
                <span className="text-xs text-[#557b85]">
                  {t(b.weeks === 1 ? 'week' : 'weeks')} · {b.weeks > 1 ? `${from}-${from + b.weeks - 1}` : from}
                </span>
                <button className={link} disabled={b.weeks < 2} onClick={() => onChange(splitBlock(s, i))}>
                  {t('Split')}
                </button>
                {s.blocks.length > 1 && x(t('Remove'), () => onChange(removeBlock(s, i)))}
              </div>
            );
          })}
        </div>
        <p className="mt-1.5 text-xs text-[#557b85]">
          {t('A week added to a phase comes from the next one, so competitions keep their date. The last phase makes the season longer.')}
        </p>
      </section>

      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {used.map((p) => (
          <section key={p.id} className="min-w-0 border-t-4 pt-2" style={{ borderColor: p.color }}>
            <div className="flex items-center gap-2 text-lg font-black">
              <PageText label={t('Name')} value={p.name} onCommit={(v) => v.trim() && onChange(patchPhase(s, p.id, { name: v.trim() }))} />
              <span className="flex shrink-0 gap-1" role="group" aria-label={t('Colour')}>
                {SEASON_COLORS.map((c) => (
                  <button
                    key={c}
                    aria-label={`${t('Colour')} ${c}`}
                    aria-pressed={c === p.color}
                    onClick={() => onChange(patchPhase(s, p.id, { color: c }))}
                    className={`h-3.5 w-3.5 rounded-sm ${c === p.color ? 'outline outline-2 outline-offset-1 outline-[#0f3a47]' : ''}`}
                    style={{ background: c }}
                  />
                ))}
              </span>
            </div>
            <div className="text-[13px] font-bold">
              <PageText label={t('Focus')} value={p.focus} onCommit={(v) => onChange(patchPhase(s, p.id, { focus: v.trim() }))} />
            </div>
            {textLines(p, 'land', t('On land'), '#96660d')}
            {textLines(p, 'water', t('In the water'), '#1b7f95')}
          </section>
        ))}
      </div>

      <section>
        <button className={link} aria-expanded={kindsOpen} onClick={() => setKindsOpen((o) => !o)}>
          {kindsOpen ? '▾' : '▸'} {t('Kinds of session')}
        </button>
        {kindsOpen && (
          <div className="mt-2 max-w-md space-y-1">
            {s.kinds.map((k) => {
              const put = (p: Partial<typeof k>) => set({ kinds: s.kinds.map((y) => (y.id === k.id ? { ...y, ...p } : y)) });
              return (
                <div key={k.id} className="flex items-center gap-2 text-[13px] font-bold">
                  <input type="color" aria-label={`${t('Colour')}: ${k.name}`} className="h-6 w-7 shrink-0 cursor-pointer border-0 bg-transparent p-0" value={k.color} onChange={(e) => put({ color: e.target.value })} />
                  <PageText label={t('Name')} value={k.name} onCommit={(v) => v.trim() && put({ name: v.trim() })} />
                  <select className="season-pick" aria-label={`${k.name}: ${t('On land')} / ${t('In the water')}`} value={k.side} onChange={(e) => put({ side: e.target.value === 'water' ? 'water' : 'land' })}>
                    <option value="land">{t('On land')}</option>
                    <option value="water">{t('In the water')}</option>
                  </select>
                  {x(t('Remove'), () => onChange(removeKind(s, k.id)))}
                </div>
              );
            })}
            <button className={link} onClick={() => set({ kinds: [...s.kinds, { id: uid('kind'), name: tr('New kind'), side: 'land', color: '#8f7fd1' }] })}>
              + {t('Kind of session')}
            </button>
          </div>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section>
          <h4 className={cap}>{t('Competitions')}</h4>
          {s.events.map((e, i) => (
            <div key={i} className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] font-bold">
              <span className="min-w-[8rem] flex-1">
                <PageText label={t('Name')} value={e.name} onCommit={(v) => v.trim() && event(i, { name: v.trim() })} />
              </span>
              <input type="date" className="season-pick" aria-label={t('First day')} value={e.from} onChange={(ev) => ev.target.value && event(i, { from: ev.target.value, to: e.to && e.to > ev.target.value ? e.to : undefined })} />
              <input type="date" className="season-pick" aria-label={t('Last day (optional)')} title={t('Last day (optional)')} min={e.from} value={e.to ?? ''} onChange={(ev) => event(i, { to: ev.target.value > e.from ? ev.target.value : undefined })} />
              {x(t('Remove'), () => onChange(setEvents(s, s.events.filter((_, k) => k !== i))))}
            </div>
          ))}
          {outside.length > 0 && (
            <p role="alert" className="mb-1.5 text-xs font-bold text-[#b04a22]">
              {fill(t('Outside this season: {names}'), { names: outside.map((e) => e.name).join(', ') })}
              {outside.some((e) => e.from > end && seasonWeekOf(extendTo(s, e.from), e.from) != null) && (
                <button
                  className="ml-2 underline"
                  onClick={() => {
                    const last = outside.filter((e) => e.from > end).reduce((m, e) => (e.from > m ? e.from : m), end);
                    // Added again, so the new weeks become competition weeks.
                    onChange(setEvents({ ...extendTo(s, last), events: s.events.filter((e) => !outside.includes(e)) }, s.events));
                  }}
                >
                  {t('Make the season longer')}
                </button>
              )}
            </p>
          )}
          <button className={link} onClick={() => onChange(setEvents(s, [...s.events, { name: tr('Competition'), from: addDays(end, -1) }]))}>
            + {t('Competition')}
          </button>
        </section>
        <section>
          <h4 className={cap}>{t('How we work (on the PDF)')}</h4>
          <div className="text-[13px]">
            <PageText
              lines
              label={t('How we work (on the PDF)')}
              placeholder={t('What the athlete should know, one per line')}
              value={(s.rules ?? []).join('\n')}
              onCommit={(v) => set({ rules: v.split('\n').map((l) => l.trim()).filter(Boolean) })}
            />
          </div>
        </section>
      </div>
      <p className="text-[11px] text-[#557b85]">
        {t('One block is one session. Pale: when it fits, or an easy week.')} 2 +1 = {loadText([2, 1])}, {t('when it fits')}.
      </p>
    </div>
  );
}
