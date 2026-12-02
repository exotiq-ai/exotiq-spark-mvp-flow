import React from 'react';
import { cn } from '@/lib/utils';

interface SpeedDividerProps {
  className?: string;
  variant?: 'horizontal' | 'vertical';
}

/**
 * A plain hairline rule.
 *
 * It used to be a blue-to-orange gradient stripe; the name is kept for the page header that
 * uses it. Orange now has three jobs only (see DESIGN_SYSTEM.md) and a divider is not one of them.
 *
 * @param variant - 'horizontal' (default) or 'vertical'
 * @param className - Additional CSS classes
 */
export const SpeedDivider: React.FC<SpeedDividerProps> = ({
  className,
  variant = 'horizontal',
}) => {
  if (variant === 'vertical') {
    return <div className={cn('w-px bg-border', className)} />;
  }

  return <div className={cn('h-px w-full bg-border', className)} />;
};
