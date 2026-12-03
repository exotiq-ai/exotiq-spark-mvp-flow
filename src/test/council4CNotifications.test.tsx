import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NotificationSettingsSection } from '@/components/dashboard/settings/NotificationSettingsSection';

// Council round 3, area C: Settings → Notifications. The switches save on change (Opus F15), the Slack badge
// that said "Connected" off an unsaved switch is gone (Opus M3), and the help link no longer stretches its line
// (Fable M3, Opus M6).

const state = vi.hoisted(() => ({
  stored: null as Record<string, unknown> | null,
  upserts: [] as Record<string, unknown>[],
  toasts: [] as string[],
}));

const user = { id: 'user-1' };
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user }) }));
vi.mock('sonner', () => {
  const toast = Object.assign((m: string) => state.toasts.push(m), {
    success: (m: string) => state.toasts.push(m),
    error: (m: string) => state.toasts.push(m),
  });
  return { toast };
});
vi.mock('@/integrations/supabase/client', () => {
  const from = () => {
    const query: Record<string, unknown> = {};
    query.select = () => query;
    query.eq = () => query;
    query.maybeSingle = async () => ({ data: state.stored, error: null });
    query.upsert = async (row: Record<string, unknown>) => {
      state.upserts.push(row);
      return { error: null };
    };
    return query;
  };
  return { supabase: { from, functions: { invoke: async () => ({ error: null }) } } };
});

beforeEach(() => {
  state.upserts.length = 0;
  state.toasts.length = 0;
  state.stored = {
    user_id: 'user-1',
    email_mentions: true,
    email_direct_messages: true,
    email_team_updates: false,
    push_enabled: true,
    slack_webhook_url: null,
    slack_enabled: false,
    slack_mentions: true,
    slack_bookings: true,
    slack_payments: false,
  };
});

describe('Settings → Notifications', () => {
  it('saves a switch the moment it moves, with a toast, and has no page-wide Save', async () => {
    render(<NotificationSettingsSection />);
    const toggle = await screen.findByRole('switch', { name: /Team updates/ });
    expect(screen.queryByRole('button', { name: /Save preferences/ })).toBeNull();
    fireEvent.click(toggle);
    await waitFor(() => expect(state.upserts).toHaveLength(1));
    expect(state.upserts[0]).toMatchObject({ user_id: 'user-1', email_team_updates: true, email_mentions: true });
    await waitFor(() => expect(state.toasts).toContain('Notification preferences saved'));
  });

  it('has no "Connected" badge; Slack on with no webhook says nothing is sent', async () => {
    render(<NotificationSettingsSection />);
    const slack = await screen.findByRole('switch', { name: /Enable Slack notifications/ });
    expect(screen.queryByText('Connected')).toBeNull();
    expect(screen.queryByText('Disabled')).toBeNull();
    fireEvent.click(slack);
    await waitFor(() => expect(screen.getByText(/no webhook URL is saved yet/)).toBeInTheDocument());
  });

  it('gives the typed webhook URL its own Save, and reports it as unsaved until then', async () => {
    render(<NotificationSettingsSection />);
    const field = await screen.findByLabelText('Webhook URL');
    expect(screen.queryByRole('button', { name: 'Save webhook URL' })).toBeNull();
    fireEvent.change(field, { target: { value: 'https://hooks.slack.com/services/T000/B000/XXXX' } });
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save webhook URL' }));
    await waitFor(() => expect(state.upserts).toHaveLength(1));
    expect(state.upserts[0]).toMatchObject({ slack_webhook_url: 'https://hooks.slack.com/services/T000/B000/XXXX' });
  });

  it('widens the help link with the shared .link-hit area, not by making its line 40 px tall (round 4, Fable R4-8)', async () => {
    render(<NotificationSettingsSection />);
    const link = await screen.findByRole('link', { name: /Learn how/ });
    expect(link.className).not.toMatch(/min-h-\[40px\]|inline-flex|py-3/);
    expect(link.className).toContain('link-hit');
  });
});
