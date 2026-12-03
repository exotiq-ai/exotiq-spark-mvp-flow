import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PaymentMethodsSection } from '@/components/settings/PaymentMethodsSection';
import { DataManagementSection } from '@/components/dashboard/settings/DataManagementSection';

// Council round 2, area C, as the operator sees Settings → Payments and Settings → Data.

type Invoke = (name: string) => Promise<{ data: unknown; error: unknown }>;

const state = vi.hoisted(() => ({
  team: {} as Record<string, unknown>,
  role: 'owner' as 'owner' | 'admin' | 'manager',
  invoke: (async () => ({ data: null, error: null })) as Invoke,
  toasts: [] as { title?: string; description?: string; variant?: string }[],
}));

vi.mock('@/contexts/TeamContext', () => ({
  useTeam: () => ({ currentTeam: state.team, refreshTeam: async () => {} }),
}));
vi.mock('@/hooks/useUserRole', () => ({
  useUserRole: () => ({
    role: state.role,
    isOwner: state.role === 'owner',
    isAdmin: state.role !== 'manager',
    isOwnerOrAdmin: state.role !== 'manager',
  }),
}));
vi.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: (t: { title?: string; description?: string; variant?: string }) => state.toasts.push(t) }),
}));
vi.mock('@/components/import/ImportWizard', () => ({ ImportWizard: () => null }));
vi.mock('@/components/dialogs/DeleteAllDataDialog', () => ({ DeleteAllDataDialog: () => null }));
vi.mock('@/integrations/supabase/client', () => {
  const from = () => {
    const query: Record<string, unknown> = {};
    query.select = () => query;
    query.eq = () => query;
    query.order = () => query;
    query.limit = async () => ({ data: [], error: null });
    query.update = () => ({ eq: async () => ({ error: null }) });
    return query;
  };
  return { supabase: { from, functions: { invoke: (name: string) => state.invoke(name) } } };
});

const connectedTeam = {
  id: 'team-1',
  stripe_account_id: 'acct_test',
  stripe_charges_enabled: true,
  stripe_payouts_enabled: true,
  stripe_onboarding_complete: true,
  settings: { accepted_payment_methods: ['cash', 'credit_card'] },
};

// A FunctionsHttpError as supabase-js gives it: the message is always the same, the reason is in the body.
const functionError = (body: unknown) => {
  const response = { json: async () => body, clone: () => ({ json: async () => body }) };
  return Object.assign(new Error('Edge Function returned a non-2xx status code'), { name: 'FunctionsHttpError', context: response });
};

beforeEach(() => {
  state.team = { ...connectedTeam };
  state.role = 'owner';
  state.toasts.length = 0;
  state.invoke = async () => ({ data: { status: 'active' }, error: null });
});

