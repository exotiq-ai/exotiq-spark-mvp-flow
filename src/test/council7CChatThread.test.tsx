import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { Conversation, TeamMessage } from '@/hooks/useTeamMessaging';

// Council round 6 → 7, area C: the thread's pins, jumps, replies, delete and edit; the search that crashed the
// panel; the pinned bar on touch; the list's error state; Notifications and Marketplace details.

const state = vi.hoisted(() => ({
  pinned: [] as { id: string; message_id: string; pinned_at: string; pinned_by: string; message?: { id: string; content: string; sender_name?: string } }[],
  editResult: true,
  edits: [] as { id: string; content: string }[],
  deletes: [] as string[],
  toasts: [] as string[],
}));

vi.mock('sonner', () => ({
  toast: Object.assign((m: string) => state.toasts.push(m), {
    error: (m: string) => state.toasts.push(m),
    success: (m: string) => state.toasts.push(m),
    info: (m: string) => state.toasts.push(m),
  }),
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me', email: 'me@example.com' } }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
vi.mock('@/hooks/usePresence', () => ({
  usePresence: () => ({ setTyping: () => {}, getTypingUsers: () => [], onlineUsers: new Set<string>() }),
}));
vi.mock('@/hooks/useReadReceipts', () => ({ useReadReceipts: () => ({ getReaders: () => [], markAsRead: () => {} }) }));
vi.mock('@/hooks/usePinnedMessages', () => ({
  usePinnedMessages: () => ({ pinnedMessages: state.pinned, pinMessage: async () => true, unpinMessage: async () => true }),
}));
vi.mock('@/hooks/useMessageSearch', () => ({
  useMessageSearch: () => ({ searchResults: [], isSearching: false, searchQuery: '', searchMessages: () => {}, clearSearch: () => {} }),
}));
vi.mock('@/hooks/useMessageActions', () => ({
  useMessageActions: () => ({
    editMessage: async (id: string, content: string) => {
      state.edits.push({ id, content });
      return state.editResult;
    },
    deleteMessage: async (id: string) => {
      state.deletes.push(id);
      return true;
    },
    isEditing: false,
    isDeleting: false,
  }),
}));
vi.mock('@/hooks/useTeamGroups', () => ({ useTeamGroups: () => ({ groups: [] }) }));
vi.mock('@/hooks/useUserRole', () => ({ useUserRole: () => ({ role: 'owner' }) }));

import { MessageThread } from '@/components/messaging/MessageThread';
import { MessageSearchBar } from '@/components/messaging/MessageSearchBar';
import { PinnedMessagesBar } from '@/components/messaging/PinnedMessagesBar';
import { ConversationList } from '@/components/messaging/ConversationList';

const source = (path: string) => readFileSync(resolve(__dirname, '..', path), 'utf8');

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

const message = (id: string, sender: string, minute: number, over: Partial<TeamMessage> = {}): TeamMessage => ({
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
  ...over,
});

const thread = (over: Partial<Parameters<typeof MessageThread>[0]> = {}) =>
  render(
    <MessageThread
      conversation={group}
      messages={[message('m1', 'u2', 1), message('m2', 'me', 2)]}
      onSendMessage={() => {}}
      onReaction={() => {}}
      onUploadAttachment={async () => null}
      teamMembers={[]}
      {...over}
    />,
  );

beforeEach(() => {
  state.pinned = [];
  state.editResult = true;
  state.edits = [];
  state.deletes = [];
  state.toasts = [];
  Element.prototype.scrollIntoView = vi.fn();
});

describe('message search (fable-C R6-3)', () => {
  it('shows results for a query with ( + ? * without crashing, the match marked', () => {
    const results = [message('m1', 'u2', 1, { content: 'Call +1 (480) 555 0100?' })];
    for (const query of ['+1', '(480', '?', '*']) {
      const { unmount } = render(
        <MessageSearchBar searchQuery={query} searchResults={results} isSearching={false} onSearch={() => {}} onClear={() => {}} onResultClick={() => {}} />,
      );
      fireEvent.change(screen.getByRole('textbox', { name: 'Search messages' }), { target: { value: query } });
      fireEvent.submit(screen.getByRole('textbox', { name: 'Search messages' }).closest('form')!);
      if (query !== '*') expect(screen.getByText(query, { selector: 'mark' })).toBeInTheDocument();
      unmount();
    }
    expect(source('components/messaging/MessageSearchBar.tsx')).not.toMatch(/new RegExp\(`\(\$\{query\}\)`/);
  });

  it('dates a result with its year', () => {
    render(
      <MessageSearchBar searchQuery="Call" searchResults={[message('m1', 'u2', 1, { content: 'Call me' })]} isSearching={false} onSearch={() => {}} onClear={() => {}} onResultClick={() => {}} />,
    );
    fireEvent.change(screen.getByRole('textbox', { name: 'Search messages' }), { target: { value: 'Call' } });
    fireEvent.submit(screen.getByRole('textbox', { name: 'Search messages' }).closest('form')!);
    expect(screen.getByText(/Nov 20, 2026 · /)).toBeInTheDocument();
  });
});

describe('pinned messages (fable-C R6-6, R6-8, R6-13)', () => {
  it('marks a pinned message as pinned and offers Unpin, not Pin', async () => {
    state.pinned = [{ id: 'pin-row-1', message_id: 'm1', pinned_at: '2026-11-20T11:00:00Z', pinned_by: 'me', message: { id: 'm1', content: 'Message m1', sender_name: 'Sam Example' } }];
    thread();
    expect(screen.getByText('Pinned', { selector: '.sr-only' })).toBeInTheDocument();
    const [theirs] = screen.getAllByRole('button', { name: /^Message actions/ });
    fireEvent.keyDown(theirs, { key: 'Enter' });
    const menu = await screen.findByRole('menu');
    expect(within(menu).getByRole('menuitem', { name: /Unpin message/ })).toBeInTheDocument();
    expect(within(menu).queryByRole('menuitem', { name: /^Pin message/ })).toBeNull();
  });

  it('clicking the pinned message scrolls to it and marks it', async () => {
    state.pinned = [{ id: 'pin-row-1', message_id: 'm1', pinned_at: '2026-11-20T11:00:00Z', pinned_by: 'me', message: { id: 'm1', content: 'Message m1', sender_name: 'Sam Example' } }];
    const { container } = thread();
    fireEvent.click(screen.getByRole('button', { name: /Go to pinned message/ }));
    const target = container.querySelector('#message-m1') as HTMLElement;
    await waitFor(() => expect(target).toHaveAttribute('data-highlighted'));
    expect(target.scrollIntoView).toHaveBeenCalled();
  });

  it('a pinned message older than the loaded ones says so', async () => {
    state.pinned = [{ id: 'pin-row-1', message_id: 'gone', pinned_at: '2026-11-20T11:00:00Z', pinned_by: 'me', message: { id: 'gone', content: 'Old', sender_name: 'Sam Example' } }];
    thread({ hasOlder: true, onLoadOlder: () => {} });
    fireEvent.click(screen.getByRole('button', { name: /Go to pinned message/ }));
    await waitFor(() => expect(state.toasts).toContain('That message is further back'));
  });

  it("the bar's buttons are 40 px on touch widths", () => {
    render(
      <PinnedMessagesBar
        pinnedMessages={[
          { id: 'p1', message_id: 'm1', pinned_at: '2026-11-20T11:00:00Z', pinned_by: 'me', message: { id: 'm1', content: 'One', sender_name: 'Sam' } },
          { id: 'p2', message_id: 'm2', pinned_at: '2026-11-19T11:00:00Z', pinned_by: 'me', message: { id: 'm2', content: 'Two', sender_name: 'Sam' } },
        ]}
        onUnpin={() => {}}
        onMessageClick={() => {}}
      />,
    );
    const toggle = screen.getByRole('button', { name: 'Show all pinned messages' });
    const unpin = screen.getByRole('button', { name: 'Unpin message' });
    for (const button of [toggle, unpin]) expect(button.className).toMatch(/\bh-10\b.*\bw-10\b.*\blg:h-6\b.*\blg:w-6\b/);
    fireEvent.click(toggle);
    expect(screen.getByRole('button', { name: 'Hide pinned messages' })).toHaveAttribute('aria-expanded', 'true');
    for (const button of screen.getAllByRole('button', { name: 'Unpin message' })) expect(button.className).toMatch(/\bh-10\b/);
  });
});

describe('replies (fable-C R6-4)', () => {
  it('a reply shows who and what it answered, and a tap goes there', async () => {
    const parent = message('m1', 'u2', 1, { content: 'Is the Huracan back?' });
    const { container } = thread({ messages: [parent, message('m2', 'me', 2, { reply_to: 'm1', reply_message: parent })] });
    const ref = screen.getByRole('button', { name: /Replying to Sam Example: Is the Huracan back\?/ });
    expect(ref.className).toMatch(/\bmin-h-10\b.*\blg:min-h-0\b/);
    fireEvent.click(ref);
    await waitFor(() => expect(container.querySelector('#message-m1')).toHaveAttribute('data-highlighted'));
  });
});

describe('older messages (fable-C R6-7)', () => {
  it('offers "Load older messages" at the top only when there are more', () => {
    const onLoadOlder = vi.fn();
    const { unmount } = thread({ hasOlder: true, onLoadOlder });
    const button = screen.getByRole('button', { name: 'Load older messages' });
    expect(button.className).toMatch(/\bh-10\b.*\blg:h-8\b/);
    fireEvent.click(button);
    expect(onLoadOlder).toHaveBeenCalled();
    unmount();
    thread({ hasOlder: false, onLoadOlder });
    expect(screen.queryByRole('button', { name: 'Load older messages' })).toBeNull();
  });
});

describe('delete and edit (fable-C R6-10, R6-11)', () => {
  it('"Delete message" asks first; Keep message deletes nothing', async () => {
    thread();
    const [, mine] = screen.getAllByRole('button', { name: /^Message actions/ });
    fireEvent.keyDown(mine, { key: 'Enter' });
    fireEvent.click(within(await screen.findByRole('menu')).getByRole('menuitem', { name: /Delete message/ }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Delete this message?')).toBeInTheDocument();
    expect(state.deletes).toEqual([]);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Keep message' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(state.deletes).toEqual([]);

    fireEvent.keyDown(mine, { key: 'Enter' });
    fireEvent.click(within(await screen.findByRole('menu')).getByRole('menuitem', { name: /Delete message/ }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete message' }));
    await waitFor(() => expect(state.deletes).toEqual(['m2']));
  });

  it('a failed edit keeps the edited text in the composer', async () => {
    state.editResult = false;
    thread();
    const [, mine] = screen.getAllByRole('button', { name: /^Message actions/ });
    fireEvent.keyDown(mine, { key: 'Enter' });
    fireEvent.click(within(await screen.findByRole('menu')).getByRole('menuitem', { name: /Edit message/ }));
    const field = await screen.findByRole('textbox', { name: 'Edit your message' });
    fireEvent.change(field, { target: { value: 'Message m2, corrected' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save edit' }));
    });
    expect(state.edits).toEqual([{ id: 'm2', content: 'Message m2, corrected' }]);
    expect(screen.getByRole('textbox', { name: 'Edit your message' })).toHaveValue('Message m2, corrected');
  });

  it('edit and delete failures say why (describeError), not "Failed to …"', () => {
    const actions = source('hooks/useMessageActions.ts');
    expect(actions).not.toMatch(/Failed to (edit|delete) message/);
    expect(actions).toMatch(/Couldn't save your edit: \$\{describeError\(error\)\}/);
    expect(actions).toMatch(/Couldn't delete the message: \$\{describeError\(error\)\}/);
  });
});

describe('the panel (fable-C R6-9, R6-12)', () => {
  it('gives each conversation its own thread, so a draft, reply or search never follows to the next', () => {
    expect(source('components/messaging/TeamMessaging.tsx')).toMatch(/<MessageThread\s+(\/\/[^\n]*\n\s+)*key=\{activeConversation\.id\}/);
  });

  it('a list that failed to load says so with Retry, not "No conversations yet"', () => {
    const onRetry = vi.fn();
    render(
      <ConversationList conversations={[]} activeConversation={null} onSelect={() => {}} onNewConversation={() => {}} error="permission denied" onRetry={onRetry} />,
    );
    expect(screen.getByText("Couldn't load conversations")).toBeInTheDocument();
    expect(screen.queryByText('No conversations yet')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalled();
  });
});

describe('Settings details (fable-C R6-2, opus-C R6-1)', () => {
  it('Notifications offers no switch that nothing reads', () => {
    const section = source('components/dashboard/settings/NotificationSettingsSection.tsx');
    for (const key of ['email_direct_messages', 'email_team_updates', 'push_enabled']) {
      expect(section).not.toContain(`toggle("${key}")`);
    }
    expect(section).toContain('toggle("email_mentions")');
    expect(section).not.toContain('In-app notifications');
  });

  it('Marketplace vehicle rows use the row face, with only phrasing content in the trigger', () => {
    const section = source('components/dashboard/settings/MarketplaceSection.tsx');
    const trigger = section.slice(section.indexOf('<AccordionTrigger'), section.indexOf('</AccordionTrigger>'));
    expect(trigger).toContain('font-sans');
    expect(trigger).toContain('row-title');
    expect(trigger).not.toMatch(/<p\b|<div\b/);
  });
});
