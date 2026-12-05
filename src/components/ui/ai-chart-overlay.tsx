import React from 'react';
import { cn } from '@/lib/utils';
import { Sparkles } from 'lucide-react';

interface AIChartOverlayProps {
  isProcessing: boolean;
  children: React.ReactNode;
  className?: string;
  message?: string;
}

export const AIChartOverlay = ({ 
  isProcessing, 
  children, 
  className,
  message = "Rari is analyzing data..."
}: AIChartOverlayProps) => {
  if (!isProcessing) {
    return <>{children}</>;
  }

  // The chart underneath is dimmed (not blurred) and a plain notice sits on top: an orange
  // sparkle (the AI marker), the message, and three neutral dots. No gradient, wave or glow.
  return (
    <div className={cn("relative", className)}>
      <div className="opacity-30 pointer-events-none" aria-hidden="true">
        {children}
      </div>

      <div
        className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-lg p-4"
        role="status"
      >
        <Sparkles className="w-6 h-6 text-accent-text" aria-hidden="true" />
        <span className="text-sm font-medium text-foreground">
          {message}
        </span>
        <div className="flex gap-1" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="w-1.5 h-1.5 rounded-full bg-muted-foreground/60 animate-wave"
              style={{ animationDelay: `${i * 0.15}s` }}
            />
          ))}
        </div>
      </div>
    </div>
  );
};

// Smaller inline version for sparklines and mini charts
export const AISparklineOverlay = ({ 
  isProcessing, 
  children, 
  className 
}: Omit<AIChartOverlayProps, 'message'>) => {
  if (!isProcessing) {
    return <>{children}</>;
  }

  return (
    <div className={cn("relative", className)}>
      <div className="opacity-30 pointer-events-none" aria-hidden="true">
        {children}
      </div>
      <div className="absolute inset-0 flex items-center justify-center">
        <div className="flex gap-0.5">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="w-1 bg-muted-foreground/60 rounded-full animate-wave"
              style={{ 
                height: '16px',
                animationDelay: `${i * 0.1}s` 
              }}
            />
          ))}
        </div>
      </div>
    </div>
  );
};
