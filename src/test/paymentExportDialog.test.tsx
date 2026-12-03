import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

// The export dialog read only the signed-in person's payments (`.eq("user_id", …)`), compared a bare To day with
// created_at (leaving that day out), and its PDF total added every status, printed stored keys and a hard-coded "$".

type Call = [string, ...unknown[]];
const queries: Call[][] = [];
let pages: unknown[][] = [];
const invoke = vi.fn();
const toastError = vi.fn();

const builder = () => {
  const calls: Call[] = [];
  queries.push(calls);
  const b: Record<string, unknown> = {};
  for (const name of ['select', 'eq', 'gte', 'lte', 'order']) {
    b[name] = (...args: unknown[]) => {
      calls.push([name, ...args]);
      return b;
    };
  }
  b.range = (...args: unknown[]) => {
    calls.push(['range', ...args]);
    return Promise.resolve({ data: pages.shift() ?? [], error: null });
  };
  return b;
};

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: {
      getSession: () => Promise.resolve({ data: { session: { access_token: 't' } } }),
      getUser: () => Promise.resolve({ data: { user: { id: 'me' } } }),
    },
    from: (table: string) => {
      if (table !== 'payments') throw new Error(`unexpected table ${table}`);
      return builder();
    },
    functions: { invoke: (...args: unknown[]) => invoke(...args) },
  },
}));

vi.mock('sonner', () => ({ toast: { error: (...a: unknown[]) => toastError(...a), success: vi.fn() } }));

const team = { id: 'team-1', currency: 'GBP', locale: 'en-GB' };
vi.mock('@/contexts/TeamContext', () => ({ useTeam: () => ({ currentTeam: team }) }));

import { PaymentExportDialog } from '@/components/dialogs/PaymentExportDialog';

const booking = { customer_name: 'Ana Reyes', customer_email: null, vehicles: { name: 'GT3', make: 'Porsche', model: '911' } };
const paymentRows = [
  { id: 'a', amount: 400, payment_type: 'rental', payment_method: 'card', payment_status: 'completed', refund_amount: null, notes: null, created_at: '2026-12-02T12:00:00Z', bookings: booking },
  { id: 'b', amount: 61.5, payment_type: 'fee', payment_method: 'stripe', payment_status: 'completed', refund_amount: null, notes: null, created_at: '2026-12-02T12:00:00Z', bookings: booking },
  { id: 'c', amount: 1000, payment_type: 'security_deposit', payment_method: 'stripe', payment_status: 'pending', refund_amount: null, notes: null, created_at: '2026-12-02T12:00:00Z', bookings: booking },
  { id: 'd', amount: 80, payment_type: 'balance', payment_method: 'cash', payment_status: 'pending', refund_amount: null, notes: null, created_at: '2026-12-03T12:00:00Z', bookings: booking },
  { id: 'e', amount: 200, payment_type: 'balance', payment_method: 'card', payment_status: 'partially_refunded', refund_amount: 50, notes: null, created_at: '2026-12-03T12:00:00Z', bookings: booking },
];

let written = '';
const openSpy = vi.fn();

const openDialog = () => render(<PaymentExportDialog open onOpenChange={() => undefined} />);
const setDays = (start: string, end: string) => {
  fireEvent.change(screen.getByLabelText(/start date/i), { target: { value: start } });
  fireEvent.change(screen.getByLabelText(/end date/i), { target: { value: end } });
};

describe('Vault payment export dialog', () => {
  beforeEach(() => {
    queries.length = 0;
    pages = [];
    invoke.mockReset();
    toastError.mockReset();
    written = '';
    openSpy.mockReset();
    openSpy.mockImplementation(() => ({
      document: { write: (html: string) => { written += html; }, close: () => undefined },
      print: () => undefined,
    }));
    vi.spyOn(window, 'open').mockImplementation(openSpy as unknown as typeof window.open);
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => vi.restoreAllMocks());

  it('asks the function for the team payments, through the end of the To day in local time', async () => {
    invoke.mockResolvedValue({ data: 'csv', error: null });
    openDialog();
    setDays('2026-12-01', '2026-12-03');
    fireEvent.click(screen.getByRole('button', { name: /^export$/i }));
    await waitFor(() => expect(invoke).toHaveBeenCalledTimes(1));
    const [name, { body }] = invoke.mock.calls[0] as [string, { body: Record<string, unknown> }];
    expect(name).toBe('export-payments');
    expect(body).toMatchObject({
      format: 'csv',
      team_id: 'team-1',
      start_date: new Date(2026, 11, 1).toISOString(),
      end_date: new Date(2026, 11, 3, 23, 59, 59, 999).toISOString(),
    });
    expect(typeof body.time_zone).toBe('string');
  });

  it('refuses a start day after the end day without calling the function', async () => {
    openDialog();
    setDays('2026-12-05', '2026-12-01');
    fireEvent.click(screen.getByRole('button', { name: /^export$/i }));
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('The start date is after the end date.'));
    expect(invoke).not.toHaveBeenCalled();
  });

  it('shows the function error in words, never [object Object]', async () => {
    const context = { json: () => Promise.resolve({ error: 'You are not a member of this team.' }) };
    invoke.mockResolvedValue({ data: null, error: { name: 'FunctionsHttpError', message: 'Edge Function returned a non-2xx status code', context } });
    openDialog();
    fireEvent.click(screen.getByRole('button', { name: /^export$/i }));
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('You are not a member of this team.'));
  });

  it('prints the team payments, totals only the rental income received, in words and the team currency', async () => {
    pages = [paymentRows];
    openDialog();
    fireEvent.click(screen.getByRole('radio', { name: /pdf/i }));
    setDays('2026-12-01', '2026-12-03');
    fireEvent.click(screen.getByRole('button', { name: /^export$/i }));
    await waitFor(() => expect(written).not.toBe(''));

    const calls = queries.flat();
    expect(calls).toContainEqual(['eq', 'team_id', 'team-1']);
    expect(calls.some(([name, col]) => name === 'eq' && col === 'user_id')).toBe(false);
    expect(calls).toContainEqual(['gte', 'created_at', new Date(2026, 11, 1).toISOString()]);
    expect(calls).toContainEqual(['lte', 'created_at', new Date(2026, 11, 3, 23, 59, 59, 999).toISOString()]);

    // 400 (rental) + 150 (kept of a 200 payment refunded 50). Not the Exotiq charge, the deposit hold or the unpaid balance.
    expect(written).toContain('Rental income received: £550.00');
    expect(written).not.toContain('$');
    expect(written).not.toContain('Exotiq charge');
    expect(written).toContain('Security deposit');
    expect(written).toContain('Partly refunded');
    expect(written).toContain('£1,000.00');
    expect(written).not.toMatch(/>\s*(rental|completed|pending|security_deposit|partially_refunded)\s*</);
  });

  it('reads every page of a long history', async () => {
    const many = Array.from({ length: 1000 }, (_, i) => ({ ...paymentRows[0], id: `p${i}`, amount: 1 }));
    pages = [many, [{ ...paymentRows[0], id: 'last', amount: 5 }]];
    openDialog();
    fireEvent.click(screen.getByRole('radio', { name: /pdf/i }));
    fireEvent.click(screen.getByRole('button', { name: /^export$/i }));
    await waitFor(() => expect(written).not.toBe(''));
    expect(queries.length).toBe(2);
    expect(written).toContain('Rental income received: £1,005.00');
  });
});
