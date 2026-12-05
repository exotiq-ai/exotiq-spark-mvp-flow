import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { useTeamMessaging, MESSAGE_PAGE, type Conversation } from '@/hooks/useTeamMessaging';
import {
  escapeLikePattern,
  escapeRegExp,
  highlightSegments,
  mergeNewestPage,
  missingReplyParents,
  prependOlderPage,
} from '@/lib/teamChatThread';

// Council round 6 → 7, area C: the chat list stays live, replies show their parent, a new direct chat has its
// person's name, older messages can be loaded, and a failed list load says so (fable-C R6-1, R6-3, R6-4, R6-5,
// R6-7, R6-12).

type Call = { method: string; args: unknown[] };
type Query = { table: string; calls: Call[] };
type Row = Record<string, unknown>;

const db = vi.hoisted(() => ({
  queries: [] as { table: string; calls: { method: string; args: unknown[] }[] }[],
  // conversation id → messages, newest first
  threads: {} as Record<string, Record<string, unknown>[]>,
  // the list's recent-message window (newest first)
  recent: [] as Record<string, unknown>[],
  lastReadAt: '2026-11-01T00:00:00Z',
  listError: null as null | Record<string, unknown>,
  conversations: ['a', 'b'] as string[],
  members: [] as Record<string, unknown>[],
  realtime: [] as { channel: string; table: string; filter?: string; cb: () => void }[],
  inserted: [] as { table: string; row: unknown }[],
}));

