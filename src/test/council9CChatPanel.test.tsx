import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { Conversation } from '@/hooks/useTeamMessaging';
import type { ThreadDraft } from '@/lib/teamChatDraft';

// Council round 8 → 9, area C, the panel: a half-written message survives Minimize and closing the panel
// (fable-C R8-4); the conversation list's unread counter is 12 px (its time, once "… ago", is the short stamp from round 10).

const state = vi.hoisted(() => ({ active: null as unknown }));

vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => false }));
vi.mock('@/hooks/usePresence', () => ({ usePresence: () => ({ onlineUsers: new Set<string>() }) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/hooks/useTeamMessaging', () => ({
  useTeamMessaging: () => ({
    conversations: [],
    activeConversation: state.active,
    setActiveConversation: () => {},
    messages: [],
    loading: false,
    messagesLoading: false,
    teamMembers: [],
    sendMessage: async () => true,
    createConversation: async () => null,
    addReaction: async () => {},
    uploadAttachment: async () => null,
  }),
}));
vi.mock('@/components/messaging/NewConversationDialog', () => ({ NewConversationDialog: () => null }));
// A stand-in thread: a composer that starts from the draft it is handed and reports each change.
vi.mock('@/components/messaging/MessageThread', () => ({
  MessageThread: ({ initialDraft, onDraftChange }: { initialDraft?: ThreadDraft; onDraftChange?: (d: ThreadDraft) => void }) => (
    <textarea
      aria-label="Message"
      defaultValue={initialDraft?.text ?? ''}
      onChange={(e) => onDraftChange?.({ text: e.target.value, attachments: [], replyTo: null })}
    />
  ),
}));

import { TeamMessaging } from '@/components/messaging/TeamMessaging';
import { ConversationList } from '@/components/messaging/ConversationList';

const conversation = (over: Partial<Conversation>): Conversation => ({
  id: 'c1',
  name: 'Lot crew',
  description: null,
  type: 'group',
  is_company_wide: false,
  avatar_url: null,
  created_by: 'me',
  created_at: '2026-11-01T10:00:00Z',
  updated_at: '2026-11-01T10:00:00Z',
  ...over,
});

beforeEach(() => {
  state.active = conversation({});
});

describe('a half-written message (fable-C R8-4)', () => {
  it('is handed back after Minimize and Expand', () => {
    const { rerender } = render(<TeamMessaging isOpen onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Half a thought' } });
    rerender(<TeamMessaging isOpen onClose={() => {}} isMinimized />);
    expect(screen.queryByLabelText('Message')).toBeNull();
    rerender(<TeamMessaging isOpen onClose={() => {}} />);
    expect((screen.getByLabelText('Message') as HTMLTextAreaElement).value).toBe('Half a thought');
  });

  it('is kept per conversation', () => {
    const { rerender } = render(<TeamMessaging isOpen onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'For the crew' } });
    state.active = conversation({ id: 'c2', name: 'Front desk' });
    rerender(<TeamMessaging isOpen onClose={() => {}} />);
    expect((screen.getByLabelText('Message') as HTMLTextAreaElement).value).toBe('');
    state.active = conversation({});
    rerender(<TeamMessaging isOpen onClose={() => {}} />);
    expect((screen.getByLabelText('Message') as HTMLTextAreaElement).value).toBe('For the crew');
  });
});

describe('the conversation list (taste)', () => {
  // Round 10 (fable-C R9-2): the time is now the short chat stamp ("20m"), with the full date in title and for
  // screen readers, so a teammate's name is not cut in the 280 px list.
  it('the unread counter is 12 px and the time is the short stamp', () => {
    const minutesAgo = new Date(Date.now() - 20 * 60_000).toISOString();
    render(
      <ConversationList
        conversations={[
          conversation({
            unread_count: 3,
            last_message: {
              id: 'm1', conversation_id: 'c1', sender_id: 'u2', content: 'Hi', message_type: 'text', reply_to: null,
              attachments: [], mentions: [], reactions: {}, is_edited: false, edited_at: null, is_pinned: false,
              created_at: minutesAgo,
            },
          }),
        ]}
        activeConversation={null}
        onSelect={() => {}}
        onNewConversation={() => {}}
      />,
    );
    const badge = screen.getByLabelText('3 unread');
    expect(badge.className).toContain('text-xs');
    expect(badge.className).not.toContain('text-[11px]');
    expect(screen.getByText('20m')).toBeInTheDocument();
    expect(screen.queryByText('20 minutes ago')).toBeNull();
  });
});
