import { describe, expect, it } from 'vitest';
import { EXOTIQ_FEE_PAYMENT_TYPES } from '@/lib/paymentLegs';
import {
  EXOTIQ_CHARGE_TYPES,
  dayLabel,
  exportRange,
  exportTeam,
  paymentStatusLabel,
  paymentTypeLabel,
  paymentsCsv,
  paymentsIif,
  queryBounds,
  rentalIncome,
  totalRentalIncome,
  type ExportPayment,
} from '../../supabase/functions/_shared/paymentExport.ts';

// Vault's QuickBooks export booked every payment row as the operator's Rental Income, whatever it was: Exotiq's own
// charge on marketplace bookings, security deposit holds, and payments not yet received (council review, rounds 12–14).
const booking = { customer_name: 'Ana Reyes', customer_email: 'ana@example.com', vehicles: { make: 'Porsche', model: '911' } };
const row = (id: string, payment_type: string, payment_status: string | null, amount: number | string, extra: Partial<ExportPayment> = {}): ExportPayment => ({
  id,
  payment_type,
  payment_status,
  amount,
  payment_method: 'card',
  notes: null,
  created_at: '2026-12-03T15:00:00Z',
  bookings: booking,
  ...extra,
});

const rows: ExportPayment[] = [
  row('rental', 'rental', 'completed', 400),
  row('fee', 'fee', 'completed', 61.5),
  row('extfees', 'extension_fees', 'completed', 12),
  row('ext', 'extension_rental', 'succeeded', 150),
  row('downpay', 'deposit', 'completed', 100),
  row('heldDeposit', 'deposit', 'held', 500),
  row('hold', 'security_deposit', 'pending', 1000),
  row('kept', 'security_deposit', 'completed', 250),
  row('refunded', 'balance', 'refunded', 300, { refund_amount: 300 }),
  row('partRefund', 'balance', 'partially_refunded', 200, { refund_amount: 50 }),
  row('pending', 'balance', 'pending', 80),
  row('requested', 'overage_fee', 'requested', 45),
  row('overdue', 'balance', 'overdue', 60),
  row('noStatus', 'balance', null, 70),
  row('refundRow', 'refund', 'completed', 40),
  row('damage', 'damage_fee', 'paid', 125.25),
];

describe('what Vault books as the operator rental income', () => {
  it('keeps the Exotiq charge types in step with paymentLegs', () => {
    expect([...EXOTIQ_CHARGE_TYPES].sort()).toEqual([...EXOTIQ_FEE_PAYMENT_TYPES].sort());
  });

  it('never counts the Exotiq charge (fee, extension_fees): it is Exotiq revenue', () => {
    expect(rentalIncome(row('f', 'fee', 'completed', 61.5))).toEqual({ counted: false, income: 0, reason: 'exotiq_charge' });
    expect(rentalIncome(row('x', 'extension_fees', 'completed', 12))).toEqual({ counted: false, income: 0, reason: 'exotiq_charge' });
  });

  it('never counts a security deposit, held or kept', () => {
    expect(rentalIncome(row('h', 'security_deposit', 'pending', 1000))).toMatchObject({ counted: false, reason: 'security_deposit' });
    expect(rentalIncome(row('k', 'security_deposit', 'completed', 250))).toMatchObject({ counted: false, reason: 'security_deposit' });
    expect(rentalIncome(row('a', 'security_deposit_hold', 'completed', 250))).toMatchObject({ counted: false, reason: 'security_deposit' });
  });

  it('counts a deposit paid towards the rental only once it is received, not while it is held', () => {
    expect(rentalIncome(row('d', 'deposit', 'completed', 100))).toEqual({ counted: true, income: 100 });
    expect(rentalIncome(row('d', 'deposit', 'held', 500))).toMatchObject({ counted: false, reason: 'not_received' });
  });

  it('counts completed, paid and succeeded payments of the operator', () => {
    expect(rentalIncome(row('r', 'rental', 'completed', 400))).toEqual({ counted: true, income: 400 });
    expect(rentalIncome(row('e', 'extension_rental', 'succeeded', 150))).toEqual({ counted: true, income: 150 });
    expect(rentalIncome(row('m', 'damage_fee', 'paid', '125.25'))).toEqual({ counted: true, income: 125.25 });
    expect(rentalIncome(row('c', 'balance', 'COMPLETED', 10))).toEqual({ counted: true, income: 10 });
  });

  it('does not count pending, requested, overdue or status-less rows: no money was received', () => {
    for (const status of ['pending', 'requested', 'overdue', 'failed', 'cancelled', null]) {
      expect(rentalIncome(row('p', 'balance', status, 80))).toMatchObject({ counted: false, reason: 'not_received' });
    }
  });

  it('counts nothing of a refunded payment and only the kept part of a partly refunded one', () => {
    expect(rentalIncome(row('r', 'balance', 'refunded', 300, { refund_amount: 300 }))).toMatchObject({ counted: false, reason: 'refunded' });
    expect(rentalIncome(row('r', 'balance', 'refunded', 300))).toMatchObject({ counted: false, reason: 'refunded' });
    expect(rentalIncome(row('p', 'balance', 'partially_refunded', 200, { refund_amount: 50 }))).toEqual({ counted: true, income: 150 });
    expect(rentalIncome(row('p', 'balance', 'completed', 200, { refund_amount: 200 }))).toMatchObject({ counted: false, reason: 'refunded' });
  });

  it('does not book a refund row as income', () => {
    expect(rentalIncome(row('x', 'refund', 'completed', 40))).toMatchObject({ counted: false, reason: 'refund' });
  });

  it('totals only what it counts, in whole cents', () => {
    // 400 + 150 + 100 + 150 (kept of 200) + 125.25
    expect(totalRentalIncome(rows)).toBe(925.25);
    expect(totalRentalIncome([row('a', 'rental', 'completed', 0.1), row('b', 'rental', 'completed', 0.2)])).toBe(0.3);
    expect(totalRentalIncome(null)).toBe(0);
  });
});

