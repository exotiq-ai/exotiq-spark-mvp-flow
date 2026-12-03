import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Conversation, TeamMessage } from '@/hooks/useTeamMessaging';
import { followsNewest, isNearBottom } from '@/lib/teamChatThread';

// Council round 7 → 8, area C: a failed send keeps the message (fable-C R7-2), a new message does not pull the
// operator away from older ones (fable-C R7-5), and a failed search says so (opus-C R7-1, fable-C R7-4).

const state = vi.hoisted(() => ({
  search: {
    searchResults: [] as unknown[],
    isSearching: false,
    searchQuery: '',
    searchError: null as string | null,
  },
  retries: 0,
}));

vi.mock('sonner', () => ({ toast: Object.assign(() => {}, { error: () => {}, success: () => {}, info: () => {} }) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me', email: 'me@example.com' } }) }));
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
    ...state.search,
    searchMessages: () => {},
    retrySearch: () => {
      state.retries += 1;
    },
    clearSearch: () => {},
  }),
}));
vi.mock('@/hooks/useMessageActions', () => ({
  useMessageActions: () => ({ editMessage: async () => true, deleteMessage: async () => true, isEditing: false, isDeleting: false }),
}));
vi.mock('@/hooks/useTeamGroups', () => ({ useTeamGroups: () => ({ groups: [] }) }));
vi.mock('@/hooks/useUserRole', () => ({ useUserRole: () => ({ role: 'owner' }) }));

import { MessageThread } from '@/components/messaging/MessageThread';
import { MessageSearchBar } from '@/components/messaging/MessageSearchBar';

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

const message = (id: string, sender: string, minute: number): TeamMessage => ({
  id,
  conversation_id: 'g',
  sender_id: sender,
  content: `Message ${id}`,
  message_type: 'text',
  reply_to: null,
  attachments: [],
  mentions: [],
  reactions: {},
  is_edited: false,
  edited_at: null,
  is_pinned: false,
  created_at: `2026-11-20T10:${String(minute).padStart(2, '0')}:00Z`,
  sender_name: sender === 'me' ? 'Me Example' : 'Sam Example',
});

const base = [message('m1', 'u2', 1), message('m2', 'me', 2)];
const props = (over: Partial<Parameters<typeof MessageThread>[0]> = {}): Parameters<typeof MessageThread>[0] => ({
  conversation: group,
  messages: base,
  onSendMessage: () => {},
  onReaction: () => {},
  onUploadAttachment: async () => null,
  teamMembers: [],
  ...over,
});

beforeEach(() => {
  state.search = { searchResults: [], isSearching: false, searchQuery: '', searchError: null };
  state.retries = 0;
  Element.prototype.scrollIntoView = vi.fn();
});

describe('a send that fails (fable-C R7-2)', () => {
  it('keeps the text in the composer and says it was not sent; a send that works clears it', async () => {
    const onSendMessage = vi.fn(async () => false);
    const { rerender } = render(<MessageThread {...props({ onSendMessage })} />);
    const box = screen.getByLabelText('Message') as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: 'Car 12 is ready' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Not sent');
    expect(onSendMessage).toHaveBeenCalledWith('Car 12 is ready', [], [], undefined);
    expect(box.value).toBe('Car 12 is ready');

    // typing again clears the notice; a send that works clears the composer
    const ok = vi.fn(async () => true);
    rerender(<MessageThread {...props({ onSendMessage: ok })} />);
    fireEvent.change(box, { target: { value: 'Car 12 is ready now' } });
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
    await waitFor(() => expect(box.value).toBe(''));
    expect(ok).toHaveBeenCalledWith('Car 12 is ready now', [], [], undefined);
  });
});

