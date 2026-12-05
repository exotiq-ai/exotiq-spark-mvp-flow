/**
 * Council round 11: a failed "Delete", "Mark all read" or "Clear all" in the bell's panel only went to the
 * console, so the operator saw nothing happen. Each now says what failed, through describeError().
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

const toast = vi.fn();
const state: { fail: boolean } = { fail: false };

vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast }) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'user-1' } }) }));
vi.mock('@/integrations/supabase/client', () => {
  const result = () => (state.fail ? { data: null, error: { message: 'permission denied for table notifications' } } : { data: [], error: null });
  // A thenable query builder: every filter returns the same object, awaiting it gives the result.
  const builder: Record<string, unknown> = {};
  for (const m of ['select', 'update', 'delete', 'eq', 'order', 'limit']) builder[m] = () => builder;
  builder.then = (resolve: (v: unknown) => unknown) => Promise.resolve(result()).then(resolve);
  const channel = { on: () => channel, subscribe: () => channel };
  return { supabase: { from: () => builder, channel: () => channel, removeChannel: () => {} } };
});

import { useNotifications } from '@/hooks/useNotifications';

describe('useNotifications says when an action failed', () => {
  beforeEach(() => { toast.mockClear(); state.fail = false; });

  const failing = async (run: (h: ReturnType<typeof useNotifications>) => Promise<unknown>) => {
    const { result } = renderHook(() => useNotifications());
    await waitFor(() => expect(result.current.loading).toBe(false));
    state.fail = true;
    await act(async () => { await run(result.current); });
    return toast.mock.calls.map((c) => c[0]);
  };

  it('a failed delete shows an error with the reason', async () => {
    const calls = await failing((h) => h.deleteNotification('n-1'));
    expect(calls).toEqual([
      expect.objectContaining({ title: "Couldn't delete the notification", description: 'permission denied for table notifications', variant: 'destructive' }),
    ]);
  });

  it('a failed "Mark all read" shows an error', async () => {
    const calls = await failing((h) => h.markAllAsRead());
    expect(calls).toEqual([expect.objectContaining({ title: "Couldn't mark notifications as read", variant: 'destructive' })]);
  });

  it('a failed "Clear all" shows an error and does not claim success', async () => {
    const calls = await failing((h) => h.clearAll());
    expect(calls).toEqual([expect.objectContaining({ title: "Couldn't clear notifications", variant: 'destructive' })]);
    expect(calls.some((c) => c.title === 'All notifications cleared')).toBe(false);
  });
});
