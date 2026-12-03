import { useEffect, useRef, type ReactNode } from 'react';
import { Card } from '@/components/ui/card';
import { ScrollArea } from '@/components/ui/scroll-area';
import { RariMessage } from './RariMessage';
import { TranscriptHeader } from './TranscriptHeader';
import { cn } from '@/lib/utils';
import { 
  exportTranscriptAsPDF, 
  exportTranscriptAsTXT, 
  exportTranscriptAsJSON,
  downloadFile,
  type Message,
  type ConversationMetadata 
} from '@/lib/transcriptUtils';
import { format } from 'date-fns';

interface RariTranscriptProps {
  messages: Message[];
  isConnected: boolean;
  conversationId: string | null;
  conversationDbId?: string | null;
  startTime?: Date;
  partialTranscript?: string;
  onClear?: () => void;
  compact?: boolean;
}

export const RariTranscript = ({
  messages,
  isConnected,
  conversationId,
  conversationDbId,
  startTime,
  partialTranscript = '',
  onClear,
  compact = false,
}: RariTranscriptProps) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const endOfMessagesRef = useRef<HTMLDivElement>(null);
  const isEmpty = messages.length === 0 && !partialTranscript;

  // Auto-scroll to bottom when new messages arrive
  useEffect(() => {
    if (endOfMessagesRef.current) {
      endOfMessagesRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages]);

  const handleExportPDF = () => {
    if (messages.length === 0) return;
    
    const metadata: ConversationMetadata = {
      conversationId: conversationId || 'unknown',
      startTime: startTime || messages[0].timestamp,
      endTime: isConnected ? undefined : new Date(),
      messageCount: messages.length,
    };
    
    exportTranscriptAsPDF(messages, metadata);
  };

  const handleExportTXT = () => {
    if (messages.length === 0) return;
    
    const content = exportTranscriptAsTXT(messages);
    const filename = `rari-transcript-${format(new Date(), 'yyyy-MM-dd-HHmmss')}.txt`;
    downloadFile(content, filename, 'text/plain');
  };

  const handleExportJSON = () => {
    if (messages.length === 0) return;
    
    const content = exportTranscriptAsJSON(messages);
    const filename = `rari-transcript-${format(new Date(), 'yyyy-MM-dd-HHmmss')}.json`;
    downloadFile(content, filename, 'application/json');
  };

  return (
    // The full transcript is a flat section beside the voice panel (no box of its own); it takes its tall
    // shape only once there is something in it, so an empty one is a heading and one line, not a 500 px
    // card (round 4, R4-12). The compact variant keeps its own small surface.
    <TranscriptSurface compact={compact} className={cn(
      "flex flex-col",
      compact ? "h-full p-2 min-h-0" : isEmpty ? "" : "h-full min-h-[500px] lg:min-h-[600px]"
    )}>
      {!compact && (
        <TranscriptHeader
          messageCount={messages.length}
          startTime={startTime}
          isConnected={isConnected}
          conversationDbId={conversationDbId}
          onExportPDF={handleExportPDF}
          onExportTXT={handleExportTXT}
          onExportJSON={handleExportJSON}
          onClear={onClear}
        />
      )}
      
      {isEmpty ? (
        // One line while there is nothing to show.
        <div className="mt-3 text-sm text-muted-foreground">
          <p>
            {isConnected
              ? "Start speaking. What you and Rari say appears here as you talk."
              : "Start a conversation to see the live transcript here."}
          </p>
          {isConnected && (
            <p className="mt-1 text-xs">Phone numbers, customer names and booking IDs will be clickable.</p>
          )}
        </div>
      ) : (
      <ScrollArea className={cn("flex-1 pr-2", !compact && "mt-3 md:mt-4 md:pr-4")} ref={scrollRef}>
          <div className="space-y-1">
            {messages.map((msg, idx) => {
              const prevMsg = idx > 0 ? messages[idx - 1] : null;
              const showAvatar = !prevMsg || prevMsg.role !== msg.role;
              const lastUserMsg = [...messages.slice(0, idx)].reverse().find((m) => m.role === 'user');

              return (
                <RariMessage
                  key={idx}
                  message={msg}
                  isOwn={msg.role === 'user'}
                  showAvatar={showAvatar}
                  userQuery={lastUserMsg?.content}
                  conversationId={conversationId}
                />
              );
            })}
            
            {/* Partial transcript - shows what user is currently saying */}
            {partialTranscript && (
              <div className="flex justify-end mb-2">
                <div className="max-w-[85%] md:max-w-[75%] bg-primary/10 text-foreground rounded-2xl px-3 py-2 md:px-4 md:py-2.5">
                  <p className="text-xs md:text-sm italic text-muted-foreground">
                    {partialTranscript}
                    <span className="inline-block w-1 h-4 ml-1 bg-primary animate-pulse" />
                  </p>
                </div>
              </div>
            )}
            
            <div ref={endOfMessagesRef} />
          </div>
      </ScrollArea>
      )}
    </TranscriptSurface>
  );
};

/** The compact transcript keeps its small card; the full one is a flat section. */
const TranscriptSurface = ({ compact, className, children }: { compact: boolean; className?: string; children: ReactNode }) =>
  compact ? (
    <Card variant="flat" className={className}>{children}</Card>
  ) : (
    <section aria-label="Conversation transcript" className={className}>{children}</section>
  );
