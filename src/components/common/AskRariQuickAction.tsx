import { useState } from 'react';
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { RariVoiceInterface } from "@/components/rari/RariVoiceInterface";
import { Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";

interface AskRariQuickActionProps {
  prompt: string;
  label?: string;
  variant?: 'icon' | 'button' | 'badge';
  moduleId?: string;
  className?: string;
}

export const AskRariQuickAction = ({ 
  prompt, 
  label = "Ask Rari", 
  variant = "button",
  moduleId,
  className 
}: AskRariQuickActionProps) => {
  const [showRari, setShowRari] = useState(false);

  if (variant === 'icon') {
    return (
      <>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => setShowRari(true)}
          // 40 px on touch widths (a 768 px tablet is a touch device); the compact size starts at lg.
          className={cn("h-10 w-10 p-0 lg:h-8 lg:w-8", className)}
          // The name and tooltip are the short label. They used to be the whole prompt, so a
          // screen reader read a paragraph as the button's name.
          aria-label={label}
          title={label}
        >
          <Sparkles className="h-4 w-4 text-accent-text" aria-hidden />
        </Button>

        <Dialog open={showRari} onOpenChange={setShowRari}>
          <DialogContent className="max-w-4xl max-h-[90vh] overflow-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-accent-text" aria-hidden />
                Rari FleetCopilot™
              </DialogTitle>
            </DialogHeader>
            <div className="text-sm text-muted-foreground mb-4">
              {prompt}
            </div>
            <RariVoiceInterface />
          </DialogContent>
        </Dialog>
      </>
    );
  }

  if (variant === 'badge') {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowRari(true)}
          className={cn(
            "inline-flex min-h-10 items-center gap-1 px-3 py-1 rounded-full text-xs font-medium lg:min-h-0 lg:px-2",
            // Neutral chip, orange sparkle: orange marks Rari, the words stay the text colour.
            "bg-muted text-foreground hover:bg-foreground/10 transition-colors cursor-pointer",
            className
          )}
        >
          <Sparkles className="h-3 w-3 text-accent-text" aria-hidden />
          {label}
        </button>

        <Dialog open={showRari} onOpenChange={setShowRari}>
          <DialogContent className="max-w-4xl max-h-[90vh] overflow-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-accent-text" aria-hidden />
                Rari FleetCopilot™
              </DialogTitle>
            </DialogHeader>
            <div className="text-sm text-muted-foreground mb-4">
              {prompt}
            </div>
            <RariVoiceInterface />
          </DialogContent>
        </Dialog>
      </>
    );
  }

  return (
    <>
      <Button
        size="sm"
        variant="outline"
        onClick={() => setShowRari(true)}
        className={cn("min-h-10 gap-2 lg:min-h-0", className)}
      >
        <Sparkles className="h-4 w-4 text-accent-text" aria-hidden />
        {label}
      </Button>

      <Dialog open={showRari} onOpenChange={setShowRari}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-accent-text" aria-hidden />
              Rari FleetCopilot™
            </DialogTitle>
          </DialogHeader>
          <div className="text-sm text-muted-foreground mb-4">
            {prompt}
          </div>
          <RariVoiceInterface />
        </DialogContent>
      </Dialog>
    </>
  );
};
