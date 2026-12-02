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
