import { useState, useMemo } from 'react';
import { vehicleDisplayName } from '@/lib/vehicleDisplayName';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useTeam } from '@/contexts/TeamContext';
import { useRealtimeTable } from '@/hooks/useRealtimeTable';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { EmptyState } from '@/components/common/EmptyState';
import { VehicleThumbnail } from '@/components/common/VehicleThumbnail';
import { InspectionWidget } from '@/components/inspections';
import {
  ClipboardCheck,
  ArrowDownToLine,
  ArrowUpFromLine,
  Search,
  Camera,
  AlertTriangle,
  Calendar,
  Car,
} from 'lucide-react';
import { format, formatDistanceToNow } from 'date-fns';
import { Tables } from '@/integrations/supabase/types';
import { INSPECTION_COPY, inspectionKindLabel } from '@/lib/inspectionLabels';
import { KpiRail } from '@/components/common/KpiRail';
import { averageInspectionMs, formatAverageInspectionTime, inspectionKpis, NO_INSPECTION_TIME } from '@/lib/fleetTabKpis';
import { vehicleSubtitle } from '@/lib/fleetCardStatus';

type Vehicle = Tables<'vehicles'>;

interface InspectionsTabProps {
  vehicles: Vehicle[];
}

/** Sentence-case words for the vehicle status in the picker, never the database key. */
const VEHICLE_STATUS_LABEL: Record<string, string> = {
  available: 'Available',
  rented: 'On rental',
  booked: 'Booked',
  maintenance: 'In maintenance',
  retired: 'Retired',
};

