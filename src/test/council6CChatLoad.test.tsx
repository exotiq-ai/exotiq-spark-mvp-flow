import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { useTeamMessaging, type Conversation, type TeamMessage } from '@/hooks/useTeamMessaging';

// Council round 5 → 6, area C: opening a conversation loads its history (opus-C R5-1/R5-2/R5-3, fable-C R5-1).

type Call = { method: string; args: unknown[] };
type Query = { table: string; calls: Call[] };

const db = vi.hoisted(() => ({
  queries: [] as { table: string; calls: { method: string; args: unknown[] }[] }[],
  // conversation id → messages, newest first (as the database returns them for a descending order)
  threads: {} as Record<string, Record<string, unknown>[]>,
  threadError: null as null | Record<string, unknown>,
  // conversation ids whose thread read waits until released
  held: new Map<string, () => void>(),
  realtime: [] as (() => void)[],
}));

vi.mock('sonner', () => ({ toast: Object.assign(() => {}, { error: () => {}, success: () => {} }) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me', email: 'me@example.com' } }) }));
vi.mock('@/contexts/TeamContext', () => ({ useTeam: () => ({ currentTeam: { id: 'team-1' } }) }));

vi.mock('@/integrations/supabase/client', () => {
  const answer = async (q: Query): Promise<{ data: unknown; error: unknown }> => {
    const has = (m: string) => q.calls.some((c) => c.method === m);
    const eqArg = (col: string) => q.calls.find((c) => c.method === 'eq' && c.args[0] === col)?.args[1];
    if (q.table === 'team_messages' && eqArg('conversation_id')) {
      const id = String(eqArg('conversation_id'));
      const hold = new Promise<void>((resolve) => {
        if (db.held.has(id)) db.held.set(id, resolve);
        else resolve();
      });
      await hold;
      if (db.threadError) return { data: null, error: db.threadError };
      return { data: db.threads[id] ?? [], error: null };
    }
    if (q.table === 'team_messages') {
      // the list's recent-message window: one unread message in each conversation
      return {
        data: [
          { id: 'r-a', conversation_id: 'a', sender_id: 'u2', content: 'Hello', created_at: '2026-11-20T10:00:00Z' },
          { id: 'r-b', conversation_id: 'b', sender_id: 'u2', content: 'Hi', created_at: '2026-11-19T10:00:00Z' },
        ],
        error: null,
      };
    }
    if (q.table === 'conversation_members' && has('update')) return { data: null, error: null };
    if (q.table === 'conversation_members' && has('in')) {
      return {
        data: ['a', 'b'].map((cid) => ({ id: `m-${cid}`, conversation_id: cid, user_id: 'me', role: 'member', last_read_at: '2026-11-01T00:00:00Z' })),
        error: null,
      };
    }
    if (q.table === 'conversation_members') return { data: [{ conversation_id: 'a' }, { conversation_id: 'b' }], error: null };
    if (q.table === 'team_conversations' && has('in')) return { data: [conv('a'), conv('b')], error: null };
    if (q.table === 'team_conversations') return { data: [], error: null };
    if (q.table === 'profiles') return { data: [{ id: 'u2', full_name: 'Sam Example', avatar_url: null }], error: null };
    return { data: [], error: null };
  };

  const from = (table: string) => {
    const q: Query = { table, calls: [] };
    db.queries.push(q);
    const chain: Record<string, unknown> = {};
    for (const method of ['select', 'eq', 'in', 'order', 'limit', 'update', 'insert', 'single']) {
      chain[method] = (...args: unknown[]) => {
        q.calls.push({ method, args });
        return chain;
      };
    }
    chain.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => answer(q).then(resolve, reject);
    return chain;
  };

  const channel = () => {
    const ch: Record<string, unknown> = {};
    ch.on = (_e: unknown, _f: unknown, cb: () => void) => {
      db.realtime.push(cb);
      return ch;
    };
    ch.subscribe = () => ch;
    return ch;
  };

  return { supabase: { from, channel, removeChannel: () => {}, functions: { invoke: async () => ({}) } } };
});

function conv(id: string): Conversation {
  return {
    id,
    name: `Chat ${id}`,
    description: null,
    type: 'group',
    is_company_wide: false,
    avatar_url: null,
    created_by: 'me',
    created_at: '2026-11-01T00:00:00Z',
    updated_at: '2026-11-01T00:00:00Z',
  };
}

const msg = (id: string, conversationId: string, minute: number) => ({
  id,
  conversation_id: conversationId,
  sender_id: 'u2',
  content: `Message ${id}`,
  message_type: 'text',
  attachments: [],
  mentions: [],
  reactions: {},
  created_at: `2026-11-20T10:${String(minute).padStart(2, '0')}:00Z`,
});

const threadReads = (id: string) =>
  db.queries.filter((q) => q.table === 'team_messages' && q.calls.some((c) => c.method === 'eq' && c.args[1] === id));

beforeEach(() => {
  db.queries = [];
  db.threads = {
    a: [msg('a3', 'a', 3), msg('a2', 'a', 2), msg('a1', 'a', 1)],
    b: [msg('b1', 'b', 1)],
  };
  db.threadError = null;
  db.held = new Map();
  db.realtime = [];
});

describe('opening a conversation', () => {
  it('loads its history when it is opened, not only when a new message arrives', async () => {
    const { result } = renderHook(() => useTeamMessaging());
    await waitFor(() => expect(result.current.conversations).toHaveLength(2));

    act(() => result.current.setActiveConversation(result.current.conversations.find((c) => c.id === 'a')!));
    await waitFor(() => expect(result.current.messages.map((m) => m.id)).toEqual(['a1', 'a2', 'a3']));
    expect(threadReads('a')).toHaveLength(1);
    expect(result.current.messagesError).toBeNull();
  });

  it('asks for the newest 100 and shows them oldest first', async () => {
    const { result } = renderHook(() => useTeamMessaging());
    await waitFor(() => expect(result.current.conversations).toHaveLength(2));
    act(() => result.current.setActiveConversation(conv('a')));
    await waitFor(() => expect(result.current.messages).toHaveLength(3));

    const read = threadReads('a')[0];
    expect(read.calls).toContainEqual({ method: 'order', args: ['created_at', { ascending: false }] });
    expect(read.calls).toContainEqual({ method: 'limit', args: [100] });
    expect(result.current.messages[0].id).toBe('a1');
  });

  it("never shows the other chat's messages after a switch: the thread clears and loads", async () => {
    const { result } = renderHook(() => useTeamMessaging());
    await waitFor(() => expect(result.current.conversations).toHaveLength(2));
    act(() => result.current.setActiveConversation(conv('a')));
    await waitFor(() => expect(result.current.messages).toHaveLength(3));

    const placeholder = () => {};
    db.held.set('b', placeholder);
    act(() => result.current.setActiveConversation(conv('b')));
    expect(result.current.messages).toEqual([]);
    expect(result.current.messagesLoading).toBe(true);

    await waitFor(() => expect(db.held.get('b')).not.toBe(placeholder));
    await act(async () => {
      db.held.get('b')?.();
    });
    await waitFor(() => expect(result.current.messages.map((m) => m.id)).toEqual(['b1']));
    expect(result.current.messagesLoading).toBe(false);
  });

  it('marks the conversation read and clears its unread count', async () => {
    const { result } = renderHook(() => useTeamMessaging());
    await waitFor(() => expect(result.current.conversations.find((c) => c.id === 'a')?.unread_count).toBe(1));
    act(() => result.current.setActiveConversation(conv('a')));
    await waitFor(() => expect(result.current.conversations.find((c) => c.id === 'a')?.unread_count).toBe(0));
    expect(result.current.conversations.find((c) => c.id === 'b')?.unread_count).toBe(1);
    const update = db.queries.find((q) => q.table === 'conversation_members' && q.calls.some((c) => c.method === 'update'));
    expect(update?.calls).toContainEqual({ method: 'eq', args: ['conversation_id', 'a'] });
  });

  it('clears the unread count in every other copy of the hook too (the header badge)', async () => {
    const panel = renderHook(() => useTeamMessaging());
    const header = renderHook(() => useTeamMessaging());
    await waitFor(() => expect(header.result.current.conversations.find((c) => c.id === 'a')?.unread_count).toBe(1));
    await waitFor(() => expect(panel.result.current.conversations).toHaveLength(2));
    act(() => panel.result.current.setActiveConversation(conv('a')));
    await waitFor(() => expect(header.result.current.conversations.find((c) => c.id === 'a')?.unread_count).toBe(0));
  });

  it('a failed load is an error with a retry, never an empty conversation', async () => {
    db.threadError = { message: 'permission denied for table team_messages', code: '42501' };
    const { result } = renderHook(() => useTeamMessaging());
    await waitFor(() => expect(result.current.conversations).toHaveLength(2));
    act(() => result.current.setActiveConversation(conv('a')));
    await waitFor(() => expect(result.current.messagesError).toBe('permission denied for table team_messages'));
    expect(result.current.messagesError).not.toContain('[object Object]');
    expect(result.current.messages).toEqual([]);

    db.threadError = null;
    await act(async () => {
      await result.current.retryMessages();
    });
    expect(result.current.messagesError).toBeNull();
    expect(result.current.messages).toHaveLength(3);
  });

  it('keeps the realtime refresh, without blanking the thread', async () => {
    const { result } = renderHook(() => useTeamMessaging());
    await waitFor(() => expect(result.current.conversations).toHaveLength(2));
    act(() => result.current.setActiveConversation(conv('a')));
    await waitFor(() => expect(result.current.messages).toHaveLength(3));

    db.threads.a = [msg('a4', 'a', 4), ...db.threads.a];
    const placeholder = () => {};
    db.held.set('a', placeholder);
    act(() => db.realtime[db.realtime.length - 1]());
    expect(result.current.messages).toHaveLength(3);
    expect(result.current.messagesLoading).toBe(false);
    await waitFor(() => expect(db.held.get('a')).not.toBe(placeholder));
    await act(async () => {
      db.held.get('a')?.();
    });
    await waitFor(() => expect(result.current.messages.map((m) => m.id)).toEqual(['a1', 'a2', 'a3', 'a4']));
  });
});

// The thread itself: what it says while empty, on error, and in the composer.
vi.mock('@/hooks/usePresence', () => ({
  usePresence: () => ({ setTyping: () => {}, getTypingUsers: () => [], onlineUsers: new Set<string>() }),
}));
vi.mock('@/hooks/useReadReceipts', () => ({ useReadReceipts: () => ({ getReaders: () => [], markAsRead: () => {} }) }));
vi.mock('@/hooks/usePinnedMessages', () => ({
  usePinnedMessages: () => ({ pinnedMessages: [], pinMessage: async () => {}, unpinMessage: async () => {} }),
}));
vi.mock('@/hooks/useMessageSearch', () => ({
  useMessageSearch: () => ({ searchResults: [], isSearching: false, searchQuery: '', searchMessages: () => {}, clearSearch: () => {} }),
}));
vi.mock('@/hooks/useMessageActions', () => ({
  useMessageActions: () => ({ editMessage: async () => {}, deleteMessage: async () => {}, isEditing: false, isDeleting: false }),
}));
vi.mock('@/hooks/useTeamGroups', () => ({ useTeamGroups: () => ({ groups: [] }) }));
vi.mock('@/hooks/useUserRole', () => ({ useUserRole: () => ({ role: 'owner' }) }));

import { MessageThread } from '@/components/messaging/MessageThread';

const direct: Conversation = {
  ...conv('d'),
  type: 'direct',
  name: null,
  other_user: { id: 'u2', name: 'Test Tester', avatar_url: null },
};

const renderThread = (over: Partial<Parameters<typeof MessageThread>[0]> = {}) =>
  render(
    <MessageThread
      conversation={direct}
      messages={[] as TeamMessage[]}
      onSendMessage={() => {}}
      onReaction={() => {}}
      onUploadAttachment={async () => null}
      teamMembers={[]}
      {...over}
    />,
  );

describe('the thread', () => {
  it('says a failed load plainly, with Retry, instead of "No messages yet"', () => {
    const onRetry = vi.fn();
    renderThread({ error: 'permission denied', onRetry });
    expect(screen.getByText("Couldn't load messages")).toBeInTheDocument();
    expect(screen.getByText('permission denied')).toBeInTheDocument();
    expect(screen.queryByText('No messages yet')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalled();
  });

  it('uses the house empty state, with no exclamation mark', () => {
    renderThread();
    expect(screen.getByRole('heading', { name: 'No messages yet' })).toBeInTheDocument();
    expect(screen.getByText('Write the first one below.')).toBeInTheDocument();
    expect(screen.queryByText('Start the conversation!')).toBeNull();
  });

  it('has a placeholder short enough for one line in the phone composer', () => {
    renderThread();
    const field = screen.getByRole('textbox', { name: 'Message' });
    expect(field.getAttribute('placeholder')).toBe('Message — @ to mention');
    expect((field.getAttribute('placeholder') ?? '').length).toBeLessThanOrEqual(24);
  });

  it('shows the same two initials in the header as the conversation list', () => {
    renderThread();
    expect(screen.getByText('TT')).toBeInTheDocument();
  });
});
