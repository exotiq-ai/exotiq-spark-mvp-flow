import React from 'react';
import { LucideIcon, Car, Calendar, Users, SearchX, Inbox } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface EmptyStateProps {
  icon: LucideIcon | React.ReactNode;
  title: string;
  description: string;
  action?: {
    label: string;
    onClick: () => void;
    variant?: 'default' | 'outline' | 'secondary';
  };
  secondaryAction?: {
    label: string;
    onClick: () => void;
  };
  className?: string;
  variant?: 'card' | 'inline';
  illustration?: React.ReactNode;
}

const isIconComponent = (icon: LucideIcon | React.ReactNode): icon is LucideIcon =>
  !React.isValidElement(icon) &&
  (typeof icon === 'function' || (typeof icon === 'object' && icon !== null && '$$typeof' in icon));

/**
 * EmptyState
 *
 * A quiet "nothing here" block: a small icon, one line at body size, one muted sentence and, when
 * there is something to do, a button. It has no surface of its own, so it sits flat inside whatever
 * section or card holds it (a dashed card inside a card, an 80 px icon disc and a 24 px headline
 * made "nothing today" the loudest thing on the page).
 *
 * `variant` is kept for existing callers; "card" only adds a little more room, never a border.
 *
 * @example
 * <EmptyState
 *   icon={Calendar}
 *   title="No bookings today"
 *   description="No pickups and no cars out."
 * />
 */
export const EmptyState: React.FC<EmptyStateProps> = ({
  icon: Icon,
  title,
  description,
  action,
  secondaryAction,
  className,
  variant = 'card',
  illustration,
}) => {
  // A lucide icon is a forwardRef object, not a function; an element (<Car />) is handled above it.
  const IconComponent = isIconComponent(Icon) ? Icon : null;

  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center text-center px-4",
        variant === 'card' ? "py-10" : "py-8",
        className,
      )}
    >
      {/* Icon or illustration: a plain mark, no disc behind it. */}
      {illustration ? (
        <div className="mb-4">{illustration}</div>
      ) : React.isValidElement(Icon) ? (
        <div className="mb-3 text-muted-foreground" aria-hidden="true">{Icon}</div>
      ) : (
        IconComponent && <IconComponent className="mb-3 h-6 w-6 text-muted-foreground" aria-hidden="true" />
      )}

      <h3 className="text-base font-semibold text-foreground">{title}</h3>

      <p className="mt-1 max-w-md text-sm text-muted-foreground">{description}</p>

      {(action || secondaryAction) && (
        <div className="mt-4 flex flex-col sm:flex-row items-center gap-3">
          {action && (
            <Button
              onClick={action.onClick}
              variant={action.variant || 'default'}
              className="w-full sm:w-auto"
            >
              {action.label}
            </Button>
          )}
          {secondaryAction && (
            <Button
              onClick={secondaryAction.onClick}
              variant="outline"
              className="w-full sm:w-auto"
            >
              {secondaryAction.label}
            </Button>
          )}
        </div>
      )}
    </div>
  );
};

// Preset Empty States for common scenarios

export const NoVehiclesState = ({ onAddVehicle }: { onAddVehicle: () => void }) => (
  <EmptyState
    icon={Car}
    title="No vehicles in your fleet"
    description="Start by adding your first vehicle. You can add photos, set pricing, and track maintenance all in one place."
    action={{
      label: "Add your first vehicle",
      onClick: onAddVehicle,
    }}
  />
);

export const NoBookingsState = ({ onCreateBooking }: { onCreateBooking?: () => void }) => (
  <EmptyState
    icon={Calendar}
    title="No bookings yet"
    description={onCreateBooking 
      ? "Your schedule is clear. Create your first booking to get started."
      : "Your schedule is clear. New bookings will appear here."
    }
    action={onCreateBooking ? {
      label: "Create booking",
      onClick: onCreateBooking,
    } : undefined}
    variant="inline"
  />
);

export const NoCustomersState = ({ onAddCustomer }: { onAddCustomer: () => void }) => (
  <EmptyState
    icon={Users}
    title="No customers yet"
    description="Add your first customer to start building your client database. Track rentals, preferences, and history."
    action={{
      label: "Add customer",
      onClick: onAddCustomer,
    }}
  />
);

export const NoSearchResultsState = ({ searchTerm }: { searchTerm: string }) => (
  <EmptyState
    icon={SearchX}
    title="No results found"
    description={`We couldn't find anything matching "${searchTerm}". Try different keywords or filters.`}
    variant="inline"
  />
);

export const NoDataState = ({ 
  title = "No data available",
  description = "There's no data to display yet. Check back later or adjust your filters.",
}: { 
  title?: string;
  description?: string;
}) => (
  <EmptyState
    icon={Inbox}
    title={title}
    description={description}
    variant="inline"
  />
);
