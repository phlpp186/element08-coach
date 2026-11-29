import { describe, expect, it } from 'vitest';
import {
  arrangementEnd,
  billingCsv,
  buildAthleteBilling,
  buildLedger,
  cellFor,
  ledgerTotals,
  monthsBetween,
  monthWindow,
  overdueMonths,
  periodTotals,
  planHorizon,
  type BillingTerms,
  type PaymentRow,
} from '../billing';

const TODAY = '2026-08-12';
const lena: BillingTerms = { studentId: 'a1', amountCents: 12000, currency: 'EUR', dueDay: 1, startedOn: '2026-05-01', endedOn: null };
const marco: BillingTerms = { studentId: 'a2', amountCents: 9000, currency: 'EUR', dueDay: 15, startedOn: '2026-07-01', endedOn: null };
const pay = (studentId: string, period: string, paidOn: string, amountCents: number): PaymentRow => ({
  studentId,
  period,
  amountCents,
  currency: 'EUR',
  paidOn,
});
const payments = [pay('a1', '2026-05-01', '2026-05-02', 12000), pay('a1', '2026-07-01', '2026-07-03', 12000), pay('a2', '2026-07-01', '2026-07-20', 9000)];

describe('monthWindow', () => {
  it('lists n months ending at the given one, across a year boundary', () => {
    expect(monthWindow('2026-02-17', 4)).toEqual(['2025-11-01', '2025-12-01', '2026-01-01', '2026-02-01']);
  });
});

describe('cellFor', () => {
  it('tells paid, overdue, open and not billed apart', () => {
    const b = buildAthleteBilling(lena, payments, TODAY);
    expect(cellFor(b, '2026-05-01').state).toBe('paid');
    expect(cellFor(b, '2026-06-01').state).toBe('overdue');
    expect(cellFor(b, '2026-04-01').state).toBe('none');
    expect(cellFor(b, '2026-09-01').state).toBe('none');
    const m = buildAthleteBilling(marco, payments, TODAY);
    expect(cellFor(m, '2026-08-01').state).toBe('open'); // due the 15th
  });
});

describe('periodTotals', () => {
  it('sums owed and paid per month', () => {
    const ledger = buildLedger([lena, marco], payments, TODAY);
    expect(periodTotals(ledger, ['2026-06-01', '2026-07-01', '2026-08-01'])).toEqual([
      { owedCents: 12000, paidCents: 0 },
      { owedCents: 21000, paidCents: 21000 },
      { owedCents: 21000, paidCents: 0 },
    ]);
  });
});

describe('overdueMonths', () => {
  it('lists only months past their due date and unpaid', () => {
    const b = buildAthleteBilling(lena, payments, TODAY);
    expect(overdueMonths(b).map((m) => m.period)).toEqual(['2026-06-01', '2026-08-01']);
  });
});

describe('billingCsv', () => {
  it('writes one line per billed month, names sorted, quoting when needed', () => {
    const ledger = buildLedger([lena, marco], payments, TODAY);
    const names: Record<string, string> = { a1: 'Lena, the "fish"', a2: 'Marco' };
    const lines = billingCsv(ledger, (id) => names[id]).trim().split('\n');
    expect(lines[0]).toBe('Athlete,Month,Amount,Currency,Due,Status,Paid on');
    expect(lines[1]).toBe('"Lena, the ""fish""",2026-05,120.00,EUR,2026-05-01,paid,2026-05-02');
    expect(lines[2]).toBe('"Lena, the ""fish""",2026-06,120.00,EUR,2026-06-01,overdue,');
    expect(lines.filter((l) => l.startsWith('Marco'))).toEqual([
      'Marco,2026-07,90.00,EUR,2026-07-15,paid,2026-07-20',
      'Marco,2026-08,90.00,EUR,2026-08-15,open,',
    ]);
  });
});

