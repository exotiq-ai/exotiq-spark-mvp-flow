import { useState } from 'react';
import { getVehicleImage } from '@/lib/vehicleImageMapping';
import { useTeam } from '@/contexts/TeamContext';
import { cn } from '@/lib/utils';
import { Car } from 'lucide-react';


type ThumbnailSize = 'icon' | 'pill' | 'avatar' | 'sm' | 'md' | 'lg' | 'full';

interface SizeConfig {
  width: string;
  height: string;
  iconSize: string;
  rounded: string;
}

interface VehicleThumbnailProps {
  vehicleName: string;
  /** Direct image URL - takes precedence over static mapping */
  imageUrl?: string | null;
  size?: ThumbnailSize;
  className?: string;
  showFallback?: boolean;
  /** Makes the thumbnail a control. Leave it out when a named control beside it does the same thing. */
  onClick?: () => void;
  /** Accessible name when it is a control. Default: "Open <vehicle name>". */
  actionLabel?: string;
  badge?: React.ReactNode;
  loading?: 'lazy' | 'eager';
  /**
   * Allow the built-in demo/stock image map to stand in when no real photo exists.
   * Defaults to demo accounts only, so real tenants never see another car's stock photo.
   */
  allowStaticFallback?: boolean;
}


/**
 * Validates if a URL is usable (not a filesystem path accidentally saved to DB)
 */
const isValidImageUrl = (url: string | null | undefined): boolean => {
  if (!url) return false;
  // Filter out filesystem paths that were accidentally saved to DB
  if (url.startsWith('/src/')) return false;
  if (url.startsWith('/lovable-uploads/') && !url.startsWith('https://')) return false;
  // Accept valid URLs (https, data URIs, or relative paths that aren't filesystem)
  return true;
};

const sizeConfig: Record<ThumbnailSize, SizeConfig> = {
  icon: { 
    width: 'w-8', 
    height: 'h-8', 
    iconSize: 'h-4 w-4',
    rounded: 'rounded-lg',
  },
  pill: { 
    width: 'w-12', 
    height: 'h-8', 
    iconSize: 'h-4 w-4',
    rounded: 'rounded-full',
  },
  avatar: { 
    width: 'w-11', 
    height: 'h-11', 
    iconSize: 'h-5 w-5',
    rounded: 'rounded-full',
  },
  sm: {
    width: 'w-16', 
    height: 'h-12', 
    iconSize: 'h-5 w-5',
    rounded: 'rounded-xl',
  },
  md: { 
    width: 'w-24', 
    height: 'h-16', 
    iconSize: 'h-6 w-6',
    rounded: 'rounded-xl',
  },
  lg: { 
    width: 'w-32', 
    height: 'h-24', 
    iconSize: 'h-8 w-8',
    rounded: 'rounded-2xl',
  },
  full: { 
    width: 'w-full', 
    height: 'aspect-[16/10]', 
    iconSize: 'h-12 w-12',
    rounded: 'rounded-2xl',
  },
};

export const VehicleThumbnail = ({
  vehicleName,
  imageUrl: providedImageUrl,
  size = 'md',
  className,
  showFallback = true,
  onClick,
  actionLabel,
  badge,
  loading = 'lazy',
  allowStaticFallback,
}: VehicleThumbnailProps) => {
  const config = sizeConfig[size];
  const { currentTeam } = useTeam();
  const [imageLoaded, setImageLoaded] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [usingFallback, setUsingFallback] = useState(false);

  // Multi-stage image resolution:
  // 1. Validate provided URL (filter out filesystem paths)
  // 2. Demo/stock mapping (demo accounts only — never for real tenants)
  // 3. Show placeholder if both fail
  const staticAllowed = allowStaticFallback ?? (currentTeam ? !!currentTeam.is_demo_account : true);
  const staticUrl = staticAllowed ? getVehicleImage(vehicleName) : undefined;
  const primaryUrl = isValidImageUrl(providedImageUrl) ? providedImageUrl : null;

  
  // Determine which URL to use based on fallback state
  const resolvedImageUrl = usingFallback 
    ? staticUrl 
    : (primaryUrl || staticUrl);

  // Handle image load error with fallback chain
  const handleImageError = () => {
    if (!usingFallback && staticUrl && primaryUrl) {
      // Primary URL failed, try static mapping
      setUsingFallback(true);
      setImageLoaded(false);
    } else {
      // Both failed, show placeholder
      setImageError(true);
    }
  };

  // The outer box takes the size, the corner radius and (when it opens something) the button role.
  // It does not clip: the badge overhangs its corner. The image is clipped by the inner layer.
  const interactive = typeof onClick === 'function';
  const containerClasses = cn(
    'relative flex-shrink-0',
    config.width,
    config.height,
    config.rounded,
    interactive &&
      'cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
    className
  );
  const clipClasses = 'absolute inset-0 overflow-hidden rounded-[inherit] bg-muted';

  // With an onClick it is a named control that answers Enter and Space, like a button. Without one it is
  // a plain picture: no role, no tab stop. (A real <button> is not used because callers place the
  // thumbnail inside rows that are themselves buttons or links.)
  const interactiveProps = interactive
    ? {
        role: 'button' as const,
        tabIndex: 0,
        'aria-label': actionLabel ?? `Open ${vehicleName}`,
        onClick,
        onKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onClick();
          }
        },
      }
    : {};

  const badgeNode = badge ? <div className="absolute -top-1 -right-1 z-10">{badge}</div> : null;

  // No image or error - show fallback
  if (!resolvedImageUrl || imageError) {
    if (!showFallback) return null;

    return (
      <div className={containerClasses} {...interactiveProps}>
        <div className={cn(clipClasses, 'flex items-center justify-center')}>
          <Car className={cn(config.iconSize, 'text-muted-foreground')} aria-hidden="true" />
        </div>
        {badgeNode}
      </div>
    );
  }

  return (
    <div className={containerClasses} {...interactiveProps}>
      <div className={clipClasses}>
        {/* Loading skeleton */}
        {!imageLoaded && (
          <div className="absolute inset-0 bg-muted animate-pulse" />
        )}

        {/* Image. Inside a named control the name already says which car, so the picture is decorative. */}
        <img
          src={resolvedImageUrl}
          alt={interactive ? '' : vehicleName}
          loading={loading}
          onLoad={() => setImageLoaded(true)}
          onError={handleImageError}
          className={cn(
            'w-full h-full object-cover transition-opacity duration-300',
            !imageLoaded && 'opacity-0',
            imageLoaded && 'opacity-100',
          )}
        />

        {/* Hover: a light dim, colour only (no zoom). */}
        {interactive && (
          <div className="absolute inset-0 bg-foreground/0 group-hover:bg-foreground/15 transition-colors duration-200" />
        )}
      </div>

      {badgeNode}
    </div>
  );
};

export default VehicleThumbnail;
