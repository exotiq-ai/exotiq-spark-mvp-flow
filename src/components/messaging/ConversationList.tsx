import { useState } from 'react';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Skeleton } from '@/components/ui/skeleton';
import { Conversation } from '@/hooks/useTeamMessaging';
import { OnlineIndicator } from './OnlineIndicator';
import { usePresence } from '@/hooks/usePresence';
import {
  Search,
  Plus,
  Hash,
  Users,
  MessageCircle,
  Megaphone,
  Image as ImageIcon,
  Paperclip,
  AlertCircle,
} from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { cn } from '@/lib/utils';
import {
  chatInitials,
  directConversationName,
  hasUnread,
  unreadBadgeText,
  lastMessagePreview,
  chatListStamp,
  chatFullStamp,
  isInactiveMember,
} from '@/lib/teamChatDisplay';

interface ConversationListProps {
  conversations: Conversation[];
  activeConversation: Conversation | null;
  onSelect: (conversation: Conversation) => void;
  onNewConversation: () => void;
  loading?: boolean;
  /** A list that failed to load, in words. Shown with Retry instead of "No conversations yet". */
  error?: string | null;
  onRetry?: () => void;
  /** Teammates with their access state: a deactivated one gets no presence dot (as in the thread header). */
  teamMembers?: ReadonlyArray<{ id: string; is_active?: boolean }>;
}

