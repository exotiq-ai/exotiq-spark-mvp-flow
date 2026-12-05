import { useState, useRef, useEffect, useLayoutEffect, useMemo } from 'react';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Skeleton } from '@/components/ui/skeleton';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import { Conversation, TeamMessage, Attachment } from '@/hooks/useTeamMessaging';
import { useAuth } from '@/contexts/AuthContext';
import { usePresence } from '@/hooks/usePresence';
import { useReadReceipts } from '@/hooks/useReadReceipts';
import { usePinnedMessages } from '@/hooks/usePinnedMessages';
import { useMessageSearch } from '@/hooks/useMessageSearch';
import { useMessageActions } from '@/hooks/useMessageActions';
import { useTeamGroups } from '@/hooks/useTeamGroups';
import { useUserRole } from '@/hooks/useUserRole';
import {
  buildPickerItems,
  parseMentions,
  resolveMention,
  type MentionableMember,
  type MentionContext,
  type PickerItem,
} from '@/lib/mentions';
import { MentionPicker } from './MentionPicker';
import { MentionConfirmDialog } from './MentionConfirmDialog';
import { TypingIndicator } from './TypingIndicator';
import { OnlineIndicator } from './OnlineIndicator';
import { ReadReceipts } from './ReadReceipts';
import { PinnedMessagesBar } from './PinnedMessagesBar';
import { MessageSearchBar } from './MessageSearchBar';
import { format, isToday, isYesterday } from 'date-fns';
import { toast } from 'sonner';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Send,
  Loader2,
  Paperclip,
  Reply,
  MoreHorizontal,
  Pin,
  PinOff,
  Trash2,
  Edit,
  Hash,
  Users,
  Megaphone,
  X,
  Download,
  FileText,
  Search,
  Check,
  CheckCheck,
  AlertCircle,
  MessageSquare,
  ArrowDown,
} from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { ConfirmationDialog } from '@/components/ui/confirmation-dialog';
import { cn } from '@/lib/utils';
import { chatInitials, directConversationName, isInactiveMember } from '@/lib/teamChatDisplay';
import { followsNewest, isNearBottom } from '@/lib/teamChatThread';
import { composerAfterSend, draftAfterSend, isEmptyDraft, type ThreadDraft } from '@/lib/teamChatDraft';

interface MessageThreadProps {
  conversation: Conversation;
  messages: TeamMessage[];
  loading?: boolean;
  /** A load that failed, in words (describeError). Shown with Retry instead of the empty state. */
  error?: string | null;
  onRetry?: () => void;
  /** Older messages exist above the loaded ones (the newest page came back full). */
  hasOlder?: boolean;
  loadingOlder?: boolean;
  onLoadOlder?: () => void;
  /** Resolves false when the message was not sent (the composer then keeps it); anything else counts as sent. */
  onSendMessage: (content: string, attachments?: Attachment[], mentions?: string[], replyTo?: string) => unknown;
  onReaction: (messageId: string, emoji: string) => void;
  onUploadAttachment: (file: File) => Promise<Attachment | null>;
  teamMembers: MentionableMember[];
  /** The draft this conversation had when its thread was last on screen (Minimize, closing the panel). */
  initialDraft?: ThreadDraft;
  /** Told of every change to the draft, so it can be handed back when the thread mounts again. */
  onDraftChange?: (draft: ThreadDraft) => void;
}

const EMOJI_LIST = ['👍', '❤️', '😂', '😮', '😢', '🎉', '🔥', '✅'];

// Helper to render message content with highlighted @mentions
const renderMessageWithMentions = (
  content: string,
  ctx: MentionContext,
  isOwn: boolean,
) => {
  const mentionRegex = /@([a-zA-Z0-9_.-]{1,32})/g;
  const parts: (string | JSX.Element)[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = mentionRegex.exec(content)) !== null) {
    if (match.index > lastIndex) {
      parts.push(content.slice(lastIndex, match.index));
    }
    const ref = match[1];
    const token = resolveMention(ref, ctx);

    if (token) {
      const isInactiveUser =
        token.kind === 'user' &&
        ctx.teamMembers.find((m) => m.id === token.userIds[0])?.is_active === false;

      const tint =
        // One mention tint, whatever the kind: on your own (primary) bubble it is the light-on-primary pair.
        isOwn ? 'bg-primary-foreground/20 text-primary-foreground' : 'bg-primary/15 text-primary-text';

      parts.push(
        <span
          key={match.index}
          className={cn(
            'font-semibold px-1 rounded',
            isInactiveUser && 'opacity-60 line-through',
            tint,
          )}
          title={isInactiveUser ? 'Inactive teammate' : undefined}
        >
          {token.label}
          {isInactiveUser && ' (inactive)'}
        </span>,
      );
    } else {
      parts.push(match[0]);
    }
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < content.length) {
    parts.push(content.slice(lastIndex));
  }

  return parts.length > 0 ? parts : content;
};

const DateDivider = ({ date }: { date: Date }) => {
  let label = format(date, 'MMM d, yyyy');
  if (isToday(date)) label = 'Today';
  else if (isYesterday(date)) label = 'Yesterday';

  return (
    <div className="flex items-center gap-3 py-2">
      <div className="flex-1 h-px bg-border" />
      <span className="text-xs text-muted-foreground font-medium">{label}</span>
      <div className="flex-1 h-px bg-border" />
    </div>
  );
};

