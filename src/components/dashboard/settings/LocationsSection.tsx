import { useState } from "react";
import { SettingsBlock, SettingsRow, SettingsSection } from "./SettingsSection";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useTeam, Location } from "@/contexts/TeamContext";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { Plus, Pencil } from "lucide-react";
import { AddLocationDialog } from "@/components/dialogs/AddLocationDialog";
import { EditLocationDialog } from "@/components/dialogs/EditLocationDialog";
import { cn } from "@/lib/utils";
import { describeError } from "@/lib/describeError";
import { formatLocationAddress, formatTimeZoneLabel } from "@/lib/locationDisplay";

export const LocationsSection = () => {
  const { locations, currentTeam, refreshTeam, isOwner } = useTeam();
  const { toast } = useToast();
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [editingLocation, setEditingLocation] = useState<Location | null>(null);
  const [settingDefault, setSettingDefault] = useState<string | null>(null);

  const handleSetDefault = async (locationId: string) => {
    if (!currentTeam) return;
    
    setSettingDefault(locationId);
    try {
      // First, remove default from all locations
      const { error: clearError } = await supabase
        .from('locations')
        .update({ is_default: false })
        .eq('team_id', currentTeam.id);

      if (clearError) throw clearError;

      // Then set the new default
      const { error } = await supabase
        .from('locations')
        .update({ is_default: true })
        .eq('id', locationId);

      if (error) throw error;

      toast({
        title: "Default location updated",
        description: "The default location has been changed.",
      });

      await refreshTeam();
    } catch (error) {
      console.error('Error setting default location:', error);
      toast({
        title: "Couldn't change the default location",
        description: describeError(error),
        variant: "destructive",
      });
    } finally {
      setSettingDefault(null);
    }
  };

  const handleLocationAdded = async () => {
    setAddDialogOpen(false);
    await refreshTeam();
  };

  const handleLocationUpdated = async () => {
    setEditingLocation(null);
    await refreshTeam();
  };

  return (
    <div className="space-y-6">
      <SettingsSection
        title="Locations"
        description="Manage your business locations. Each location can have its own vehicles, staff, and bookings."
        action={
          isOwner ? (
            <Button onClick={() => setAddDialogOpen(true)} className="w-full shrink-0 sm:w-auto">
              <Plus className="h-4 w-4 mr-2" aria-hidden="true" />
              Add location
            </Button>
          ) : undefined
        }
      >
        {locations.length === 0 ? (
          <SettingsBlock className="py-10 text-center">
            <p className="text-sm text-muted-foreground">No locations configured yet.</p>
            {isOwner && (
              <Button
                variant="outline"
                className="mt-4"
                onClick={() => setAddDialogOpen(true)}
              >
                <Plus className="h-4 w-4 mr-2" aria-hidden="true" />
                Add your first location
              </Button>
            )}
          </SettingsBlock>
        ) : (
          locations.map((location) => {
            const addressLine = formatLocationAddress(location);
            const contact = [
              location.phone ? <span key="phone" className="tabular-nums">{location.phone}</span> : null,
              location.email ? <span key="email" className="break-all">{location.email}</span> : null,
              location.timezone ? (
                <span key="timezone" title={location.timezone}>{formatTimeZoneLabel(location.timezone)}</span>
              ) : null,
            ].filter(Boolean);
            return (
              <SettingsRow
                key={location.id}
                className="sm:items-start"
                label={
                  <span className={cn("flex flex-wrap items-center gap-2", !location.is_active && "text-muted-foreground")}>
                    <span>{location.name}</span>
                    {location.is_default && (
                      <Badge variant="neutral" className="text-xs">
                        Default
                      </Badge>
                    )}
                    {!location.is_active && (
                      <Badge variant="neutral" className="text-xs">
                        Inactive
                      </Badge>
                    )}
                  </span>
                }
                description={
                  (addressLine || contact.length > 0) && (
                    <>
                      {addressLine && <p className="break-words">{addressLine}</p>}
                      {contact.length > 0 && (
                        <p className="flex flex-wrap gap-x-2 gap-y-0.5">
                          {contact.map((part, index) => (
                            <span key={index} className="flex items-center gap-2">
                              {index > 0 && <span aria-hidden="true">·</span>}
                              {part}
                            </span>
                          ))}
                        </p>
                      )}
                    </>
                  )
                }
              >
                {/* Labelled buttons, never a bare pencil: on a phone they sit under the address as one row of two
                    bordered buttons, at the right of the row from `sm` up. */}
                {isOwner && (
                  <>
                    {!location.is_default && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleSetDefault(location.id)}
                        disabled={settingDefault === location.id}
                        className="min-h-[40px] lg:min-h-0"
                      >
                        {settingDefault === location.id ? 'Setting…' : 'Set default'}
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setEditingLocation(location)}
                      className="min-h-[40px] gap-1.5 lg:min-h-0"
                      aria-label={`Edit ${location.name}`}
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      Edit
                    </Button>
                  </>
                )}
              </SettingsRow>
            );
          })
        )}
      </SettingsSection>

      {/* Add Location Dialog */}
      <AddLocationDialog 
        open={addDialogOpen}
        onOpenChange={setAddDialogOpen}
        onSuccess={handleLocationAdded}
      />

      {/* Edit Location Dialog */}
      {editingLocation && (
        <EditLocationDialog
          open={!!editingLocation}
          onOpenChange={(open) => !open && setEditingLocation(null)}
          location={editingLocation}
          onSuccess={handleLocationUpdated}
        />
      )}
    </div>
  );
};
