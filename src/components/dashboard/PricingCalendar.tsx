import { useState, useMemo, useEffect } from "react";
import { Card } from "@/components/ui/card";
import { KpiRail } from "@/components/common/KpiRail";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { useLocationFilteredFleet } from "@/hooks/useLocationFilteredFleet";
import { carLocationLabels } from "@/lib/carLocations";
import { VehicleThumbnail } from "@/components/common/VehicleThumbnail";
import { supabase } from "@/integrations/supabase/client";
import { format, startOfMonth, endOfMonth, eachDayOfInterval, isSameMonth, isToday, isSameDay, addMonths, subMonths, addDays } from "date-fns";
import { 
  ChevronLeft, 
  ChevronRight, 
  Calendar as CalendarIcon, 
  Wrench,
  AlertTriangle,
  X,
  Music,
  Trophy,
  Building2,
  Tent,
  Theater,
  Star,
  Users,
  Eye,
  Tag,
} from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { useMoney } from "@/hooks/useMoney";
import { useRateOverrides } from "@/hooks/useRateOverrides";
import { addDays as addDaysKey } from "@/lib/motoriq/facts";
import type { RateOverride } from "@/lib/motoriq/dateRates";
import { matchDemandCity } from "@/lib/demandCities";
import { agreeOnAttendance, evidenceOf, EVIDENCE_LABELS, formatAttendance, isNotableEventDay, type ImpactEvent } from "@/lib/eventImpact";
import { COUNTED_STATUSES, occupiedDays } from "@/lib/motoriq/facts";
import { useTenantTimeZone } from "@/hooks/useTenantTimeZone";

interface DayData {
  date: Date;
  revenue: number;
  bookingCount: number;
  maintenanceCount: number;
  damageCount: number;
  bookings: Array<{
    id: string;
    vehicleName: string;
    customerName: string;
    dailyRate: number;
  }>;
  maintenance: Array<{
    id: string;
    vehicleName: string;
    type: string;
  }>;
  damages: Array<{
    id: string;
    vehicleName: string;
    description: string;
    severity: string;
  }>;
}

interface EventData {
  id: string;
  name: string;
  date: string;
  endDate?: string;
  category: string;
  attendance: number;
  attendanceBasis?: ImpactEvent['attendanceBasis'];
  impactScore: number;
  description?: string;
  source?: string;
  tier?: ImpactEvent['tier'];
  evidence?: ImpactEvent['evidence'];
  pricingEligible?: boolean;
  venue?: string;
}

// The icon names the category. Every event is drawn with the same one orange marker (the calendar's single
// highlight), so a category has no colour of its own.
const CATEGORY_CONFIG: Record<string, { icon: typeof Music }> = {
  concerts: { icon: Music },
  sports: { icon: Trophy },
  conferences: { icon: Building2 },
  festivals: { icon: Tent },
  'performing-arts': { icon: Theater },
  expos: { icon: Star },
  community: { icon: Users },
};

/** A calendar day from "yyyy-MM-dd" (a time part, if any, is ignored): local midnight, never UTC. */
const calendarDay = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};

const getCategoryConfig = (category: string) => {
  const key = category.toLowerCase().replace(' ', '-');
  return CATEGORY_CONFIG[key] || { icon: CalendarIcon };
};

