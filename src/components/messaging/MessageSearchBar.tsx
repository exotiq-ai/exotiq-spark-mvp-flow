import React, { useState } from 'react';
import { Search, X, Loader2 } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { TeamMessage } from '@/hooks/useTeamMessaging';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import { highlightSegments } from '@/lib/teamChatThread';

interface MessageSearchBarProps {
  searchQuery: string;
  searchResults: TeamMessage[];
  isSearching: boolean;
  /** The last search failed, in words (describeError). Shown with Retry instead of "No messages found". */
  searchError?: string | null;
  onRetry?: () => void;
  onSearch: (query: string) => void;
  onClear: () => void;
  onResultClick: (messageId: string) => void;
}

export const MessageSearchBar: React.FC<MessageSearchBarProps> = ({
  searchQuery,
  searchResults,
  isSearching,
  searchError = null,
  onRetry,
  onSearch,
  onClear,
  onResultClick,
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [inputValue, setInputValue] = useState('');

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (inputValue.trim()) {
      onSearch(inputValue.trim());
      setIsExpanded(true);
    }
  };

  const handleClear = () => {
    setInputValue('');
    onClear();
    setIsExpanded(false);
  };

  // The query is matched as written: "+1 480", "(480" or "?" never become a pattern (they crashed the panel).
  const highlightMatch = (text: string, query: string) =>
    highlightSegments(text, query).map((part, i) =>
      part.match ? (
        <mark key={i} className="bg-primary/30 text-foreground rounded px-0.5">
          {part.text}
        </mark>
      ) : (
        <span key={i}>{part.text}</span>
      )
    );

  return (
    <div className="relative">
      <form onSubmit={handleSearch} className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            aria-label="Search messages"
            placeholder="Search messages..."
            className="pl-9 pr-11 h-10 bg-background/50 lg:pr-9 lg:h-9"
          />
          {(inputValue || searchQuery) && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="absolute right-0 top-1/2 -translate-y-1/2 h-10 w-10 lg:right-1 lg:h-7 lg:w-7"
              onClick={handleClear}
              aria-label="Clear search"
            >
              <X className="h-3 w-3" />
            </Button>
          )}
        </div>
        {isSearching && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
      </form>

      {/* Search Results Dropdown */}
      {isExpanded && searchResults.length > 0 && (
        <div className="absolute top-full left-0 right-0 mt-2 bg-popover border border-border rounded-lg shadow-xl z-50 overflow-hidden">
          <div className="px-3 py-2 border-b border-border bg-muted/30">
            <span className="text-xs text-muted-foreground">
              {searchResults.length} result{searchResults.length !== 1 ? 's' : ''} for "{searchQuery}"
            </span>
          </div>
          <ScrollArea className="max-h-64">
            {searchResults.map((message) => (
              <button
                key={message.id}
                onClick={() => {
                  onResultClick(message.id);
                  setIsExpanded(false);
                }}
                type="button"
                className={cn(
                  "w-full text-left px-3 py-2.5 hover:bg-muted transition-colors",
                  "border-b border-border/50 last:border-0"
                )}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="text-sm font-medium text-foreground">
                    {message.sender_name}
                  </span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {format(new Date(message.created_at), 'MMM d, yyyy · h:mm a')}
                  </span>
                </div>
                <p className="text-sm text-muted-foreground line-clamp-2">
                  {highlightMatch(message.content, searchQuery)}
                </p>
              </button>
            ))}
          </ScrollArea>
        </div>
      )}

      {isExpanded && searchQuery && searchError && !isSearching && (
        <div
          role="alert"
          className="absolute top-full left-0 right-0 mt-2 bg-popover border border-border rounded-lg shadow-xl z-50 p-4 text-center"
        >
          <p className="text-sm font-medium text-foreground">Couldn't search messages</p>
          <p className="mt-1 text-sm text-muted-foreground">{searchError}</p>
          {onRetry && (
            <Button type="button" variant="outline" size="sm" className="mt-3 h-10 lg:h-8" onClick={onRetry}>
              Retry
            </Button>
          )}
        </div>
      )}

      {isExpanded && searchQuery && !searchError && searchResults.length === 0 && !isSearching && (
        <div className="absolute top-full left-0 right-0 mt-2 bg-popover border border-border rounded-lg shadow-xl z-50 p-4 text-center">
          <p className="text-sm text-muted-foreground">No messages found for "{searchQuery}"</p>
        </div>
      )}
    </div>
  );
};
