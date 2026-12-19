/**
 * The session template editor, as approved in the app repo's
 * docs/mockups/templates-simple.html (option 1): a name, then type and
 * target effort on one line, the notes, and the parts side by side. (The
 * mockup's ask-back chips were taken out again, Philipp 2026-11-18: the app
 * always asks for effort and always has a notes field.)
 * A coach adds four kinds of part in any order: exercises as free text, a
 * dry table the app's breath-hold timer runs, breathwork the same timer runs
 * breathing, and a fitness programme the app's fitness timer runs. The phone
 * app has the same editor over the same template
 * (lib/coachTemplates/model.ts).
 *
 * A part from an older template (a target relative to a PB, one of the
 * app's own workouts) shows what it says and can only be moved or removed.
 */
import { useId, useMemo, useState } from 'react';
import { fill, useLangValue, useT } from '../../i18n';
import {
  BREATH_PATTERNS,
  MAX_BLOCKS,
  MAX_BREATH_SEC,
  MAX_ITEMS,
  AUTO_STEPS,
  breathPatternOf,
  breathSeconds,
  isTimerKind,
  maxRounds,
  PART_KINDS,
  programRestAfter,
  programStep,
  withAuto,
  withBreathPattern,
  withBreathTime,
  withProgramStep,
  withStartKg,
  groupParts,
  hasTimer,
  timerSeconds,
  ungroupParts,
  type PartGroup,
  TEMPLATE_TYPES,
  isLegacyExercise,
  LUNG_FILLS,
  lungFillOf,
  newPart,
  repsText,
  textLines,
  validateTemplate,
  withLung,
  type BreathPatternId,
  type BreathRow,
  type CoachTemplate,
  type DryExercise,
  type PartKind,
  type ProgramItem,
  type TemplateBlock,
  type TemplateExercise,
  type TemplateIssueCode,
  type TemplateType,
} from '../../lib/coachTemplates/model';
import type { BlockType, LungVolume, TrainingBlock } from '../../lib/coachTemplates/deps';
import { shownName } from '../../lib/typedName';
import { HrZonePill } from './HrZone';
import {
  STEP_SEC,
  canProgress,
  endModeOf,
  hasEndMode,
  stepLabel,
  withEndMode,
  withRowType,
  withStep,
  type EndMode,
} from '../../lib/dryRows';
import { exerciseSuggestions, hasMedia, parseReps, renamedItem, shownReps } from '../../lib/programExercises';
import { blockSummary } from '../../lib/coachTemplates/summary';
import { templateTr } from '../../lib/coachTemplates/tr';

export const TYPE_LABEL: Record<TemplateType, string> = {
  dry: 'Dry',
  pool: 'Pool',
  depth: 'Depth',
  fitness: 'Fitness',
  general: 'General',
};

const PART_LABEL: Record<PartKind, string> = {
  text: 'Exercises',
  dry: 'Dry table',
  breath: 'Breathwork',
  program: 'Fitness program',
};
const ADD_LABEL: Record<PartKind, string> = {
  text: '+ Exercise',
  dry: '+ Dry table',
  breath: '+ Breathwork',
  program: '+ Fitness',
};
const PART_TONE: Record<PartKind, string> = {
  text: 'text-textDim',
  dry: 'text-recover',
  breath: 'text-accent',
  program: 'text-amber',
};
const ADD_TONE: Record<PartKind, string> = {
  text: 'border-textDim text-text',
  dry: 'border-recover text-recover',
  breath: 'border-accent text-accent',
  program: 'border-amber text-amber',
};

/** A programme exercise's name: the session panel stores it trimmed, so the
 *  field keeps a space typed at the end (lib/typedName). */
function ProgramName({
  value,
  onChange,
  placeholder,
  label,
  list,
}: {
  value: string;
  onChange: (name: string) => void;
  placeholder: string;
  label: string;
  /** The app's exercise names to suggest (a <datalist> id). */
  list: string;
}) {
  const [typed, setTyped] = useState(value);
  return (
    <input
      className="field min-w-[8rem] flex-1 px-2 py-1 text-sm"
      value={shownName(typed, value)}
      maxLength={60}
      list={list}
      onChange={(e) => {
        setTyped(e.target.value);
        onChange(e.target.value);
      }}
      placeholder={placeholder}
      aria-label={label}
    />
  );
}

/** Reps as a count or a range: "10" or "8-12". The field keeps what is being
 *  typed ("8-") and stores it once it reads as reps. */
function RepsField({
  item,
  onChange,
  label,
}: {
  item: ProgramItem;
  onChange: (item: ProgramItem) => void;
  label: string;
}) {
  const [typed, setTyped] = useState(repsText(item));
  return (
    <input
      inputMode="numeric"
      className="field w-20 px-2 py-1 text-center text-sm"
      aria-label={label}
      title={label}
      placeholder="8-12"
      value={shownReps(typed, item)}
      onChange={(e) => {
        setTyped(e.target.value);
        const p = parseReps(e.target.value);
        if (!p) return;
        const { repsHigh: _high, ...rest } = item;
        void _high;
        onChange({ ...rest, ...p });
      }}
      onBlur={() => setTyped(repsText(item))}
    />
  );
}

