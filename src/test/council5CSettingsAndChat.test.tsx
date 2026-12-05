import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import {
  DRAFT_RESTORED_NOTICE,
  clearDraft,
  draftKeptNotice,
  draftStep,
  draftStorageKey,
  keepDraftOnUnmount,
  readDraft,
  writeDraft,
} from '@/lib/settingsDraft';
import { saveBarPlacement, setTeamChatDock } from '@/lib/teamChatDock';
import {
  UnsavedChangesProvider,
  useReportUnsavedChanges,
} from '@/components/dashboard/settings/UnsavedChangesContext';
import { GuardedLink } from '@/components/dashboard/settings/GuardedLink';
import { SettingsSaveBar, SettingsSection } from '@/components/dashboard/settings/SettingsSection';
import { onSubmitKey } from '@/lib/submitOnEnter';
import { MessageThread } from '@/components/messaging/MessageThread';
import type { Conversation, TeamMessage } from '@/hooks/useTeamMessaging';

// Council round 4, area C.

const toasts = vi.hoisted(() => [] as string[]);
vi.mock('sonner', () => ({ toast: (message: string) => toasts.push(message) }));

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/hooks/usePresence', () => ({
  usePresence: () => ({ setTyping: () => {}, getTypingUsers: () => [], onlineUsers: new Set<string>() }),
}));
vi.mock('@/hooks/useReadReceipts', () => ({ useReadReceipts: () => ({ getReaders: () => [], markAsRead: () => {} }) }));
vi.mock('@/hooks/usePinnedMessages', () => ({
  usePinnedMessages: () => ({ pinnedMessages: [], pinMessage: async () => {}, unpinMessage: async () => {} }),
}));
vi.mock('@/hooks/useMessageSearch', () => ({
  useMessageSearch: () => ({
    searchResults: [],
    isSearching: false,
    searchQuery: '',
    searchMessages: () => {},
    clearSearch: () => {},
  }),
}));
vi.mock('@/hooks/useMessageActions', () => ({
  useMessageActions: () => ({ editMessage: async () => {}, deleteMessage: async () => {}, isEditing: false, isDeleting: false }),
}));
vi.mock('@/hooks/useTeamGroups', () => ({ useTeamGroups: () => ({ groups: [] }) }));
vi.mock('@/hooks/useUserRole', () => ({ useUserRole: () => ({ role: 'owner' }) }));

beforeEach(() => {
  sessionStorage.clear();
  toasts.length = 0;
  setTeamChatDock(null);
});

const memoryStore = () => {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
    map,
  };
};

// fable-C R4-1 (P2): a way out of a dirty form that cannot ask first keeps the edits for this tab.
describe('the settings draft rule', () => {
  it('waits for the saved values, restores once, then writes while dirty and clears when clean', () => {
    expect(draftStep({ restorePending: true, ready: false, dirty: false })).toBe('wait');
    expect(draftStep({ restorePending: true, ready: true, dirty: false })).toBe('restore');
    expect(draftStep({ restorePending: false, ready: true, dirty: true })).toBe('write');
    expect(draftStep({ restorePending: false, ready: true, dirty: false })).toBe('clear');
  });

  it('keeps the draft on unmount only when edits are left behind without a choice', () => {
    expect(keepDraftOnUnmount({ dirty: true, leaving: false })).toBe(true);
    expect(keepDraftOnUnmount({ dirty: true, leaving: true })).toBe(false);
    expect(keepDraftOnUnmount({ dirty: false, leaving: false })).toBe(false);
  });

  it('stores one draft per key, reads it back, ignores junk, and clears it', () => {
    const store = memoryStore();
    writeDraft(store, 'business:t1', { taxRate: '8.5' });
    expect(readDraft(store, 'business:t1')).toEqual({ taxRate: '8.5' });
    expect(readDraft(store, 'business:t2')).toBeNull();
    store.setItem(draftStorageKey('profile:u1'), '{not json');
    expect(readDraft(store, 'profile:u1')).toBeNull();
    clearDraft(store, 'business:t1');
    expect(readDraft(store, 'business:t1')).toBeNull();
    expect(readDraft(null, 'business:t1')).toBeNull();
  });

  it('says the edits were kept, not lost', () => {
    expect(draftKeptNotice('Business', true)).toBe("Your changes to Business aren't saved yet. They'll be back when you return.");
    expect(draftKeptNotice('Business', false)).toBe("Your changes to Business weren't saved");
  });
});

const DraftForm = ({ saved = '' }: { saved?: string }) => {
  const [value, setValue] = useState(saved);
  useReportUnsavedChanges<string>(value !== saved, {
    label: 'Business',
    save: async () => true,
    draft: { key: 'business:t1', value, ready: true, restore: setValue, differs: (d) => d !== saved },
  });
  return <input aria-label="Tax rate" value={value} onChange={(e) => setValue(e.target.value)} />;
};

