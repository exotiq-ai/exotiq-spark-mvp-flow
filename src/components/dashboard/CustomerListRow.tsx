import { Badge } from "@/components/ui/badge";
import { format, formatDistanceToNow } from "date-fns";
import { customerBookingFacts } from "@/lib/customerBookingDates";
import { Star, AlertTriangle } from "lucide-react";
import { Database } from "@/integrations/supabase/types";
import { formatCurrency, cn } from "@/lib/utils";
import { customerStatusBadge } from "@/lib/customerStatus";

type Customer = Database['public']['Tables']['customers']['Row'];

interface CustomerListRowProps {
  customer: Customer;
  lastBooking?: string;
  /** The earliest booking still ahead, shown when there is no past one. */
  nextBooking?: string;
  onClick: () => void;
}

const STATUS_TONE_CLASS = {
  vip: "bg-primary/10 text-primary-text border-primary/30",
  flagged: "bg-destructive/10 text-destructive-text border-destructive/30",
  inactive: "",
} as const;

/**
 * The customer's status, shown only when it is the exception (VIP, Flagged, Inactive). An active
 * customer, which is nearly every row, gets no badge.
 */
export const CustomerStatusBadge = ({ status, className }: { status: string | null | undefined; className?: string }) => {
  const info = customerStatusBadge(status);
  if (!info) return null;
  return (
    <Badge
      variant={info.tone === "inactive" ? "neutral" : undefined}
      className={cn("shrink-0", STATUS_TONE_CLASS[info.tone], className)}
    >
      {info.tone === "vip" && <Star className="w-3 h-3 mr-1" aria-hidden="true" />}
      {info.tone === "flagged" && <AlertTriangle className="w-3 h-3 mr-1" aria-hidden="true" />}
      {info.label}
    </Badge>
  );
};

export const CustomerListRow = ({
  customer,
  lastBooking,
  nextBooking,
  onClick,
}: CustomerListRowProps) => {
  // Two labelled facts, "Last booking" and "Next booking" (or "No bookings yet"), never a future date
  // under "Last booking".
  const dates = customerBookingFacts(
    lastBooking,
    nextBooking,
    customer,
    (iso) => formatDistanceToNow(new Date(iso), { addSuffix: true }),
    (iso) => format(new Date(iso), 'MMM d, yyyy'),
  );
  const value = formatCurrency(customer.lifetime_value || 0);

  // The name is the button (the keyboard and screen-reader way in). Its ::after is stretched over the
  // whole row, so the row is one target however short the name ("Test" was a 29 px button). The row
  // itself carries no label, so its figures are still read.
  const nameButton = (className?: string) => (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      aria-label={`Open ${customer.full_name} profile`}
      className={cn(
        "row-title min-w-0 text-left text-sm break-words hover:text-primary-text transition-colors focus-visible:outline-none",
        "after:absolute after:inset-0 after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-primary",
        className,
      )}
    >
      {customer.full_name}
    </button>
  );

  return (
    <div
      onClick={onClick}
      className="relative cursor-pointer transition-colors hover:bg-muted/50"
    >
      {/* Table layout from lg. Below that (a 768 px tablet included) the stacked row: four squeezed
          columns cut a third of the names at tablet width. */}
      <div className="hidden lg:grid grid-cols-12 gap-4 px-4 py-3 items-center text-sm">
        <div className="col-span-4 min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
            {nameButton()}
            <CustomerStatusBadge status={customer.customer_status} />
          </div>
        </div>
        <div className="col-span-4 min-w-0 text-muted-foreground truncate" title={customer.email}>
          {customer.email}
        </div>
        {/* Neutral: a lifetime value is a figure, not good news. */}
        <div className="col-span-2 font-medium text-right tabular-nums">
          {value}
        </div>
        <div className="col-span-2 min-w-0 text-muted-foreground">
          <div>{dates.last}</div>
          {dates.next && <div className="text-xs whitespace-nowrap tabular-nums">Next booking {dates.next}</div>}
        </div>
      </div>

      {/* Stacked layout: phone and tablet. The name wraps rather than being cut. */}
      <div className="lg:hidden px-4 py-3 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            {/* py-2.5 -my-2.5: a 40 px target on touch widths without changing the row's spacing. */}
            {nameButton("block py-2.5 -my-2.5")}
            <div className="text-xs text-muted-foreground break-words">
              {customer.email}
            </div>
          </div>
          <CustomerStatusBadge status={customer.customer_status} />
        </div>
        {/* Each label stays with its value; when both pairs do not fit, the second drops whole. */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span className="whitespace-nowrap">
            Lifetime value{' '}
            <span className="font-medium text-foreground tabular-nums">{value}</span>
          </span>
          {dates.none ? (
            <span className="whitespace-nowrap">No bookings yet</span>
          ) : (
            <span className="whitespace-nowrap">
              Last booking{' '}
              <span className="font-medium text-foreground">{dates.last}</span>
            </span>
          )}
          {dates.next && (
            <span className="whitespace-nowrap">
              Next booking{' '}
              <span className="font-medium text-foreground tabular-nums">{dates.next}</span>
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
