// Pure rules for the Team Chat composer's draft: what is kept when the thread is unmounted (Minimize, closing the
// panel, moving to another conversation), and what is left in the composer once a send has worked.

import type { Attachment, TeamMessage } from '@/hooks/useTeamMessaging';

/** What the operator has started in a conversation's composer. */
export interface ThreadDraft {
  text: string;
  attachments: Attachment[];
  replyTo: TeamMessage | null;
}

/** Nothing worth keeping: no text, no attachment, no reply target. */
export function isEmptyDraft(draft: ThreadDraft): boolean {
  return draft.text.trim() === '' && draft.attachments.length === 0 && draft.replyTo === null;
}

/**
 * What stays in the composer after a send worked. `sent` is the composer's text as it was when Send was pressed;
 * `current` is what it holds now (the operator may have kept typing while the send was in flight). The sent text is
 * taken out; anything typed after it, or in its place, stays.
 */
export function composerAfterSend(current: string, sent: string): string {
  if (current === sent) return '';
  if (sent !== '' && current.startsWith(sent)) return current.slice(sent.length).replace(/^\s+/, '');
  return current;
}
