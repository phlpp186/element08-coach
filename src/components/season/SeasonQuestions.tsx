/**
 * Step 1 of a season page: a few answers, and the page they make next to them
 * while the coach types. Nothing is stored until "Make the page".
 */
import { useMemo, useState } from 'react';
import { fill, useT } from '../../i18n';
import { disciplineById, formatValue } from '../../lib/disciplines';
import { addDays, uid } from '../../lib/e08plan';
import { MAX_WEEKS, seasonLength, seasonWeeks, type Season } from '../../lib/season';
import { ASKED, suggestSeason, type SeasonAnswers, type SeasonWords } from '../../lib/seasonMaker';
import type { Athlete, Competition } from '../../lib/types';
import { SeasonChart } from './SeasonChart';
import { Stepper } from './fields';

export function useSeasonWords(): SeasonWords {
  const t = useT();
  return useMemo(
    () => ({
      title: (weeks, comp) => (comp ? fill(t('{n} weeks to {name}'), { n: weeks, name: comp }) : fill(t('{n} weeks'), { n: weeks })),
      kinds: {
        str: t('Strength'),
        cond: t('Conditioning'),
        dry: t('Dry holds'),
        pool: t('Pool'),
        depth: t('Depth'),
      },
      phases: {
        base: {
          name: t('Base'),
          focus: t('Fitness and technique'),
          land: [t('Strength: full body'), t('CO₂ tables, easy holds')],
          water: [t('Technique and easy volume')],
        },
        build: {
          name: t('Build'),
          focus: t('Longer and deeper'),
          land: [t('Strength: heavier, fewer reps'), t('O₂ tables, longer holds')],
          water: [t('Step by step towards the goal')],
        },
        peak: {
          name: t('Peak'),
          focus: t('Ready on the day'),
          land: [t('Keep strength, less volume')],
          water: [t('One competition rehearsal'), t('Less volume, fresh and sharp')],
        },
      },
      buildAgain: t('Build again'),
      competition: t('Competition'),
      rules: [
        t('Every session is in your ELEMENT | 08 app. Log it there, with effort 1-10.'),
        t('Not recovered? Scale down and tell me, so I can adjust.'),
      ],
    }),
    [t],
  );
}

const lbl = 'mb-1 mt-4 font-heading text-base text-text first:mt-0';

