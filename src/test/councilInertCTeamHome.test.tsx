import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { Link, MemoryRouter } from 'react-router-dom';
import { TeamHub } from '@/components/dashboard/TeamHub';
import { SettingsLayout } from '@/components/dashboard/settings/SettingsLayout';

// Council round 1, owner decisions: a control nothing reads is hidden until it is real, and each thing has one
// home. Rendered here: Team Hub without its Settings tab (every control on it was saved and read nowhere, or
// belonged elsewhere), and Settings → Team as a pointer to Team Hub instead of a second copy of it.

const role = vi.hoisted(() => ({ isAdmin: true }));
vi.mock('@/hooks/useUserRole', () => ({
  useUserRole: () => ({ isAdmin: role.isAdmin, isOwner: role.isAdmin, role: role.isAdmin ? 'owner' : 'operator' }),
}));
vi.mock('@/hooks/use-mobile', () => ({
  useBreakpoint: () => ({ isMobile: false, isTablet: false, isDesktop: true, breakpoint: 'desktop' }),
}));

// Tab and section bodies are not under test: each is a marker.
vi.mock('@/components/dashboard/TeamActivityDashboard', () => ({ TeamActivityDashboard: () => <div>body:activity</div> }));
vi.mock('@/components/dashboard/TeamDirectorySection', () => ({ TeamDirectorySection: () => <div>body:directory</div> }));
vi.mock('@/components/dashboard/TeamGroupsPanel', () => ({ TeamGroupsPanel: () => <div>body:groups</div> }));
vi.mock('@/components/dashboard/TeamInvitationsSection', () => ({
  TeamInvitationsSection: () => <div>body:invitations</div>,
}));
vi.mock('@/components/dashboard/RoleAuditLogSection', () => ({ RoleAuditLogSection: () => <div>body:audit</div> }));
vi.mock('@/components/dialogs/InviteUserDialog', () => ({ InviteUserDialog: () => null }));

// My Account carries the link an owner or admin gets next to the business name.
vi.mock('@/components/dashboard/settings/MyAccountSection', () => ({
  MyAccountSection: () => (
    <div>
      body:account <Link to="/dashboard/settings?tab=business">Change in Settings → Business</Link>
    </div>
  ),
}));
vi.mock('@/components/dashboard/settings/LocationsSection', () => ({ LocationsSection: () => null }));
vi.mock('@/components/dashboard/settings/NotificationSettingsSection', () => ({
  NotificationSettingsSection: () => null,
}));
vi.mock('@/components/dashboard/settings/SubscriptionSection', () => ({ SubscriptionSection: () => null }));
vi.mock('@/components/dashboard/settings/IntegrationsSection', () => ({ IntegrationsSection: () => null }));
vi.mock('@/components/dashboard/settings/DataManagementSection', () => ({ DataManagementSection: () => null }));
vi.mock('@/components/settings/PaymentMethodsSection', () => ({ PaymentMethodsSection: () => null }));
vi.mock('@/components/dashboard/settings/LegalSection', () => ({ LegalSection: () => null }));
vi.mock('@/components/dashboard/settings/BusinessProfileSection', () => ({
  BusinessProfileSection: () => <div>body:business</div>,
}));
vi.mock('@/components/dashboard/settings/MarketplaceSection', () => ({ MarketplaceSection: () => null }));

const tabLabels = () => screen.getAllByRole('tab').map((tab) => tab.textContent?.trim());

describe('Team Hub', () => {
  beforeEach(() => {
    role.isAdmin = true;
  });

  it('has no Settings tab: nothing on it was read by anything', () => {
    render(<TeamHub />);
    expect(tabLabels()).toEqual(['Activity', 'Directory', 'Groups', 'Invitations', 'Audit log']);
    expect(screen.queryByText('Company Information')).toBeNull();
    expect(screen.queryByText('Require two-factor authentication')).toBeNull();
    expect(screen.queryByText('Team Notifications')).toBeNull();
    expect(screen.queryByText('Session timeout')).toBeNull();
    expect(screen.queryByText('Timezone')).toBeNull();
  });

  it('keeps the tabs a non-admin had', () => {
    role.isAdmin = false;
    render(<TeamHub />);
    expect(tabLabels()).toEqual(['Activity', 'Directory', 'Groups']);
  });

  it('always carries its own page title as the page heading', () => {
    render(<TeamHub />);
    expect(screen.getByRole('heading', { level: 1, name: 'Team Hub' })).toBeInTheDocument();
  });
});

describe('Settings → Team', () => {
  beforeEach(() => {
    role.isAdmin = true;
  });

  const settingsAt = (search: string) =>
    render(
      <MemoryRouter initialEntries={[`/dashboard/settings${search}`]}>
        <SettingsLayout />
      </MemoryRouter>,
    );

  it('?tab=team shows a short section that points to Team Hub', () => {
    settingsAt('?tab=team');
    expect(screen.getByRole('heading', { name: 'Team' })).toBeInTheDocument();
    expect(
      screen.getByText('Members, invitations, groups and the audit log live in Team Hub.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open Team Hub' })).toHaveAttribute('href', '/dashboard/team-hub');
  });

  it('does not draw a second Team Hub inside Settings', () => {
    settingsAt('?tab=team');
    expect(screen.queryByRole('tab')).toBeNull();
    expect(screen.queryByText('body:activity')).toBeNull();
    expect(screen.queryByRole('button', { name: /Invite member/ })).toBeNull();
    // One page heading: Settings.
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['Settings']);
  });

  it('is offered to every role, like Team Hub itself', () => {
    role.isAdmin = false;
    settingsAt('?tab=team');
    expect(screen.getByRole('link', { name: 'Open Team Hub' })).toBeInTheDocument();
  });

  it('other sections still open from their address', () => {
    settingsAt('?tab=account');
    expect(screen.getByText(/body:account/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Open Team Hub' })).toBeNull();
  });

  it('the business-name link in My Account opens Settings → Business', async () => {
    settingsAt('?tab=account');
    // The link asks the unsaved-changes question first (round 4, Fable R4-1), so it goes on the next tick.
    fireEvent.click(screen.getByRole('link', { name: 'Change in Settings → Business' }));
    expect(await screen.findByText('body:business')).toBeInTheDocument();
    expect(screen.queryByText(/body:account/)).toBeNull();
  });
});
