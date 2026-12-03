import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { describeError } from "@/lib/describeError";
import { formatDayRange } from "@/lib/statusLabels";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { Tables } from "@/integrations/supabase/types";
import {
  Calendar as CalendarIcon,
  RefreshCw,
  MapPin,
  CalendarDays,
  Users,
  Music,
  Trophy,
  Building2,
  Tent,
  Theater,
  Star,
  Info,
  BarChart3,
  Zap,
  Target,
  AlertCircle,
} from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { format, addDays, startOfDay, subMonths, subYears } from "date-fns";
import { forecastDayCount, forecastPresetRange } from "@/lib/motoriq/forecastRange";
import { DateRange } from "react-day-picker";
import { DEMAND_CITIES, DEFAULT_DEMAND_CITY } from "@/lib/demandCities";
import { EventImpactOverview } from "@/components/dashboard/EventImpactOverview";
import { useEventHistory } from "@/hooks/useEventHistory";
import { AUDIENCE_GROUPS, agreeOnAttendance, type ImpactEvent, type SegmentMap } from "@/lib/eventImpact";


const safeFormat = (value: unknown, fmt: string, fallback = '—') => {
  if (!value) return fallback;
  const dayOnly = typeof value === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(value) : null;
  const d = value instanceof Date
    ? value
    : dayOnly
      ? new Date(Number(dayOnly[1]), Number(dayOnly[2]) - 1, Number(dayOnly[3])) // a calendar day, not UTC midnight
      : new Date(value as string);
  return isNaN(d.getTime()) ? fallback : format(d, fmt);
};

type Booking = Tables<'bookings'>;

// Event payload from ai-event-intelligence (v2 adds venue, audience, tier, per-segment impact, pricing eligibility)
interface EventData extends ImpactEvent {
  labels?: string[];
}

interface DemandForecastCardProps {
  bookings?: Booking[];
  /** The tenant's cars (used to measure their own results around past events). */
  vehicles?: any[];
}

// Supported markets come from the shared registry (mirrored server-side)
const CITIES = DEMAND_CITIES;


const QUICK_RANGES = [
  { value: '7', label: '7 days' },
  { value: '14', label: '14 days' },
  { value: '30', label: '30 days' },
  { value: '60', label: '60 days' },
  { value: 'custom', label: 'Custom range' },
];

const EVENT_CATEGORIES = [
  { id: 'concerts', label: 'Concerts', icon: Music, color: 'text-muted-foreground', bgColor: 'bg-muted' },
  { id: 'sports', label: 'Sports', icon: Trophy, color: 'text-muted-foreground', bgColor: 'bg-muted' },
  { id: 'conferences', label: 'Conferences', icon: Building2, color: 'text-muted-foreground', bgColor: 'bg-muted' },
  { id: 'festivals', label: 'Festivals', icon: Tent, color: 'text-muted-foreground', bgColor: 'bg-muted' },
  { id: 'performing-arts', label: 'Performing arts', icon: Theater, color: 'text-muted-foreground', bgColor: 'bg-muted' },
  { id: 'expos', label: 'Expos', icon: Star, color: 'text-muted-foreground', bgColor: 'bg-muted' },
  { id: 'community', label: 'Community', icon: Users, color: 'text-muted-foreground', bgColor: 'bg-muted' },
];

const getCategoryIcon = (category: string) => {
  const cat = EVENT_CATEGORIES.find(c => 
    c.label.toLowerCase() === category.toLowerCase() || 
    c.id === category.toLowerCase()
  );
  if (cat) {
    const Icon = cat.icon;
    return <Icon className={`h-3 w-3 ${cat.color}`} aria-hidden="true" />;
  }
  return <CalendarIcon className="h-3 w-3" />;
};

