import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import { useEntityDetection, splitContentWithEntities } from '@/hooks/useEntityDetection';
import { useEntityEnrichment } from '@/hooks/useEntityEnrichment';
import { EntityLink } from './EntityLink';
import { RariMessageFeedback } from './RariMessageFeedback';

interface Message {
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
}

interface RariMessageProps {
  message: Message;
  isOwn: boolean;
  showAvatar?: boolean;
  /** Preceding user question, used for feedback context */
  userQuery?: string;
  conversationId?: string | null;
  /** Surface label stored with feedback */
  surface?: string;
  /** Hide the thumbs up/down control */
  hideFeedback?: boolean;
}

export const RariMessage = ({
  message,
  isOwn,
  showAvatar = true,
  userQuery,
  conversationId,
  surface = 'voice',
  hideFeedback = false,
}: RariMessageProps) => {
  const entities = useEntityDetection(message.content);
  const enrichedEntities = useEntityEnrichment(entities);
  const segments = splitContentWithEntities(message.content, enrichedEntities);

  const renderContent = () => {
    return segments.map((segment, idx) => {
      if (segment.type === 'entity' && segment.entity) {
        return (
          <EntityLink 
            key={idx} 
            entity={segment.entity}
            isOwnMessage={isOwn}
          />
        );
      }
      return <span key={idx}>{segment.content}</span>;
    });
  };

  return (
    <div
      className={cn(
        "flex gap-2 md:gap-3 mb-3 md:mb-4",
        isOwn ? "justify-end" : "justify-start"
      )}
    >
      {!isOwn && showAvatar && (
        <Avatar className="h-7 w-7 md:h-8 md:w-8 flex-shrink-0">
          <AvatarFallback className="bg-accent/15 text-accent-text text-xs font-semibold">
            R
          </AvatarFallback>
        </Avatar>
      )}
      
      {!isOwn && !showAvatar && <div className="w-7 md:w-8 flex-shrink-0" />}
      
      <div className={cn(
        "max-w-[85%] md:max-w-[75%] rounded-2xl px-3 py-2 md:px-4 md:py-3",
        isOwn 
          ? "bg-primary text-primary-foreground rounded-tr-sm"
          : "bg-muted rounded-tl-sm"
      )}>
        <div className="text-xs md:text-sm whitespace-pre-wrap break-words leading-relaxed">
          {renderContent()}
        </div>
        
        <div className="flex items-center gap-2 mt-1.5 md:mt-2">
          <span className={cn(
            "text-xs tabular-nums",
            isOwn ? "text-primary-foreground/80" : "text-muted-foreground"
          )}>
            {format(message.timestamp, 'HH:mm')}
          </span>
          {entities.length > 0 && (
            <span className={cn(
              "text-xs px-1.5 py-0.5 rounded-full font-medium",
              isOwn
                ? "bg-primary-foreground/20 text-primary-foreground"
                : "bg-background text-muted-foreground"
            )}>
              {entities.length} link{entities.length > 1 ? 's' : ''}
            </span>
          )}
          {!isOwn && !hideFeedback && message.content.trim().length > 0 && (
            <RariMessageFeedback
              className="ml-auto"
              response={message.content}
              userQuery={userQuery}
              conversationId={conversationId}
              surface={surface}
            />
          )}
        </div>
      </div>
      
      {isOwn && showAvatar && (
        <Avatar className="h-7 w-7 md:h-8 md:w-8 flex-shrink-0">
          <AvatarFallback className="bg-primary/10 text-primary text-xs font-semibold">
            You
          </AvatarFallback>
        </Avatar>
      )}
      
      {isOwn && !showAvatar && <div className="w-7 md:w-8 flex-shrink-0" />}
    </div>
  );
};
