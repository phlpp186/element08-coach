/** Small inputs of the season maker. */
import { useEffect, useRef, useState } from 'react';
import { useT } from '../../i18n';

export function Stepper({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
}) {
  const t = useT();
  const b = 'season-step h-6 w-6 rounded-md text-sm font-black leading-none disabled:opacity-35';
  return (
    <span className="inline-flex shrink-0 items-center" role="group" aria-label={label}>
      <button className={b} disabled={value <= min} onClick={() => onChange(value - 1)} aria-label={`${label}: ${t('fewer')}`}>
        −
      </button>
      <b className="min-w-[1.6rem] text-center tabular-nums">{value}</b>
      <button className={b} disabled={value >= max} onClick={() => onChange(value + 1)} aria-label={`${label}: ${t('more')}`}>
        +
      </button>
    </span>
  );
}

/** Text written on the page itself. It is stored when the field is left, so
 *  one edit is one step back in Undo. */
export function PageText({
  value,
  onCommit,
  label,
  placeholder,
  lines = false,
  className = '',
}: {
  value: string;
  onCommit: (v: string) => void;
  label: string;
  placeholder?: string;
  /** Several lines, as high as its text. */
  lines?: boolean;
  className?: string;
}) {
  const [text, setText] = useState(value);
  const area = useRef<HTMLTextAreaElement>(null);
  const live = useRef({ text, value, onCommit });
  live.current = { text, value, onCommit };
  useEffect(() => setText(value), [value]);
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);
  const commit = () => {
    const l = live.current;
    if (l.text !== l.value) l.onCommit(l.text);
  };
  const shared = {
    'aria-label': label,
    placeholder: placeholder ?? label,
    value: text,
    onBlur: commit,
    className: `season-text w-full min-w-0 ${className}`,
  };
  return lines ? (
    <textarea ref={area} rows={1} {...shared} onChange={(e) => setText(e.target.value)} />
  ) : (
    <input {...shared} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
  );
}
