import React, { createContext, useContext, useState, useEffect, useCallback, useRef, useMemo, ReactNode } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from './AuthContext';
import { useTeam } from './TeamContext';
import { useToast } from '@/hooks/use-toast';
import { Database } from '@/integrations/supabase/types';
import { z } from 'zod';
import confetti from 'canvas-confetti';
import { devLog, devError, devWarn } from '@/lib/logger';
import { describeFunctionError } from '@/lib/functionError';

import { useRealtimeReconnect } from '@/hooks/useRealtimeReconnect';
import {
  customerSchema,
  cleanCustomerInput,
  bookingSchema,
  messageSchema,
  damageClaimSchema,
  paymentSchema,
  vehicleSchema
} from '@/lib/validationSchemas';
import { operatorPayments, exotiqFeePayments } from '@/lib/paymentLegs';
import { fetchAllPages } from '@/lib/fetchAllPages';
import { bookingsInViewFilter } from '@/lib/outstandingBalances';

// Bookings that ended more than this many days ago are not loaded with the fleet, unless they are still in an
// owed status (pending, awaiting payment, confirmed, out): those load whatever their end date, so what the
// operator is owed (Home, Bookings → Payments, Vault) never loses a debt for being old (bookingsInViewFilter).
const BOOKINGS_WINDOW_DAYS = 90;

type Vehicle = Database['public']['Tables']['vehicles']['Row'];
type Booking = Database['public']['Tables']['bookings']['Row'];
type Document = Database['public']['Tables']['documents']['Row'];
type Maintenance = Database['public']['Tables']['maintenance_schedules']['Row'];
type Message = Database['public']['Tables']['messages']['Row'];
type Customer = Database['public']['Tables']['customers']['Row'];
type CustomerNote = Database['public']['Tables']['customer_notes']['Row'];
type VehicleInspection = Database['public']['Tables']['vehicle_inspections']['Row'];
type DamageClaim = Database['public']['Tables']['damage_claims']['Row'];
type Payment = Database['public']['Tables']['payments']['Row'];

interface FleetContextType {
  vehicles: Vehicle[];
  bookings: Booking[];
  documents: Document[];
  maintenance: Maintenance[];
  messages: Message[];
  customers: Customer[];
  customerNotes: CustomerNote[];
  inspections: VehicleInspection[];
  damageClaims: DamageClaim[];
  /** The operator's own payments (the Exotiq charge of marketplace bookings is left out, see lib/paymentLegs). */
  payments: Payment[];
  /** The Exotiq charge rows of marketplace bookings: paid by the renter to Exotiq, not operator revenue. */
  exotiqFeePayments: Payment[];
  revenue: { today: number; month: number; change: number | null };
  loading: boolean;
  isRefreshing: boolean; // New: show subtle "updating" state without blocking UI
  error: string | null;
  applyPriceOptimization: (vehicleId: string, newRate: number) => Promise<void>;
  updateVehicle: (vehicleId: string, updates: Partial<Vehicle>, options?: { silent?: boolean; source?: string }) => Promise<boolean>;
  createVehicle: (vehicle: Omit<Database['public']['Tables']['vehicles']['Insert'], 'user_id'>) => Promise<{ id: string; name: string } | undefined>;
  deleteVehicle: (vehicleId: string, options?: { silent?: boolean }) => Promise<boolean>;
  deleteVehicles: (vehicleIds: string[]) => Promise<{ success: number; failed: number }>;
  archiveVehicle: (vehicleId: string) => Promise<boolean>;
  restoreVehicleFromArchive: (vehicleId: string) => Promise<boolean>;
  trashVehicle: (vehicleId: string) => Promise<{ ok: boolean; error?: string }>;
  restoreVehicleFromTrash: (vehicleId: string) => Promise<boolean>;
  purgeVehicleNow: (vehicleId: string) => Promise<boolean>;
  createBooking: (booking: Omit<Database['public']['Tables']['bookings']['Insert'], 'user_id'>) => Promise<void>;
  updateBookingStatus: (bookingId: string, status: Booking['status']) => Promise<void>;
  updateBookingVehicle: (bookingId: string, newVehicleId: string) => Promise<void>;
  updateBookingDetails: (bookingId: string, updates: Partial<Booking>) => Promise<void>;
  uploadDocument: (document: Omit<Database['public']['Tables']['documents']['Insert'], 'user_id'>) => Promise<void>;
  deleteDocument: (documentId: string) => Promise<void>;
  createMaintenance: (maintenance: Omit<Database['public']['Tables']['maintenance_schedules']['Insert'], 'user_id'>) => Promise<void>;
  sendMessage: (message: Omit<Database['public']['Tables']['messages']['Insert'], 'user_id'>) => Promise<void>;
  generateReport: (reportType: string, dateRange: { start: string; end: string }, format: string) => Promise<void>;
  createCustomer: (customer: Omit<Database['public']['Tables']['customers']['Insert'], 'user_id'>) => Promise<void>;
  updateCustomer: (customerId: string, updates: Partial<Customer>) => Promise<void>;
  addCustomerNote: (customerId: string, note: string, createdBy: string) => Promise<void>;
  blacklistCustomer: (customerId: string, reason: string) => Promise<void>;
  deleteCustomer: (customerId: string) => Promise<boolean>;
  createInspection: (inspection: Omit<Database['public']['Tables']['vehicle_inspections']['Insert'], 'user_id'>) => Promise<void>;
  createInspectionWithPhotos: (inspection: Omit<Database['public']['Tables']['vehicle_inspections']['Insert'], 'user_id'>, photos: Array<{ photo_url: string; photo_type: string; storage_path: string }>) => Promise<void>;
  createDamageClaim: (claim: Omit<Database['public']['Tables']['damage_claims']['Insert'], 'user_id'>) => Promise<void>;
  createPayment: (payment: Omit<Database['public']['Tables']['payments']['Insert'], 'user_id'>) => Promise<void>;
  refreshData: (force?: boolean) => Promise<void>;
  refreshBookings: () => void;
  refreshPayments: () => void;
  refreshDamageClaims: () => void;
  refreshCustomers: () => void;
  refreshInspections: () => void;
  refreshMaintenance: () => void;
}

const FleetContext = createContext<FleetContextType | undefined>(undefined);

