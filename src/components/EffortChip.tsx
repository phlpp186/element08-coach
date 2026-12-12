import { effortHex } from '../lib/effortColor';

/** A 1-10 effort, white on its effort colour: the coach's target (◎) or the
 *  effort an athlete reported (★). The same ramp as the calendar and the
 *  Overview, so planned and felt can be compared at a glance wherever they
 *  show. `outOf` adds "/10" (off where space is short, like the bell). A value
 *  off the scale stays plain amber text, never a guessed colour. */
export function EffortChip({
  mark,
  value,
  title,
  outOf = true,
  className = '',
}: {
  mark: string;
  value: number;
  title: string;
  outOf?: boolean;
  className?: string;
}) {
  const hex = effortHex(value);
  const suffix = outOf ? '/10' : '';
  if (!hex) {
    return (
      <span className={`text-amber ${className}`} title={title}>
        {mark} {Math.max(0, Math.min(10, value))}
        {suffix}
      </span>
    );
  }
  return (
    <span
      className={`inline-block whitespace-nowrap rounded px-1.5 font-num text-[11px] font-bold leading-[18px] text-white ${className}`}
      style={{ background: hex }}
      title={title}
    >
      {mark} {Math.round(value)}
      {suffix}
    </span>
  );
}
