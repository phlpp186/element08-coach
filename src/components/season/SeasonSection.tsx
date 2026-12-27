/** An athlete's season pages on their own page: open one, make one. */
import { navigate } from '../../hooks/useHashRoute';
import { fill, useT } from '../../i18n';
import { calendarFormat, formatIso } from '../../lib/e08plan';
import { seasonEnd, seasonLength, type Season } from '../../lib/season';

const FMT = calendarFormat({ day: 'numeric', month: 'short', year: 'numeric' });

export function SeasonSection({ personKey, seasons }: { personKey: string; seasons: Season[] | undefined }) {
  const t = useT();
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-base">{t('Season page')}</h3>
        <button onClick={() => navigate(`/season/${personKey}?new=1`)} className="pill text-sm text-accent px-3 py-1.5">
          + {t('New season page')}
        </button>
      </div>
      {!seasons?.length ? (
        <p className="text-textDim text-sm">
          {t('The whole season on one page: phases, sessions per week, easy weeks and competitions. You can look at it while you write a plan.')}
        </p>
      ) : (
        seasons.map((s) => (
          <button
            key={s.id}
            onClick={() => navigate(`/season/${personKey}?id=${encodeURIComponent(s.id)}`)}
            className="block w-full rounded-lg border border-border bg-panel px-3 py-2 text-left hover:border-accent"
          >
            <span className="block text-sm text-text">{s.title || t('Season page')}</span>
            <span className="block text-xs text-textDim">
              {fill(t('{from} to {to}'), { from: formatIso(FMT, s.start), to: formatIso(FMT, seasonEnd(s)) })} ·{' '}
              {fill(t('{n} weeks'), { n: seasonLength(s) })}
            </span>
          </button>
        ))
      )}
    </section>
  );
}
