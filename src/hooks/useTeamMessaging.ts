import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useTeam } from '@/contexts/TeamContext';
import { toast } from 'sonner';
import { buildMessageAttachmentPath } from './teamMessagingPaths';
import { describeError } from '@/lib/describeError';
import { mergeNewestPage, missingReplyParents, prependOlderPage } from '@/lib/teamChatThread';
import { LIST_MESSAGE_WINDOW, needsOwnCount, summarizeListWindow } from '@/lib/teamChatListWindow';

/** How many messages a thread loads at a time: the newest ones first, then older pages on request. */
export const MESSAGE_PAGE = 100;

/** A burst of changes (a message plus its read marker) refreshes the conversation list once. */
const LIST_REFRESH_DELAY_MS = 300;

let hookInstanceCount = 0;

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

export interface UseTeamMessagingOptions {
  /**
   * The open thread is on screen (the panel is open and not minimised). While false the open conversation keeps
   * loading but is not marked read, so its new messages raise the unread badge. Default true.
   */
  threadVisible?: boolean;
}

export const useTeamMessaging = ({ threadVisible = true }: UseTeamMessagingOptions = {}) => {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  // The open conversation is kept as chosen, but shown from the list whenever the list has it: a conversation
  // that was just created (a raw row, no names yet) takes its people's names as soon as the list is refreshed.
  const [chosenConversation, setActiveConversation] = useState<Conversation | null>(null);
  const activeConversation = useMemo(
    () => (chosenConversation ? conversations.find((c) => c.id === chosenConversation.id) ?? chosenConversation : null),
    [chosenConversation, conversations],
  );
  const [messages, setMessages] = useState<TeamMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [conversationsError, setConversationsError] = useState<string | null>(null);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [messagesError, setMessagesError] = useState<string | null>(null);
  // True when the thread's oldest loaded page came back full, so older messages may exist.
  const [hasOlderMessages, setHasOlderMessages] = useState(false);
  const [loadingOlderMessages, setLoadingOlderMessages] = useState(false);
  const [teamMembers, setTeamMembers] = useState<{ id: string; name: string; email: string; avatar_url: string | null; handle: string | null; role: string | null; is_active: boolean }[]>([]);
  const { user } = useAuth();
  const { currentTeam } = useTeam();
  const currentTeamId = currentTeam?.id || null;
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  // Fetch team members scoped to current user's team only.
  // Returns active + recently-inactive members so old @mentions can be rendered
  // with an "(inactive)" tag. Every picker (mentions, "New conversation", "Share with team") offers active ones only.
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

  // Fetch all conversations for current user (batched, no N+1). Returns the list it set (null when it failed or was
  // overtaken by a newer refresh). Only the latest refresh is applied.
  const listRequestRef = useRef(0);
  const listLoadedRef = useRef(false);
  // The list as it is now: a preview or unread request that fails keeps that conversation's last good values.
  const lastListRef = useRef<Conversation[]>([]);
  lastListRef.current = conversations;
  const fetchConversations = useCallback(async (): Promise<Conversation[] | null> => {
    if (!user) return null;
    const request = ++listRequestRef.current;
    const isLatest = () => listRequestRef.current === request;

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
        if (!isLatest()) return null;
        setConversations([]);
        setConversationsError(null);
        listLoadedRef.current = true;
        return [];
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

      // Group members per conversation
      const membersByConv = new Map<string, typeof allMembers>();
      for (const m of allMembers || []) {
        const list = membersByConv.get(m.conversation_id) || [];
        list.push(m);
        membersByConv.set(m.conversation_id, list);
      }
      const lastReadAtOf = (convId: string) =>
        (membersByConv.get(convId) || []).find(m => m.user_id === user.id)?.last_read_at ?? null;

      // Previews and unread counts: one window of the newest messages across these conversations answers for most
      // of them. When a busy conversation fills the window, the ones it pushed out (or whose unread messages reach
      // past it) are asked about on their own, so a quiet chat never loses its preview, order or unread count.
      const { data: recentMsgs, error: windowError } = await supabase
        .from('team_messages')
        .select('*')
        .in('conversation_id', allConvIds)
        .order('created_at', { ascending: false })
        .limit(LIST_MESSAGE_WINDOW);
      // Without the window every preview and count would read as "none": the list's own error path handles it
      // (a first load says why with Retry; a refresh keeps the list on screen).
      if (windowError) throw windowError;
      const previous = new Map(lastListRef.current.map(c => [c.id, c]));
      const summary = summarizeListWindow(
        (recentMsgs || []) as unknown as TeamMessage[],
        allConvIds.map(id => ({ id, lastReadAt: lastReadAtOf(id) })),
        user.id,
      );
      const lastMsgByConv = summary.latest;
      const unreadByConv = summary.unread;
      const needCount = [...summary.needCount];
      await Promise.all(summary.needLatest.map(async (convId) => {
        const { data, error } = await supabase
          .from('team_messages')
          .select('*')
          .eq('conversation_id', convId)
          .order('created_at', { ascending: false })
          .limit(1);
        if (error) {
          // Not "no messages": keep what the last good list said about this conversation.
          console.error('Error fetching a conversation preview:', error);
          const before = previous.get(convId);
          if (before?.last_message) lastMsgByConv.set(convId, before.last_message);
          if (before?.unread_count !== undefined) unreadByConv.set(convId, before.unread_count);
          return;
        }
        const newest = (data?.[0] ?? undefined) as unknown as TeamMessage | undefined;
        if (newest) lastMsgByConv.set(convId, newest);
        if (needsOwnCount(newest?.created_at, lastReadAtOf(convId))) needCount.push(convId);
        else unreadByConv.set(convId, 0);
      }));
      await Promise.all(needCount.map(async (convId) => {
        const { count, error } = await supabase
          .from('team_messages')
          .select('id', { count: 'exact', head: true })
          .eq('conversation_id', convId)
          .gt('created_at', lastReadAtOf(convId) as string)
          .neq('sender_id', user.id);
        if (error) {
          // Not "nothing unread": keep the last good count (none yet: left out, so it reads as before).
          console.error('Error counting unread messages:', error);
          const before = previous.get(convId)?.unread_count;
          if (before !== undefined) unreadByConv.set(convId, before);
          return;
        }
        unreadByConv.set(convId, count ?? 0);
      }));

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

        const unreadCount = unreadByConv.get(conv.id) ?? 0;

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

      if (!isLatest()) return null;
      setConversations(enrichedConvs);
      setConversationsError(null);
      listLoadedRef.current = true;
      return enrichedConvs;
    } catch (error) {
      if (!isLatest()) return null;
      console.error('Error fetching conversations:', error);
      // A first load that fails says so (never "No conversations yet"); a background refresh that fails keeps
      // the list on screen.
      if (!listLoadedRef.current) {
        setConversationsError(describeError(error, "Couldn't reach the server. Check your connection and try again."));
      }
      return null;
    } finally {
      if (isLatest()) setLoading(false);
    }
  }, [user?.id, currentTeamId]);

  // The conversation on screen. A read that comes back after the operator has moved to another chat is dropped,
  // so one chat's messages never show under another's name.
  const activeIdRef = useRef<string | null>(null);
  const userId = user?.id ?? null;
  // Messages are marked read only while the thread is on screen.
  const threadVisibleRef = useRef(threadVisible);
  threadVisibleRef.current = threadVisible;

  // Turns database rows into thread messages: sender names, and for a reply the message it answers (looked up in
  // the page, or fetched when it is older than the page).
  const enrichRows = useCallback(async (rows: Record<string, unknown>[]): Promise<TeamMessage[]> => {
    const typed = rows as unknown as (TeamMessage & { reply_to: string | null })[];
    const missing = missingReplyParents(typed);
    const { data: parentRows } = missing.length > 0
      ? await supabase.from('team_messages').select('*').in('id', missing)
      : { data: [] as Record<string, unknown>[] };
    const parents = ((parentRows || []) as unknown as TeamMessage[]);

    const senderIds = [...new Set([...typed, ...parents].map(m => m.sender_id))];
    const { data: profiles } = senderIds.length > 0
      ? await supabase
          .from('profiles')
          .select('id, full_name, avatar_url')
          .in('id', senderIds)
      : { data: [] as { id: string; full_name: string | null; avatar_url: string | null }[] };
    const profileMap = new Map(profiles?.map(p => [p.id, p]) || []);

    const shape = (msg: TeamMessage): TeamMessage => ({
      ...msg,
      message_type: msg.message_type as 'text' | 'image' | 'file' | 'system',
      attachments: (msg.attachments as unknown as Attachment[]) || [],
      mentions: (msg.mentions as string[]) || [],
      reactions: (msg.reactions as unknown as Record<string, string[]>) || {},
      sender_name: profileMap.get(msg.sender_id)?.full_name || 'Unknown',
      sender_avatar: profileMap.get(msg.sender_id)?.avatar_url,
    });
    const byId = new Map<string, TeamMessage>();
    for (const m of [...parents, ...typed]) byId.set(m.id, shape(m));
    return typed.map((m) => {
      const own = byId.get(m.id) as TeamMessage;
      const parent = m.reply_to ? byId.get(m.reply_to) : undefined;
      return parent ? { ...own, reply_message: { ...parent, reply_message: undefined } } : own;
    });
  }, []);

  // Fetch messages for a conversation: the NEWEST page (descending, then shown oldest first). `silent` is the
  // realtime refresh: it keeps the thread on screen instead of showing the loading state, and keeps any older
  // pages the operator loaded.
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
      const pageIsFull = newestFirst.length >= MESSAGE_PAGE;
      const enrichedMessages = await enrichRows([...newestFirst].reverse() as unknown as Record<string, unknown>[]);
      if (activeIdRef.current !== conversationId) return;

      if (silent) {
        setMessages(prev => mergeNewestPage(prev, enrichedMessages, pageIsFull));
        if (!pageIsFull) setHasOlderMessages(false);
      } else {
        setMessages(enrichedMessages);
        setHasOlderMessages(pageIsFull);
      }
      setMessagesError(null);
      setMessagesLoading(false);

      // Mark as read, and clear the unread count here and in every other copy of this hook (the header badge).
      // A minimised panel keeps the thread up to date but leaves it unread: the badge has to show the reply.
      if (!threadVisibleRef.current) return;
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
  }, [userId, enrichRows]);

  // "Load older messages": the page before the oldest one on screen.
  const messagesRef = useRef<TeamMessage[]>([]);
  messagesRef.current = messages;
  const loadOlderMessages = useCallback(async () => {
    const conversationId = activeIdRef.current;
    const oldest = messagesRef.current[0];
    if (!conversationId || !oldest) return;
    setLoadingOlderMessages(true);
    try {
      const { data, error } = await supabase
        .from('team_messages')
        .select('*')
        .eq('conversation_id', conversationId)
        .lt('created_at', oldest.created_at)
        .order('created_at', { ascending: false })
        .limit(MESSAGE_PAGE);
      if (error) throw error;
      if (activeIdRef.current !== conversationId) return;
      const newestFirst = data || [];
      const older = await enrichRows([...newestFirst].reverse() as unknown as Record<string, unknown>[]);
      if (activeIdRef.current !== conversationId) return;
      setMessages(prev => prependOlderPage(prev, older));
      setHasOlderMessages(newestFirst.length >= MESSAGE_PAGE);
    } catch (error) {
      console.error('Error loading older messages:', error);
      toast.error(`Couldn't load older messages: ${describeError(error)}`);
    } finally {
      if (activeIdRef.current === conversationId) setLoadingOlderMessages(false);
    }
  }, [enrichRows]);

  // Opening a conversation loads it. A switch clears the previous thread first and shows the loading state.
  const activeConversationId = activeConversation?.id ?? null;
  useEffect(() => {
    activeIdRef.current = activeConversationId;
    setMessages([]);
    setMessagesError(null);
    setHasOlderMessages(false);
    setLoadingOlderMessages(false);
    if (!activeConversationId || !userId) {
      setMessagesLoading(false);
      return;
    }
    setMessagesLoading(true);
    void fetchMessages(activeConversationId);
  }, [activeConversationId, userId, fetchMessages]);

  // Showing the thread again (the panel expanded) reads what arrived while it was minimised.
  const wasVisibleRef = useRef(threadVisible);
  useEffect(() => {
    const becameVisible = threadVisible && !wasVisibleRef.current;
    wasVisibleRef.current = threadVisible;
    if (becameVisible && activeIdRef.current) void fetchMessages(activeIdRef.current, { silent: true });
  }, [threadVisible, fetchMessages]);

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

  // The list and the unread badge stay live: a message in any conversation this member can read (new, edited or
  // deleted), or a change to their own memberships (added to a chat, read on another device), refreshes the list.
  // Every copy of the hook subscribes, so the header badge moves too. Bursts are coalesced into one refresh.
  const instanceRef = useRef<number>(0);
  if (instanceRef.current === 0) instanceRef.current = ++hookInstanceCount;
  const fetchConversationsRef = useRef(fetchConversations);
  fetchConversationsRef.current = fetchConversations;
  const listRefreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scheduleListRefresh = useCallback(() => {
    if (listRefreshTimer.current) clearTimeout(listRefreshTimer.current);
    listRefreshTimer.current = setTimeout(() => {
      listRefreshTimer.current = null;
      void fetchConversationsRef.current();
    }, LIST_REFRESH_DELAY_MS);
  }, []);
  useEffect(() => {
    if (!userId) return;
    const channel = supabase
      .channel(`team-chat-list-${userId}-${instanceRef.current}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'team_messages' }, scheduleListRefresh)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'conversation_members', filter: `user_id=eq.${userId}` },
        scheduleListRefresh,
      )
      .subscribe();
    return () => {
      if (listRefreshTimer.current) clearTimeout(listRefreshTimer.current);
      supabase.removeChannel(channel);
    };
  }, [userId, currentTeamId, scheduleListRefresh]);

  // Send a message to a given conversation, whichever one is open (the "Share with team" dialog sends to the
  // teammate it just resolved, never to a conversation captured earlier). Says whether it was sent, and why not.
  const sendMessageTo = useCallback(async (
    conversationId: string,
    content: string,
    attachments: Attachment[] = [],
    mentions: string[] = [],
    replyTo?: string
  ): Promise<{ sent: boolean; error: string | null }> => {
    if (!user) return { sent: false, error: 'You are signed out. Sign in and try again.' };

    try {
      const { data: insertedMsg, error } = await supabase.from('team_messages').insert([{
        conversation_id: conversationId,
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
        .eq('id', conversationId);

      // Send email notifications for mentions
      if (mentions.length > 0 && insertedMsg) {
        const senderProfile = teamMembers.find(m => m.id === user.id);
        supabase.functions.invoke('mention-notification', {
          body: {
            mentionedUserIds: mentions,
            senderId: user.id,
            senderName: senderProfile?.name || user.email || 'Someone',
            messageContent: content,
            conversationId,
            messageId: insertedMsg.id,
          }
        }).catch(err => console.error('Failed to send mention notifications:', err));
      }

      // The list beside the thread shows the new preview, time and order at once, and an open thread shows the
      // message even when its realtime event is late.
      void fetchConversations();
      if (activeIdRef.current === conversationId) void fetchMessages(conversationId, { silent: true });
      return { sent: true, error: null };
    } catch (error) {
      console.error('Error sending message:', error);
      return { sent: false, error: describeError(error, "Couldn't reach the server. Check your connection and try again.") };
    }
  }, [user, teamMembers, fetchConversations, fetchMessages]);

  // Send a message to the open conversation. A failure says why; the caller keeps what was typed.
  const sendMessage = useCallback(async (
    content: string,
    attachments: Attachment[] = [],
    mentions: string[] = [],
    replyTo?: string
  ): Promise<boolean> => {
    const conversationId = activeIdRef.current;
    if (!conversationId) return false;
    const { sent, error } = await sendMessageTo(conversationId, content, attachments, mentions, replyTo);
    if (!sent) toast.error(`Couldn't send your message: ${error}`);
    return sent;
  }, [sendMessageTo]);

  // Create new conversation
  const createConversation = useCallback(async (
    type: 'direct' | 'group' | 'channel',
    memberIds: string[],
    name?: string,
    description?: string,
    isCompanyWide = false,
    { open = true }: { open?: boolean } = {}
  ) => {
    if (!user) return null;

    try {
      // For direct messages, reuse the conversation with that person if there is one: looked up in the list as it
      // is now, and in a fresh read when the list does not have it yet (a copy of the hook that mounted a moment
      // ago, or a chat started on another device), so a share never opens a second chat with the same person.
      if (type === 'direct' && memberIds.length === 1) {
        // Exact: the OTHER person in the chat is the one chosen. The operator is a member of every one of their
        // direct chats, so "has them as a member" would match any chat when they choose themselves.
        const isWith = (c: Conversation) =>
          c.type === 'direct' && c.other_user?.id === memberIds[0];
        const existingConv = conversations.find(isWith) ?? (await fetchConversations())?.find(isWith);
        if (existingConv) {
          if (open) setActiveConversation(existingConv);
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

      // Refresh conversations, and open the new one as the list now has it (with its people's names): the list
      // held by this callback is the one from before the refresh.
      const refreshed = await fetchConversations();
      const newConv = refreshed?.find(c => c.id === conv.id) || conv as Conversation;
      if (open) setActiveConversation(newConv);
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

    const { error } = await supabase
      .from('team_messages')
      .update({ reactions })
      .eq('id', messageId);
    if (error) {
      console.error('Error saving reaction:', error);
      toast.error(`Couldn't save your reaction: ${describeError(error)}`);
    }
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
    conversationsError,
    retryConversations: async () => {
      setLoading(true);
      setConversationsError(null);
      await fetchConversations();
    },
    messagesLoading,
    messagesError,
    hasOlderMessages,
    loadingOlderMessages,
    loadOlderMessages,
    teamMembers,
    sendMessage,
    sendMessageTo,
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