vi.mock('sonner', () => ({ toast: Object.assign(() => {}, { error: () => {}, success: () => {}, info: () => {} }) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me', email: 'me@example.com' } }) }));
vi.mock('@/contexts/TeamContext', () => ({ useTeam: () => ({ currentTeam: { id: 'team-1' } }) }));

vi.mock('@/integrations/supabase/client', () => {
  const argOf = (q: Query, method: string, col?: string) =>
    q.calls.find((c) => c.method === method && (col === undefined || c.args[0] === col))?.args;

  const answer = async (q: Query): Promise<{ data: unknown; error: unknown }> => {
    const has = (m: string) => q.calls.some((c) => c.method === m);
    if (q.table === 'team_messages' && has('insert')) {
      const row = { id: `new-${db.inserted.length}`, ...(argOf(q, 'insert')?.[0] as Row[])[0] };
      db.inserted.push({ table: q.table, row });
      return { data: row, error: null };
    }
    if (q.table === 'team_messages' && argOf(q, 'eq', 'conversation_id')) {
      const id = String(argOf(q, 'eq', 'conversation_id')?.[1]);
      let rows = db.threads[id] ?? [];
      const before = argOf(q, 'lt', 'created_at')?.[1] as string | undefined;
      if (before) rows = rows.filter((r) => String(r.created_at) < before);
      const limit = (argOf(q, 'limit')?.[0] as number | undefined) ?? rows.length;
      return { data: rows.slice(0, limit), error: null };
    }
    if (q.table === 'team_messages' && argOf(q, 'in', 'id')) {
      const ids = argOf(q, 'in', 'id')?.[1] as string[];
      const all = Object.values(db.threads).flat();
      return { data: all.filter((r) => ids.includes(String(r.id))), error: null };
    }
    if (q.table === 'team_messages') return { data: db.recent, error: null };
    if (q.table === 'conversation_members' && has('update')) return { data: null, error: null };
    if (q.table === 'conversation_members' && has('insert')) return { data: null, error: null };
    if (q.table === 'conversation_members' && has('in')) {
      const ids = argOf(q, 'in', 'conversation_id')?.[1] as string[];
      const mine = ids.map((cid) => ({ id: `m-${cid}`, conversation_id: cid, user_id: 'me', role: 'member', last_read_at: db.lastReadAt }));
      return { data: [...mine, ...db.members.filter((m) => ids.includes(String(m.conversation_id)))], error: null };
    }
    if (q.table === 'conversation_members') {
      if (db.listError) return { data: null, error: db.listError };
      return { data: db.conversations.map((id) => ({ conversation_id: id })), error: null };
    }
    if (q.table === 'team_conversations' && has('insert')) {
      const row = { ...(argOf(q, 'insert')?.[0] as Row), id: 'new-direct', created_at: '2026-11-21T00:00:00Z', updated_at: '2026-11-21T00:00:00Z' };
      db.conversations = [...db.conversations, 'new-direct'];
      db.members = [...db.members, { id: 'm-new-u2', conversation_id: 'new-direct', user_id: 'u2', role: 'member', last_read_at: db.lastReadAt }];
      return { data: row, error: null };
    }
    if (q.table === 'team_conversations' && has('update')) return { data: null, error: null };
    if (q.table === 'team_conversations' && has('in')) {
      return {
        data: db.conversations.map((id) => (id === 'new-direct' ? { ...conv(id), type: 'direct', name: null } : conv(id))),
        error: null,
      };
    }
    if (q.table === 'team_conversations') return { data: [], error: null };
    if (q.table === 'profiles') {
      return {
        data: [
          { id: 'u2', full_name: 'Sam Example', email: 'sam@example.com', avatar_url: null },
          { id: 'me', full_name: 'Me Example', email: 'me@example.com', avatar_url: null },
        ],
        error: null,
      };
    }
    return { data: [], error: null };
  };

  const from = (table: string) => {
    const q: Query = { table, calls: [] };
    db.queries.push(q);
    const chain: Record<string, unknown> = {};
    for (const method of ['select', 'eq', 'in', 'lt', 'order', 'limit', 'update', 'insert', 'single']) {
      chain[method] = (...args: unknown[]) => {
        q.calls.push({ method, args });
        return chain;
      };
    }
    chain.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => answer(q).then(resolve, reject);
    return chain;
  };

  const channel = (name: string) => {
    const ch: Record<string, unknown> = {};
    ch.on = (_e: unknown, f: { table: string; filter?: string }, cb: () => void) => {
      db.realtime.push({ channel: name, table: f.table, filter: f.filter, cb });
      return ch;
    };
    ch.subscribe = () => ch;
    return ch;
  };

  return {
    supabase: {
      from,
      channel,
      removeChannel: () => {},
      functions: { invoke: async () => ({}) },
    },
  };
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

const at = (n: number) => new Date(Date.UTC(2026, 10, 20, 0, 0, n)).toISOString();
const msg = (id: string, conversationId: string, second: number, over: Row = {}) => ({
  id,
  conversation_id: conversationId,
  sender_id: 'u2',
  content: `Message ${id}`,
  message_type: 'text',
  attachments: [],
  mentions: [],
  reactions: {},
  reply_to: null,
  created_at: at(second),
  ...over,
});

const listChannels = () => db.realtime.filter((r) => r.channel.startsWith('team-chat-list-'));
const fire = (table: string) => act(() => listChannels().filter((r) => r.table === table).forEach((r) => r.cb()));

beforeEach(() => {
  db.queries = [];
  db.threads = { a: [msg('a2', 'a', 2), msg('a1', 'a', 1)], b: [msg('b1', 'b', 1)] };
  db.recent = [msg('a2', 'a', 2)];
  db.lastReadAt = at(0);
  db.listError = null;
  db.conversations = ['a', 'b'];
  db.members = [];
  db.realtime = [];
  db.inserted = [];
});

describe('chat helpers', () => {
  it('a search for text with regular-expression characters matches it as written (fable-C R6-3)', () => {
    for (const query of ['+1', '(480', ':)', '?', '[a', 'a\\b', '*']) {
      expect(() => highlightSegments(`call +1 (480) 555 :) ? [a a\\b *`, query)).not.toThrow();
    }
    expect(highlightSegments('Call +1 480 now', '+1')).toEqual([
      { text: 'Call ', match: false },
      { text: '+1', match: true },
      { text: ' 480 now', match: false },
    ]);
    expect(highlightSegments('Done (480)', '(480')).toEqual([
      { text: 'Done ', match: false },
      { text: '(480', match: true },
      { text: ')', match: false },
    ]);
    expect(highlightSegments('Hello', 'hel')).toEqual([
      { text: 'Hel', match: true },
      { text: 'lo', match: false },
    ]);
    expect(escapeRegExp('a.b*c')).toBe('a\\.b\\*c');
  });

  it('a database search treats % and _ as text', () => {
    expect(escapeLikePattern('50% off_now')).toBe('50\\% off\\_now');
  });

  it('a live refresh keeps older pages; a short page is the whole history', () => {
    const older = [{ id: 'o1', created_at: at(1) }];
    const page = [{ id: 'n1', created_at: at(5) }, { id: 'n2', created_at: at(6) }];
    expect(mergeNewestPage([...older, page[0]], page, true).map((m) => m.id)).toEqual(['o1', 'n1', 'n2']);
    expect(mergeNewestPage([...older, page[0]], page, false).map((m) => m.id)).toEqual(['n1', 'n2']);
    expect(prependOlderPage(page, [{ id: 'o1', created_at: at(1) }, page[0]]).map((m) => m.id)).toEqual(['o1', 'n1', 'n2']);
  });

  it('lists the parents a page replies to that are not in it', () => {
    expect(missingReplyParents([{ id: 'x', reply_to: 'y' }, { id: 'y', reply_to: null }, { id: 'z', reply_to: 'p' }])).toEqual(['p']);
  });
});

describe('the conversation list stays live (fable-C R6-1)', () => {
  it('a new message in a conversation that is not open raises its unread count, in every copy of the hook', async () => {
    const panel = renderHook(() => useTeamMessaging());
    const header = renderHook(() => useTeamMessaging());
    await waitFor(() => expect(header.result.current.conversations.find((c) => c.id === 'b')?.unread_count).toBe(0));
    await waitFor(() => expect(panel.result.current.conversations).toHaveLength(2));
    // every copy listens to messages and to its own memberships (added to a chat, read elsewhere)
    expect(new Set(listChannels().map((r) => r.channel)).size).toBe(2);
    expect(listChannels().some((r) => r.table === 'conversation_members' && r.filter === 'user_id=eq.me')).toBe(true);

    db.recent = [msg('b2', 'b', 9), ...db.recent];
    fire('team_messages');
    await waitFor(() => expect(header.result.current.conversations.find((c) => c.id === 'b')?.unread_count).toBe(1));
    await waitFor(() => expect(panel.result.current.conversations.find((c) => c.id === 'b')?.last_message?.id).toBe('b2'));
    // the newest conversation moves to the top
    expect(panel.result.current.conversations[0].id).toBe('b');
  });

  it('refreshes the list after a message is sent', async () => {
    const { result } = renderHook(() => useTeamMessaging());
    await waitFor(() => expect(result.current.conversations).toHaveLength(2));
    act(() => result.current.setActiveConversation(result.current.conversations.find((c) => c.id === 'a')!));
    await waitFor(() => expect(result.current.messages).toHaveLength(2));
    const listReadsBefore = db.queries.filter((q) => q.table === 'conversation_members' && q.calls.some((c) => c.method === 'eq' && c.args[0] === 'user_id') && !q.calls.some((c) => c.method === 'update')).length;
    await act(async () => {
      expect(await result.current.sendMessage('Hello')).toBe(true);
    });
    await waitFor(() =>
      expect(
        db.queries.filter((q) => q.table === 'conversation_members' && q.calls.some((c) => c.method === 'eq' && c.args[0] === 'user_id') && !q.calls.some((c) => c.method === 'update')).length,
      ).toBeGreaterThan(listReadsBefore),
    );
  });

  it('a list that fails to load is an error with Retry, not an empty list (fable-C R6-12)', async () => {
    db.listError = { message: 'permission denied for table conversation_members', code: '42501' };
    const { result } = renderHook(() => useTeamMessaging());
    await waitFor(() => expect(result.current.conversationsError).toBe('permission denied for table conversation_members'));
    expect(result.current.loading).toBe(false);
    db.listError = null;
    await act(async () => {
      await result.current.retryConversations();
    });
    expect(result.current.conversationsError).toBeNull();
    expect(result.current.conversations).toHaveLength(2);
  });
});

describe('a new direct chat (fable-C R6-5)', () => {
  it('opens under the other person\'s name, not "Former teammate"', async () => {
    const { result } = renderHook(() => useTeamMessaging());
    await waitFor(() => expect(result.current.conversations).toHaveLength(2));
    await act(async () => {
      await result.current.createConversation('direct', ['u2']);
    });
    expect(result.current.activeConversation?.id).toBe('new-direct');
    expect(result.current.activeConversation?.other_user?.name).toBe('Sam Example');
  });
});

describe('replies (fable-C R6-4)', () => {
  it('each reply carries the message it answers, from the page or fetched when older', async () => {
    db.threads.a = [
      msg('a3', 'a', 3, { reply_to: 'a2' }),
      msg('a2', 'a', 2, { reply_to: 'old', sender_id: 'me' }),
    ];
    db.threads.z = [msg('old', 'z', 0, { content: 'Earlier question' })];
    const { result } = renderHook(() => useTeamMessaging());
    await waitFor(() => expect(result.current.conversations).toHaveLength(2));
    act(() => result.current.setActiveConversation(conv('a')));
    await waitFor(() => expect(result.current.messages).toHaveLength(2));
    const [a2, a3] = result.current.messages;
    expect(a3.reply_message?.id).toBe('a2');
    expect(a3.reply_message?.sender_name).toBe('Me Example');
    expect(a2.reply_message?.content).toBe('Earlier question');
    expect(a2.reply_message?.sender_name).toBe('Sam Example');
  });
});

describe('older messages (fable-C R6-7)', () => {
  it('says when there are more than one page and loads the page before, oldest first', async () => {
    const total = MESSAGE_PAGE + 5;
    db.threads.a = Array.from({ length: total }, (_, i) => msg(`m${total - i}`, 'a', total - i));
    const { result } = renderHook(() => useTeamMessaging());
    await waitFor(() => expect(result.current.conversations).toHaveLength(2));
    act(() => result.current.setActiveConversation(conv('a')));
    await waitFor(() => expect(result.current.messages).toHaveLength(MESSAGE_PAGE));
    expect(result.current.hasOlderMessages).toBe(true);
    expect(result.current.messages[0].id).toBe('m6');

    await act(async () => {
      await result.current.loadOlderMessages();
    });
    expect(result.current.messages).toHaveLength(total);
    expect(result.current.messages[0].id).toBe('m1');
    expect(result.current.messages[total - 1].id).toBe(`m${total}`);
    expect(result.current.hasOlderMessages).toBe(false);
    const olderRead = db.queries.find((q) => q.table === 'team_messages' && q.calls.some((c) => c.method === 'lt'));
    expect(olderRead?.calls).toContainEqual({ method: 'lt', args: ['created_at', at(6)] });
  });

  it('a short thread offers no "Load older messages"', async () => {
    const { result } = renderHook(() => useTeamMessaging());
    await waitFor(() => expect(result.current.conversations).toHaveLength(2));
    act(() => result.current.setActiveConversation(conv('a')));
    await waitFor(() => expect(result.current.messages).toHaveLength(2));
    expect(result.current.hasOlderMessages).toBe(false);
  });
});
