import { useState, useCallback, useRef, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { uploadMetrics, formatBytes } from '@/lib/uploadMetrics';
import {
  Upload,
  ListChecks,
  AlertTriangle,
  Camera,
  ChevronDown,
  ChevronRight,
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
import { EmptyState } from '@/components/common/EmptyState';
import { describeFunctionError } from '@/lib/functionError';
import { KpiRail } from '@/components/common/KpiRail';
import { missingPhotosLine, photoCoverage, photoKpis } from '@/lib/fleetTabKpis';
import { vehicleSubtitle } from '@/lib/fleetCardStatus';
import { showMoreSlice, SHOW_MORE_STEP } from '@/lib/showMore';
import { ShowMoreRow } from '@/components/dashboard/ShowMoreRow';

/** Cars listed under "Vehicles missing photos" before "Show all". */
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
  const [isCleaningUp, setIsCleaningUp] = useState(false);
  const previousQueueCountRef = useRef<number>(queueCount);

  const [showAllMissing, setShowAllMissing] = useState(false);
  const [vehicleCount, setVehicleCount] = useState(SHOW_MORE_STEP);
  const vehiclePage = showMoreSlice(vehicles, vehicleCount, { keep: (v) => v.id === expandedVehicle });
  // One source for the line, the list, its button and the summary figure: the vehicles on screen.
  // (The stats query also counts archived cars, which is why the line once said 31 above "Show all 30".)
  const { missing: vehiclesMissingPhotos, withPhotos: vehiclesWithPhotos } = photoCoverage(vehicles, photoCountByVehicle);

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
              Try again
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
        {/* Phone: the actions share the row at equal widths, so they read as one set. */}
        <Button onClick={() => setUploadModalOpen(true)} className="flex-1 sm:flex-none sm:order-last">
          <Upload className="h-4 w-4 mr-2" />
          Bulk upload
        </Button>
        {queueCount > 0 && (
          <Button variant="outline" className="flex-1 sm:flex-none" onClick={() => setShowReviewQueue(true)}>
            <ListChecks className="h-4 w-4 mr-2" />
            Review queue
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
            Clean up
          </Button>
        )}
        {/* No second "new vehicle" button here: the page header's "Add vehicle" is on every tab. */}
      </div>

      {/* Summary: nothing is drawn before the first photo (the empty state below covers that) */}
      {loading ? (
        <div className="h-14 rounded-lg bg-muted/50 animate-pulse" aria-hidden="true" />
      ) : (
        <KpiRail label="Photo totals" items={photoKpis({ ...stats, vehiclesWithPhotos }, vehicles.length)} />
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
        // The shared empty state sits flat on the page: no dashed card around it.
        <EmptyState
          icon={Camera}
          title="No photos yet"
          description="Upload vehicle photos to get started. Each photo is analysed and sorted automatically."
          action={{
            label: "Upload photos",
            onClick: () => setUploadModalOpen(true),
          }}
        />
      ) : (
        vehiclesMissingPhotos.length > 0 && (
          // A section on the page, not a box: a title, a line, and hairline rows (as on the other tabs).
          <section aria-labelledby="missing-photos-heading">
            {/* A section title is an h2 on every Fleet tab. */}
            <h2 id="missing-photos-heading" className="text-base font-semibold flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-warning-text" aria-hidden />
              Vehicles missing photos
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">{missingPhotosLine(vehiclesMissingPhotos.length)}</p>
            <ul className="mt-2 divide-y divide-border/60 border-y border-border/60">
              {(showAllMissing ? vehiclesMissingPhotos : vehiclesMissingPhotos.slice(0, MISSING_PREVIEW))
                .map(vehicle => (
                  <li
                    key={vehicle.id}
                    className="flex items-center justify-between gap-2 py-1.5"
                  >
                    <span className="row-title text-sm min-w-0 break-words">{vehicle.name}</span>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-10 lg:h-9 flex-shrink-0"
                      aria-label={`Add photos for ${vehicle.name}`}
                      onClick={() => {
                        setUploadForVehicle(vehicle.id);
                        setUploadModalOpen(true);
                      }}
                    >
                      <Upload className="h-3 w-3 mr-1" />
                      Add
                    </Button>
                  </li>
                ))}
            </ul>
            {vehiclesMissingPhotos.length > MISSING_PREVIEW && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-10 lg:h-9 mt-1 px-0 text-primary-text hover:text-primary-text hover:bg-transparent"
                aria-expanded={showAllMissing}
                onClick={() => setShowAllMissing((v) => !v)}
              >
                {showAllMissing ? 'Show fewer' : `Show all ${vehiclesMissingPhotos.length}`}
              </Button>
            )}
          </section>
        )
      )}

      {/* Vehicle Photo Browser */}
      {stats.totalPhotos > 0 && (
        <section aria-labelledby="photos-by-vehicle-heading">
          <h2 id="photos-by-vehicle-heading" className="text-base font-semibold">Photos by vehicle</h2>
          <p className="mt-1 text-sm text-muted-foreground">Select a vehicle to manage its photos. A complete listing has 11.</p>
          {/* Paged like the other lists: 24 rows, then "Show 24 more". An open vehicle stays mounted. */}
          <div className="mt-2 divide-y divide-border/60 border-y border-border/60">
            {vehiclePage.shown.map(vehicle => {
              const count = photoCountByVehicle[vehicle.id] || 0;
              const isExpanded = expandedVehicle === vehicle.id;
              const subtitle = vehicleSubtitle(vehicle.name, vehicle);

              return (
                <Collapsible
                  key={vehicle.id}
                  open={isExpanded}
                  onOpenChange={(open) => setExpandedVehicle(open ? vehicle.id : null)}
                >
                  <CollapsibleTrigger asChild>
                    <Button
                      variant="ghost"
                      className="w-full justify-between gap-3 rounded-none hover:bg-muted/50 h-auto min-h-10 py-3 px-0 sm:px-2 whitespace-normal"
                    >
                      <span className="text-left min-w-0">
                        {/* The name wraps rather than being cut; the second line only shows what the
                            name does not already say. */}
                        <span className="row-title block text-sm break-words">{vehicle.name}</span>
                        {subtitle && <span className="block text-xs text-muted-foreground truncate">{subtitle}</span>}
                      </span>
                      <span className="flex items-center gap-2 flex-shrink-0">
                        <Badge
                          variant="outline"
                          className={cn(
                            'text-xs tabular-nums',
                            count >= 8 && 'border-success/50 text-success-text',
                            count >= 4 && count < 8 && 'border-warning/50 text-warning-text',
                            count < 4 && 'border-muted-foreground/30 text-muted-foreground'
                          )}
                        >
                          <Camera className="h-3 w-3 mr-1" aria-hidden="true" />
                          <span aria-label={`${count} of 11 photos`}>{count}/11</span>
                        </Badge>
                        {isExpanded ? (
                          <ChevronDown className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                        ) : (
                          <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                        )}
                      </span>
                    </Button>
                  </CollapsibleTrigger>
                  <CollapsibleContent className="pt-2 pb-4">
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
          </div>
          <ShowMoreRow
            nextStep={vehiclePage.nextStep}
            shown={vehiclePage.shown.length}
            total={vehicles.length}
            noun="vehicles"
            onShowMore={() => setVehicleCount((c) => c + SHOW_MORE_STEP)}
          />
        </section>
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
    </div>
  );
};
