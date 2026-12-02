import { useState, useCallback, useRef, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { uploadMetrics, formatBytes } from '@/lib/uploadMetrics';
import {
  Upload,
  ListChecks,
  Car,
  AlertTriangle,
  Camera,
  ChevronDown,
  ChevronRight,
  Plus,
  Trash2,
  Loader2,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { usePhotoHubStats, useVehiclePhotos } from '@/hooks/useVehiclePhotos';
import { usePhotoReviewQueue } from '@/hooks/usePhotoReviewQueue';
import { toast } from 'sonner';
import { BulkUploadModal } from './BulkUploadModal';
import { PhotoReviewQueue } from './PhotoReviewQueue';
import { VehiclePhotoManager } from './VehiclePhotoManager';
import { AddVehicleFromPhotoWizard } from './AddVehicleFromPhotoWizard';
import { EmptyState } from '@/components/common/EmptyState';
import { describeFunctionError } from '@/lib/functionError';
import { KpiRail } from '@/components/common/KpiRail';
import { photoKpis } from '@/lib/fleetTabKpis';

/** Cars listed under "Vehicles Missing Photos" before "Show all". */
const MISSING_PREVIEW = 3;

interface Vehicle {
  id: string;
  name: string;
  make?: string;
  model?: string;
  year?: number;
  color?: string;
}

interface PhotoHubTabProps {
  vehicles: Vehicle[];
  loading?: boolean;
}

export const PhotoHubTab = ({ vehicles, loading: vehiclesLoading }: PhotoHubTabProps) => {
  const { stats, loading: statsLoading, refetch: refetchStats } = usePhotoHubStats();
  const { photoCountByVehicle, error: photosError, refetch: refetchPhotos } = useVehiclePhotos({ realtime: false });
  const { queueCount, error: queueError, refetch: refetchQueue } = usePhotoReviewQueue();
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [showReviewQueue, setShowReviewQueue] = useState(false);
  const [expandedVehicle, setExpandedVehicle] = useState<string | null>(null);
  const [uploadForVehicle, setUploadForVehicle] = useState<string | null>(null);
  const [addVehicleWizardOpen, setAddVehicleWizardOpen] = useState(false);
  const [isCleaningUp, setIsCleaningUp] = useState(false);
  const previousQueueCountRef = useRef<number>(queueCount);

  const [showAllMissing, setShowAllMissing] = useState(false);
  const vehiclesMissingPhotos = vehicles.filter(v => !photoCountByVehicle[v.id]);

  const loading = vehiclesLoading || statsLoading;
  const hasError = photosError || queueError;

  // Track previous queue count for success message
  useEffect(() => {
    if (!showReviewQueue) {
      previousQueueCountRef.current = queueCount;
    }
  }, [queueCount, showReviewQueue]);

  // Handle returning from review queue with stats refresh
  const handleBackFromReview = useCallback(() => {
    const hadItems = previousQueueCountRef.current > 0;
    
    setShowReviewQueue(false);
    
    // Refresh all data
    refetchStats?.();
    refetchPhotos?.();
    refetchQueue?.();
    
    // Show success toast if queue was cleared
    if (hadItems && queueCount === 0) {
      toast.success('All photos reviewed!', {
        description: 'Great job clearing the queue.',
      });
    }
  }, [queueCount, refetchStats, refetchPhotos, refetchQueue]);

  // Handle cleanup of matched/rejected unmatched photos
  const handleCleanup = useCallback(async () => {
    setIsCleaningUp(true);
    try {
      const { data, error } = await supabase.functions.invoke('cleanup-unmatched-photos');
      if (error) throw error;
      const { rejected, matched } = data;
      const totalCleaned = (rejected?.rowsDeleted || 0) + (matched?.rowsDeleted || 0);
      const filesRemoved = rejected?.filesDeleted || 0;
      toast.success(`Cleaned up ${totalCleaned} items`, {
        description: filesRemoved > 0 ? `${filesRemoved} storage files removed` : undefined,
      });
      refetchStats?.();
      refetchQueue?.();
    } catch (error) {
      toast.error('Cleanup failed', {
        description: await describeFunctionError(error, 'The cleanup did not finish. Please try again.'),
      });
    } finally {
      setIsCleaningUp(false);
    }
  }, [refetchStats, refetchQueue]);

  if (hasError && !loading) {
    return (
      <Card className="border-destructive/30 bg-destructive/5">
        <CardContent className="py-12">
          <div className="text-center space-y-4">
            <div className="h-12 w-12 rounded-full bg-destructive/10 flex items-center justify-center mx-auto">
              <AlertTriangle className="h-6 w-6 text-destructive-text" />
            </div>
            <div>
              <h2 className="font-semibold text-destructive-text">Photos could not be loaded</h2>
              <p className="text-sm text-muted-foreground mt-1">
                {photosError || queueError || 'Unable to connect to the database'}
              </p>
            </div>
            <Button 
              variant="outline" 
              onClick={() => {
                refetchPhotos?.();
                refetchQueue?.();
              }}
            >
              Try Again
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (showReviewQueue) {
    return (
      <div className="space-y-4">
        <Button 
          variant="ghost" 
          onClick={handleBackFromReview}
          className="mb-2"
        >
          ← Back to photos
        </Button>
        <PhotoReviewQueue vehicles={vehicles} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Actions. The tab bar already names the page, so there is no second title here.
          Bulk Upload leads and takes the full row on phones; the rest wrap under it. */}
      <div className="flex flex-wrap items-center gap-3 sm:justify-end">
        <Button onClick={() => setUploadModalOpen(true)} className="w-full sm:w-auto sm:order-last">
          <Upload className="h-4 w-4 mr-2" />
          Bulk Upload
        </Button>
        {queueCount > 0 && (
          <Button variant="outline" onClick={() => setShowReviewQueue(true)}>
            <ListChecks className="h-4 w-4 mr-2" />
            Review Queue
            <Badge variant="destructive" className="ml-2 h-5 min-w-[20px] px-1 tabular-nums">
              {queueCount}
            </Badge>
          </Button>
        )}
        {stats.unmatchedPhotos === 0 && stats.totalPhotos > 0 && (
          <Button 
            variant="outline" 
            size="sm"
            onClick={handleCleanup}
            disabled={isCleaningUp}
            className="text-muted-foreground"
          >
            {isCleaningUp ? (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <Trash2 className="h-4 w-4 mr-2" />
            )}
            Clean Up
          </Button>
        )}
        <Button variant="outline" onClick={() => setAddVehicleWizardOpen(true)}>
          <Plus className="h-4 w-4 mr-2" />
          New Vehicle
        </Button>
      </div>

      {/* Summary: nothing is drawn before the first photo (the empty state below covers that) */}
      {loading ? (
        <div className="h-14 rounded-lg bg-muted/50 animate-pulse" aria-hidden="true" />
      ) : (
        <KpiRail label="Photo totals" items={photoKpis(stats, vehicles.length)} />
      )}

      {/* What this session's uploads saved */}
      {uploadMetrics.hasEntries() && (() => {
        const sessionStats = uploadMetrics.getSessionStats();
        return (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground tabular-nums">
            <span className="font-medium text-foreground">This session</span>
            {sessionStats.savedBytes > 0 && (
              <span>
                Saved {formatBytes(sessionStats.savedBytes)} ({Math.round(sessionStats.compressionRatio * 100)}% smaller)
              </span>
            )}
            {sessionStats.autoMatchCount > 0 && (
              <span>
                Auto-matched {sessionStats.autoMatchCount}/{sessionStats.totalUploads}
              </span>
            )}
          </p>
        );
      })()}

      {/* Quick Actions / Empty State */}
      {stats.totalPhotos === 0 ? (
        <Card variant="flat" className="border-dashed">
          <CardContent className="py-12">
          <EmptyState
            icon={Camera}
            title="No photos yet"
            description="Upload vehicle photos to get started. AI will automatically analyze and categorize each photo."
            action={{
              label: "Upload Photos",
              onClick: () => setUploadModalOpen(true),
            }}
          />
          </CardContent>
        </Card>
      ) : (
        stats.vehiclesWithoutPhotos > 0 && (
          <Card variant="flat">
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-warning-text" aria-hidden />
                Vehicles missing photos
              </CardTitle>
              <CardDescription>
                {stats.vehiclesWithoutPhotos} vehicle{stats.vehiclesWithoutPhotos !== 1 ? 's' : ''} without any photos
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="divide-y divide-border/60">
                {(showAllMissing ? vehiclesMissingPhotos : vehiclesMissingPhotos.slice(0, MISSING_PREVIEW))
                  .map(vehicle => (
                    <div 
                      key={vehicle.id}
                      className="flex items-center justify-between gap-2 py-1.5"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Car className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                        <span className="text-sm font-medium truncate">{vehicle.name}</span>
                      </div>
                      <Button 
                        variant="ghost" 
                        size="sm" 
                        className="h-10 sm:h-9 flex-shrink-0"
                        aria-label={`Add photos for ${vehicle.name}`}
                        onClick={() => {
                          setUploadForVehicle(vehicle.id);
                          setUploadModalOpen(true);
                        }}
                      >
                        <Upload className="h-3 w-3 mr-1" />
                        Add
                      </Button>
                    </div>
                  ))}
              </div>
              {vehiclesMissingPhotos.length > MISSING_PREVIEW && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full h-10 sm:h-9 mt-2"
                  aria-expanded={showAllMissing}
                  onClick={() => setShowAllMissing((v) => !v)}
                >
                  {showAllMissing ? 'Show fewer' : `Show all ${vehiclesMissingPhotos.length}`}
                </Button>
              )}
            </CardContent>
          </Card>
        )
      )}

      {/* Vehicle Photo Browser */}
      {stats.totalPhotos > 0 && (
        <Card variant="flat">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              Photos by vehicle
            </CardTitle>
            <CardDescription>
              Click a vehicle to manage its photos. A complete listing has 11.
            </CardDescription>
          </CardHeader>
          <CardContent className="divide-y divide-border/60">
            {vehicles.map(vehicle => {
              const count = photoCountByVehicle[vehicle.id] || 0;
              const isExpanded = expandedVehicle === vehicle.id;
              
              return (
                <Collapsible 
                  key={vehicle.id} 
                  open={isExpanded} 
                  onOpenChange={(open) => setExpandedVehicle(open ? vehicle.id : null)}
                >
                  <CollapsibleTrigger asChild>
                    <Button
                      variant="ghost"
                      className="w-full justify-between gap-3 rounded-none hover:bg-muted/50 h-auto py-3 whitespace-normal"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Car className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                        <div className="text-left min-w-0">
                          <p className="font-medium truncate">{vehicle.name}</p>
                          <p className="text-xs text-muted-foreground truncate">
                            {vehicle.year} {vehicle.make} {vehicle.model}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <Badge 
                          variant="outline" 
                          className={cn(
                            'text-xs tabular-nums',
                            count >= 8 && 'border-success/50 text-success-text',
                            count >= 4 && count < 8 && 'border-warning/50 text-warning-text',
                            count < 4 && 'border-muted-foreground/30 text-muted-foreground'
                          )}
                        >
                          <Camera className="h-3 w-3 mr-1" />
                          <span aria-label={`${count} of 11 photos`}>{count}/11</span>
                        </Badge>
                        {isExpanded ? (
                          <ChevronDown className="h-4 w-4 text-muted-foreground" />
                        ) : (
                          <ChevronRight className="h-4 w-4 text-muted-foreground" />
                        )}
                      </div>
                    </Button>
                  </CollapsibleTrigger>
                  <CollapsibleContent className="pt-2 pb-4 px-2">
                    <VehiclePhotoManager
                      vehicleId={vehicle.id}
                      vehicleName={vehicle.name}
                      onUploadClick={() => {
                        setUploadForVehicle(vehicle.id);
                        setUploadModalOpen(true);
                      }}
                      compact
                    />
                  </CollapsibleContent>
                </Collapsible>
              );
            })}
          </CardContent>
        </Card>
      )}

      {/* Bulk Upload Modal */}
      <BulkUploadModal
        open={uploadModalOpen}
        onOpenChange={(open) => {
          setUploadModalOpen(open);
          if (!open) {
            setUploadForVehicle(null);
            // Force refresh all stats after upload modal closes
            refetchStats?.();
            refetchPhotos?.();
            refetchQueue?.();
          }
        }}
        vehicles={vehicles}
        preSelectedVehicleId={uploadForVehicle || undefined}
        onReviewQueue={() => setShowReviewQueue(true)}
        onComplete={() => {
          refetchStats?.();
          refetchPhotos?.();
          refetchQueue?.();
        }}
      />

      {/* Add Vehicle from Photo Wizard */}
      <AddVehicleFromPhotoWizard
        open={addVehicleWizardOpen}
        onOpenChange={setAddVehicleWizardOpen}
        onComplete={() => {
          refetchStats?.();
          refetchPhotos?.();
        }}
      />
    </div>
  );
};
