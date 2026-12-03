import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { Conversation } from '@/hooks/useTeamMessaging';

// Council round 15, implementer S: "Start a conversation".
//  - opus-C R14-1 (P2): the Channel tab's Create button was enabled in two states where creating did nothing (a
//    name with no members and not company-wide; company-wide with no name). One rule now decides both.
//  - opus-C R14-4: a refused create closed the dialog and dropped what was typed. The dialog closes only when a
//    conversation came back.
//  - opus-C R14-5: the member rows are toggles: they say whether they are pressed, are plain buttons, and show
//    the keyboard ring.

const state = vi.hoisted(() => ({
  create: (async () => null) as (...args: unknown[]) => Promise<unknown>,
  members: [
    { id: 'me', name: 'Me Example', email: 'me@example.test', avatar_url: null, is_active: true },
    { id: 'u2', name: 'Sam Example', email: 'sam@example.test', avatar_url: null, is_active: true },
    { id: 'u3', name: 'Ria Example', email: 'ria@example.test', avatar_url: null, is_active: true },
  ],
}));

vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => false }));
vi.mock('@/hooks/usePresence', () => ({ usePresence: () => ({ onlineUsers: new Set<string>() }) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/hooks/useTeamMessaging', () => ({
  useTeamMessaging: () => ({
    conversations: [],
    activeConversation: null,
    setActiveConversation: () => {},
    messages: [],
    loading: false,
    messagesLoading: false,
    teamMembers: state.members,
    sendMessage: async () => true,
    createConversation: (...args: unknown[]) => state.create(...args),
    addReaction: async () => {},
    uploadAttachment: async () => null,
  }),
}));
vi.mock('@/components/messaging/MessageThread', () => ({ MessageThread: () => null }));

import { NewConversationDialog } from '@/components/messaging/NewConversationDialog';
import { TeamMessaging } from '@/components/messaging/TeamMessaging';

const members = state.members;

const created: Conversation = {
  id: 'c-new',
  name: 'Lot crew',
  description: null,
  type: 'group',
  is_company_wide: false,
  avatar_url: null,
  created_by: 'me',
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-01T10:00:00Z',
};

const renderDialog = (onCreate: (...args: unknown[]) => Promise<unknown> = async () => created) => {
  const onOpenChange = vi.fn();
  const onCreateConversation = vi.fn(onCreate);
  render(
    <NewConversationDialog
      open
      onOpenChange={onOpenChange}
      teamMembers={members}
      onCreateConversation={onCreateConversation}
      currentUserId="me"
    />,
  );
  return { onOpenChange, onCreateConversation };
};

const openTab = async (name: 'Direct' | 'Group' | 'Channel') => {
  const tab = screen.getByRole('tab', { name: new RegExp(name) });
  fireEvent.mouseDown(tab);
  fireEvent.click(tab);
  await waitFor(() => expect(tab).toHaveAttribute('aria-selected', 'true'));
  return screen.getByRole('tabpanel');
};

const createButton = () => screen.getByRole('button', { name: /^(Create|Start chat)$/ });
// The person's row, not the Group chip's "Remove …" button.
const member = (panel: HTMLElement, name: string) =>
  within(panel).getByRole('button', { name: new RegExp(`^(?!Remove ).*${name}`) });

beforeEach(() => {
  state.create = async () => null;
  // The chips' height animation measures the page; jsdom has no scrollTo.
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
});

describe('one rule for Create (opus-C R14-1)', () => {
  it('Channel: a name with no members and not company-wide cannot be created, and pressing does nothing', async () => {
    const { onCreateConversation } = renderDialog();
    const panel = await openTab('Channel');
    fireEvent.change(within(panel).getByLabelText('Channel name'), { target: { value: '#lot' } });
    expect(createButton()).toBeDisabled();
    fireEvent.click(createButton());
    expect(onCreateConversation).not.toHaveBeenCalled();

    // A member makes it a channel that can be created.
    fireEvent.click(member(panel, 'Sam Example'));
    expect(createButton()).toBeEnabled();
  });

  it('Channel: company-wide with no name cannot be created; with a name it can', async () => {
    const { onCreateConversation } = renderDialog();
    const panel = await openTab('Channel');
    fireEvent.click(within(panel).getByRole('checkbox', { name: /Company-wide channel/ }));
    expect(createButton()).toBeDisabled();
    fireEvent.click(createButton());
    expect(onCreateConversation).not.toHaveBeenCalled();

    fireEvent.change(within(panel).getByLabelText('Channel name'), { target: { value: '#announcements' } });
    expect(createButton()).toBeEnabled();
    await act(async () => {
      fireEvent.click(createButton());
    });
    expect(onCreateConversation).toHaveBeenCalledWith('channel', [], '#announcements', '', true);
  });

  it('Channel: a blank name (spaces) is no name', async () => {
    renderDialog();
    const panel = await openTab('Channel');
    fireEvent.click(within(panel).getByRole('checkbox', { name: /Company-wide channel/ }));
    fireEvent.change(within(panel).getByLabelText('Channel name'), { target: { value: '   ' } });
    expect(createButton()).toBeDisabled();
  });

  it('Group: needs a name and at least one member', async () => {
    const { onCreateConversation } = renderDialog();
    const panel = await openTab('Group');
    expect(createButton()).toBeDisabled();
    fireEvent.change(within(panel).getByLabelText('Group name'), { target: { value: 'Lot crew' } });
    expect(createButton()).toBeDisabled();
    fireEvent.click(member(panel, 'Sam Example'));
    expect(createButton()).toBeEnabled();
    fireEvent.change(within(panel).getByLabelText('Group name'), { target: { value: '' } });
    expect(createButton()).toBeDisabled();
    fireEvent.click(createButton());
    expect(onCreateConversation).not.toHaveBeenCalled();
  });

  it('Direct: needs the one person', async () => {
    const { onCreateConversation } = renderDialog();
    const panel = screen.getByRole('tabpanel');
    expect(createButton()).toHaveTextContent('Start chat');
    expect(createButton()).toBeDisabled();
    fireEvent.click(member(panel, 'Sam Example'));
    expect(createButton()).toBeEnabled();
    await act(async () => {
      fireEvent.click(createButton());
    });
    expect(onCreateConversation).toHaveBeenCalledWith('direct', ['u2'], undefined, undefined, false);
  });
});

