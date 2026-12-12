/**
 * CoachTimeline — the Overview's pure rendering. OverviewTiles: four summary
 * numbers. SessionDots: one lane per athlete on a shared day axis (Philipp's
 * option B, 2026-11-19), every session drawn as how hard it was (his pick 1A
 * of element08-app/docs/mockups/portal-effort-options.html, 2026-12-12): a
 * reported session is a bar as tall as the effort she gave it, in the effort
 * colours of her app, with a tick at what was planned; a session ahead is a
 * hollow bar at its planned effort; a cross is a "not done" answer; an amber
 * ring is a planned day without a report after the grace. Nothing is drawn as
 * "missed": the portal only knows what was reported. A click on a session
 * opens its notes on her plan, a click on the name her page. Data/auth live
 * in CoachOverview.
 */
import { useMemo, useState, type CSSProperties } from 'react';
import type { OverviewAthlete, OverviewRow } from '../lib/supabase/useCoachOverview';
import { dotColumns, effortVerdict, isDoneKind, type Dot } from '../lib/overviewDots';
import { addDays, calendarFormat, formatIso, mondayOf } from '../lib/e08plan';
import { effortHex } from '../lib/effortColor';
import { hexTint } from '../lib/phaseColor';
import { HYPOXIA_LABEL, type HypoxiaLevel } from '../lib/hypoxia';
import { navigate } from '../hooks/useHashRoute';
import { fill, useT } from '../i18n';

const FMT = calendarFormat({ day: 'numeric', month: 'short' });
const fmt = (iso: string) => formatIso(FMT, iso);
const one = (v: number) => (Math.round(v * 10) / 10).toFixed(1);

/** Weeks shown before this week and from this week on. */
const RANGES = {
  short: { back: 6, ahead: 4, label: '10 weeks' },
  long: { back: 18, ahead: 8, label: '6 months' },
} as const;
type RangeId = keyof typeof RANGES;

const GRID = 'grid-cols-[7rem_minmax(0,1fr)_9.5rem]';
const MIN_W = 'min-w-[36rem]';

/** An LMC or a blackout on the report. */
const flagged = (d: Dot) => (d.hypoxia ?? 0) >= 3;

/** One session in its day column, bottom-aligned on the lane's baseline. */
function Mark({ d, small }: { d: Dot; small: boolean }) {
  const ring = small ? 'h-1 w-1 border' : 'h-[7px] w-[7px] border-[1.5px]';
  const pct = (v: number) => `${v * 10}%`;
  if (isDoneKind(d.kind) && d.rating != null) {
    return (
      <>
        <span
          className="absolute inset-x-0 bottom-0 rounded-t-sm"
          style={{ height: pct(d.rating), background: effortHex(d.rating)! }}
        />
        {d.target != null && (
          <span
            className={`absolute -inset-x-0.5 h-0.5 bg-text ${d.targetFromWeek ? 'opacity-50' : ''}`}
            style={{ bottom: `calc(${pct(d.target)} - 1px)` }}
          />
        )}
        {flagged(d) && (
          <span
            className="absolute left-1/2 h-1.5 w-1.5 -translate-x-1/2 rotate-45 bg-red ring-1 ring-text"
            style={{ bottom: `calc(${pct(d.rating)} + 4px)` }}
          />
        )}
      </>
    );
  }
  if (d.kind === 'planned' && d.target != null) {
    const hex = effortHex(d.target)!;
    return (
      <span
        className="absolute inset-x-0 bottom-0 rounded-t-sm border"
        style={{ height: pct(d.target), borderColor: hexTint(hex, 0.9), background: hexTint(hex, 0.18) }}
      />
    );
  }
  if (d.kind === 'notDone')
    return (
      <span className={`absolute inset-x-0 bottom-0 text-center font-bold leading-none text-textDim ${small ? 'text-[6px]' : 'text-[9px]'}`}>
        ×
      </span>
    );
  // A report without an effort (older app builds), or a day still waiting for one.
  const look = isDoneKind(d.kind) ? 'bg-textDim' : d.kind === 'noReport' ? 'border-amber' : 'border-textDim';
  return <span className={`absolute bottom-0 left-1/2 -translate-x-1/2 rounded-full ${ring} ${look}`} />;
}

function markTitle(d: Dot, t: (s: string) => string): string {
  const state = isDoneKind(d.kind) ? 'done' : d.kind === 'notDone' ? 'reported as not done' : d.kind === 'noReport' ? 'no report' : d.kind === 'open' ? 'still open' : 'planned';
  const parts = [d.label ?? t('Session'), fmt(d.day), t(state)];
  if (d.target != null)
    parts.push(fill(d.targetFromWeek ? t('planned {n} (the week)') : t('planned {n}'), { n: d.target }));
  if (isDoneKind(d.kind) && d.rating != null) parts.push(fill(t('effort {n}/10'), { n: d.rating }));
  if (d.mental != null) parts.push(`${t('Mental')} ${d.mental}/10`);
  if (d.hypoxia != null && d.hypoxia > 1) parts.push(`${t('Hypoxia')}: ${t(HYPOXIA_LABEL[d.hypoxia as HypoxiaLevel])}`);
  if (isDoneKind(d.kind) && d.planned && d.planned !== d.day) parts.push(fill(t('planned for {date}'), { date: fmt(d.planned) }));
  parts.push(d.plan);
  return parts.join(' · ');
}