export const FleetProvider = ({ children }: { children: ReactNode }) => {
  const { toast } = useToast();
  const { user, loading: authLoading } = useAuth();
  const { currentTeam, selectedLocationId, loading: teamLoading } = useTeam();
  
  // CRITICAL: Separate "initial loading" (full-screen spinner) from "background refreshing"
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  // Enterprise-grade concurrency controls
  const refreshSeqRef = useRef(0);
  const isRefreshingRef = useRef(false);
  const hasInitializedForUserRef = useRef<string | null>(null);
  const lastTeamIdRef = useRef<string | null>(null);
  
  const [revenue, setRevenue] = useState<{ today: number; month: number; change: number | null }>({ today: 0, month: 0, change: null });
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [documents, setDocuments] = useState<Document[]>([]);
  const [maintenance, setMaintenance] = useState<Maintenance[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerNotes, setCustomerNotes] = useState<CustomerNote[]>([]);
  const [inspections, setInspections] = useState<VehicleInspection[]>([]);
  const [damageClaims, setDamageClaims] = useState<DamageClaim[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const operatorPaymentRows = useMemo(() => operatorPayments(payments), [payments]);
  const exotiqFeePaymentRows = useMemo(() => exotiqFeePayments(payments), [payments]);

  // Helper to get current filters - use refs to avoid stale closures
  const userRef = useRef(user);
  const teamRef = useRef(currentTeam);
  
  useEffect(() => { userRef.current = user; }, [user]);
  useEffect(() => { teamRef.current = currentTeam; }, [currentTeam]);

  // CRITICAL: Only hard-reset when USER changes (actual account switch)
  // Team changes get a soft refresh (no UI wipe)
  useEffect(() => {
    if (user?.id !== hasInitializedForUserRef.current) {
      // User actually changed - hard reset
      if (hasInitializedForUserRef.current !== null) {
        devLog('[FleetContext] User switched:', hasInitializedForUserRef.current, '->', user?.id);
        // Clear all data for security
        setVehicles([]);
        setBookings([]);
        setDocuments([]);
        setMaintenance([]);
        setMessages([]);
        setCustomers([]);
        setCustomerNotes([]);
        setInspections([]);
        setDamageClaims([]);
        setPayments([]);
        setRevenue({ today: 0, month: 0, change: 0 });
        setLoading(true);
        setError(null);
      }
      hasInitializedForUserRef.current = user?.id || null;
      lastTeamIdRef.current = null; // Reset team tracking for new user
    }
  }, [user?.id]);

  // Core refresh logic - enterprise-grade with concurrency guard and session validation
  const refreshDataCore = useCallback(async (opts: { 
    isInitialLoad?: boolean;
    forceTeamId?: string | null;
  } = {}) => {
    const { isInitialLoad = false, forceTeamId } = opts;
    
    // Concurrency guard - prevent parallel refreshes
    if (isRefreshingRef.current) {
      devLog('[FleetContext] Refresh already in progress, skipping');
      return;
    }
    
    const seq = ++refreshSeqRef.current;
    const currentUser = userRef.current;
    const currentTeamData = teamRef.current;
    const teamId = forceTeamId !== undefined ? forceTeamId : currentTeamData?.id;
    const userId = currentUser?.id;
    
    devLog('[FleetContext] Refresh started, seq:', seq, 'initial:', isInitialLoad, 'teamId:', teamId, 'userId:', userId);
    
    if (!currentUser || authLoading) {
      devLog('[FleetContext] No user or auth loading, skipping');
      setLoading(false);
      return;
    }
    
    isRefreshingRef.current = true;
    
    // Only show full-screen loading on initial load
    if (isInitialLoad) {
      setLoading(true);
    } else {
      setIsRefreshing(true);
    }
    setError(null);
    
    try {
      // PHASE 2: Pre-fetch session validation
      // Verify session is valid before attempting data fetch
      const { data: { session }, error: sessionError } = await supabase.auth.getSession();
      
      if (sessionError || !session) {
        devWarn('[FleetContext] No valid session, aborting data fetch');
        setLoading(false);
        setIsRefreshing(false);
        isRefreshingRef.current = false;
        setError('Session expired. Please sign in again.');
        return;
      }
      
      // Check if token is close to expiry (< 5 minutes remaining)
      const expiresAt = session.expires_at;
      if (expiresAt) {
        const expiresAtMs = expiresAt * 1000;
        const timeRemaining = expiresAtMs - Date.now();
        const FIVE_MINUTES = 5 * 60 * 1000;
        
        if (timeRemaining < FIVE_MINUTES) {
          devLog('[FleetContext] Token near expiry, attempting refresh...');
          const { error: refreshError } = await supabase.auth.refreshSession();
          
          if (refreshError) {
            devWarn('[FleetContext] Session refresh failed:', refreshError.message);
            setLoading(false);
            setIsRefreshing(false);
            isRefreshingRef.current = false;
            setError('Session expired. Please sign in again.');
            return;
          }
          devLog('[FleetContext] Session refreshed successfully');
        }
      }

      // Determine filter column and value
      const filterCol = teamId ? 'team_id' : 'user_id';
      const filterVal = teamId || userId!;
      const bookingsWindowStart = new Date(Date.now() - BOOKINGS_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString();

      // Timeout wrapper to prevent infinite loading
      // Use longer timeout for initial load (60s) vs background refresh (30s)
      const FETCH_TIMEOUT_MS = isInitialLoad ? 60000 : 30000;
      const fetchWithTimeout = async <T,>(promise: Promise<T>, label: string): Promise<T> => {
        return Promise.race([
          promise,
          new Promise<never>((_, reject) => 
            setTimeout(() => reject(new Error(`Timeout: ${label} took longer than ${FETCH_TIMEOUT_MS / 1000}s`)), FETCH_TIMEOUT_MS)
          )
        ]);
      };

      // Parallel fetch for performance - explicit queries avoid TS infinite recursion
      const [
        vehiclesResult,
        bookingsResult,
        documentsResult,
        maintenanceResult,
        messagesResult,
        customersResult,
        inspectionsResult,
        claimsResult,
        paymentsResult,
      ] = await fetchWithTimeout(
        Promise.all([
          supabase.from('vehicles').select('*').eq(filterCol, filterVal).order('created_at', { ascending: false }),
          // Paged: a single request stops at 1,000 rows (PostgREST max-rows), whatever .limit() says.
          fetchAllPages(
            (from, to) =>
              supabase.from('bookings').select('*').eq(filterCol, filterVal)
                .or(bookingsInViewFilter(bookingsWindowStart))
                .order('start_date', { ascending: false }).order('id', { ascending: true })
                .range(from, to),
            { maxRows: 5000 },
          ),
          supabase.from('documents').select('*').eq(filterCol, filterVal).order('created_at', { ascending: false }),
          supabase.from('maintenance_schedules').select('*').eq(filterCol, filterVal).order('scheduled_date', { ascending: true }),
          supabase.from('messages').select('*').eq('user_id', userId!).order('created_at', { ascending: false }),
          supabase.from('customers').select('*').eq(filterCol, filterVal).order('created_at', { ascending: false }),
          supabase.from('vehicle_inspections').select('*').eq(filterCol, filterVal).order('created_at', { ascending: false }),
          supabase.from('damage_claims').select('*').eq(filterCol, filterVal).order('created_at', { ascending: false }),
          fetchAllPages((from, to) =>
            supabase.from('payments').select('*').eq(filterCol, filterVal)
              .order('created_at', { ascending: false }).order('id', { ascending: true })
              .range(from, to),
          ),
        ]),
        'fleet data fetch'
      );
      
      // Check if this request is stale
      if (seq !== refreshSeqRef.current) {
        devLog('[FleetContext] Stale refresh abandoned, seq:', seq);
        return;
      }

      // Check for errors
      const errors = [
        vehiclesResult.error,
        bookingsResult.error,
        documentsResult.error,
        maintenanceResult.error,
        messagesResult.error,
        customersResult.error,
        inspectionsResult.error,
        claimsResult.error,
        paymentsResult.error,
      ].filter(Boolean);
      
      if (errors.length > 0) {
        throw errors[0];
      }

      // Update state atomically
      setVehicles(vehiclesResult.data || []);
      setBookings(bookingsResult.data || []);
      setDocuments(documentsResult.data || []);
      setMaintenance(maintenanceResult.data || []);
      setMessages(messagesResult.data || []);
      setCustomers(customersResult.data || []);
      setInspections(inspectionsResult.data || []);
      setDamageClaims(claimsResult.data || []);
      setPayments(paymentsResult.data || []);

      // Customer notes need the customer ids, so they can only start now. Only the
      // customer pages use them: fill them in afterwards instead of holding the
      // whole dashboard on "loading" for another round trip.
      const customerIds = customersResult.data?.map(c => c.id) || [];
      if (customerIds.length > 0) {
        void Promise.resolve(
          supabase
            .from('customer_notes')
            .select('*')
            .in('customer_id', customerIds)
            .order('created_at', { ascending: false }),
        )
          .then(({ data: notesData, error: notesError }) => {
            if (notesError) devError('[FleetContext] Error loading customer notes:', notesError);
            if (seq === refreshSeqRef.current) setCustomerNotes(notesData || []);
          })
          .catch((notesErr) => devError('[FleetContext] Error loading customer notes:', notesErr));
      } else {
        setCustomerNotes([]);
      }

      // Calculate revenue
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      // M6b: exclude Stripe sandbox/test-mode marketplace bookings from real revenue.
      const confirmedBookings = bookingsResult.data?.filter(b => 
        (b.status === 'confirmed' || b.status === 'completed') &&
        (b as any).payment_stripe_mode !== 'test'
      ) || [];
      
      const todayRevenue = confirmedBookings
        .filter(b => new Date(b.start_date) >= today)
        .reduce((sum, b) => sum + parseFloat(b.total_value?.toString() || '0'), 0);
      
      const monthRevenue = confirmedBookings
        .reduce((sum, b) => sum + parseFloat(b.total_value?.toString() || '0'), 0);

      if (seq === refreshSeqRef.current) {
        setRevenue({ today: todayRevenue, month: monthRevenue, change: 0 });
        devLog('[FleetContext] Refresh complete, seq:', seq, 'vehicles:', vehiclesResult.data?.length || 0);
      }

    } catch (err: any) {
      if (seq === refreshSeqRef.current) {
        const errorMessage = err.message || 'Failed to load data';
        devError('[FleetContext] Error loading data:', err);
        setError(errorMessage);
        toast({
          title: "Error Loading Data",
          description: errorMessage,
          variant: "destructive"
        });
      }
    } finally {
      if (seq === refreshSeqRef.current) {
        setLoading(false);
        setIsRefreshing(false);
      }
      isRefreshingRef.current = false;
    }
  }, [authLoading, toast]);

  // Public refresh function - always does a background refresh
  // force=true bypasses the concurrency guard (use for recovery UI)
  const refreshData = useCallback(async (force?: boolean) => {
    if (force) {
      // Force mode: reset the guard so we can start a fresh fetch
      isRefreshingRef.current = false;
      refreshSeqRef.current++;
      devLog('[FleetContext] Force refresh requested, resetting guards');
    }
    await refreshDataCore({ isInitialLoad: false });
  }, [refreshDataCore]);

  // INITIAL LOAD: Only trigger ONCE per user session
  // This is the ONLY place that sets loading=true on first load
  useEffect(() => {
    // Wait for auth + team resolution to settle.
    // IMPORTANT: fetching with user_id before team is known can be extremely slow
    // under RLS (and may not return the correct team-scoped data).
    if (authLoading || teamLoading) {
      devLog('[FleetContext] Waiting for auth/team...', { authLoading, teamLoading });
      return;
    }
    
    // No user = no data needed
    if (!user) {
      devLog('[FleetContext] No user, clearing state');
      setLoading(false);
      return;
    }
    
    const resolvedTeamId = currentTeam?.id ?? null;
    const teamKey = resolvedTeamId ?? 'no-team';

    // Check if we already initialized for this user+team
    if (hasInitializedForUserRef.current === user.id && lastTeamIdRef.current === teamKey) {
      devLog('[FleetContext] Already initialized for user/team', { userId: user.id, teamKey });
      return;
    }
    
    devLog('[FleetContext] Initial load for user:', user.id);
    lastTeamIdRef.current = teamKey;
    refreshDataCore({ isInitialLoad: true, forceTeamId: resolvedTeamId });
  }, [authLoading, teamLoading, user?.id, currentTeam?.id]);

  // TEAM CHANGE: Soft refresh (no UI wipe) when team changes AFTER initial load
  useEffect(() => {
    // Skip if no user or still in initial load phase
    if (!user || authLoading || teamLoading) return;
    if (lastTeamIdRef.current === null) return; // Initial load not done yet
    
    // Check if team actually changed
    const newTeamId = currentTeam?.id ?? null;
    const newTeamKey = newTeamId ?? 'no-team';

    if (lastTeamIdRef.current === newTeamKey) return;
    
    devLog('[FleetContext] Team changed:', lastTeamIdRef.current, '->', newTeamKey);
    lastTeamIdRef.current = newTeamKey;
    
    // Soft refresh - don't wipe UI, just update data
    refreshDataCore({ isInitialLoad: false, forceTeamId: newTeamId });
  }, [currentTeam?.id, user?.id, authLoading, teamLoading]); // Intentionally exclude refreshDataCore

  // Individual refresh methods for real-time updates
  const refreshBookings = useCallback(() => {
    const currentUser = userRef.current;
    const teamId = teamRef.current?.id;
    if (!currentUser) return;
    
    const windowStart = new Date(Date.now() - BOOKINGS_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString();
    void fetchAllPages(
      (from, to) => {
        let query = supabase.from('bookings').select('*');
        if (teamId) {
          query = query.eq('team_id', teamId);
        } else {
          query = query.eq('user_id', currentUser.id);
        }
        return query.or(bookingsInViewFilter(windowStart))
          .order('start_date', { ascending: false }).order('id', { ascending: true })
          .range(from, to);
      },
      { maxRows: 5000 },
    ).then(({ data, error }) => {
      if (!error) setBookings(data);
    });
  }, []);

  const refreshPayments = useCallback(() => {
    const currentUser = userRef.current;
    const teamId = teamRef.current?.id;
    if (!currentUser) return;
    
    void fetchAllPages((from, to) => {
      let query = supabase.from('payments').select('*');
      if (teamId) {
        query = query.eq('team_id', teamId);
      } else {
        query = query.eq('user_id', currentUser.id);
      }
      return query.order('created_at', { ascending: false }).order('id', { ascending: true }).range(from, to);
    }).then(({ data, error }) => {
      if (!error) setPayments(data);
    });
  }, []);

  const refreshDamageClaims = useCallback(() => {
    const currentUser = userRef.current;
    const teamId = teamRef.current?.id;
    if (!currentUser) return;
    
    let query = supabase.from('damage_claims').select('*');
    if (teamId) {
      query = query.eq('team_id', teamId);
    } else {
      query = query.eq('user_id', currentUser.id);
    }
    query.order('reported_date', { ascending: false })
      .then(({ data }) => setDamageClaims(data || []));
  }, []);

  const refreshCustomers = useCallback(() => {
    const currentUser = userRef.current;
    const teamId = teamRef.current?.id;
    if (!currentUser) return;
    
    let query = supabase.from('customers').select('*');
    if (teamId) {
      query = query.eq('team_id', teamId);
    } else {
      query = query.eq('user_id', currentUser.id);
    }
    query.order('created_at', { ascending: false })
      .then(({ data }) => setCustomers(data || []));
  }, []);

  const refreshVehicles = useCallback(() => {
    const currentUser = userRef.current;
    const teamId = teamRef.current?.id;
    if (!currentUser) return;
    
    let query = supabase.from('vehicles').select('*');
    if (teamId) {
      query = query.eq('team_id', teamId);
    } else {
      query = query.eq('user_id', currentUser.id);
    }
    query.order('created_at', { ascending: false })
      .then(({ data }) => setVehicles(data || []));
  }, []);

  const refreshInspections = useCallback(() => {
    const currentUser = userRef.current;
    const teamId = teamRef.current?.id;
    if (!currentUser) return;
    
    let query = supabase.from('vehicle_inspections').select('*');
    if (teamId) {
      query = query.eq('team_id', teamId);
    } else {
      query = query.eq('user_id', currentUser.id);
    }
    query.order('created_at', { ascending: false })
      .then(({ data }) => setInspections(data || []));
  }, []);

  const refreshMaintenance = useCallback(() => {
    const currentUser = userRef.current;
    const teamId = teamRef.current?.id;
    if (!currentUser) return;
    
    let query = supabase.from('maintenance_schedules').select('*');
    if (teamId) {
      query = query.eq('team_id', teamId);
    } else {
      query = query.eq('user_id', currentUser.id);
    }
    query.order('scheduled_date', { ascending: true })
      .then(({ data }) => setMaintenance(data || []));
  }, []);

  // ENTERPRISE REAL-TIME: Team-filtered subscriptions with debouncing
  // Using refs to keep refresh functions stable
  const refreshFnsRef = useRef({
    bookings: refreshBookings,
    payments: refreshPayments,
    damageClaims: refreshDamageClaims,
    customers: refreshCustomers,
    vehicles: refreshVehicles,
    inspections: refreshInspections,
    maintenance: refreshMaintenance,
  });

  useEffect(() => {
    refreshFnsRef.current = {
      bookings: refreshBookings,
      payments: refreshPayments,
      damageClaims: refreshDamageClaims,
      customers: refreshCustomers,
      vehicles: refreshVehicles,
      inspections: refreshInspections,
      maintenance: refreshMaintenance,
    };
  }, [refreshBookings, refreshPayments, refreshDamageClaims, refreshCustomers, refreshVehicles, refreshInspections, refreshMaintenance]);

  // Debounced refresh functions to coalesce rapid real-time updates
  const debounceTimeoutsRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  
  const debouncedRefresh = useMemo(() => {
    const DEBOUNCE_MS = 500; // Coalesce updates within 500ms window
    
    return (tableName: keyof typeof refreshFnsRef.current) => {
      // Clear existing timeout for this table
      if (debounceTimeoutsRef.current[tableName]) {
        clearTimeout(debounceTimeoutsRef.current[tableName]);
      }
      
      // Schedule debounced refresh
      debounceTimeoutsRef.current[tableName] = setTimeout(() => {
        devLog(`[FleetContext] Debounced refresh for: ${tableName}`);
        refreshFnsRef.current[tableName]();
        delete debounceTimeoutsRef.current[tableName];
      }, DEBOUNCE_MS);
    };
  }, []);

  // Cleanup debounce timeouts on unmount
  useEffect(() => {
    return () => {
      Object.values(debounceTimeoutsRef.current).forEach(clearTimeout);
    };
  }, []);

  // Real-time subscription management
  const channelRef = useRef<any>(null);
  const subscribedForRef = useRef<string | null>(null);

  // Force realtime reconnection
  const forceRealtimeReconnect = useCallback(() => {
    devLog('[FleetContext] Forcing realtime reconnection');
    if (channelRef.current) {
      supabase.removeChannel(channelRef.current);
      channelRef.current = null;
    }
    subscribedForRef.current = null;
    // This will trigger the effect below to recreate the channel
  }, []);

  // PHASE 3: Realtime reconnection on visibility change
  const { recordRealtimeEvent } = useRealtimeReconnect({
    staleThresholdMs: 5 * 60 * 1000, // 5 minutes
    onReconnectNeeded: forceRealtimeReconnect,
    isActive: !!user,
  });

  useEffect(() => {
    // CRITICAL: Wait for team resolution before setting up realtime
    // This prevents "no-team" subscriptions and unnecessary churn
    if (!user || teamLoading) return;
    
    const teamId = currentTeam?.id;
    const subscriptionKey = `${user.id}:${teamId || 'no-team'}`;
    
    // Already subscribed for this user+team combo
    if (subscribedForRef.current === subscriptionKey) return;
    
    // Cleanup previous subscription
    if (channelRef.current) {
      devLog('[FleetContext] Cleaning up previous realtime subscription');
      supabase.removeChannel(channelRef.current);
      channelRef.current = null;
    }
    
    subscribedForRef.current = subscriptionKey;
    devLog('[FleetContext] Setting up realtime for:', subscriptionKey);
    
    // Create a single multiplexed channel for all table changes
    // This is more efficient than multiple channels
    // Using debounced refresh to coalesce rapid updates
    const channel = supabase
      .channel(`fleet-realtime-${subscriptionKey}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings' },
        (payload) => {
          recordRealtimeEvent(); // Track event for stale detection
          const record = payload.new as any || payload.old as any;
          if (teamId && record?.team_id && record.team_id !== teamId) return;
          debouncedRefresh('bookings');
        })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payments' },
        (payload) => {
          recordRealtimeEvent();
          const record = payload.new as any || payload.old as any;
          if (teamId && record?.team_id && record.team_id !== teamId) return;
          debouncedRefresh('payments');
        })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'vehicles' },
        (payload) => {
          recordRealtimeEvent();
          const record = payload.new as any || payload.old as any;
          if (teamId && record?.team_id && record.team_id !== teamId) return;
          debouncedRefresh('vehicles');
        })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          devLog('[FleetContext] ✅ Realtime subscriptions active');
          recordRealtimeEvent(); // Mark initial subscription as "event"
        } else if (status === 'CHANNEL_ERROR') {
          // Transient — Supabase realtime auto-reconnects. Downgrade to warn
          // so it doesn't surface as a red error and look like a real failure.
          devWarn('[FleetContext] Realtime subscription dropped, reconnecting…');
        }
      });
    
    channelRef.current = channel;
    
    return () => {
      if (channelRef.current) {
        devLog('[FleetContext] Cleaning up realtime subscription');
        supabase.removeChannel(channelRef.current);
        channelRef.current = null;
        subscribedForRef.current = null;
      }
    };
  }, [user?.id, currentTeam?.id, teamLoading, recordRealtimeEvent]);

  // Update vehicle with change logging
  const updateVehicle = async (vehicleId: string, updates: Partial<Vehicle>, options?: { silent?: boolean; source?: string }): Promise<boolean> => {
    if (!user) return false;

    const currentVehicle = vehicles.find(v => v.id === vehicleId);
    if (!currentVehicle) return false;

    const teamId = currentTeam?.id;

    // Simple status sync rules
    const finalUpdates = { ...updates };
    if (updates.status === 'maintenance' && !updates.ops_status) {
      finalUpdates.ops_status = 'pending_inspection';
    }
    if (updates.status === 'available' && !currentVehicle.ops_status && !updates.ops_status) {
      finalUpdates.ops_status = 'clean_ready';
    }

    // Diff and log changes
    const changedFields: Array<{ field_name: string; old_value: string | null; new_value: string | null }> = [];
    for (const [key, newVal] of Object.entries(finalUpdates)) {
      const oldVal = (currentVehicle as any)[key];
      if (String(oldVal ?? '') !== String(newVal ?? '')) {
        changedFields.push({
          field_name: key,
          old_value: oldVal != null ? String(oldVal) : null,
          new_value: newVal != null ? String(newVal) : null,
        });
      }
    }

    if (changedFields.length === 0) {
      if (!options?.silent) {
        toast({ title: "No Changes", description: "No fields were modified." });
      }
      return true;
    }

    const { error } = await supabase
      .from('vehicles')
      .update(finalUpdates as any)
      .eq('id', vehicleId);

    if (error) {
      toast({ title: "Error", description: error.message, variant: "destructive" });
      return false;
    }

    // Insert change log entries
    if (teamId) {
      const logEntries = changedFields.map(cf => ({
        vehicle_id: vehicleId,
        user_id: user.id,
        team_id: teamId,
        field_name: cf.field_name,
        old_value: cf.old_value,
        new_value: cf.new_value,
        change_source: options?.source || 'manual',
      }));

      await supabase.from('vehicle_change_log' as any).insert(logEntries);
    }

    // Optimistic UI update
    setVehicles(prev => prev.map(v => v.id === vehicleId ? { ...v, ...finalUpdates } as Vehicle : v));

    if (!options?.silent) {
      toast({
        title: "Vehicle Updated",
        description: `${currentVehicle.name} updated (${changedFields.length} field${changedFields.length !== 1 ? 's' : ''})`,
      });
    }

    return true;
  };

  // CRUD Operations with optimistic updates where appropriate
  const applyPriceOptimization = async (vehicleId: string, newRate: number) => {
    await updateVehicle(vehicleId, { current_rate: newRate, suggested_rate: null }, { source: 'ai_pricing' });
  };

  const createVehicle = async (vehicle: Omit<Database['public']['Tables']['vehicles']['Insert'], 'user_id'>): Promise<{ id: string; name: string } | undefined> => {
    if (!user) {
      toast({ title: "Error", description: "You must be logged in to add a vehicle.", variant: "destructive" });
      return undefined;
    }

    const teamId = currentTeam?.id;
    if (!teamId) {
      toast({ title: "Team Not Ready", description: "Team not loaded yet, please refresh the page.", variant: "destructive" });
      return undefined;
    }

    try {
      const validated = vehicleSchema.parse(vehicle);

      const { data, error } = await supabase
        .from('vehicles')
        .insert({
          ...(validated as any),
          user_id: user.id,
          team_id: teamId
        })
        .select('id, name')
        .single();

      if (error) {
        toast({ title: "Error", description: error.message, variant: "destructive" });
        return undefined;
      }

      // Force full data refresh to sync all modules immediately
      await refreshData(true);

      const isFirstVehicle = vehicles.length === 0;
      if (isFirstVehicle) {
        const duration = 2000;
        const end = Date.now() + duration;
        const frame = () => {
          confetti({ particleCount: 2, angle: 60, spread: 55, origin: { x: 0 }, colors: ['#0066FF', '#00D4FF', '#FFD700'] });
          confetti({ particleCount: 2, angle: 120, spread: 55, origin: { x: 1 }, colors: ['#0066FF', '#00D4FF', '#FFD700'] });
          if (Date.now() < end) requestAnimationFrame(frame);
        };
        frame();
      }

      return { id: data.id, name: data.name };
    } catch (error) {
      if (error instanceof z.ZodError) {
        toast({ title: "Validation Error", description: error.errors[0].message, variant: "destructive" });
      } else {
        throw error;
      }
      return undefined;
    }
  };

  // Fire-and-forget helper for Google Calendar sync
  const syncBookingToGCal = (action: "create" | "update" | "delete", bookingId: string, teamId: string) => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!session) return;
      fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/gcal-sync`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ action, booking_id: bookingId, team_id: teamId }),
      }).catch((err) => devLog("gcal-sync fire-and-forget error (non-blocking):", err));
    });
  };

  const createBooking = async (booking: Omit<Database['public']['Tables']['bookings']['Insert'], 'user_id'>) => {
    if (!user) return;

    try {
      const validated = bookingSchema.parse(booking);
      const teamId = currentTeam?.id;
      const locationId = selectedLocationId !== 'all' ? selectedLocationId : null;

      const { data: insertedBooking, error } = await supabase
        .from('bookings')
        .insert({
          ...(validated as any),
          user_id: user.id,
          team_id: teamId || null,
          pickup_location_id: (validated as any).pickup_location_id || locationId,
          dropoff_location_id: (validated as any).dropoff_location_id || locationId
        })
        .select('id')
        .single();

      if (error) {
        toast({ title: "Error", description: error.message, variant: "destructive" });
        return;
      }

      // Auto-create or link CRM customer
      if (!booking.customer_id && insertedBooking) {
        try {
          // Check for existing customer by email or name to prevent duplicates
          let existingCustomerId: string | null = null;
          
          if (booking.customer_email) {
            const { data: existing } = await supabase
              .from('customers')
              .select('id')
              .eq('email', booking.customer_email)
              .eq('user_id', user.id)
              .maybeSingle();
            if (existing) existingCustomerId = existing.id;
          }
          
          if (!existingCustomerId && booking.customer_name) {
            const { data: existing } = await supabase
              .from('customers')
              .select('id')
              .eq('full_name', booking.customer_name)
              .eq('user_id', user.id)
              .maybeSingle();
            if (existing) existingCustomerId = existing.id;
          }

          if (existingCustomerId) {
            // Link existing customer to booking
            await supabase
              .from('bookings')
              .update({ customer_id: existingCustomerId })
              .eq('id', insertedBooking.id);
          } else {
            // Create new customer
            const { data: newCustomer } = await supabase
              .from('customers')
              .insert({
                full_name: booking.customer_name,
                email: booking.customer_email || `${booking.customer_name.toLowerCase().replace(/\s+/g, '.')}@placeholder.com`,
                phone: booking.customer_phone || null,
                user_id: user.id,
                team_id: teamId || null,
              })
              .select('id')
              .single();

            if (newCustomer) {
              await supabase
                .from('bookings')
                .update({ customer_id: newCustomer.id })
                .eq('id', insertedBooking.id);
            }
          }
        } catch (customerError) {
          console.error('Failed to auto-create/link customer:', customerError);
        }
      }

      const isFirstBooking = bookings.length === 0;
      if (isFirstBooking) {
        const duration = 2000;
        const end = Date.now() + duration;
        const frame = () => {
          confetti({ particleCount: 2, angle: 60, spread: 55, origin: { x: 0 }, colors: ['#0066FF', '#00D4FF', '#FFD700'] });
          confetti({ particleCount: 2, angle: 120, spread: 55, origin: { x: 1 }, colors: ['#0066FF', '#00D4FF', '#FFD700'] });
          if (Date.now() < end) requestAnimationFrame(frame);
        };
        frame();
        toast({
          title: "🎉 First Booking Created!",
          description: "Congratulations on your first booking! Your fleet business is off to a great start.",
        });
      } else {
      toast({ title: "Booking Created", description: "Booking has been successfully created." });
      }

      // Fire-and-forget Google Calendar sync.
      // Historical bookings are back-filled records — they must never push to
      // the operator's calendar or trigger renter-facing side effects.
      if (insertedBooking && teamId && !(booking as any).is_historical) {
        syncBookingToGCal("create", insertedBooking.id, teamId);
      }

      // Force refresh to show new booking immediately in calendar & pending approval
      await refreshData(true);
    } catch (error) {
      if (error instanceof z.ZodError) {
        toast({ title: "Validation Error", description: error.errors[0].message, variant: "destructive" });
      } else {
        // Network / chunk-load / unexpected errors. Surface them instead of
        // letting the click silently no-op (which looks like "save is broken").
        const message = error instanceof Error ? error.message : "Please check your connection and try again.";
        devError('createBooking failed:', error);
        toast({
          title: "Couldn't save booking",
          description: message,
          variant: "destructive",
        });
      }
    }
  };

  const updateBookingStatus = async (bookingId: string, status: Booking['status']) => {
    if (!user) return;

    const booking = bookings.find(b => b.id === bookingId);

    // Marketplace approval routing: 'pending' (legacy direct) OR 'requested'
    // (marketplace ID-verified) → rent-approve-booking (which sets
    // pending_payment + emails the pay link). Never call the generic branch
    // for these — see the hard guard below.
    const isMarketplaceApproval = booking?.booking_source === 'marketplace' &&
      (booking.status === 'pending' || booking.status === 'requested') &&
      status === 'confirmed';

    // Hard guard: a marketplace booking must never jump from a request status
    // to 'confirmed' through the generic branch. The confirmed transition
    // belongs to rent-approve-booking → rent-checkout → payment webhook.
    // Without this, `updateBookingStatus(id, 'confirmed')` on a
    // 'pending_documents' row would silently confirm a car without payment.
    if (
      booking?.booking_source === 'marketplace' &&
      (booking.status === 'requested' || booking.status === 'pending_documents') &&
      status === 'confirmed' &&
      !isMarketplaceApproval
    ) {
      toast({
        title: "Cannot approve yet",
        description:
          booking.status === 'pending_documents'
            ? "Renter must complete ID verification first."
            : "Marketplace bookings must be approved through the approval flow.",
        variant: "destructive",
      });
      return;
    }

    if (isMarketplaceApproval) {
      // M6d: marketplace requests require the renter to pay before they are confirmed.
      // The Edge Function handles status -> pending_payment, payment_due_at, and email.
      const { data, error } = await supabase.functions.invoke('rent-approve-booking', {
        body: { booking_id: bookingId },
      });
      if (error) {
        const message = await describeFunctionError(error, "Approval failed. Please try again.");
        devError('rent-approve-booking failed:', error);
        toast({ title: "Approval Failed", description: message, variant: "destructive" });
        return;
      }
      if (data?.error) {
        toast({ title: "Approval Failed", description: String(data.error), variant: "destructive" });
        return;
      }
      const dueAt = data?.payment_due_at ? new Date(data.payment_due_at) : null;
      toast({
        title: "Booking Approved",
        description: dueAt
          ? `Payment link sent — the renter has until ${dueAt.toLocaleString(undefined, {
              month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
            })} to pay.`
          : "Renter has been sent a payment link.",
      });
      refreshBookings();
      return;
    }


    const updates: Partial<Booking> = { status };
    if (status === 'confirmed') {
      updates.confirmed_at = new Date().toISOString();
    } else if (status === 'cancelled') {
      updates.cancelled_at = new Date().toISOString();
    }

    const { error } = await supabase
      .from('bookings')
      .update(updates)
      .eq('id', bookingId);

    if (error) {
      toast({ title: "Error", description: error.message, variant: "destructive" });
      return;
    }

    toast({ title: "Booking Updated", description: `Booking status changed to ${status}.` });

    // Fire-and-forget Google Calendar sync
    if (booking?.team_id) {
      syncBookingToGCal(status === "cancelled" ? "delete" : "update", bookingId, booking.team_id);
    }
  };



  const updateBookingVehicle = async (bookingId: string, newVehicleId: string) => {
    if (!user) return;

    const { error } = await supabase
      .from('bookings')
      .update({ vehicle_id: newVehicleId })
      .eq('id', bookingId);

    if (error) {
      toast({ title: "Error", description: error.message, variant: "destructive" });
      return;
    }

    toast({ title: "Vehicle Changed", description: "Booking vehicle has been updated." });

    // Fire-and-forget Google Calendar sync so the event reflects the new vehicle
    const booking = bookings.find(b => b.id === bookingId);
    if (booking?.team_id) {
      syncBookingToGCal("update", bookingId, booking.team_id);
    }
  };

  const updateBookingDetails = async (bookingId: string, updates: Partial<Booking>) => {
    if (!user) return;

    const { error } = await supabase
      .from('bookings')
      .update(updates)
      .eq('id', bookingId);

    if (error) {
      toast({ title: "Error", description: error.message, variant: "destructive" });
      return;
    }

    toast({ title: "Booking Updated", description: "Booking details have been updated." });

    // Fire-and-forget Google Calendar sync.
    // If the booking is being cancelled/declined/no-show, remove the Google event
    // instead of just updating its color — otherwise Google keeps showing the timeslot as booked.
    const booking = bookings.find(b => b.id === bookingId);
    if (booking?.team_id) {
      const removeStatuses = ['cancelled', 'declined', 'no_show', 'refunded'];
      const nextStatus = (updates as any).status as string | undefined;
      const action = nextStatus && removeStatuses.includes(nextStatus) ? "delete" : "update";
      syncBookingToGCal(action, bookingId, booking.team_id);
    }
  };

  const uploadDocument = async (document: Omit<Database['public']['Tables']['documents']['Insert'], 'user_id'>) => {
    if (!user) return;
    const teamId = currentTeam?.id;

    const { error } = await supabase
      .from('documents')
      .insert({ ...document, user_id: user.id, team_id: teamId || null });

    if (error) {
      toast({ title: "Error", description: error.message, variant: "destructive" });
      return;
    }

    await refreshData();
    toast({ title: "Document Uploaded", description: "Document has been successfully uploaded." });
  };

  const deleteDocument = async (documentId: string) => {
    if (!user) return;

    const { error } = await supabase
      .from('documents')
      .delete()
      .eq('id', documentId);

    if (error) {
      toast({ title: "Error", description: error.message, variant: "destructive" });
      return;
    }

    await refreshData();
    toast({ title: "Document Deleted", description: "Document has been removed." });
  };

  const createMaintenance = async (maintenance: Omit<Database['public']['Tables']['maintenance_schedules']['Insert'], 'user_id'>) => {
    if (!user) return;
    const teamId = currentTeam?.id;
    const locationId = selectedLocationId !== 'all' ? selectedLocationId : null;

    const { error } = await supabase
      .from('maintenance_schedules')
      .insert({
        ...maintenance,
        user_id: user.id,
        team_id: teamId || null,
        location_id: locationId
      });

    if (error) {
      toast({ title: "Error", description: error.message, variant: "destructive" });
      return;
    }

    await refreshData();
    toast({ title: "Maintenance Scheduled", description: "Maintenance has been scheduled." });
  };

  const sendMessage = async (message: Omit<Database['public']['Tables']['messages']['Insert'], 'user_id'>) => {
    if (!user) return;

    try {
      const validated = messageSchema.parse(message);
      const teamId = currentTeam?.id;

      const { error } = await supabase
        .from('messages')
        .insert({ ...(validated as any), user_id: user.id, team_id: teamId || null });

      if (error) {
        toast({ title: "Error", description: error.message, variant: "destructive" });
        return;
      }

      await refreshData();
      toast({ title: "Message Sent", description: "Your message has been sent." });
    } catch (error) {
      if (error instanceof z.ZodError) {
        toast({ title: "Validation Error", description: error.errors[0].message, variant: "destructive" });
      } else {
        throw error;
      }
    }
  };

  const generateReport = async (reportType: string, dateRange: { start: string; end: string }, format: string) => {
    toast({ title: "Report Generated", description: `${reportType} report generated for ${dateRange.start} to ${dateRange.end} in ${format} format.` });
  };

  const createCustomer = async (customer: Omit<Database['public']['Tables']['customers']['Insert'], 'user_id'>) => {
    if (!user) return;

    // Phones are normalised before validation (the form accepts "+1 (555) 000-0000"; the schema wants digits),
    // empty dates become null, and every failure is thrown so the dialog cannot report a success that did not
    // happen (it used to toast "Success" after a validation error or a 400 from the database).
    const cleaned = cleanCustomerInput(customer);
    try {
      const validated = customerSchema.parse(cleaned);
      const teamId = currentTeam?.id;

      const { error } = await supabase
        .from('customers')
        .insert({ ...cleaned, ...(validated as any), user_id: user.id, team_id: teamId || null });

      if (error) {
        toast({ title: "Error", description: error.message, variant: "destructive" });
        throw new Error(error.message);
      }

      await refreshData();
      toast({ title: "Customer Added", description: "Customer has been successfully added." });
    } catch (error) {
      if (error instanceof z.ZodError) {
        toast({ title: "Validation Error", description: error.errors[0].message, variant: "destructive" });
        throw new Error(error.errors[0].message);
      }
      throw error;
    }
  };

  const updateCustomer = async (customerId: string, updates: Partial<Customer>) => {
    if (!user) return;

    const { error } = await supabase
      .from('customers')
      .update(updates)
      .eq('id', customerId);

    if (error) {
      toast({ title: "Error", description: error.message, variant: "destructive" });
      return;
    }

    await refreshData();
    toast({ title: "Customer Updated", description: "Customer information has been updated." });
  };

  const addCustomerNote = async (customerId: string, note: string, createdBy: string) => {
    if (!user) return;

    const { error } = await supabase
      .from('customer_notes')
      .insert({ customer_id: customerId, note, created_by: createdBy, user_id: user.id });

    if (error) {
      toast({ title: "Error", description: error.message, variant: "destructive" });
      return;
    }

    await refreshData();
    toast({ title: "Note Added", description: "Customer note has been added." });
  };

  const blacklistCustomer = async (customerId: string, reason: string) => {
    if (!user) return;

    const { error } = await supabase
      .from('customers')
      .update({ customer_status: 'blacklisted', blacklist_reason: reason })
      .eq('id', customerId);

    if (error) {
      toast({ title: "Error", description: error.message, variant: "destructive" });
      return;
    }

    await refreshData();
    toast({ title: "Customer Blacklisted", description: "Customer has been added to the blacklist." });
  };

  const createInspection = async (inspection: Omit<Database['public']['Tables']['vehicle_inspections']['Insert'], 'user_id'>) => {
    if (!user) return;
    const teamId = currentTeam?.id;

    const { error } = await supabase
      .from('vehicle_inspections')
      .insert({ ...inspection, user_id: user.id, team_id: teamId || null });

    if (error) {
      toast({ title: "Error", description: error.message, variant: "destructive" });
      return;
    }

    toast({ title: "Inspection Created", description: "Vehicle inspection has been recorded." });
  };

  const createInspectionWithPhotos = async (
    inspection: Omit<Database['public']['Tables']['vehicle_inspections']['Insert'], 'user_id'>,
    photos: Array<{ photo_url: string; photo_type: string; storage_path: string }>
  ) => {
    if (!user) return;
    const teamId = currentTeam?.id;

    const { data, error } = await supabase
      .from('vehicle_inspections')
      .insert({ ...inspection, user_id: user.id, team_id: teamId || null })
      .select()
      .single();

    if (error || !data) {
      toast({ title: "Error", description: error?.message || 'Failed to create inspection', variant: "destructive" });
      return;
    }

    if (photos.length > 0) {
      const photoRecords = photos.map(p => ({
        inspection_id: data.id,
        photo_url: p.photo_url,
        photo_type: p.photo_type,
      }));

      const { error: photoError } = await supabase.from('inspection_photos').insert(photoRecords);

      if (photoError) {
        console.error('Error saving inspection photos:', photoError);
      }
    }

    toast({ title: "Inspection Created", description: `Vehicle inspection recorded with ${photos.length} photos.` });
  };

  const createDamageClaim = async (claim: Omit<Database['public']['Tables']['damage_claims']['Insert'], 'user_id'>) => {
    if (!user) return;

    try {
      const validated = damageClaimSchema.parse(claim);
      const teamId = currentTeam?.id;

      const { error } = await supabase
        .from('damage_claims')
        .insert({ ...(validated as any), user_id: user.id, team_id: teamId || null });

      if (error) {
        toast({ title: "Error", description: error.message, variant: "destructive" });
        return;
      }

      toast({ title: "Damage Claim Created", description: "Damage claim has been recorded." });
    } catch (error) {
      if (error instanceof z.ZodError) {
        toast({ title: "Validation Error", description: error.errors[0].message, variant: "destructive" });
      } else {
        throw error;
      }
    }
  };

  const createPayment = async (payment: Omit<Database['public']['Tables']['payments']['Insert'], 'user_id'>) => {
    if (!user) return;

    try {
      const validated = paymentSchema.parse(payment);
      const teamId = currentTeam?.id;

      const { error } = await supabase
        .from('payments')
        .insert({ ...(validated as any), user_id: user.id, team_id: teamId || null });

      if (error) {
        toast({ title: "Error", description: error.message, variant: "destructive" });
        return;
      }

      // Update booking payment status based on total payments
      try {
        const bookingId = payment.booking_id;
        const { data: allPayments } = await supabase
          .from('payments')
          .select('amount, payment_type')
          .eq('booking_id', bookingId)
          .eq('payment_status', 'completed');

        const booking = bookings.find(b => b.id === bookingId);
        if (booking && allPayments) {
          const totalPaid = operatorPayments(allPayments).reduce((sum, p) => sum + Number(p.amount), 0);
          const totalValue = Number(booking.total_value);

          let newStatus: string;
          if (totalPaid >= totalValue) {
            newStatus = 'paid';
          } else if (payment.payment_type === 'deposit') {
            newStatus = 'deposit_paid';
          } else {
            newStatus = 'partial';
          }

          await supabase
            .from('bookings')
            .update({ payment_status: newStatus })
            .eq('id', bookingId);
        }
      } catch (statusError) {
        console.error('Failed to update booking payment status:', statusError);
      }

      toast({ title: "Payment Recorded", description: "Payment has been successfully recorded." });
      await refreshData(true);
    } catch (error) {
      if (error instanceof z.ZodError) {
        toast({ title: "Validation Error", description: error.errors[0].message, variant: "destructive" });
      } else {
        throw error;
      }
    }
  };

  // Delete a customer from CRM
  const deleteCustomer = async (customerId: string): Promise<boolean> => {
    if (!user) return false;

    // Check for active/confirmed bookings
    const activeBookings = bookings.filter(
      b => b.customer_id === customerId && (b.status === 'confirmed' || b.status === 'pending')
    );

    if (activeBookings.length > 0) {
      toast({
        title: "Cannot Delete",
        description: `This customer has ${activeBookings.length} active booking(s). Cancel or complete them first.`,
        variant: "destructive"
      });
      return false;
    }

    const { error } = await supabase
      .from('customers')
      .delete()
      .eq('id', customerId);

    if (error) {
      devError('[FleetContext] Error deleting customer:', error);
      toast({ title: "Error", description: error.message, variant: "destructive" });
      return false;
    }

    // Optimistically remove from local state
    setCustomers(prev => prev.filter(c => c.id !== customerId));
    setCustomerNotes(prev => prev.filter(n => n.customer_id !== customerId));

    toast({ title: "Customer Deleted", description: "Customer has been removed from CRM." });
    return true;
  };

  // Delete a single vehicle
  const deleteVehicle = async (vehicleId: string, options?: { silent?: boolean }): Promise<boolean> => {
    if (!user) return false;

    const vehicle = vehicles.find(v => v.id === vehicleId);
    
    const { error } = await supabase
      .from('vehicles')
      .delete()
      .eq('id', vehicleId);

    if (error) {
      devError('[FleetContext] Error deleting vehicle:', error);
      toast({ 
        title: "Error", 
        description: error.message, 
        variant: "destructive" 
      });
      return false;
    }

    // Optimistically remove from local state
    setVehicles(prev => prev.filter(v => v.id !== vehicleId));
    
    if (!options?.silent) {
      toast({ 
        title: "Vehicle Deleted", 
        description: vehicle ? `${vehicle.name} has been removed from your fleet.` : "Vehicle has been removed." 
      });
    }
    
    return true;
  };

  // Batch delete multiple vehicles
  const deleteVehicles = async (vehicleIds: string[]): Promise<{ success: number; failed: number }> => {
    if (!user || vehicleIds.length === 0) return { success: 0, failed: 0 };

    let success = 0;
    let failed = 0;
    const deletedIds = new Set<string>();

    // Delete in batches to avoid overwhelming the database
    for (const id of vehicleIds) {
      const { error } = await supabase
        .from('vehicles')
        .delete()
        .eq('id', id);

      if (error) {
        devError('[FleetContext] Error deleting vehicle:', id, error);
        failed++;
      } else {
        success++;
        deletedIds.add(id);
      }
    }

    // Update local state: only the vehicles that were really deleted leave the list.
    setVehicles(prev => prev.filter(v => !deletedIds.has(v.id)));
    
    if (failed === 0) {
      toast({ 
        title: "Vehicles Deleted", 
        description: `${success} vehicle${success !== 1 ? 's' : ''} removed from your fleet.` 
      });
    } else {
      toast({ 
        title: "Partial Success", 
        description: `Deleted ${success} vehicle${success !== 1 ? 's' : ''}, ${failed} failed.`,
        variant: "destructive"
      });
    }
    
    return { success, failed };
  };

  // ---- Archive / Trash lifecycle (RPC-backed, role enforced server-side) ----

  const archiveVehicle = async (vehicleId: string): Promise<boolean> => {
    const { error } = await supabase.rpc('archive_vehicle' as any, { p_vehicle_id: vehicleId });
    if (error) {
      toast({ title: "Couldn't archive vehicle", description: error.message, variant: 'destructive' });
      return false;
    }
    setVehicles(prev => prev.filter(v => v.id !== vehicleId));
    toast({ title: 'Archived', description: 'Restore anytime from Settings → Archived.' });
    return true;
  };

  const restoreVehicleFromArchive = async (vehicleId: string): Promise<boolean> => {
    const { error } = await supabase.rpc('restore_vehicle_from_archive' as any, { p_vehicle_id: vehicleId });
    if (error) {
      toast({ title: "Couldn't restore vehicle", description: error.message, variant: 'destructive' });
      return false;
    }
    await refreshData();
    toast({ title: 'Restored', description: 'Vehicle is back in your active fleet.' });
    return true;
  };

  const trashVehicle = async (vehicleId: string): Promise<{ ok: boolean; error?: string }> => {
    const { error } = await supabase.rpc('trash_vehicle' as any, { p_vehicle_id: vehicleId });
    if (error) {
      // Don't toast here — caller surfaces the blocking-bookings message in its dialog.
      return { ok: false, error: error.message };
    }
    setVehicles(prev => prev.filter(v => v.id !== vehicleId));
    return { ok: true };
  };

  const restoreVehicleFromTrash = async (vehicleId: string): Promise<boolean> => {
    const { error } = await supabase.rpc('restore_vehicle_from_trash' as any, { p_vehicle_id: vehicleId });
    if (error) {
      toast({ title: "Couldn't restore vehicle", description: error.message, variant: 'destructive' });
      return false;
    }
    await refreshData();
    toast({ title: 'Restored', description: 'Vehicle is back in your active fleet.' });
    return true;
  };

  const purgeVehicleNow = async (vehicleId: string): Promise<boolean> => {
    const { error } = await supabase.rpc('purge_vehicle_now' as any, { p_vehicle_id: vehicleId });
    if (error) {
      toast({ title: "Couldn't permanently delete vehicle", description: error.message, variant: 'destructive' });
      return false;
    }
    toast({ title: 'Permanently deleted', description: 'This vehicle has been removed for good.' });
    return true;
  };

  return (
    <FleetContext.Provider value={{
      vehicles,
      bookings,
      documents,
      maintenance,
      messages,
      customers,
      customerNotes,
      inspections,
      damageClaims,
      payments: operatorPaymentRows,
      exotiqFeePayments: exotiqFeePaymentRows,
      revenue,
      loading,
      isRefreshing,
      error,
      applyPriceOptimization,
      updateVehicle,
      createVehicle,
      deleteVehicle,
      deleteVehicles,
      archiveVehicle,
      restoreVehicleFromArchive,
      trashVehicle,
      restoreVehicleFromTrash,
      purgeVehicleNow,
      createBooking,
      updateBookingStatus,
      updateBookingVehicle,
      updateBookingDetails,
      uploadDocument,
      deleteDocument,
      createMaintenance,
      sendMessage,
      generateReport,
      createCustomer,
      updateCustomer,
      addCustomerNote,
      blacklistCustomer,
      deleteCustomer,
      createInspection,
      createInspectionWithPhotos,
      createDamageClaim,
      createPayment,
      refreshData,
      refreshBookings,
      refreshPayments,
      refreshDamageClaims,
      refreshCustomers,
      refreshInspections,
      refreshMaintenance
    }}>
      {children}
    </FleetContext.Provider>
  );
};

export const useFleet = () => {
  const context = useContext(FleetContext);
  if (!context) {
    throw new Error('useFleet must be used within FleetProvider');
  }
  return context;
};