describe('the QuickBooks (IIF) file', () => {
  const iif = paymentsIif(rows, 'UTC');
  const lines = iif.split('\n');
  const income = lines.filter((l) => l.startsWith('SPL\t'));

  it('books one Rental Income line per row of rental income, for the amount kept', () => {
    expect(lines.slice(0, 3)).toEqual([
      '!TRNS\tTRNSTYPE\tDATE\tACCNT\tNAME\tAMOUNT\tMEMO',
      '!SPL\tTRNSTYPE\tDATE\tACCNT\tNAME\tAMOUNT\tMEMO',
      '!ENDTRNS',
    ]);
    expect(income.map((l) => l.split('\t')[5])).toEqual(['-400.00', '-150.00', '-100.00', '-150.00', '-125.25']);
    expect(income.every((l) => l.split('\t')[3] === 'Rental Income')).toBe(true);
    expect(lines.filter((l) => l.startsWith('TRNS\t')).map((l) => l.split('\t')[5])).toEqual(['400.00', '150.00', '100.00', '150.00', '125.25']);
  });

  it('leaves out the Exotiq charge, deposits held or kept, refunds and anything not received', () => {
    for (const amount of ['61.50', '12.00', '500.00', '1000.00', '250.00', '300.00', '80.00', '45.00', '60.00', '70.00', '40.00']) {
      expect(lines.some((l) => l.split('\t')[5] === amount)).toBe(false);
    }
  });

  it('writes the memo as a label and keeps a note with a line break on one line', () => {
    const out = paymentsIif([row('n', 'extension_rental', 'completed', 10, { notes: 'Extra day\nwith\ttab' })], 'UTC').split('\n');
    expect(out).toHaveLength(6);
    expect(out[3].split('\t')[6]).toBe('Extra day with tab');
    expect(paymentsIif([row('n', 'extension_rental', 'completed', 10)], 'UTC').split('\n')[3].split('\t')[6]).toBe('Extension rental');
  });

  it('dates a payment by the operator day, not the server day', () => {
    // 11:30 pm on 3 Dec in New York is already 4 Dec in UTC.
    const late = row('late', 'rental', 'completed', 10, { created_at: '2026-12-04T04:30:00Z' });
    expect(paymentsIif([late], 'America/New_York').split('\n')[3].split('\t')[2]).toBe('12/3/2026');
    expect(paymentsIif([late], 'UTC').split('\n')[3].split('\t')[2]).toBe('12/4/2026');
  });
});