/** The right column: the last two weeks, felt against planned. */
function Verdict({ a, todayIso }: { a: OverviewAthlete; todayIso: string }) {
  const t = useT();
  const v = useMemo(() => effortVerdict(a.dots, todayIso), [a.dots, todayIso]);
  const s = a.summary;
  let line;
  if (v.felt == null)
    line =
      v.due === 0 ? (
        <div className="text-textDim">{t('nothing due, last 2 weeks')}</div>
      ) : (
        <div className="font-bold text-amber">
          {v.lastReport ? fill(t('no reports since {date}'), { date: fmt(v.lastReport) }) : t('no reports yet')}
        </div>
      );
  else if (v.delta != null && v.delta >= 1)
    line = <div className="font-bold text-red">{fill(t('{n} harder than planned'), { n: one(v.delta) })}</div>;
  else if (v.delta != null && v.delta <= -1)
    line = <div className="font-bold text-highlight">{fill(t('{n} easier than planned'), { n: one(-v.delta) })}</div>;
  else if (v.delta != null) line = <div className="text-textDim">{t('as planned')}</div>;
  else line = <div className="text-textDim">{t('last 2 weeks')}</div>;
  return (
    <>
      {v.felt != null && (
        <div className="whitespace-nowrap">
          <span className="font-num text-lg font-bold leading-tight" style={{ color: effortHex(v.felt) ?? undefined }}>
            {one(v.felt)}
          </span>{' '}
          <span className="text-textDim">
            {t('felt')}
            {v.planned != null && ` · ${fill(t('plan {n}'), { n: one(v.planned) })}`}
          </span>
        </div>
      )}
      {line}
      <div className="text-textDim">
        {fill(t('{done} of {due}'), { done: s.done, due: s.due })}, {t('last 4 weeks')}
      </div>
      {!s.plannedUntil && <div className="font-bold text-amber">{t('nothing planned ahead')}</div>}
    </>
  );
}

