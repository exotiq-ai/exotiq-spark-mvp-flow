// Small display rules for the Team Chat conversation list.

import { differenceInMonths, format } from 'date-fns';

/** True only when there is at least one unread message. Always a boolean: `count && count > 0` evaluates
 *  to the number 0 for a read conversation, and React prints it. */
export function hasUnread(count: number | null | undefined): boolean {
  return (count ?? 0) > 0;
}

export function unreadBadgeText(count: number): string {
  return count > 99 ? '99+' : String(count);
}

export type MessagePreviewKind = 'image' | 'file' | 'text';

export function lastMessagePreview(message: {
  message_type?: string | null;
  content: string;
}): { kind: MessagePreviewKind; text: string } {
  if (message.message_type === 'image') return { kind: 'image', text: 'Image' };
  if (message.message_type === 'file') return { kind: 'file', text: 'File' };
  return { kind: 'text', text: message.content };
}

/**
 * The name of a direct conversation: the other person. When their profile has no name (or can no longer be
 * read) the list used to say "Direct Message", so an unread message had no sender. Fall back to their handle,
 * then their email, then "Former teammate" for a member whose record is gone.
 */
export function directConversationName(conversation: {
  other_user?: { id: string; name?: string | null } | null;
  members?: ReadonlyArray<{ user_id: string; user_email?: string | null; user_handle?: string | null }> | null;
}): string {
  const other = conversation.other_user;
  const name = (other?.name ?? '').trim();
  // "Unknown" is the messaging hook's placeholder for a profile without a name, not a name.
  if (name && name !== 'Unknown') return name;
  const member = other ? conversation.members?.find((m) => m.user_id === other.id) : undefined;
  const handle = (member?.user_handle ?? '').trim().replace(/^@/, '');
  if (handle) return `@${handle}`;
  const email = (member?.user_email ?? '').trim();
  if (email) return email;
  return 'Former teammate';
}

/** Up to two initials for an avatar: "Alex Example" → "AE", "alex@example.com" → "A". */
export function chatInitials(name: string): string {
  return name
    .replace(/^@/, '')
    .split(/\s+/)
    .map((part) => part[0] ?? '')
    .join('')
    .toUpperCase()
    .slice(0, 2);
}

/**
 * The conversation list's time: the short stamp chat lists use, so a teammate's name gets the room in the 280 px
 * list ("20 days ago" cut names short). "now", "5m", "2h", "3d", "2w", "11mo", "2y". A time a little ahead of this
 * device's clock reads "now".
 */
export function chatListStamp(date: Date, now: Date = new Date()): string {
  const minutes = Math.floor((now.getTime() - date.getTime()) / 60_000);
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  if (days < 30) return `${Math.floor(days / 7)}w`;
  const months = Math.max(1, differenceInMonths(now, date));
  if (months < 12) return `${months}mo`;
  return `${Math.floor(months / 12)}y`;
}

/** The full date and time behind the short stamp, for its `title` and for screen readers. */
export function chatFullStamp(date: Date): string {
  return format(date, 'MMM d, yyyy · h:mm a');
}

/**
 * A teammate whose access was removed (`is_active: false`). They get no presence dot, in the list or the thread
 * header: grey reads as "offline, will be back". Someone not in the list (or no id) is not treated as inactive.
 */
export function isInactiveMember(
  teamMembers: ReadonlyArray<{ id: string; is_active?: boolean }>,
  userId: string | null | undefined,
): boolean {
  if (!userId) return false;
  return teamMembers.find((m) => m.id === userId)?.is_active === false;
}
