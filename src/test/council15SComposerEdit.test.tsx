import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { Conversation, TeamMessage } from '@/hooks/useTeamMessaging';

// Council round 15, implementer S (opus-C R14-2): editing a message turned the composer amber, with a white check
// on amber at about 2.1:1 and an amber edge fainter than the normal one. Amber is a status colour; editing is not
// a warning. The blue "Editing message" line and the "Save edit" name mark the state; the field and the button
// look as they do when writing a new message.

vi.mock('sonner', () => ({ toast: Object.assign(() => {}, { error: () => {}, success: () => {}, info: () => {} }) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me', email: 'me@example.test' } }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
vi.mock('@/hooks/usePresence', () => ({
  usePresence: () => ({ setTyping: () => {}, getTypingUsers: () => [], onlineUsers: new Set<string>() }),
}));
vi.mock('@/hooks/useReadReceipts', () => ({ useReadReceipts: () => ({ getReaders: () => [], markAsRead: () => {} }) }));
vi.mock('@/hooks/usePinnedMessages', () => ({
  usePinnedMessages: () => ({ pinnedMessages: [], pinMessage: async () => true, unpinMessage: async () => true }),
}));
vi.mock('@/hooks/useMessageSearch', () => ({
  useMessageSearch: () => ({
    searchResults: [],
    isSearching: false,
    searchQuery: '',
    searchError: null,
    searchMessages: () => {},
    retrySearch: () => {},
    clearSearch: () => {},
  }),
}));
vi.mock('@/hooks/useMessageActions', () => ({
  useMessageActions: () => ({ editMessage: async () => true, deleteMessage: async () => true, isEditing: false, isDeleting: false }),
}));
vi.mock('@/hooks/useTeamGroups', () => ({ useTeamGroups: () => ({ groups: [] }) }));
vi.mock('@/hooks/useUserRole', () => ({ useUserRole: () => ({ role: 'owner' }) }));

import { MessageThread } from '@/components/messaging/MessageThread';

const group: Conversation = {
  id: 'g',
  name: 'Lot crew',
  description: null,
  type: 'group',
  is_company_wide: false,
  avatar_url: null,
  created_by: 'me',
  created_at: '2026-11-01T00:00:00Z',
  updated_at: '2026-11-01T00:00:00Z',
  members: [],
};

const mine: TeamMessage = {
  id: 'm1',
  conversation_id: 'g',
  sender_id: 'me',
  content: 'Car 12 is ready',
  message_type: 'text',
  reply_to: null,
  attachments: [],
  mentions: [],
  reactions: {},
  is_edited: false,
  edited_at: null,
  is_pinned: false,
  created_at: '2026-11-20T10:01:00Z',
  sender_name: 'Me Example',
};

const classes = (el: Element) => el.className.split(/\s+/);

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

describe('editing a message keeps the composer in its own colours (opus-C R14-2)', () => {
  it('no amber on the field or the Save edit button; the blue line says what is happening', async () => {
    render(
      <MessageThread
        conversation={group}
        messages={[mine]}
        onSendMessage={() => {}}
        onReaction={() => {}}
        onUploadAttachment={async () => null}
        teamMembers={[]}
      />,
    );
    const sendClasses = classes(screen.getByRole('button', { name: 'Send message' }));
    const fieldClasses = classes(screen.getByRole('textbox', { name: 'Message' }));

    fireEvent.keyDown(screen.getByRole('button', { name: /^Message actions/ }), { key: 'Enter' });
    fireEvent.click(within(await screen.findByRole('menu')).getByRole('menuitem', { name: /Edit message/ }));
    const field = await screen.findByRole('textbox', { name: 'Edit your message' });
    const save = screen.getByRole('button', { name: 'Save edit' });

    for (const el of [field, save]) {
      expect(el.className).not.toMatch(/(?:^|\s)(?:hover:|focus-visible:)?(?:bg|border|ring)-warning/);
    }
    // Same look as the composer at rest: the default button, the shared field.
    expect(classes(save)).toEqual(sendClasses);
    expect(classes(field)).toEqual(fieldClasses);
    expect(screen.getByText('Editing message').className).toContain('text-primary-text');
  });
});