export function SessionDots({ athletes, todayIso }: { athletes: OverviewAthlete[]; todayIso: string }) {
  const t = useT();
  const [range, setRange] = useState<RangeId>('short');
  const { back, ahead } = RANGES[range];
  const from = addDays(mondayOf(todayIso), -back * 7);
  const total = (back + ahead) * 7;
  const last = addDays(from, total - 1);
  // The line sits after today's column: today itself is still "now or past".
  const todayPct = (((back * 7 + ((new Date(`${todayIso}T00:00:00Z`).getUTCDay() + 6) % 7) + 1) / total) * 100);
  const small = range === 'long';

  const lanes = useMemo(
    () => athletes.map((a) => ({ a, cols: dotColumns(a.dots, from, total) })),
    [athletes, from, total],
  );

  return (
    <div className="glass-card overflow-x-auto rounded-xl p-4 sm:p-5">
      <div className={`mb-3 flex items-center justify-end gap-2 ${MIN_W}`}>
        {(Object.keys(RANGES) as RangeId[]).map((id) => (
          <button
            key={id}
            onClick={() => setRange(id)}
            aria-pressed={range === id}
            className={`pill px-3 py-1 text-xs ${range === id ? 'pill-on' : ''}`}
          >
            {t(RANGES[id].label)}
          </button>
        ))}
      </div>

      {/* Axis: window start · today · window end, over the day column. */}
      <div className={`grid ${GRID} ${MIN_W} items-end gap-x-3 pb-1`}>
        <div />
        <div className="relative h-4 text-[10px] text-textDim">
          <span className="absolute left-0">{fmt(from)}</span>
          <span className="absolute right-0">{fmt(last)}</span>
          <span className="absolute -translate-x-1/2 font-heading text-highlight" style={{ left: `${todayPct}%` }}>
            {t('Today')}
          </span>
        </div>
        <div />
      </div>

      <div>
        {lanes.map(({ a, cols }) => {
          const toAthlete = () => navigate(`/connected/${a.studentId}`);
          return (
            <div
              key={a.studentId}
              className={`grid w-full ${GRID} ${MIN_W} items-center gap-x-3 border-b border-border/60 px-1 py-2 text-left last:border-b-0 hover:bg-accent/5`}
            >
              <button onClick={toAthlete} className="min-w-0 text-left">
                <div className="truncate text-sm font-bold text-text">{a.name}</div>
                <div className="truncate text-xs text-textDim">
                  {a.planTitles[0]}
                  {a.planTitles.length > 1 ? ` +${a.planTitles.length - 1}` : ''}
                </div>
              </button>

              <div className="relative pt-2">
                <div
                  className="grid h-10 border-b border-textDim/30"
                  style={{ gridTemplateColumns: `repeat(${total}, minmax(0, 1fr))` }}
                >
                  {cols.map((list, i) => (
                    <div
                      key={i}
                      className={`flex h-full items-stretch justify-center gap-px ${small ? 'px-0' : 'px-px'} ${
                        i % 7 === 0 ? 'border-l border-textDim/25' : ''
                      }`}
                    >
                      {list.slice(0, 3).map((d, j) => {
                        const title = markTitle(d, t);
                        const box = `relative h-full min-w-0 flex-1 ${small ? 'max-w-[4px]' : 'max-w-[7px]'}`;
                        return d.assignmentId && d.kind !== 'planned' ? (
                          <button
                            key={j}
                            title={title}
                            aria-label={title}
                            onClick={() => navigate(`/connected/${a.studentId}/plan/${d.assignmentId}?session=${encodeURIComponent(d.sessionId)}`)}
                            className={`${box} hover:brightness-125`}
                          >
                            <Mark d={d} small={small} />
                          </button>
                        ) : (
                          <span key={j} title={title} className={box}>
                            <Mark d={d} small={small} />
                          </span>
                        );
                      })}
                    </div>
                  ))}
                </div>
                <div className="pointer-events-none absolute -bottom-1 top-0 w-0.5 bg-highlight/80" style={{ left: `${todayPct}%` }} />
              </div>

              <button onClick={toAthlete} className="text-right text-xs leading-tight">
                <Verdict a={a} todayIso={todayIso} />
              </button>
            </div>
          );
        })}
      </div>

      <div className={`mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-border pt-3 text-[11px] text-textDim ${MIN_W}`}>
        <span className="inline-flex items-center gap-1.5">
          <span className="relative inline-block h-3.5 w-1.5">
            <span className="absolute inset-x-0 bottom-0 h-full rounded-t-sm" style={{ background: effortHex(8)! }} />
            <span className="absolute -inset-x-0.5 bottom-[35%] h-0.5 bg-text" />
          </span>
          {t('bar = how hard it felt, tick = planned')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className="inline-block h-2.5 w-1.5 rounded-t-sm border"
            style={{ borderColor: effortHex(6)!, background: hexTint(effortHex(6)!, 0.18) }}
          />
          {t('planned')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-[7px] w-[7px] rounded-full border-[1.5px] border-amber" />
          {t('no report')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="font-bold">×</span>
          {t('reported as not done')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-1.5 w-1.5 rotate-45 bg-red ring-1 ring-text" />
          {t('LMC or blackout')}
        </span>
        <span className="inline-flex items-center gap-0.5">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
            <span
              key={n}
              className="inline-block h-3.5 w-3.5 rounded-sm text-center font-num text-[9px] font-bold leading-[14px] text-white"
              style={{ background: effortHex(n)! }}
            >
              {n}
            </span>
          ))}
        </span>
      </div>
      <p className={`mt-2 text-[11px] text-textDim ${MIN_W}`}>
        {t('A bar is a session the athlete reported in the app, on the day it was done; a faint tick is the week’s intensity where the session has no target. Click a session for its notes. Training that was not reported does not show here.')}
      </p>
    </div>
  );
}

/** The four numbers above the timeline. */
export function OverviewTiles({ rows }: { rows: OverviewRow[] }) {
  const t = useT();
  const running = rows.filter((r) => r.status !== 'ended').length;
  const planned = rows.reduce((n, r) => n + r.recent.planned, 0);
  const done = rows.reduce((n, r) => n + r.recent.done, 0);
  const pct = planned > 0 ? Math.round((done / planned) * 100) : null;
  const ending = rows.filter((r) => r.status === 'endingSoon').length;
  const rising = rows.filter((r) => r.rising).length;
  const tiles: { value: string; label: string; tone: string }[] = [
    { value: String(running), label: t('Active plans'), tone: 'var(--c-accent)' },
    {
      value: pct == null ? '0' : `${pct}%`,
      label: pct == null ? t('Sessions due, last 4 weeks') : t('Done, last 4 weeks'),
      tone: pct == null || pct >= 75 ? 'var(--c-recover)' : pct >= 50 ? 'var(--c-amber)' : 'var(--c-red)',
    },
    { value: String(ending), label: t('Ending within 14 days'), tone: 'var(--c-amber)' },
    { value: String(rising), label: t('Effort rising'), tone: rising ? 'var(--c-red)' : 'var(--c-textDim)' },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {tiles.map((x) => (
        <div
          key={x.label}
          className="tile px-3 py-2.5"
          style={{ '--tone': `rgb(${x.tone})` } as CSSProperties}
        >
          <div className="tile-value font-num text-2xl font-bold leading-tight">{x.value}</div>
          <div className="tile-label text-xs font-bold">{x.label}</div>
        </div>
      ))}
    </div>
  );
}