export const DemandForecastCard = ({ bookings = [], vehicles = [] }: DemandForecastCardProps) => {
  const [events, setEvents] = useState<EventData[]>([]);
  const [demandMultiplier, setDemandMultiplier] = useState(1.0);
  const [segmentMultipliers, setSegmentMultipliers] = useState<SegmentMap | null>(null);
  const [loading, setLoading] = useState(false);
  const [eventsError, setEventsError] = useState<string | null>(null);
  const [peakDate, setPeakDate] = useState<string | null>(null);
  const [selectedCity, setSelectedCity] = useState(DEFAULT_DEMAND_CITY);

  const [quickRange, setQuickRange] = useState('14');
  // Each preset covers exactly its number of days, today included (fable-B R8-3).
  const [dateRange, setDateRange] = useState<DateRange | undefined>(() => forecastPresetRange(14));
  const [showLegend, setShowLegend] = useState(false);

  // Compute real booking metrics
  const bookingMetrics = useMemo(() => {
    const now = new Date();
    const lastMonth = subMonths(now, 1);
    const lastYear = subYears(now, 1);

    const currentMonthBookings = bookings.filter(b => {
      const date = new Date(b.created_at || b.start_date);
      return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
    });
    const lastMonthBookings = bookings.filter(b => {
      const date = new Date(b.created_at || b.start_date);
      return date.getMonth() === lastMonth.getMonth() && date.getFullYear() === lastMonth.getFullYear();
    });
    const lastYearSameMonthBookings = bookings.filter(b => {
      const date = new Date(b.created_at || b.start_date);
      return date.getMonth() === now.getMonth() && date.getFullYear() === lastYear.getFullYear();
    });

    const currentMonthRevenue = currentMonthBookings.reduce((sum, b) => sum + Number(b.total_value || 0), 0);
    const lastMonthRevenue = lastMonthBookings.reduce((sum, b) => sum + Number(b.total_value || 0), 0);
    const lastYearRevenue = lastYearSameMonthBookings.reduce((sum, b) => sum + Number(b.total_value || 0), 0);

    const momChange = lastMonthRevenue > 0 
      ? Math.round(((currentMonthRevenue - lastMonthRevenue) / lastMonthRevenue) * 100)
      : currentMonthRevenue > 0 ? 100 : null;
    const yoyChange = lastYearRevenue > 0 
      ? Math.round(((currentMonthRevenue - lastYearRevenue) / lastYearRevenue) * 100)
      : currentMonthRevenue > 0 ? 100 : null;

    // Compute avg booking duration from completed/confirmed bookings
    const completedBookings = bookings.filter(b => 
      b.status === 'completed' || b.status === 'confirmed' || b.status === 'active'
    );
    let avgDuration = 0;
    if (completedBookings.length > 0) {
      const totalDays = completedBookings.reduce((sum, b) => {
        const start = new Date(b.start_date);
        const end = new Date(b.end_date);
        return sum + Math.max(1, Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)));
      }, 0);
      avgDuration = totalDays / completedBookings.length;
    }

    return {
      currentMonthRevenue,
      momChange,
      yoyChange,
      avgBookingDuration: avgDuration > 0 ? `${avgDuration.toFixed(1)} days` : 'No data',
      totalBookings: bookings.length,
    };
  }, [bookings]);

  // Monotonic request id — guarantees a slow response for a previously
  // selected city/range can never overwrite the current selection.
  const requestSeq = useRef(0);
  const eventHistory = useEventHistory(selectedCity, bookings as any[], vehicles);

  const startDate = dateRange?.from
    ? format(dateRange.from, 'yyyy-MM-dd')
    : format(new Date(), 'yyyy-MM-dd');
  const endDate = dateRange?.to
    ? format(dateRange.to, 'yyyy-MM-dd')
    : format(forecastPresetRange(14).to, 'yyyy-MM-dd');

  const fetchEvents = useCallback(async () => {
    const seq = ++requestSeq.current;
    setLoading(true);
    setEventsError(null);
    try {
      // Categories are filtered client-side so toggling a chip never refetches
      // and never fragments the server-side cache.
      const response = await supabase.functions.invoke('ai-event-intelligence', {
        body: { city: selectedCity, startDate, endDate },
      });

      if (seq !== requestSeq.current) return; // stale response — discard

      if (response.error) throw response.error;
      if (response.data?.error) throw new Error(response.data.error);

      // One crowd figure per event across MotorIQ's tabs (the Calendar fetches the month separately).
      setEvents(Array.isArray(response.data?.events) ? agreeOnAttendance(response.data.events as EventData[]) : []);
      setDemandMultiplier(Number(response.data?.demandMultiplier) || 1.0);
      setSegmentMultipliers(response.data?.segmentMultipliers ?? null);
      setPeakDate(response.data?.summary?.peakDate || null);
    } catch (err) {
      if (seq !== requestSeq.current) return;
      setEvents([]);
      setDemandMultiplier(1.0);
      setSegmentMultipliers(null);
      setPeakDate(null);
      setEventsError(describeError(err, 'Could not load event intelligence'));
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  }, [selectedCity, startDate, endDate]);

  useEffect(() => {
    fetchEvents();
  }, [fetchEvents]);


  const handleQuickRangeChange = (value: string) => {
    setQuickRange(value);
    if (value !== 'custom') {
      const days = parseInt(value);
      setDateRange(forecastPresetRange(days));
    }
  };

  // Audience filtering lives in the overview (chips); the card passes every event through.
  const filteredEvents = events;

  // Calculate date range in days
  const rangeDays = dateRange?.from && dateRange?.to 
    ? forecastDayCount(dateRange.from, dateRange.to)
    : 14;

  // Generate forecast data based on events + real booking density
  const forecastData = useMemo(() => {
    const startDate = dateRange?.from || new Date();
    
    // Build day-of-week weights from real booking data
    const dayBookingCounts: Record<number, number> = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
    const dayTotals: Record<number, number> = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
    
    bookings.forEach(b => {
      const start = new Date(b.start_date);
      const end = new Date(b.end_date);
      // Count each day the booking spans
      const current = new Date(start);
      while (current <= end) {
        const dow = current.getDay();
        dayBookingCounts[dow]++;
        dayTotals[dow]++;
        current.setDate(current.getDate() + 1);
      }
    });

    // Calculate weights — if we have booking data, use it; otherwise use sensible defaults
    const totalBookingDays = Object.values(dayBookingCounts).reduce((a, b) => a + b, 0);
    const defaultWeights: Record<number, number> = { 0: 72, 1: 60, 2: 58, 3: 62, 4: 68, 5: 78, 6: 80 };
    
    const dayWeights: Record<number, number> = totalBookingDays > 7
      ? (() => {
          const maxCount = Math.max(...Object.values(dayBookingCounts), 1);
          const weights: Record<number, number> = {};
          for (let i = 0; i < 7; i++) {
            weights[i] = Math.round(45 + (dayBookingCounts[i] / maxCount) * 50);
          }
          return weights;
        })()
      : defaultWeights;

    return Array.from({ length: rangeDays }, (_, i) => {
      const date = addDays(startDate, i);
      const dateStr = format(date, 'yyyy-MM-dd');
      const dayEvents = filteredEvents.filter(e => e.date.startsWith(dateStr));
      const dayOfWeek = date.getDay();
      const baseDemand = dayWeights[dayOfWeek] || 65;
      const eventBoost = dayEvents.reduce((sum, e) => sum + (e.impactScore / 10), 0);
      const demand = Math.min(98, Math.round(baseDemand + eventBoost));
      return {
        day: format(date, 'EEE'),
        date: dateStr,
        fullDate: format(date, 'MMM d'),
        demand,
        trend: demand > 75 ? 'up' : 'down',
        hasEvent: dayEvents.length > 0,
        eventCount: dayEvents.length,
        events: dayEvents,
      };
    });
  }, [dateRange, filteredEvents, rangeDays, bookings]);

  // Event Impact Analysis (merged from old Impact tab)
  const impactAnalysis = useMemo(() => {
    const categoryBreakdown = EVENT_CATEGORIES.map(cat => {
      const catEvents = filteredEvents.filter(e => 
        e.category.toLowerCase() === cat.label.toLowerCase() ||
        e.category.toLowerCase().replace(' ', '-') === cat.id
      );
      const totalAttendance = catEvents.reduce((sum, e) => sum + e.attendance, 0);
      const avgImpact = catEvents.length > 0 
        ? Math.round(catEvents.reduce((sum, e) => sum + e.impactScore, 0) / catEvents.length)
        : 0;
      const revenueImpact = Math.round((avgImpact / 100) * totalAttendance * 0.05);
      
      return {
        ...cat,
        eventCount: catEvents.length,
        totalAttendance,
        avgImpact,
        revenueImpact,
        topEvent: catEvents.sort((a, b) => b.impactScore - a.impactScore)[0],
      };
    }).filter(c => c.eventCount > 0).sort((a, b) => b.revenueImpact - a.revenueImpact);

    return {
      categoryBreakdown,
      recommendedPriceIncrease: Math.round((demandMultiplier - 1) * 100),
    };
  }, [filteredEvents, demandMultiplier]);

  const avgDemand = Math.round(forecastData.reduce((sum, d) => sum + d.demand, 0) / forecastData.length);
  const peakDay = forecastData.reduce((max, d) => d.demand > max.demand ? d : max, forecastData[0]);
  const totalAttendance = filteredEvents.reduce((sum, e) => sum + e.attendance, 0);
  const highImpactEvents = filteredEvents.filter(e => e.impactScore >= 70);

  return (
    // No outer card: this already sits inside the "Demand Forecast" tab, and the panels below are cards
    // themselves (a card of cards left about 285px of content on a phone).
    <section aria-label="Demand forecast">
      {/* No header: the page tab names this view. The lines that used to sit here ("AI-powered rental demand
          prediction", a "MotorIQ Intelligence" tag) described the product, not the data, so they are gone. */}

      {/* Controls */}
      <div className="flex flex-wrap gap-3 mb-4">
        <Select value={selectedCity} onValueChange={setSelectedCity}>
          <SelectTrigger className="w-full whitespace-nowrap sm:w-[230px]" aria-label="City">
            <MapPin className="h-4 w-4 mr-2 shrink-0 text-muted-foreground" aria-hidden="true" />
            <SelectValue placeholder="Select city..." />
          </SelectTrigger>
          <SelectContent className="bg-background border">
            {CITIES.map((city) => (
              <SelectItem key={city.value} value={city.value}>
                <span className="flex items-center gap-2 whitespace-nowrap">
                  {city.label}
                  {city.isDefault && (
                    <Badge variant="outline" className="text-xs py-0 px-1">Default</Badge>
                  )}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        
        <Select value={quickRange} onValueChange={handleQuickRangeChange}>
          <SelectTrigger className="min-w-[130px] flex-1 sm:w-[130px] sm:flex-none" aria-label="Date range">
            <CalendarDays className="h-4 w-4 mr-2 text-muted-foreground" aria-hidden="true" />
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="bg-background border">
            {QUICK_RANGES.map((range) => (
              <SelectItem key={range.value} value={range.value}>
                {range.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Popover>
          <PopoverTrigger asChild>
            {/* On a phone the dates are in the button's name only: the window select beside it already says
                the range, and with the dates written out the refresh and info buttons took a row of their own
                (round 5, opus-B R5-12). */}
            <Button 
              variant="outline"
              aria-label={dateRange?.from ? `Pick dates (${formatDayRange(dateRange.from, dateRange.to)})` : "Pick dates"}
              className={cn("w-10 gap-2 px-0 sm:w-auto sm:px-4", quickRange === 'custom' && "border-primary bg-primary/10 hover:bg-primary/10")}
            >
              <CalendarIcon className="h-4 w-4" aria-hidden="true" />
              {dateRange?.from ? (
                <span className="hidden text-xs tabular-nums sm:inline">{formatDayRange(dateRange.from, dateRange.to)}</span>
              ) : (
                <span className="hidden sm:inline">Pick dates</span>
              )}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0 bg-background border" align="start">
            <Calendar
              mode="range"
              defaultMonth={dateRange?.from}
              selected={dateRange}
              onSelect={(range) => {
                setDateRange(range);
                if (range?.from && range?.to) {
                  setQuickRange('custom');
                }
              }}
              numberOfMonths={2}
              disabled={(date) => date < startOfDay(new Date())}
              className={cn("p-3 pointer-events-auto")}
            />
          </PopoverContent>
        </Popover>

        {/* The two icon buttons stay together, on the window select's row on a phone. */}
        <div className="flex gap-3">
        <Button 
          variant="outline" 
          size="icon"
          onClick={fetchEvents}
          disabled={loading}
          aria-label="Refresh events"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
        </Button>

        <Button
          variant="outline"
          size="icon"
          aria-label="What the event figures mean"
          aria-pressed={showLegend}
          className={cn(showLegend && "border-primary bg-primary/10 hover:bg-primary/10")}
          onClick={() => setShowLegend(!showLegend)}
        >
          <Info className="h-4 w-4" aria-hidden="true" />
        </Button>
        </div>
      </div>

      {/* Event intelligence error */}
      {eventsError && !loading && (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3">
          <AlertCircle className="h-4 w-4 text-destructive-text mt-0.5 shrink-0" aria-hidden="true" />
          <div className="flex-1 text-sm">
            <p className="font-medium">Event intelligence unavailable</p>
            <p className="text-xs text-muted-foreground">{eventsError}</p>
          </div>
          <Button variant="outline" size="sm" onClick={fetchEvents} className="gap-1.5 min-h-10 lg:min-h-9">
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry
          </Button>
        </div>
      )}



      {/* Event Legend */}
      {showLegend && (
        <div className="mb-4 p-3 rounded-lg border">
          <div className="text-sm font-medium mb-2">What the event figures mean</div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              <span><strong>Attendance</strong>: Expected headcount</span>
            </div>
            <div className="flex items-center gap-2">
              <Target className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              <span><strong>Impact</strong>: 0-100 demand score</span>
            </div>
            <div className="flex items-center gap-2">
              <Zap className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              <span><strong>Multiplier</strong>: Price adjustment</span>
            </div>
            <div className="flex items-center gap-2">
              <Badge className="bg-muted text-foreground text-xs tabular-nums">70+</Badge>
              <span><strong>High impact</strong>: Major event</span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 mt-3 pt-2 border-t">
            {AUDIENCE_GROUPS.map((g) => (
              <Badge key={g.id} variant="outline" className="text-xs" title={g.hint}>
                {g.label}
              </Badge>
            ))}
          </div>
        </div>
      )}

      {/* One view: the event outlook. The inner "Event outlook / AI pricing" switch was removed by the owner
          (round 4); the page tab already names this view. */}
      <EventImpactOverview
        events={filteredEvents}
        segmentMultipliers={segmentMultipliers}
        days={forecastData.map(d => ({ date: d.date, demand: d.demand }))}
        loading={loading}
        history={eventHistory}
        facts={{
          yoyChange: bookingMetrics.yoyChange,
          momChange: bookingMetrics.momChange,
          avgBookingDuration: bookingMetrics.avgBookingDuration,
        }}
      />

    </section>
  );
};