describe('a dirty form left by the navigation', () => {
  it('keeps the edits, and puts them back with a note when the operator returns', async () => {
    const first = render(<DraftForm />);
    fireEvent.change(screen.getByLabelText('Tax rate'), { target: { value: '8.5' } });
    first.unmount();
    expect(toasts).toContain(draftKeptNotice('Business', true));
    expect(readDraft(sessionStorage, 'business:t1')).toBe('8.5');

    render(<DraftForm />);
    await waitFor(() => expect(screen.getByLabelText('Tax rate')).toHaveValue('8.5'));
    expect(toasts).toContain(DRAFT_RESTORED_NOTICE);
  });

  it('clears the draft once the form matches what is stored again', async () => {
    render(<DraftForm />);
    fireEvent.change(screen.getByLabelText('Tax rate'), { target: { value: '8.5' } });
    expect(readDraft(sessionStorage, 'business:t1')).toBe('8.5');
    fireEvent.change(screen.getByLabelText('Tax rate'), { target: { value: '' } });
    expect(readDraft(sessionStorage, 'business:t1')).toBeNull();
  });

  it('does not restore a draft that changes nothing', async () => {
    writeDraft(sessionStorage, 'business:t1', '');
    render(<DraftForm />);
    await waitFor(() => expect(readDraft(sessionStorage, 'business:t1')).toBeNull());
    expect(toasts).not.toContain(DRAFT_RESTORED_NOTICE);
  });
});

