import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { Copy, ExternalLink, MoreHorizontal, RefreshCw, Store, Upload } from 'lucide-react';

interface FleetMoreMenuProps {
  /** The trigger's name ("More fleet actions"). */
  'aria-label': string;
  onImport: () => void;
  onRefresh: () => void;
  /** The booking site's address while it is live; null hides "View booking site" and "Copy booking site link". */
  bookingSiteUrl: string | null;
  /** Set while the booking-site summary is hidden (Admin view): offers "Show booking site summary". */
  onShowSummary?: () => void;
}

/** Copies the booking site's address; the menu closes, so a toast says it worked. */
const copyLink = async (url: string) => {
  try {
    await navigator.clipboard.writeText(url);
    toast.success('Booking site link copied');
  } catch {
    toast.error('Could not copy the link');
  }
};

/**
 * Fleet's ⋯ menu. On a phone it holds Import and Refresh (from 768 px they are buttons beside it). At every
 * width it holds the booking-site items, so a hidden summary can always be brought back and the site and its
 * link (the summary's "Copy link") are always one click away. With no booking-site item the trigger is drawn
 * only below 768 px, never as an empty menu.
 */
export const FleetMoreMenu = ({
  'aria-label': ariaLabel,
  onImport,
  onRefresh,
  bookingSiteUrl,
  onShowSummary,
}: FleetMoreMenuProps) => {
  const hasSiteItems = bookingSiteUrl !== null || onShowSummary !== undefined;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="icon"
          className={cn('h-10 w-10', !hasSiteItems && 'md:hidden')}
          aria-label={ariaLabel}
        >
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56 bg-popover">
        <DropdownMenuItem className="min-h-10 md:hidden" onClick={onImport}>
          <Upload className="h-4 w-4 mr-2" />
          Import vehicles
        </DropdownMenuItem>
        <DropdownMenuItem className="min-h-10 md:hidden" onClick={onRefresh}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Refresh
        </DropdownMenuItem>
        {bookingSiteUrl !== null && (
          <DropdownMenuItem className="min-h-10" onClick={() => window.open(bookingSiteUrl, '_blank', 'noopener')}>
            <ExternalLink className="h-4 w-4 mr-2" />
            View booking site
          </DropdownMenuItem>
        )}
        {bookingSiteUrl !== null && (
          <DropdownMenuItem className="min-h-10" onClick={() => void copyLink(bookingSiteUrl)}>
            <Copy className="h-4 w-4 mr-2" />
            Copy booking site link
          </DropdownMenuItem>
        )}
        {onShowSummary && (
          <DropdownMenuItem className="min-h-10" onClick={onShowSummary}>
            <Store className="h-4 w-4 mr-2" />
            Show booking site summary
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