describe('the CSV file', () => {
  const csv = paymentsCsv(rows, 'UTC');
  const [header, ...body] = csv.split('\n');

  it("lists the operator's rows only, never the Exotiq charge", () => {
    expect(body).toHaveLength(rows.length - 2);
    expect(body.some((l) => l.includes('"fee"') || l.includes('"extension_fees"'))).toBe(false);
  });

  it('says for every row what it adds to rental income, and why not when it adds nothing', () => {
    expect(header.endsWith(',Notes,Rental Income,Not Counted Because')).toBe(true);
    const line = (id: string) => body.find((l) => l.split(',')[1] === `"${id}"`) ?? '';
    expect(line('rental').endsWith('"400.00",""')).toBe(true);
    expect(line('hold').endsWith('"0.00","Security deposit"')).toBe(true);
    expect(line('pending').endsWith('"0.00","Not received"')).toBe(true);
    expect(line('refunded').endsWith('"0.00","Refunded"')).toBe(true);
    expect(line('partRefund').endsWith('"150.00",""')).toBe(true);
  });

  it('escapes quotes in a cell', () => {
    const out = paymentsCsv([row('q', 'rental', 'completed', 1, { bookings: { customer_name: 'Sam "The Driver" Lee' } })], 'UTC');
    expect(out.split('\n')[1]).toContain('"Sam ""The Driver"" Lee"');
  });
});

describe('the date range covers whole days', () => {
  it('runs the To day to its last moment in local time', () => {
    const range = exportRange('2026-12-01', '2026-12-03');
    expect(range).toEqual({
      start_date: new Date(2026, 11, 1, 0, 0, 0, 0).toISOString(),
      end_date: new Date(2026, 11, 3, 23, 59, 59, 999).toISOString(),
    });
    // A payment late on the To day is inside the range; it fell outside when the bare day was compared.
    const lateOnLastDay = new Date(2026, 11, 3, 23, 30).toISOString();
    expect(lateOnLastDay <= range.end_date!).toBe(true);
    expect(lateOnLastDay <= new Date(2026, 11, 3).toISOString()).toBe(false);
  });

  it('allows either end to be empty and refuses a start after the end', () => {
    expect(exportRange('', '')).toEqual({});
    expect(exportRange('2026-12-01', '')).toEqual({ start_date: new Date(2026, 11, 1).toISOString() });
    expect(exportRange('2026-12-05', '2026-12-01').error).toBe('The start date is after the end date.');
    expect(exportRange('12/01/2026', '').error).toBe('The start date is not a date.');
  });

  it('on the server, passes instants through and still reads a bare To day (an older dialog) as its whole day', () => {
    const range = exportRange('2026-12-01', '2026-12-03');
    expect(queryBounds(range.start_date, range.end_date)).toEqual({ ok: true, gte: range.start_date, lte: range.end_date });
    expect(queryBounds('2026-12-01', '2026-12-03')).toEqual({
      ok: true,
      gte: '2026-12-01T00:00:00.000Z',
      lte: '2026-12-03T23:59:59.999Z',
    });
    expect(queryBounds(undefined, null)).toEqual({ ok: true });
    expect(queryBounds('soon', undefined)).toEqual({ ok: false, error: 'The start date is not a date.' });
    expect(queryBounds('2026-12-05', '2026-12-01')).toEqual({ ok: false, error: 'The start date is after the end date.' });
  });

  it('falls back to UTC for a missing or unknown time zone', () => {
    expect(dayLabel('2026-12-04T04:30:00Z', 'America/New_York')).toBe('12/3/2026');
    expect(dayLabel('2026-12-04T04:30:00Z', 'Not/AZone')).toBe('12/4/2026');
    expect(dayLabel('2026-12-04T04:30:00Z', null)).toBe('12/4/2026');
    expect(dayLabel(null)).toBe('');
  });
});

describe('the export is the team payments, not the signed-in person', () => {
  it('exports the team the dialog names when the caller is an active member of it', () => {
    expect(exportTeam(['t1', 't2'], 't2')).toEqual({ ok: true, teamId: 't2' });
  });
  it('refuses a team the caller is not an active member of', () => {
    expect(exportTeam(['t1'], 't9')).toEqual({ ok: false, error: 'You are not a member of this team.' });
    expect(exportTeam([], 't1')).toEqual({ ok: false, error: 'You are not a member of this team.' });
  });
  it("uses the caller's first active team when an older dialog names none", () => {
    expect(exportTeam(['t1', 't2'], undefined)).toEqual({ ok: true, teamId: 't1' });
    expect(exportTeam([], undefined)).toEqual({ ok: false, error: 'Join a team to export its payments.' });
  });
});

describe('labels', () => {
  it('never prints a stored key', () => {
    expect(paymentTypeLabel('rental')).toBe('Rental');
    expect(paymentTypeLabel('security_deposit')).toBe('Security deposit');
    expect(paymentTypeLabel('some_new_kind')).toBe('Some new kind');
    expect(paymentTypeLabel(null)).toBe('Payment');
    expect(paymentStatusLabel('completed')).toBe('Completed');
    expect(paymentStatusLabel('partially_refunded')).toBe('Partly refunded');
    expect(paymentStatusLabel('canceled')).toBe('Cancelled');
  });
});
