import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { describeError } from "@/lib/describeError";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { supabase } from "@/integrations/supabase/client";
import { cn, formatCurrency, formatCurrencyCompact } from "@/lib/utils";
import { Tables } from "@/integrations/supabase/types";
import {
  TrendingUp,
  TrendingDown,
  Calendar as CalendarIcon,
  Sparkles,
  RefreshCw,
  MapPin,
  CalendarDays,
  Users,
  Music,
  Trophy,
  Building2,
  Filter,
  Tent,
  Theater,
  Star,
  Info,
  BarChart3,
  Zap,
  ArrowUpRight,
  ArrowDownRight,
  Clock,
  Target,
  Brain,
  DollarSign,
  Lightbulb,
  CheckCircle2,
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
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { format, addDays, differenceInDays, startOfDay, subMonths, subYears } from "date-fns";
import { DateRange } from "react-day-picker";
import { useAIDemandForecast, type DemandForecast, type PricingAdjustment, type Opportunity } from "@/hooks/useAIDemandForecast";
import { DEMAND_CITIES, DEFAULT_DEMAND_CITY } from "@/lib/demandCities";
import { EventImpactOverview } from "@/components/dashboard/EventImpactOverview";
import { useEventHistory } from "@/hooks/useEventHistory";
import { AUDIENCE_GROUPS, type ImpactEvent, type SegmentMap } from "@/lib/eventImpact";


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
  { value: '7', label: '7 Days' },
  { value: '14', label: '14 Days' },
  { value: '30', label: '30 Days' },
  { value: '60', label: '60 Days' },
  { value: 'custom', label: 'Custom Range' },
];

const EVENT_CATEGORIES = [
  { id: 'concerts', label: 'Concerts', icon: Music, color: 'text-pink-500', bgColor: 'bg-pink-500/10' },
  { id: 'sports', label: 'Sports', icon: Trophy, color: 'text-orange-500', bgColor: 'bg-orange-500/10' },
  { id: 'conferences', label: 'Conferences', icon: Building2, color: 'text-blue-500', bgColor: 'bg-blue-500/10' },
  { id: 'festivals', label: 'Festivals', icon: Tent, color: 'text-purple-500', bgColor: 'bg-purple-500/10' },
  { id: 'performing-arts', label: 'Performing Arts', icon: Theater, color: 'text-indigo-500', bgColor: 'bg-indigo-500/10' },
  { id: 'expos', label: 'Expos', icon: Star, color: 'text-amber-500', bgColor: 'bg-amber-500/10' },
  { id: 'community', label: 'Community', icon: Users, color: 'text-green-500', bgColor: 'bg-green-500/10' },
];

const getCategoryIcon = (category: string) => {
  const cat = EVENT_CATEGORIES.find(c => 
    c.label.toLowerCase() === category.toLowerCase() || 
    c.id === category.toLowerCase()
  );
  if (cat) {
    const Icon = cat.icon;
    return <Icon className={`h-3 w-3 ${cat.color}`} />;
  }
  return <CalendarIcon className="h-3 w-3" />;
};

