import { useState, useCallback, useRef, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { motion } from 'framer-motion';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { uploadMetrics, formatBytes } from '@/lib/uploadMetrics';
import {
  Image,
  Upload,
  ListChecks,
  Car,
  Star,
  AlertTriangle,
  Camera,
  ArrowRight,
  Sparkles,
  ChevronDown,
  ChevronRight,
  Plus,
  TrendingDown,
  Zap,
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
              <h3 className="font-semibold text-destructive-text">Failed to load Photo Hub</h3>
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
          ← Back to Photo Hub
        </Button>
        <PhotoReviewQueue vehicles={vehicles} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold flex items-center gap-2">
            <Camera className="h-5 w-5 text-primary" />
            Photo Hub
          </h2>
          <p className="text-sm text-muted-foreground">
            Manage vehicle photos with AI-powered analysis
          </p>
        </div>
        {/* Bulk Upload leads and takes the full row on phones; the rest wrap under it. */}
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => setUploadModalOpen(true)} className="w-full sm:w-auto sm:order-last">
            <Upload className="h-4 w-4 mr-2" />
            Bulk Upload
          </Button>
          {queueCount > 0 && (
            <Button 
              variant="outline" 
              onClick={() => setShowReviewQueue(true)}
              className="relative"
            >
              <ListChecks className="h-4 w-4 mr-2" />
              Review Queue
              <Badge 
                variant="destructive" 
                className="absolute -top-2 -right-2 h-5 min-w-[20px] px-1"
              >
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
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard
          title="Total Photos"
          value={stats.totalPhotos}
          icon={Image}
          loading={loading}
        />
        <StatCard
          title="Vehicles with Photos"
          value={stats.vehiclesWithPhotos}
          subtitle={`${stats.vehiclesWithPhotos} of ${vehicles.length} vehicles`}
          icon={Car}
          loading={loading}
          highlight={stats.vehiclesWithPhotos === vehicles.length}
        />
        <StatCard
          title="Hero Photos"
          value={stats.heroPhotos}
          subtitle={stats.heroPhotos === vehicles.length ? 'All set!' : `${stats.heroPhotos} of ${vehicles.length} set`}
          icon={Star}
          loading={loading}
        />
        <StatCard
          title="Pending Review"
          value={stats.unmatchedPhotos}
          icon={ListChecks}
          loading={loading}
          onClick={() => stats.unmatchedPhotos > 0 && setShowReviewQueue(true)}
          clickable={stats.unmatchedPhotos > 0}
        />
      </div>
      {/* Session Metrics Banner */}
      {uploadMetrics.hasEntries() && (() => {
        const sessionStats = uploadMetrics.getSessionStats();
        return (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex items-center gap-4 p-3 rounded-lg bg-muted/50 border text-sm"
          >
            <span className="font-medium text-foreground">Session Summary</span>
            {sessionStats.savedBytes > 0 && (
              <span className="flex items-center gap-1 text-muted-foreground">
                <TrendingDown className="h-3.5 w-3.5 text-success-text" />
                Saved {formatBytes(sessionStats.savedBytes)} ({Math.round(sessionStats.compressionRatio * 100)}% smaller)
              </span>
            )}
            {sessionStats.autoMatchCount > 0 && (
              <span className="flex items-center gap-1 text-muted-foreground">
                <Zap className="h-3.5 w-3.5 text-primary" />
                Auto-matched {sessionStats.autoMatchCount}/{sessionStats.totalUploads}
              </span>
            )}
          </motion.div>
        );
      })()}

      {/* Quick Actions / Empty State */}
      {stats.totalPhotos === 0 ? (
        <Card className="border-dashed">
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
        <div className="grid md:grid-cols-2 gap-4">
          {/* Vehicles Needing Photos */}
          {stats.vehiclesWithoutPhotos > 0 && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-500" />
                  Vehicles Missing Photos
                </CardTitle>
                <CardDescription>
                  {stats.vehiclesWithoutPhotos} vehicle{stats.vehiclesWithoutPhotos !== 1 ? 's' : ''} without any photos
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {(showAllMissing ? vehiclesMissingPhotos : vehiclesMissingPhotos.slice(0, MISSING_PREVIEW))
                    .map(vehicle => (
                      <div 
                        key={vehicle.id}
                        className="flex items-center justify-between gap-2 p-2 rounded-lg bg-muted/50"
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
                  {vehiclesMissingPhotos.length > MISSING_PREVIEW && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="w-full h-10 sm:h-9"
                      aria-expanded={showAllMissing}
                      onClick={() => setShowAllMissing((v) => !v)}
                    >
                      {showAllMissing ? 'Show fewer' : `Show all ${vehiclesMissingPhotos.length}`}
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          {/* AI Analysis Summary */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-primary" />
                Photo Quality
              </CardTitle>
              <CardDescription>
                Average quality score across all photos
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex items-baseline gap-4">
                <span
                  className={cn(
                    'text-3xl font-bold tabular-nums',
                    stats.averageQualityScore < 50 && 'text-destructive-text'
                  )}
                >
                  {stats.averageQualityScore}%
                </span>
                <div className="flex-1">
                  <p className="text-sm text-muted-foreground">
                    {stats.averageQualityScore >= 80 
                      ? 'Excellent photo quality across your fleet'
                      : stats.averageQualityScore >= 50
                        ? 'Good quality, some photos could be improved'
                        : 'Consider retaking some low-quality photos'}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Vehicle Photo Browser */}
      {stats.totalPhotos > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Car className="h-4 w-4 text-primary" />
              Photos by Vehicle
            </CardTitle>
            <CardDescription>
              Click a vehicle to manage its photos. A complete listing has 11.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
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
                      className="w-full justify-between gap-3 hover:bg-muted/50 h-auto py-3 whitespace-normal"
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
                            'text-xs',
                            count >= 8 && 'border-success/50 text-success-text',
                            count >= 4 && count < 8 && 'border-amber-500/50 text-amber-700 dark:text-amber-400',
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

// Stat Card Component
interface StatCardProps {
  title: string;
  value: number;
  subtitle?: string;
  icon: React.ComponentType<{ className?: string }>;
  loading?: boolean;
  highlight?: boolean;
  warning?: boolean;
  onClick?: () => void;
  clickable?: boolean;
}

const StatCard = ({
  title,
  value,
  subtitle,
  icon: Icon,
  loading,
  highlight,
  warning,
  onClick,
  clickable,
}: StatCardProps) => {
  return (
    <motion.div whileHover={clickable ? { scale: 1.02 } : undefined}>
      <Card 
        className={cn(
          'transition-colors',
          clickable && 'cursor-pointer hover:border-primary/50',
          highlight && 'border-success/50 bg-success/5',
          warning && 'border-amber-500/30 bg-amber-500/5'
        )}
        onClick={onClick}
      >
        <CardContent className="p-4">
          <div className="flex items-start justify-between">
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">{title}</p>
              {loading ? (
                <Skeleton className="h-8 w-16" />
              ) : (
                <p className={cn(
                  'text-2xl font-bold',
                  highlight && 'text-success-text',
                  warning && 'text-amber-700 dark:text-amber-400'
                )}>
                  {value}
                </p>
              )}
              {subtitle && (
                <p className="text-xs text-muted-foreground">{subtitle}</p>
              )}
            </div>
            <div className={cn(
              'p-2 rounded-lg',
              highlight ? 'bg-success/10' : warning ? 'bg-amber-500/10' : 'bg-primary/10'
            )}>
              <Icon className={cn(
                'h-5 w-5',
                highlight ? 'text-success-text' : warning ? 'text-amber-500' : 'text-primary'
              )} />
            </div>
          </div>
          {clickable && (
            <div className="flex items-center gap-1 mt-2 text-xs text-primary">
              <span>View queue</span>
              <ArrowRight className="h-3 w-3" />
            </div>
          )}
        </CardContent>
      </Card>
    </motion.div>
  );
};