export const ConversationList = ({
  conversations,
  activeConversation,
  onSelect,
  onNewConversation,
  loading,
  error = null,
  onRetry,
  teamMembers = [],
}: ConversationListProps) => {
  const [searchQuery, setSearchQuery] = useState('');
  const { onlineUsers } = usePresence();

  // A direct conversation is named after the other person; with no name on record, their handle or email,
  // then "Former teammate" (never a bare "Direct Message", which hid who an unread message was from).
  const getConversationName = (conv: Conversation) => {
    if (conv.type === 'direct') return directConversationName(conv);
    return conv.name || 'Unnamed conversation';
  };

  const filteredConversations = conversations.filter(conv => {
    const searchLower = searchQuery.toLowerCase();
    if (getConversationName(conv).toLowerCase().includes(searchLower)) return true;
    if (conv.last_message?.content.toLowerCase().includes(searchLower)) return true;
    return false;
  });

  const getConversationIcon = (conv: Conversation) => {
    if (conv.is_company_wide) return Megaphone;
    if (conv.type === 'channel') return Hash;
    if (conv.type === 'group') return Users;
    return MessageCircle;
  };

  const getConversationAvatar = (conv: Conversation) => {
    if (conv.type === 'direct' && conv.other_user) {
      return conv.other_user.avatar_url;
    }
    return conv.avatar_url;
  };

  const getAvatarInitials = (conv: Conversation) => chatInitials(getConversationName(conv));

  if (loading) {
    return (
      <div className="flex flex-col h-full">
        <div className="p-3 border-b border-border">
          <Skeleton className="h-9 w-full" />
        </div>
        <div className="p-3 space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="flex items-center gap-3 p-2">
              <Skeleton className="h-10 w-10 rounded-full" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-3 w-48" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="p-3 border-b border-border space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold text-sm">Messages</h3>
          <Button
            variant="ghost"
            size="icon"
            className="h-10 w-10 lg:h-8 lg:w-8"
            onClick={onNewConversation}
            aria-label="New conversation"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" aria-hidden="true" />
          <Input
            aria-label="Search conversations"
            placeholder="Search conversations..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-8 h-10 lg:h-9"
          />
        </div>
      </div>

      {/* Conversation List */}
      <ScrollArea className="flex-1">
        <div className="p-2 space-y-0.5">
            {error && conversations.length === 0 ? (
              <div role="alert">
                <EmptyState
                  icon={AlertCircle}
                  title="Couldn't load conversations"
                  description={error}
                  action={onRetry ? { label: 'Retry', onClick: onRetry, variant: 'outline' } : undefined}
                  variant="inline"
                />
              </div>
            ) : filteredConversations.length === 0 ? (
              // One way to start a chat: the "New conversation" (+) button above. The empty list says so in words.
              <div className="flex flex-col items-center justify-center px-4 py-8 text-center text-muted-foreground">
                {conversations.length > 0 ? (
                  <p className="text-sm">No conversations match your search</p>
                ) : (
                  <>
                    <p className="text-sm">No conversations yet</p>
                    <p className="mt-1 text-xs">Start one with the + button above.</p>
                  </>
                )}
              </div>
            ) : (
              filteredConversations.map((conv) => {
                const Icon = getConversationIcon(conv);
                const isActive = activeConversation?.id === conv.id;
                const unread = hasUnread(conv.unread_count);
                const preview = conv.last_message ? lastMessagePreview(conv.last_message) : null;
                
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => onSelect(conv)}
                    aria-current={isActive ? "true" : undefined}
                    className={cn(
                      "w-full flex items-start gap-3 p-2.5 rounded-lg text-left transition-colors",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      isActive ? "bg-primary/10" : "hover:bg-muted"
                    )}
                  >
                    {/* Avatar */}
                    <div className="relative flex-shrink-0">
                      <Avatar className="h-10 w-10">
                        <AvatarImage src={getConversationAvatar(conv) || undefined} alt="" />
                        <AvatarFallback className={cn(
                          "text-xs",
                          conv.type === 'direct' ? "bg-muted text-muted-foreground" : "bg-primary/10 text-primary-text"
                        )}>
                          {conv.type === 'direct' ? getAvatarInitials(conv) : <Icon className="h-4 w-4" aria-hidden="true" />}
                        </AvatarFallback>
                      </Avatar>
                      {/* Online indicator for DMs; none for a deactivated teammate */}
                      {conv.type === 'direct' && conv.other_user && !isInactiveMember(teamMembers, conv.other_user.id) && (
                        <OnlineIndicator 
                          isOnline={onlineUsers.has(conv.other_user.id)}
                          size="sm"
                          className="absolute -bottom-0.5 -right-0.5"
                        />
                      )}
                      {unread && (
                        <div
                          className="absolute -top-1 -right-1 bg-destructive text-destructive-foreground text-xs font-bold min-w-[20px] h-5 px-1 rounded-full flex items-center justify-center tabular-nums"
                          aria-label={`${conv.unread_count} unread`}
                        >
                          {unreadBadgeText(conv.unread_count ?? 0)}
                        </div>
                      )}
                    </div>

                    {/* Content */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={cn(
                            "font-medium text-sm truncate",
                            unread && "font-semibold"
                          )}
                          title={getConversationName(conv)}
                        >
                          {getConversationName(conv)}
                        </span>
                        {/* A short stamp ("5m", "2h", "3d") so the name gets the room; the full date and time are
                            in the title and in the text a screen reader reads. */}
                        {conv.last_message && (
                          <time
                            dateTime={conv.last_message.created_at}
                            title={chatFullStamp(new Date(conv.last_message.created_at))}
                            className="text-xs text-muted-foreground flex-shrink-0 tabular-nums"
                          >
                            <span aria-hidden="true">{chatListStamp(new Date(conv.last_message.created_at))}</span>
                            <span className="sr-only">{chatFullStamp(new Date(conv.last_message.created_at))}</span>
                          </time>
                        )}
                      </div>
                      
                      <div className="flex items-center gap-1.5 mt-0.5">
                        {conv.is_company_wide && (
                          <Badge variant="neutral" className="text-xs font-medium px-1.5 py-0 shrink-0">
                            Company
                          </Badge>
                        )}
                        {preview ? (
                          <p className={cn(
                            "text-xs truncate min-w-0",
                            unread
                              ? "text-foreground font-medium" 
                              : "text-muted-foreground"
                          )}>
                            {preview.kind === 'image' && (
                              <ImageIcon className="inline h-3 w-3 mr-1 align-[-1px]" aria-hidden="true" />
                            )}
                            {preview.kind === 'file' && (
                              <Paperclip className="inline h-3 w-3 mr-1 align-[-1px]" aria-hidden="true" />
                            )}
                            {preview.text}
                          </p>
                        ) : (
                          <p className="text-xs text-muted-foreground">No messages yet</p>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
        </div>
      </ScrollArea>
    </div>
  );
};
