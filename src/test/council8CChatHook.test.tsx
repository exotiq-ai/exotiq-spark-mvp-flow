import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { useTeamMessaging } from '@/hooks/useTeamMessaging';
import { useMessageSearch } from '@/hooks/useMessageSearch';
import { needsOwnCount, summarizeListWindow } from '@/lib/teamChatListWindow';

// Council round 7 → 8, area C: older chat failure paths. "Share with team" reports only what was sent and sends to
// the teammate chosen now (fable-C R7-1); a minimised panel leaves new messages unread (fable-C R7-3); a failed
// search says so (opus-C R7-1, fable-C R7-4); a busy conversation does not hide the others' previews and unread
// counts (opus-C R7-2).

type Row = Record<string, unknown>;
type Call = { method: string; args: unknown[] };
type Query = { table: string; calls: Call[] };

const db = vi.hoisted(() => ({
  convs: {} as Record<string, { type: string; name: string | null; created_at: string }>,
  memberships: [] as { conversation_id: string; user_id: string; last_read_at: string | null }[],
  messages: [] as Record<string, unknown>[],
  insertError: null as null | Record<string, unknown>,
  searchError: null as null | Record<string, unknown>,
  markReads: [] as string[],
  inserted: [] as Record<string, unknown>[],
  realtime: [] as { channel: string; table: string; cb: () => void }[],
  toasts: [] as { title?: string; description?: string; variant?: string }[],
  created: 0,
}));

vi.mock('sonner', () => ({ toast: Object.assign(() => {}, { error: () => {}, success: () => {}, info: () => {} }) }));
vi.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: (t: { title?: string; description?: string; variant?: string }) => db.toasts.push(t) }),
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me', email: 'me@example.com' } }) }));
vi.mock('@/contexts/TeamContext', () => ({ useTeam: () => ({ currentTeam: { id: 'team-1' } }) }));
// A native select stands in for the Radix one, so a test can choose a teammate.
vi.mock('@/components/ui/select', () => ({
  Select: ({ value, onValueChange, children }: { value: string; onValueChange: (v: string) => void; children: ReactNode }) => (
    <select aria-label="Send to" value={value} onChange={(e) => onValueChange(e.target.value)}>
      <option value="">Choose</option>
      {children}
    </select>
  ),
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: ReactNode }) => <>{children}</>,
  SelectItem: ({ value, children }: { value: string; children: ReactNode }) => <option value={value}>{children}</option>,
}));

