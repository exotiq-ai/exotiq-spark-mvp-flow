import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Conversation, TeamMessage } from '@/hooks/useTeamMessaging';

// Council round 10 → 11, area C, typing on a phone: every multi-line text box is 16 px below md so iPhone Safari
// does not zoom the page when it is tapped (fable-C R10-1); the Send button does not take focus out of the
// composer, and a send started from it leaves focus back in the composer (fable-C R10-2).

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
import { Textarea } from '@/components/ui/textarea';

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

const message: TeamMessage = {
  id: 'm1',
  conversation_id: 'g',
  sender_id: 'u2',
  content: 'Message m1',
  message_type: 'text',
  reply_to: null,
  attachments: [],
  mentions: [],
  reactions: {},
  is_edited: false,
  edited_at: null,
  is_pinned: false,
  created_at: '2026-11-20T10:01:00Z',
  sender_name: 'Sam Example',
};

const props = (over: Partial<Parameters<typeof MessageThread>[0]> = {}): Parameters<typeof MessageThread>[0] => ({
  conversation: group,
  messages: [message],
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

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

const classes = (el: Element) => el.className.split(/\s+/);

describe('multi-line text boxes on a phone (fable-C R10-1)', () => {
  it('the shared Textarea is 16 px below md and 14 px from md, like Input', () => {
    render(<Textarea aria-label="Notes" />);
    const cls = classes(screen.getByLabelText('Notes'));
    expect(cls).toContain('text-base');
    expect(cls).toContain('md:text-sm');
    expect(cls).not.toContain('text-sm');
  });

  it('the chat composer keeps that size (no text size of its own) and its one-line 40 px box', () => {
    render(<MessageThread {...props()} />);
    const cls = classes(screen.getByLabelText('Message'));
    expect(cls).toContain('text-base');
    expect(cls).toContain('md:text-sm');
    expect(cls).not.toContain('text-sm');
    expect(cls).not.toContain('text-xs');
    expect(cls).toContain('min-h-[40px]');
    expect(screen.getByLabelText('Message')).toHaveAttribute('rows', '1');
  });
});

describe('the Send button keeps focus in the composer (fable-C R10-2)', () => {
  it('pressing on Send does not move focus out of the composer', () => {
    render(<MessageThread {...props()} />);
    const box = screen.getByLabelText('Message');
    fireEvent.change(box, { target: { value: 'Car 12 is ready' } });
    // A prevented mousedown is what keeps the text box focused (and the phone keyboard up).
    expect(fireEvent.mouseDown(screen.getByRole('button', { name: 'Send message' }))).toBe(false);
  });

  it('clicking Send leaves the composer focused, while the send is in flight and after it worked', async () => {
    const send = pendingSend();
    render(<MessageThread {...props({ onSendMessage: send.fn })} />);
    const box = screen.getByLabelText('Message');
    fireEvent.change(box, { target: { value: 'Car 12 is ready' } });
    const button = screen.getByRole('button', { name: 'Send message' });
    button.focus(); // a browser that does focus the clicked button anyway
    fireEvent.click(button);
    expect(document.activeElement).toBe(box);
    await act(async () => send.answer(true));
    await waitFor(() => expect(box).toHaveValue(''));
    expect(document.activeElement).toBe(box);
  });

  it('after a failed send the composer is focused, with the text still in it', async () => {
    const send = pendingSend();
    render(<MessageThread {...props({ onSendMessage: send.fn })} />);
    const box = screen.getByLabelText('Message');
    fireEvent.change(box, { target: { value: 'Car 12 is ready' } });
    const button = screen.getByRole('button', { name: 'Send message' });
    fireEvent.click(button);
    button.focus(); // focus lands on the (now disabled) button during the send
    await act(async () => send.answer(false));
    await screen.findByRole('alert');
    expect(box).toHaveValue('Car 12 is ready');
    expect(document.activeElement).toBe(box);
  });

  it('does not take focus back from something the operator focused on purpose meanwhile', async () => {
    const send = pendingSend();
    render(
      <>
        <input aria-label="Search conversations" />
        <MessageThread {...props({ onSendMessage: send.fn })} />
      </>,
    );
    const box = screen.getByLabelText('Message');
    fireEvent.change(box, { target: { value: 'Car 12 is ready' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
    const search = screen.getByLabelText('Search conversations');
    search.focus();
    await act(async () => send.answer(true));
    await waitFor(() => expect(box).toHaveValue(''));
    expect(document.activeElement).toBe(search);
  });

  it('opening a thread does not focus the composer (no keyboard on a phone)', () => {
    render(<MessageThread {...props()} />);
    expect(document.activeElement).not.toBe(screen.getByLabelText('Message'));
  });
});
