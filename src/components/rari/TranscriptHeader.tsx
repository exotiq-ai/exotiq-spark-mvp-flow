import { useState } from 'react';
import { MessageSquare, Download, Search, Trash2, Mail } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import { formatConversationDuration } from '@/lib/transcriptUtils';
import { RariSearchDialog } from './RariSearchDialog';
import { EmailSummaryButton } from './EmailSummaryButton';

interface TranscriptHeaderProps {
  messageCount: number;
  startTime?: Date;
  endTime?: Date;
  isConnected: boolean;
  conversationDbId?: string | null;
  onExportTXT: () => void;
  onExportJSON: () => void;
  onExportPDF: () => void;
  onClear?: () => void;
}

export const TranscriptHeader = ({
  messageCount,
  startTime,
  endTime,
  isConnected,
  conversationDbId,
  onExportTXT,
  onExportJSON,
  onExportPDF,
  onClear,
}: TranscriptHeaderProps) => {
  const [searchOpen, setSearchOpen] = useState(false);
  
  const duration = startTime 
    ? formatConversationDuration(startTime, isConnected ? undefined : endTime)
    : null;

  return (
    <>
      <RariSearchDialog 
        open={searchOpen} 
        onOpenChange={setSearchOpen}
      />
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between pb-3 border-b gap-3 sm:gap-0">
      <div className="flex-1 min-w-0">
        <h2 className="font-semibold flex items-center gap-2 text-sm md:text-base">
          <MessageSquare className="h-3.5 w-3.5 md:h-4 md:w-4 text-muted-foreground flex-shrink-0" aria-hidden="true" />
          <span className="truncate">Conversation transcript</span>
        </h2>
        <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1 flex-wrap tabular-nums">
          <span>{messageCount} message{messageCount !== 1 ? 's' : ''}</span>
          {duration && <span className="hidden sm:inline">• {duration}</span>}
          {isConnected && (
            <span className="inline-flex items-center gap-1 ml-1 sm:ml-0">
              <span className="inline-flex h-2 w-2 rounded-full bg-success" aria-hidden="true" />
              <span className="text-success-text font-medium">Live</span>
            </span>
          )}
        </p>
      </div>
      
      <div className="flex gap-1.5 md:gap-2 flex-shrink-0">
        {/* Search appears once there is a transcript, like Export: an empty transcript offers nothing to find. */}
        {messageCount > 0 && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setSearchOpen(true)}
            aria-label="Search the transcript"
            className="h-10 min-w-10 lg:h-9 lg:min-w-0"
          >
            <Search className="h-3.5 w-3.5 md:mr-1" aria-hidden="true" />
            <span className="hidden md:inline">Search</span>
          </Button>
        )}

        {conversationDbId && !isConnected && (
          <EmailSummaryButton
            conversationId={conversationDbId}
            disabled={messageCount === 0}
          />
        )}
        
        {/* Export appears once there is a transcript, like Search: a lone disabled icon on an empty
            transcript offered nothing (round 4, R4-12). */}
        {messageCount > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button 
                variant="ghost" 
                size="sm"
                aria-label="Export the transcript"
                className="h-10 min-w-10 lg:h-9 lg:min-w-0"
              >
                <Download className="h-3.5 w-3.5 md:mr-1" aria-hidden="true" />
                <span className="hidden md:inline">Export</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={onExportPDF}>
                Export as PDF
              </DropdownMenuItem>
              <DropdownMenuItem onClick={onExportTXT}>
                Export as TXT
              </DropdownMenuItem>
              <DropdownMenuItem onClick={onExportJSON}>
                Export as JSON
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}

        {onClear && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onClear}
            disabled={messageCount === 0}
            aria-label="Clear the transcript"
            className="h-10 min-w-10 lg:h-9 lg:min-w-0"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        )}
      </div>
    </div>
    </>
  );
};
