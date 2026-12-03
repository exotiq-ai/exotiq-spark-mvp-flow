import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { RoleAuditLogSection } from '@/components/dashboard/RoleAuditLogSection';
import { TeamActivityDashboard } from '@/components/dashboard/TeamActivityDashboard';
import { TeamMessaging } from '@/components/messaging/TeamMessaging';
import { activityLabel, activitySystemText } from '@/lib/teamHubLabels';
import { describeActivity } from '@/lib/dashboardActivity';

// Council round 3, area C: Team Hub and the chat panel.

const data = vi.hoisted(() => ({
  auditRows: [] as Record<string, unknown>[],
  profiles: [] as { id: string; full_name: string | null; email: string }[],
  activities: [] as Record<string, unknown>[],
  isMobile: false,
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
vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => data.isMobile }));
vi.mock('@/hooks/usePresence', () => ({ usePresence: () => ({ onlineUsers: new Set<string>() }) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/hooks/useTeamMessaging', () => ({
  useTeamMessaging: () => ({
    conversations: [],
    activeConversation: null,
    setActiveConversation: () => {},
    messages: [],
    loading: false,
    messagesLoading: false,
    teamMembers: [],
    sendMessage: async () => {},
    createConversation: async () => null,
    addReaction: async () => {},
    uploadAttachment: async () => null,
  }),
}));
vi.mock('@/components/messaging/NewConversationDialog', () => ({ NewConversationDialog: () => null }));
vi.mock('@/components/messaging/MessageThread', () => ({ MessageThread: () => null }));

beforeEach(() => {
  data.isMobile = false;
  data.activities = [];
  data.auditRows = [];
  data.profiles = [{ id: 'owner', full_name: 'Olive Owner', email: 'olive@example.com' }];
});

describe('Team activity: a booking request from the booking site (Opus M1)', () => {
  it('has one name, the one Home uses', () => {
    const home = describeActivity({ activity_type: 'marketplace_booking_created' });
    expect(home.actor).toBeNull();
    expect(activityLabel('marketplace_booking_created')).toBe(home.text);
    expect(activitySystemText('booking_created')).toBeNull();
  });

  it('is not credited to the owner it is filed under', () => {
    data.activities = [
      {
        id: 'a1',
        user_id: 'owner',
        activity_type: 'marketplace_booking_created',
        entity_type: 'booking',
        entity_id: 'b1',
        metadata: { booking_ref: 'BK-0001' },
        created_at: '2026-11-10T10:00:00Z',
        user_name: 'Olive Owner',
      },
      {
        id: 'a2',
        user_id: 'owner',
        activity_type: 'booking_created',
        entity_type: 'booking',
        entity_id: 'b2',
        metadata: {},
        created_at: '2026-11-10T09:00:00Z',
        user_name: 'Olive Owner',
      },
    ];
    render(
      <MemoryRouter>
        <TeamActivityDashboard />
      </MemoryRouter>,
    );
    const request = screen.getByText('New booking request from your booking site').closest('li') as HTMLElement;
    expect(request).not.toHaveTextContent('Olive Owner');
    const own = screen.getByText('Created booking').closest('li') as HTMLElement;
    expect(own).toHaveTextContent('Olive Owner');
  });
});

describe('Audit Log on a phone (Opus M5)', () => {
  it('keeps the timestamp in one piece', async () => {
    data.auditRows = [
      {
        id: 'r',
        user_id: 'owner',
        changed_by: 'owner',
        action: 'user_deactivated',
        old_role: null,
        new_role: null,
        old_permissions: null,
        new_permissions: [],
        metadata: {},
        created_at: '2026-11-12T12:08:00Z',
      },
    ];
    render(<RoleAuditLogSection />);
    const row = (await screen.findByText(/Deactivated/)).closest('li') as HTMLElement;
    const stamps = Array.from(row.querySelectorAll('.whitespace-nowrap'));
    expect(stamps.some((el) => /\d{4}/.test(el.textContent ?? ''))).toBe(true);
  });
});

describe('chat panel on a phone (Fable M2)', () => {
  it('offers no Minimize while it fills the screen: Close is the way back', () => {
    data.isMobile = true;
    render(<TeamMessaging isOpen onClose={() => {}} />);
    expect(screen.queryByRole('button', { name: 'Minimize team chat' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Close team chat' })).toBeInTheDocument();
  });

  it('a minimised bar sits above the bottom bar below md, and at the corner from md up', () => {
    data.isMobile = true;
    render(<TeamMessaging isOpen onClose={() => {}} isMinimized />);
    const panel = screen.getByRole('dialog', { name: 'Team chat' });
    expect(panel.className).toContain('bottom-[calc(6rem+env(safe-area-inset-bottom))]');
    expect(panel.className).toContain('md:bottom-4');
    expect(panel.className).not.toMatch(/(^|\s)bottom-4(\s|$)/);
  });

  it('still offers Minimize on a wider screen', () => {
    render(<TeamMessaging isOpen onClose={() => {}} />);
    expect(screen.getByRole('button', { name: 'Minimize team chat' })).toBeInTheDocument();
  });
});
