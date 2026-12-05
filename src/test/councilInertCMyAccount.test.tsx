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
    await waitFor(() => expect(screen.getByLabelText('Full name')).toHaveValue('Alex Example'));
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
    await waitFor(() => expect(screen.getByLabelText('Full name')).toHaveValue('Alex Example'));
    // Save is offered only once something changed (round 4, Opus R4-1).
    fireEvent.change(screen.getByLabelText('Phone number'), { target: { value: '+1 555 010 2000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save changes/ }));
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

// Council round 2 (Fable N14, N2 / Opus F3): the company logo is the team's and lives in Settings → Business;
// the setup wizard is offered only to the roles that can change what it writes.
describe('My Account: what is the team\'s is not here', () => {
  it('has no company branding section', async () => {
    account();
    await waitFor(() => expect(screen.getByLabelText('Full name')).toHaveValue('Alex Example'));
    expect(screen.queryByRole('heading', { name: /Company branding/i })).toBeNull();
  });

  it('offers Edit Setup to an owner or admin only', () => {
    for (const role of ['owner', 'admin'] as const) {
      state.role = role;
      const view = account();
      expect(screen.getByRole('button', { name: 'Edit setup' })).toBeInTheDocument();
      view.unmount();
    }
    for (const role of ['manager', 'operator', 'viewer'] as const) {
      state.role = role;
      const view = account();
      expect(screen.queryByRole('button', { name: 'Edit setup' })).toBeNull();
      expect(screen.getByRole('button', { name: 'Restart tour' })).toBeInTheDocument();
      view.unmount();
    }
  });
});

// Council round 2 (Fable N4 / Opus N2 / Sonnet N1, N16): the profile form at tablet width, and one Save placement.
describe('My Account: profile form', () => {
  it('stacks the photo above the fields until there is room for both', async () => {
    account();
    await waitFor(() => expect(screen.getByLabelText('Full name')).toHaveValue('Alex Example'));
    const grid = screen.getByLabelText('Full name').closest('.grid') as HTMLElement;
    expect(grid.className).not.toMatch(/\bmd:grid-cols-2\b/);
    const block = grid.parentElement?.parentElement as HTMLElement;
    expect(block.className).toContain('flex-col');
    expect(block.className).not.toMatch(/\bmd:flex-row\b/);
  });

  it('says "Unsaved changes" beside Save only while the form differs from what is stored', async () => {
    account();
    await waitFor(() => expect(screen.getByLabelText('Full name')).toHaveValue('Alex Example'));
    expect(screen.queryByText('Unsaved changes')).toBeNull();
    expect(screen.queryByRole('button', { name: /Save changes/ })).toBeNull();
    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Alex Q. Example' } });
    expect(screen.getAllByText('Unsaved changes').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: /Save changes/ }));
    await waitFor(() => expect(screen.queryByText('Unsaved changes')).toBeNull());
    expect(screen.queryByRole('button', { name: /Save changes/ })).toBeNull();
  });
});

// Unsaved Settings drafts are kept per tab (sessionStorage): each test starts without one.
beforeEach(() => sessionStorage.clear());

// Council round 4 (Sonnet R4-1, Opus R4-1): typed forms show their action only while there is something to do.
describe('My Account: one save model', () => {
  it('shows no Save and no Update password until something is typed', async () => {
    account();
    await waitFor(() => expect(screen.getByLabelText('Full name')).toHaveValue('Alex Example'));
    expect(screen.queryByRole('button', { name: /Save changes/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Update password' })).toBeNull();
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'a-new-pass' } });
    expect(screen.getByRole('button', { name: 'Update password' })).toBeInTheDocument();
  });

  it('Discard puts the profile back', async () => {
    account();
    await waitFor(() => expect(screen.getByLabelText('Full name')).toHaveValue('Alex Example'));
    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Alex Q. Example' } });
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(screen.getByLabelText('Full name')).toHaveValue('Alex Example');
    expect(screen.queryByRole('button', { name: /Save changes/ })).toBeNull();
  });
});
