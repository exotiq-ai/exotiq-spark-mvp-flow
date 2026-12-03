import { useState, useEffect, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";

import { AddVehicleDialog } from "@/components/dialogs/AddVehicleDialog";
import { ImportWizard } from "@/components/import/ImportWizard";
import { SetupReadinessPanel } from "./SetupReadinessPanel";

import { useLocationFilteredFleet } from "@/hooks/useLocationFilteredFleet";
import { useProfile } from "@/hooks/useProfile";
import { useAuth } from "@/contexts/AuthContext";
import { useTeam } from "@/contexts/TeamContext";
import { useToast } from "@/hooks/use-toast";
import { motion } from "framer-motion";
import { 
  SkeletonBanner, 
  SkeletonQuickActions, 
  SkeletonModuleNav 
} from "@/components/ui/skeleton-specialized";
import { SkeletonLineChart, SkeletonDonutChart, SkeletonTable } from "@/components/ui/skeleton-card";
import { performHardReload, isInRecoveryMode } from "@/lib/staleBuildRecovery";
import { supabase } from "@/integrations/supabase/client";
import { DailyBriefCard } from "./DailyBriefCard";
import { PulseStrip } from "./PulseStrip";
import { LiveActivityStrip } from "./widgets/LiveActivityStrip";
import { QuickJumpTiles } from "./widgets/QuickJumpTiles";
import { 
  Sparkles,
  Plus,
  AlertCircle,
  RefreshCw,
  AlertTriangle,
  RotateCcw,
  LogOut,
  Play
} from "lucide-react";

interface DashboardOverviewEnhancedProps {
  onModuleClick: (moduleId: string) => void;
}

export const DashboardOverviewEnhanced = ({ onModuleClick }: DashboardOverviewEnhancedProps) => {
  const [showAddVehicleDialog, setShowAddVehicleDialog] = useState(false);
  const [showImportWizard, setShowImportWizard] = useState(false);
  const [showClearCacheConfirm, setShowClearCacheConfirm] = useState(false);
  const [loadingDuration, setLoadingDuration] = useState(0);
  
  const { vehicles, loading, error, createVehicle, refreshData } = useLocationFilteredFleet();
  const { signOut, loading: authLoading } = useAuth();
  const { profile } = useProfile();
  const { currentTeam, loading: teamLoading, error: teamError } = useTeam();
  const { toast } = useToast();
  const [isRetrying, setIsRetrying] = useState(false);



  // Listen for post-tour events to open dialogs
  useEffect(() => {
    const openVehicle = () => setShowAddVehicleDialog(true);
    const openImport = () => setShowImportWizard(true);
    window.addEventListener('open-add-vehicle', openVehicle);
    window.addEventListener('open-import-wizard', openImport);
    return () => {
      window.removeEventListener('open-add-vehicle', openVehicle);
      window.removeEventListener('open-import-wizard', openImport);
    };
  }, []);

  // Track loading duration to show recovery options if stuck
  useEffect(() => {
    if (loading) {
      setLoadingDuration(0);
      const interval = setInterval(() => {
        setLoadingDuration(d => d + 1);
      }, 1000);
      return () => clearInterval(interval);
    } else {
      setLoadingDuration(0);
    }
  }, [loading]);

  // PHASE 5: Session-aware retry handler
  const handleSessionAwareRetry = useCallback(async () => {
    setIsRetrying(true);
    
    try {
      // First, attempt to refresh the session
      const { error: refreshError } = await supabase.auth.refreshSession();
      
      if (refreshError) {
        // Session is truly expired, redirect to login
        toast({
          title: 'Session expired',
          description: 'Redirecting to login...',
          variant: 'destructive',
        });
        window.location.href = '/auth';
        return;
      }
      
      // Session refreshed successfully, retry data fetch
      await refreshData(true);
    } catch (err) {
      // Fallback: just try the data refresh anyway
      await refreshData(true);
    } finally {
      setIsRetrying(false);
    }
  }, [refreshData, toast]);
  
  // Loading state with streamlined skeletons and recovery options
  if (loading) {
    const showRecoveryBanner = loadingDuration >= 12;
    const inRecoveryMode = isInRecoveryMode();
    
    return (
      <div className="space-y-4 sm:space-y-6 pb-20 md:pb-24">
        {/* Recovery banner if loading takes too long */}
        {showRecoveryBanner && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-warning/10 border border-warning/30 rounded-lg p-4"
          >
            <div className="flex items-center gap-3 mb-3">
              <AlertTriangle className="h-5 w-5 text-warning shrink-0" />
              <div>
                <p className="font-medium text-foreground">Taking longer than expected</p>
                <p className="text-sm text-muted-foreground">
                  {inRecoveryMode 
                    ? "We already tried refreshing. Try clearing the cache if the issue persists."
                    : `Loading has been running for ${loadingDuration} seconds. Try these recovery options:`
                  }
                </p>
                {/* What we are still waiting on, in plain words (worth quoting to support). */}
                <p className="text-xs text-muted-foreground mt-1">
                  {authLoading
                    ? "Still checking your sign-in."
                    : teamLoading
                      ? "Still loading your team."
                      : !currentTeam
                        ? "We could not find a team for this account."
                        : "Still loading your vehicles and bookings."}
                  {teamError ? ` (${teamError})` : ""}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {/* Hard Reload - most reliable fix for stale assets */}
              <Button
                size="sm"
                onClick={() => performHardReload()}
                className="gap-2"
              >
                <RotateCcw className="h-4 w-4" />
                Hard Reload
              </Button>
              {/* Session-aware Retry - refreshes session first */}
              <Button
                variant="outline"
                size="sm"
                onClick={handleSessionAwareRetry}
                disabled={isRetrying}
                className="gap-2"
              >
                <RefreshCw className={`h-4 w-4 ${isRetrying ? 'animate-spin' : ''}`} />
                {isRetrying ? 'Refreshing...' : 'Refresh and retry'}
              </Button>
              {/* Clear Cache - nuclear option */}
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowClearCacheConfirm(true)}
                className="gap-2"
              >
                Clear Cache
              </Button>
              {/* Contact support link for persistent issues */}
              <Button
                variant="ghost"
                size="sm"
                asChild
                className="gap-2 text-muted-foreground"
              >
                <a href="mailto:hello@exotiq.ai?subject=Dashboard%20Loading%20Issue">
                  Contact Support
                </a>
              </Button>
            </div>
          </motion.div>
        )}
        
        <ConfirmationDialog
          open={showClearCacheConfirm}
          onOpenChange={setShowClearCacheConfirm}
          title="Clear cached data?"
          description="This signs you out and clears the data this browser has saved for the app. Nothing in your account is deleted."
          confirmText="Sign out and clear"
          variant="destructive"
          onConfirm={() => {
            // Use direct navigation to bypass React Router issues
            window.location.href = '/reset';
          }}
        />

        <SkeletonBanner />
        <SkeletonQuickActions count={3} />
        <SkeletonLineChart height={200} />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4">
          <SkeletonDonutChart size={160} />
          <SkeletonTable rows={3} />
        </div>
        <SkeletonModuleNav count={4} />
      </div>
    );
  }

  // Error state - show recovery UI with improved session-aware options
  if (error && !loading) {
    const isTimeoutError = error.includes('Timeout') || error.includes('timeout');
    const isNetworkError = error.includes('network') || error.includes('fetch');
    const isSessionError = error.includes('Session') || error.includes('session') || error.includes('expired');
    
    return (
      <div className="flex flex-col items-center justify-center py-16 space-y-4">
        <div className="h-16 w-16 rounded-full bg-destructive/10 flex items-center justify-center">
          <AlertCircle className="h-8 w-8 text-destructive" />
        </div>
        {/* The page's only heading in this state, so it is the h1 (levels never skip). */}
        <h1 className="text-xl font-semibold text-foreground">Unable to load data</h1>
        <p className="text-muted-foreground text-center max-w-md">
          {isSessionError
            ? "Your session may have expired. Try refreshing your session or sign in again."
            : isTimeoutError 
            ? "The connection timed out. This could be a slow network or a temporary issue."
            : isNetworkError
            ? "Network error. Check your internet connection and try again."
            : error}
        </p>
        <div className="flex flex-wrap gap-3 mt-4 justify-center">
          {/* Session-aware Retry - refreshes session first, then retries data */}
          <Button
            onClick={handleSessionAwareRetry}
            disabled={isRetrying}
            className="gap-2"
          >
            <RefreshCw className={`h-4 w-4 ${isRetrying ? 'animate-spin' : ''}`} />
            {isRetrying ? 'Refreshing...' : 'Refresh and retry'}
          </Button>
          
          {/* Hard Reload - most reliable fix for stale assets */}
          <Button
            variant="outline"
            onClick={() => performHardReload()}
            className="gap-2"
          >
            <RotateCcw className="h-4 w-4" />
            Hard Reload
          </Button>
          
          {/* Sign Out & Restart - clean escape hatch for auth issues */}
          <Button
            variant="outline"
            onClick={async () => {
              toast({
                title: 'Signing out...',
                description: 'You will be redirected to the login page.',
              });
              await signOut();
            }}
            className="gap-2"
          >
            <LogOut className="h-4 w-4" />
            Sign Out & Restart
          </Button>
          
          {/* Contact support for persistent issues */}
          {(isTimeoutError || isNetworkError) && (
            <Button
              variant="ghost"
              asChild
              className="gap-2 text-muted-foreground"
            >
              <a href="mailto:hello@exotiq.ai?subject=Dashboard%20Loading%20Error">
                Contact Support
              </a>
            </Button>
          )}
        </div>
      </div>
    );
  }

  // Empty state - show getting started UI for new users
  const firstName = profile?.full_name?.split(' ')[0] || 'there';
  const companyName = profile?.company_name;
  
  if (!loading && vehicles.length === 0) {
    return (
      <div className="space-y-8 pb-20">
        {/* Personalized Welcome */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: "spring", stiffness: 300, damping: 30 }}
          className="flex flex-col items-center justify-center py-12 space-y-4"
        >
          <motion.div
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ delay: 0.1, type: "spring", stiffness: 300, damping: 20 }}
            className="h-16 w-16 rounded-full bg-primary/10 flex items-center justify-center"
          >
            <Sparkles className="h-8 w-8 text-primary" />
          </motion.div>
          <h1 className="text-xl font-semibold text-foreground">
            Welcome, {firstName}.
          </h1>
          <p className="text-muted-foreground text-center max-w-md">
            Let's get {companyName ? <span className="font-medium text-foreground">{companyName}</span> : 'your fleet'} set up and running.
          </p>
          
          {/* Primary: add the first car. Watching comes second. */}
          <div className="flex flex-col items-center gap-3 mt-4">
            <Button
              size="lg"
              onClick={() => setShowAddVehicleDialog(true)}
              className="gap-2 min-w-[260px]"
            >
              <Plus className="h-5 w-5" />
              Add your first vehicle
            </Button>
            <div className="flex items-center gap-4">
              <button
                onClick={() => setShowImportWizard(true)}
                className="text-sm text-muted-foreground hover:text-foreground transition-colors underline-offset-4 hover:underline"
              >
                Import a spreadsheet
              </button>
              <button
                onClick={() => window.dispatchEvent(new Event('start-demo-tour'))}
                className="text-sm text-muted-foreground hover:text-foreground transition-colors underline-offset-4 hover:underline inline-flex items-center gap-1.5"
              >
                <Play className="h-3.5 w-3.5" />
                See how it works
              </button>
            </div>
          </div>

        </motion.div>

        <SetupReadinessPanel />

        
        {/* Dialogs */}
        <AddVehicleDialog
          open={showAddVehicleDialog}
          onOpenChange={setShowAddVehicleDialog}
          onSubmit={createVehicle}
        />
        <Dialog open={showImportWizard} onOpenChange={setShowImportWizard}>
          <DialogContent className="max-w-4xl max-h-[90vh] overflow-hidden flex flex-col">
            <DialogHeader>
              <DialogTitle>Import fleet</DialogTitle>
            </DialogHeader>
            <div className="flex-1 overflow-y-auto">
              <ImportWizard 
                onClose={() => setShowImportWizard(false)}
                onComplete={() => {
                  setShowImportWizard(false);
                  refreshData(true);
                }}
              />
            </div>
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  return (
    <>
      {/* Opened by the post-tour "add a vehicle" choice (see the open-add-vehicle listener above) */}
      <AddVehicleDialog
        open={showAddVehicleDialog}
        onOpenChange={setShowAddVehicleDialog}
        onSubmit={createVehicle}
      />

      {/* Content wrapper — Quiet Command dashboard (dailyBrief is always on) */}
      <div className="relative">
        {/* Full content width, like every other module (it used to stop at 1024 px, left-aligned,
            so the page edge jumped when moving between Dashboard and Bookings). */}
        <div className="space-y-8 sm:space-y-10 pb-6 md:pb-24">
          {/* Setup readiness — hides itself once everything is in place */}
          <SetupReadinessPanel />

          {/* Band 1 — Hero brief */}
          <DailyBriefCard onModuleClick={onModuleClick} />

          {/* Band 2 — Today at a glance */}
          <PulseStrip onModuleClick={onModuleClick} />

          {/* Band 3 — Live activity (+ module jumps on the phone) */}
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.15 }}
            className="space-y-6"
          >
            <LiveActivityStrip />
            {/* Jump-to tiles on the phone only: from 768 px the sidebar rail already lists every
                destination (owner decision, council round 4). */}
            <div className="md:hidden" data-testid="quick-jump-phone-only">
              <QuickJumpTiles onModuleClick={onModuleClick} />
            </div>
          </motion.div>
        </div>
      </div>

    </>
  );
};

export default DashboardOverviewEnhanced;
