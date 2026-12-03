/**
 * Council round 12, area A (sonnet R11-2): a failed single "Mark as read" only logged to the console. It now says
 * what failed, through describeError(), like delete, mark-all and clear. Each action tells its caller whether it
 * worked, so the panel changes nothing on screen when the database refused.
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

const toast = vi.fn();
const state: { fail: boolean } = { fail: false };

vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast }) }));
// One user object for every render: a new object each time would refetch on every render.
const auth = vi.hoisted(() => ({ user: { id: 'user-1' } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('@/integrations/supabase/client', () => {
  const result = () => (state.fail ? { data: null, error: { message: 'permission denied for table notifications' } } : { data: [], error: null });
  const builder: Record<string, unknown> = {};
  for (const m of ['select', 'update', 'delete', 'eq', 'order', 'limit']) builder[m] = () => builder;
  builder.then = (resolve: (v: unknown) => unknown) => Promise.resolve(result()).then(resolve);
  const channel = { on: () => channel, subscribe: () => channel };
  return { supabase: { from: () => builder, channel: () => channel, removeChannel: () => {} } };
});

import { useNotifications } from '@/hooks/useNotifications';

describe('useNotifications: every action says whether it worked', () => {
  beforeEach(() => { toast.mockClear(); state.fail = false; });

  const run = async (fail: boolean, act1: (h: ReturnType<typeof useNotifications>) => Promise<boolean>) => {
    const { result } = renderHook(() => useNotifications());
    await waitFor(() => expect(result.current.loading).toBe(false));
    state.fail = fail;
    let ok: boolean | undefined;
    await act(async () => { ok = await act1(result.current); });
    return { ok, calls: toast.mock.calls.map((c) => c[0]) };
  };

  it('a failed single "Mark as read" shows an error with the reason', async () => {
    const { ok, calls } = await run(true, (h) => h.markAsRead('n-1'));
    expect(ok).toBe(false);
    expect(calls).toEqual([
      expect.objectContaining({ title: "Couldn't mark the notification as read", description: 'permission denied for table notifications', variant: 'destructive' }),
    ]);
  });

  it('a successful single "Mark as read" says nothing and reports success', async () => {
    const { ok, calls } = await run(false, (h) => h.markAsRead('n-1'));
    expect(ok).toBe(true);
    expect(calls).toEqual([]);
  });

  it.each([
    ['markAllAsRead', (h: ReturnType<typeof useNotifications>) => h.markAllAsRead()],
    ['deleteNotification', (h: ReturnType<typeof useNotifications>) => h.deleteNotification('n-1')],
    ['clearAll', (h: ReturnType<typeof useNotifications>) => h.clearAll()],
  ])('%s reports true on success and false on failure', async (_, fn) => {
    expect((await run(false, fn)).ok).toBe(true);
    toast.mockClear();
    expect((await run(true, fn)).ok).toBe(false);
  });
});
