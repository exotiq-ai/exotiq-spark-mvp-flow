import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Attachment, Conversation, TeamMessage } from '@/hooks/useTeamMessaging';
import { composerAfterSend, isEmptyDraft } from '@/lib/teamChatDraft';

// Council round 8 → 9, area C, the thread: a slow send cannot be sent twice and text typed meanwhile survives
// (fable-C R8-1); a deactivated teammate's thread says so (fable-C R8-3); the draft is handed back to a thread that
// mounts again, and Escape in a non-empty composer does not close the panel (fable-C R8-4).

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

const direct: Conversation = {
  ...group,
  id: 'd',
  name: null,
  type: 'direct',
  other_user: { id: 'u2', name: 'Sam Example', avatar_url: null },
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

/** A send that waits until the test lets it answer. */
const pendingSend = () => {
  let answer: (sent: boolean) => void = () => {};
  const fn = vi.fn(() => new Promise<boolean>((resolve) => { answer = resolve; }));
  return { fn, answer: (sent: boolean) => answer(sent) };
};

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

describe('a slow send (fable-C R8-1)', () => {
  it('two Enters while the send is pending send once, and say "Sending…"', async () => {
    const send = pendingSend();
    render(<MessageThread {...props({ onSendMessage: send.fn })} />);
    const box = screen.getByLabelText('Message') as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: 'Car 12 is ready' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    fireEvent.keyDown(box, { key: 'Enter' });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(send.fn).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status')).toHaveTextContent('Sending…');

    await act(async () => send.answer(true));
    await waitFor(() => expect(box.value).toBe(''));
    expect(screen.queryByText('Sending…')).toBeNull();
    expect(send.fn).toHaveBeenCalledTimes(1);
  });

  it('text typed while the send is in flight survives it', async () => {
    const send = pendingSend();
    render(<MessageThread {...props({ onSendMessage: send.fn })} />);
    const box = screen.getByLabelText('Message') as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: 'Car 12 is ready' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    // the operator carries on typing after what was sent
    fireEvent.change(box, { target: { value: 'Car 12 is ready and the keys are at the desk' } });
    await act(async () => send.answer(true));
    await waitFor(() => expect(box.value).toBe('and the keys are at the desk'));

    // a whole new message typed in its place is kept as it is
    const second = pendingSend();
    const { unmount } = render(<MessageThread {...props({ conversation: { ...group, id: 'g2' }, onSendMessage: second.fn })} />);
    const box2 = screen.getAllByLabelText('Message')[1] as HTMLTextAreaElement;
    fireEvent.change(box2, { target: { value: 'First' } });
    fireEvent.keyDown(box2, { key: 'Enter' });
    fireEvent.change(box2, { target: { value: 'Something else' } });
    await act(async () => second.answer(true));
    expect(box2.value).toBe('Something else');
    unmount();
  });

  it('a failed send still keeps the text and says so', async () => {
    const send = pendingSend();
    render(<MessageThread {...props({ onSendMessage: send.fn })} />);
    const box = screen.getByLabelText('Message') as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: 'Car 12 is ready' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    await act(async () => send.answer(false));
    expect(await screen.findByRole('alert')).toHaveTextContent('Not sent');
    expect(box.value).toBe('Car 12 is ready');
    // and it can be sent again
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(send.fn).toHaveBeenCalledTimes(2);
  });

  it('a reply and its attachments go through the same guard, and only what was sent is cleared', async () => {
    const send = pendingSend();
    const photo: Attachment = { url: 'https://files.example.com/a.png', name: 'a.png', type: 'image/png', size: 10 };
    render(
      <MessageThread
        {...props({
          onSendMessage: send.fn,
          initialDraft: { text: 'See photo', attachments: [photo], replyTo: base[0] },
        })}
      />,
    );
    const box = screen.getByLabelText('Message') as HTMLTextAreaElement;
    expect(box.value).toBe('See photo');
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(send.fn).toHaveBeenCalledTimes(1);
    expect(send.fn).toHaveBeenCalledWith('See photo', [photo], [], 'm1');
    await act(async () => send.answer(true));
    await waitFor(() => expect(box.value).toBe(''));
    expect(screen.queryByRole('button', { name: 'Remove a.png' })).toBeNull();
  });

  it('the rule for what stays in the composer', () => {
    expect(composerAfterSend('Hello', 'Hello')).toBe('');
    expect(composerAfterSend('Hello ', 'Hello ')).toBe('');
    expect(composerAfterSend('Hello there', 'Hello')).toBe('there');
    expect(composerAfterSend('Other', 'Hello')).toBe('Other');
    expect(composerAfterSend('', 'Hello')).toBe('');
  });
});

describe('a deactivated teammate (fable-C R8-3)', () => {
  const members = [{ id: 'u2', handle: 'sam', name: 'Sam Example', is_active: false }];

  it('the direct thread says "Deactivated", not "Offline", and says at the composer they will not see new messages', () => {
    render(<MessageThread {...props({ conversation: direct, teamMembers: members })} />);
    expect(screen.getByText('Deactivated')).toBeInTheDocument();
    expect(screen.queryByText('Offline')).toBeNull();
    expect(screen.getByText(/won't see new messages/)).toBeInTheDocument();
    // reading the history is not blocked
    expect(screen.getByText('Message m1')).toBeInTheDocument();
  });

  it('an active teammate is shown as before', () => {
    render(<MessageThread {...props({ conversation: direct, teamMembers: [{ ...members[0], is_active: true }] })} />);
    expect(screen.getByText('Offline')).toBeInTheDocument();
    expect(screen.queryByText(/won't see new messages/)).toBeNull();
  });
});

describe('a half-written message (fable-C R8-4)', () => {
  it('is reported as it changes and handed back when the thread mounts again', () => {
    const onDraftChange = vi.fn();
    const first = render(<MessageThread {...props({ onDraftChange })} />);
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Half a thought' } });
    expect(onDraftChange).toHaveBeenLastCalledWith({ text: 'Half a thought', attachments: [], replyTo: null });
    const draft = onDraftChange.mock.lastCall?.[0];
    first.unmount();

    render(<MessageThread {...props({ initialDraft: draft })} />);
    expect((screen.getByLabelText('Message') as HTMLTextAreaElement).value).toBe('Half a thought');
  });

  it('Escape in a non-empty composer does not reach the panel; in an empty one it does', () => {
    const panelSaw: boolean[] = [];
    render(
      <div onKeyDown={(e) => panelSaw.push(e.defaultPrevented)}>
        <MessageThread {...props()} />
      </div>,
    );
    const box = screen.getByLabelText('Message');
    fireEvent.change(box, { target: { value: 'Half a thought' } });
    fireEvent.keyDown(box, { key: 'Escape' });
    fireEvent.change(box, { target: { value: '' } });
    fireEvent.keyDown(box, { key: 'Escape' });
    expect(panelSaw).toEqual([true, false]);
  });

  it('the empty-draft rule', () => {
    expect(isEmptyDraft({ text: '  ', attachments: [], replyTo: null })).toBe(true);
    expect(isEmptyDraft({ text: 'x', attachments: [], replyTo: null })).toBe(false);
    expect(isEmptyDraft({ text: '', attachments: [], replyTo: base[0] })).toBe(false);
  });
});
