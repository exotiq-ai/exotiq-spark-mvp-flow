import { useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useFleet } from '@/contexts/FleetContext';
import { useToast } from '@/hooks/use-toast';
import { describeError } from '@/lib/describeError';

export type OpsStatus = 
  | 'not_set'
  | 'pending_inspection'
  | 'needs_wash'
  | 'washing'
  | 'needs_fuel'
  | 'clean_ready'
  | 'check_out_ready'
  | 'renter_has'
  | 'check_in_required';

/** The five status tones of the design system. A status never gets a colour of its own. */
export type OpsStatusTone = 'success' | 'warning' | 'destructive' | 'primary' | 'muted';

export interface OpsStatusConfig {
  /** Sentence case, as it is shown. */
  label: string;
  tone: OpsStatusTone;
  /** Token classes for the tone: the word, a faint fill behind it, and its border. */
  color: string;
  bgColor: string;
  borderColor: string;
  /** lucide icon name. Within one tone the icon and the word tell the statuses apart. */
  icon: string;
  description: string;
  nextStates: OpsStatus[];
}

/** One set of classes per tone, tokens only (no palette names, and never the orange accent). */
export const OPS_TONE_CLASSES: Record<OpsStatusTone, Pick<OpsStatusConfig, 'color' | 'bgColor' | 'borderColor'>> = {
  success: { color: 'text-success-text', bgColor: 'bg-success/10', borderColor: 'border-success/30' },
  warning: { color: 'text-warning-text', bgColor: 'bg-warning/10', borderColor: 'border-warning/30' },
  destructive: { color: 'text-destructive-text', bgColor: 'bg-destructive/10', borderColor: 'border-destructive/30' },
  primary: { color: 'text-primary-text', bgColor: 'bg-primary/10', borderColor: 'border-primary/30' },
  muted: { color: 'text-muted-foreground', bgColor: 'bg-muted', borderColor: 'border-border' },
};

const ops = (
  tone: OpsStatusTone,
  rest: Omit<OpsStatusConfig, 'tone' | 'color' | 'bgColor' | 'borderColor'>,
): OpsStatusConfig => ({ tone, ...OPS_TONE_CLASSES[tone], ...rest });

// Tones: something to do before the car can go out = warning; ready = success; a step in hand or a
// handover waiting = primary; nothing to act on = muted; a returned car not yet checked in = destructive.
export const OPS_STATUS_CONFIG: Record<OpsStatus, OpsStatusConfig> = {
  not_set: ops('muted', {
    label: 'Not set',
    icon: 'CircleDashed',
    description: 'Ops status has not been set',
    nextStates: ['pending_inspection', 'clean_ready'],
  }),
  pending_inspection: ops('warning', {
    label: 'Pending inspection',
    icon: 'ClipboardCheck',
    description: 'Vehicle needs inspection before next rental',
    nextStates: ['needs_wash', 'needs_fuel', 'clean_ready'],
  }),
  needs_wash: ops('warning', {
    label: 'Needs wash',
    icon: 'Droplets',
    description: 'Vehicle requires cleaning',
    nextStates: ['washing'],
  }),
  washing: ops('primary', {
    label: 'Washing',
    icon: 'Loader2',
    description: 'Vehicle is being washed',
    nextStates: ['clean_ready', 'needs_fuel'],
  }),
  needs_fuel: ops('warning', {
    label: 'Needs fuel',
    icon: 'Fuel',
    description: 'Vehicle needs to be fueled',
    nextStates: ['clean_ready'],
  }),
  clean_ready: ops('success', {
    label: 'Clean & ready',
    icon: 'CheckCircle2',
    description: 'Vehicle is ready for rental',
    nextStates: ['check_out_ready'],
  }),
  check_out_ready: ops('primary', {
    label: 'Ready for pickup',
    icon: 'UserCheck',
    description: 'Vehicle is ready for customer pickup',
    nextStates: ['renter_has'],
  }),
  renter_has: ops('muted', {
    label: 'With renter',
    icon: 'Car',
    description: 'Vehicle is currently rented out',
    nextStates: ['check_in_required'],
  }),
  check_in_required: ops('destructive', {
    label: 'Check-in required',
    icon: 'LogIn',
    description: 'Vehicle returned, needs check-in processing',
    nextStates: ['pending_inspection'],
  }),
};

export const useVehicleOpsStatus = () => {
  const { user } = useAuth();
  const { refreshData } = useFleet();
  const { toast } = useToast();

  const updateOpsStatus = useCallback(async (
    vehicleId: string,
    newStatus: OpsStatus
  ): Promise<boolean> => {
    if (!user) return false;

    try {
      const { error } = await supabase
        .from('vehicles')
        .update({
          ops_status: newStatus,
          last_ops_update: new Date().toISOString(),
        })
        .eq('id', vehicleId);

      if (error) throw error;

      // Haptic feedback on mobile
      if ('vibrate' in navigator) {
        navigator.vibrate(10);
      }

      await refreshData();

      const config = OPS_STATUS_CONFIG[newStatus];
      toast({
        title: 'Status updated',
        description: `Vehicle is now "${config.label}"`,
      });

      return true;
    } catch (error) {
      console.error('Error updating ops status:', error);
      toast({
        title: 'Status not updated',
        description: describeError(error, 'The status could not be saved. Please try again.'),
        variant: 'destructive',
      });
      return false;
    }
  }, [user, refreshData, toast]);

  const getStatusConfig = useCallback((status: OpsStatus | string | null): OpsStatusConfig => {
    if (!status || !(status in OPS_STATUS_CONFIG)) {
      return OPS_STATUS_CONFIG.not_set;
    }
    return OPS_STATUS_CONFIG[status as OpsStatus];
  }, []);

  const getNextStates = useCallback((currentStatus: OpsStatus | string | null): OpsStatus[] => {
    const config = getStatusConfig(currentStatus);
    return config.nextStates;
  }, [getStatusConfig]);

  return {
    updateOpsStatus,
    getStatusConfig,
    getNextStates,
    OPS_STATUS_CONFIG,
  };
};
