// Small display rules for the Team Chat conversation list.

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