describe('a refused create keeps the dialog and what was typed (opus-C R14-4)', () => {
  it('stays open with the name and the people chosen, and can be tried again', async () => {
    const { onOpenChange, onCreateConversation } = renderDialog(async () => null);
    const panel = await openTab('Group');
    fireEvent.change(within(panel).getByLabelText('Group name'), { target: { value: 'Lot crew' } });
    fireEvent.click(member(panel, 'Sam Example'));
    await act(async () => {
      fireEvent.click(createButton());
    });
    expect(onCreateConversation).toHaveBeenCalledTimes(1);
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(within(panel).getByLabelText('Group name')).toHaveValue('Lot crew');
    expect(member(panel, 'Sam Example')).toHaveAttribute('aria-pressed', 'true');
    // Not stuck "in flight": Create is back.
    expect(createButton()).toBeEnabled();
  });

  it('closes once a conversation comes back', async () => {
    const { onOpenChange } = renderDialog(async () => created);
    const panel = await openTab('Group');
    fireEvent.change(within(panel).getByLabelText('Group name'), { target: { value: 'Lot crew' } });
    fireEvent.click(member(panel, 'Sam Example'));
    await act(async () => {
      fireEvent.click(createButton());
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('in the chat panel: the panel hands back what the create returned', async () => {
    render(<TeamMessaging isOpen onClose={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'New conversation' }));
    const dialog = await screen.findByRole('dialog', { name: 'Start a conversation' });
    const tab = within(dialog).getByRole('tab', { name: /Group/ });
    fireEvent.mouseDown(tab);
    fireEvent.click(tab);
    const panel = await within(dialog).findByRole('tabpanel', { name: /Group/ });
    fireEvent.change(within(panel).getByLabelText('Group name'), { target: { value: 'Lot crew' } });
    fireEvent.click(member(panel, 'Sam Example'));

    state.create = async () => null; // refused: the hook has already said why
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Create' }));
    });
    expect(screen.getByRole('dialog', { name: 'Start a conversation' })).toBeInTheDocument();
    expect(within(panel).getByLabelText('Group name')).toHaveValue('Lot crew');

    state.create = async () => created;
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Create' }));
    });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Start a conversation' })).toBeNull());
  });
});

describe('member rows are toggles (opus-C R14-5)', () => {
  const expectToggleRows = (panel: HTMLElement) => {
    for (const name of ['Sam Example', 'Ria Example']) {
      const row = member(panel, name);
      expect(row).toHaveAttribute('type', 'button');
      expect(row).toHaveAttribute('aria-pressed', 'false');
      expect(row.className.split(/\s+/)).toEqual(
        expect.arrayContaining(['focus-visible:outline-none', 'focus-visible:ring-2', 'focus-visible:ring-ring']),
      );
    }
  };

  it('Direct: one pressed at a time', async () => {
    renderDialog();
    const panel = screen.getByRole('tabpanel');
    expectToggleRows(panel);
    fireEvent.click(member(panel, 'Sam Example'));
    expect(member(panel, 'Sam Example')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(member(panel, 'Ria Example'));
    expect(member(panel, 'Ria Example')).toHaveAttribute('aria-pressed', 'true');
    expect(member(panel, 'Sam Example')).toHaveAttribute('aria-pressed', 'false');
  });

  it('Group: pressed and unpressed', async () => {
    renderDialog();
    const panel = await openTab('Group');
    expectToggleRows(panel);
    fireEvent.click(member(panel, 'Sam Example'));
    expect(member(panel, 'Sam Example')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(member(panel, 'Sam Example'));
    expect(member(panel, 'Sam Example')).toHaveAttribute('aria-pressed', 'false');
  });

  it('Channel: pressed and unpressed', async () => {
    renderDialog();
    const panel = await openTab('Channel');
    expectToggleRows(panel);
    fireEvent.click(member(panel, 'Ria Example'));
    expect(member(panel, 'Ria Example')).toHaveAttribute('aria-pressed', 'true');
  });
});