const ISSUE: Record<TemplateIssueCode, string> = {
  name: 'Give the template a name.',
  noBlocks: 'Add at least one part.',
  tooManyBlocks: 'A template holds up to 20 parts.',
  reps: 'Rounds must be 1 to 50.',
  items: 'Every exercise needs a name and a time or reps.',
  target: 'Set a target above zero.',
  rest: 'Check the rest time.',
  dryRows: 'A table needs at least one row with a time.',
  text: 'Write at least one exercise.',
  effort: 'Effort is 1 to 10.',
};

const ROW_CYCLE: BlockType[] = ['Rest', 'Hold', 'Recover'];
const ROW_LABEL: Record<BlockType, string> = {
  Rest: 'Rest',
  Hold: 'Hold',
  Recover: 'Recover',
  Attempt: 'Attempt',
  Swim: 'Swim',
};
const ROW_TONE: Record<BlockType, string> = {
  Rest: 'text-accent',
  Hold: 'text-highlight',
  Recover: 'text-recover',
  Attempt: 'text-textDim',
  Swim: 'text-textDim',
};

/** A breathwork row: the timer's rest is the inhale, its recovery the exhale. */
const BREATH_LABEL: Record<BreathRow, string> = { Rest: 'Inhale', Hold: 'Hold', Recover: 'Exhale' };
const PATTERN_LABEL: Record<BreathPatternId, string> = {
  calm: 'Calm',
  even: 'Even',
  478: '',
  box: 'Box',
  triangle: 'Triangle',
};