describe('Settings → Payments: status while Stripe is being asked', () => {
  it('shows the stored status as "Last recorded", in neutral, until Stripe answers', async () => {
    let answer: (value: { data: unknown; error: unknown }) => void = () => {};
    state.invoke = () => new Promise((resolve) => (answer = resolve));
    render(<PaymentMethodsSection />);

    expect(screen.getByText('Last recorded: Active')).toBeInTheDocument();
    expect(screen.getAllByText('Last recorded: Enabled')).toHaveLength(2);
    expect(screen.queryByText('Active')).toBeNull();
    expect(screen.queryByText('Enabled')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('Confirming with Stripe');

    answer({ data: { status: 'active' }, error: null });
    await waitFor(() => expect(screen.getByText('Active')).toBeInTheDocument());
    expect(screen.getAllByText('Enabled')).toHaveLength(2);
    expect(screen.queryByText(/Last recorded/)).toBeNull();
    expect(screen.queryByText(/Confirming with Stripe/)).toBeNull();
  });

  it('after a failed check: the note with Retry, and no green badge beside it', async () => {
    state.invoke = async () => ({ data: null, error: functionError({ error: 'stripe unavailable' }) });
    render(<PaymentMethodsSection />);

    const note = await screen.findByRole('alert');
    expect(note).toHaveTextContent("Couldn't confirm this with Stripe just now");
    expect(within(note).getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    expect(screen.getByText('Last recorded: Active')).toBeInTheDocument();
    expect(screen.getAllByText('Last recorded: Enabled')).toHaveLength(2);
    expect(screen.queryByText('Active')).toBeNull();
    expect(screen.queryByText('Live')).toBeNull();
  });

  it('a Retry that succeeds restores the confirmed state', async () => {
    let fail = true;
    state.invoke = async () =>
      fail ? { data: null, error: functionError({ error: 'stripe unavailable' }) } : { data: { status: 'active' }, error: null };
    render(<PaymentMethodsSection />);
    const note = await screen.findByRole('alert');
    fail = false;
    fireEvent.click(within(note).getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(screen.getByText('Active')).toBeInTheDocument());
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('Settings → Payments: connecting Stripe', () => {
  it('a failed start says what happened in plain words, never "Error" over the raw client message (Opus N12)', async () => {
    state.team = { id: 'team-1', settings: {} };
    state.invoke = async () => ({ data: null, error: functionError({ error: 'Your account cannot be set up yet.' }) });
    render(<PaymentMethodsSection />);
    fireEvent.click(screen.getByRole('button', { name: /Connect Stripe account/ }));
    await waitFor(() => expect(state.toasts.some((t) => t.variant === 'destructive')).toBe(true));
    const toast = state.toasts.find((t) => t.variant === 'destructive');
    expect(toast?.title).toBe("Couldn't open Stripe setup");
    expect(toast?.description).toBe('Your account cannot be set up yet.');
    expect(JSON.stringify(state.toasts)).not.toMatch(/non-2xx/);
  });
});

// Round 3 (Opus F15): the methods are switches, saved the moment they move, with a toast; no Save button.
describe('Settings → Payments: switches save on change', () => {
  it('saves a switched method at once and says so, with no Save button on the page', async () => {
    render(<PaymentMethodsSection />);
    await waitFor(() => expect(screen.getByText('Active')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /Save payment methods/ })).toBeNull();
    fireEvent.click(screen.getByRole('switch', { name: /Zelle/ }));
    await waitFor(() => expect(state.toasts.some((t) => t.title === 'Payment methods saved')).toBe(true));
    expect(screen.getByRole('switch', { name: /Zelle/ })).toBeChecked();
    expect(screen.queryByText('Unsaved changes')).toBeNull();
  });

  it('says what is true once connected, not "Connect your Stripe account" (Fable M9)', async () => {
    render(<PaymentMethodsSection />);
    await waitFor(() => expect(screen.getByText('Active')).toBeInTheDocument());
    expect(screen.queryByText(/Connect your Stripe account to accept/)).toBeNull();
    expect(screen.getByText(/run through your Stripe account/)).toBeInTheDocument();
  });
});

describe('Settings → Data: the danger zone is the owner\'s (Opus N8)', () => {
  const dataSection = () =>
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter>
          <DataManagementSection />
        </MemoryRouter>
      </QueryClientProvider>,
    );

  it('shows Delete all data to the team owner', () => {
    dataSection();
    expect(screen.getByRole('heading', { name: 'Danger zone' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Delete all data/ })).toBeInTheDocument();
  });

  it('does not offer it to anyone else: the backend would refuse them', () => {
    for (const role of ['admin', 'manager'] as const) {
      state.role = role;
      const view = dataSection();
      expect(screen.queryByRole('heading', { name: 'Danger zone' })).toBeNull();
      expect(screen.queryByRole('button', { name: /Delete all data/ })).toBeNull();
      expect(screen.getByRole('button', { name: /Import data/ })).toBeInTheDocument();
      view.unmount();
    }
  });
});

// Unsaved Settings drafts are kept per tab (sessionStorage): each test starts without one.
beforeEach(() => sessionStorage.clear());
