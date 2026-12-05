import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DepositLedgerTab } from '@/components/margin/DepositLedgerTab';
import { RecurringTemplatesTab } from '@/components/margin/RecurringTemplatesTab';
import { PartnerStatementDrawer } from '@/components/margin/PartnerStatementDrawer';
import { MarginActionStrip } from '@/components/margin/MarginActionStrip';
import type { VehiclePartner } from '@/hooks/usePartners';

// Council round 5, area B (round-4 R4-1): Margin's smaller reads turned a failed request into an empty list
// ("No deposits tracked", "No recurring templates yet", a $0.00 statement) or silently dropped a count. A
// failed read is now an error with "Try again", the way the main Margin read already is.

vi.mock('@/hooks/use-mobile', () => ({ useIsDesktop: () => true, useIsMobile: () => false }));

const db = vi.hoisted(() => ({
  tables: {} as Record<string, unknown[]>,
  failing: new Set<string>(),
  calls: {} as Record<string, number>,
}));
vi.mock('@/integrations/supabase/client', () => {
  const chain = (table: string) => {
    db.calls[table] = (db.calls[table] ?? 0) + 1;
    const failed = db.failing.has(table);
    const rows = db.tables[table] ?? [];
    const result = failed
      ? { data: null, count: null, error: { message: 'permission denied for table', code: '42501' } }
      : { data: rows, count: rows.length, error: null };
    const query: Record<string, unknown> = {};
    for (const step of ['select', 'eq', 'in', 'order', 'lte', 'gte', 'neq', 'is', 'limit']) query[step] = () => query;
    query.then = (resolve: (value: typeof result) => unknown) => Promise.resolve(result).then(resolve);
    return query;
  };
  return { supabase: { from: (table: string) => chain(table) } };
});
vi.mock('@/contexts/TeamContext', () => ({ useTeam: () => ({ currentTeam: { id: 'team-1', name: 'Test team' } }) }));
const period = vi.hoisted(() => ({ start: new Date('2026-12-01T00:00:00Z'), end: new Date('2026-12-31T00:00:00Z') }));
vi.mock('@/components/margin/MarginFiltersContext', () => ({ useMarginFilters: () => period }));
vi.mock('@/components/margin/RecurringTemplateDialog', () => ({ RecurringTemplateDialog: () => null }));
vi.mock('@/components/margin/useMarginData', () => ({
  useMarginData: () => ({ pendingPayouts: [] }),
  sumPendingPayouts: () => 0,
}));

beforeEach(() => {
  db.tables = {};
  db.failing = new Set();
  db.calls = {};
});

describe('Margin reads that fail are errors, not empty lists', () => {
  it('Deposits: shows the error and a retry, never "No deposits tracked"', async () => {
    db.failing.add('deposit_ledger');
    render(<DepositLedgerTab />);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Deposits could not load');
    expect(screen.queryByText(/No deposits tracked/)).not.toBeInTheDocument();
    expect(alert.textContent).not.toContain('[object Object]');

    db.failing.clear();
    fireEvent.click(screen.getByRole('button', { name: /Try again/ }));
    await screen.findByText('No deposits tracked in this period.');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('Recurring templates: an error with a retry, not an invitation to create a duplicate', async () => {
    db.failing.add('recurring_expense_templates');
    render(<RecurringTemplatesTab />);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Recurring expenses could not load');
    expect(screen.queryByText(/No recurring templates yet/)).not.toBeInTheDocument();

    db.failing.clear();
    fireEvent.click(screen.getByRole('button', { name: /Try again/ }));
    await screen.findByText(/No recurring templates yet/);
  });

  it('Partner statement: an error instead of $0.00 totals and "No payouts yet"', async () => {
    db.failing.add('partner_payouts');
    const partner = { id: 'p-1', name: 'Test partner' } as VehiclePartner;
    render(<PartnerStatementDrawer partner={partner} open onOpenChange={() => undefined} />);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The statement could not load');
    expect(screen.queryByText('No payouts yet for this partner.')).not.toBeInTheDocument();
    expect(screen.queryByText('Lifetime paid')).not.toBeInTheDocument();
  });

  it('Attention strip: says what it could not check instead of dropping the count', async () => {
    db.failing.add('vehicle_expenses');
    render(<MarginActionStrip onNavigate={() => undefined} />);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('could not be checked');
    const before = db.calls.vehicle_expenses;
    db.failing.clear();
    fireEvent.click(screen.getByRole('button', { name: /Try again/ }));
    await waitFor(() => expect(db.calls.vehicle_expenses).toBe(before + 1));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });

  it('Attention strip: nothing drawn when every check ran and there is nothing to do', async () => {
    const { container } = render(<MarginActionStrip onNavigate={() => undefined} />);
    await waitFor(() => expect(db.calls.payments).toBe(1));
    expect(container).toBeEmptyDOMElement();
  });
});
