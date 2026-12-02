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
