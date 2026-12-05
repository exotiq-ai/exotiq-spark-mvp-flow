import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { Car, Clock, User } from "lucide-react";
import { cn } from "@/lib/utils";
import { VehicleMapData } from "./VehicleMarker";

interface VehicleListSidebarProps {
  vehicles: VehicleMapData[];
  selectedVehicleId: string | null;
  onSelectVehicle: (id: string) => void;
}

const getStatusBadge = (status: VehicleMapData['status']) => {
  switch (status) {
    case 'available':
      return <Badge variant="outline" className="bg-success/10 text-success-text border-success/30 text-xs">Available</Badge>;
    case 'rented':
      return <Badge variant="outline" className="bg-primary/10 text-primary border-primary/30 text-xs">On rent</Badge>;
    case 'attention':
      return <Badge variant="outline" className="bg-destructive/10 text-destructive-text border-destructive/30 text-xs">Attention</Badge>;
    case 'transit':
      return <Badge variant="outline" className="bg-warning/10 text-warning-text border-warning/30 text-xs">In transit</Badge>;
    default:
      return null;
  }
};

export const VehicleListSidebar = ({ vehicles, selectedVehicleId, onSelectVehicle }: VehicleListSidebarProps) => {
  // Group vehicles by status
  const rentedVehicles = vehicles.filter(v => v.status === 'rented');
  const attentionVehicles = vehicles.filter(v => v.status === 'attention');
  const transitVehicles = vehicles.filter(v => v.status === 'transit');
  const availableVehicles = vehicles.filter(v => v.status === 'available');

  const sortedVehicles = [...attentionVehicles, ...rentedVehicles, ...transitVehicles, ...availableVehicles];

  return (
    <div className="w-full lg:w-64 h-56 lg:h-full shrink-0 bg-card border-b lg:border-b-0 lg:border-r border-border flex flex-col">
      {/* Header */}
      <div className="p-3 border-b border-border">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold text-sm">Fleet vehicles</h3>
          <Badge variant="secondary" className="text-xs">
            {vehicles.length}
          </Badge>
        </div>
        <div className="flex flex-wrap gap-x-2 gap-y-1 mt-2 text-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-primary" aria-hidden="true" />
            {rentedVehicles.length} on rent
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-success" aria-hidden="true" />
            {availableVehicles.length} available
          </span>
          {attentionVehicles.length > 0 && (
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-destructive" aria-hidden="true" />
              {attentionVehicles.length} attention
            </span>
          )}
        </div>
      </div>

      {/* Vehicle list */}
      <ScrollArea className="flex-1">
        <div className="p-2 space-y-1">
          {sortedVehicles.map((vehicle) => (
            <button
              key={vehicle.id}
              type="button"
              aria-pressed={selectedVehicleId === vehicle.id}
              onClick={() => onSelectVehicle(vehicle.id)}
              className={cn(
                "w-full min-h-10 text-left p-2 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                selectedVehicleId === vehicle.id
                  ? "bg-primary/10 border border-primary/30"
                  : "hover:bg-muted/50"
              )}
            >
              <div className="flex items-center justify-between mb-1">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <Car className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" aria-hidden="true" />
                  <span className="text-sm font-medium truncate">{vehicle.name}</span>
                </div>
                {getStatusBadge(vehicle.status)}
              </div>
              
              {vehicle.customerName && (
                <div className="flex items-center gap-1 text-xs text-muted-foreground ml-5">
                  <User className="h-3 w-3" aria-hidden="true" />
                  <span className="truncate">{vehicle.customerName}</span>
                </div>
              )}
              
              {vehicle.returnTime && (
                <div className="flex items-center gap-1 text-xs text-muted-foreground ml-5">
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  <span>Return: {vehicle.returnTime}</span>
                </div>
              )}
            </button>
          ))}
        </div>
      </ScrollArea>
    </div>
  );
};