const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec) % 60).padStart(2, '0')}`;

/** "1:30", "90" or "1m30s" as seconds; null when it is none of these. */
export function parseClock(raw: string): number | null {
  const s = raw.trim().toLowerCase();
  if (!s) return null;
  let m = /^(\d+):([0-5]?\d)$/.exec(s);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  m = /^(?:(\d+)\s*m)?\s*(?:(\d+)\s*s?)?$/.exec(s);
  if (m && (m[1] || m[2])) return Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0);
  return null;
}

/** Blank lines and empty Exercises parts are editing leftovers, not content. */
export function tidyTemplate(tpl: CoachTemplate): CoachTemplate {
  return {
    ...tpl,
    name: tpl.name.trim(),
    blocks: tpl.blocks
      .map((b) =>
        b.exercise.kind === 'text'
          ? { ...b, exercise: { ...b.exercise, text: textLines(b.exercise.text).join('\n') } }
          : b,
      )
      .filter((b) => b.exercise.kind !== 'text' || b.exercise.text),
  };
}

function TimeField({
  value,
  onChange,
  label,
}: {
  value: number;
  onChange: (sec: number) => void;
  label: string;
}) {
  const [text, setText] = useState<string | null>(null);
  return (
    <input
      className="field w-16 px-2 py-1 text-center text-sm"
      aria-label={label}
      placeholder="m:ss"
      value={text ?? clock(value)}
      onFocus={() => setText(clock(value))}
      onChange={(e) => {
        setText(e.target.value);
        const v = parseClock(e.target.value);
        if (v != null) onChange(v);
      }}
      onBlur={() => setText(null)}
    />
  );
}

/** "62.5" or "62,5" as kg; null for empty or not a weight. */
export function parseKg(raw: string): number | null {
  const s = raw.trim().replace(',', '.');
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** A start weight in kg; empty = the athlete picks. Keeps what is being
 *  typed ("62,") and stores it once it reads as a weight. */
function KgField({
  value,
  onChange,
  label,
}: {
  value: number | undefined;
  onChange: (kg: number | null) => void;
  label: string;
}) {
  const [text, setText] = useState<string | null>(null);
  return (
    <input
      inputMode="decimal"
      className="field w-16 px-2 py-1 text-center text-sm"
      aria-label={label}
      title={label}
      placeholder="kg"
      value={text ?? (value != null ? String(value) : '')}
      onFocus={() => setText(value != null ? String(value) : '')}
      onChange={(e) => {
        setText(e.target.value);
        if (!e.target.value.trim()) onChange(null);
        else {
          const kg = parseKg(e.target.value);
          if (kg != null) onChange(kg);
        }
      }}
      onBlur={() => setText(null)}
    />
  );
}

function Rounds({
  value,
  max,
  onChange,
}: {
  value: number;
  max: number;
  onChange: (n: number) => void;
}) {
  const t = useT();
  return (
    <label className="flex items-center gap-1.5 text-sm">
      <input
        type="number"
        min={1}
        max={max}
        className="field w-14 px-2 py-1 text-center text-sm font-bold"
        aria-label={t('Rounds')}
        value={value}
        onChange={(e) =>
          onChange(Math.max(1, Math.min(max, Math.round(Number(e.target.value) || 1))))
        }
      />
      <span className="font-bold">x</span>
    </label>
  );
}

/** The seconds of one breath. Keeps what is being typed and stores it once it
 *  is a time: an empty field is not a breath of no length. */
function SecField({
  value,
  onChange,
  label,
}: {
  value: number;
  onChange: (sec: number) => void;
  label: string;
}) {
  const [text, setText] = useState<string | null>(null);
  return (
    <input
      inputMode="numeric"
      className="field w-14 px-2 py-1 text-center text-sm"
      aria-label={label}
      value={text ?? String(value)}
      onFocus={() => setText(String(value))}
      onChange={(e) => {
        setText(e.target.value);
        const v = parseClock(e.target.value);
        if (v != null && v >= 1) onChange(Math.min(MAX_BREATH_SEC, v));
      }}
      onBlur={() => setText(null)}
    />
  );
}

/** A breathwork set: a ready pattern to start from, how many breaths or how
 *  long (each follows the other), and the breath itself. */
function BreathSet({
  block,
  onChange,
}: {
  block: TemplateBlock;
  onChange: (b: TemplateBlock) => void;
}) {
  const t = useT();
  if (block.exercise.kind !== 'breath') return null;
  const { rows } = block.exercise;
  const setRows = (next: TrainingBlock[]) =>
    onChange({ ...block, exercise: { kind: 'breath', rows: next } });
  const set = (i: number, row: TrainingBlock) => setRows(rows.map((y, j) => (j === i ? row : y)));
  const picked = breathPatternOf(rows);
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap gap-1.5">
        {BREATH_PATTERNS.map((p) => (
          <button
            key={p.id}
            onClick={() => onChange(withBreathPattern(block, p.id))}
            aria-pressed={p.id === picked}
            className={`pill px-2.5 py-0.5 text-xs ${p.id === picked ? 'pill-on' : ''}`}
          >
            {PATTERN_LABEL[p.id] ? `${t(PATTERN_LABEL[p.id])} ` : ''}
            {breathSeconds(p.rows)}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Rounds
          value={block.reps}
          max={maxRounds(block.exercise)}
          onChange={(reps) => onChange({ ...block, reps })}
        />
        <span className="text-sm text-textDim">=</span>
        <TimeField
          value={timerSeconds([block]).sec}
          onChange={(sec) => sec > 0 && onChange(withBreathTime(block, sec))}
          label={t('How long')}
        />
      </div>
      {rows.map((r, i) => {
        const cyc = ROW_CYCLE.indexOf(r.type);
        const name = t(BREATH_LABEL[r.type as BreathRow] ?? r.type);
        return (
          <div key={i} className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => set(i, withRowType(r, ROW_CYCLE[(cyc + 1) % 3]))}
              className="pill w-24 px-2 py-1 text-sm text-accent"
              title={t('Click to change: inhale, hold, exhale')}
            >
              {name}
            </button>
            <SecField value={r.seconds} onChange={(seconds) => set(i, { ...r, seconds })} label={name} />
            <span className="text-xs text-textDim">s</span>
            {rows.length > 1 && (
              <button
                onClick={() => setRows(rows.filter((_, j) => j !== i))}
                className="px-1 text-textDim hover:text-red"
                aria-label={t('Remove row')}
              >
                ✕
              </button>
            )}
          </div>
        );
      })}
      <button
        onClick={() => setRows([...rows, { type: 'Hold', seconds: 4 }])}
        className="text-xs font-semibold text-accent"
      >
        {t('+ Row')}
      </button>
    </div>
  );
}

/** A dry set's lung volume, option A of the app repo's
 *  docs/mockups/coach-lung-volume-options.html (Philipp, 2026-12-19): one
 *  line of chips per set. Her timer shows it through the rest before each
 *  hold and her log keeps it per hold; FL, FRC and RV reach every app
 *  build, a level on Full ("FL 80%") an updated one (older ones read Full). */
function LungLine({ ex, onChange }: { ex: DryExercise; onChange: (ex: DryExercise) => void }) {
  const t = useT();
  const level = lungFillOf(ex.lungVol, ex.lungFillPct);
  const choices: { v: LungVolume | null; label: string }[] = [
    { v: null, label: t('none') },
    { v: 'FL', label: t('Full') },
    { v: 'FRC', label: 'FRC' },
    { v: 'RV', label: 'RV' },
  ];
  const chip = (on: boolean, label: string, onClick: () => void) => (
    <button
      key={label}
      onClick={onClick}
      aria-pressed={on}
      className={`pill px-2 py-0.5 text-xs ${on ? 'pill-on' : ''}`}
    >
      {label}
    </button>
  );
  return (
    // A grid, so the levels line up under the chips whatever the label's length.
    <div className="grid grid-cols-[auto_1fr] items-center gap-x-2 gap-y-1">
      <span className="text-xs font-bold" title={t("Lung volume: the athlete's timer shows it before each hold")}>
        {t('Lungs')}
      </span>
      <div className="flex flex-wrap items-center gap-1.5">
        {choices.map((c) => chip((ex.lungVol ?? null) === c.v, c.label, () => onChange(withLung(ex, c.v))))}
      </div>
      {ex.lungVol === 'FL' && (
        <div className="col-start-2 flex flex-wrap items-center gap-1.5">
          {chip(level == null, '100%', () => onChange(withLung(ex, 'FL')))}
          {LUNG_FILLS.map((p) =>
            chip(level === p, p === 50 ? t('50% (half lungs)') : `${p}%`, () => onChange(withLung(ex, 'FL', p))),
          )}
        </div>
      )}
    </div>
  );
}

/** One block's editor: a whole card for a text or older part, or (`bare`)
 *  only the rounds and rows of one set inside a timer card. */
function Part({
  block,
  issues,
  onChange,
  onRemove,
  onUp,
  onDown,
  bare = false,
  restAfter = false,
  step,
}: {
  block: TemplateBlock;
  issues: TemplateIssueCode[];
  /** The programme card's "↑ auto" step, which a chip switched on takes. */
  step?: number;
  onChange: (b: TemplateBlock) => void;
  onRemove: () => void;
  onUp?: () => void;
  onDown?: () => void;
  bare?: boolean;
  /** A programme set that another set follows: offer the rest between them. */
  restAfter?: boolean;
}) {
  const t = useT();
  const lang = useLangValue();
  const listId = useId();
  const suggestions = useMemo(() => exerciseSuggestions(lang), [lang]);
  const ex = block.exercise;
  const setEx = (exercise: TemplateExercise) => onChange({ ...block, exercise });
  const legacy = isLegacyExercise(ex);
  const kind = isTimerKind(ex.kind) ? ex.kind : 'text';
  const title = legacy ? block.name.trim() || t('Older part') : t(PART_LABEL[kind]);
  const iconBtn = 'px-1 text-textDim hover:text-text disabled:opacity-25';
  const x = (onClick: () => void, label: string) => (
    <button onClick={onClick} className="px-1 text-textDim hover:text-red" aria-label={label}>
      ✕
    </button>
  );

  return (
    <div
      className={
        bare
          ? ''
          : `rounded-xl border bg-panel p-3 ${issues.length ? 'border-red' : 'border-border'}`
      }
    >
      <div className={bare ? 'hidden' : 'mb-2 flex items-center gap-2'}>
        <span
          className={`text-[11px] font-extrabold uppercase tracking-wider ${legacy ? 'text-textDim' : PART_TONE[kind]}`}
        >
          {title}
        </span>
        <span className="ml-auto" />
        <button onClick={onUp} disabled={!onUp} className={iconBtn} aria-label={t('Move up')}>
          ↑
        </button>
        <button onClick={onDown} disabled={!onDown} className={iconBtn} aria-label={t('Move down')}>
          ↓
        </button>
        {x(onRemove, t('Remove part'))}
      </div>

      {ex.kind === 'text' && (
        <textarea
          className="field w-full px-3 py-2 text-sm"
          rows={Math.max(3, ex.text.split('\n').length + 1)}
          value={ex.text}
          onChange={(e) => setEx({ ...ex, text: e.target.value })}
          placeholder={t('One exercise per line, e.g. Diaphragm stretch · 5 min')}
          aria-label={t('Exercises')}
        />
      )}

      {ex.kind === 'breath' && <BreathSet block={block} onChange={onChange} />}

      {ex.kind === 'dry' && (
        <div className="space-y-1.5">
          <Rounds
            value={block.reps}
            max={maxRounds(ex)}
            onChange={(reps) => onChange({ ...block, reps })}
          />
          <LungLine ex={ex} onChange={setEx} />
          {ex.rows.map((r, i) => {
            const set = (row: TrainingBlock) =>
              setEx({ ...ex, rows: ex.rows.map((y, j) => (j === i ? row : y)) });
            const cyc = ROW_CYCLE.indexOf(r.type);
            const mode = endModeOf(r);
            return (
              <div key={i} className="flex flex-wrap items-center gap-2">
                <button
                  // Attempt and Swim rows (device tables) keep their type.
                  onClick={() => cyc >= 0 && set(withRowType(r, ROW_CYCLE[(cyc + 1) % 3]))}
                  className={`pill w-24 px-2 py-1 text-sm ${ROW_TONE[r.type]}`}
                  title={t('Click to change: rest, hold, recover')}
                >
                  {t(ROW_LABEL[r.type])}
                </button>
                {hasEndMode(r) && (
                  // How it ends, as in the app's builder: on the clock, on the
                  // athlete's signal, or a set time after the signal.
                  <select
                    className="field w-auto px-2 py-1 text-xs"
                    value={mode}
                    aria-label={t('How it ends')}
                    title={t('How it ends')}
                    onChange={(e) => set(withEndMode(r, e.target.value as EndMode))}
                  >
                    <option value="timed">{t('Timed')}</option>
                    <option value="signal">{t('On signal')}</option>
                    <option value="signalPlus">{t('On signal + time')}</option>
                  </select>
                )}
                {mode === 'signal' ? (
                  <span className="text-sm text-textDim">
                    {t('open, ended by the athlete')} · {t('stops at 11:35')}
                  </span>
                ) : (
                  <TimeField
                    value={r.seconds}
                    onChange={(seconds) => set({ ...r, seconds })}
                    label={mode === 'signalPlus' ? t('after the signal') : t(ROW_LABEL[r.type])}
                  />
                )}
                {mode === 'signalPlus' && <span className="text-xs text-textDim">{t('after the signal')}</span>}
                {block.reps > 1 && canProgress(r) && (
                  // Longer or shorter every round after the first: a CO2
                  // table's rest shrinking, an O2 table's hold growing.
                  <span className="flex items-center gap-1 text-xs text-textDim">
                    {t('Each round')}
                    <button
                      onClick={() => set(withStep(r, (r.stepSec ?? 0) - STEP_SEC))}
                      className="pill px-2 py-0.5 text-xs"
                      aria-label={t('5 s shorter each round')}
                    >
                      −
                    </button>
                    <span className={`w-12 text-center font-bold ${r.stepSec ? 'text-text' : 'text-textDim'}`}>
                      {stepLabel(r.stepSec) || t('same')}
                    </span>
                    <button
                      onClick={() => set(withStep(r, (r.stepSec ?? 0) + STEP_SEC))}
                      className="pill px-2 py-0.5 text-xs"
                      aria-label={t('5 s longer each round')}
                    >
                      +
                    </button>
                  </span>
                )}
                {x(
                  () => setEx({ ...ex, rows: ex.rows.filter((_, j) => j !== i) }),
                  t('Remove row'),
                )}
              </div>
            );
          })}
          <button
            onClick={() => setEx({ ...ex, rows: [...ex.rows, { type: 'Hold', seconds: 60 }] })}
            className="text-xs font-semibold text-recover"
          >
            {t('+ Row')}
          </button>
          {ex.holdTarget && (
            <p className="text-xs text-textDim">
              {blockSummary(block, false, templateTr())}{' '}
              <button
                onClick={() => setEx({ ...ex, holdTarget: null })}
                className="text-accent hover:underline"
              >
                {t('Use the table times')}
              </button>
            </p>
          )}
        </div>
      )}

      {ex.kind === 'program' && (
        <div className="space-y-1.5">
          <datalist id={listId}>
            {suggestions.map((sug) => (
              <option key={sug.name} value={sug.name}>
                {sug.media ? t('▶ Video') : ''}
              </option>
            ))}
          </datalist>
          <Rounds
            value={block.reps}
            max={maxRounds(ex)}
            onChange={(reps) => onChange({ ...block, reps })}
          />
          {ex.items.map((it, i) => {
            const set = (item: ProgramItem) =>
              setEx({ ...ex, items: ex.items.map((y, j) => (j === i ? item : y)) });
            const byReps = it.reps != null;
            // Time or repetitions: click the unit to switch; the other value is kept.
            const toggle = () => {
              if (!byReps) return set({ ...it, reps: 10 });
              const { reps: _reps, repsHigh: _high, ...timed } = it;
              void _reps;
              void _high;
              set({ ...timed, workSec: timed.workSec > 0 ? timed.workSec : 30 });
            };
            return (
              <div key={i} className="flex flex-wrap items-center gap-2">
                <ProgramName
                  value={it.name}
                  onChange={(name) => set(renamedItem(it, name))}
                  placeholder={t('e.g. Plank')}
                  label={t('Exercise')}
                  list={listId}
                />
                {it.exerciseId && (
                  <span
                    className="rounded-full border border-amber/60 px-2 py-0.5 text-[10px] font-bold text-amber"
                    title={
                      hasMedia(it.exerciseId)
                        ? t('The app knows this exercise and plays its video.')
                        : t('The app knows this exercise. No video for it yet.')
                    }
                  >
                    {hasMedia(it.exerciseId) ? t('▶ Video') : t('In the app')}
                  </span>
                )}
                <button
                  onClick={toggle}
                  className="pill w-16 px-2 py-1 text-xs text-amber"
                  title={t('Click to switch between time and reps')}
                >
                  {byReps ? t('Reps') : t('Time')}
                </button>
                {byReps ? (
                  <>
                    <RepsField item={it} onChange={set} label={t('Reps')} />
                    {/* Option B of the app repo's docs/mockups/auto-weights-options.html
                        (Philipp, 2026-11-29): a start weight and "↑ auto" per lift. */}
                    <span className="flex items-center gap-1 text-[11px] text-textDim">
                      {t('Start')}
                      <KgField
                        value={it.startKg}
                        onChange={(kg) => set(withStartKg(it, kg))}
                        label={t('Start weight in kg, the first time she does it. Empty: she picks.')}
                      />
                      kg
                    </span>
                    <button
                      onClick={() => set(withAuto(it, it.autoStep == null, step ?? programStep([block])))}
                      aria-pressed={it.autoStep != null}
                      title={t('Green ↑ auto: the weight goes up by the step after a session at the top of the reps. Grey: her last weight.')}
                      className={`rounded-full border px-2 py-0.5 text-[11px] font-extrabold ${
                        it.autoStep != null ? 'border-accent/70 text-accent' : 'border-border text-textDim'
                      }`}
                    >
                      {t('↑ auto')}
                    </button>
                  </>
                ) : (
                  <TimeField
                    value={it.workSec}
                    onChange={(workSec) => set({ ...it, workSec })}
                    label={t('Time')}
                  />
                )}
                <span className="text-[11px] text-textDim">{t('Rest')}</span>
                <TimeField
                  value={it.restSec}
                  onChange={(restSec) => set({ ...it, restSec })}
                  label={t('Rest')}
                />
                <button
                  onClick={() => {
                    const { perSide: _was, ...rest } = it;
                    void _was;
                    set(it.perSide ? rest : { ...rest, perSide: true });
                  }}
                  aria-pressed={!!it.perSide}
                  title={t('Green: done on each side. A hold runs its clock on one side, then the other.')}
                  className={`rounded-full border px-2 py-0.5 text-[11px] font-extrabold ${
                    it.perSide ? 'border-accent/70 text-accent' : 'border-border text-textDim'
                  }`}
                >
                  {t('per side')}
                </button>
                {/* A zone only on the clock: her phone holds her heart rate
                    against it for the row's time (hrTarget.ts). */}
                {!byReps && it.m == null && (
                  <HrZonePill
                    value={it.hr}
                    onChange={(hr) => {
                      const { hr: _was, ...rest } = it;
                      void _was;
                      set(hr ? { ...rest, hr } : rest);
                    }}
                  />
                )}
                {x(
                  () => setEx({ ...ex, items: ex.items.filter((_, j) => j !== i) }),
                  t('Remove row'),
                )}
              </div>
            );
          })}
          {ex.items.length < MAX_ITEMS && (
            <button
              onClick={() =>
                setEx({ ...ex, items: [...ex.items, { name: '', workSec: 30, restSec: 30 }] })
              }
              className="text-xs font-semibold text-amber"
            >
              {t('+ Row')}
            </button>
          )}
          {restAfter && (
            <label className="flex items-center gap-2 pt-1 text-xs text-textDim">
              <span>{t('then rest')}</span>
              <TimeField
                // What she gets: the coach's rest, else the 3:00 default.
                value={programRestAfter(ex)}
                onChange={(sec) => setEx({ ...ex, restAfterSec: sec })}
                label={t('then rest')}
              />
            </label>
          )}
        </div>
      )}

      {legacy && (
        <>
          <p className="text-sm">
            {block.reps > 1 ? `${block.reps} x ` : ''}
            {blockSummary(block, false, templateTr())}
          </p>
          <p className="mt-1 text-xs text-textDim">
            {t('From an older template. It still sends as before; here it can only be moved or removed.')}
          </p>
        </>
      )}

      {issues.map((c) => (
        <p key={c} className="mt-1.5 text-xs text-red">
          {t(ISSUE[c])}
        </p>
      ))}
    </div>
  );
}

const CLOCK = (
  <svg className="h-3 w-3 flex-none" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
    <circle cx="6" cy="6" r="4.8" />
    <path d="M6 3.4V6l1.8 1.2" />
  </svg>
);

/** The add buttons, option 1A of the app repo's
 *  docs/mockups/session-parts-options.html (Philipp, 2026-11-19): equal pills
 *  in one row, a clock on those that give the athlete a timer, and one line
 *  saying what the clock means. A timer that exists already is left out: its
 *  card has "+ Set". */
export function AddPartRow({
  kinds,
  onAdd,
  textLabel = '+ Exercise',
}: {
  kinds: PartKind[];
  onAdd: (k: PartKind) => void;
  textLabel?: string;
}) {
  const t = useT();
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap gap-2">
        {kinds.map((k) => (
          <button
            key={k}
            onClick={() => onAdd(k)}
            className={`inline-flex items-center gap-1.5 rounded-full border border-dashed px-3 py-1.5 text-[13px] font-semibold ${ADD_TONE[k]}`}
          >
            {k !== 'text' && CLOCK}
            {t(k === 'text' ? textLabel : ADD_LABEL[k])}
          </button>
        ))}
      </div>
      {kinds.some((k) => k !== 'text') && (
        <p className="text-xs text-textDim">
          {t('Clock = the athlete gets a start button and a timer.')}
        </p>
      )}
    </div>
  );
}

/**
 * One card of the editor, option 2A of the app repo's
 * docs/mockups/session-parts-2a-vs-2b.html (Philipp, 2026-11-19): all dry
 * tables of a session run as one timer, and so do all its breathwork and all
 * fitness programmes, so each is ONE card holding its blocks as sets (model.ts groupParts). Also
 * used on a session in the plan builder.
 */
export function PartCard({
  group,
  issues,
  onChange,
  onRemove,
  onUp,
  onDown,
}: {
  group: PartGroup;
  issues: TemplateIssueCode[];
  /** The card's blocks after an edit; a timer card may gain or lose sets. */
  onChange: (blocks: TemplateBlock[]) => void;
  onRemove: () => void;
  onUp?: () => void;
  onDown?: () => void;
}) {
  const t = useT();
  const { kind, blocks } = group;
  if (!isTimerKind(kind)) {
    return (
      <Part
        block={blocks[0]}
        issues={issues}
        onChange={(b) => onChange([b])}
        onRemove={onRemove}
        onUp={onUp}
        onDown={onDown}
      />
    );
  }
  const total = timerSeconds(blocks);
  const iconBtn = 'px-1 text-textDim hover:text-text disabled:opacity-25';
  const tone = { dry: 'border-recover/60', breath: 'border-accent/60', program: 'border-amber/60' }[kind];
  const step = programStep(blocks);
  const lifts =
    kind === 'program' &&
    blocks.some((b) => b.exercise.kind === 'program' && b.exercise.items.some((it) => it.reps != null));
  return (
    <div className={`rounded-xl border bg-panel p-3 ${issues.length ? 'border-red' : tone}`}>
      <div className="mb-1 flex items-center gap-2">
        <span className={`text-[11px] font-extrabold uppercase tracking-wider ${PART_TONE[kind]}`}>
          {t(PART_LABEL[kind])}
        </span>
        <span className="ml-auto text-[11px] text-textDim">
          {total.approx
            ? fill(t('one timer · about {min} min'), { min: Math.max(1, Math.round(total.sec / 60)) })
            : fill(t('one timer · {time}'), { time: clock(total.sec) })}
        </span>
        <button onClick={onUp} disabled={!onUp} className={iconBtn} aria-label={t('Move up')}>
          ↑
        </button>
        <button onClick={onDown} disabled={!onDown} className={iconBtn} aria-label={t('Move down')}>
          ↓
        </button>
        <button onClick={onRemove} className="px-1 text-textDim hover:text-red" aria-label={t('Remove part')}>
          ✕
        </button>
      </div>
      {lifts && (
        <div className="space-y-1 pt-1">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-textDim">
            <span>{t('Step when a lift goes up')}</span>
            {AUTO_STEPS.map((v) => (
              <button
                key={v}
                onClick={() => onChange(withProgramStep(blocks, v))}
                aria-pressed={v === step}
                className={`pill px-2 py-0.5 text-[11px] ${v === step ? 'pill-on' : ''}`}
              >
                {v}
              </button>
            ))}
            <span>kg</span>
          </div>
          <p className="text-[11px] text-textDim">
            {t('Green ↑ auto: the weight goes up by the step after a session at the top of the reps. Grey: her last weight.')}
          </p>
        </div>
      )}
      {blocks.map((b, i) => (
        <div key={b.id} className="pt-2">
          <div className="mb-1 flex items-center">
            <span className="text-[11px] font-extrabold text-textDim">
              {fill(t('Set {n}'), { n: i + 1 })}
            </span>
            {blocks.length > 1 && (
              <button
                onClick={() => onChange(blocks.filter((_, j) => j !== i))}
                className="ml-auto px-1 text-textDim hover:text-red"
                aria-label={t('Remove set')}
              >
                ✕
              </button>
            )}
          </div>
          <Part
            bare
            restAfter={kind === 'program' && i < blocks.length - 1}
            step={step}
            block={b}
            issues={[]}
            onChange={(nb) => onChange(blocks.map((y, j) => (j === i ? nb : y)))}
            onRemove={() => onChange(blocks.filter((_, j) => j !== i))}
          />
        </div>
      ))}
      <button
        onClick={() => onChange([...blocks, newPart(kind)])}
        className={`mt-3 rounded-full border border-dashed px-3 py-1 text-xs font-semibold ${ADD_TONE[kind]}`}
      >
        {t('+ Set')}
      </button>
      {issues.map((c) => (
        <p key={c} className="mt-1.5 text-xs text-red">
          {t(ISSUE[c])}
        </p>
      ))}
    </div>
  );
}

export function TemplateEditor({
  initial,
  onSave,
  onCancel,
}: {
  initial: CoachTemplate;
  /** Rejects with a message when the save failed; the editor stays open. */
  onSave: (t: CoachTemplate) => Promise<void>;
  onCancel: () => void;
}) {
  const t = useT();
  const [tpl, setTpl] = useState(initial);
  const [showIssues, setShowIssues] = useState(false);
  const [effortOpen, setEffortOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const issues = useMemo(() => validateTemplate(tidyTemplate(tpl)), [tpl]);

  const update = (patch: Partial<CoachTemplate>) => setTpl((cur) => ({ ...cur, ...patch }));
  const setBlocks = (blocks: TemplateBlock[]) => update({ blocks });

  // "+ Exercise" goes to the Exercises part the template ends with, so a run
  // of exercises stays one part; otherwise it starts a new one.
  const addPart = (kind: PartKind) => {
    const last = tpl.blocks[tpl.blocks.length - 1];
    if (kind === 'text' && last?.exercise.kind === 'text') {
      const text = last.exercise.text;
      setBlocks([
        ...tpl.blocks.slice(0, -1),
        { ...last, exercise: { kind: 'text', text: text.trim() ? `${text}\n` : text } },
      ]);
      return;
    }
    if (tpl.blocks.length < MAX_BLOCKS) setBlocks([...tpl.blocks, newPart(kind)]);
  };
  const groups = groupParts(tpl.blocks);
  const setGroup = (i: number, blocks: TemplateBlock[]) =>
    setBlocks(ungroupParts(groups.map((g, j) => (j === i ? { ...g, blocks } : g))));
  const move = (i: number, dir: -1 | 1) => {
    const next = [...groups];
    [next[i], next[i + dir]] = [next[i + dir], next[i]];
    setBlocks(ungroupParts(next));
  };

  const save = async () => {
    const clean = tidyTemplate(tpl);
    if (validateTemplate(clean).length) {
      setShowIssues(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSave({ ...clean, updatedAt: new Date().toISOString() });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  const chip = (on: boolean) => `pill px-2.5 py-0.5 text-[13px] ${on ? 'pill-on' : ''}`;
  const label = 'text-[11px] font-semibold uppercase tracking-wider text-textDim';
  const general = issues.filter((i) => !i.blockId);

  return (
    <div className="board space-y-3 p-4">
      <div className="flex items-center gap-2">
        <h2 className="min-w-0 flex-1 text-base font-extrabold">{t('Template')}</h2>
        <button onClick={onCancel} className="pill px-3 py-1.5 text-sm">
          {t('Cancel')}
        </button>
        <button
          onClick={save}
          disabled={busy}
          className="pill pill-on btn-raised px-4 py-1.5 text-sm font-extrabold disabled:opacity-50"
        >
          {busy ? t('Saving…') : t('Save')}
        </button>
      </div>

      <input
        className="field w-full px-3 py-2 font-extrabold"
        value={tpl.name}
        maxLength={80}
        onChange={(e) => update({ name: e.target.value })}
        placeholder={t('Template name')}
        aria-label={t('Template name')}
      />

      <div className="flex flex-wrap items-center gap-1.5">
        <span className={`${label} mr-1`}>{t('Type')}</span>
        {TEMPLATE_TYPES.map((ty) => (
          <button key={ty} onClick={() => update({ type: ty })} className={chip(tpl.type === ty)}>
            {t(TYPE_LABEL[ty])}
          </button>
        ))}
        <span className={`${label} ml-3 mr-1`}>{t('Target effort')}</span>
        <button
          onClick={() => setEffortOpen((v) => !v)}
          className={chip(tpl.effort != null)}
          aria-expanded={effortOpen}
        >
          {tpl.effort != null ? `${tpl.effort} / 10` : t('none')}
        </button>
      </div>
      {effortOpen && (
        <div className="flex flex-wrap items-center gap-1.5">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
            <button
              key={n}
              onClick={() => update({ effort: tpl.effort === n ? null : n })}
              className={chip(tpl.effort === n)}
              aria-label={fill(t('Target effort {n} of 10'), { n })}
            >
              {n}
            </button>
          ))}
        </div>
      )}

      <div>
        <div className={`${label} mb-1`}>{t('Notes for the athlete')}</div>
        <textarea
          className="field w-full px-3 py-2 text-sm"
          rows={2}
          maxLength={2000}
          value={tpl.notes}
          onChange={(e) => update({ notes: e.target.value })}
          placeholder={t('What should they focus on?')}
          aria-label={t('Notes for the athlete')}
        />
      </div>

      <div className="grid grid-cols-1 items-start gap-2.5 md:grid-cols-2">
        {groups.map((g, i) => (
          <PartCard
            key={g.id}
            group={g}
            issues={
              showIssues
                ? issues.filter((y) => g.blocks.some((b) => b.id === y.blockId)).map((y) => y.code)
                : []
            }
            onChange={(blocks) => setGroup(i, blocks)}
            onRemove={() => setGroup(i, [])}
            onUp={i > 0 ? () => move(i, -1) : undefined}
            onDown={i < groups.length - 1 ? () => move(i, 1) : undefined}
          />
        ))}
      </div>

      <AddPartRow
        kinds={PART_KINDS.filter((k) => k === 'text' || !hasTimer(tpl.blocks, k))}
        onAdd={addPart}
      />

      {showIssues &&
        general.map((i) => (
          <p key={i.code} className="text-sm text-red">
            {t(ISSUE[i.code])}
          </p>
        ))}
      {error && (
        <p className="text-sm text-red">
          {t('Could not save the template.')} {error}
        </p>
      )}
    </div>
  );
}