export const PricingCalendar = () => {
  const { vehicles, bookings, maintenance, damageClaims, locations } = useLocationFilteredFleet();
  const { money } = useMoney();
  const tz = useTenantTimeZone();
  const { active: dateRates } = useRateOverrides();
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [vehicleFilter, setVehicleFilter] = useState<string>("all");
  const [showOccupancy, setShowOccupancy] = useState(false);
  const [events, setEvents] = useState<EventData[]>([]);
  const [eventsLoading, setEventsLoading] = useState(false);

  const monthStart = startOfMonth(currentMonth);
  const monthEnd = endOfMonth(currentMonth);
  const daysInMonth = eachDayOfInterval({ start: monthStart, end: monthEnd });

  // The tenant's markets: where their cars are (never a fixed city)
  const markets = useMemo(
    () => [...new Set(vehicles.map((v) => matchDemandCity((v as any).location)?.value).filter((m): m is string => !!m))].sort(),
    [vehicles],
  );
  const marketsKey = markets.join(',');

  // Two cars can share a name at two locations: with more than one location in view, each picker option names
  // its place (src/lib/carLocations.ts), so the operator can tell which car's calendar they are opening.
  const vehiclePlaces = useMemo(() => carLocationLabels(vehicles.map((v) => v.id), vehicles, locations), [vehicles, locations]);

  // Fetch events for the displayed month, for each market the tenant operates in
  useEffect(() => {
    let alive = true;
    const fetchEvents = async () => {
      if (markets.length === 0) { setEvents([]); return; }
      setEventsLoading(true);
      try {
        const startDate = format(monthStart, 'yyyy-MM-dd');
        const endDate = format(monthEnd, 'yyyy-MM-dd');
        // The nightly snapshot covers today through the next 90 days. Ask the server only for that part (instant); for past
        // or far-future months ask for the curated calendar alone, so the calendar never triggers a slow live web search.
        const today = format(new Date(), 'yyyy-MM-dd');
        const horizon = format(addDays(new Date(), 89), 'yyyy-MM-dd');
        const from = startDate < today ? today : startDate;
        const to = endDate > horizon ? horizon : endDate;
        const body = (city: string) => from <= to ? { city, startDate: from, endDate: to } : { city, startDate, endDate, calendarOnly: true };
        const results = await Promise.all(markets.map((city) =>
          supabase.functions.invoke('ai-event-intelligence', { body: body(city) })
            .then(({ data, error }) => (!error && Array.isArray(data?.events) ? (data.events as EventData[]) : []))
            .catch(() => [] as EventData[]),
        ));
        if (!alive) return;
        // Only events worth a mark on a calendar: not routine games, not unconfirmed guesses
        const seen = new Set<string>();
        // One crowd figure per event across MotorIQ's tabs (the forecast fetches its own window).
        setEvents(agreeOnAttendance(results.flat()).filter((e) => {
          if (seen.has(e.id)) return false;
          seen.add(e.id);
          return e.tier !== 'routine' && evidenceOf(e as unknown as ImpactEvent) !== 'unconfirmed';
        }));
      } catch (err) {
        console.error('Failed to fetch calendar events:', err);
      } finally {
        if (alive) setEventsLoading(false);
      }
    };
    fetchEvents();
    return () => { alive = false; };
  }, [currentMonth, marketsKey]);

  // Map events to dates
  const eventsByDate = useMemo(() => {
    const map = new Map<string, EventData[]>();
    events.forEach(event => {
      // Event dates are calendar days ("2026-12-10"). `new Date("2026-12-10")` is midnight UTC, which is the
      // evening before in the Americas, so the mark landed a day early there.
      const start = calendarDay(event.date);
      const end = event.endDate ? calendarDay(event.endDate) : start;
      const days = eachDayOfInterval({ start, end });
      days.forEach(day => {
        const key = format(day, 'yyyy-MM-dd');
        if (!map.has(key)) map.set(key, []);
        map.get(key)!.push(event);
      });
    });
    return map;
  }, [events]);

  // Big confirmed events this month (names and evidence, no invented multipliers)
  const monthHighlights = useMemo(
    () => events
      .filter((e) => e.tier === 'major' || (e.tier === 'notable' && evidenceOf(e as unknown as ImpactEvent) === 'verified'))
      .sort((a, b) => b.attendance - a.attendance)
      .slice(0, 6),
    [events],
  );

  // Calculate data for each day
  const calendarData = useMemo(() => {
    const dataMap = new Map<string, DayData>();

    daysInMonth.forEach(day => {
      const dateKey = format(day, 'yyyy-MM-dd');
      dataMap.set(dateKey, {
        date: day,
        revenue: 0,
        bookingCount: 0,
        maintenanceCount: 0,
        damageCount: 0,
        bookings: [],
        maintenance: [],
        damages: [],
      });
    });

    bookings.forEach(booking => {
      // cancelled, expired and refunded bookings are not revenue and do not occupy a car
      if (!COUNTED_STATUSES.has(String(booking.status ?? 'completed'))) return;
      const vehicle = vehicles.find(v => v.id === booking.vehicle_id);
      if (vehicleFilter !== "all" && booking.vehicle_id !== vehicleFilter) return;

      occupiedDays(booking, tz).forEach(dateKey => {
        const dayData = dataMap.get(dateKey);
        if (!dayData) return;
        dayData.revenue += Number(booking.daily_rate) || 0;
        dayData.bookingCount += 1;
        dayData.bookings.push({
          id: booking.id,
          vehicleName: vehicle?.name || 'Unknown Vehicle',
          customerName: booking.customer_name,
          dailyRate: Number(booking.daily_rate),
        });
      });
    });

    maintenance.forEach(schedule => {
      const scheduleDate = new Date(schedule.scheduled_date);
      const vehicle = vehicles.find(v => v.id === schedule.vehicle_id);
      if (vehicleFilter !== "all" && schedule.vehicle_id !== vehicleFilter) return;
      const dateKey = format(scheduleDate, 'yyyy-MM-dd');
      const dayData = dataMap.get(dateKey);
      if (dayData) {
        dayData.maintenanceCount += 1;
        dayData.maintenance.push({
          id: schedule.id,
          vehicleName: vehicle?.name || 'Unknown Vehicle',
          type: schedule.maintenance_type,
        });
      }
    });

    damageClaims.forEach(claim => {
      const reportedDate = new Date(claim.reported_date || '');
      const vehicle = vehicles.find(v => v.id === claim.vehicle_id);
      if (vehicleFilter !== "all" && claim.vehicle_id !== vehicleFilter) return;
      const dateKey = format(reportedDate, 'yyyy-MM-dd');
      const dayData = dataMap.get(dateKey);
      if (dayData) {
        dayData.damageCount += 1;
        dayData.damages.push({
          id: claim.id,
          vehicleName: vehicle?.name || 'Unknown Vehicle',
          description: claim.description,
          severity: claim.severity,
        });
      }
    });

    return dataMap;
  }, [daysInMonth, bookings, vehicles, maintenance, damageClaims, vehicleFilter, tz]);

  // Date-specific rates by calendar day (for the cars shown), so a day with a special rate is visible at a glance.
  const dateRatesByDay = useMemo(() => {
    const map = new Map<string, RateOverride[]>();
    for (const o of dateRates) {
      if (vehicleFilter !== "all" && o.vehicle_id !== vehicleFilter) continue;
      for (let d = o.start_date, n = 0; d <= o.end_date && n < 370; d = addDaysKey(d, 1), n++) {
        const list = map.get(d);
        if (list) list.push(o); else map.set(d, [o]);
      }
    }
    return map;
  }, [dateRates, vehicleFilter]);

  const maxRevenue = useMemo(() => {
    let max = 0;
    calendarData.forEach(data => { if (data.revenue > max) max = data.revenue; });
    return max || 1;
  }, [calendarData]);

  // Occupancy heatmap: share of the fleet that is booked that day (from bookings; nothing assumed)
  const occupancyByDay = useMemo(() => {
    const inService = vehicles.filter(v => String(v.status ?? '').toLowerCase() !== 'maintenance' && (vehicleFilter === 'all' || v.id === vehicleFilter));
    const total = inService.length;
    const ids = new Set(inService.map(v => v.id));
    const booked = new Map<string, Set<string>>();
    bookings.forEach(b => {
      if (!b.vehicle_id || !ids.has(b.vehicle_id) || !COUNTED_STATUSES.has(String(b.status ?? 'completed'))) return;
      occupiedDays(b, tz).forEach(d => {
        if (!booked.has(d)) booked.set(d, new Set());
        booked.get(d)!.add(b.vehicle_id!);
      });
    });
    return { total, booked };
  }, [vehicles, bookings, vehicleFilter, tz]);

  const occupancyOf = (dateKey: string) =>
    occupancyByDay.total > 0 ? (occupancyByDay.booked.get(dateKey)?.size ?? 0) / occupancyByDay.total : 0;

  const getOccupancyColor = (dateKey: string) => {
    const share = occupancyOf(dateKey);
    if (share >= 0.8) return 'bg-primary/35';
    if (share >= 0.6) return 'bg-primary/25';
    if (share >= 0.4) return 'bg-primary/15';
    if (share > 0) return 'bg-primary/8';
    return 'bg-muted/10';
  };

  const getRevenueColor = (revenue: number) => {
    if (revenue === 0) return '';
    const intensity = Math.min(revenue / maxRevenue, 1);
    // Gulf Blue tints, the same scale the occupancy view uses: money earned is a quantity, not a state.
    if (intensity > 0.7) return 'bg-primary/25';
    if (intensity > 0.4) return 'bg-primary/15';
    return 'bg-primary/8';
  };

  const selectedDayData = selectedDate 
    ? calendarData.get(format(selectedDate, 'yyyy-MM-dd')) 
    : null;
  const selectedDayEvents = selectedDate
    ? eventsByDate.get(format(selectedDate, 'yyyy-MM-dd')) || []
    : [];

  const weekDays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const startPadding = monthStart.getDay();
  const paddedDays = [...Array(startPadding).fill(null), ...daysInMonth];

  return (
    <div className={cn(
      "grid gap-4 transition-all duration-300",
      selectedDate ? "lg:grid-cols-[1fr,400px]" : "grid-cols-1"
    )}>
      <Card variant="flat" className="p-4 sm:p-6">
        {/* Confirmed events this month */}
        {monthHighlights.length > 0 && (
          <div className="flex flex-wrap gap-2 mb-4" aria-label="Events this month">
            {monthHighlights.map((e) => (
              <div key={e.id} className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-muted" title={EVIDENCE_LABELS[evidenceOf(e as unknown as ImpactEvent)]}>
                {/* Neutral dot: orange is kept for the one event mark on the day cells below. */}
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-muted-foreground/50" aria-hidden="true" />
                <span className="text-xs font-medium">{e.name}</span>
                {e.attendance > 0 && <Badge variant="outline" className="bg-background text-muted-foreground text-xs font-normal tabular-nums px-1.5 py-0 whitespace-nowrap">{formatAttendance(e)}</Badge>}
              </div>
            ))}
          </div>
        )}

        {/* Header */}
        {/* Wraps: on a phone the month row, the toggle and a 180px select on one line pushed the
            vehicle filter off-screen, where the page clips it. */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 mb-4 sm:mb-6">
          <div className="flex items-center gap-2 sm:gap-4">
            <Button variant="ghost" size="icon" className="shrink-0" aria-label="Previous month" onClick={() => setCurrentMonth(subMonths(currentMonth, 1))}>
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </Button>
            <h2 className="text-lg font-semibold whitespace-nowrap tabular-nums" aria-live="polite">
              {format(currentMonth, 'MMMM yyyy')}
            </h2>
            <Button variant="ghost" size="icon" className="shrink-0" aria-label="Next month" onClick={() => setCurrentMonth(addMonths(currentMonth, 1))}>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
            {eventsLoading && (
              <span className="text-xs text-muted-foreground" role="status">Loading events…</span>
            )}
          </div>
          
          <div className="flex w-full flex-wrap items-center gap-3 sm:w-auto">
            {/* Demand Heatmap Toggle */}
            {/* The label is part of the target: switch and word together are 40 px tall below lg. */}
            <div className="flex min-h-10 items-center gap-2 lg:min-h-0">
              <Switch 
                id="heatmap-toggle"
                checked={showOccupancy}
                onCheckedChange={setShowOccupancy}
              />
              <Label htmlFor="heatmap-toggle" className="inline-flex min-h-10 cursor-pointer items-center text-xs text-muted-foreground lg:min-h-0">
                <Eye className="h-3.5 w-3.5 inline mr-1" aria-hidden="true" />
                Occupancy
              </Label>
            </div>
            
            <Select value={vehicleFilter} onValueChange={setVehicleFilter}>
              <SelectTrigger className="min-w-0 flex-1 sm:w-[180px] sm:flex-none" aria-label="Show the calendar for">
                <SelectValue placeholder="All vehicles" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All vehicles</SelectItem>
                {vehicles.map(vehicle => {
                  const place = vehiclePlaces.get(vehicle.id);
                  return (
                    <SelectItem key={vehicle.id} value={vehicle.id}>{place ? `${vehicle.name} · ${place}` : vehicle.name}</SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Legend */}
        <div className="flex flex-wrap items-center gap-3 sm:gap-4 mb-4 text-xs text-muted-foreground">
          {!showOccupancy && (
            <div className="flex items-center gap-1.5">
              <div className="w-4 h-4 rounded bg-primary/25" aria-hidden="true" />
              <span>Revenue (darker is more)</span>
            </div>
          )}
          <div className="flex items-center gap-1.5">
            <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Maintenance</span>
          </div>
          <div className="flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5 text-warning-text" aria-hidden="true" />
            <span>Damage</span>
          </div>
          <div className="flex items-center gap-1.5">
            <div className="h-1 w-4 rounded-full bg-accent" aria-hidden="true" />
            <span>Big event (about +15% or more)</span>
          </div>
          <div className="flex items-center gap-1.5">
            <div className="h-1.5 w-1.5 rounded-full bg-muted-foreground/50" aria-hidden="true" />
            <span>Other events</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Tag className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span>Special rate</span>
          </div>
          {showOccupancy && (
            <>
              <div className="h-3 w-px bg-border" />
              <div className="flex items-center gap-1.5 tabular-nums"><div className="w-4 h-4 rounded bg-primary/35" /><span>80%+ of cars booked</span></div>
              <div className="flex items-center gap-1.5"><div className="w-4 h-4 rounded bg-primary/25" /><span>60-80%</span></div>
              <div className="flex items-center gap-1.5"><div className="w-4 h-4 rounded bg-primary/15" /><span>40-60%</span></div>
              <div className="flex items-center gap-1.5"><div className="w-4 h-4 rounded bg-primary/8" /><span>under 40%</span></div>
            </>
          )}
        </div>

        {/* Calendar Grid */}
        <div className="grid grid-cols-7 gap-1 sm:gap-2">
          {weekDays.map(day => (
            <div key={day} className="text-center text-xs font-medium text-muted-foreground py-2">
              {day}
            </div>
          ))}
          
          {paddedDays.map((day, index) => {
            if (!day) return <div key={`pad-${index}`} className="aspect-square" />;

            const dateKey = format(day, 'yyyy-MM-dd');
            const dayData = calendarData.get(dateKey);
            const dayEvents = eventsByDate.get(dateKey) || [];
            const isSelected = selectedDate && isSameDay(day, selectedDate);
            const hasEvents = dayEvents.length > 0;
            const notableDay = hasEvents && isNotableEventDay(dayEvents);
            const hasSpecialRate = (dateRatesByDay.get(dateKey)?.length ?? 0) > 0;
            // The cell's marks are small or hidden on a phone, so the button says what the day holds.
            const dayLabel = [
              format(day, 'EEEE, MMMM d'),
              hasEvents ? `${dayEvents.length} ${dayEvents.length === 1 ? 'event' : 'events'}${notableDay ? ', a big one among them' : ''}` : null,
              dayData && dayData.bookingCount > 0
                ? `${dayData.bookingCount} ${dayData.bookingCount === 1 ? 'booking' : 'bookings'}`
                : null,
              hasSpecialRate ? 'special rate' : null,
            ].filter(Boolean).join(', ');
            
            return (
              <TooltipProvider key={dateKey}>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      aria-label={dayLabel}
                      aria-pressed={!!isSelected}
                      onClick={() => setSelectedDate(isSelected ? null : day)}
                      className={cn(
                        "aspect-square p-1 sm:p-2 rounded-lg border transition-colors relative overflow-hidden",
                        "flex flex-col items-center justify-start gap-0.5",
                        "hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        showOccupancy
                          ? getOccupancyColor(dateKey)
                          : getRevenueColor(dayData?.revenue || 0),
                        isToday(day) && "ring-2 ring-primary ring-offset-1",
                        isSelected && "border-primary border-2",
                        !isSameMonth(day, currentMonth) && "opacity-50"
                      )}
                    >
                      <span className={cn(
                        "text-xs sm:text-sm font-medium tabular-nums relative z-10",
                        isToday(day) && "text-primary-text font-bold"
                      )}>
                        {format(day, 'd')}
                      </span>
                      
                      {showOccupancy ? (
                        occupancyByDay.total > 0 && occupancyOf(dateKey) > 0 && (
                          <span className="text-xs font-semibold tabular-nums relative z-10">{Math.round(occupancyOf(dateKey) * 100)}%</span>
                        )
                      ) : (
                        dayData && dayData.revenue > 0 && (
                          // From 640 px only: a phone cell is too narrow for an amount at a readable size, so
                          // there the tint carries it and the day's panel gives the figure.
                          <span className="hidden sm:inline text-xs font-semibold tabular-nums relative z-10">
                            {money(dayData.revenue)}
                          </span>
                        )
                      )}
                      
                      <div className="flex items-center gap-0.5 mt-auto relative z-10">
                        {dayData && dayData.bookingCount > 0 && (
                          <span className="text-xs tabular-nums text-muted-foreground flex items-center">
                            <CalendarIcon className="h-3 w-3 mr-0.5" aria-hidden="true" />
                            {dayData.bookingCount}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1 relative z-10">
                        {dayData && dayData.maintenanceCount > 0 && (
                          <Wrench className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
                        )}
                        {dayData && dayData.damageCount > 0 && (
                          <AlertTriangle className="h-3 w-3 text-warning-text" aria-hidden="true" />
                        )}
                      </div>

                      {hasSpecialRate && (
                        // Tucked into the corner and smaller on a phone, clear of the date.
                        <span className="absolute left-0.5 top-0.5 z-10 text-primary" title="Special rate on this day">
                          <Tag className="h-2.5 w-2.5 sm:h-3 sm:w-3" aria-hidden="true" />
                        </span>
                      )}

                      {hasEvents && (
                        <>
                          {/* The calendar's one orange mark: a thin stripe, only on a day whose events move demand
                              noticeably (isNotableEventDay); any other event day gets a neutral dot. No per-day
                              count: it was in no legend and read as events, bookings or cars (round 5, sonnet-B
                              R5-2). The day's name, its tooltip and the day panel say how many events. */}
                          {notableDay ? (
                            <div className="absolute bottom-0 left-0 right-0 h-1 bg-accent" aria-hidden="true" />
                          ) : (
                            <div className="absolute bottom-1 left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-muted-foreground/50" aria-hidden="true" />
                          )}
                        </>
                      )}
                    </button>
                  </TooltipTrigger>
                  {hasEvents && (
                    <TooltipContent side="bottom" className="max-w-[200px]">
                      <div className="space-y-1">
                        {dayEvents.slice(0, 3).map(e => {
                          const cat = getCategoryConfig(e.category);
                          const Icon = cat.icon;
                          return (
                            <div key={e.id} className="flex items-center gap-1.5 text-xs">
                              <Icon className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
                              <span className="truncate">{e.name}</span>
                            </div>
                          );
                        })}
                        {dayEvents.length > 3 && (
                          <span className="text-xs text-muted-foreground">+{dayEvents.length - 3} more</span>
                        )}
                      </div>
                    </TooltipContent>
                  )}
                </Tooltip>
              </TooltipProvider>
            );
          })}
        </div>
      </Card>

      {/* Side Panel */}
      {selectedDate && selectedDayData && (
        <Card variant="flat" className="p-4 sm:p-6 h-fit lg:sticky lg:top-4">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold tabular-nums">
              {format(selectedDate, 'MMMM d, yyyy')}
            </h2>
            <Button variant="ghost" size="icon" aria-label="Close day details" onClick={() => setSelectedDate(null)}>
              <X className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>

          {/* The day's two figures */}
          <KpiRail
            label="This day"
            className="mb-4 border-b border-border/60 pb-4"
            items={[
              { key: "day-revenue", label: "Revenue", value: money(selectedDayData.revenue) },
              { key: "day-bookings", label: "Bookings", value: selectedDayData.bookingCount },
            ]}
          />

          <ScrollArea className="h-[400px] pr-4">
            {/* Date-specific rates */}
            {(dateRatesByDay.get(format(selectedDate, 'yyyy-MM-dd'))?.length ?? 0) > 0 && (
              <div className="mb-6">
                <div className="mb-2 flex items-center gap-2">
                  <h3 className="flex items-center gap-2 text-sm font-semibold">
                    <Tag className="h-4 w-4 text-primary" aria-hidden="true" />
                    Special rates
                  </h3>
                  <span className="text-sm text-muted-foreground tabular-nums">{dateRatesByDay.get(format(selectedDate, 'yyyy-MM-dd'))!.length}</span>
                </div>
                <div className="divide-y divide-border/60 border-t border-border/60">
                  {dateRatesByDay.get(format(selectedDate, 'yyyy-MM-dd'))!.map((o) => {
                    const car = vehicles.find((v) => v.id === o.vehicle_id);
                    return (
                      <div key={o.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                        <div className="min-w-0">
                          <p className="truncate font-medium">{car?.name || [car?.make, car?.model].filter(Boolean).join(' ') || 'Vehicle'}</p>
                          <p className="truncate text-xs text-muted-foreground">
                            {o.source === 'manual' ? 'Set by hand' : 'From a MotorIQ quote'}{o.reason ? `: ${o.reason}` : ''}
                          </p>
                        </div>
                        <span className="shrink-0 font-semibold tabular-nums">{money(Number(o.daily_rate))}/day</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Events Section */}
            {selectedDayEvents.length > 0 && (
              <div className="mb-6">
                <div className="mb-2 flex items-center gap-2">
                  <h3 className="text-sm font-semibold">Events</h3>
                  <span className="text-sm text-muted-foreground tabular-nums">{selectedDayEvents.length}</span>
                </div>
                <div className="divide-y divide-border/60 border-t border-border/60">
                  {selectedDayEvents.map(event => {
                    const cat = getCategoryConfig(event.category);
                    const Icon = cat.icon;
                    return (
                      <div key={event.id} className="py-3">
                        <div className="flex items-center gap-3">
                          <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                          <div className="flex-1 min-w-0">
                            <p className="font-medium text-sm truncate">{event.name}</p>
                            <p className="text-xs text-muted-foreground capitalize">{event.category}</p>
                          </div>
                          <div className="text-right flex-shrink-0">
                            <Badge variant="outline" className="text-xs font-normal">
                              {EVIDENCE_LABELS[evidenceOf(event as unknown as ImpactEvent)]}
                            </Badge>
                            {event.attendance > 0 && (
                              <p className="text-xs text-muted-foreground tabular-nums mt-1">
                                {event.attendance >= 1000 
                                  ? `${(event.attendance / 1000).toFixed(0)}K` 
                                  : event.attendance} attendees
                              </p>
                            )}
                          </div>
                        </div>
                        {event.description && (
                          <p className="text-xs text-muted-foreground mt-2 pl-7">{event.description}</p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Bookings */}
            <div className="mb-6">
              <div className="mb-2 flex items-center gap-2">
                <h3 className="flex items-center gap-2 text-sm font-semibold">
                  <CalendarIcon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  Bookings
                </h3>
                <span className="text-sm text-muted-foreground tabular-nums">{selectedDayData.bookingCount}</span>
              </div>
              {selectedDayData.bookings.length === 0 ? (
                <p className="text-sm text-muted-foreground">No bookings on this date</p>
              ) : (
                <div className="divide-y divide-border/60 border-t border-border/60">
                  {selectedDayData.bookings.map(booking => (
                    <div key={booking.id} className="py-3">
                      <div className="flex items-center gap-3">
                        <VehicleThumbnail vehicleName={booking.vehicleName} size="icon" />
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-sm truncate">{booking.vehicleName}</p>
                          <p className="text-xs text-muted-foreground truncate">{booking.customerName}</p>
                        </div>
                        <span className="shrink-0 text-sm font-semibold tabular-nums">{money(booking.dailyRate)}/day</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Maintenance */}
            <div className="mb-6">
              <div className="mb-2 flex items-center gap-2">
                <h3 className="flex items-center gap-2 text-sm font-semibold">
                  <Wrench className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  Maintenance
                </h3>
                <span className="text-sm text-muted-foreground tabular-nums">{selectedDayData.maintenanceCount}</span>
              </div>
              {selectedDayData.maintenance.length === 0 ? (
                <p className="text-sm text-muted-foreground">No maintenance scheduled</p>
              ) : (
                <div className="divide-y divide-border/60 border-t border-border/60">
                  {selectedDayData.maintenance.map(maint => (
                    <div key={maint.id} className="py-3">
                      <div className="flex items-center gap-3">
                        <VehicleThumbnail vehicleName={maint.vehicleName} size="icon" />
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-sm truncate">{maint.vehicleName}</p>
                          <p className="text-xs text-muted-foreground capitalize">{maint.type.replace('_', ' ')}</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Damage Claims */}
            <div>
              <div className="mb-2 flex items-center gap-2">
                <h3 className="flex items-center gap-2 text-sm font-semibold">
                  <AlertTriangle className="h-4 w-4 text-warning-text" aria-hidden="true" />
                  Damage claims
                </h3>
                <span className="text-sm text-muted-foreground tabular-nums">{selectedDayData.damageCount}</span>
              </div>
              {selectedDayData.damages.length === 0 ? (
                <p className="text-sm text-muted-foreground">No damage claims on this date</p>
              ) : (
                <div className="divide-y divide-border/60 border-t border-border/60">
                  {selectedDayData.damages.map(damage => (
                    <div key={damage.id} className="py-3">
                      <div className="flex items-center gap-3">
                        <VehicleThumbnail vehicleName={damage.vehicleName} size="icon" />
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-sm truncate">{damage.vehicleName}</p>
                          <p className="text-xs text-muted-foreground truncate">{damage.description}</p>
                        </div>
                        <Badge className={cn(
                          "text-xs capitalize",
                          damage.severity === 'minor' && "bg-muted text-muted-foreground",
                          damage.severity === 'moderate' && "bg-warning/10 text-warning-text",
                          damage.severity === 'major' && "bg-destructive/10 text-destructive-text"
                        )}>
                          {damage.severity}
                        </Badge>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </ScrollArea>
        </Card>
      )}
    </div>
  );
};
