import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { useTeamMessaging } from '@/hooks/useTeamMessaging';

// Council round 8 → 9, area C, the chat hook and the dialogs that pick a teammate: "Share with team" never posts
// into a chat with someone else when the operator picks themselves, and offers neither them nor a deactivated member
// (fable-C R8-2, R8-3); "New conversation" leaves deactivated members out (fable-C R8-3); a failed preview or unread
// request is not read as "no messages / nothing unread" (opus-C R8-1).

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
  latestError: null as null | Record<string, unknown>,
  countError: null as null | Record<string, unknown>,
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
        data: ([
          ['me', 'Me Example', true],
          ['u2', 'Sam Example', true],
          ['u3', 'Alex Example', true],
          ['u4', 'Former Example', false],
        ] as [string, string, boolean][]).map(([id, full_name, is_active]) => ({
          user_id: id,
          role: 'member',
          is_active,
          profiles: { id, full_name, email: `${id}@example.com`, avatar_url: null, handle: id },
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
        if (db.countError) return { data: null, error: db.countError };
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
      if (db.latestError && argOf(q, 'limit')?.[0] === 1) return { data: null, error: db.latestError };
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
import { NewConversationDialog } from '@/components/messaging/NewConversationDialog';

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
  db.latestError = null;
  db.countError = null;
});

const claim = { id: 'claim-1', claim_type: 'scratch', description: 'Rear bumper scuff', severity: 'minor', claim_status: 'open', estimated_cost: 120 };

describe('a direct conversation is the one with the chosen person (fable-C R8-2)', () => {
  it('asking for a direct conversation with yourself never returns your chat with someone else', async () => {
    const { result } = renderHook(() => useTeamMessaging());
    await waitFor(() => expect(result.current.conversations).toHaveLength(2));
    let conv: { id: string } | null = null;
    await act(async () => {
      conv = await result.current.createConversation('direct', ['me'], undefined, undefined, false, { open: false });
    });
    expect(conv).not.toBeNull();
    expect(conv!.id).not.toBe('d1');

    // and asking for Sam still finds the chat with Sam
    await act(async () => {
      conv = await result.current.createConversation('direct', ['u2'], undefined, undefined, false, { open: false });
    });
    expect(conv!.id).toBe('d1');
  });
});

describe('"Share with team" picks a teammate who can read it (fable-C R8-2, R8-3)', () => {
  it('offers neither the operator nor a deactivated member', async () => {
    render(<ShareWithTeamDialog open onOpenChange={() => {}} claim={claim} vehicleName="Test Coupe" vehicleId="v1" />);
    await waitFor(() => expect(screen.getByRole('option', { name: 'Sam Example' })).toBeInTheDocument());
    expect(screen.getByRole('option', { name: 'Alex Example' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Me Example' })).toBeNull();
    expect(screen.queryByRole('option', { name: 'Former Example' })).toBeNull();
  });
});

describe('"New conversation" (fable-C R8-3)', () => {
  it('does not offer a deactivated member', () => {
    render(
      <NewConversationDialog
        open
        onOpenChange={() => {}}
        onCreateConversation={async () => {}}
        currentUserId="me"
        teamMembers={[
          { id: 'me', name: 'Me Example', email: 'me@example.com', avatar_url: null, is_active: true },
          { id: 'u2', name: 'Sam Example', email: 'u2@example.com', avatar_url: null, is_active: true },
          { id: 'u4', name: 'Former Example', email: 'u4@example.com', avatar_url: null, is_active: false },
        ]}
      />,
    );
    expect(screen.getByText('Sam Example')).toBeInTheDocument();
    expect(screen.queryByText('Former Example')).toBeNull();
    expect(screen.queryByText('Me Example')).toBeNull();
  });
});

describe('a failed preview or unread request (opus-C R8-1)', () => {
  const fillBusy = () => {
    db.convs.busy = { type: 'group', name: 'Everyone', created_at: '2026-11-01T00:00:00Z' };
    db.memberships.push({ conversation_id: 'busy', user_id: 'me', last_read_at: '2026-11-25T00:00:00Z' });
    for (let i = 0; i < 210; i++) {
      db.messages.push(msg(`busy-${i}`, 'busy', new Date(Date.UTC(2026, 10, 22, 0, 0, i)).toISOString()));
    }
    db.messages.push(msg('d1-1', 'd1', at(5)), msg('d1-2', 'd1', at(6)));
  };

  it('a failed unread count keeps the last good count, never 0', async () => {
    fillBusy();
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { result } = renderHook(() => useTeamMessaging());
    await waitFor(() => expect(result.current.conversations).toHaveLength(3));
    expect(result.current.conversations.find((c) => c.id === 'd1')?.unread_count).toBe(2);

    db.countError = { message: 'Failed to fetch' };
    await act(async () => {
      await result.current.refresh();
    });
    const quiet = result.current.conversations.find((c) => c.id === 'd1');
    expect(quiet?.unread_count).toBe(2);
    expect(quiet?.last_message?.id).toBe('d1-2');
    expect(errors).toHaveBeenCalled();
    errors.mockRestore();
  });

  it('a failed preview keeps the last good preview and place in the list', async () => {
    fillBusy();
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { result } = renderHook(() => useTeamMessaging());
    await waitFor(() => expect(result.current.conversations).toHaveLength(3));

    db.latestError = { message: 'Failed to fetch' };
    await act(async () => {
      await result.current.refresh();
    });
    const quiet = result.current.conversations.find((c) => c.id === 'd1');
    expect(quiet?.last_message?.id).toBe('d1-2');
    expect(quiet?.unread_count).toBe(2);
    expect(result.current.conversations.map((c) => c.id)).toEqual(['busy', 'd1', 'a']);
    expect(errors).toHaveBeenCalled();
    errors.mockRestore();
  });
});
