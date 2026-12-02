import { useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Minimize2, Sparkles, Phone, ChevronDown, ChevronUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { RariVoiceInterface } from './RariVoiceInterface';
import { RariContextChip } from './RariContextChip';
import { RecentEntitiesPills } from './RecentEntitiesPills';
import { RariActionItems } from './RariActionItems';
import { RariErrorBoundary } from './RariErrorBoundary';
import { useSwipeGesture } from '@/hooks/useSwipeGesture';
import { useLocalStorage } from '@/hooks/useLocalStorage';
import type { RariSidebarState, RariContext, RecentEntity } from '@/types/rari';

interface RariSidebarProps {
  state: RariSidebarState;
  isActiveCall: boolean;
  context: RariContext;
  contextLabel?: string | null;
  contextSummary?: string;
  recentEntities?: RecentEntity[];
  unreadCount: number;
  urgentCount?: number;
  highCount?: number;
  onOpen: () => void;
  onClose: () => void;
  onMinimize: () => void;
  onToggle: () => void;
  onClearContext?: () => void;
  onActiveCallChange?: (active: boolean) => void;
}

// Floating orb when minimized
const RariOrb = ({
  unreadCount,
  urgentCount = 0,
  highCount = 0,
  isActiveCall,
  onClick,
}: {
  unreadCount: number;
  urgentCount?: number;
  highCount?: number;
  isActiveCall: boolean;
  onClick: () => void;
}) => {
  const getBadgeClasses = () => {
    // Colour only when the state is the message: urgent is red, high is amber, anything else is a plain count.
    if (urgentCount > 0) {
      return "bg-destructive text-destructive-foreground";
    }
    if (highCount > 0) {
      return "bg-warning text-warning-foreground";
    }
    return "bg-foreground text-background";
  };

  return (
    <motion.button
      initial={{ scale: 0, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      exit={{ scale: 0, opacity: 0 }}
      whileHover={{ scale: 1.05 }}
      whileTap={{ scale: 0.95 }}
      transition={{ type: 'spring', stiffness: 400, damping: 25 }}
      onClick={onClick}
      className={cn(
        "fixed right-4 md:bottom-6 md:right-6 z-50",
        "h-14 px-4 rounded-full",
        // A neutral surface with Rari's orange mark: orange is never a button fill.
        "bg-card text-foreground border border-border hover:bg-muted",
        "shadow-md",
        "flex items-center justify-center gap-2",
        "transition-colors duration-200",
        isActiveCall && "ring-2 ring-success ring-offset-2 ring-offset-background"
      )}
      style={{ bottom: 'calc(7rem + env(safe-area-inset-bottom))' }}
      aria-label="Open Rari AI Assistant"
    >
      <Sparkles className="h-5 w-5 text-accent-text" aria-hidden="true" />
      <span className="font-medium text-sm hidden sm:inline">Ask Rari</span>
      
      {unreadCount > 0 && (
        <motion.span 
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          key={unreadCount}
          className={cn(
            "absolute -top-1 -right-1 text-xs font-semibold tabular-nums min-w-5 h-5 rounded-full flex items-center justify-center px-1",
            getBadgeClasses()
          )}
        >
          {unreadCount > 9 ? '9+' : unreadCount}
        </motion.span>
      )}
      
      {isActiveCall && (
        <span className="absolute -bottom-1 -right-1 bg-success text-success-foreground min-w-5 h-5 rounded-full flex items-center justify-center">
          <Phone className="h-3 w-3" aria-hidden="true" />
        </span>
      )}
    </motion.button>
  );
};

// Main sidebar panel
const RariPanel = ({
  isActiveCall,
  context,
  contextLabel,
  contextSummary,
  recentEntities,
  onClose,
  onMinimize,
  onClearContext,
}: {
  isActiveCall: boolean;
  context: RariContext;
  contextLabel?: string | null;
  contextSummary?: string;
  recentEntities?: RecentEntity[];
  onClose: () => void;
  onMinimize: () => void;
  onClearContext?: () => void;
}) => {
  const panelRef = useRef<HTMLDivElement>(null);
  const [actionItemsExpanded, setActionItemsExpanded] = useLocalStorage('rari-action-items-expanded', false);

  const { handlers } = useSwipeGesture({
    onSwipeRight: onMinimize,
    threshold: 100,
  });

  return (
    <>
      {/* Backdrop */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
        className="fixed inset-0 bg-foreground/30 z-40 md:bg-transparent md:pointer-events-none"
        onClick={onMinimize}
      />
      
      {/* Panel */}
      <motion.div
        ref={panelRef}
        initial={{ x: '100%' }}
        animate={{ x: 0 }}
        exit={{ x: '100%' }}
        transition={{ type: 'spring', stiffness: 300, damping: 30 }}
        {...handlers}
        className={cn(
          "fixed top-0 right-0 h-full z-50",
          "w-full md:w-[420px] lg:w-[480px]",
          "bg-background border-l border-border",
          "shadow-lg",
          "flex flex-col",
          isActiveCall && "ring-2 ring-inset ring-success/50"
        )}
        role="complementary"
        aria-label="Rari AI Assistant"
      >
        {/* Header */}
        <div className="flex flex-col gap-2 px-4 py-3 border-b border-border">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full flex items-center justify-center bg-accent/15">
                <Sparkles className="h-5 w-5 text-accent-text" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-semibold text-sm">Rari, your AI assistant</h2>
                <div className="flex items-center gap-2">
                  <Badge 
                    variant="outline" 
                    className={cn(
                      "text-xs px-1.5 py-0",
                      isActiveCall
                        ? "bg-success/10 text-success-text border-success/20"
                        : "bg-muted text-muted-foreground"
                    )}
                  >
                  {isActiveCall ? 'Connected' : 'Ready'}
                  </Badge>
                </div>
              </div>
              {context.type && contextLabel && (
                <RariContextChip
                  type={context.type}
                  label={contextLabel}
                  onClear={() => onClearContext?.()}
                />
              )}
            </div>
            
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="icon"
                className="h-10 w-10 lg:h-8 lg:w-8"
                onClick={onMinimize}
                aria-label="Minimize Rari"
              >
                <Minimize2 className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-10 w-10 lg:h-8 lg:w-8"
                onClick={onClose}
                aria-label="Close Rari"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>
          
          {/* Recent Entities Pills */}
          {recentEntities && recentEntities.length > 0 && (
            <RecentEntitiesPills entities={recentEntities} className="mt-1" />
          )}
        </div>
        
        {/* Content - Wrapped in Error Boundary */}
        <RariErrorBoundary fallbackMessage="Voice assistant temporarily unavailable">
          <div className="flex-1 min-h-0 overflow-hidden p-4">
            <RariVoiceInterface 
              variant="sidebar"
              contextSummary={contextSummary}
              recentEntities={recentEntities?.slice(0, 3)}
            />
          </div>
        </RariErrorBoundary>
        
        {/* Action Items Section - Collapsible */}
        <div className="border-t border-border">
          <button
            onClick={() => setActionItemsExpanded(!actionItemsExpanded)}
            className="w-full flex min-h-10 items-center justify-between px-4 py-2 hover:bg-muted/60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            aria-expanded={actionItemsExpanded}
          >
            <span className="text-xs font-medium text-muted-foreground">Action items</span>
            {actionItemsExpanded ? (
              <ChevronDown className="h-4 w-4 text-muted-foreground" />
            ) : (
              <ChevronUp className="h-4 w-4 text-muted-foreground" />
            )}
          </button>
          <AnimatePresence>
            {actionItemsExpanded && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="overflow-hidden"
              >
                <div className="px-2 pb-2">
                  <RariActionItems embedded maxItems={3} showCompleted={false} />
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        
        {/* Footer - Call status */}
        {isActiveCall && (
          <div className="px-4 py-2 border-t border-border bg-success/5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Phone className="h-4 w-4 text-success-text" aria-hidden="true" />
                <span className="text-xs text-success-text font-medium">Voice active</span>
              </div>
              <span className="text-xs text-muted-foreground">
                Speak naturally or click entity links
              </span>
            </div>
          </div>
        )}
      </motion.div>
    </>
  );
};

export const RariSidebar = ({
  state,
  isActiveCall,
  context,
  contextLabel,
  contextSummary,
  recentEntities,
  unreadCount,
  urgentCount = 0,
  highCount = 0,
  onOpen,
  onClose,
  onMinimize,
  onToggle,
  onClearContext,
}: RariSidebarProps) => {
  return (
    <AnimatePresence mode="wait">
      {state === 'minimized' && (
        <RariOrb
          key="orb"
          unreadCount={unreadCount}
          urgentCount={urgentCount}
          highCount={highCount}
          isActiveCall={isActiveCall}
          onClick={onOpen}
        />
      )}
      
      {state === 'open' && (
        <RariPanel
          key="panel"
          isActiveCall={isActiveCall}
          context={context}
          contextLabel={contextLabel}
          contextSummary={contextSummary}
          recentEntities={recentEntities}
          onClose={onClose}
          onMinimize={onMinimize}
          onClearContext={onClearContext}
        />
      )}
    </AnimatePresence>
  );
};

// Floating trigger button when closed
export const RariSidebarTrigger = ({
  onClick,
  unreadCount = 0,
  urgentCount = 0,
  highCount = 0,
  className,
}: {
  onClick: () => void;
  unreadCount?: number;
  urgentCount?: number;
  highCount?: number;
  className?: string;
}) => {
  const getBadgeClasses = () => {
    // Colour only when the state is the message: urgent is red, high is amber, anything else is a plain count.
    if (urgentCount > 0) {
      return "bg-destructive text-destructive-foreground";
    }
    if (highCount > 0) {
      return "bg-warning text-warning-foreground";
    }
    return "bg-foreground text-background";
  };

  return (
    <motion.button
      whileHover={{ scale: 1.05 }}
      whileTap={{ scale: 0.95 }}
      onClick={onClick}
      className={cn(
        "fixed right-4 md:bottom-6 md:right-6 z-40",
        "h-14 px-4 rounded-full",
        "bg-card text-foreground border border-border hover:bg-muted",
        "font-medium text-sm",
        "shadow-md",
        "flex items-center gap-2",
        "transition-colors duration-200",
        className
      )}
      style={{ bottom: 'calc(7rem + env(safe-area-inset-bottom))' }}
      aria-label="Open Rari AI Assistant"
    >
      <Sparkles className="h-5 w-5 text-accent-text" aria-hidden="true" />
      <span className="hidden sm:inline">Ask Rari</span>
      
      {unreadCount > 0 && (
        <motion.span
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          key={unreadCount}
          className={cn(
            "absolute -top-1 -right-1 text-xs font-semibold tabular-nums min-w-5 h-5 rounded-full flex items-center justify-center px-1",
            getBadgeClasses()
          )}
        >
          {unreadCount > 9 ? '9+' : unreadCount}
        </motion.span>
      )}
    </motion.button>
  );
};
