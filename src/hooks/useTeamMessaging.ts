import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useTeam } from '@/contexts/TeamContext';
import { toast } from 'sonner';
import { buildMessageAttachmentPath } from './teamMessagingPaths';
import { describeError } from '@/lib/describeError';

/** How many messages a thread loads: the newest ones. */
const MESSAGE_PAGE = 100;

// One listener list per page: when any copy of the hook marks a conversation read, every copy (the chat panel's
// list and the header's unread badge) clears that conversation's count.
const readListeners = new Set<(conversationId: string) => void>();
function announceConversationRead(conversationId: string) {
  readListeners.forEach((listener) => listener(conversationId));
}
function subscribeConversationRead(listener: (conversationId: string) => void) {
  readListeners.add(listener);
  return () => {
    readListeners.delete(listener);
  };
}

export interface Conversation {
  id: string;
  name: string | null;
  description: string | null;
  type: 'direct' | 'group' | 'channel';
  is_company_wide: boolean;
  avatar_url: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  // Computed
  unread_count?: number;
  last_message?: TeamMessage;
  members?: ConversationMember[];
  other_user?: {
    id: string;
    name: string;
    avatar_url: string | null;
  };
}

export interface ConversationMember {
  id: string;
  conversation_id: string;
  user_id: string;
  role: 'admin' | 'member';
  last_read_at: string;
  notifications_enabled: boolean;
  joined_at: string;
  // Joined
  user_name?: string;
  user_email?: string;
  user_avatar?: string | null;
}

export interface TeamMessage {
  id: string;
  conversation_id: string;
  sender_id: string;
  content: string;
  message_type: 'text' | 'image' | 'file' | 'system';
  reply_to: string | null;
  attachments: Attachment[];
  mentions: string[];
  reactions: Record<string, string[]>;
  is_edited: boolean;
  edited_at: string | null;
  is_pinned: boolean;
  created_at: string;
  // Computed
  sender_name?: string;
  sender_avatar?: string | null;
  reply_message?: TeamMessage;
}

export interface Attachment {
  url: string;
  name: string;
  type: string;
  size: number;
}

