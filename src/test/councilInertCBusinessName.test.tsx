import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { BusinessProfileSection } from '@/components/dashboard/settings/BusinessProfileSection';

// Council round 1, owner decision: Settings → Business is the one place the company name is edited. Other code
// still reads the owner's profiles.company_name (daily brief, dashboard welcome, role-change email), so every
// save here keeps that copy equal to the business name, renamed or not.

const calls = vi.hoisted(() => ({
  renames: [] as unknown[],
  profileUpdates: [] as { values: Record<string, unknown>; id: unknown }[],
  teamUpdates: [] as Record<string, unknown>[],
  team: { id: 'team-1', name: 'Example Rentals', owner_id: 'owner-1' },
}));

vi.mock('@/contexts/TeamContext', () => ({
  useTeam: () => ({ currentTeam: calls.team, refreshTeam: async () => {} }),
}));
vi.mock('@/hooks/useUserRole', () => ({ useUserRole: () => ({ isOwner: true, isAdmin: true }) }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: async (name: string, args: unknown) => {
      calls.renames.push({ name, args });
      return { error: null };
    },
    from: (table: string) => ({
      update: (values: Record<string, unknown>) => ({
        eq: async (_column: string, id: unknown) => {
          if (table === 'profiles') calls.profileUpdates.push({ values, id });
          else calls.teamUpdates.push(values);
          return { error: null };
        },
      }),
    }),
  },
}));

const business = () =>
  render(
    <MemoryRouter>
      <BusinessProfileSection />
    </MemoryRouter>,
  );
const save = () => fireEvent.click(screen.getByRole('button', { name: /Save business profile/ }));

describe('Settings → Business: the company name has one home', () => {
  beforeEach(() => {
    calls.renames.length = 0;
    calls.profileUpdates.length = 0;
    calls.teamUpdates.length = 0;
  });

  it('a save without a rename still aligns the owner profile copy of the name', async () => {
    business();
    expect(screen.getByLabelText('Business name')).toHaveValue('Example Rentals');
    // Save is offered only while something changed (round 3): change something other than the name.
    fireEvent.change(screen.getByLabelText('Support phone'), { target: { value: '+1 555 010 1234' } });
    save();
    await waitFor(() => expect(calls.teamUpdates).toHaveLength(1));
    expect(calls.renames).toEqual([]);
    expect(calls.profileUpdates).toEqual([{ values: { company_name: 'Example Rentals' }, id: 'owner-1' }]);
  });

  it('a rename renames the team and writes the same name to the owner profile', async () => {
    business();
    fireEvent.change(screen.getByLabelText('Business name'), { target: { value: '  Example Exotics ' } });
    save();
    await waitFor(() => expect(calls.teamUpdates).toHaveLength(1));
    expect(calls.renames).toEqual([
      { name: 'rename_team', args: { _team_id: 'team-1', _new_name: 'Example Exotics' } },
    ]);
    expect(calls.profileUpdates).toEqual([{ values: { company_name: 'Example Exotics' }, id: 'owner-1' }]);
  });
});

// Council round 2: Business is one long form with one Save. It says when there is something to save, offers a
// second Save at the top while there is (Fable F27), asks for choices instead of codes (Fable F48), is not
// titled with the name of its own field (Opus N10), holds the team logo (Fable N14) and has no "has moved"
// section (Fable N15).
describe('Settings → Business: the form', () => {
  beforeEach(() => {
    calls.renames.length = 0;
    calls.profileUpdates.length = 0;
    calls.teamUpdates.length = 0;
    Element.prototype.hasPointerCapture = () => false;
    Element.prototype.scrollIntoView = () => {};
  });

  // Round 3 (Fable F27, Opus M8, Sonnet M1): one save bar, in view wherever the operator is in the form, and
  // only while something changed; no bordered box holding a button, no second Save at the top.
  it('shows the save bar, with "Unsaved changes", only once something changed; Discard puts the form back', async () => {
    business();
    expect(screen.queryByText('Unsaved changes')).toBeNull();
    expect(screen.queryByRole('button', { name: /Save business profile/ })).toBeNull();

    fireEvent.change(screen.getByLabelText('Support phone'), { target: { value: '+1 555 010 1234' } });
    const bar = screen.getByRole('region', { name: 'Unsaved changes' });
    expect(bar.className).toContain('fixed');
    // One visible "Unsaved changes" (in the bar); the other copy is the always-mounted screen-reader announcement.
    expect(screen.getAllByText('Unsaved changes').filter((el) => !el.classList.contains('sr-only'))).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(screen.getByLabelText('Support phone')).toHaveValue('');
    expect(screen.queryByRole('region', { name: 'Unsaved changes' })).toBeNull();

    fireEvent.change(screen.getByLabelText('Support phone'), { target: { value: '+1 555 010 1234' } });
    save();
    await waitFor(() => expect(calls.teamUpdates).toHaveLength(1));
    expect(calls.teamUpdates[0]).toMatchObject({ support_phone: '+1 555 010 1234' });
  });

  it('asks for currency and number format as choices, and saves valid codes', async () => {
    business();
    const currency = screen.getByRole('combobox', { name: 'Currency' });
    expect(currency).toHaveTextContent('US Dollar (USD)');
    expect(screen.getByRole('combobox', { name: 'Number and date format' })).toHaveTextContent('United States');
    expect(screen.queryByLabelText('Currency code')).toBeNull();

    fireEvent.keyDown(currency, { key: 'ArrowDown' });
    fireEvent.keyDown(await screen.findByRole('option', { name: 'British Pound (GBP)' }), { key: 'Enter' });
    save();
    await waitFor(() => expect(calls.teamUpdates).toHaveLength(1));
    expect(calls.teamUpdates[0]).toMatchObject({ currency: 'GBP', locale: 'en-US' });
  });

  it('is headed "Name and logo", holds the team logo, and has no "has moved" section', () => {
    business();
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(headings[0]).toBe('Name and logo');
    expect(headings).not.toContain('Business name');
    expect(headings).not.toContain('Default deposit has moved');
    expect(screen.getByText('Company logo')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Fleet → Pricing' })).toHaveAttribute('href', '/dashboard/fleet?tab=pricing');
  });
});

// Unsaved Settings drafts are kept per tab (sessionStorage): each test starts without one.
beforeEach(() => sessionStorage.clear());
