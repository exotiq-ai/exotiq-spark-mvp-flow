import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { Conversation, TeamMessage } from '@/hooks/useTeamMessaging';

// Council round 12 → 13, area X (fable-C R12-1): a draft you come back to opens at its own height. Opening a
// conversation draws the loading skeleton first and the composer after it, with the draft already in it; the
// composer is sized again when it comes back, and when its width changes (a turned phone, a resized panel).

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

// jsdom does no layout: a box's content height is 24 px a line plus 16 px of padding, and the border is 2 px.
// The number of lines a draft wraps to is set by the test (`wrapped`), so a width change can change it.
const LINE = 24;
const PADDING = 16;
const BORDER = 2;
let wrapped: number | null = null;
let width = 300;
const lines = (value: string) => wrapped ?? Math.max(1, value.split('\n').length);
const height = (n: number) => `${n * LINE + PADDING + BORDER}px`;

// A ResizeObserver the test can fire.
let observed: Array<{ cb: ResizeObserverCallback; el: Element }> = [];
class TestResizeObserver {
  constructor(private cb: ResizeObserverCallback) {}
  observe(el: Element) { observed.push({ cb: this.cb, el }); }
  unobserve() {}
  disconnect() { observed = observed.filter((o) => o.cb !== this.cb); }
}
const resize = () => act(() => {
  for (const o of [...observed]) o.cb([], {} as ResizeObserver);
});

beforeEach(() => {
  wrapped = null;
  width = 300;
  observed = [];
  vi.stubGlobal('ResizeObserver', TestResizeObserver);
  // The observer sizes in the next frame; here the frame runs at once.
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { cb(0); return 1; });
  vi.stubGlobal('cancelAnimationFrame', () => {});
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
  Object.defineProperty(HTMLTextAreaElement.prototype, 'clientWidth', {
    configurable: true,
    get() { return width; },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const draft = (text: string) => ({ initialDraft: { text, attachments: [], replyTo: null } });

describe('a restored draft opens at its own height (fable-C R12-1)', () => {
  it('through the loading state: skeleton first, then the composer with a three-line draft', () => {
    const { rerender } = render(<MessageThread {...props({ ...draft('a\nb\nc'), loading: true })} />);
    expect(screen.queryByLabelText('Message')).toBeNull();
    rerender(<MessageThread {...props({ ...draft('a\nb\nc'), loading: false })} />);
    expect(screen.getByLabelText('Message').style.height).toBe(height(3));
  });

  it('a one-line draft after loading stays one line', () => {
    const { rerender } = render(<MessageThread {...props({ ...draft('hello'), loading: true })} />);
    rerender(<MessageThread {...props({ ...draft('hello'), loading: false })} />);
    expect(screen.getByLabelText('Message').style.height).toBe(height(1));
  });

  it('a narrower composer (a turned phone, a resized panel) takes the height of its new line count', () => {
    render(<MessageThread {...props(draft('Customer is running late, hold the car out front'))} />);
    const box = screen.getByLabelText('Message');
    expect(box.style.height).toBe(height(1));
    width = 180;
    wrapped = 3;
    resize();
    expect(box.style.height).toBe(height(3));
  });

  it('a height change alone (its own growth) does not re-measure', () => {
    render(<MessageThread {...props(draft('short'))} />);
    const box = screen.getByLabelText('Message');
    wrapped = 3; // the width is the same, so nothing is measured again
    resize();
    expect(box.style.height).toBe(height(1));
  });

  it('typing still grows the box after the loading state', () => {
    const { rerender } = render(<MessageThread {...props({ loading: true })} />);
    rerender(<MessageThread {...props({ loading: false })} />);
    const box = screen.getByLabelText('Message');
    fireEvent.change(box, { target: { value: 'a\nb' } });
    expect(box.style.height).toBe(height(2));
  });
});
