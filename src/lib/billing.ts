/**
 * Monthly-retainer ledger arithmetic.
 *
 * The database stores two facts: the arrangement (what an athlete pays monthly,
 * from when) and the payments that actually arrived. Everything a coach wants to
 * see — who owes what, who is late, by how many days — is DERIVED here rather
 * than stored, so it can never go stale the way a generated schedule would.
 *
 * Pure and date-injected: `today` is always a parameter, never `new Date()`
 * inside a function, so the overdue arithmetic can be tested at a chosen date
 * instead of only on the day someone runs the tests.
 *
 * Money is integer minor units (cents) throughout. Currency formatting happens
 * once, at the edge, in `formatMoney`.
 */

export interface BillingTerms {
  studentId: string;
  amountCents: number;
  currency: string;
  /** 1-28. Capped in the schema so every month actually has the day. */
  dueDay: number;
  /** ISO date; the first month billed. */
  startedOn: string;
  /** ISO date or null while the arrangement is live. */
  endedOn: string | null;
}

export interface PaymentRow {
  studentId: string;
  /** ISO date, first of the month the payment covers. */
  period: string;
  amountCents: number;
  currency: string;
  paidOn: string;
}

/** One billable month for one athlete. */
export interface BillingMonth {
  /** ISO date, first of the month. */
  period: string;
  dueOn: string;
  amountCents: number;
  paid: PaymentRow | null;
  /** Whole days past due; 0 when paid or not yet due. */
  daysOverdue: number;
  /** A month after this one: coaching is planned, nothing is owed yet. */
  planned: boolean;
}

export interface AthleteBilling {
  studentId: string;
  terms: BillingTerms;
  /** Owed months up to this one, then the planned months ahead (see `horizon`
   *  in buildAthleteBilling), oldest first. */
  months: BillingMonth[];
  /** Sum of everything unpaid whose due date has passed. */
  overdueCents: number;
  /** Unpaid months whose due date has passed. */
  overdueCount: number;
  /** Worst case across the athlete's unpaid months. */
  maxDaysOverdue: number;
  /** The next month that will fall due, or null when the arrangement has ended. */
  nextDueOn: string | null;
}

/** `YYYY-MM-DD` for the first of the month `d` falls in. */
export function monthKey(d: string): string {
  return `${d.slice(0, 7)}-01`;
}

/** Add `n` months to a `YYYY-MM-01` key. */
export function addMonths(periodKey: string, n: number): string {
  const y = Number(periodKey.slice(0, 4));
  const m = Number(periodKey.slice(5, 7)) - 1 + n;
  const year = y + Math.floor(m / 12);
  const month = ((m % 12) + 12) % 12;
  return `${year}-${String(month + 1).padStart(2, '0')}-01`;
}

/** The due date inside a given month. `dueDay` is 1-28, so this never overflows. */
function dueDateFor(periodKey: string, dueDay: number): string {
  return `${periodKey.slice(0, 7)}-${String(dueDay).padStart(2, '0')}`;
}

/** Whole days between two ISO dates (b - a). Both are treated as UTC midnight,
 *  so daylight-saving transitions cannot turn a day into 23 or 25 hours. */
