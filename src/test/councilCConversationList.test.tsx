import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ConversationList } from '@/components/messaging/ConversationList';
import type { Conversation } from '@/hooks/useTeamMessaging';

vi.mock('@/hooks/usePresence', () => ({ usePresence: () => ({ onlineUsers: new Set<string>() }) }));

const conversation = (over: Partial<Conversation>): Conversation => ({
  id: 'c1',
  name: null,
  description: null,
  type: 'direct',
  is_company_wide: false,
  avatar_url: null,
  created_by: 'u1',
  created_at: '2026-11-01T10:00:00Z',
  updated_at: '2026-11-01T10:00:00Z',
  other_user: { id: 'u2', name: 'Alex Example', avatar_url: null },
  ...over,
});

const renderList = (conversations: Conversation[]) =>
  render(
    <ConversationList
      conversations={conversations}
      activeConversation={null}
      onSelect={() => {}}
      onNewConversation={() => {}}
    />,
  );

// Council round 1, area C: every read conversation printed a loose "0" under its avatar.
describe('conversation list', () => {
  it('renders nothing for a conversation with no unread messages', () => {
    renderList([conversation({ unread_count: 0 })]);
    expect(screen.getByText('Alex Example')).toBeInTheDocument();
    expect(screen.queryByText('0')).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/unread/)).not.toBeInTheDocument();
  });

  it('shows the count when there are unread messages', () => {
    renderList([conversation({ unread_count: 3 })]);
    expect(screen.getByLabelText('3 unread')).toHaveTextContent('3');
  });

  it('names the new-conversation button and the search box', () => {
    renderList([conversation({})]);
    expect(screen.getByRole('button', { name: 'New conversation' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Search conversations' })).toBeInTheDocument();
  });
});
