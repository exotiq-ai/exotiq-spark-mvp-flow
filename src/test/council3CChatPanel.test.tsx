import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { TeamMessaging } from '@/components/messaging/TeamMessaging';
import { ConversationList } from '@/components/messaging/ConversationList';
import type { Conversation } from '@/hooks/useTeamMessaging';

// Council round 2, area C: the chat panel is a dialog (Fable N17), says "Team chat" once (Opus N13), and a
// direct conversation always names the other person (Fable N19).

const state = vi.hoisted(() => ({ isMobile: false, conversations: [] as unknown[] }));

vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => state.isMobile }));
vi.mock('@/hooks/usePresence', () => ({ usePresence: () => ({ onlineUsers: new Set<string>() }) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/hooks/useTeamMessaging', () => ({
  useTeamMessaging: () => ({
    conversations: state.conversations,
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

const conversation = (over: Partial<Conversation>): Conversation => ({
  id: 'c1',
  name: null,
  description: null,
  type: 'direct',
  is_company_wide: false,
  avatar_url: null,
  created_by: 'me',
  created_at: '2026-11-01T10:00:00Z',
  updated_at: '2026-11-01T10:00:00Z',
  ...over,
});

beforeEach(() => {
  state.isMobile = false;
  state.conversations = [];
});

describe('chat panel', () => {
  it('is a named dialog, and takes focus when it opens', async () => {
    render(<TeamMessaging isOpen onClose={() => {}} />);
    const dialog = screen.getByRole('dialog', { name: 'Team chat' });
    await waitFor(() => expect(dialog).toHaveFocus());
  });

  it('is modal only while it fills the screen (a phone)', () => {
    const desktop = render(<TeamMessaging isOpen onClose={() => {}} />);
    expect(screen.getByRole('dialog', { name: 'Team chat' })).not.toHaveAttribute('aria-modal');
    desktop.unmount();

    state.isMobile = true;
    render(<TeamMessaging isOpen onClose={() => {}} />);
    expect(screen.getByRole('dialog', { name: 'Team chat' })).toHaveAttribute('aria-modal', 'true');
  });

  it('closes on Escape', () => {
    const onClose = vi.fn();
    render(<TeamMessaging isOpen onClose={onClose} />);
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Search conversations' }), { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('leaves Escape alone when something inside the panel already used it', () => {
    const onClose = vi.fn();
    render(<TeamMessaging isOpen onClose={onClose} />);
    const search = screen.getByRole('textbox', { name: 'Search conversations' });
    search.addEventListener('keydown', (event) => event.preventDefault());
    fireEvent.keyDown(search, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('says "Team chat" once: the empty pane only says what to do', () => {
    render(<TeamMessaging isOpen onClose={() => {}} />);
    expect(screen.getAllByText(/^team chat$/i)).toHaveLength(1);
    expect(screen.getByRole('heading', { name: 'Team chat' })).toBeInTheDocument();
    // One way to start a chat (round 4, Sonnet R4-2): the list's "New conversation" (+) button, named in words.
    expect(screen.queryByRole('button', { name: 'Start a conversation' })).toBeNull();
    expect(screen.getAllByRole('button', { name: 'New conversation' })).toHaveLength(1);
  });

  it('renders nothing while closed', () => {
    render(<TeamMessaging isOpen={false} onClose={() => {}} />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('conversation list: a direct conversation always names someone', () => {
  const list = (conversations: Conversation[]) =>
    render(
      <ConversationList conversations={conversations} activeConversation={null} onSelect={() => {}} onNewConversation={() => {}} />,
    );

  it('falls back to the other member\'s email when their profile has no name', () => {
    list([
      conversation({
        other_user: { id: 'u2', name: 'Unknown', avatar_url: null },
        members: [
          {
            id: 'm2',
            conversation_id: 'c1',
            user_id: 'u2',
            role: 'member',
            last_read_at: '2026-11-01T10:00:00Z',
            notifications_enabled: true,
            joined_at: '2026-11-01T10:00:00Z',
            user_email: 'alex@example.com',
          },
        ],
      }),
    ]);
    expect(screen.getByText('alex@example.com')).toBeInTheDocument();
    expect(screen.queryByText('Direct Message')).toBeNull();
    expect(screen.queryByText('Unknown')).toBeNull();
  });

  it('says "Former teammate" when the other member is gone', () => {
    list([conversation({ other_user: undefined, members: [] })]);
    expect(screen.getByText('Former teammate')).toBeInTheDocument();
    expect(screen.queryByText('Direct Message')).toBeNull();
  });
});