describe('a new message while reading older ones (fable-C R7-5)', () => {
  const viewportOf = (container: HTMLElement) =>
    (container.querySelector('[data-radix-scroll-area-viewport]') as HTMLElement | null) ?? (container as HTMLElement);
  const sized = (el: HTMLElement, scrollHeight: number) => {
    Object.defineProperty(el, 'scrollHeight', { configurable: true, get: () => scrollHeight });
    Object.defineProperty(el, 'clientHeight', { configurable: true, get: () => 400 });
  };

  it('stays where the operator is reading and offers "New messages"; at the newest it follows', () => {
    const { container, rerender } = render(<MessageThread {...props()} />);
    const el = viewportOf(container);
    sized(el, 2000);
    // scrolled up to older messages
    el.scrollTop = 200;
    fireEvent.scroll(el);

    rerender(<MessageThread {...props({ messages: [...base, message('m3', 'u2', 3)] })} />);
    expect(el.scrollTop).toBe(200);
    const jump = screen.getByRole('button', { name: 'New messages' });
    // 40 px on touch widths, compact from lg
    expect(jump.className).toContain('h-10');
    expect(jump.className).toContain('lg:h-8');

    fireEvent.click(jump);
    expect(el.scrollTop).toBe(2000);
    expect(screen.queryByRole('button', { name: 'New messages' })).toBeNull();

    // at the newest message, the next one is followed
    sized(el, 2400);
    el.scrollTop = 2000;
    fireEvent.scroll(el);
    rerender(<MessageThread {...props({ messages: [...base, message('m3', 'u2', 3), message('m4', 'u2', 4)] })} />);
    expect(el.scrollTop).toBe(2400);
    expect(screen.queryByRole('button', { name: 'New messages' })).toBeNull();
  });

  it('the operator\'s own message is always followed', () => {
    const { container, rerender } = render(<MessageThread {...props()} />);
    const el = viewportOf(container);
    sized(el, 2000);
    el.scrollTop = 0;
    fireEvent.scroll(el);
    rerender(<MessageThread {...props({ messages: [...base, message('m3', 'me', 3)] })} />);
    expect(el.scrollTop).toBe(2000);
  });

  it('the rule', () => {
    expect(isNearBottom({ scrollHeight: 1000, scrollTop: 560, clientHeight: 400 })).toBe(true);
    expect(isNearBottom({ scrollHeight: 1000, scrollTop: 400, clientHeight: 400 })).toBe(false);
    expect(followsNewest({ firstShow: false, nearBottom: false, newestIsOwn: false })).toBe(false);
    expect(followsNewest({ firstShow: true, nearBottom: false, newestIsOwn: false })).toBe(true);
    expect(followsNewest({ firstShow: false, nearBottom: false, newestIsOwn: true })).toBe(true);
  });
});

describe('a failed search (opus-C R7-1, fable-C R7-4)', () => {
  it('the thread says it could not search, with Retry, never "No messages found"', () => {
    state.search = { searchResults: [], isSearching: false, searchQuery: 'tyre', searchError: 'Failed to fetch' };
    render(<MessageThread {...props()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Search messages' }));
    expect(screen.getAllByText("Couldn't search messages").length).toBeGreaterThan(0);
    expect(screen.queryByText('No messages found')).toBeNull();
    fireEvent.click(screen.getAllByRole('button', { name: 'Retry' })[0]);
    expect(state.retries).toBe(1);
  });

  it('the search box\'s result list does the same', () => {
    const onRetry = vi.fn();
    const { rerender } = render(
      <MessageSearchBar searchQuery="" searchResults={[]} isSearching={false} onSearch={() => {}} onClear={() => {}} onResultClick={() => {}} />,
    );
    fireEvent.change(screen.getByLabelText('Search messages'), { target: { value: 'tyre' } });
    act(() => {
      fireEvent.submit(screen.getByLabelText('Search messages').closest('form')!);
    });
    rerender(
      <MessageSearchBar searchQuery="tyre" searchResults={[]} isSearching={false} searchError="Failed to fetch" onRetry={onRetry} onSearch={() => {}} onClear={() => {}} onResultClick={() => {}} />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't search messages");
    expect(screen.getByRole('alert')).toHaveTextContent('Failed to fetch');
    expect(screen.queryByText(/No messages found/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalled();

    // a search that worked and found nothing still says so
    rerender(
      <MessageSearchBar searchQuery="tyre" searchResults={[]} isSearching={false} onSearch={() => {}} onClear={() => {}} onResultClick={() => {}} />,
    );
    expect(screen.getByText(/No messages found/)).toBeInTheDocument();
  });
});
