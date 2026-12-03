import { useState, useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useTeamMessaging } from '@/hooks/useTeamMessaging';
import { useAuth } from '@/contexts/AuthContext';
import { useIsMobile } from '@/hooks/use-mobile';
import { ConversationList } from './ConversationList';
import { MessageThread } from './MessageThread';
import { NewConversationDialog } from './NewConversationDialog';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  MessageSquare, 
  ChevronLeft, 
  X,
  Minimize2,
  Maximize2
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { setTeamChatDock } from '@/lib/teamChatDock';
import { isEmptyDraft, type ThreadDraft } from '@/lib/teamChatDraft';

interface TeamMessagingProps {
  isOpen: boolean;
  onClose: () => void;
  isMinimized?: boolean;
  onToggleMinimize?: () => void;
}

export const TeamMessaging = ({
  isOpen,
  onClose,
  isMinimized,
  onToggleMinimize
}: TeamMessagingProps) => {
  const { user } = useAuth();
  const {
    conversations,
    activeConversation,
    setActiveConversation,
    messages,
    loading,
    conversationsError,
    retryConversations,
    messagesLoading,
    messagesError,
    retryMessages,
    hasOlderMessages,
    loadingOlderMessages,
    loadOlderMessages,
    teamMembers,
    sendMessage,
    createConversation,
    addReaction,
    uploadAttachment,
    // The open conversation is read only while its thread is on screen: a minimised panel keeps it loading but
    // leaves new messages unread, so the minimised bar and the header badge show them.
  } = useTeamMessaging({ threadVisible: isOpen && !isMinimized });

  const [showNewConversation, setShowNewConversation] = useState(false);
  const [showMobileThread, setShowMobileThread] = useState(false);
  // Each conversation's half-written message, kept here because the thread is unmounted when the panel is
  // minimised, closed or moved to another conversation; it is handed back when that thread mounts again.
  const draftsRef = useRef(new Map<string, ThreadDraft>());
  const saveDraft = (conversationId: string, draft: ThreadDraft) => {
    if (isEmptyDraft(draft)) draftsRef.current.delete(conversationId);
    else draftsRef.current.set(conversationId, draft);
  };

  // The panel is a dialog. On a phone it covers the whole page (`inset-0` below md), so there it is modal:
  // the page behind is not reachable, and Tab stays inside. From md up it floats over a page that stays usable.
  const panelRef = useRef<HTMLDivElement>(null);
  const isMobile = useIsMobile();
  const isFullScreen = isMobile && !isMinimized;

  // Closing the panel closes the conversation too. The hook stays mounted while the panel is closed, and an open
  // conversation is marked read as messages arrive: a closed panel must not read them for the operator (the
  // header badge has to show them).
  useEffect(() => {
    if (isOpen) return;
    setActiveConversation(null);
    setShowMobileThread(false);
  }, [isOpen, setActiveConversation]);

  // Focus moves into the panel when it opens (to the panel itself: focusing the search box would raise the
  // phone keyboard over the list), and back to where it was when the panel closes.
  useEffect(() => {
    if (!isOpen) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const frame = requestAnimationFrame(() => panelRef.current?.focus());
    return () => {
      cancelAnimationFrame(frame);
      if (previous && document.contains(previous)) previous.focus();
    };
  }, [isOpen]);

  // From md up the open panel floats over the page: say where, so the Settings save bar can stay clear of it.
  const docked = isOpen && !isMinimized && !isMobile;
  const publishDock = () => {
    const el = panelRef.current;
    if (!docked || !el) return;
    const rect = el.getBoundingClientRect();
    setTeamChatDock({ top: rect.top, left: rect.left, width: rect.width, height: rect.height });
  };
  useEffect(() => {
    if (!docked) {
      setTeamChatDock(null);
      return;
    }
    const el = panelRef.current;
    const publish = () => {
      if (!el) return;
      const rect = el.getBoundingClientRect();
      setTeamChatDock({ top: rect.top, left: rect.left, width: rect.width, height: rect.height });
    };
    publish();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(publish) : null;
    if (el) observer?.observe(el);
    window.addEventListener('resize', publish);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', publish);
      setTeamChatDock(null);
    };
  }, [docked]);

  const handlePanelKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    // Something inside already used the key (a menu, the mention picker, cancelling an edit).
    if (e.defaultPrevented) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === 'Tab' && isFullScreen && panelRef.current) {
      const focusable = Array.from(
        panelRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => el.offsetParent !== null || el === document.activeElement);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === panelRef.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };

  // Calculate total unread count
  const totalUnread = conversations.reduce((acc, c) => acc + (c.unread_count || 0), 0);

  const handleSelectConversation = (conversation: typeof activeConversation) => {
    setActiveConversation(conversation);
    setShowMobileThread(true);
  };

  const handleBackToList = () => {
    setShowMobileThread(false);
    setActiveConversation(null);
  };

  const handleCreateConversation = async (
    type: 'direct' | 'group' | 'channel',
    memberIds: string[],
    name?: string,
    description?: string,
    isCompanyWide?: boolean
  ) => {
    const conv = await createConversation(type, memberIds, name, description, isCompanyWide);
    if (conv) {
      setShowMobileThread(true);
    }
    // The dialog closes only on a conversation: on null (the hook has said why) it keeps what was typed.
    return conv;
  };

  if (!isOpen) return null;

  return (
    <>
      <AnimatePresence>
        <motion.div
          ref={panelRef}
          role="dialog"
          aria-label="Team chat"
          aria-modal={isFullScreen ? true : undefined}
          tabIndex={-1}
          onKeyDown={handlePanelKeyDown}
          initial={{ opacity: 0, y: 20, scale: 0.95 }}
          animate={isMinimized 
            ? { opacity: 1, y: 0, scale: 1, height: 56 }
            : { opacity: 1, y: 0, scale: 1, height: 'auto' }
          }
          exit={{ opacity: 0, y: 20, scale: 0.95 }}
          // The opening animation moves and scales the panel: measure it again once it has settled.
          onAnimationComplete={publishDock}
          className={cn(
            // Phone: the panel fills the screen and the body takes what the header leaves (it was a fixed
            // 500 px, which left the composer mid-screen or clipped it). From md up: a 500 px floating panel.
            "fixed z-50 shadow-2xl overflow-hidden bg-background border border-border flex flex-col focus:outline-none",
            // Minimised: a bar at the bottom right. Below md it sits above the phone's bottom bar (and the home
            // indicator), never on it; on a phone Minimize is not offered at all (Close returns to the header icon).
            isMinimized
              ? "right-4 w-64 rounded-xl bottom-[calc(6rem+env(safe-area-inset-bottom))] md:bottom-4"
              : "inset-0 md:inset-auto md:bottom-4 md:right-4 md:rounded-xl md:w-[400px] lg:w-[700px]"
          )}
        >
          {/* Header */}
          <div className="flex shrink-0 items-center justify-between px-4 py-2 md:py-3 bg-muted/50 border-b border-border">
            <div className="flex items-center gap-2">
              {showMobileThread && !isMinimized && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-10 w-10 lg:h-8 lg:w-8 lg:hidden"
                  onClick={handleBackToList}
                  aria-label="Back to conversations"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </Button>
              )}
              <MessageSquare className="h-5 w-5 text-primary" aria-hidden="true" />
              <h2 className="text-base font-semibold tracking-normal">Team chat</h2>
              {totalUnread > 0 && (
                <Badge variant="destructive" className="text-xs px-1.5 py-0">
                  {totalUnread > 99 ? '99+' : totalUnread}
                </Badge>
              )}
            </div>
            <div className="flex items-center gap-1">
              {(!isMobile || isMinimized) && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-10 w-10 lg:h-8 lg:w-8"
                  onClick={onToggleMinimize}
                  aria-label={isMinimized ? 'Expand team chat' : 'Minimize team chat'}
                >
                  {isMinimized ? <Maximize2 className="h-4 w-4" aria-hidden="true" /> : <Minimize2 className="h-4 w-4" aria-hidden="true" />}
                </Button>
              )}
              <Button
                variant="ghost"
                size="icon"
                className="h-10 w-10 lg:h-8 lg:w-8"
                onClick={onClose}
                aria-label="Close team chat"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </div>

          {/* Content */}
          {!isMinimized && (
            <div className="flex flex-1 min-h-0 md:flex-none md:h-[500px] md:max-h-[calc(100dvh-6rem)]">
              {/* Conversation List - Hidden on mobile when thread is open */}
              <div className={cn(
                "w-full lg:w-[280px] border-r border-border flex-shrink-0",
                showMobileThread && "hidden lg:block"
              )}>
                <ConversationList
                  conversations={conversations}
                  activeConversation={activeConversation}
                  onSelect={handleSelectConversation}
                  onNewConversation={() => setShowNewConversation(true)}
                  loading={loading}
                  error={conversationsError}
                  onRetry={() => void retryConversations()}
                  teamMembers={teamMembers}
                />
              </div>

              {/* Message Thread */}
              <div className={cn(
                "flex-1 min-w-0",
                !showMobileThread && "hidden lg:block"
              )}>
                {activeConversation ? (
                  <MessageThread
                    // One thread per conversation: a draft, a reply target, an edit or a search never follows the
                    // operator into the next conversation.
                    key={activeConversation.id}
                    conversation={activeConversation}
                    messages={messages}
                    loading={messagesLoading}
                    error={messagesError}
                    onRetry={() => void retryMessages()}
                    hasOlder={hasOlderMessages}
                    loadingOlder={loadingOlderMessages}
                    onLoadOlder={() => void loadOlderMessages()}
                    onSendMessage={sendMessage}
                    onReaction={addReaction}
                    onUploadAttachment={uploadAttachment}
                    teamMembers={teamMembers}
                    initialDraft={draftsRef.current.get(activeConversation.id)}
                    onDraftChange={(draft) => saveDraft(activeConversation.id, draft)}
                  />
                ) : (
                  // The panel's header already says "Team chat": the empty pane says only what to do. The one way to
                  // start a chat is the list's "New conversation" (+) button, so there is no second button here.
                  <div className="flex h-full flex-col items-center justify-center p-8 text-muted-foreground">
                    <p className="text-center text-sm">
                      {conversations.length > 0
                        ? 'Select a conversation, or start a new one with the + button.'
                        : 'Start your first conversation with the + button.'}
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}
        </motion.div>
      </AnimatePresence>

      {/* New Conversation Dialog */}
      <NewConversationDialog
        open={showNewConversation}
        onOpenChange={setShowNewConversation}
        teamMembers={teamMembers}
        onCreateConversation={handleCreateConversation}
        currentUserId={user?.id}
      />
    </>
  );
};

// Floating trigger button for opening chat
export const TeamMessagingTrigger = ({
  onClick,
  unreadCount
}: {
  onClick: () => void;
  unreadCount: number;
}) => (
  <button
    type="button"
    onClick={onClick}
    aria-label={unreadCount > 0 ? `Open team chat, ${unreadCount} unread` : 'Open team chat'}
    className="fixed bottom-24 md:bottom-4 right-4 z-40 h-14 w-14 rounded-full bg-primary text-primary-foreground shadow-lg flex items-center justify-center transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
  >
    <MessageSquare className="h-6 w-6" aria-hidden="true" />
    {unreadCount > 0 && (
      <div className="absolute -top-1 -right-1 bg-destructive text-destructive-foreground text-xs font-bold min-w-[20px] h-5 rounded-full flex items-center justify-center px-1">
        {unreadCount > 99 ? '99+' : unreadCount}
      </div>
    )}
  </button>
);

export default TeamMessaging;