export function SeasonQuestions({
  name,
  start,
  competitions,
  goals,
  onMake,
  onFile,
}: {
  name: string;
  start: string;
  competitions: Competition[];
  goals: Athlete['goals'];
  onMake: (s: Season) => void;
  onFile: () => void;
}) {
  const t = useT();
  const words = useSeasonWords();
  const [a, setA] = useState<SeasonAnswers>(() => {
    const comps = competitions
      .filter((c) => c.date >= start)
      .sort((x, y) => x.date.localeCompare(y.date))
      .map((c) => ({ name: c.name, date: c.date }));
    return {
      start,
      competitions: comps.length ? comps : [{ name: '', date: '' }],
      weeks: 12,
      goals: goals.length
        ? goals.map((g) => {
            const d = disciplineById(g.discipline);
            return { label: d?.label ?? g.discipline, value: d && g.target ? formatValue(d, g.target) : '' };
          })
        : [{ label: '', value: '' }],
      sessions: { str: 2, cond: 1, dry: 2, pool: 2, depth: 0 },
      easyEvery: 4,
    };
  });
  const [id] = useState(() => uid('season'));
  const patch = (p: Partial<SeasonAnswers>) => setA((x) => ({ ...x, ...p }));
  const season = useMemo(() => suggestSeason(a, words, id), [a, words, id]);
  const weeks = seasonWeeks(season);
  const latest = addDays(season.start, MAX_WEEKS * 7 - 1);
  const left = a.competitions.filter((c) => c.date && (c.date < season.start || c.date > latest));
  const comp = (i: number, p: Partial<SeasonAnswers['competitions'][number]>) =>
    patch({ competitions: a.competitions.map((c, k) => (k === i ? { ...c, ...p } : c)) });
  const goal = (i: number, p: Partial<SeasonAnswers['goals'][number]>) =>
    patch({ goals: a.goals.map((g, k) => (k === i ? { ...g, ...p } : g)) });
  const x = (run: () => void) => (
    <button onClick={run} className="shrink-0 px-1 text-sm text-textDim hover:text-red" aria-label={t('Remove')} title={t('Remove')}>
      ✕
    </button>
  );

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[340px_minmax(0,1fr)]">
      <section className="board p-4">
        <h3 className={lbl}>{t('When does it start?')}</h3>
        <input
          type="date"
          className="field w-full"
          aria-label={t('When does it start?')}
          value={a.start}
          onChange={(e) => e.target.value && patch({ start: e.target.value })}
        />
        <h3 className={lbl}>{t('Competitions')}</h3>
        <div className="space-y-1.5">
          {a.competitions.map((c, i) => (
            <div key={i} className="flex items-center gap-1.5">
              <input className="field min-w-0 flex-1" placeholder={t('Name')} aria-label={t('Name')} value={c.name} onChange={(e) => comp(i, { name: e.target.value })} />
              <input type="date" className="field w-[9.5rem] shrink-0" aria-label={t('Date')} value={c.date} onChange={(e) => comp(i, { date: e.target.value })} />
              {x(() => patch({ competitions: a.competitions.filter((_, k) => k !== i) }))}
            </div>
          ))}
        </div>
        <button onClick={() => patch({ competitions: [...a.competitions, { name: '', date: '' }] })} className="pill mt-1.5 px-3 py-0.5 text-xs">
          + {t('Competition')}
        </button>
        {left.length > 0 && (
          <p role="alert" className="mt-1.5 text-xs text-amber">
            {fill(t('Left out, before the start or more than {n} weeks after it: {names}'), {
              n: MAX_WEEKS,
              names: left.map((c) => c.name.trim() || c.date).join(', '),
            })}
          </p>
        )}
        {season.events.length === 0 && (
          <div className="mt-3 flex items-center justify-between text-sm">
            <span className="text-textDim">{t('No competition: how many weeks?')}</span>
            <Stepper label={t('Weeks')} value={a.weeks} min={1} max={MAX_WEEKS} onChange={(weeksN) => patch({ weeks: weeksN })} />
          </div>
        )}
        <h3 className={lbl}>{t('Goals')}</h3>
        <div className="space-y-1.5">
          {a.goals.map((g, i) => (
            <div key={i} className="flex items-center gap-1.5">
              <input className="field w-24 shrink-0" placeholder="DYN" aria-label={t('Discipline')} value={g.label} onChange={(e) => goal(i, { label: e.target.value })} />
              <input className="field min-w-0 flex-1" placeholder="150 m" aria-label={t('Goal')} value={g.value} onChange={(e) => goal(i, { value: e.target.value })} />
              {x(() => patch({ goals: a.goals.filter((_, k) => k !== i) }))}
            </div>
          ))}
        </div>
        <button onClick={() => patch({ goals: [...a.goals, { label: '', value: '' }] })} className="pill mt-1.5 px-3 py-0.5 text-xs">
          + {t('Goal')}
        </button>
        <h3 className={lbl}>{t('Sessions in a full week')}</h3>
        <div className="space-y-1">
          {ASKED.map((k) => (
            <div key={k.id} className="flex items-center gap-2 text-sm">
              <span className="h-2.5 w-3 rounded-sm" style={{ background: k.color }} />
              <span className="flex-1">{words.kinds[k.id]}</span>
              <Stepper
                label={words.kinds[k.id]}
                value={a.sessions[k.id] ?? 0}
                min={0}
                max={7}
                onChange={(n) => patch({ sessions: { ...a.sessions, [k.id]: n } })}
              />
            </div>
          ))}
        </div>
        <h3 className={lbl}>{t('Easy week')}</h3>
        <select className="field w-full" aria-label={t('Easy week')} value={a.easyEvery} onChange={(e) => patch({ easyEvery: Number(e.target.value) })}>
          <option value={0}>{t('None')}</option>
          <option value={3}>{t('Every 3rd week')}</option>
          <option value={4}>{t('Every 4th week')}</option>
        </select>
      </section>

      <div className="space-y-3">
        <section className="season-paper p-5">
          <h3 className="season-name text-3xl">{name}</h3>
          <p className="mb-4 font-bold text-[#557b85]">{season.title}</p>
          <SeasonChart season={season} weeks={weeks} selected={null} current={null} large />
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs font-bold text-[#557b85]">
            {season.kinds.map((k) => (
              <span key={k.id}>
                <span className="mr-1 inline-block h-2 w-2.5 rounded-[2px]" style={{ background: k.color }} />
                {k.name}
              </span>
            ))}
          </div>
        </section>
        <div className="flex flex-wrap items-center gap-3">
          <button onClick={() => onMake(season)} disabled={seasonLength(season) < 1} className="pill pill-on btn-raised px-5 py-1.5">
            {t('Make the page')}
          </button>
          <span className="text-sm text-textDim">{t('Everything on it can be changed in the next step.')}</span>
          <button onClick={onFile} className="ml-auto text-sm text-accent hover:underline">
            {t('Load a season file')}
          </button>
        </div>
      </div>
    </div>
  );
}