const getCategoryData = (category: string) => {
  return EVENT_CATEGORIES.find(c => 
    c.label.toLowerCase() === category.toLowerCase() || 
    c.id === category.toLowerCase()
  ) || { color: 'text-muted-foreground', bgColor: 'bg-muted' };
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
  const [dateRange, setDateRange] = useState<DateRange | undefined>({
    from: new Date(),
    to: addDays(new Date(), 14),
  });
  const [showLegend, setShowLegend] = useState(false);
  const [activeTab, setActiveTab] = useState('forecast');
  
  // AI Demand Forecast hook
  const { 
    forecast: aiForecast, 
    loading: aiLoading, 
    generateForecast,
    error: aiError 
  } = useAIDemandForecast();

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
    : format(addDays(new Date(), 14), 'yyyy-MM-dd');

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

      setEvents(Array.isArray(response.data?.events) ? response.data.events : []);
      setDemandMultiplier(Number(response.data?.demandMultiplier) || 1.0);
      setSegmentMultipliers(response.data?.segmentMultipliers ?? null);
      setPeakDate(response.data?.summary?.peakDate || null);
    } catch (err) {
      if (seq !== requestSeq.current) return;
      console.error('Failed to fetch events:', err);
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


  // Generate AI forecast when events are loaded
  const handleGenerateAIForecast = useCallback(() => {
    if (!dateRange?.from || !dateRange?.to) return;
    
    const cityLabel = CITIES.find(c => c.value === selectedCity)?.label || selectedCity;
    
    const eventData = events.map(e => ({
      name: e.name,
      date: e.date,
      attendance: e.attendance,
      impactScore: e.impactScore,
      category: e.category,
    }));
    
    generateForecast(
      cityLabel,
      { from: dateRange.from, to: dateRange.to },
      undefined,
      undefined,
      eventData
    );
  }, [dateRange, selectedCity, events, generateForecast]);

  const handleQuickRangeChange = (value: string) => {
    setQuickRange(value);
    if (value !== 'custom') {
      const days = parseInt(value);
      setDateRange({
        from: new Date(),
        to: addDays(new Date(), days),
      });
    }
  };

  // Audience filtering lives in the overview (chips); the card passes every event through.
  const filteredEvents = events;

  // Calculate date range in days
  const rangeDays = dateRange?.from && dateRange?.to 
    ? differenceInDays(dateRange.to, dateRange.from) + 1 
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
      {/* Header: the tab names the page, so no second "Demand Forecast" title */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <p className="text-sm text-muted-foreground">AI-powered rental demand prediction</p>
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <Badge variant="outline" className="text-xs whitespace-nowrap">
                <Sparkles className="h-3 w-3 mr-1" aria-hidden="true" />
                MotorIQ Intelligence
              </Badge>
            </TooltipTrigger>
            <TooltipContent>
              <p>AI-powered event data from MotorIQ Intelligence engine</p>
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      </div>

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
          <SelectTrigger className="w-[130px]" aria-label="Date range">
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
            <Button 
              variant={quickRange === 'custom' ? 'secondary' : 'outline'} 
              className="gap-2"
            >
              <CalendarIcon className="h-4 w-4" />
              {dateRange?.from ? (
                dateRange.to ? (
                  <span className="text-xs">
                    {format(dateRange.from, 'MMM d')} - {format(dateRange.to, 'MMM d')}
                  </span>
                ) : (
                  format(dateRange.from, 'MMM d, yyyy')
                )
              ) : (
                <span>Pick dates</span>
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

        <Button 
          variant="outline" 
          size="icon"
          onClick={fetchEvents}
          disabled={loading}
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
        </Button>

        <Button
          variant={showLegend ? "secondary" : "outline"}
          size="icon"
          onClick={() => setShowLegend(!showLegend)}
        >
          <Info className="h-4 w-4" />
        </Button>
      </div>

      {/* Event intelligence error */}
      {eventsError && !loading && (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3">
          <AlertCircle className="h-4 w-4 text-destructive mt-0.5 shrink-0" />
          <div className="flex-1 text-sm">
            <p className="font-medium">Event intelligence unavailable</p>
            <p className="text-xs text-muted-foreground">{eventsError}</p>
          </div>
          <Button variant="outline" size="sm" onClick={fetchEvents} className="gap-1.5">
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </Button>
        </div>
      )}



      {/* Event Legend */}
      {showLegend && (
        <div className="mb-4 p-3 rounded-lg border bg-muted/20">
          <div className="text-sm font-medium mb-2">Event Legend & Metrics</div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-muted-foreground" />
              <span><strong>Attendance</strong>: Expected headcount</span>
            </div>
            <div className="flex items-center gap-2">
              <Target className="h-4 w-4 text-success" />
              <span><strong>Impact</strong>: 0-100 demand score</span>
            </div>
            <div className="flex items-center gap-2">
              <Zap className="h-4 w-4 text-primary" />
              <span><strong>Multiplier</strong>: Price adjustment</span>
            </div>
            <div className="flex items-center gap-2">
              <Badge className="bg-warning/20 text-warning text-[10px]">70+</Badge>
              <span><strong>High Impact</strong>: Major event</span>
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

      {/* Tabs: Forecast + AI Pricing (Impact Analysis merged into Forecast) */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="mb-4">
        <TabsList className="grid h-auto w-full grid-cols-2">
          {/* Named for what they show, so the first one does not repeat the page tab "Demand Forecast". */}
          <TabsTrigger value="forecast" className="gap-2 min-h-10 sm:min-h-0">
            <BarChart3 className="h-4 w-4" aria-hidden="true" />
            <span>Event outlook</span>
          </TabsTrigger>
          <TabsTrigger value="ai-pricing" className="gap-2 min-h-10 sm:min-h-0">
            <Brain className="h-4 w-4" aria-hidden="true" />
            <span>AI pricing</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="forecast" className="mt-4">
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
        </TabsContent>

        {/* AI Pricing & Predictions Tab */}
        <TabsContent value="ai-pricing" className="mt-4 space-y-4">
          {/* Generate Forecast Button */}
          <div className="flex items-center justify-between p-4 rounded-lg border bg-gradient-to-br from-primary/5 to-accent/5">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-primary/10 rounded-lg">
                <Brain className="h-5 w-5 text-primary" />
              </div>
              <div>
                <h4 className="font-medium">AI Demand Predictions</h4>
                <p className="text-sm text-muted-foreground">
                  Get AI-powered pricing suggestions based on {events.length} upcoming events
                </p>
              </div>
            </div>
            <Button 
              onClick={handleGenerateAIForecast}
              disabled={aiLoading || events.length === 0}
              className="gap-2"
            >
              {aiLoading ? (
                <RefreshCw className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              {aiLoading ? 'Analyzing...' : 'Generate Forecast'}
            </Button>
          </div>

          {/* AI Error State */}
          {aiError && (
            <div className="p-4 rounded-lg border border-destructive/30 bg-destructive/5">
              <div className="flex items-center gap-2 text-destructive">
                <AlertCircle className="h-5 w-5" />
                <span className="font-medium">Forecast Error</span>
              </div>
              <p className="text-sm text-muted-foreground mt-1">{aiError}</p>
            </div>
          )}

          {/* AI Forecast Results */}
          {aiForecast && (
            <>
              {/* Summary Stats */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="p-4 rounded-lg border bg-gradient-to-br from-primary/5 to-primary/10">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm text-muted-foreground">Predicted Bookings</span>
                    <BarChart3 className="h-4 w-4 text-primary" />
                  </div>
                  <div className="text-2xl font-bold text-primary">
                    {aiForecast.summary.totalPredictedBookings}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    next {aiForecast.dailyPredictions.length} days
                  </p>
                </div>
                <div className="p-4 rounded-lg border bg-gradient-to-br from-success/5 to-success/10">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm text-muted-foreground">Projected Revenue</span>
                    <DollarSign className="h-4 w-4 text-success" />
                  </div>
                  <div className="text-2xl font-bold text-success">
                    {formatCurrencyCompact(aiForecast.summary.projectedRevenue)}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    {aiForecast.summary.comparedToLastPeriod > 0 ? '+' : ''}{aiForecast.summary.comparedToLastPeriod}% vs last period
                  </p>
                </div>
                <div className="p-4 rounded-lg border bg-gradient-to-br from-accent/5 to-accent/10">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm text-muted-foreground">AI Confidence</span>
                    <Target className="h-4 w-4 text-accent" />
                  </div>
                  <div className="text-2xl font-bold text-accent">
                    {aiForecast.summary.averageConfidence}%
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    prediction accuracy
                  </p>
                </div>
                <div className="p-4 rounded-lg border bg-gradient-to-br from-warning/5 to-warning/10">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm text-muted-foreground">Demand Trend</span>
                    {aiForecast.summary.demandTrend === 'increasing' ? (
                      <ArrowUpRight className="h-4 w-4 text-success" />
                    ) : aiForecast.summary.demandTrend === 'decreasing' ? (
                      <ArrowDownRight className="h-4 w-4 text-destructive" />
                    ) : (
                      <TrendingUp className="h-4 w-4 text-warning" />
                    )}
                  </div>
                  <div className={`text-2xl font-bold capitalize ${
                    aiForecast.summary.demandTrend === 'increasing' ? 'text-success' : 
                    aiForecast.summary.demandTrend === 'decreasing' ? 'text-destructive' : 
                    'text-warning'
                  }`}>
                    {aiForecast.summary.demandTrend}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    market direction
                  </p>
                </div>
              </div>

              {/* Pricing Adjustments with inline events */}
              <div className="p-4 rounded-lg border bg-muted/20">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2">
                    <DollarSign className="h-5 w-5 text-success" />
                    <span className="font-medium">AI Pricing Suggestions</span>
                  </div>
                  <Badge variant="outline" className="text-xs gap-1">
                    <Sparkles className="h-3 w-3" />
                    {aiForecast.pricingAdjustments.length} categories
                  </Badge>
                </div>
                <div className="space-y-3">
                  {aiForecast.pricingAdjustments.map((adj, idx) => {
                    // Find events that are relevant to this pricing adjustment
                    const relevantEvents = filteredEvents.filter(e => 
                      e.impactScore >= 50 && (
                        adj.reason.toLowerCase().includes(e.category.toLowerCase()) ||
                        adj.reason.toLowerCase().includes('event') ||
                        e.impactScore >= 70
                      )
                    ).slice(0, 2);

                    return (
                      <div key={idx} className="p-3 rounded-lg bg-background/50 border space-y-2">
                        <div className="flex items-center justify-between">
                          <div className="flex-1">
                            <div className="flex items-center gap-2">
                              <span className="font-medium">{adj.category}</span>
                              {adj.changePercent > 0 ? (
                                <Badge className="bg-success/20 text-success text-xs">
                                  +{adj.changePercent}%
                                </Badge>
                              ) : adj.changePercent < 0 ? (
                                <Badge className="bg-destructive/20 text-destructive text-xs">
                                  {adj.changePercent}%
                                </Badge>
                              ) : (
                                <Badge variant="outline" className="text-xs">
                                  Optimal
                                </Badge>
                              )}
                            </div>
                            <p className="text-sm text-muted-foreground mt-1">{adj.reason}</p>
                          </div>
                          <div className="text-right ml-4">
                            <div className="text-sm text-muted-foreground line-through">
                              {formatCurrency(adj.currentRate)}/day
                            </div>
                            <div className="text-lg font-bold text-success">
                              {formatCurrency(adj.suggestedRate)}/day
                            </div>
                          </div>
                        </div>
                        {/* Inline relevant events */}
                        {relevantEvents.length > 0 && (
                          <div className="flex flex-wrap gap-2 pt-2 border-t border-dashed">
                            {relevantEvents.map(event => {
                              const catData = getCategoryData(event.category);
                              return (
                                <div key={event.id} className="flex items-center gap-1.5 text-xs bg-muted/50 rounded-full px-2 py-1">
                                  {getCategoryIcon(event.category)}
                                  <span className="font-medium truncate max-w-[120px]">{event.name}</span>
                                  <Badge className={`text-[10px] px-1 py-0 ${
                                    event.impactScore >= 70 ? 'bg-warning/20 text-warning' : 'bg-muted'
                                  }`}>
                                    {event.impactScore}
                                  </Badge>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Revenue Opportunities */}
              <div className="p-4 rounded-lg border border-warning/30 bg-warning/5">
                <div className="flex items-center gap-2 mb-4">
                  <Lightbulb className="h-5 w-5 text-warning" />
                  <span className="font-medium">Top Revenue Opportunities</span>
                </div>
                <div className="grid gap-3 md:grid-cols-3">
                  {aiForecast.opportunities.slice(0, 3).map((opp, idx) => (
                    <div key={idx} className={`p-3 rounded-lg border ${
                      opp.priority === 'high' ? 'bg-success/10 border-success/30' :
                      opp.priority === 'medium' ? 'bg-warning/10 border-warning/30' :
                      'bg-muted/50'
                    }`}>
                      <div className="flex items-center justify-between mb-2">
                        <Badge className={`text-xs ${
                          idx === 0 ? 'bg-amber-500' : idx === 1 ? 'bg-gray-400' : 'bg-amber-700'
                        } text-white`}>
                          {idx === 0 ? '🥇' : idx === 1 ? '🥈' : '🥉'} #{idx + 1}
                        </Badge>
                        <span className="text-xs text-muted-foreground">
                          {safeFormat(opp.date, 'MMM d')}
                        </span>
                      </div>
                      <div className="text-lg font-bold text-success mb-1">
                        +{formatCurrencyCompact(opp.potentialRevenue)}
                      </div>
                      <p className="text-xs text-muted-foreground">{opp.reason}</p>
                      {opp.eventName && (
                        <p className="text-xs text-primary mt-1 flex items-center gap-1">
                          <CalendarIcon className="h-3 w-3" />
                          {opp.eventName}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Daily Prediction Breakdown */}
              <div className="p-4 rounded-lg border bg-muted/20">
                <div className="flex items-center gap-2 mb-4">
                  <BarChart3 className="h-5 w-5 text-primary" />
                  <span className="font-medium">Daily Booking Predictions</span>
                </div>
                <div className="grid grid-cols-7 gap-2">
                  {aiForecast.dailyPredictions.slice(0, 7).map((pred, idx) => (
                    <div key={idx} className="flex flex-col items-center gap-1 p-2 rounded-lg bg-background/50">
                      <span className="text-xs text-muted-foreground">
                        {safeFormat(pred.date, 'EEE')}
                      </span>
                      <div className={`text-lg font-bold ${
                        pred.demandLevel === 'peak' ? 'text-success' :
                        pred.demandLevel === 'high' ? 'text-warning' :
                        pred.demandLevel === 'medium' ? 'text-primary' :
                        'text-muted-foreground'
                      }`}>
                        {pred.predictedBookings}
                      </div>
                      <Badge className={`text-[10px] px-1 py-0 ${
                        pred.demandLevel === 'peak' ? 'bg-success/20 text-success' :
                        pred.demandLevel === 'high' ? 'bg-warning/20 text-warning' :
                        pred.demandLevel === 'medium' ? 'bg-primary/20 text-primary' :
                        'bg-muted text-muted-foreground'
                      }`}>
                        {pred.confidence}%
                      </Badge>
                      <span className="text-[10px] text-muted-foreground">
                        {formatCurrencyCompact(pred.projectedRevenue)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* Empty State */}
          {!aiForecast && !aiLoading && !aiError && (
            <div className="p-8 rounded-lg border border-dashed bg-muted/20 text-center">
              <Brain className="h-12 w-12 mx-auto mb-4 text-muted-foreground opacity-50" />
              <h4 className="font-medium mb-2">No AI Forecast Generated</h4>
              <p className="text-sm text-muted-foreground mb-4">
                Click "Generate Forecast" to get AI-powered predictions and pricing suggestions
              </p>
              <Button 
                onClick={handleGenerateAIForecast}
                disabled={events.length === 0}
                variant="outline"
                className="gap-2"
              >
                <Sparkles className="h-4 w-4" />
                Generate Now
              </Button>
            </div>
          )}
        </TabsContent>
      </Tabs>

    </section>
  );
};
