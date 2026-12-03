import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { PhoneOff, Mic } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { useConversation } from '@11labs/react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useTeam } from '@/contexts/TeamContext';
import { AIThinking } from '@/components/ui/ai-thinking';
import { RariVoiceWaveform } from './RariVoiceWaveform';
import { RariTranscript } from './RariTranscript';
import { useRariConversationPersistence } from '@/hooks/useRariConversationPersistence';
import { createRariClientTools } from '@/hooks/useRariClientTools';
import { useUserRole } from '@/hooks/useUserRole';
import { describeError } from '@/lib/describeError';
import { describeFunctionError } from '@/lib/functionError';
import type { RariInterfaceVariant, RecentEntity } from '@/types/rari';
const RARI_START_FALLBACK = "Rari could not start. Check your connection and try again.";

interface Message {
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
}

interface RariVoiceInterfaceProps {
  variant?: RariInterfaceVariant;
  contextSummary?: string;
  recentEntities?: RecentEntity[];
  onActiveCallChange?: (active: boolean) => void;
}

export const RariVoiceInterface = ({ 
  variant = 'full',
  contextSummary,
  recentEntities,
  onActiveCallChange,
}: RariVoiceInterfaceProps) => {
  const { toast } = useToast();
  const { user } = useAuth();
  const { currentTeam } = useTeam();
  const { role: userRole } = useUserRole();
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [conversationDbId, setConversationDbId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [conversationStartTime, setConversationStartTime] = useState<Date | undefined>();
  const [partialTranscript, setPartialTranscript] = useState<string>('');
  
  // Use ref to track DB ID for callbacks (avoids stale closure in onMessage)
  const conversationDbIdRef = useRef<string | null>(null);
  
  // Message queue for race condition fix - stores messages that arrive before DB ID is ready
  const pendingMessagesRef = useRef<Message[]>([]);
  
  const { startConversation: startConversationDb, saveMessage, endConversation: endConversationDb } = useRariConversationPersistence();
  
  // Sync ref with state
  useEffect(() => {
    conversationDbIdRef.current = conversationDbId;
  }, [conversationDbId]);
  
  // Flush pending messages when DB ID becomes available
  useEffect(() => {
    if (conversationDbId && pendingMessagesRef.current.length > 0) {
      const pending = [...pendingMessagesRef.current];
      pendingMessagesRef.current = [];
      
      pending.forEach((msg) => {
        saveMessage(conversationDbId, msg).catch(() => {
          // The transcript stays in memory; a failed save is not shown to the operator.
        });
      });
    }
  }, [conversationDbId, saveMessage]);
  
  // Helper to save message using ref (always has latest value). Nothing about the user, the conversation or
  // the message text is written to the console.
  const saveMessageToDb = useCallback((message: Message) => {
    const dbId = conversationDbIdRef.current;
    if (!dbId) {
      // Queue the message for later when DB ID becomes available
      pendingMessagesRef.current.push(message);
      return;
    }
    saveMessage(dbId, message).catch(() => {
      // The transcript stays in memory; a failed save is not shown to the operator.
    });
  }, [saveMessage]);
  
  // Create client tools with user's auth context and team_id
  const clientTools = useMemo(() => {
    if (!user?.id) return {};
    return createRariClientTools(user.id, currentTeam?.id, userRole ?? undefined);
  }, [user?.id, currentTeam?.id, userRole]);
  
  const conversation = useConversation({
    clientTools,
    onConnect: () => {
      setConversationStartTime(new Date());
      toast({
        title: "Connected to Rari",
        description: "Rari is listening.",
      });
    },
    onDisconnect: () => {
      // End conversation in database using ref (always has latest value)
      const dbId = conversationDbIdRef.current;
      if (dbId) {
        endConversationDb(dbId);
      }
      
      setConversationId(null);
      setConversationDbId(null);
      setConversationStartTime(undefined);
      setPartialTranscript('');
      // Keep messages for viewing after disconnect
    },
    onMessage: (message: any) => {
      
      // Handle user transcript (what user said via STT)
      if (message.type === 'user_transcript') {
        // Handle partial transcript for real-time display
        if (message.user_transcription_event?.user_transcript_partial) {
          setPartialTranscript(message.user_transcription_event.user_transcript_partial);
        }
        
        // Handle final transcript
        if (message.user_transcription_event?.user_transcript) {
          const transcript = message.user_transcription_event.user_transcript;
          setPartialTranscript(''); // Clear partial
          
          const newMessage: Message = {
            role: 'user',
            content: transcript,
            timestamp: new Date()
          };
          
          setMessages(prev => [...prev, newMessage]);
          
          // Use helper that reads from ref (always has latest DB ID)
          saveMessageToDb(newMessage);
        }
      }
      
      // Handle agent response (what Rari said via TTS)
      if (message.type === 'agent_response' && message.agent_response_event?.agent_response) {
        const response = message.agent_response_event.agent_response;
        
        const newMessage: Message = {
          role: 'assistant',
          content: response,
          timestamp: new Date()
        };
        
        setMessages(prev => [...prev, newMessage]);
        
        // Use helper that reads from ref (always has latest DB ID)
        saveMessageToDb(newMessage);
      }
      
      // Fallback for legacy format (in case SDK structure is different)
      if (message.message) {
        const newMessage: Message = {
          role: message.source === 'ai' ? 'assistant' : 'user',
          content: String(message.message),
          timestamp: new Date()
        };
        
        setMessages(prev => [...prev, newMessage]);
        
        // Use helper that reads from ref (always has latest DB ID)
        saveMessageToDb(newMessage);
      }
    },
    onError: () => {
      toast({
        title: "Rari lost the connection",
        description: "Start the conversation again.",
        variant: "destructive",
      });
    },
  });

  const handleStartConversation = async () => {
    // Nothing from this request is logged: the response carries a signed session URL and a tool token,
    // and a failure is shown to the operator in plain words (describeError / describeFunctionError), never
    // as backend text or JSON.
    if (!user) {
      toast({ title: "Rari could not start", description: "Sign in again, then start the conversation.", variant: "destructive" });
      return;
    }

    try {
      await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      toast({
        title: "Rari needs the microphone",
        description: "Allow microphone access in your browser, then try again.",
        variant: "destructive",
      });
      return;
    }

    try {
      // Get signed URL from backend with user context
      const { data, error } = await supabase.functions.invoke('elevenlabs-session', {
        body: { 
          userId: user.id,
          context: {
            summary: contextSummary,
            currentEntity: recentEntities?.[0] || null,
            recentEntities: recentEntities?.slice(0, 3),
          }
        }
      });

      if (error || !data?.signed_url) {
        const description = error
          ? await describeFunctionError(error, RARI_START_FALLBACK)
          : RARI_START_FALLBACK;
        toast({ title: "Rari could not start", description, variant: "destructive" });
        return;
      }
      
      // Build dynamic variables for secure tool calls
      // Primary: tool token for Authorization header (signed JWT with userId + teamId)
      // Fallback: user_id/team_id for conversation_metadata if token fails
      const dynamicVariables: Record<string, string> = {};
      
      if (data.toolToken) {
        // The webhook header references this secret variable directly, so include
        // the auth scheme in its value rather than relying on string templating.
        dynamicVariables['secret__rari_tool_token'] = `Bearer ${data.toolToken}`;
      }
      
      // Always pass user identifiers as fallback for conversation_metadata
      dynamicVariables['user_id'] = user.id;
      if (data.teamId) {
        dynamicVariables['team_id'] = data.teamId;
      }
      dynamicVariables['user_name'] = user.user_metadata?.full_name || user.email || 'User';
      
      // Pass current date/time so Rari knows what "today" means
      dynamicVariables['current_date'] = new Date().toISOString().split('T')[0];
      dynamicVariables['current_datetime'] = new Date().toLocaleString('en-US', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        timeZoneName: 'short'
      });
      
      const id = await conversation.startSession({ 
        // Use WebSocket mode with signed URL (prevents client-side ElevenLabs API calls)
        connectionType: "websocket",
        signedUrl: data.signed_url,
        dynamicVariables,
        overrides: {
          agent: {
            language: 'en',
          }
        }
      });
      
      setConversationId(id);
      
      // Start conversation in database - update both state AND ref immediately
      startConversationDb(id).then((dbId) => {
        if (dbId) {
          conversationDbIdRef.current = dbId; // Update ref FIRST (sync)
          setConversationDbId(dbId); // Then update state (async) - triggers flush effect
        }
      }).catch(() => {
        // Continue without database - transcript will still work in memory
      });
    } catch (error) {
      toast({
        title: "Rari could not start",
        description: describeError(error, RARI_START_FALLBACK),
        variant: "destructive",
      });
    }
  };

  const handleEndConversation = async () => {
    // End conversation in database
    if (conversationDbId) {
      await endConversationDb(conversationDbId);
    }
    
    await conversation.endSession();
    conversationDbIdRef.current = null; // Clear ref
    setConversationId(null);
    setConversationDbId(null);
    setConversationStartTime(undefined);
  };

  const handleClearTranscript = () => {
    setMessages([]);
  };

  const { status, isSpeaking } = conversation;
  const isConnected = status === 'connected';

  // Track if we've sent context this session (prevents duplicate sends)
  const hasSentContextRef = useRef(false);
  
  // Inject date/time and formatting rules via contextual update once per session
  useEffect(() => {
    if (isConnected && !hasSentContextRef.current && conversation.sendContextualUpdate) {
      hasSentContextRef.current = true;
      
      const now = new Date();
      const dateStr = now.toLocaleDateString('en-US', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      });
      const timeStr = now.toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
        timeZoneName: 'short'
      });
      
      const contextMessage = `
IMPORTANT CONTEXT FOR THIS SESSION:
- Today is ${dateStr}, and the current time is ${timeStr}.
- When you mention money amounts or large numbers, ALWAYS use words like "thousand", "million", "billion" instead of reading out all digits or zeros. For example say "two million dollars" not "two zero zero zero zero zero zero dollars".
- When mentioning dates, use natural speech like "February 10th" not "2/10/2026".
- You have access to real-time fleet data for this user's team.
      `.trim();
      
      conversation.sendContextualUpdate(contextMessage);
    }
  }, [isConnected, conversation]);
  
  // Reset context flag when disconnected
  useEffect(() => {
    if (!isConnected) {
      hasSentContextRef.current = false;
    }
  }, [isConnected]);

  // Notify parent of active call changes
  useEffect(() => {
    onActiveCallChange?.(isConnected);
  }, [isConnected, onActiveCallChange]);

  const isSidebar = variant === 'sidebar';

  // Sample prompts for empty state
  const samplePrompts = [
    "What's my schedule today?",
    "Show me today's revenue",
    "Which vehicles need attention?",
  ];

  // Sidebar variant - compact single-column layout with mic at bottom
  if (isSidebar) {
    return (
      <div className="flex flex-col h-full gap-3">
        {/* Transcript area - shows sample prompts when empty and not connected */}
        <div className="flex-1 min-h-0">
          {!isConnected && messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-4 space-y-4">
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">Try asking:</p>
                <div className="flex flex-col gap-2">
                  {samplePrompts.map((prompt, index) => (
                    <p key={index} className="text-sm text-foreground">
                      "{prompt}"
                    </p>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <RariTranscript
              messages={messages}
              isConnected={isConnected}
              conversationId={conversationId}
              conversationDbId={conversationDbId}
              startTime={conversationStartTime}
              partialTranscript={partialTranscript}
              onClear={!isConnected && messages.length > 0 ? handleClearTranscript : undefined}
              compact
            />
          )}
        </div>
        
        {/* Controls at BOTTOM - easier thumb reach */}
        <div className="border-t border-border pt-3 space-y-3">
          {/* Status text */}
          <div className="flex items-center justify-center gap-2">
            <RariVoiceWaveform 
              isActive={isConnected} 
              isSpeaking={isSpeaking}
              className="w-12 flex-shrink-0"
            />
            <div className="text-center">
              {isConnected && isSpeaking ? (
                <AIThinking variant="gradient" text="Speaking..." className="text-xs" />
              ) : isConnected ? (
                <AIThinking variant="wave" text="Listening..." className="text-xs" />
              ) : (
                <p className="text-xs text-muted-foreground">
                  Voice-powered assistant
                </p>
              )}
            </div>
          </div>
          
          {/* Large mic button */}
          {!isConnected ? (
            status === 'connecting' ? (
              <div className="flex justify-center">
                <AIThinking variant="gradient" text="Connecting..." />
              </div>
            ) : (
              <Button
                size="lg"
                className="w-full"
                onClick={handleStartConversation}
              >
                <Mic className="w-5 h-5 mr-2" aria-hidden="true" />
                Start conversation
              </Button>
            )
          ) : (
            <Button 
              size="lg"
              variant="destructive"
              className="w-full"
              onClick={handleEndConversation}
            >
              <PhoneOff className="w-5 h-5 mr-2" aria-hidden="true" />
              End conversation
            </Button>
          )}
        </div>
      </div>
    );
  }

  // Full variant - two-column layout (original)
  return (
    <div className="flex flex-col lg:flex-row gap-6 h-full">
      {/* Left: the voice panel. Idle, it is plain and left-aligned: what Rari is, the one action, then what
          to say at body size (round 3: the centred waveform / icon disc / subtitle / "Ready to connect" pill
          template put the useful words last and smallest). The waveform is drawn only on a live call. */}
      <section aria-label="Talk to Rari" className="flex-shrink-0 lg:w-96">
        <div className="space-y-4">
          <div>
            <h2 className="text-base font-semibold">Talk to Rari</h2>
            {isConnected ? (
              <div className="mt-2 flex items-center gap-3">
                <RariVoiceWaveform isActive={isConnected} isSpeaking={isSpeaking} className="w-16 shrink-0" />
                {isSpeaking ? (
                  <AIThinking variant="gradient" text="Rari is speaking..." />
                ) : (
                  <AIThinking variant="wave" text="Listening... speak naturally" />
                )}
              </div>
            ) : (
              <p className="mt-1 text-sm text-muted-foreground">
                Ask about fleet performance, availability, bookings, revenue, customers and maintenance.
              </p>
            )}
          </div>

          {!isConnected ? (
            <>
              {status === 'connecting' ? (
                <AIThinking variant="gradient" text="Connecting to Rari..." />
              ) : (
                <Button size="lg" className="w-full" onClick={handleStartConversation}>
                  <Mic className="w-4 h-4 mr-2" aria-hidden="true" />
                  Start conversation
                </Button>
              )}

              {/* Example phrases: plain text, because they are things to say, not buttons to tap */}
              <div className="space-y-1 text-sm">
                <p className="text-muted-foreground">Try saying</p>
                <ul className="space-y-1 text-foreground">
                  <li>"Show me today's revenue"</li>
                  <li>"Check Ferrari availability"</li>
                  <li>"List upcoming bookings"</li>
                </ul>
              </div>
            </>
          ) : (
            <Button size="lg" className="w-full" variant="destructive" onClick={handleEndConversation}>
              <PhoneOff className="w-4 h-4 mr-2" aria-hidden="true" />
              End conversation
            </Button>
          )}
        </div>
      </section>

      {/* Right: the live transcript. One hairline divides the two sections (above it on a phone, beside it
          from lg); neither is a box of its own (round 4, R4-5). */}
      <div className="min-h-0 flex-1 border-t border-border/60 pt-4 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
        <RariTranscript
          messages={messages}
          isConnected={isConnected}
          conversationId={conversationId}
          conversationDbId={conversationDbId}
          startTime={conversationStartTime}
          partialTranscript={partialTranscript}
          onClear={!isConnected && messages.length > 0 ? handleClearTranscript : undefined}
        />
      </div>
    </div>
  );
};
