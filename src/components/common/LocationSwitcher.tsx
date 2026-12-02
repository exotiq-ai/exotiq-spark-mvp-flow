import { MapPin, ChevronDown, Plus, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useTeam } from "@/contexts/TeamContext";
import { cn } from "@/lib/utils";

interface LocationSwitcherProps {
  onAddLocation?: () => void;
}

export const LocationSwitcher = ({ onAddLocation }: LocationSwitcherProps) => {
  const { 
    locations, 
    selectedLocationId, 
    switchLocation, 
    canAccessAllLocations,
    canAccessLocation,
    isOwner,
    loading 
  } = useTeam();

  // Filter locations user can access
  const accessibleLocations = locations.filter(l => canAccessLocation(l.id));

  // Get display name for current selection
  const getDisplayName = () => {
    if (selectedLocationId === 'all') {
      return `All locations (${accessibleLocations.length})`;
    }
    const location = locations.find(l => l.id === selectedLocationId);
    return location?.name || 'Select location';
  };

  // Don't show if loading or no locations
  if (loading || locations.length === 0) {
    return null;
  }

  // If only one location and user can't access all, don't show dropdown
  if (accessibleLocations.length === 1 && !canAccessAllLocations) {
    return (
      <div className="hidden md:flex min-w-0 items-center gap-2 px-3 py-1.5 text-sm text-muted-foreground">
        <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="min-w-0 truncate">{accessibleLocations[0].name}</span>
      </div>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {/* May shrink below its label (min-w-0) and then truncates it; the icons keep their size.
            40 px tall until lg: a 768 px tablet is a touch device. */}
        <Button 
          variant="ghost" 
          className="hidden md:flex min-w-0 max-w-full items-center gap-2 px-3 h-10 lg:h-9 text-sm font-medium"
          title={getDisplayName()}
        >
          <MapPin className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="min-w-0 max-w-[150px] truncate">{getDisplayName()}</span>
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-[220px]">
        {/* All Locations option - only for owners/admins */}
        {canAccessAllLocations && (
          <>
            <DropdownMenuItem 
              onClick={() => switchLocation('all')}
              className="flex items-center justify-between"
            >
              <span>All locations ({accessibleLocations.length})</span>
              {selectedLocationId === 'all' && (
                <Check className="h-4 w-4 text-primary-text" aria-hidden="true" />
              )}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        )}

        {/* Location list */}
        {accessibleLocations.map((location) => (
          <DropdownMenuItem
            key={location.id}
            onClick={() => switchLocation(location.id)}
            className={cn(
              "flex items-center justify-between",
              location.is_default && "font-medium"
            )}
          >
            <div className="flex items-center gap-2">
              <span className="truncate max-w-[150px]">{location.name}</span>
              {location.is_default && (
                <span className="text-xs bg-muted px-1.5 py-0.5 rounded text-foreground/70">
                  Default
                </span>
              )}
            </div>
            {selectedLocationId === location.id && (
              <Check className="h-4 w-4 text-primary-text flex-shrink-0" aria-hidden="true" />
            )}
          </DropdownMenuItem>
        ))}

        {/* Add Location option - only for owners */}
        {isOwner && onAddLocation && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={onAddLocation} className="text-primary-text focus:text-primary-text">
              <Plus className="h-4 w-4 mr-2" />
              Add location
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