export function daysBetween(a: string, b: string): number {
  const ms = Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`);
  return Math.round(ms / 86_400_000);
}

/**
 * Expand one athlete's arrangement into its billable months and settle each
 * against the payments received.
 *
 * A month is owed when it falls on or after `startedOn` and on or before both
 * today's month and `endedOn`. The CURRENT month counts as owed — it is simply
 * not overdue until its due date passes, which is what keeps "outstanding" and
 * "late" separate.
 *
 * `horizon` (a month) adds the months AFTER this one as `planned`: up to the
 * month of `endedOn`, and no further than the horizon (an arrangement without
 * an end date has nothing else to stop at). Planned months are never overdue
 * and owe nothing yet; a coach can still tick one paid in advance. Without a
 * horizon nothing past this month is listed.
 */
export function buildAthleteBilling(
  terms: BillingTerms,
  payments: PaymentRow[],
  today: string,
  horizon?: string,
): AthleteBilling {
  const byPeriod = new Map<string, PaymentRow>();
  for (const p of payments) {
    if (p.studentId === terms.studentId) byPeriod.set(monthKey(p.period), p);
  }

  const first = monthKey(terms.startedOn);
  const thisMonth = monthKey(today);
  const endMonth = terms.endedOn ? monthKey(terms.endedOn) : null;
  const ahead = horizon && monthKey(horizon) > thisMonth ? monthKey(horizon) : thisMonth;
  // An ended arrangement still owes (or plans) the month it ends in.
  const last = endMonth && endMonth < ahead ? endMonth : ahead;

  const months: BillingMonth[] = [];
  // Guard against a start date in the future: nothing is owed yet.
  for (let p = first; p <= last; p = addMonths(p, 1)) {
    const dueOn = dueDateFor(p, terms.dueDay);
    const paid = byPeriod.get(p) ?? null;
    const late = !paid && dueOn < today ? daysBetween(dueOn, today) : 0;
    months.push({ period: p, dueOn, amountCents: terms.amountCents, paid, daysOverdue: late, planned: p > thisMonth });
  }

  const overdue = months.filter((m) => m.daysOverdue > 0);
  // The next month that has not been paid yet and is not already overdue — what
  // a coach means by "next due".
  const upcoming = months.find((m) => !m.paid && m.daysOverdue === 0);
  const after = addMonths(last > thisMonth ? last : thisMonth, 1);
  const nextDueOn = upcoming
    ? upcoming.dueOn
    : endMonth && after > endMonth
      ? null
      : dueDateFor(after, terms.dueDay);

  return {
    studentId: terms.studentId,
    terms,
    months,
    overdueCents: overdue.reduce((sum, m) => sum + m.amountCents, 0),
    overdueCount: overdue.length,
    maxDaysOverdue: overdue.reduce((max, m) => Math.max(max, m.daysOverdue), 0),
    nextDueOn,
  };
}

/**
 * The whole roster, worst first: most days overdue at the top, then anything
 * else outstanding, then everyone who is square. A coach opening this page is
 * looking for a problem, so the problems come to them.
 */
export function buildLedger(
  terms: BillingTerms[],
  payments: PaymentRow[],
  today: string,
  horizon?: string,
): AthleteBilling[] {
  return terms
    .map((t) => buildAthleteBilling(t, payments, today, horizon))
    .sort((a, b) => {
      if (a.maxDaysOverdue !== b.maxDaysOverdue) return b.maxDaysOverdue - a.maxDaysOverdue;
      if (a.overdueCents !== b.overdueCents) return b.overdueCents - a.overdueCents;
      return a.studentId.localeCompare(b.studentId);
    });
}

/** Totals for the header strip. */
export function ledgerTotals(
  ledger: AthleteBilling[],
  today: string,
): {
  overdueCents: number;
  overdueAthletes: number;
  monthCents: number;
} {
  return {
    overdueCents: ledger.reduce((s, a) => s + a.overdueCents, 0),
    overdueAthletes: ledger.filter((a) => a.overdueCount > 0).length,
    // What the roster is worth per month, counting only live arrangements: no
    // end date yet, or one still ahead (most athletes are coached until a date).
    monthCents: ledger.reduce((s, a) => s + (arrangementEnd(a.terms, today) === 'ended' ? 0 : a.terms.amountCents), 0),
  };
}

/** Where an arrangement stands: no end date ('open'), an end date still ahead
 *  ('until'), or 'ended'. The end day itself is still coached. */
export function arrangementEnd(terms: BillingTerms, today: string): 'open' | 'until' | 'ended' {
  if (!terms.endedOn) return 'open';
  return terms.endedOn < today ? 'ended' : 'until';
}

/** How far ahead the grid shows planned months: the latest "Until" month still
 *  ahead, at most `cap` months past this one; this month when nobody has one. */
export function planHorizon(terms: BillingTerms[], today: string, cap = 12): string {
  const thisMonth = monthKey(today);
  const limit = addMonths(thisMonth, cap);
  let h = thisMonth;
  for (const t of terms) {
    const e = t.endedOn ? monthKey(t.endedOn) : null;
    if (e && e > h) h = e;
  }
  return h > limit ? limit : h;
}

/** Months from `fromKey` to `toKey`, counting neither end twice: 0 when equal. */
export function monthsBetween(fromKey: string, toKey: string): number {
  const ym = (k: string) => Number(k.slice(0, 4)) * 12 + Number(k.slice(5, 7));
  return ym(monthKey(toKey)) - ym(monthKey(fromKey));
}

/** Cents → a localised amount. Falls back to a plain number if the currency
 *  code is one Intl does not know, rather than throwing inside a render. */
export function formatMoney(cents: number, currency: string, locale?: string): string {
  const value = cents / 100;
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(value);
  } catch {
    return `${value.toFixed(2)} ${currency}`;
  }
}

/** Today as `YYYY-MM-DD` in the viewer's own timezone — "overdue" is a question
 *  about the coach's calendar, not UTC's. */
export function todayISO(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// ─── Month grid, reminder, export ────────────────────────────────────────────

/** `n` month keys ending at `endKey`, oldest first. */
export function monthWindow(endKey: string, n: number): string[] {
  return Array.from({ length: n }, (_, i) => addMonths(monthKey(endKey), i - n + 1));
}

export type CellState = 'paid' | 'overdue' | 'open' | 'planned' | 'none';

/** One athlete × month cell of the grid: paid, overdue, owed but not yet due,
 *  planned (a month ahead, before the end date), or not billed that month
 *  (before the start, after the end, or past the horizon). */
export function cellFor(billing: AthleteBilling, period: string): { state: CellState; month: BillingMonth | null } {
  const month = billing.months.find((m) => m.period === period) ?? null;
  if (!month) return { state: 'none', month: null };
  if (month.paid) return { state: 'paid', month };
  if (month.planned) return { state: 'planned', month };
  return { state: month.daysOverdue > 0 ? 'overdue' : 'open', month };
}

/** Per month: what the roster owed (for a month ahead: what is planned) and
 *  what of it is paid, in cents. Only meaningful when every arrangement shares
 *  one currency (the caller checks). */
export function periodTotals(ledger: AthleteBilling[], periods: string[]): { owedCents: number; paidCents: number }[] {
  return periods.map((p) => {
    let owedCents = 0;
    let paidCents = 0;
    for (const a of ledger) {
      const m = a.months.find((x) => x.period === p);
      if (!m) continue;
      owedCents += m.amountCents;
      if (m.paid) paidCents += m.paid.amountCents;
    }
    return { owedCents, paidCents };
  });
}

/** The overdue months of one athlete, oldest first (what a reminder lists). */
export function overdueMonths(billing: AthleteBilling): BillingMonth[] {
  return billing.months.filter((m) => !m.paid && m.daysOverdue > 0);
}

const csvCell = (v: string | number) => {
  const s = String(v);
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Every billed month of every athlete as CSV, for an accountant or a tax
 *  return: athlete, month, amount, currency, due date, status, paid on. A month
 *  ahead is only in it once paid in advance: planned money is not billed yet. */
export function billingCsv(ledger: AthleteBilling[], nameOf: (studentId: string) => string): string {
  const rows: (string | number)[][] = [['Athlete', 'Month', 'Amount', 'Currency', 'Due', 'Status', 'Paid on']];
  const sorted = [...ledger].sort((a, b) => nameOf(a.studentId).localeCompare(nameOf(b.studentId)));
  for (const a of sorted) {
    for (const m of a.months) {
      if (m.planned && !m.paid) continue;
      rows.push([
        nameOf(a.studentId),
        m.period.slice(0, 7),
        ((m.paid?.amountCents ?? m.amountCents) / 100).toFixed(2),
        m.paid?.currency ?? a.terms.currency,
        m.dueOn,
        m.paid ? 'paid' : m.daysOverdue > 0 ? 'overdue' : 'open',
        m.paid?.paidOn ?? '',
      ]);
    }
  }
  return rows.map((r) => r.map(csvCell).join(',')).join('\n') + '\n';
}

/** One athlete to remind about: every unpaid month whose due date has come. */
export interface DueReminder {
  studentId: string;
  /** Oldest first. */
  months: BillingMonth[];
  /** One of them falls due today (the rest, if any, are overdue). */
  dueToday: boolean;
  amountCents: number;
  currency: string;
}

/** Who is due today or overdue, most overdue first (the coach's pop-up). */
export function dueReminders(ledger: AthleteBilling[], today: string): DueReminder[] {
  const out: DueReminder[] = [];
  for (const a of ledger) {
    const months = a.months.filter((m) => !m.paid && m.dueOn <= today);
    if (months.length === 0) continue;
    out.push({
      studentId: a.studentId,
      months,
      dueToday: months.some((m) => m.dueOn === today),
      amountCents: months.reduce((s, m) => s + m.amountCents, 0),
      currency: a.terms.currency,
    });
  }
  return out;
}

/** "June, July, September 2026" (the year once per run of the same year). */
export function monthList(periods: string[]): string {
  const byYear = new Map<string, string[]>();
  for (const p of periods) {
    const y = p.slice(0, 4);
    const name = new Date(`${p}T12:00:00`).toLocaleDateString(undefined, { month: 'long' });
    byYear.set(y, [...(byYear.get(y) ?? []), name]);
  }
  return [...byYear.entries()].map(([y, names]) => `${names.join(', ')} ${y}`).join(', ');
}