export const InspectionsTab = ({ vehicles }: InspectionsTabProps) => {
  const { currentTeam } = useTeam();

  // Page-level realtime subscription for vehicle_inspections table
  useRealtimeTable('vehicle_inspections', {
    teamId: currentTeam?.id,
    onUpdate: () => refetchInspections(),
  });

  const [showVehicleSelector, setShowVehicleSelector] = useState(false);
  const [inspectionDirection, setInspectionDirection] = useState<'check_in' | 'check_out'>('check_in');
  const [selectedInspectionVehicle, setSelectedInspectionVehicle] = useState<Vehicle | null>(null);
  const [vehicleSearchTerm, setVehicleSearchTerm] = useState('');

  // Fetch recent inspections
  const { data: recentInspections, refetch: refetchInspections } = useQuery({
    queryKey: ['recent-inspections', currentTeam?.id],
    queryFn: async () => {
      if (!currentTeam?.id) return [];
      
      const { data, error } = await supabase
        .from('vehicle_inspections')
        .select(`
          *,
          vehicles(id, name, make, model, year, status, image_url)
        `)
        .eq('team_id', currentTeam.id)
        .order('created_at', { ascending: false })
        .limit(10);

      if (error) {
        console.error('Error fetching inspections:', error);
        return [];
      }

      // Fetch photo and damage counts separately for each inspection
      const inspectionsWithCounts = await Promise.all(
        (data || []).map(async (inspection) => {
          const [photoResult, damageResult] = await Promise.all([
            supabase
              .from('inspection_photos')
              .select('id', { count: 'exact', head: true })
              .eq('inspection_id', inspection.id),
            supabase
              .from('inspection_damage_items')
              .select('id, severity', { count: 'exact' })
              .eq('inspection_id', inspection.id)
          ]);

          return {
            ...inspection,
            photoCount: photoResult.count || 0,
            damageCount: damageResult.count || 0,
            damageItems: damageResult.data || []
          };
        })
      );

      return inspectionsWithCounts;
    },
    enabled: !!currentTeam?.id,
  });

  // Compute stats
  const inspectionStats = useMemo(() => {
    if (!recentInspections?.length) {
      return { total: 0, pendingReview: 0, damageCount: 0, avgTime: NO_INSPECTION_TIME };
    }

    const thisMonth = new Date();
    thisMonth.setDate(1);
    thisMonth.setHours(0, 0, 0, 0);

    const monthlyInspections = recentInspections.filter(
      i => new Date(i.created_at!) >= thisMonth
    );

    const pendingReview = recentInspections.filter(
      i => i.status === 'completed' && !i.reviewed_at
    ).length;

    const damageCount = recentInspections.reduce(
      (acc, i) => acc + (i.damageCount || 0),
      0
    );

    // Average completion time: "—" with nothing timed, "< 1 min" under a minute, never "~0 min".
    const avgTime = formatAverageInspectionTime(averageInspectionMs(recentInspections));

    return {
      total: monthlyInspections.length,
      pendingReview,
      damageCount,
      avgTime,
    };
  }, [recentInspections]);

  // Filter vehicles by search term
  const filteredVehicles = useMemo(() => {
    if (!vehicleSearchTerm.trim()) return vehicles;
    const term = vehicleSearchTerm.toLowerCase();
    return vehicles.filter(
      v =>
        v.name.toLowerCase().includes(term) ||
        v.make.toLowerCase().includes(term) ||
        v.model.toLowerCase().includes(term)
    );
  }, [vehicles, vehicleSearchTerm]);

  // Sort vehicles based on direction
  const sortedVehicles = useMemo(() => {
    return [...filteredVehicles].sort((a, b) => {
      if (inspectionDirection === 'check_out') {
        // Rented vehicles first for check-out
        if (a.status === 'rented' && b.status !== 'rented') return -1;
        if (b.status === 'rented' && a.status !== 'rented') return 1;
      } else {
        // Available vehicles first for check-in
        if (a.status === 'available' && b.status !== 'available') return -1;
        if (b.status === 'available' && a.status !== 'available') return 1;
      }
      return a.name.localeCompare(b.name);
    });
  }, [filteredVehicles, inspectionDirection]);

  const handleStartInspection = (direction: 'check_in' | 'check_out') => {
    setInspectionDirection(direction);
    setVehicleSearchTerm('');
    setShowVehicleSelector(true);
  };

  const handleVehicleSelect = (vehicle: Vehicle) => {
    setSelectedInspectionVehicle(vehicle);
    setShowVehicleSelector(false);
  };

  const handleInspectionComplete = () => {
    setSelectedInspectionVehicle(null);
    refetchInspections();
  };

  // One name per car on every screen (src/lib/vehicleDisplayName.ts).
  const getVehicleDisplayName = (vehicle: { name?: string; make?: string; model?: string; year?: number } | null) =>
    vehicleDisplayName(vehicle);

  // If a vehicle is selected, show the InspectionWidget
  if (selectedInspectionVehicle) {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <VehicleThumbnail vehicleName={selectedInspectionVehicle.name} imageUrl={selectedInspectionVehicle.image_url} size="lg" />
            <div>
              <h2 className="font-semibold">{selectedInspectionVehicle.name}</h2>
              <p className="text-sm text-muted-foreground">
                {INSPECTION_COPY[inspectionDirection].title}
              </p>
            </div>
          </div>
          <Button variant="outline" onClick={() => setSelectedInspectionVehicle(null)}>
            Cancel
          </Button>
        </div>
        <InspectionWidget
          vehicleId={selectedInspectionVehicle.id}
          vehicleName={selectedInspectionVehicle.name}
          direction={inspectionDirection}
          onComplete={handleInspectionComplete}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Summary: drawn only once there is something to count */}
      <KpiRail label="Inspection totals" items={inspectionKpis(inspectionStats)} />

      {/* The two start actions: equal outline buttons, named by the job. On this tab "check_in" is the
          inspection before the renter takes the car (saved as pre_rental, available cars listed first)
          and "check_out" is the one on return (post_rental, rented cars first). */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4">
        <div>
          <Button
            type="button"
            variant="outline"
            className="w-full h-11 justify-start"
            onClick={() => handleStartInspection('check_in')}
          >
            <ArrowUpFromLine className="h-4 w-4 mr-2" />
            {INSPECTION_COPY.check_in.start}
          </Button>
          <p className="mt-1.5 text-xs text-muted-foreground">{INSPECTION_COPY.check_in.description}</p>
        </div>
        <div>
          <Button
            type="button"
            variant="outline"
            className="w-full h-11 justify-start"
            onClick={() => handleStartInspection('check_out')}
          >
            <ArrowDownToLine className="h-4 w-4 mr-2" />
            {INSPECTION_COPY.check_out.start}
          </Button>
          <p className="mt-1.5 text-xs text-muted-foreground">{INSPECTION_COPY.check_out.description}</p>
        </div>
      </div>

      {/* Recent inspections: flat rows in one surface */}
      <Card variant="flat" className="p-4 sm:p-6">
        <div className="flex items-baseline gap-2 mb-2">
          {/* The count sits beside the heading, not inside it (it used to be read as "Recent inspections3"). */}
          <h2 className="text-base font-semibold">Recent inspections</h2>
          {recentInspections && recentInspections.length > 0 && (
            <span
              className="text-sm text-muted-foreground tabular-nums"
              aria-label={`${recentInspections.length} ${recentInspections.length === 1 ? 'inspection' : 'inspections'}`}
            >
              {recentInspections.length}
            </span>
          )}
        </div>

        {!recentInspections || recentInspections.length === 0 ? (
          <EmptyState
            icon={ClipboardCheck}
            title="No inspections yet"
            description="Start documenting vehicle conditions with guided photo capture"
            action={{
              label: "Start first inspection",
              onClick: () => handleStartInspection('check_in'),
            }}
          />
        ) : (
          <div className="divide-y divide-border/60">
            {recentInspections.map((inspection) => (
              <div
                key={inspection.id}
                className="py-3 last:pb-0"
              >
                <div className="flex items-center gap-3">
                  <VehicleThumbnail
                    vehicleName={getVehicleDisplayName(inspection.vehicles)}
                    imageUrl={inspection.vehicles?.image_url}
                    size="avatar"
                    className="flex-shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="row-title text-sm truncate">
                        {getVehicleDisplayName(inspection.vehicles)}
                      </span>
                      <Badge variant="outline" className="border-border text-foreground">
                        {inspectionKindLabel(inspection.inspection_type)}
                      </Badge>
                      {inspection.status === 'completed' && !inspection.reviewed_at && (
                        <Badge variant="outline" className="border-warning/50 text-warning-text">
                          Pending review
                        </Badge>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5 mt-1 text-sm text-muted-foreground tabular-nums">
                      <span className="flex items-center gap-1">
                        <Calendar className="h-3 w-3" />
                        {inspection.created_at
                          ? formatDistanceToNow(new Date(inspection.created_at), { addSuffix: true })
                          : '-'}
                      </span>
                      <span className="flex items-center gap-1">
                        <Camera className="h-3 w-3" />
                        {inspection.photoCount} photos
                      </span>
                      {inspection.damageCount > 0 && (
                        <span className="flex items-center gap-1 text-destructive-text">
                          <AlertTriangle className="h-3 w-3" />
                          {inspection.damageCount} damage
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Vehicle Selector Modal */}
      <Dialog open={showVehicleSelector} onOpenChange={setShowVehicleSelector}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              Select vehicle: {INSPECTION_COPY[inspectionDirection].title.toLowerCase()}
            </DialogTitle>
          </DialogHeader>
          
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search vehicles..."
              aria-label="Search vehicles"
              value={vehicleSearchTerm}
              onChange={(e) => setVehicleSearchTerm(e.target.value)}
              className="pl-9"
            />
          </div>

          <ScrollArea className="h-[300px] -mx-4 px-4">
            {sortedVehicles.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <Car className="h-12 w-12 text-muted-foreground/50 mb-3" />
                <p className="text-muted-foreground">No vehicles found</p>
              </div>
            ) : (
              <ul className="divide-y divide-border/60">
                {sortedVehicles.map((vehicle) => {
                  const subtitle = vehicleSubtitle(vehicle.name, vehicle);
                  return (
                  <li key={vehicle.id}>
                    <button
                      type="button"
                      onClick={() => handleVehicleSelect(vehicle)}
                      className="flex w-full items-center gap-3 py-3 text-left hover:bg-muted/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
                    >
                      <VehicleThumbnail vehicleName={vehicle.name} imageUrl={vehicle.image_url} size="avatar" />
                      <span className="flex-1 min-w-0">
                        <span className="row-title block text-sm truncate">{vehicle.name}</span>
                        {subtitle && <span className="block text-sm text-muted-foreground truncate">{subtitle}</span>}
                      </span>
                      <Badge
                        variant="outline"
                        className={
                          vehicle.status === 'available'
                            ? 'border-success/50 text-success-text'
                            : vehicle.status === 'rented'
                            ? 'border-primary/50 text-primary-text'
                            : 'border-muted-foreground/50 text-muted-foreground'
                        }
                      >
                        {VEHICLE_STATUS_LABEL[vehicle.status] ?? 'Unavailable'}
                      </Badge>
                    </button>
                  </li>
                  );
                })}
              </ul>
            )}
          </ScrollArea>

          <div className="flex justify-end pt-2">
            <Button variant="outline" onClick={() => setShowVehicleSelector(false)}>
              Cancel
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};
