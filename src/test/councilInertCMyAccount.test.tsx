import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { MyAccountSection } from '@/components/dashboard/settings/MyAccountSection';

// Council round 1, owner decisions, as the signed-in person sees them in Settings → My Account:
// the business name is shown, not edited (its one home is Settings → Business), and the session timeout lives
// here because it is read per person (src/hooks/useSessionHealth.ts), in the row and key it always used.

const state = vi.hoisted(() => ({
  role: 'owner' as 'owner' | 'admin' | 'manager' | 'operator' | 'viewer' | null,
  teamName: 'Example Rentals' as string | null,
  storedTeamSettings: null as Record<string, unknown> | null,
  profileUpdates: [] as Record<string, unknown>[],
  settingsUpserts: [] as { category: string; settings: Record<string, unknown> }[],
  // One object for the whole run, as the real contexts give: effects depend on its identity.
  user: { id: 'u1', email: 'alex@example.com' },
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: state.user, signOut: () => {} }),
}));
vi.mock('@/contexts/TeamContext', () => ({
  useTeam: () => ({ currentTeam: state.teamName === null ? null : { id: 'team-1', name: state.teamName } }),
}));
vi.mock('@/hooks/useUserRole', () => ({
  useUserRole: () => ({
    role: state.role,
    isOwner: state.role === 'owner',
    isAdmin: state.role === 'owner' || state.role === 'admin',
  }),
}));
vi.mock('@/components/dashboard/settings/AvatarUpload', () => ({ AvatarUpload: () => null }));
vi.mock('@/components/shared/CompanyLogoUpload', () => ({ CompanyLogoUpload: () => null }));
vi.mock('@/integrations/supabase/client', () => {
  const profile = {
    full_name: 'Alex Example',
    phone: null,
    avatar_url: null,
    handle: 'alex',
    handle_changed_at: null,
    // An older, different name typed into My Account: it must not be what the page shows.
    company_name: 'Old Typed Name',
  };
  const from = (table: string) => {
    const query: Record<string, unknown> = {};
    query.select = () => query;
    query.eq = () => query;
    query.single = async () => ({ data: table === 'profiles' ? profile : null, error: null });
    query.maybeSingle = async () => ({
      data: table === 'user_settings' && state.storedTeamSettings ? { settings: state.storedTeamSettings } : null,
      error: null,
    });
    query.update = (values: Record<string, unknown>) => {
      state.profileUpdates.push(values);
      return { eq: async () => ({ error: null }) };
    };
    query.upsert = async (row: { category: string; settings: Record<string, unknown> }) => {
      state.settingsUpserts.push(row);
      return { error: null };
    };
    return query;
  };
  return { supabase: { from, auth: { updateUser: vi.fn() } } };
});

const account = () =>
  render(
    <MemoryRouter>
      <MyAccountSection />
    </MemoryRouter>,
  );

beforeEach(() => {
  state.role = 'owner';
  state.teamName = 'Example Rentals';
  state.storedTeamSettings = null;
  state.profileUpdates.length = 0;
  state.settingsUpserts.length = 0;
  // Radix Select needs these in jsdom.
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.scrollIntoView = () => {};
});

describe('My Account: business name', () => {
  it('shows the team business name, with no field to type a different one', async () => {
    account();
    await waitFor(() => expect(screen.getByLabelText('Full Name')).toHaveValue('Alex Example'));
    expect(screen.getByLabelText('Business name')).toHaveValue('Example Rentals');
    expect(screen.getByLabelText('Business name')).toBeDisabled();
    expect(screen.queryByLabelText('Company Name')).toBeNull();
    expect(screen.queryByDisplayValue('Old Typed Name')).toBeNull();
  });

  it('links an owner or admin to the one place it is changed', () => {
    for (const role of ['owner', 'admin'] as const) {
      state.role = role;
      const view = account();
      expect(screen.getByRole('link', { name: 'Change in Settings → Business' })).toHaveAttribute(
        'href',
        '/dashboard/settings?tab=business',
      );
      view.unmount();
    }
  });

  it('shows other roles the name and no link', () => {
    for (const role of ['manager', 'operator', 'viewer', null] as const) {
      state.role = role;
      const view = account();
      expect(screen.getByLabelText('Business name')).toHaveValue('Example Rentals');
      expect(screen.queryByRole('link', { name: /Settings → Business/ })).toBeNull();
      view.unmount();
    }
  });

  it('saving the profile no longer writes a company name', async () => {
    account();
    await waitFor(() => expect(screen.getByLabelText('Full Name')).toHaveValue('Alex Example'));
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/ }));
    await waitFor(() => expect(state.profileUpdates).toHaveLength(1));
    expect(state.profileUpdates[0]).toMatchObject({ full_name: 'Alex Example' });
    expect(state.profileUpdates[0]).not.toHaveProperty('company_name');
  });
});

describe('My Account: session timeout', () => {
  it('says whose sign-in it applies to, and shows the 1 hour the app starts from when none is saved', async () => {
    account();
    const select = await screen.findByRole('combobox', { name: 'Session timeout' });
    await waitFor(() => expect(select).toBeEnabled());
    expect(select).toHaveTextContent('1 hour');
    expect(screen.getByText(/Applies to your own sign-in/)).toBeInTheDocument();
  });

  it('shows the value saved earlier from Team Hub', async () => {
    state.storedTeamSettings = { sessionTimeout: '30', companyName: 'Typed In Team Hub', requireTwoFactor: true };
    account();
    const select = await screen.findByRole('combobox', { name: 'Session timeout' });
    await waitFor(() => expect(select).toHaveTextContent('30 minutes'));
  });

  it('saves a new choice to the same row and key, keeping what else is stored there', async () => {
    state.storedTeamSettings = { sessionTimeout: '30', companyName: 'Typed In Team Hub', requireTwoFactor: true };
    account();
    const select = await screen.findByRole('combobox', { name: 'Session timeout' });
    await waitFor(() => expect(select).toHaveTextContent('30 minutes'));

    fireEvent.keyDown(select, { key: 'ArrowDown' });
    fireEvent.keyDown(await screen.findByRole('option', { name: '2 hours' }), { key: 'Enter' });

    await waitFor(() => expect(state.settingsUpserts).toHaveLength(1));
    expect(state.settingsUpserts[0]).toMatchObject({
      user_id: 'u1',
      category: 'team',
      settings: { sessionTimeout: '120', companyName: 'Typed In Team Hub', requireTwoFactor: true },
    });
  });
});
