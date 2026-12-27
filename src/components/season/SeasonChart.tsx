/**
 * The season as blocks: one column per week, one block per session, land above
 * the waterline and water below it, the phases across the top. Pale blocks are
 * "when it fits", a whole pale column is an easy week.
 */
import { fill, useT } from '../../i18n';
import { calendarFormat, formatIso } from '../../lib/e08plan';
import type { Season, SeasonSide, SeasonTag, SeasonWeek } from '../../lib/season';

export const TAG_LABEL: Record<SeasonTag, string> = {
  easy: 'Easy',
  sim: 'Simulation',
  test: 'Test',
  retest: 'Retest',
  taper: 'Taper',
  comp: 'Competition',
};
/** The same under a week of the large chart, where there is no room for words. */
const TAG_SHORT: Record<SeasonTag, string> = { easy: 'EASY', sim: 'SIM', test: 'TEST', retest: 'RETEST', taper: 'TAPER', comp: 'COMP' };
const RACE: SeasonTag[] = ['test', 'taper', 'comp'];
const MONTH = calendarFormat({ month: 'short' });

export function SeasonChart({
  season,
  weeks,
  selected,
  current,
  onSelect,
  large = false,
}: {
  season: Season;
  weeks: SeasonWeek[];
  selected: number | null;
  /** The week that holds today. */
  current: number | null;
  /** Without it the chart is a picture (the PDF, a preview). */
  onSelect?: (n: number) => void;
  /** Dates, months and the week's tag in letters: the maker and the PDF. */
  large?: boolean;
}) {
  const t = useT();
  const B = large ? 13 : 9; // a block and its gap
  const cols = { gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))` };
  const blocks = (w: SeasonWeek, side: SeasonSide) =>
    season.kinds
      .filter((k) => k.side === side)
      .flatMap((k) => {
        const [solid, extra] = w.load[k.id] ?? [0, 0];
        const easy = w.tag === 'easy';
        return Array.from({ length: solid + extra }, (_, i) => (
          <span
            key={`${k.id}${i}`}
            className="block w-full shrink-0 rounded-[2px]"
            style={{ height: B - 2, background: k.color, opacity: (i >= solid ? 0.4 : 1) * (easy ? 0.5 : 1) }}
          />
        ));
      });
  const tall = (side: SeasonSide) =>
    Math.max(
      1,
      ...weeks.map((w) =>
        season.kinds.filter((k) => k.side === side).reduce((n, k) => n + (w.load[k.id]?.[0] ?? 0) + (w.load[k.id]?.[1] ?? 0), 0),
      ),
    ) * B;
  const land = tall('land');
  const water = tall('water');
  const starts = weeks.filter((w) => w.inBlock === 1);
  // Numbers under every week stay readable up to about 26; longer seasons
  // show every other one.
  const step = weeks.length > 30 ? 2 : 1;
  // Each week counts to the month of its Monday.
  const months: { name: string; from: number; weeks: number }[] = [];
  for (const w of weeks) {
    const name = formatIso(MONTH, w.monday);
    const last = months[months.length - 1];
    if (last?.name === name) last.weeks += 1;
    else months.push({ name, from: w.n, weeks: 1 });
  }
  return (
    <div>
      <div className="mb-1 grid gap-px" style={cols}>
        {starts.map((w) => (
          <span
            key={w.n}
            title={w.name}
            className={`overflow-hidden whitespace-nowrap rounded font-extrabold text-white ${
              large ? 'px-1.5 text-[11px] leading-5' : 'px-[3px] text-[8.5px] leading-4'
            }`}
            style={{ gridColumn: `${w.n} / span ${w.blockWeeks}`, background: w.phase.color }}
          >
            {w.name}
          </span>
        ))}
      </div>
      <div className="grid gap-px" style={cols}>
        {weeks.map((w) => {
          const label = `${fill(t('Week {n}: {name}'), { n: w.n, name: w.name })}${w.tag ? `, ${t(TAG_LABEL[w.tag])}` : ''}`;
          const on = w.n === selected;
          const body = (
            <>
              <span className="flex flex-col-reverse gap-0.5 border-b-2 border-[#3bafc6] pb-0.5" style={{ height: land + 4 }}>
                {blocks(w, 'land')}
              </span>
              <span className="mt-0.5 flex flex-col gap-0.5" style={{ height: water }}>
                {blocks(w, 'water')}
              </span>
              <span
                className={`block text-center font-extrabold leading-3 ${large ? 'text-[10px]' : 'text-[8.5px]'} ${
                  w.n === current ? 'text-[#c2410c]' : large ? 'text-[#0f3a47]' : 'text-[#557b85]'
                }`}
              >
                {!large && w.n % step && step > 1 && !on ? '\u00a0' : w.n}
              </span>
              {large ? (
                <>
                  <span className="block text-center text-[9px] font-bold leading-3 text-[#557b85]">{Number(w.monday.slice(8))}</span>
                  <span
                    className="block h-2.5 overflow-hidden whitespace-nowrap text-center text-[7px] font-black leading-[10px]"
                    style={{ color: w.tag && RACE.includes(w.tag) ? '#c2410c' : '#557b85' }}
                  >
                    {w.tag ? t(TAG_SHORT[w.tag]) : ''}
                  </span>
                </>
              ) : (
                <span className="flex h-2 justify-center">
                  {w.tag && (
                    <span className="mt-px h-1.5 w-1.5 rounded-full" style={{ background: RACE.includes(w.tag) ? '#f3774f' : '#8fb0b9' }} />
                  )}
                </span>
              )}
            </>
          );
          const box = `min-w-0 rounded px-px pb-0.5 pt-1 ${on ? 'bg-[#d5eef5] outline outline-2 outline-[#0f3a47]' : ''}`;
          return onSelect ? (
            <button
              key={w.n}
              onClick={() => onSelect(w.n)}
              title={label}
              aria-label={label}
              aria-pressed={on}
              className={`${box} ${on ? '' : 'hover:bg-[#dff1f6]'}`}
            >
              {body}
            </button>
          ) : (
            <div key={w.n} className={box}>
              {body}
            </div>
          );
        })}
      </div>
      {large && (
        <div className="mt-0.5 grid gap-px" style={cols}>
          {months.map((m) => (
            <span
              key={m.from}
              className="overflow-hidden border-t border-[#b9dbe3] pt-0.5 text-center text-[9px] font-extrabold uppercase text-[#557b85]"
              style={{ gridColumn: `${m.from} / span ${m.weeks}` }}
            >
              {m.name}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
