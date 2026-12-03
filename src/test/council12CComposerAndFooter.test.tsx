import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Conversation, TeamMessage } from '@/hooks/useTeamMessaging';

// Council round 11 → 12, area C: the chat composer grows with its text up to 120 px and then scrolls inside
// (fable-C R11-1); below sm the shared dialog footers keep 8 px between stacked buttons (fable-B R11-2).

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

import { Dialog, DialogContent, DialogFooter, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

const pendingSend = () => {
  let answer: (sent: boolean) => void = () => {};
  const fn = vi.fn(() => new Promise<boolean>((resolve) => { answer = resolve; }));
  return { fn, answer: (sent: boolean) => answer(sent) };
};

// jsdom does no layout: a box's content height is 24 px a line plus 16 px of padding, and the border is 2 px.
const LINE = 24;
const PADDING = 16;
const BORDER = 2;
const lines = (value: string) => Math.max(1, value.split('\n').length);

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  Object.defineProperty(HTMLTextAreaElement.prototype, 'scrollHeight', {
    configurable: true,
    get(this: HTMLTextAreaElement) { return lines(this.value) * LINE + PADDING; },
  });
  Object.defineProperty(HTMLTextAreaElement.prototype, 'clientHeight', {
    configurable: true,
    get() { return LINE + PADDING; },
  });
  Object.defineProperty(HTMLTextAreaElement.prototype, 'offsetHeight', {
    configurable: true,
    get() { return LINE + PADDING + BORDER; },
  });
});

const height = (n: number) => `${n * LINE + PADDING + BORDER}px`;
const classes = (el: Element) => el.className.split(/\s+/);

describe('the chat composer grows with its text (fable-C R11-1)', () => {
  it('one line at rest: the 40 px one-row box, and a height that fits one line', () => {
    render(<MessageThread {...props()} />);
    const box = screen.getByLabelText('Message');
    expect(box).toHaveAttribute('rows', '1');
    expect(classes(box)).toContain('min-h-[40px]');
    expect(classes(box)).toContain('max-h-[120px]');
    expect(box.style.height).toBe(height(1));
  });

  it('three lines show three lines, border included', () => {
    render(<MessageThread {...props()} />);
    const box = screen.getByLabelText('Message');
    fireEvent.change(box, { target: { value: 'Customer is late\nhold the car\nout front' } });
    expect(box.style.height).toBe(height(3));
  });

  it('stops at 120 px and scrolls inside after that', () => {
    render(<MessageThread {...props()} />);
    const box = screen.getByLabelText('Message');
    fireEvent.change(box, { target: { value: Array.from({ length: 10 }, (_, i) => `line ${i}`).join('\n') } });
    expect(box.style.height).toBe('120px');
  });

  it('shrinks back when the text is deleted', () => {
    render(<MessageThread {...props()} />);
    const box = screen.getByLabelText('Message');
    fireEvent.change(box, { target: { value: 'a\nb\nc' } });
    fireEvent.change(box, { target: { value: '' } });
    expect(box.style.height).toBe(height(1));
  });

  it('shrinks back after a send', async () => {
    const send = pendingSend();
    render(<MessageThread {...props({ onSendMessage: send.fn })} />);
    const box = screen.getByLabelText('Message');
    fireEvent.change(box, { target: { value: 'a\nb\nc' } });
    expect(box.style.height).toBe(height(3));
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
    await act(async () => send.answer(true));
    await waitFor(() => expect(box).toHaveValue(''));
    expect(box.style.height).toBe(height(1));
  });

  it('a restored draft opens at its own height', () => {
    render(<MessageThread {...props({ initialDraft: { text: 'a\nb\nc', attachments: [], replyTo: null } })} />);
    expect(screen.getByLabelText('Message').style.height).toBe(height(3));
  });
});

describe('dialog footers on a phone (fable-B R11-2)', () => {
  it('DialogFooter: 8 px between stacked buttons below sm only, the sm layout unchanged', () => {
    render(
      <Dialog open>
        <DialogContent>
          <DialogTitle>Reject expense</DialogTitle>
          <DialogDescription>Reason</DialogDescription>
          <DialogFooter data-testid="footer"><button>Cancel</button><button>Reject expense</button></DialogFooter>
        </DialogContent>
      </Dialog>,
    );
    const cls = classes(screen.getByTestId('footer'));
    expect(cls).toEqual(expect.arrayContaining(['flex', 'flex-col-reverse', 'max-sm:gap-2', 'sm:flex-row', 'sm:justify-end', 'sm:space-x-2']));
    expect(cls).not.toContain('gap-2');
  });

  it('a footer that sets its own gap keeps it at every width', () => {
    render(
      <Dialog open>
        <DialogContent>
          <DialogTitle>Details</DialogTitle>
          <DialogDescription>Booking</DialogDescription>
          <DialogFooter data-testid="footer" className="flex-col sm:flex-row gap-2"><button>Close</button></DialogFooter>
        </DialogContent>
      </Dialog>,
    );
    const cls = classes(screen.getByTestId('footer'));
    expect(cls).toContain('gap-2');
    expect(cls).not.toContain('sm:gap-0');
  });

  it('AlertDialogFooter: the same gap, and Cancel no longer adds its own margin on top of it', () => {
    render(
      <AlertDialog open>
        <AlertDialogContent>
          <AlertDialogTitle>Delete?</AlertDialogTitle>
          <AlertDialogDescription>It cannot be undone.</AlertDialogDescription>
          <AlertDialogFooter data-testid="footer">
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>,
    );
    const cls = classes(screen.getByTestId('footer'));
    expect(cls).toEqual(expect.arrayContaining(['flex-col-reverse', 'max-sm:gap-2', 'sm:flex-row', 'sm:justify-end', 'sm:space-x-2']));
    const cancel = classes(screen.getByRole('button', { name: 'Cancel' }));
    expect(cancel).not.toContain('mt-2');
    expect(cancel).not.toContain('sm:mt-0');
  });
});
