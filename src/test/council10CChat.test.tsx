import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { Conversation, TeamMessage } from '@/hooks/useTeamMessaging';
import { draftAfterSend, type ThreadDraft } from '@/lib/teamChatDraft';
import { chatListStamp, isInactiveMember } from '@/lib/teamChatDisplay';

// Council round 9 → 10, area C, the chat panel: a message sent while the operator left the thread does not come
// back as a draft (fable-C R9-1); editing an earlier message keeps the half-written reply (opus-C R9-1); a send in
// flight does not change the composer's height (fable-C R9-3); the list's time is a short stamp so names get the
// room (fable-C R9-2); no presence dot for a deactivated teammate (opus-C R9-2); the Group tab's remove-person
// button has a name and a touch area (fable-C R9-4).

const state = vi.hoisted(() => ({ online: new Set<string>() }));

vi.mock('sonner', () => ({ toast: Object.assign(() => {}, { error: () => {}, success: () => {}, info: () => {} }) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me', email: 'me@example.com' } }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
vi.mock('@/hooks/usePresence', () => ({
  usePresence: () => ({ setTyping: () => {}, getTypingUsers: () => [], onlineUsers: state.online }),
}));
vi.mock('@/hooks/useReadReceipts', () => ({ useReadReceipts: () => ({ getReaders: () => [], markAsRead: () => {} }) }));
vi.mock('@/hooks/usePinnedMessages', () => ({
  usePinnedMessages: () => ({ pinnedMessages: [], pinMessage: async () => true, unpinMessage: async () => true }),
}));
vi.mock('@/hooks/useMessageSearch', () => ({
  useMessageSearch: () => ({
    searchResults: [],
    isSearching: false,
    searchQuery: '',
    searchError: null,
    searchMessages: () => {},
    retrySearch: () => {},
    clearSearch: () => {},
  }),
}));
vi.mock('@/hooks/useMessageActions', () => ({
  useMessageActions: () => ({ editMessage: async () => true, deleteMessage: async () => true, isEditing: false, isDeleting: false }),
}));
vi.mock('@/hooks/useTeamGroups', () => ({ useTeamGroups: () => ({ groups: [] }) }));
vi.mock('@/hooks/useUserRole', () => ({ useUserRole: () => ({ role: 'owner' }) }));

import { MessageThread } from '@/components/messaging/MessageThread';
import { ConversationList } from '@/components/messaging/ConversationList';
import { NewConversationDialog } from '@/components/messaging/NewConversationDialog';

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

const pendingSend = () => {
  let answer: (sent: boolean) => void = () => {};
  const fn = vi.fn(() => new Promise<boolean>((resolve) => { answer = resolve; }));
  return { fn, answer: (sent: boolean) => answer(sent) };
};

/** The panel's draft store, as TeamMessaging keeps it: one draft per conversation, an empty one removed. */
const store = () => {
  const drafts = new Map<string, ThreadDraft>();
  return {
    drafts,
    save: (draft: ThreadDraft) => {
      if (draft.text.trim() === '' && draft.attachments.length === 0 && draft.replyTo === null) drafts.delete('g');
      else drafts.set('g', draft);
    },
  };
};

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  state.online = new Set<string>();
});

describe('leaving the thread before a send answers (fable-C R9-1)', () => {
  it('a send that worked leaves the stored draft, so it does not come back in the composer', async () => {
    const send = pendingSend();
    const drafts = store();
    const first = render(<MessageThread {...props({ onSendMessage: send.fn, onDraftChange: drafts.save })} />);
    const box = screen.getByLabelText('Message');
    fireEvent.change(box, { target: { value: 'Car 12 is ready' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    first.unmount(); // Back, another conversation, or Minimize
    expect(drafts.drafts.get('g')?.text).toBe('Car 12 is ready');
    await act(async () => send.answer(true));
    expect(drafts.drafts.has('g')).toBe(false);

    render(<MessageThread {...props({ initialDraft: drafts.drafts.get('g'), onDraftChange: drafts.save })} />);
    expect((screen.getByLabelText('Message') as HTMLTextAreaElement).value).toBe('');
  });

  it('a send that failed after the thread was left keeps the text in the draft', async () => {
    const send = pendingSend();
    const drafts = store();
    const first = render(<MessageThread {...props({ onSendMessage: send.fn, onDraftChange: drafts.save })} />);
    const box = screen.getByLabelText('Message');
    fireEvent.change(box, { target: { value: 'Car 12 is ready' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    first.unmount();
    await act(async () => send.answer(false));

    render(<MessageThread {...props({ initialDraft: drafts.drafts.get('g'), onDraftChange: drafts.save })} />);
    expect((screen.getByLabelText('Message') as HTMLTextAreaElement).value).toBe('Car 12 is ready');
  });

  it('the rule: only what was sent leaves the draft', () => {
    const photo = { url: 'https://files.example.com/a.png', name: 'a.png', type: 'image/png', size: 10 };
    const other = { ...photo, url: 'https://files.example.com/b.png', name: 'b.png' };
    expect(
      draftAfterSend(
        { text: 'Car 12 is ready and keys at the desk', attachments: [photo, other], replyTo: base[0] },
        { text: 'Car 12 is ready', attachments: [photo], replyToId: 'm1' },
      ),
    ).toEqual({ text: 'and keys at the desk', attachments: [other], replyTo: null });
    expect(
      draftAfterSend({ text: 'Other', attachments: [], replyTo: base[1] }, { text: 'Hello', attachments: [], replyToId: 'm1' }),
    ).toEqual({ text: 'Other', attachments: [], replyTo: base[1] });
  });
});

describe('editing an earlier message (opus-C R9-1)', () => {
  const startEdit = async () => {
    const [, mine] = screen.getAllByRole('button', { name: /^Message actions/ });
    fireEvent.keyDown(mine, { key: 'Enter' });
    fireEvent.click(within(await screen.findByRole('menu')).getByRole('menuitem', { name: /Edit message/ }));
    return (await screen.findByRole('textbox', { name: 'Edit your message' })) as HTMLTextAreaElement;
  };

  it('cancelling the edit puts the half-written reply back, and the stored draft is never deleted', async () => {
    const drafts = store();
    render(<MessageThread {...props({ onDraftChange: drafts.save })} />);
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Half a reply' } });
    const field = await startEdit();
    expect(field.value).toBe('Message m2');
    expect(drafts.drafts.get('g')?.text).toBe('Half a reply');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel editing' }));
    expect((screen.getByLabelText('Message') as HTMLTextAreaElement).value).toBe('Half a reply');
    expect(drafts.drafts.get('g')?.text).toBe('Half a reply');
  });

  it('saving the edit, or Escape, puts it back too', async () => {
    const drafts = store();
    render(<MessageThread {...props({ onDraftChange: drafts.save })} />);
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Half a reply' } });
    const field = await startEdit();
    fireEvent.change(field, { target: { value: 'Message m2, corrected' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save edit' }));
    });
    await waitFor(() => expect((screen.getByLabelText('Message') as HTMLTextAreaElement).value).toBe('Half a reply'));
    expect(drafts.drafts.get('g')?.text).toBe('Half a reply');

    const again = await startEdit();
    fireEvent.keyDown(again, { key: 'Escape' });
    expect((screen.getByLabelText('Message') as HTMLTextAreaElement).value).toBe('Half a reply');
  });
});

describe('a send in flight (fable-C R9-3)', () => {
  it('shows in the Send button, with a hidden status, and adds no line under the composer', async () => {
    const send = pendingSend();
    const { container } = render(<MessageThread {...props({ onSendMessage: send.fn })} />);
    const box = screen.getByLabelText('Message');
    const composer = box.closest('.border-t') as HTMLElement;
    const before = composer.children.length;
    fireEvent.change(box, { target: { value: 'Car 12 is ready' } });
    fireEvent.keyDown(box, { key: 'Enter' });

    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Sending…');
    expect(status.className).toContain('sr-only');
    expect(composer.children.length).toBe(before);
    expect(composer.querySelector('p')).toBeNull();
    const button = screen.getByRole('button', { name: 'Send message' });
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button.querySelector('.animate-spin')).not.toBeNull();

    await act(async () => send.answer(true));
    expect(screen.getByRole('status')).toHaveTextContent('');
    expect(button.querySelector('.animate-spin')).toBeNull();
    expect(container.querySelector('p[role="alert"]')).toBeNull();
  });

  it('a deactivated teammate\'s note stays put while sending, and "Not sent" still shows', async () => {
    const send = pendingSend();
    const direct: Conversation = { ...group, id: 'd', name: null, type: 'direct', other_user: { id: 'u2', name: 'Sam Example', avatar_url: null } };
    render(
      <MessageThread
        {...props({ conversation: direct, onSendMessage: send.fn, teamMembers: [{ id: 'u2', handle: 'sam', name: 'Sam Example', is_active: false }] })}
      />,
    );
    const box = screen.getByLabelText('Message');
    fireEvent.change(box, { target: { value: 'Hello' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(screen.getByText(/won't see new messages/)).toBeInTheDocument();
    await act(async () => send.answer(false));
    expect(await screen.findByRole('alert')).toHaveTextContent('Not sent');
  });
});

describe('the conversation list (fable-C R9-2, opus-C R9-2)', () => {
  const now = new Date('2026-12-02T18:00:00Z');

  it('the compact stamp', () => {
    const ago = (ms: number) => chatListStamp(new Date(now.getTime() - ms), now);
    const min = 60_000;
    const hour = 60 * min;
    const day = 24 * hour;
    expect(ago(20_000)).toBe('now');
    expect(ago(-5 * min)).toBe('now'); // a clock a little ahead
    expect(ago(5 * min)).toBe('5m');
    expect(ago(59 * min)).toBe('59m');
    expect(ago(2 * hour)).toBe('2h');
    expect(ago(23 * hour)).toBe('23h');
    expect(ago(3 * day)).toBe('3d');
    expect(ago(14 * day)).toBe('2w');
    expect(ago(20 * day)).toBe('2w');
    expect(ago(29 * day)).toBe('4w');
    expect(ago(45 * day)).toBe('1mo');
    expect(ago(335 * day)).toBe('11mo');
    expect(ago(800 * day)).toBe('2y');
  });

  const conv = (over: Partial<Conversation>): Conversation => ({
    ...group,
    id: 'c1',
    type: 'direct',
    name: null,
    other_user: { id: 'u2', name: 'Alexandra Example-Longname', avatar_url: null },
    last_message: { ...base[0], created_at: new Date(Date.now() - 20_000).toISOString() },
    ...over,
  });

  it('shows the short stamp, with the full date and time in title and in the accessible text', () => {
    render(
      <ConversationList conversations={[conv({})]} activeConversation={null} onSelect={() => {}} onNewConversation={() => {}} />,
    );
    const stamp = screen.getByText('now');
    const time = stamp.closest('time') as HTMLElement;
    expect(time).not.toBeNull();
    expect(time.getAttribute('title')).toMatch(/^[A-Z][a-z]{2} \d{1,2}, \d{4} · \d{1,2}:\d{2} [AP]M$/);
    expect(stamp).toHaveAttribute('aria-hidden', 'true');
    expect(within(time).getByText(time.getAttribute('title') as string).className).toContain('sr-only');
    expect(screen.queryByText(/ago$/)).toBeNull();
    // the name keeps its full text in a title when it is cut
    expect(screen.getByText('Alexandra Example-Longname')).toHaveAttribute('title', 'Alexandra Example-Longname');
  });

  it('no presence dot for a deactivated teammate; an active one keeps it', () => {
    const members = [
      { id: 'u2', is_active: false },
      { id: 'u3', is_active: true },
    ];
    render(
      <ConversationList
        conversations={[
          conv({}),
          conv({ id: 'c2', other_user: { id: 'u3', name: 'Sam Example', avatar_url: null } }),
        ]}
        teamMembers={members}
        activeConversation={null}
        onSelect={() => {}}
        onNewConversation={() => {}}
      />,
    );
    expect(screen.getAllByRole('img', { name: /^(Online|Offline)$/ })).toHaveLength(1);
    expect(isInactiveMember(members, 'u2')).toBe(true);
    expect(isInactiveMember(members, 'u3')).toBe(false);
    expect(isInactiveMember(members, 'unknown')).toBe(false);
    expect(isInactiveMember(members, undefined)).toBe(false);
  });
});

describe('New conversation → Group (fable-C R9-4)', () => {
  it('the remove-person button is named, 40 px to touch below lg and 24 px from lg, without a taller chip', async () => {
    render(
      <NewConversationDialog
        open
        onOpenChange={() => {}}
        onCreateConversation={async () => {}}
        currentUserId="me"
        teamMembers={[{ id: 'u2', name: 'Sam Example', email: 'sam@example.com', avatar_url: null, is_active: true }]}
      />,
    );
    const groupTab = screen.getByRole('tab', { name: /Group/ });
    fireEvent.mouseDown(groupTab);
    fireEvent.click(groupTab);
    const panel = await screen.findByRole('tabpanel');
    fireEvent.click(within(panel).getByRole('button', { name: /Sam Example/ }));
    const remove = await screen.findByRole('button', { name: 'Remove Sam Example' });
    expect(remove).toHaveAttribute('type', 'button');
    const cls = remove.className.split(/\s+/);
    // 12 px icon + 2 × 14 px padding = 40 px, given back by a negative margin (the chip keeps its height)
    // and the icon stays 8 px from the name, as before (gap 4 + margin −10 + padding 14; from lg 4 − 2 + 6)
    expect(cls).toEqual(
      expect.arrayContaining(['p-3.5', '-my-3.5', '-mr-3.5', '-ml-2.5', 'lg:p-1.5', 'lg:-my-1.5', 'lg:-mr-1.5', 'lg:-ml-0.5']),
    );
    expect(cls).not.toContain('ml-1');
    expect(remove.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    // the search boxes have names, not only placeholders
    expect(within(panel).getByRole('textbox', { name: 'Add members' })).toBeInTheDocument();
  });
});
