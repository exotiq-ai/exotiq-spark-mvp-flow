import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { RoleAuditLogSection } from '@/components/dashboard/RoleAuditLogSection';
import { TeamActivityDashboard } from '@/components/dashboard/TeamActivityDashboard';

// Council round 2, area C, as the operator sees Team Hub.

const data = vi.hoisted(() => ({
  auditRows: [] as Record<string, unknown>[],
  profiles: [] as { id: string; full_name: string | null; email: string }[],
  activities: [] as Record<string, unknown>[],
}));

vi.mock('@/contexts/TeamContext', () => ({ useTeam: () => ({ currentTeam: { id: 'team-1', name: 'Example Rentals' } }) }));
vi.mock('@/hooks/useTeamActivity', () => ({
  useTeamActivity: () => ({ activities: data.activities, loading: false, error: null, refresh: async () => {} }),
}));
vi.mock('@/integrations/supabase/client', () => {
  const from = (table: string) => {
    const result = async () => ({ data: table === 'role_audit_log' ? data.auditRows : data.profiles, error: null });
    const query: Record<string, unknown> = {};
    query.select = () => query;
    query.eq = () => query;
    query.order = () => query;
    query.limit = result;
    query.in = result;
    return query;
  };
  return { supabase: { from } };
});

const auditRow = (over: Record<string, unknown>) => ({
  id: 'row',
  user_id: 'owner',
  changed_by: 'owner',
  action: 'user_invited',
  old_role: null,
  new_role: 'manager',
  old_permissions: null,
  new_permissions: [],
  metadata: {},
  created_at: '2026-11-12T12:08:00Z',
  ...over,
});

describe('Audit Log', () => {
  beforeEach(() => {
    data.profiles = [
      { id: 'owner', full_name: 'Olive Owner', email: 'olive@example.com' },
      { id: 'sam', full_name: 'Sam Sample', email: 'sam@example.com' },
    ];
  });

  it('names the person invited, not the inviter the row is stored against (N1)', async () => {
    data.auditRows = [auditRow({ id: 'a', metadata: { invited_email: 'new.hire@example.com' } })];
    render(<RoleAuditLogSection />);
    const row = (await screen.findByText('new.hire@example.com')).closest('li') as HTMLElement;
    expect(row).toHaveTextContent('Invited new.hire@example.com as Manager');
    expect(row).not.toHaveTextContent('Invited Olive Owner');
    expect(within(row).getByText(/^by Olive Owner/)).toBeInTheDocument();
  });

  it('does not repeat the verb on the second line, and a join reads "invited by" (N5 / N7)', async () => {
    data.auditRows = [
      auditRow({ id: 'j', user_id: 'sam', action: 'invitation_accepted', metadata: { email: 'sam@example.com' } }),
      auditRow({ id: 'd', user_id: 'sam', action: 'user_deactivated', new_role: null, created_at: '2026-11-10T09:00:00Z' }),
    ];
    render(<RoleAuditLogSection />);
    const join = (await screen.findByText(/joined the team/)).closest('li') as HTMLElement;
    expect(within(join).getByText(/^invited by Olive Owner/)).toBeInTheDocument();
    expect(join).not.toHaveTextContent('Joined the team · by');
    const deactivated = screen.getByText(/Deactivated/).closest('li') as HTMLElement;
    expect(within(deactivated).getByText(/^by Olive Owner/)).toBeInTheDocument();
    expect(deactivated).not.toHaveTextContent('Deactivated · by');
  });

  it('shows one row for a join that was logged twice in the same minute (N7)', async () => {
    data.auditRows = [
      auditRow({ id: 'j1', user_id: 'sam', action: 'invitation_claimed_by_email', created_at: '2026-11-12T12:08:40Z' }),
      auditRow({ id: 'j2', user_id: 'sam', action: 'invitation_accepted_existing_user', created_at: '2026-11-12T12:08:05Z' }),
    ];
    render(<RoleAuditLogSection />);
    await screen.findByText(/joined the team/);
    expect(screen.getAllByText(/joined the team/)).toHaveLength(1);
  });

  it('writes the time as "MMM d, yyyy · h:mm a" (N6)', async () => {
    data.auditRows = [auditRow({ id: 'a', metadata: { invited_email: 'new.hire@example.com' } })];
    render(<RoleAuditLogSection />);
    await screen.findByText('new.hire@example.com');
    const stamps = screen.getAllByText(/\w{3} \d{1,2}, 2026 · \d{1,2}:\d{2} [AP]M/);
    expect(stamps.length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(/ at \d{1,2}:\d{2}/);
  });
});

describe('Team activity', () => {
  const activity = (over: Record<string, unknown>) => ({
    id: 'a1',
    user_id: 'owner',
    activity_type: 'marketplace_booking_created',
    entity_type: 'booking',
    entity_id: 'booking-1',
    metadata: { booking_ref: 'BK-1042' },
    created_at: '2026-01-05T10:00:00Z',
    user_name: 'Olive Owner',
    user_avatar: null,
    ...over,
  });
  const feed = () =>
    render(
      <MemoryRouter>
        <TeamActivityDashboard />
      </MemoryRouter>,
    );

  beforeEach(() => {
    data.activities = [activity({})];
  });

  it('offers every filter as a chip, none behind a sideways scroll (N8, Opus N3)', () => {
    feed();
    const group = screen.getByRole('group', { name: 'Filter activity' });
    expect(group.className).toContain('flex-wrap');
    expect(group.className).not.toContain('overflow-x-auto');
    const chips = within(group).getAllByRole('button');
    expect(chips.map((chip) => chip.textContent)).toEqual(['All', 'Logins', 'Bookings', 'Payments', 'Team']);
    expect(chips[0]).toHaveAttribute('aria-pressed', 'true');
  });

  it('links the booking reference to the booking (Sonnet N8)', () => {
    feed();
    expect(screen.getByRole('link', { name: 'Booking BK-1042' })).toHaveAttribute(
      'href',
      '/dashboard/bookings?bookingId=booking-1',
    );
  });

  it('shows the date for an old row, with the full time in the title (N6)', () => {
    feed();
    const stamps = Array.from(document.querySelectorAll('time'));
    expect(stamps.length).toBe(2);
    for (const stamp of stamps) {
      expect(stamp.textContent).toContain('Jan 5, 2026');
      expect(stamp.getAttribute('title')).toMatch(/^Jan 5, 2026 · \d{1,2}:\d{2} [AP]M$/);
    }
  });

  it('shows initials when the person has no photo (Sonnet N8)', () => {
    // A teammate's own action: a booking-site request has no person at all (round 3, Opus M1).
    data.activities = [activity({ activity_type: 'booking_created' })];
    feed();
    expect(screen.getByText('OO')).toBeInTheDocument();
  });

  it('says a filter only looked at the latest 100 events when the list is full (N18)', () => {
    data.activities = Array.from({ length: 100 }, (_, i) => activity({ id: `a${i}` }));
    feed();
    fireEvent.click(screen.getByRole('button', { name: 'Logins' }));
    expect(screen.getByText('No logins in the latest 100 events')).toBeInTheDocument();
  });

  it('keeps the plain empty state when the whole history is loaded', () => {
    feed();
    fireEvent.click(screen.getByRole('button', { name: 'Logins' }));
    expect(screen.getByText('No logins to show')).toBeInTheDocument();
  });
});