export const useTeamMessaging = () => {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversation, setActiveConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<TeamMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [messagesError, setMessagesError] = useState<string | null>(null);
  const [teamMembers, setTeamMembers] = useState<{ id: string; name: string; email: string; avatar_url: string | null; handle: string | null; role: string | null; is_active: boolean }[]>([]);
  const { user } = useAuth();
  const { currentTeam } = useTeam();
  const currentTeamId = currentTeam?.id || null;
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  // Fetch team members scoped to current user's team only.
  // Returns active + recently-inactive members so old @mentions can be rendered
  // with an "(inactive)" tag; the picker filters to active-only.
  const fetchTeamMembers = useCallback(async () => {
    if (!user || !currentTeamId) return;

    const { data, error } = await supabase
      .from('team_members')
      .select('user_id, role, is_active, profiles(id, full_name, email, avatar_url, handle)')
      .eq('team_id', currentTeamId);

    if (!error && data) {
      setTeamMembers(data
        .filter(tm => tm.profiles)
        .map(tm => {
          const p = tm.profiles as unknown as { id: string; full_name: string | null; email: string; avatar_url: string | null; handle: string | null };
          return {
            id: p.id,
            name: p.full_name || p.email,
            email: p.email,
            avatar_url: p.avatar_url,
            handle: p.handle,
            role: (tm as { role?: string }).role ?? null,
            is_active: (tm as { is_active?: boolean }).is_active !== false,
          };
        })
      );
    }
  }, [user?.id, currentTeamId]);

  // Fetch all conversations for current user (batched, no N+1)
  const fetchConversations = useCallback(async () => {
    if (!user) return;

    try {
      // Get conversations where user is a member
      const { data: memberConvs, error: memberError } = await supabase
        .from('conversation_members')
        .select('conversation_id')
        .eq('user_id', user.id);

      if (memberError) throw memberError;

      const convIds = memberConvs?.map(m => m.conversation_id) || [];

      // Also get company-wide conversations SCOPED TO CURRENT TEAM
      const companyQuery = supabase
        .from('team_conversations')
        .select('*')
        .eq('is_company_wide', true);

      if (currentTeamId) {
        companyQuery.eq('team_id', currentTeamId);
      }

      const { data: companyConvs, error: companyError } = await companyQuery;

      if (companyError) throw companyError;

      // Get user's conversations
      let userConvs: Conversation[] = [];
      if (convIds.length > 0) {
        const { data, error } = await supabase
          .from('team_conversations')
          .select('*')
          .in('id', convIds);

        if (error) throw error;
        userConvs = (data || []) as Conversation[];
      }

      // Merge and dedupe
      const allConvs = [...userConvs, ...(companyConvs || []).filter(c => !convIds.includes(c.id))] as Conversation[];
      const allConvIds = allConvs.map(c => c.id);

      if (allConvIds.length === 0) {
        setConversations([]);
        return;
      }

      // Batch: fetch all members for all conversations in one query
      const { data: allMembers } = await supabase
        .from('conversation_members')
        .select('*')
        .in('conversation_id', allConvIds);

      // Batch: fetch all member profiles in one query
      const memberUserIds = Array.from(new Set((allMembers || []).map(m => m.user_id)));
      const { data: allProfiles } = memberUserIds.length > 0
        ? await supabase
            .from('profiles')
            .select('id, full_name, email, avatar_url')
            .in('id', memberUserIds)
        : { data: [] as { id: string; full_name: string | null; email: string; avatar_url: string | null }[] };

      const profileMap = new Map((allProfiles || []).map(p => [p.id, p]));

      // Batch: fetch recent messages for all conversations (capped) for last-message + unread calc
      // Pull up to 200 recent messages across these conversations; sufficient for badge + last-message preview.
      const { data: recentMsgs } = await supabase
        .from('team_messages')
        .select('*')
        .in('conversation_id', allConvIds)
        .order('created_at', { ascending: false })
        .limit(200);

      // Build per-conversation last message map
      const lastMsgByConv = new Map<string, TeamMessage>();
      for (const m of ((recentMsgs || []) as unknown as TeamMessage[])) {
        if (!lastMsgByConv.has(m.conversation_id)) {
          lastMsgByConv.set(m.conversation_id, m);
        }
      }

      // Group members per conversation
      const membersByConv = new Map<string, typeof allMembers>();
      for (const m of allMembers || []) {
        const list = membersByConv.get(m.conversation_id) || [];
        list.push(m);
        membersByConv.set(m.conversation_id, list);
      }

      const enrichedConvs: Conversation[] = allConvs.map((conv) => {
        const members = membersByConv.get(conv.id) || [];
        const enrichedMembers = members.map(m => ({
          ...m,
          role: m.role as 'admin' | 'member',
          user_name: profileMap.get(m.user_id)?.full_name || 'Unknown',
          user_email: profileMap.get(m.user_id)?.email || '',
          user_avatar: profileMap.get(m.user_id)?.avatar_url,
        }));

        let otherUser;
        if (conv.type === 'direct' && enrichedMembers.length > 0) {
          const other = enrichedMembers.find(m => m.user_id !== user?.id);
          if (other) {
            otherUser = {
              id: other.user_id,
              name: other.user_name || 'Unknown',
              avatar_url: other.user_avatar,
            };
          }
        }

        // Approximate unread from the recent-messages window, using this user's last_read_at
        const myMembership = members.find(m => m.user_id === user?.id);
        const lastReadAt = myMembership?.last_read_at;
        const unreadCount = lastReadAt
          ? (recentMsgs || []).filter(
              m => m.conversation_id === conv.id && m.created_at > lastReadAt && m.sender_id !== user?.id
            ).length
          : 0;

        return {
          ...conv,
          type: conv.type as 'direct' | 'group' | 'channel',
          last_message: lastMsgByConv.get(conv.id),
          members: enrichedMembers,
          other_user: otherUser,
          unread_count: unreadCount,
        };
      });

      // Sort by last message time
      enrichedConvs.sort((a, b) => {
        const aTime = a.last_message?.created_at || a.created_at;
        const bTime = b.last_message?.created_at || b.created_at;
        return new Date(bTime).getTime() - new Date(aTime).getTime();
      });

      setConversations(enrichedConvs);
    } catch (error) {
      console.error('Error fetching conversations:', error);
    } finally {
      setLoading(false);
    }
  }, [user?.id, currentTeamId]);

  // The conversation on screen. A read that comes back after the operator has moved to another chat is dropped,
  // so one chat's messages never show under another's name.
  const activeIdRef = useRef<string | null>(null);
  const userId = user?.id ?? null;

  // Fetch messages for a conversation: the NEWEST 100 (descending, then shown oldest first). `silent` is the
  // realtime refresh: it keeps the thread on screen instead of showing the loading state.
  const fetchMessages = useCallback(async (conversationId: string, { silent = false }: { silent?: boolean } = {}) => {
    if (!userId) return;

    if (!silent) {
      setMessagesLoading(true);
      setMessagesError(null);
    }
    try {
      const { data, error } = await supabase
        .from('team_messages')
        .select('*')
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: false })
        .limit(MESSAGE_PAGE);

      if (error) throw error;
      if (activeIdRef.current !== conversationId) return;

      const newestFirst = data || [];

      // Get sender profiles
      const senderIds = [...new Set(newestFirst.map(m => m.sender_id))];
      const { data: profiles } = senderIds.length > 0
        ? await supabase
            .from('profiles')
            .select('id, full_name, avatar_url')
            .in('id', senderIds)
        : { data: [] as { id: string; full_name: string | null; avatar_url: string | null }[] };
      if (activeIdRef.current !== conversationId) return;

      const profileMap = new Map(profiles?.map(p => [p.id, p]) || []);

      const enrichedMessages: TeamMessage[] = [...newestFirst].reverse().map(msg => ({
        ...msg,
        message_type: msg.message_type as 'text' | 'image' | 'file' | 'system',
        attachments: (msg.attachments as unknown as Attachment[]) || [],
        mentions: (msg.mentions as string[]) || [],
        reactions: (msg.reactions as unknown as Record<string, string[]>) || {},
        sender_name: profileMap.get(msg.sender_id)?.full_name || 'Unknown',
        sender_avatar: profileMap.get(msg.sender_id)?.avatar_url,
      }));

      setMessages(enrichedMessages);
      setMessagesError(null);
      setMessagesLoading(false);

      // Mark as read, and clear the unread count here and in every other copy of this hook (the header badge).
      const { error: readError } = await supabase
        .from('conversation_members')
        .update({ last_read_at: new Date().toISOString() })
        .eq('conversation_id', conversationId)
        .eq('user_id', userId);
      if (readError) {
        console.error('Error marking conversation read:', readError);
      } else {
        announceConversationRead(conversationId);
      }
    } catch (error) {
      if (activeIdRef.current !== conversationId) return;
      console.error('Error fetching messages:', error);
      // A refresh that fails keeps what is on screen; a first load that fails says so (never "No messages yet").
      if (!silent) {
        setMessages([]);
        setMessagesError(describeError(error, "Couldn't reach the server. Check your connection and try again."));
      }
    } finally {
      if (!silent && activeIdRef.current === conversationId) setMessagesLoading(false);
    }
  }, [userId]);

  // Opening a conversation loads it. A switch clears the previous thread first and shows the loading state.
  const activeConversationId = activeConversation?.id ?? null;
  useEffect(() => {
    activeIdRef.current = activeConversationId;
    setMessages([]);
    setMessagesError(null);
    if (!activeConversationId || !userId) {
      setMessagesLoading(false);
      return;
    }
    setMessagesLoading(true);
    void fetchMessages(activeConversationId);
  }, [activeConversationId, userId, fetchMessages]);

  // Every copy of the hook zeroes a conversation's unread count when any copy marks it read.
  useEffect(() => subscribeConversationRead((conversationId) => {
    setConversations(prev => prev.some(c => c.id === conversationId && (c.unread_count ?? 0) > 0)
      ? prev.map(c => (c.id === conversationId ? { ...c, unread_count: 0 } : c))
      : prev);
  }), []);

  // Subscribe to message updates (a new, edited or deleted message refreshes the open thread in place)
  useEffect(() => {
    if (!activeConversationId) return;

    const channel = supabase
      .channel(`messages-${activeConversationId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'team_messages',
          filter: `conversation_id=eq.${activeConversationId}`
        },
        () => {
          void fetchMessages(activeConversationId, { silent: true });
        }
      )
      .subscribe();
    channelRef.current = channel;

    return () => {
      supabase.removeChannel(channel);
      if (channelRef.current === channel) channelRef.current = null;
    };
  }, [activeConversationId, fetchMessages]);

  // Initial load - fetch conversations and members when user/team are known
  useEffect(() => {
    if (!user?.id) return;
    fetchConversations();
    fetchTeamMembers();
  }, [user?.id, currentTeamId, fetchConversations, fetchTeamMembers]);

  // Send message
  const sendMessage = useCallback(async (
    content: string,
    attachments: Attachment[] = [],
    mentions: string[] = [],
    replyTo?: string
  ) => {
    if (!user || !activeConversation) return;

    try {
      const { data: insertedMsg, error } = await supabase.from('team_messages').insert([{
        conversation_id: activeConversation.id,
        sender_id: user.id,
        content,
        message_type: attachments.some(a => a.type.startsWith('image/')) ? 'image' : attachments.length > 0 ? 'file' : 'text',
        attachments: JSON.parse(JSON.stringify(attachments)),
        mentions,
        reply_to: replyTo || null,
      }]).select().single();

      if (error) throw error;

      // Update conversation's updated_at
      await supabase
        .from('team_conversations')
        .update({ updated_at: new Date().toISOString() })
        .eq('id', activeConversation.id);

      // Send email notifications for mentions
      if (mentions.length > 0 && insertedMsg) {
        const senderProfile = teamMembers.find(m => m.id === user.id);
        supabase.functions.invoke('mention-notification', {
          body: {
            mentionedUserIds: mentions,
            senderId: user.id,
            senderName: senderProfile?.name || user.email || 'Someone',
            messageContent: content,
            conversationId: activeConversation.id,
            messageId: insertedMsg.id,
          }
        }).catch(err => console.error('Failed to send mention notifications:', err));
      }

    } catch (error) {
      console.error('Error sending message:', error);
      toast.error(`Couldn't send your message: ${describeError(error)}`);
    }
  }, [user, activeConversation, teamMembers]);

  // Create new conversation
  const createConversation = useCallback(async (
    type: 'direct' | 'group' | 'channel',
    memberIds: string[],
    name?: string,
    description?: string,
    isCompanyWide = false
  ) => {
    if (!user) return null;

    try {
      // For direct messages, check if conversation already exists
      if (type === 'direct' && memberIds.length === 1) {
        const existingConv = conversations.find(c => 
          c.type === 'direct' && 
          c.members?.some(m => m.user_id === memberIds[0])
        );
        if (existingConv) {
          setActiveConversation(existingConv);
          return existingConv;
        }
      }

      // Create conversation with team_id for tenant isolation
      const { data: conv, error: convError } = await supabase
        .from('team_conversations')
        .insert({
          name: name || null,
          description: description || null,
          type,
          is_company_wide: isCompanyWide,
          created_by: user.id,
          team_id: currentTeamId,
        })
        .select()
        .single();

      if (convError) throw convError;

      // Add creator as admin
      await supabase.from('conversation_members').insert({
        conversation_id: conv.id,
        user_id: user.id,
        role: 'admin',
      });

      // Add other members
      for (const memberId of memberIds) {
        if (memberId !== user.id) {
          await supabase.from('conversation_members').insert({
            conversation_id: conv.id,
            user_id: memberId,
            role: 'member',
          });
        }
      }

      // Refresh conversations
      await fetchConversations();

      const newConv = conversations.find(c => c.id === conv.id) || conv as Conversation;
      setActiveConversation(newConv);
      return newConv;

    } catch (error) {
      console.error('Error creating conversation:', error);
      toast.error(`Couldn't start the conversation: ${describeError(error)}`);
      return null;
    }
  }, [user, conversations, fetchConversations, currentTeamId]);

  // Add reaction
  const addReaction = useCallback(async (messageId: string, emoji: string) => {
    if (!user) return;

    const message = messages.find(m => m.id === messageId);
    if (!message) return;

    const reactions = { ...message.reactions };
    if (!reactions[emoji]) {
      reactions[emoji] = [];
    }

    if (reactions[emoji].includes(user.id)) {
      reactions[emoji] = reactions[emoji].filter(id => id !== user.id);
      if (reactions[emoji].length === 0) {
        delete reactions[emoji];
      }
    } else {
      reactions[emoji].push(user.id);
    }

    await supabase
      .from('team_messages')
      .update({ reactions })
      .eq('id', messageId);
  }, [user, messages]);

  // Upload attachment
  const uploadAttachment = useCallback(async (file: File): Promise<Attachment | null> => {
    if (!user || !activeConversation) return null;

    try {
      const fileName = buildMessageAttachmentPath({
        conversationId: activeConversation.id,
        userId: user.id,
        fileName: file.name,
      });
      const { data, error } = await supabase.storage
        .from('message-attachments')
        .upload(fileName, file);

      if (error) throw error;

      const { data: { publicUrl } } = supabase.storage
        .from('message-attachments')
        .getPublicUrl(data.path);

      return {
        url: publicUrl,
        name: file.name,
        type: file.type,
        size: file.size,
      };
    } catch (error) {
      console.error('Error uploading attachment:', error);
      toast.error(`Couldn't upload the file: ${describeError(error)}`);
      return null;
    }
  }, [activeConversation, user]);

  return {
    conversations,
    activeConversation,
    setActiveConversation,
    messages,
    loading,
    messagesLoading,
    messagesError,
    teamMembers,
    sendMessage,
    createConversation,
    addReaction,
    uploadAttachment,
    refresh: fetchConversations,
    refreshMessages: () => activeConversation && fetchMessages(activeConversation.id, { silent: true }),
    retryMessages: async () => {
      if (activeConversationId) await fetchMessages(activeConversationId);
    },
  };
};