interface MessageBubbleProps {
  message: TeamMessage;
  isOwn: boolean;
  showAvatar: boolean;
  onReaction: (emoji: string) => void;
  onReply: () => void;
  onPin: () => void;
  onUnpin: () => void;
  onEdit: () => void;
  onDelete: () => void;
  isPinned: boolean;
  /** Briefly marked after a jump from a pinned message, a search result or a reply. */
  highlighted?: boolean;
  /** Takes the operator to another message in the thread (the one a reply answers). */
  onJumpTo?: (messageId: string) => void;
  mentionContext: MentionContext;
  readers: { user_id: string; read_at: string }[];
  currentUserId?: string;
}

const MessageBubble = ({
  message,
  isOwn,
  showAvatar,
  onReaction,
  onReply,
  onPin,
  onUnpin,
  onEdit,
  onDelete,
  isPinned,
  highlighted = false,
  onJumpTo,
  mentionContext,
  readers,
  currentUserId
}: MessageBubbleProps) => {
  const initials = message.sender_name?.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2) || '??';

  const renderAttachment = (attachment: Attachment, index: number) => {
    if (attachment.type.startsWith('image/')) {
      return (
        <a 
          key={index}
          href={attachment.url}
          target="_blank"
          rel="noopener noreferrer"
          className="block"
        >
          <img 
            src={attachment.url} 
            alt={attachment.name}
            className="max-w-[300px] max-h-[200px] rounded-lg object-cover"
          />
        </a>
      );
    }
    
    return (
      <a
        key={index}
        href={attachment.url}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-center gap-2 p-2 bg-muted rounded-lg hover:bg-muted/80 transition-colors"
      >
        <FileText className="h-4 w-4 text-primary" />
        <span className="text-sm truncate max-w-[150px]">{attachment.name}</span>
        <span className="text-xs text-muted-foreground">
          {(attachment.size / 1024).toFixed(1)}KB
        </span>
        <Download className="h-3 w-3 ml-auto" />
      </a>
    );
  };

  // Get other readers (exclude self)
  const otherReaders = readers.filter(r => r.user_id !== currentUserId);
  const hasBeenRead = otherReaders.length > 0;

  return (
    <div
      id={`message-${message.id}`}
      data-highlighted={highlighted ? '' : undefined}
      className={cn(
        "group flex gap-2 rounded-lg transition-colors duration-500",
        isOwn ? "flex-row-reverse" : "flex-row",
        highlighted && "bg-primary/10"
      )}
    >
      {/* Avatar */}
      <div className={cn("w-8 flex-shrink-0", !showAvatar && "invisible")}>
        {showAvatar && (
          <Avatar className="h-8 w-8">
            <AvatarImage src={message.sender_avatar || undefined} alt="" />
            <AvatarFallback className="text-xs">{initials}</AvatarFallback>
          </Avatar>
        )}
      </div>

      {/* Message Content */}
      <div className={cn("flex flex-col max-w-[70%]", isOwn && "items-end")}>
        {showAvatar && (
          <div className={cn("flex items-center gap-2 mb-1", isOwn && "flex-row-reverse")}>
            <span className="text-xs font-medium">{message.sender_name}</span>
            <span className="text-xs text-muted-foreground tabular-nums">
              {format(new Date(message.created_at), 'h:mm a')}
            </span>
          </div>
        )}

        {/* What this message replies to: the sender and the start of their message; a tap goes to it. */}
        {message.reply_message && (
          <button
            type="button"
            onClick={() => onJumpTo?.(message.reply_message!.id)}
            aria-label={`Replying to ${message.reply_message.sender_name ?? 'a message'}: ${message.reply_message.content}. Go to that message`}
            className={cn(
              "mb-1 flex min-h-10 max-w-full items-center gap-2 rounded border-l-2 border-primary/50 bg-muted/50 px-2 py-1 text-left text-xs text-muted-foreground transition-colors hover:bg-muted lg:min-h-0",
              isOwn && "flex-row-reverse text-right"
            )}
          >
            <Reply className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span className="min-w-0 truncate max-w-[220px]">
              <span className="font-medium text-foreground">{message.reply_message.sender_name}</span>{' '}
              {message.reply_message.content}
            </span>
          </button>
        )}

        {/* Bubble */}
        <div className={cn(
          "rounded-2xl px-3 py-2 relative",
          isOwn 
            ? "bg-primary text-primary-foreground rounded-tr-sm" 
            : "bg-muted rounded-tl-sm",
          isPinned && "ring-2 ring-primary/40"
        )}>
          {message.content && (
            <p className="text-sm whitespace-pre-wrap break-words">
              {renderMessageWithMentions(message.content, mentionContext, isOwn)}
            </p>
          )}
          
          {/* Attachments */}
          {message.attachments && message.attachments.length > 0 && (
            <div className="mt-2 space-y-2">
              {message.attachments.map((att, i) => renderAttachment(att, i))}
            </div>
          )}

          {message.is_edited && (
            <span className="text-xs opacity-70 ml-1">(edited)</span>
          )}

          {isPinned && (
            <>
              <Pin className="absolute -top-1 -right-1 h-3 w-3 text-primary fill-primary" aria-hidden="true" />
              <span className="sr-only">Pinned</span>
            </>
          )}
        </div>

        {/* Read receipts & Reactions row */}
        <div className={cn("flex items-center gap-2 mt-1", isOwn && "flex-row-reverse")}>
          {/* Read indicator for own messages */}
          {isOwn && (
            <div className="flex items-center">
              {hasBeenRead ? (
                <CheckCheck className="h-3 w-3 text-primary" />
              ) : (
                <Check className="h-3 w-3 text-muted-foreground" />
              )}
            </div>
          )}
          
          {/* Reactions */}
          {Object.keys(message.reactions || {}).length > 0 && (
            <div className="flex flex-wrap gap-1">
              {Object.entries(message.reactions).map(([emoji, userIds]) => (
                <Button
                  key={emoji}
                  variant="outline"
                  size="sm"
                  className="h-10 px-2.5 text-xs tabular-nums lg:h-6 lg:px-1.5"
                  onClick={() => onReaction(emoji)}
                >
                  {emoji} {userIds.length}
                </Button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Actions: one "Message actions" button beside every message, always in place, so nothing in the thread
          moves and Tab reaches it. 40 px on touch widths; from lg (a pointer) it fades in on hover or focus. */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className={cn(
              "h-10 w-10 shrink-0 self-center text-muted-foreground lg:h-7 lg:w-7",
              "lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100 lg:focus-visible:opacity-100",
              "data-[state=open]:opacity-100",
            )}
            aria-label={`Message actions${message.sender_name ? `, message from ${message.sender_name}` : ''}`}
          >
            <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align={isOwn ? "end" : "start"} className="w-56">
          <DropdownMenuItem onSelect={onReply}>
            <Reply className="h-4 w-4 mr-2" aria-hidden="true" />
            Reply
          </DropdownMenuItem>
          {isPinned ? (
            <DropdownMenuItem onSelect={onUnpin}>
              <PinOff className="h-4 w-4 mr-2" aria-hidden="true" />
              Unpin message
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem onSelect={onPin}>
              <Pin className="h-4 w-4 mr-2" aria-hidden="true" />
              Pin message
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuLabel className="py-1 text-xs font-normal text-muted-foreground">React</DropdownMenuLabel>
          <div className="flex flex-wrap gap-1 px-1 pb-1">
            {EMOJI_LIST.map((emoji) => (
              <DropdownMenuItem
                key={emoji}
                onSelect={() => onReaction(emoji)}
                aria-label={`React with ${emoji}`}
                className="h-10 w-10 justify-center p-0 text-lg lg:h-8 lg:w-8"
              >
                {emoji}
              </DropdownMenuItem>
            ))}
          </div>
          {isOwn && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={onEdit}>
                <Edit className="h-4 w-4 mr-2" aria-hidden="true" />
                Edit message
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onDelete} className="text-destructive-text focus:text-destructive-text">
                <Trash2 className="h-4 w-4 mr-2" aria-hidden="true" />
                Delete message
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
};

export const MessageThread = ({
  conversation,
  messages,
  loading,
  error = null,
  onRetry,
  hasOlder = false,
  loadingOlder = false,
  onLoadOlder,
  onSendMessage,
  onReaction,
  onUploadAttachment,
  teamMembers,
  initialDraft,
  onDraftChange,
}: MessageThreadProps) => {
  const { user } = useAuth();
  const [newMessage, setNewMessage] = useState(initialDraft?.text ?? '');
  const [attachments, setAttachments] = useState<Attachment[]>(initialDraft?.attachments ?? []);
  const [replyTo, setReplyTo] = useState<TeamMessage | null>(initialDraft?.replyTo ?? null);
  const [isUploading, setIsUploading] = useState(false);
  const [isSending, setIsSending] = useState(false);
  // One send at a time: checked at the top of every path that sends (Enter, the Send button, the mention
  // confirmation), set before the request and cleared when it answers. State alone is a render late.
  const sendingRef = useRef(false);
  // The last send failed: what was typed, the attachments and the reply target are still in the composer.
  const [sendFailed, setSendFailed] = useState(false);
  // Newer messages arrived below while the operator was reading older ones.
  const [newBelow, setNewBelow] = useState(false);
  const [showMentionPopup, setShowMentionPopup] = useState(false);
  const [mentionSearch, setMentionSearch] = useState('');
  const [mentionIndex, setMentionIndex] = useState(0);
  const [cursorPosition, setCursorPosition] = useState(0);
  const [showSearch, setShowSearch] = useState(false);
  const [editingMessage, setEditingMessage] = useState<TeamMessage | null>(null);
  const [pendingDelete, setPendingDelete] = useState<TeamMessage | null>(null);
  // A jump waits for the thread to be on screen (a search result closes the search first), then marks the message.
  const [pendingJumpId, setPendingJumpId] = useState<string | null>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Use new hooks
  const { setTyping, getTypingUsers, onlineUsers } = usePresence(conversation.id);
  const { getReaders, markAsRead } = useReadReceipts(conversation.id);
  const { pinnedMessages, pinMessage, unpinMessage } = usePinnedMessages(conversation.id);
  const { searchResults, isSearching, searchQuery, searchError, searchMessages, retrySearch, clearSearch } = useMessageSearch(conversation.id);
  const { editMessage, deleteMessage, isEditing, isDeleting } = useMessageActions();
  const { groups } = useTeamGroups();
  const { role: currentUserRole } = useUserRole();

  // Confirmation modal state
  const [pendingSendRecipients, setPendingSendRecipients] = useState<
    { id: string; name: string; avatar_url?: string | null }[] | null
  >(null);
  const [pendingHasGroupMention, setPendingHasGroupMention] = useState(false);

  // Get typing users for this conversation
  const typingUsers = getTypingUsers(conversation.id);
  const typingNames = typingUsers
    .filter(id => id !== user?.id)
    .map(id => teamMembers.find(m => m.id === id)?.name?.split(' ')[0] || 'Someone')
    .filter(Boolean);

  // Build the mention context (members + groups + conversation members)
  const conversationMemberIds = useMemo(
    () => (conversation.members || []).map((m) => m.user_id),
    [conversation.members],
  );
  const mentionContext: MentionContext = useMemo(
    () => ({
      conversationMemberIds,
      teamMembers,
      groups: groups.map((g) => ({ slug: g.slug, name: g.name, member_ids: g.member_ids })),
    }),
    [conversationMemberIds, teamMembers, groups],
  );

  const canMentionAll =
    currentUserRole === 'owner' || currentUserRole === 'admin';

  // Autocomplete items
  const pickerItems: PickerItem[] = useMemo(
    () => buildPickerItems(mentionSearch, mentionContext, canMentionAll, user?.id),
    [mentionSearch, mentionContext, canMentionAll, user?.id],
  );



  // The element that scrolls is the scroll area's viewport, not its root.
  const viewport = () =>
    scrollRef.current?.querySelector<HTMLElement>('[data-radix-scroll-area-viewport]') ?? scrollRef.current;

  // Whether the operator is at the newest message, kept as they scroll (read before new content changes it).
  const nearBottomRef = useRef(true);
  useEffect(() => {
    const el = viewport();
    if (!el) return;
    const onScroll = () => {
      nearBottomRef.current = isNearBottom(el);
      if (nearBottomRef.current) setNewBelow(false);
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
    // The scroller exists once the thread has loaded (the loading state draws skeletons instead).
  }, [loading]);

  // The thread opens on the newest message, and follows a new one only when the operator was already there (or
  // sent it). Reading older messages, they stay where they are and a "New messages" jump appears. When older
  // messages are added above, the operator stays where they were.
  const lastShownRef = useRef<{ first?: string; last?: string; fromBottom: number }>({ fromBottom: 0 });
  useLayoutEffect(() => {
    const el = viewport();
    if (!el || showSearch) return;
    const first = messages[0]?.id;
    const last = messages[messages.length - 1]?.id;
    const previous = lastShownRef.current;
    if (last === previous.last && first !== previous.first && previous.last !== undefined) {
      el.scrollTop = el.scrollHeight - previous.fromBottom;
    } else if (last !== previous.last && last !== undefined) {
      const follow = followsNewest({
        firstShow: previous.last === undefined,
        nearBottom: nearBottomRef.current,
        newestIsOwn: messages[messages.length - 1]?.sender_id === user?.id,
      });
      if (follow) {
        el.scrollTop = el.scrollHeight;
        nearBottomRef.current = true;
        setNewBelow(false);
      } else {
        setNewBelow(true);
      }
    }
    lastShownRef.current = { first, last, fromBottom: el.scrollHeight - el.scrollTop };
  }, [messages, showSearch, user?.id, loading]);

  // The composer grows with its text up to 120 px (about five lines), then scrolls inside; it shrinks back when
  // the text is deleted or sent. A restored draft or an edit opens at its own height: the composer is drawn after
  // the thread's loading state, so it is sized again when loading ends, and again when its width changes (a turned
  // phone, a resized panel). scrollHeight leaves out the border, so it is added back (a one-line box stays 42 px
  // at 16 px type). If the thread was at its newest message, it stays there while the composer takes the room.
  useLayoutEffect(() => {
    const box = textareaRef.current;
    if (!box) return;
    const fit = () => {
      const before = box.style.height;
      box.style.height = 'auto';
      const border = box.offsetHeight - box.clientHeight;
      box.style.height = `${Math.min(box.scrollHeight + border, 120)}px`;
      if (box.style.height !== before && nearBottomRef.current) {
        const el = viewport();
        if (el) el.scrollTop = el.scrollHeight;
      }
    };
    fit();
    if (typeof ResizeObserver === 'undefined') return;
    let width = box.clientWidth;
    let frame = 0;
    // Sized in the next frame, so changing the box inside the observer's own callback never loops.
    const observer = new ResizeObserver(() => {
      if (box.clientWidth === width) return; // its own growth changes the height only
      width = box.clientWidth;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fit);
    });
    observer.observe(box);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [newMessage, loading]);

  const jumpToNewest = () => {
    const el = viewport();
    if (el) el.scrollTop = el.scrollHeight;
    nearBottomRef.current = true;
    setNewBelow(false);
  };

  const loadOlder = () => {
    const el = viewport();
    if (el) lastShownRef.current = { ...lastShownRef.current, fromBottom: el.scrollHeight - el.scrollTop };
    onLoadOlder?.();
  };

  // Mark messages as read when viewing
  useEffect(() => {
    if (messages.length > 0 && user) {
      const lastMessage = messages[messages.length - 1];
      if (lastMessage.sender_id !== user.id) {
        markAsRead(lastMessage.id);
      }
    }
  }, [messages, user, markAsRead]);

  // Handle typing indicator
  useEffect(() => {
    if (newMessage.length > 0) {
      setTyping(true);
    } else {
      setTyping(false);
    }
  }, [newMessage, setTyping]);

  // The draft is kept above the thread (per conversation), so Minimize or closing the panel does not lose it. An
  // edit in progress is not a draft.
  const onDraftChangeRef = useRef(onDraftChange);
  onDraftChangeRef.current = onDraftChange;
  // Edit puts the old message in the composer: the half-written reply is set aside here and put back when the
  // edit is saved or cancelled. While an edit is open, the set-aside text is the draft.
  const draftAsideRef = useRef('');
  const draftReady = useRef(false);
  useEffect(() => {
    // The first run is the draft the thread was handed: nothing changed yet.
    if (!draftReady.current) {
      draftReady.current = true;
      return;
    }
    onDraftChangeRef.current?.({ text: editingMessage ? draftAsideRef.current : newMessage, attachments, replyTo });
  }, [newMessage, attachments, replyTo, editingMessage]);

  // The composer as last drawn, and whether the thread is still on screen: a send can answer after the operator
  // left the thread (Back, another conversation, Minimize), and what it sent must still leave the stored draft.
  const latestRef = useRef({ text: newMessage, attachments, replyTo, editing: editingMessage !== null });
  latestRef.current = { text: newMessage, attachments, replyTo, editing: editingMessage !== null };
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // The composer is cleared only once the message was sent. A refused or offline send keeps the text, the
  // attachments and the reply target, and says so beside the composer (the hook's toast says why).
  // The composer stays editable while a send is in flight; once it worked, only what was sent is taken out of it
  // (text typed meanwhile, an attachment added or another reply target chosen stay).
  // Focus back in the composer after a send: only when it was lost to nothing or to the Send button (which is
  // disabled while sending), never taken from a field or dialog the operator chose meanwhile.
  const sendButtonRef = useRef<HTMLButtonElement>(null);
  const refocusComposer = () => {
    const box = textareaRef.current;
    if (!box || !mountedRef.current) return;
    const active = document.activeElement;
    if (active === box) return;
    if (active && active !== document.body && active !== sendButtonRef.current) return;
    box.focus();
  };

  const performSend = async (recipientIds: string[]) => {
    if (sendingRef.current) return;
    sendingRef.current = true;
    const sentText = newMessage;
    const sentAttachments = attachments;
    const sentReplyId = replyTo?.id;
    setIsSending(true);
    setSendFailed(false);
    setShowMentionPopup(false);
    let sent: unknown;
    try {
      sent = await onSendMessage(sentText.trim(), sentAttachments, recipientIds, sentReplyId);
    } catch {
      sent = false;
    } finally {
      sendingRef.current = false;
      setIsSending(false);
    }
    if (sent === false) {
      // A thread that was left keeps the text in the stored draft (the hook's toast says it was not sent).
      setSendFailed(true);
      refocusComposer();
      return;
    }
    const sentDraft = { text: sentText, attachments: sentAttachments, replyToId: sentReplyId };
    if (!mountedRef.current) {
      // The thread was left before the send answered: take what was sent out of the stored draft directly.
      const latest = latestRef.current;
      onDraftChangeRef.current?.(
        draftAfterSend(
          { text: latest.editing ? draftAsideRef.current : latest.text, attachments: latest.attachments, replyTo: latest.replyTo },
          sentDraft,
        ),
      );
      return;
    }
    const sentUrls = new Set(sentAttachments.map((a) => a.url));
    // An edit opened meanwhile holds the old message in the composer: the sent text comes out of the set-aside draft.
    if (latestRef.current.editing) draftAsideRef.current = composerAfterSend(draftAsideRef.current, sentText);
    else setNewMessage((current) => composerAfterSend(current, sentText));
    setAttachments((current) => current.filter((a) => !sentUrls.has(a.url)));
    setReplyTo((current) => (current?.id === sentReplyId ? null : current));
    refocusComposer();
  };

  // Saving or cancelling an edit puts the set-aside draft back in the composer.
  const endEdit = () => {
    setEditingMessage(null);
    setNewMessage(draftAsideRef.current);
    draftAsideRef.current = '';
  };

  const handleSend = async () => {
    if (sendingRef.current) return;
    if (!newMessage.trim() && attachments.length === 0) return;

    // Handle edit mode
    if (editingMessage) {
      // A refused or offline save keeps what was typed, so the operator can try again.
      sendingRef.current = true;
      try {
        const saved = await editMessage(editingMessage.id, newMessage.trim());
        if (saved) endEdit();
      } finally {
        sendingRef.current = false;
      }
      return;
    }

    const { tokens, recipientIds } = parseMentions(
      newMessage,
      mentionContext,
      user?.id,
    );

    const hasGroupMention = tokens.some(
      (t) => t.kind === 'all' || t.kind === 'role' || t.kind === 'group',
    );

    // Confirm if blast radius is large or any group/role/@all mention is used
    if (hasGroupMention || recipientIds.length > 3) {
      const recipients = recipientIds
        .map((id) => {
          const m = teamMembers.find((tm) => tm.id === id);
          return m ? { id, name: m.name, avatar_url: m.avatar_url } : null;
        })
        .filter(Boolean) as { id: string; name: string; avatar_url?: string | null }[];
      setPendingHasGroupMention(hasGroupMention);
      setPendingSendRecipients(recipients);
      return;
    }

    void performSend(recipientIds);
  };

  const handleMessageChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const value = e.target.value;
    const cursor = e.target.selectionStart || 0;
    setNewMessage(value);
    setSendFailed(false);
    setCursorPosition(cursor);

    const textBeforeCursor = value.slice(0, cursor);
    const atMatch = textBeforeCursor.match(/@([a-zA-Z0-9_.-]*)$/);

    if (atMatch) {
      setMentionSearch(atMatch[1]);
      setShowMentionPopup(true);
      setMentionIndex(0);
    } else {
      setShowMentionPopup(false);
      setMentionSearch('');
    }
  };

  const insertMention = (item: PickerItem) => {
    const textBeforeCursor = newMessage.slice(0, cursorPosition);
    const textAfterCursor = newMessage.slice(cursorPosition);

    const atMatch = textBeforeCursor.match(/@([a-zA-Z0-9_.-]*)$/);
    if (atMatch) {
      const beforeMention = textBeforeCursor.slice(0, atMatch.index);
      const newText = beforeMention + '@' + item.ref + ' ' + textAfterCursor;
      setNewMessage(newText);

      const newCursorPos = beforeMention.length + item.ref.length + 2;
      setTimeout(() => {
        if (textareaRef.current) {
          textareaRef.current.setSelectionRange(newCursorPos, newCursorPos);
          textareaRef.current.focus();
        }
      }, 0);
    }

    setShowMentionPopup(false);
    setMentionSearch('');
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (showMentionPopup && pickerItems.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setMentionIndex(prev => (prev + 1) % pickerItems.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setMentionIndex(prev => (prev - 1 + pickerItems.length) % pickerItems.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        insertMention(pickerItems[mentionIndex]);
        return;
      }
      if (e.key === 'Escape') {
        // Handled here: the chat panel's own Escape (close the panel) must not also fire.
        e.preventDefault();
        setShowMentionPopup(false);
        return;
      }
    }
    
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }

    if (e.key === 'Escape' && editingMessage) {
      // Cancels the edit only; the panel stays open.
      e.preventDefault();
      endEdit();
      return;
    }

    if (e.key === 'Escape' && !isEmptyDraft({ text: newMessage, attachments, replyTo })) {
      // A half-written message is not thrown away by Escape: the panel stays open (Close still closes it, and
      // the draft is kept for when it opens again).
      e.preventDefault();
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;

    setIsUploading(true);
    const newAttachments: Attachment[] = [];

    for (const file of Array.from(files)) {
      const attachment = await onUploadAttachment(file);
      if (attachment) {
        newAttachments.push(attachment);
      }
    }

    setAttachments(prev => [...prev, ...newAttachments]);
    setIsUploading(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const removeAttachment = (index: number) => {
    setAttachments(prev => prev.filter((_, i) => i !== index));
  };

  const handleEditMessage = (message: TeamMessage) => {
    // Set the half-written reply aside (once: moving from one edit to another keeps the first one's draft).
    if (!editingMessage) draftAsideRef.current = newMessage;
    setEditingMessage(message);
    setNewMessage(message.content);
    textareaRef.current?.focus();
  };

  // Deleting removes the message for everyone, so it asks first.
  const confirmDelete = async () => {
    const target = pendingDelete;
    setPendingDelete(null);
    if (target) await deleteMessage(target.id);
  };

  const handlePinMessage = async (messageId: string) => {
    await pinMessage(messageId);
  };

  const handleUnpinMessage = async (messageId: string) => {
    await unpinMessage(messageId);
  };

  // The messages that are pinned (a pin row's own id is not the message's).
  const pinnedMessageIds = new Set(pinnedMessages.map(m => m.message_id));

  // Go to a message: from a pinned message, a search result or a reply. One that is not loaded says so.
  const jumpToMessage = (messageId: string) => {
    if (showSearch) {
      setShowSearch(false);
      clearSearch();
    }
    setPendingJumpId(messageId);
  };
  useEffect(() => {
    if (!pendingJumpId || showSearch) return;
    setPendingJumpId(null);
    const element = messages.some((m) => m.id === pendingJumpId)
      ? document.getElementById(`message-${pendingJumpId}`)
      : null;
    if (!element) {
      toast.info(
        hasOlder ? 'That message is further back' : 'That message is no longer in this conversation',
        hasOlder ? { description: 'Use "Load older messages" at the top of the thread to reach it.' } : undefined,
      );
      return;
    }
    element.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    setHighlightedId(pendingJumpId);
  }, [pendingJumpId, showSearch, messages, hasOlder]);
  useEffect(() => {
    if (!highlightedId) return;
    const timer = setTimeout(() => setHighlightedId(null), 2000);
    return () => clearTimeout(timer);
  }, [highlightedId]);

  // Decide which messages to display
  const displayMessages = showSearch && searchQuery ? searchResults : messages;

  // Group messages by date
  const groupedMessages: { date: Date; messages: TeamMessage[] }[] = [];
  let currentDate: string | null = null;

  displayMessages.forEach(msg => {
    const msgDate = format(new Date(msg.created_at), 'yyyy-MM-dd');
    if (msgDate !== currentDate) {
      currentDate = msgDate;
      groupedMessages.push({ date: new Date(msg.created_at), messages: [msg] });
    } else {
      groupedMessages[groupedMessages.length - 1].messages.push(msg);
    }
  });

  const getConversationIcon = () => {
    if (conversation.is_company_wide) return Megaphone;
    if (conversation.type === 'channel') return Hash;
    if (conversation.type === 'group') return Users;
    return null;
  };

  const Icon = getConversationIcon();

  // Check if the other user in DM is online
  const isOtherUserOnline = conversation.type === 'direct' && 
    conversation.other_user?.id && 
    onlineUsers.has(conversation.other_user.id);
  // A direct chat with a teammate whose access was removed: the history stays readable, but they will not see
  // anything new, so the thread says so instead of "Offline".
  const otherDeactivated =
    conversation.type === 'direct' && isInactiveMember(teamMembers, conversation.other_user?.id);

  if (loading) {
    return (
      <div className="flex-1 flex flex-col">
        <div className="p-4 border-b border-border">
          <Skeleton className="h-6 w-40" />
        </div>
        <div className="flex-1 p-4 space-y-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className={cn("flex gap-2", i % 2 === 0 && "flex-row-reverse")}>
              <Skeleton className="h-8 w-8 rounded-full" />
              <Skeleton className="h-16 w-48 rounded-2xl" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col h-full">
      {/* Header */}
      <div className="p-3 border-b border-border flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="relative">
            <Avatar className="h-9 w-9">
              <AvatarImage src={conversation.type === 'direct' ? conversation.other_user?.avatar_url || undefined : conversation.avatar_url || undefined} alt="" />
              <AvatarFallback>
                {Icon ? <Icon className="h-4 w-4" aria-hidden="true" /> : chatInitials(directConversationName(conversation)) || 'C'}
              </AvatarFallback>
            </Avatar>
            {conversation.type === 'direct' && !otherDeactivated && (
              <OnlineIndicator 
                isOnline={isOtherUserOnline}
                size="sm"
                className="absolute -bottom-0.5 -right-0.5"
              />
            )}
          </div>
          <div>
            <h3 className="font-semibold text-sm flex items-center gap-2">
              {conversation.type === 'direct'
                ? directConversationName(conversation)
                : conversation.name}
              {conversation.is_company_wide && (
                <Badge variant="neutral" className="px-1.5 py-0 text-xs font-medium">
                  Company-wide
                </Badge>
              )}
            </h3>
            {conversation.type !== 'direct' && conversation.members && (
              <p className="text-xs text-muted-foreground">
                {conversation.members.length} members
              </p>
            )}
            {conversation.type === 'direct' && (
              <p className="text-xs text-muted-foreground">
                {otherDeactivated ? 'Deactivated' : isOtherUserOnline ? 'Online' : 'Offline'}
              </p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1">
          <Button 
            variant="ghost"
            size="icon"
            className={cn("h-10 w-10 lg:h-8 lg:w-8", showSearch && "bg-muted text-foreground")}
            aria-label={showSearch ? "Close message search" : "Search messages"}
            aria-pressed={showSearch}
            onClick={() => {
              setShowSearch(!showSearch);
              if (showSearch) clearSearch();
            }}
          >
            <Search className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {/* Search Bar */}
      <AnimatePresence>
        {showSearch && (
          <MessageSearchBar
            searchQuery={searchQuery}
            searchResults={searchResults}
            isSearching={isSearching}
            searchError={searchError}
            onRetry={() => void retrySearch()}
            onSearch={searchMessages}
            onClear={clearSearch}
            onResultClick={jumpToMessage}
          />
        )}
      </AnimatePresence>

      {/* Pinned Messages */}
      {pinnedMessages.length > 0 && !showSearch && (
        <PinnedMessagesBar 
          pinnedMessages={pinnedMessages}
          onUnpin={handleUnpinMessage}
          onMessageClick={jumpToMessage}
        />
      )}

      {/* Messages */}
      <ScrollArea className="flex-1" ref={scrollRef}>
        <div className="p-4 space-y-4">
          {/* The thread loads its newest page; when there is more, the top says so and loads the page before. */}
          {hasOlder && onLoadOlder && displayMessages.length > 0 && !(showSearch && searchQuery) && (
            <div className="flex justify-center">
              <Button
                variant="ghost"
                size="sm"
                className="h-10 text-primary-text lg:h-8"
                onClick={loadOlder}
                disabled={loadingOlder}
                aria-busy={loadingOlder || undefined}
              >
                {loadingOlder ? 'Loading older messages…' : 'Load older messages'}
              </Button>
            </div>
          )}
          {groupedMessages.map((group, groupIndex) => (
            <div key={groupIndex}>
              <DateDivider date={group.date} />
              <div className="space-y-3">
                {group.messages.map((msg, msgIndex) => {
                  const prevMsg = msgIndex > 0 ? group.messages[msgIndex - 1] : null;
                  const showAvatar = !prevMsg || prevMsg.sender_id !== msg.sender_id;
                  const readers = getReaders(msg.id);
                  
                  return (
                    <MessageBubble
                      key={msg.id}
                      message={msg}
                      isOwn={msg.sender_id === user?.id}
                      showAvatar={showAvatar}
                      onReaction={(emoji) => onReaction(msg.id, emoji)}
                      onReply={() => setReplyTo(msg)}
                      onPin={() => handlePinMessage(msg.id)}
                      onUnpin={() => handleUnpinMessage(msg.id)}
                      onEdit={() => handleEditMessage(msg)}
                      onDelete={() => setPendingDelete(msg)}
                      isPinned={pinnedMessageIds.has(msg.id)}
                      highlighted={highlightedId === msg.id}
                      onJumpTo={jumpToMessage}
                      mentionContext={mentionContext}
                      readers={readers}
                      currentUserId={user?.id}
                    />
                  );
                })}
              </div>
            </div>
          ))}
          
          {displayMessages.length === 0 && (
            // The house empty state; a load that failed says so with Retry, never "No messages yet".
            error && !(showSearch && searchQuery) ? (
              <div role="alert">
                <EmptyState
                  icon={AlertCircle}
                  title="Couldn't load messages"
                  description={error}
                  action={onRetry ? { label: 'Retry', onClick: onRetry, variant: 'outline' } : undefined}
                  variant="inline"
                />
              </div>
            ) : showSearch && searchQuery && searchError ? (
              // A search that failed says so with Retry; it never reads as "No messages found".
              <div role="alert">
                <EmptyState
                  icon={AlertCircle}
                  title="Couldn't search messages"
                  description={searchError}
                  action={{ label: 'Retry', onClick: () => void retrySearch(), variant: 'outline' }}
                  variant="inline"
                />
              </div>
            ) : showSearch && searchQuery ? (
              <EmptyState icon={Search} title="No messages found" description="Try a different word." variant="inline" />
            ) : (
              <EmptyState icon={MessageSquare} title="No messages yet" description="Write the first one below." variant="inline" />
            )
          )}
        </div>
      </ScrollArea>

      {/* Newer messages arrived while the operator was reading older ones: one tap goes to them. */}
      {newBelow && !showSearch && (
        <div className="relative h-0 shrink-0">
          <Button
            variant="outline"
            size="sm"
            className="absolute bottom-3 left-1/2 h-10 -translate-x-1/2 gap-1.5 rounded-full bg-background shadow-md lg:h-8"
            onClick={jumpToNewest}
          >
            <ArrowDown className="h-4 w-4" aria-hidden="true" />
            New messages
          </Button>
        </div>
      )}

      {/* Typing Indicator */}
      <AnimatePresence>
        {typingNames.length > 0 && (
          <TypingIndicator names={typingNames} />
        )}
      </AnimatePresence>

      {/* Reply Preview */}
      <AnimatePresence>
        {replyTo && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="px-4 py-2 bg-muted/50 border-t border-border"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm">
                <Reply className="h-4 w-4 text-primary" />
                <span className="text-muted-foreground">Replying to</span>
                <span className="font-medium">{replyTo.sender_name}</span>
              </div>
              <Button variant="ghost" size="icon" className="h-10 w-10 lg:h-6 lg:w-6" onClick={() => setReplyTo(null)} aria-label="Cancel reply">
                <X className="h-3 w-3" aria-hidden="true" />
              </Button>
            </div>
            <p className="text-xs text-muted-foreground truncate ml-6">{replyTo.content}</p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Edit Preview */}
      <AnimatePresence>
        {editingMessage && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="px-4 py-2 bg-muted/60 border-t border-border"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm">
                <Edit className="h-4 w-4 text-primary" aria-hidden="true" />
                <span className="text-primary-text font-medium">Editing message</span>
              </div>
              <Button variant="ghost" size="icon" className="h-10 w-10 lg:h-6 lg:w-6" aria-label="Cancel editing" onClick={endEdit}>
                <X className="h-3 w-3" aria-hidden="true" />
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Attachment Preview */}
      <AnimatePresence>
        {attachments.length > 0 && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="px-4 py-2 bg-muted/30 border-t border-border"
          >
            <div className="flex flex-wrap gap-2">
              {attachments.map((att, index) => (
                <div
                  key={index}
                  className="relative group"
                >
                  {att.type.startsWith('image/') ? (
                    <img src={att.url} alt={att.name} className="h-16 w-16 object-cover rounded-lg" />
                  ) : (
                    <div className="h-16 w-16 bg-muted rounded-lg flex items-center justify-center">
                      <FileText className="h-6 w-6 text-muted-foreground" />
                    </div>
                  )}
                  <Button
                    variant="destructive"
                    size="icon"
                    // Always shown on touch widths (no hover there); `.link-hit` gives it a 40 px touch area.
                    className="link-hit h-6 w-6 absolute -top-1 -right-1 transition-opacity lg:h-5 lg:w-5 lg:opacity-0 lg:group-hover:opacity-100 lg:focus-visible:opacity-100"
                    onClick={() => removeAttachment(index)}
                    aria-label={`Remove ${att.name}`}
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </Button>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Input */}
      <div className="p-3 border-t border-border relative">
        {/* Mention Autocomplete Popup */}
        <AnimatePresence>
          {showMentionPopup && pickerItems.length > 0 && (
            <MentionPicker
              items={pickerItems}
              activeIndex={mentionIndex}
              onPick={insertMention}
            />
          )}
        </AnimatePresence>

        <div className="flex items-end gap-2">
          <input
            type="file"
            ref={fileInputRef}
            className="hidden"
            multiple
            accept="image/*,.pdf,.doc,.docx,.txt"
            onChange={handleFileSelect}
          />
          <Button
            variant="ghost"
            size="icon"
            className="h-10 w-10 lg:h-9 lg:w-9 flex-shrink-0"
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading}
            aria-label="Attach a file"
          >
            {isUploading ? (
              <div className="h-4 w-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            ) : (
              <Paperclip className="h-4 w-4" />
            )}
          </Button>
          <Textarea
            ref={textareaRef}
            value={newMessage}
            onChange={handleMessageChange}
            onKeyDown={handleKeyDown}
            aria-label={editingMessage ? "Edit your message" : "Message"}
            // Short enough for one line in the narrowest composer (about 250 px on a phone).
            placeholder={editingMessage ? "Edit your message" : "Message — @ to mention"}
            // Editing keeps the composer's own colours: the blue "Editing message" line above and the "Save edit"
            // name mark the state (amber is for status, and a white check on it is about 2:1).
            className="min-h-[40px] max-h-[120px] resize-none"
            rows={1}
          />
          <Button
            size="icon"
            className="h-10 w-10 lg:h-9 lg:w-9 flex-shrink-0"
            ref={sendButtonRef}
            aria-label={editingMessage ? "Save edit" : "Send message"}
            // Pressing Send does not take focus out of the composer, so a phone keyboard stays up.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              refocusComposer();
              void handleSend();
            }}
            disabled={(!newMessage.trim() && attachments.length === 0) || isEditing || isDeleting || isSending}
            aria-busy={isSending || undefined}
          >
            {editingMessage ? (
              <Check className="h-4 w-4" />
            ) : isSending ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="h-4 w-4" />
            )}
          </Button>
          {/* A send in flight shows in the Send button: no line is added under the composer, so the box and the
              button do not move on every send. Screen readers hear it from this status, always present. */}
          <span role="status" className="sr-only">
            {isSending ? 'Sending…' : ''}
          </span>
        </div>
        {sendFailed ? (
          <p role="alert" className="mt-2 flex items-center gap-1.5 text-xs text-destructive-text">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Not sent. Your message is still here, so you can try again.
          </p>
        ) : otherDeactivated ? (
          <p className="mt-2 text-xs text-muted-foreground">
            {directConversationName(conversation)} was deactivated and won't see new messages.
          </p>
        ) : null}
      </div>

      <ConfirmationDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
        title="Delete this message?"
        description="It is removed for everyone in this conversation. This can't be undone."
        confirmText="Delete message"
        cancelText="Keep message"
        onConfirm={() => void confirmDelete()}
        variant="destructive"
      />

      {/* Mention confirmation */}
      <MentionConfirmDialog
        open={pendingSendRecipients !== null}
        recipients={pendingSendRecipients || []}
        hasGroupMention={pendingHasGroupMention}
        onConfirm={() => {
          const ids = (pendingSendRecipients || []).map((r) => r.id);
          setPendingSendRecipients(null);
          setPendingHasGroupMention(false);
          void performSend(ids);
        }}
        onCancel={() => {
          setPendingSendRecipients(null);
          setPendingHasGroupMention(false);
        }}
      />
    </div>
  );
};
