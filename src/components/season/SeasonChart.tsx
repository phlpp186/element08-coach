/**
 * The season as blocks: one column per week, one block per session, land above
 * the waterline and water below it, the phases across the top. Pale blocks are
 * "when it fits", a whole pale column is an easy week.
 */
import { fill, useT } from '../../i18n';
import type { Season, SeasonSide, SeasonTag, SeasonWeek } from '../../lib/season';

export const TAG_LABEL: Record<SeasonTag, string> = {
  easy: 'Easy',
  sim: 'Simulation',
  test: 'Test',
  retest: 'Retest',
  taper: 'Taper',
  comp: 'Competition',
};
const RACE: SeasonTag[] = ['test', 'taper', 'comp'];
const B = 9; // block 7 + gap 2

export function SeasonChart({
  season,
  weeks,
  selected,
  current,
  onSelect,
}: {
  season: Season;
  weeks: SeasonWeek[];
  selected: number | null;
  /** The week that holds today. */
  current: number | null;
  onSelect: (n: number) => void;
}) {
  const t = useT();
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
            className="block h-[7px] w-full shrink-0 rounded-[2px]"
            style={{ background: k.color, opacity: (i >= solid ? 0.4 : 1) * (easy ? 0.5 : 1) }}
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
  return (
    <div>
      <div className="mb-1 grid gap-px" style={cols}>
        {starts.map((w) => (
          <span
            key={w.n}
            title={w.name}
            className="overflow-hidden whitespace-nowrap rounded px-[3px] text-[8.5px] font-extrabold leading-4 text-white"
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
          return (
            <button
              key={w.n}
              onClick={() => onSelect(w.n)}
              title={label}
              aria-label={label}
              aria-pressed={on}
              className={`min-w-0 rounded px-px pb-0.5 pt-1 ${on ? 'bg-[#d5eef5] outline outline-2 outline-[#0f3a47]' : 'hover:bg-[#dff1f6]'}`}
            >
              <span className="flex flex-col-reverse gap-0.5 border-b-2 border-[#3bafc6] pb-0.5" style={{ height: land + 4 }}>
                {blocks(w, 'land')}
              </span>
              <span className="mt-0.5 flex flex-col gap-0.5" style={{ height: water }}>
                {blocks(w, 'water')}
              </span>
              <span
                className={`block text-center text-[8.5px] font-extrabold leading-3 ${w.n === current ? 'text-[#c2410c]' : 'text-[#557b85]'}`}
              >
                {w.n % step && step > 1 && !on ? '\u00a0' : w.n}
              </span>
              <span className="flex h-2 justify-center">
                {w.tag && (
                  <span className="mt-px h-1.5 w-1.5 rounded-full" style={{ background: RACE.includes(w.tag) ? '#f3774f' : '#8fb0b9' }} />
                )}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
