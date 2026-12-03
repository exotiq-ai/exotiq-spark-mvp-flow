import { useState, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { TeamMessage, Attachment } from './useTeamMessaging';
import { escapeLikePattern } from '@/lib/teamChatThread';
import { describeError } from '@/lib/describeError';

export const useMessageSearch = (conversationId?: string | null) => {
  const [searchResults, setSearchResults] = useState<TeamMessage[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  // A search that failed, in words: shown with Retry, never as "No messages found".
  const [searchError, setSearchError] = useState<string | null>(null);

  const searchMessages = useCallback(async (query: string) => {
    if (!conversationId || !query.trim()) {
      setSearchResults([]);
      setSearchError(null);
      return;
    }

    setIsSearching(true);
    setSearchQuery(query);
    setSearchError(null);

    try {
      const { data, error } = await supabase
        .from('team_messages')
        .select('*')
        .eq('conversation_id', conversationId)
        // % and _ in the query are searched for as written, not as wildcards.
        .ilike('content', `%${escapeLikePattern(query)}%`)
        .order('created_at', { ascending: false })
        .limit(50);

      if (error) throw error;

      // Get sender profiles
      const senderIds = [...new Set((data || []).map(m => m.sender_id))];
      const { data: profiles } = await supabase
        .from('profiles')
        .select('id, full_name, avatar_url')
        .in('id', senderIds);

      const profileMap = new Map((profiles || []).map(p => [p.id, p]));

      const enriched: TeamMessage[] = (data || []).map(msg => ({
        ...msg,
        message_type: msg.message_type as 'text' | 'image' | 'file' | 'system',
        attachments: (msg.attachments as unknown as Attachment[]) || [],
        mentions: (msg.mentions as string[]) || [],
        reactions: (msg.reactions as unknown as Record<string, string[]>) || {},
        sender_name: profileMap.get(msg.sender_id)?.full_name || 'Unknown',
        sender_avatar: profileMap.get(msg.sender_id)?.avatar_url,
      }));

      setSearchResults(enriched);
    } catch (error) {
      console.error('Error searching messages:', error);
      setSearchResults([]);
      setSearchError(describeError(error, "Couldn't reach the server. Check your connection and try again."));
    } finally {
      setIsSearching(false);
    }
  }, [conversationId]);

  const clearSearch = useCallback(() => {
    setSearchResults([]);
    setSearchQuery('');
    setSearchError(null);
  }, []);

  const retrySearch = useCallback(() => searchMessages(searchQuery), [searchMessages, searchQuery]);

  return {
    searchResults,
    isSearching,
    searchQuery,
    searchError,
    searchMessages,
    retrySearch,
    clearSearch,
  };
};
