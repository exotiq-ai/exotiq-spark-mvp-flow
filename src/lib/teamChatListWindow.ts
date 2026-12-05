// Pure rules for the Team Chat conversation list: its previews and unread counts are read from one window of the
// newest messages across all of the member's conversations. When that window came back full, a busy conversation
// can push the others out of it; this says which conversations the window cannot answer for, so the list asks the
// database about those ones alone (and only then).

/** How many of the newest messages, across all conversations, the list reads in one go. */
export const LIST_MESSAGE_WINDOW = 200;

export interface WindowMessage {
  id: string;
  conversation_id: string;
  sender_id: string;
  created_at: string;
}

export interface WindowConversation {
  id: string;
  /** When this member last read the conversation; null when never (counted as nothing unread, as before). */
  lastReadAt: string | null | undefined;
}

export interface WindowSummary<M extends WindowMessage> {
  /** The newest message of each conversation the window has one for. */
  latest: Map<string, M>;
  /** Unread counts the window answers exactly. */
  unread: Map<string, number>;
  /** Conversations with no message in a full window: their newest message has to be read on its own. */
  needLatest: string[];
  /** Conversations whose unread messages may reach past the window: they need a count of their own. */
  needCount: string[];
}

/**
 * Reads previews and unread counts from the window (newest first). A window that is not full holds every message,
 * so it answers for everything. A full window holds every message newer than its oldest one, so a conversation's
 * count is exact when the member read it at or after that point; otherwise it needs a count of its own.
 */
export function summarizeListWindow<M extends WindowMessage>(
  windowNewestFirst: M[],
  conversations: WindowConversation[],
  userId: string,
  windowSize: number = LIST_MESSAGE_WINDOW,
): WindowSummary<M> {
  const full = windowNewestFirst.length >= windowSize;
  const oldest = full ? windowNewestFirst[windowNewestFirst.length - 1]?.created_at : undefined;

  const latest = new Map<string, M>();
  for (const m of windowNewestFirst) if (!latest.has(m.conversation_id)) latest.set(m.conversation_id, m);

  const unread = new Map<string, number>();
  const needLatest: string[] = [];
  const needCount: string[] = [];
  for (const conv of conversations) {
    if (full && !latest.has(conv.id)) {
      needLatest.push(conv.id);
      continue;
    }
    const lastReadAt = conv.lastReadAt;
    if (!lastReadAt) {
      unread.set(conv.id, 0);
      continue;
    }
    if (oldest !== undefined && lastReadAt < oldest) {
      needCount.push(conv.id);
      continue;
    }
    unread.set(
      conv.id,
      windowNewestFirst.filter((m) => m.conversation_id === conv.id && m.created_at > lastReadAt && m.sender_id !== userId).length,
    );
  }
  return { latest, unread, needLatest, needCount };
}

/**
 * After a conversation's newest message was read on its own: it needs a count only when that message is newer than
 * the member's last read (otherwise nothing in it is unread).
 */
export function needsOwnCount(newestCreatedAt: string | undefined, lastReadAt: string | null | undefined): boolean {
  return Boolean(newestCreatedAt && lastReadAt && newestCreatedAt > lastReadAt);
}