// 2026-11-29: Jinseul's fee runs "Until" 1 Jan 2027 but the row said "Ended"
// and the grid stopped at November. A future end date is still live, and the
// months up to it are planned.
describe('a fee with an end date still ahead', () => {
  const NOW = '2026-11-29';
  const jinseul: BillingTerms = { studentId: 'j', amountCents: 8000, currency: 'EUR', dueDay: 1, startedOn: '2026-11-01', endedOn: '2027-01-01' };
  const done: BillingTerms = { studentId: 'd', amountCents: 10000, currency: 'EUR', dueDay: 1, startedOn: '2026-06-01', endedOn: '2026-09-30' };
  const open: BillingTerms = { studentId: 'o', amountCents: 9000, currency: 'EUR', dueDay: 1, startedOn: '2026-10-01', endedOn: null };

  it('is "until", not "ended", and the end day itself is still coached', () => {
    expect(arrangementEnd(jinseul, NOW)).toBe('until');
    expect(arrangementEnd(jinseul, '2027-01-01')).toBe('until');
    expect(arrangementEnd(jinseul, '2027-01-02')).toBe('ended');
    expect(arrangementEnd(done, NOW)).toBe('ended');
    expect(arrangementEnd(open, NOW)).toBe('open');
  });

  it('sets the horizon at the latest end month still ahead, capped', () => {
    expect(planHorizon([jinseul, done, open], NOW)).toBe('2027-01-01');
    expect(planHorizon([done, open], NOW)).toBe('2026-11-01');
    expect(planHorizon([{ ...jinseul, endedOn: '2030-05-01' }], NOW, 12)).toBe('2027-11-01');
    expect(monthsBetween('2026-11-01', '2027-01-01')).toBe(2);
    expect(monthsBetween('2026-11-01', '2026-11-01')).toBe(0);
  });

  it('lists the months up to the end as planned, owing nothing yet', () => {
    const b = buildAthleteBilling(jinseul, [], NOW, '2027-01-01');
    expect(b.months.map((m) => [m.period, m.planned])).toEqual([
      ['2026-11-01', false],
      ['2026-12-01', true],
      ['2027-01-01', true],
    ]);
    expect(cellFor(b, '2026-11-01').state).toBe('overdue');
    expect(cellFor(b, '2026-12-01').state).toBe('planned');
    expect(cellFor(b, '2027-01-01').state).toBe('planned');
    expect(cellFor(b, '2027-02-01').state).toBe('none');
    expect(b.overdueCents).toBe(8000);
    expect(b.overdueCount).toBe(1);
  });

  it('shows open-ended fees as planned up to the horizon, and nothing past it without one', () => {
    const b = buildAthleteBilling(open, [], NOW, '2027-01-01');
    expect(cellFor(b, '2027-01-01').state).toBe('planned');
    expect(cellFor(b, '2027-02-01').state).toBe('none');
    const plain = buildAthleteBilling(open, [], NOW);
    expect(plain.months.map((m) => m.period)).toEqual(['2026-10-01', '2026-11-01']);
  });

  it('can be paid in advance, and only paid planned months reach the CSV', () => {
    const prepaid = [pay('j', '2026-12-01', '2026-11-29', 8000)];
    const ledger = buildLedger([jinseul], prepaid, NOW, '2027-01-01');
    expect(cellFor(ledger[0], '2026-12-01').state).toBe('paid');
    expect(periodTotals(ledger, ['2026-12-01', '2027-01-01'])).toEqual([
      { owedCents: 8000, paidCents: 8000 },
      { owedCents: 8000, paidCents: 0 },
    ]);
    const lines = billingCsv(ledger, () => 'Jinseul').trim().split('\n');
    expect(lines.slice(1).map((l) => l.split(',').slice(1, 2)[0])).toEqual(['2026-11', '2026-12']);
  });

  it('keeps the totals and the next due date right', () => {
    const ledger = buildLedger([jinseul, done], [], NOW, '2027-01-01');
    expect(ledgerTotals(ledger, NOW).monthCents).toBe(8000);
    const paidUp = buildAthleteBilling(
      jinseul,
      ['2026-11-01', '2026-12-01', '2027-01-01'].map((p) => pay('j', p, '2026-11-29', 8000)),
      NOW,
      '2027-01-01',
    );
    expect(paidUp.nextDueOn).toBeNull();
  });
});
