import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useTeam, Location } from "@/contexts/TeamContext";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { MapPin, Plus, Pencil, Star, Phone, Mail, Clock } from "lucide-react";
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
      <Card>
        <CardHeader className="flex flex-col gap-4 space-y-0 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <CardTitle className="flex items-center gap-2 text-lg">
              <MapPin className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
              Locations
            </CardTitle>
            <CardDescription className="mt-1.5">
              Manage your business locations. Each location can have its own vehicles, staff, and bookings.
            </CardDescription>
          </div>
          {isOwner && (
            <Button onClick={() => setAddDialogOpen(true)} className="w-full shrink-0 sm:w-auto">
              <Plus className="h-4 w-4 mr-2" aria-hidden="true" />
              Add Location
            </Button>
          )}
        </CardHeader>
        <CardContent>
          {locations.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <MapPin className="h-12 w-12 mx-auto mb-4 opacity-50" aria-hidden="true" />
              <p>No locations configured yet.</p>
              {isOwner && (
                <Button 
                  variant="outline" 
                  className="mt-4"
                  onClick={() => setAddDialogOpen(true)}
                >
                  <Plus className="h-4 w-4 mr-2" />
                  Add Your First Location
                </Button>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {locations.map((location) => {
                const addressLine = formatLocationAddress(location);
                return (
                <div 
                  key={location.id} 
                  className={cn(
                    "flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 p-4 border rounded-lg",
                    !location.is_active && "opacity-60 bg-muted/30"
                  )}
                >
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="font-medium">{location.name}</h4>
                      {location.is_default && (
                        <Badge variant="outline" className="text-xs">
                          <Star className="h-3 w-3 mr-1" aria-hidden="true" />
                          Default
                        </Badge>
                      )}
                      {!location.is_active && (
                        <Badge variant="outline" className="text-xs text-muted-foreground">
                          Inactive
                        </Badge>
                      )}
                    </div>
                    
                    {addressLine && (
                      <p className="text-sm text-muted-foreground break-words">{addressLine}</p>
                    )}
                    
                    <div className="flex flex-wrap gap-3 text-sm text-muted-foreground">
                      {location.phone && (
                        <span className="flex items-center gap-1">
                          <Phone className="h-3 w-3" aria-hidden="true" />
                          {location.phone}
                        </span>
                      )}
                      {location.email && (
                        <span className="flex items-center gap-1">
                          <Mail className="h-3 w-3" aria-hidden="true" />
                          <span className="truncate max-w-[180px]">{location.email}</span>
                        </span>
                      )}
                      {location.timezone && (
                        <span className="flex items-center gap-1" title={location.timezone}>
                          <Clock className="h-3 w-3" aria-hidden="true" />
                          {formatTimeZoneLabel(location.timezone)}
                        </span>
                      )}
                    </div>
                  </div>

                  {isOwner && (
                    <div className="flex items-center gap-2 shrink-0">
                      {!location.is_default && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleSetDefault(location.id)}
                          disabled={settingDefault === location.id}
                          className="h-10 md:h-8 text-xs"
                        >
                          {settingDefault === location.id ? 'Setting...' : 'Set Default'}
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setEditingLocation(location)}
                        className="h-10 w-10 md:h-8 md:w-8"
                        aria-label={`Edit ${location.name}`}
                      >
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </div>
                  )}
                </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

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
