import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { TeamActivityDashboard } from '@/components/dashboard/TeamActivityDashboard';
import { SettingsSurface } from '@/components/dashboard/settings/SettingsSection';
import { ConversationList } from '@/components/messaging/ConversationList';

// Council round 4, area C: Team Hub, Legal and the chat list.

const data = vi.hoisted(() => ({ activities: [] as Record<string, unknown>[] }));
vi.mock('@/hooks/useTeamActivity', () => ({
  useTeamActivity: () => ({ activities: data.activities, loading: false, error: null, refresh: async () => {} }),
}));

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/hooks/usePresence', () => ({ usePresence: () => ({ onlineUsers: new Set<string>() }) }));

const source = (path: string) => readFileSync(resolve(__dirname, '..', path), 'utf8');

describe('Team activity', () => {
  const feed = () =>
    render(
      <MemoryRouter>
        <TeamActivityDashboard />
      </MemoryRouter>,
    );

  it('has no Refresh beside a feed that updates as it happens (opus-C R4-4)', () => {
    feed();
    expect(screen.getByText(/Updates as it happens/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Refresh/ })).toBeNull();
  });

  it("marks a booking-site request with the same globe mark as Home's activity list (opus-C R4-5)", () => {
    data.activities = [
      {
        id: 'a1',
        user_id: 'owner',
        activity_type: 'marketplace_booking_created',
        entity_type: 'booking',
        entity_id: 'b1',
        metadata: {},
        created_at: '2026-11-10T10:00:00Z',
      },
    ];
    feed();
    const row = screen.getByText('New booking request from your booking site').closest('li') as HTMLElement;
    expect(row.querySelector('svg.lucide-globe')).not.toBeNull();
    data.activities = [];
  });
});

describe('Directory and Audit log open with one rule (opus-C R4-2, fable-C R4-5)', () => {
  it('a surface under a tab bar draws no top rule of its own', () => {
    const view = render(<SettingsSurface underTabs>rows</SettingsSurface>);
    const surface = view.container.firstElementChild as HTMLElement;
    expect(surface.className).toContain('border-b');
    expect(surface.className).not.toContain('border-y');
  });

  it('both lists are drawn that way', () => {
    for (const file of ['components/dashboard/TeamDirectorySection.tsx', 'components/dashboard/RoleAuditLogSection.tsx']) {
      const src = source(file);
      expect(src).not.toMatch(/<SettingsSurface className=/);
      expect(src).toMatch(/<SettingsSurface underTabs/);
    }
  });
});

describe('Legal on a phone (opus-C R4-3, fable-C R4-4)', () => {
  const src = source('components/dashboard/settings/LegalSection.tsx');

  it('keeps the status at the right of every row: the row never wraps, the title column shrinks', () => {
    expect(src).toContain('<li key={t} className="flex items-center justify-between gap-3 py-3">');
    expect(src).toContain('<div className="min-w-0 flex-1">');
    expect(src).not.toMatch(/flex flex-wrap items-center justify-between/);
  });

  it('keeps the link mark with the title: an inline link, not a block-wide flex box', () => {
    expect(src).toMatch(/className="link-hit text-sm font-medium text-primary-text/);
    expect(src).toMatch(/ExternalLink className="ml-1 inline-block/);
  });
});

describe('inline action links use the shared touch area (fable-C R4-8)', () => {
  it('in every in-sentence or stand-alone text link of the area', () => {
    for (const file of [
      'components/dashboard/settings/BusinessProfileSection.tsx',
      'components/dashboard/settings/MyAccountSection.tsx',
      'components/dashboard/settings/NotificationSettingsSection.tsx',
      'components/dashboard/settings/LegalSection.tsx',
      'components/dashboard/TeamActivityDashboard.tsx',
    ]) {
      const src = source(file);
      expect(src, file).toContain('link-hit');
      expect(src, file).not.toMatch(/py-3 text-primary-text[^"]*lg:py-0/);
    }
  });
});

describe('avatar images carry alt text (fable-C R4-11)', () => {
  it('every AvatarImage in chat and groups has alt', () => {
    for (const file of [
      'components/messaging/MessageThread.tsx',
      'components/messaging/NewConversationDialog.tsx',
      'components/messaging/MentionPicker.tsx',
      'components/messaging/MentionConfirmDialog.tsx',
      'components/messaging/ReadReceipts.tsx',
      'components/dashboard/TeamGroupsPanel.tsx',
    ]) {
      const tags = source(file).match(/<AvatarImage[^>]*\/>/g) ?? [];
      expect(tags.length, file).toBeGreaterThan(0);
      for (const tag of tags) expect(tag, file).toContain('alt=');
    }
  });
});

describe('the chat list offers one way to start a chat (sonnet-C R4-2)', () => {
  it('empty: says to use the + button, with no second start button', () => {
    render(<ConversationList conversations={[]} activeConversation={null} onSelect={() => {}} onNewConversation={() => {}} />);
    expect(screen.getByText('No conversations yet')).toBeInTheDocument();
    expect(screen.getByText(/the \+ button above/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Start a conversation' })).toBeNull();
    expect(screen.getAllByRole('button', { name: 'New conversation' })).toHaveLength(1);
  });
});