describe('a link inside a dirty form', () => {
  const page = () =>
    render(
      <MemoryRouter initialEntries={['/dashboard/settings?tab=business']}>
        <UnsavedChangesProvider>
          <Routes>
            <Route
              path="/dashboard/settings"
              element={
                <>
                  <DraftForm />
                  <GuardedLink to="/dashboard/fleet?tab=pricing">Fleet → Pricing</GuardedLink>
                </>
              }
            />
            <Route path="/dashboard/fleet" element={<p>Fleet page</p>} />
          </Routes>
        </UnsavedChangesProvider>
      </MemoryRouter>,
    );

  it('asks first; Keep editing stays on the form', async () => {
    page();
    fireEvent.change(screen.getByLabelText('Tax rate'), { target: { value: '8.5' } });
    fireEvent.click(screen.getByRole('link', { name: 'Fleet → Pricing' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('Save your changes to Business?');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(screen.getByLabelText('Tax rate')).toHaveValue('8.5');
    expect(screen.queryByText('Fleet page')).toBeNull();
  });

  it('Discard goes, drops the draft and does not toast', async () => {
    page();
    fireEvent.change(screen.getByLabelText('Tax rate'), { target: { value: '8.5' } });
    fireEvent.click(screen.getByRole('link', { name: 'Fleet → Pricing' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Discard changes' }));
    expect(await screen.findByText('Fleet page')).toBeInTheDocument();
    expect(readDraft(sessionStorage, 'business:t1')).toBeNull();
    expect(toasts).toHaveLength(0);
  });

  it('goes at once when nothing changed', async () => {
    page();
    fireEvent.click(screen.getByRole('link', { name: 'Fleet → Pricing' }));
    expect(await screen.findByText('Fleet page')).toBeInTheDocument();
  });
});

// fable-C R4-6 / R4-7: the Business save bar is clear of the chat panel, announced, and Enter saves.
describe('the save bar', () => {
  it('keeps its own place with no chat panel, and on a phone', () => {
    expect(saveBarPlacement(null, { width: 1440, height: 900 })).toEqual({ kind: 'default' });
    expect(saveBarPlacement({ top: 300, left: 0, width: 375, height: 500 }, { width: 375, height: 812 })).toEqual({
      kind: 'default',
    });
  });

  it('sits directly above an open chat panel, the same width; stacked on the narrow tablet panel', () => {
    expect(saveBarPlacement({ top: 324, left: 724, width: 700, height: 560 }, { width: 1440, height: 900 })).toEqual({
      kind: 'above-chat',
      style: { bottom: 588, right: 16, width: 700 },
      stacked: false,
    });
    const tablet = saveBarPlacement({ top: 448, left: 352, width: 400, height: 560 }, { width: 768, height: 1024 });
    expect(tablet).toMatchObject({ kind: 'above-chat', stacked: true });
  });

  it('is drawn over the panel when the window is too short to fit above it', () => {
    expect(saveBarPlacement({ top: 40, left: 724, width: 700, height: 560 }, { width: 1440, height: 620 })).toEqual({
      kind: 'over-chat',
    });
  });

  it('has a live region that is mounted before the words appear', () => {
    const view = render(<SettingsSaveBar unsaved={false} onSave={() => {}} />);
    const live = view.container.querySelector('[aria-live="polite"]');
    expect(live).not.toBeNull();
    expect(live).toHaveTextContent('');
    view.rerender(<SettingsSaveBar unsaved onSave={() => {}} />);
    expect(view.container.querySelector('[aria-live="polite"]')).toBe(live);
    expect(live).toHaveTextContent('Unsaved changes');
  });

  it('moves above the chat panel while it is open', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 900 });
    act(() => setTeamChatDock({ top: 324, left: 724, width: 700, height: 560 }));
    render(<SettingsSaveBar unsaved onSave={() => {}} />);
    const bar = screen.getByRole('region', { name: 'Unsaved changes' });
    expect(bar.style.bottom).toBe('588px');
    expect(bar.className).not.toContain('md:left-1/2');
  });

  it('Enter in a one-line field saves; a textarea keeps Enter for a new line', () => {
    const save = vi.fn();
    render(
      <div onKeyDown={onSubmitKey(save)}>
        <input aria-label="Tax label" />
        <textarea aria-label="Pickup instructions" />
      </div>,
    );
    fireEvent.keyDown(screen.getByLabelText('Pickup instructions'), { key: 'Enter' });
    expect(save).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByLabelText('Tax label'), { key: 'Enter' });
    expect(save).toHaveBeenCalledTimes(1);
  });
});

// fable-C R4-10: a section title without a description is centred on the line it shares with its action.
describe('section header', () => {
  it('centres title and action when there is no description', () => {
    render(<SettingsSection title="Go-live checklist" action={<button type="button">Show</button>} />);
    const row = screen.getByRole('heading', { name: 'Go-live checklist' }).parentElement?.parentElement as HTMLElement;
    expect(row.className).toContain('sm:items-center');
    expect(row.className).not.toContain('sm:items-start');
  });
});

// fable-C R4-2, R4-3, R4-11: message actions are always in place and keyboard-reachable; touch sizes; alt text.
const conversation: Conversation = {
  id: 'c1',
  type: 'group',
  name: 'Lot crew',
  description: null,
  avatar_url: null,
  is_company_wide: false,
  created_by: 'me',
  created_at: '2026-11-01T10:00:00Z',
  updated_at: '2026-11-01T10:00:00Z',
  members: [],
} as unknown as Conversation;

const message = (over: Partial<TeamMessage>): TeamMessage =>
  ({
    id: 'm1',
    conversation_id: 'c1',
    sender_id: 'u2',
    sender_name: 'Sam Example',
    sender_avatar: 'https://example.com/a.png',
    content: 'Car 12 is back',
    attachments: [],
    mentions: [],
    reactions: { '👍': ['u3'] },
    is_edited: false,
    created_at: '2026-11-02T10:00:00Z',
    ...over,
  }) as unknown as TeamMessage;

describe('chat thread', () => {
  const thread = () =>
    render(
      <MessageThread
        conversation={conversation}
        messages={[message({}), message({ id: 'm2', sender_id: 'me', sender_name: 'Me Example', reactions: {} })]}
        onSendMessage={() => {}}
        onReaction={() => {}}
        onUploadAttachment={async () => null}
        teamMembers={[]}
      />,
    );

  it('gives every message a "Message actions" button without a hover, 40 px on touch widths', () => {
    thread();
    const buttons = screen.getAllByRole('button', { name: /^Message actions/ });
    expect(buttons).toHaveLength(2);
    for (const button of buttons) {
      expect(button.className).toMatch(/\bh-10\b/);
      expect(button.className).toMatch(/\bw-10\b/);
      expect(button).not.toHaveAttribute('tabindex', '-1');
    }
  });

  it('opens a menu with reply, pin and reactions; edit and delete on your own message only', async () => {
    thread();
    const [theirs, mine] = screen.getAllByRole('button', { name: /^Message actions/ });
    // The keyboard path: Enter on the focused button opens the menu.
    fireEvent.keyDown(theirs, { key: 'Enter' });
    let menu = await screen.findByRole('menu');
    expect(within(menu).getByRole('menuitem', { name: /Reply/ })).toBeInTheDocument();
    expect(within(menu).getByRole('menuitem', { name: /Pin message/ })).toBeInTheDocument();
    expect(within(menu).getByRole('menuitem', { name: 'React with 👍' })).toBeInTheDocument();
    expect(within(menu).queryByRole('menuitem', { name: /Delete message/ })).toBeNull();
    fireEvent.keyDown(menu, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());

    fireEvent.keyDown(mine, { key: 'Enter' });
    menu = await screen.findByRole('menu');
    expect(within(menu).getByRole('menuitem', { name: /Edit message/ })).toBeInTheDocument();
    expect(within(menu).getByRole('menuitem', { name: /Delete message/ })).toBeInTheDocument();
  });

  it('sizes reaction chips for touch below lg', () => {
    thread();
    expect(screen.getByRole('button', { name: /👍 1/ }).className).toMatch(/\bh-10\b.*\blg:h-6\b/);
  });
});