vi.mock('@/integrations/supabase/client', () => {
  const argOf = (q: Query, method: string, col?: string) =>
    q.calls.find((c) => c.method === method && (col === undefined || c.args[0] === col))?.args;
  const newestFirst = (rows: Row[]) => [...rows].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));

  const answer = async (q: Query): Promise<{ data: unknown; error: unknown; count?: number }> => {
    const has = (m: string) => q.calls.some((c) => c.method === m);
    if (q.table === 'team_members') {
      return {
        data: ['u2', 'u3'].map((id) => ({
          user_id: id,
          role: 'member',
          is_active: true,
          profiles: { id, full_name: id === 'u2' ? 'Sam Example' : 'Alex Example', email: `${id}@example.com`, avatar_url: null, handle: id },
        })),
        error: null,
      };
    }
    if (q.table === 'profiles') {
      return {
        data: [
          { id: 'me', full_name: 'Me Example', email: 'me@example.com', avatar_url: null },
          { id: 'u2', full_name: 'Sam Example', email: 'u2@example.com', avatar_url: null },
          { id: 'u3', full_name: 'Alex Example', email: 'u3@example.com', avatar_url: null },
        ],
        error: null,
      };
    }
    if (q.table === 'conversation_members') {
      if (has('update')) {
        const cid = String(argOf(q, 'eq', 'conversation_id')?.[1]);
        db.markReads.push(cid);
        db.memberships = db.memberships.map((m) =>
          m.conversation_id === cid && m.user_id === 'me' ? { ...m, last_read_at: new Date(Date.now() + 120_000).toISOString() } : m,
        );
        return { data: null, error: null };
      }
      if (has('insert')) {
        const row = argOf(q, 'insert')?.[0] as { conversation_id: string; user_id: string };
        db.memberships.push({ conversation_id: row.conversation_id, user_id: row.user_id, last_read_at: null });
        return { data: null, error: null };
      }
      if (argOf(q, 'in', 'conversation_id')) {
        const ids = argOf(q, 'in', 'conversation_id')?.[1] as string[];
        return { data: db.memberships.filter((m) => ids.includes(m.conversation_id)).map((m) => ({ id: `${m.conversation_id}-${m.user_id}`, role: 'member', ...m })), error: null };
      }
      return { data: db.memberships.filter((m) => m.user_id === 'me').map((m) => ({ conversation_id: m.conversation_id })), error: null };
    }
    if (q.table === 'team_conversations') {
      if (has('insert')) {
        const row = argOf(q, 'insert')?.[0] as Row;
        const id = `new-${++db.created}`;
        db.convs[id] = { type: String(row.type), name: null, created_at: '2026-11-21T00:00:00Z' };
        return { data: { ...row, id, created_at: '2026-11-21T00:00:00Z', updated_at: '2026-11-21T00:00:00Z' }, error: null };
      }
      if (has('update')) return { data: null, error: null };
      if (argOf(q, 'in', 'id')) {
        const ids = argOf(q, 'in', 'id')?.[1] as string[];
        return {
          data: ids.filter((id) => db.convs[id]).map((id) => ({
            id, ...db.convs[id], description: null, is_company_wide: false, avatar_url: null, created_by: 'me', updated_at: db.convs[id].created_at,
          })),
          error: null,
        };
      }
      return { data: [], error: null };
    }
    if (q.table === 'team_messages') {
      if (has('insert')) {
        if (db.insertError) return { data: null, error: db.insertError };
        const row = { id: `sent-${db.inserted.length}`, created_at: new Date().toISOString(), ...(argOf(q, 'insert')?.[0] as Row[])[0] };
        db.inserted.push(row);
        db.messages.push(row);
        return { data: row, error: null };
      }
      const selectArgs = argOf(q, 'select');
      if ((selectArgs?.[1] as { head?: boolean } | undefined)?.head) {
        const cid = String(argOf(q, 'eq', 'conversation_id')?.[1]);
        const after = String(argOf(q, 'gt', 'created_at')?.[1]);
        const notSender = String(argOf(q, 'neq', 'sender_id')?.[1]);
        const count = db.messages.filter((m) => m.conversation_id === cid && String(m.created_at) > after && m.sender_id !== notSender).length;
        return { data: null, error: null, count };
      }
      if (has('ilike')) {
        if (db.searchError) return { data: null, error: db.searchError };
        return { data: db.messages.filter((m) => String(m.content).includes('tyre')), error: null };
      }
      if (argOf(q, 'in', 'id')) {
        const ids = argOf(q, 'in', 'id')?.[1] as string[];
        return { data: db.messages.filter((m) => ids.includes(String(m.id))), error: null };
      }
      let rows = argOf(q, 'eq', 'conversation_id')
        ? db.messages.filter((m) => m.conversation_id === argOf(q, 'eq', 'conversation_id')?.[1])
        : db.messages.filter((m) => (argOf(q, 'in', 'conversation_id')?.[1] as string[]).includes(String(m.conversation_id)));
      rows = newestFirst(rows);
      const limit = (argOf(q, 'limit')?.[0] as number | undefined) ?? rows.length;
      return { data: rows.slice(0, limit), error: null };
    }
    return { data: [], error: null };
  };

  const from = (table: string) => {
    const q: Query = { table, calls: [] };
    const chain: Record<string, unknown> = {};
    for (const method of ['select', 'eq', 'in', 'lt', 'gt', 'neq', 'ilike', 'order', 'limit', 'update', 'insert', 'single']) {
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
    ch.on = (_e: unknown, f: { table: string }, cb: () => void) => {
      db.realtime.push({ channel: name, table: f.table, cb });
      return ch;
    };
    ch.subscribe = () => ch;
    return ch;
  };

  return { supabase: { from, channel, removeChannel: () => {}, functions: { invoke: async () => ({}) } } };
});

import { ShareWithTeamDialog } from '@/components/dialogs/ShareWithTeamDialog';

const at = (n: number) => new Date(Date.UTC(2026, 10, 20, 0, 0, n)).toISOString();
const msg = (id: string, conversationId: string, createdAt: string, sender = 'u2', content = `Message ${id}`) => ({
  id, conversation_id: conversationId, sender_id: sender, content, message_type: 'text', attachments: [], mentions: [], reactions: {}, reply_to: null, created_at: createdAt,
});

beforeEach(() => {
  db.convs = {
    a: { type: 'group', name: 'Lot crew', created_at: '2026-11-01T00:00:00Z' },
    d1: { type: 'direct', name: null, created_at: '2026-11-01T00:00:00Z' },
  };
  db.memberships = [
    { conversation_id: 'a', user_id: 'me', last_read_at: at(0) },
    { conversation_id: 'a', user_id: 'u2', last_read_at: at(0) },
    { conversation_id: 'd1', user_id: 'me', last_read_at: at(0) },
    { conversation_id: 'd1', user_id: 'u2', last_read_at: at(0) },
  ];
  db.messages = [msg('a1', 'a', at(1), 'me')];
  db.insertError = null;
  db.searchError = null;
  db.markReads = [];
  db.inserted = [];
  db.realtime = [];
  db.toasts = [];
  db.created = 0;
});

const claim = { id: 'claim-1', claim_type: 'scratch', description: 'Rear bumper scuff', severity: 'minor', claim_status: 'open', estimated_cost: 120 };

describe('"Share with team" (fable-C R7-1)', () => {
  it('sends each share to the teammate chosen for it, and says "Message sent" only after it was sent', async () => {
    const onOpenChange = vi.fn();
    render(<ShareWithTeamDialog open onOpenChange={onOpenChange} claim={claim} vehicleName="Test Coupe" vehicleId="v1" />);
    await waitFor(() => expect(screen.getByRole('option', { name: 'Sam Example' })).toBeInTheDocument());

    // First share: the existing direct chat with Sam.
    fireEvent.change(screen.getByLabelText('Send to'), { target: { value: 'u2' } });
    fireEvent.click(screen.getByRole('button', { name: /send message/i }));
    await waitFor(() => expect(db.inserted).toHaveLength(1));
    expect(db.inserted[0].conversation_id).toBe('d1');
    await waitFor(() => expect(db.toasts.some((t) => t.title === 'Message sent')).toBe(true));
    expect(onOpenChange).toHaveBeenCalledWith(false);

    // Second share, to someone else: a new chat with Alex, never Sam's.
    db.toasts = [];
    fireEvent.change(screen.getByLabelText('Send to'), { target: { value: 'u3' } });
    fireEvent.click(screen.getByRole('button', { name: /send message/i }));
    await waitFor(() => expect(db.inserted).toHaveLength(2));
    expect(db.inserted[1].conversation_id).toBe('new-1');
    expect(db.memberships.some((m) => m.conversation_id === 'new-1' && m.user_id === 'u3')).toBe(true);
    // Sharing does not open (and so does not read) the teammate's conversation.
    expect(db.markReads).toEqual([]);
  });

  it('a send that fails says why, keeps the dialog open and never says "Message sent"', async () => {
    db.insertError = { message: 'new row violates row-level security policy', code: '42501' };
    const onOpenChange = vi.fn();
    render(<ShareWithTeamDialog open onOpenChange={onOpenChange} claim={claim} vehicleName="Test Coupe" vehicleId="v1" />);
    await waitFor(() => expect(screen.getByRole('option', { name: 'Sam Example' })).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText('Send to'), { target: { value: 'u2' } });
    fireEvent.click(screen.getByRole('button', { name: /send message/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('new row violates row-level security policy');
    expect(db.toasts.some((t) => t.title === 'Message sent')).toBe(false);
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });
});

describe('sendMessageTo', () => {
  it('sends to the conversation it is given, whatever is open, and reports a failure in words', async () => {
    const { result } = renderHook(() => useTeamMessaging());
    await waitFor(() => expect(result.current.conversations).toHaveLength(2));
    let outcome: { sent: boolean; error: string | null } = { sent: false, error: null };
    await act(async () => {
      outcome = await result.current.sendMessageTo('d1', 'Hello');
    });
    expect(outcome).toEqual({ sent: true, error: null });
    expect(db.inserted[0].conversation_id).toBe('d1');

    db.insertError = { message: 'Failed to fetch' };
    await act(async () => {
      outcome = await result.current.sendMessageTo('d1', 'Again');
    });
    expect(outcome.sent).toBe(false);
    expect(outcome.error).toBe('Failed to fetch');
  });
});

describe('a minimised chat panel (fable-C R7-3)', () => {
  it('keeps the open conversation loading but leaves new messages unread until it is shown again', async () => {
    const { result, rerender } = renderHook(({ visible }) => useTeamMessaging({ threadVisible: visible }), {
      initialProps: { visible: true },
    });
    await waitFor(() => expect(result.current.conversations).toHaveLength(2));
    act(() => result.current.setActiveConversation(result.current.conversations.find((c) => c.id === 'a')!));
    await waitFor(() => expect(db.markReads).toEqual(['a']));

    rerender({ visible: false });
    db.messages.push(msg('a2', 'a', new Date(Date.now() + 600_000).toISOString()));
    act(() => db.realtime.filter((r) => r.channel === 'messages-a').forEach((r) => r.cb()));
    await waitFor(() => expect(result.current.messages.map((m) => m.id)).toContain('a2'));
    expect(db.markReads).toEqual(['a']);
    await act(async () => {
      await result.current.refresh();
    });
    expect(result.current.conversations.find((c) => c.id === 'a')?.unread_count).toBe(1);

    // Expanding the panel reads it.
    rerender({ visible: true });
    await waitFor(() => expect(db.markReads).toEqual(['a', 'a']));
    await waitFor(() => expect(result.current.conversations.find((c) => c.id === 'a')?.unread_count).toBe(0));
  });
});

describe('a failed message search (opus-C R7-1, fable-C R7-4)', () => {
  it('is an error in words with a retry, not an empty result', async () => {
    db.messages.push(msg('a2', 'a', at(2), 'u2', 'Check the tyre pressure'));
    db.searchError = { message: 'Failed to fetch' };
    const { result } = renderHook(() => useMessageSearch('a'));
    await act(async () => {
      await result.current.searchMessages('tyre');
    });
    expect(result.current.searchError).toBe('Failed to fetch');
    expect(result.current.searchResults).toEqual([]);

    db.searchError = null;
    await act(async () => {
      await result.current.retrySearch();
    });
    expect(result.current.searchError).toBeNull();
    expect(result.current.searchResults.map((m) => m.id)).toEqual(['a2']);

    act(() => result.current.clearSearch());
    expect(result.current.searchError).toBeNull();
  });
});

describe('previews and unread counts beside a busy conversation (opus-C R7-2)', () => {
  it('the window says which conversations it cannot answer for', () => {
    const window = [
      msg('b3', 'busy', at(30)),
      msg('b2', 'busy', at(20)),
      msg('b1', 'busy', at(10)),
    ];
    const s = summarizeListWindow(window, [
      { id: 'busy', lastReadAt: at(15) },
      { id: 'quiet', lastReadAt: at(0) },
    ], 'me', 3);
    expect(s.latest.get('busy')?.id).toBe('b3');
    expect(s.unread.get('busy')).toBe(2);
    expect(s.needLatest).toEqual(['quiet']);

    // read before the window's oldest message: the window may not hold all of its unread ones
    const t = summarizeListWindow(window, [{ id: 'busy', lastReadAt: at(5) }], 'me', 3);
    expect(t.needCount).toEqual(['busy']);
    // a window that is not full holds everything
    const u = summarizeListWindow(window, [{ id: 'busy', lastReadAt: at(5) }, { id: 'quiet', lastReadAt: at(0) }], 'me', 10);
    expect(u.unread.get('busy')).toBe(3);
    expect(u.unread.get('quiet')).toBe(0);
    expect(u.needLatest).toEqual([]);

    expect(needsOwnCount(at(5), at(1))).toBe(true);
    expect(needsOwnCount(at(1), at(5))).toBe(false);
    expect(needsOwnCount(undefined, at(5))).toBe(false);
  });

  it('a quiet conversation keeps its preview, place and unread count when a busy one fills the window', async () => {
    db.convs.busy = { type: 'group', name: 'Everyone', created_at: '2026-11-01T00:00:00Z' };
    db.memberships.push({ conversation_id: 'busy', user_id: 'me', last_read_at: '2026-11-25T00:00:00Z' });
    // 210 messages in the busy chat, all newer than the quiet one's latest; all read.
    for (let i = 0; i < 210; i++) {
      db.messages.push(msg(`busy-${i}`, 'busy', new Date(Date.UTC(2026, 10, 22, 0, 0, i)).toISOString()));
    }
    // d1 (quiet): two unread messages, older than the whole busy run.
    db.messages.push(msg('d1-1', 'd1', at(5)), msg('d1-2', 'd1', at(6)));

    const { result } = renderHook(() => useTeamMessaging());
    await waitFor(() => expect(result.current.conversations).toHaveLength(3));
    const quiet = result.current.conversations.find((c) => c.id === 'd1')!;
    expect(quiet.last_message?.id).toBe('d1-2');
    expect(quiet.unread_count).toBe(2);
    expect(result.current.conversations.find((c) => c.id === 'busy')?.unread_count).toBe(0);
    // ordered by last message: busy, then d1 (its own last message), then a
    expect(result.current.conversations.map((c) => c.id)).toEqual(['busy', 'd1', 'a']);
  });
});
