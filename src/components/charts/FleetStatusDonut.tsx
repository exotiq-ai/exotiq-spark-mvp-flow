import { useState, useMemo } from "react";
import { useLocationFilteredFleet } from "@/hooks/useLocationFilteredFleet";
import { useNavigate } from "react-router-dom";
import { useIsMobile } from "@/hooks/use-mobile";
import { fleetStatusCounts, type FleetStatusCounts } from "@/lib/fleetMetrics";
import { moduleIdToPath } from "@/lib/moduleRoutes";

export interface DonutSegment {
  label: string;
  value: number;
  color: string;
  route: string;
  /** Where the legend button leads, for its accessible name. */
  destination: string;
}

/**
 * The fleet split as linked segments. The same split as the "Vehicles out" tile and list
 * (src/lib/fleetMetrics.ts), so they agree. They are states, so they take the state colours: free
 * (success), earning (Gulf Blue), late back (destructive), in the shop (warning). A late car is off the lot,
 * so it is its own segment and never part of "Available"; the segment is drawn only when a car is late.
 * Destinations go through moduleIdToPath with params the module actually reads.
 */
export const fleetStatusSegments = (counts: FleetStatusCounts): DonutSegment[] => [
  { label: 'Available', value: counts.available, color: 'hsl(var(--success))', route: moduleIdToPath('fleet'), destination: 'Fleet' },
  { label: 'On rent', value: counts.onRent, color: 'hsl(var(--primary))', route: moduleIdToPath('book'), destination: 'Bookings' },
  ...(counts.late > 0
    ? [{ label: 'Late', value: counts.late, color: 'hsl(var(--destructive))', route: moduleIdToPath('pulse'), destination: 'Pulse' }]
    : []),
  { label: 'Maintenance', value: counts.maintenance, color: 'hsl(var(--warning))', route: moduleIdToPath('fleet', { tab: 'maintenance' }), destination: 'Fleet maintenance' },
];

export const FleetStatusDonut = () => {
  const { vehicles, bookings } = useLocationFilteredFleet();
  const navigate = useNavigate();
  const [hoveredSegment, setHoveredSegment] = useState<string | null>(null);
  const isMobile = useIsMobile();

  const segments: DonutSegment[] = useMemo(
    () => fleetStatusSegments(fleetStatusCounts(vehicles, bookings, new Date())),
    [vehicles, bookings],
  );

  const total = segments.reduce((sum, seg) => sum + seg.value, 0);
  const size = isMobile ? 140 : 180;
  const strokeWidth = isMobile ? 20 : 24;
  const radius = (size - strokeWidth) / 2;
  const center = size / 2;

  const polarToCartesian = (cx: number, cy: number, r: number, angle: number) => {
    const rad = (angle - 90) * Math.PI / 180;
    return {
      x: cx + r * Math.cos(rad),
      y: cy + r * Math.sin(rad)
    };
  };

  const getSegmentPath = (startAngle: number, endAngle: number) => {
    const start = polarToCartesian(center, center, radius, endAngle);
    const end = polarToCartesian(center, center, radius, startAngle);
    const largeArcFlag = endAngle - startAngle <= 180 ? 0 : 1;

    return [
      'M', start.x, start.y,
      'A', radius, radius, 0, largeArcFlag, 0, end.x, end.y
    ].join(' ');
  };

  let currentAngle = 0;
  const segmentPaths = segments.map((segment) => {
    // A full circle cannot be drawn as one arc (start and end coincide), so a lone segment stops just short.
    const segmentAngle = total > 0 ? Math.min((segment.value / total) * 360, 359.99) : 0;
    const startAngle = currentAngle;
    const endAngle = currentAngle + segmentAngle;
    currentAngle += segmentAngle;

    return {
      ...segment,
      path: getSegmentPath(startAngle, endAngle),
    };
  });

  const handleSegmentClick = (route: string) => {
    navigate(route);
  };

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="relative">
        {/* Drawn upright (0° at the top comes from polarToCartesian); the legend below is the accessible version. */}
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          aria-hidden="true"
        >
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke="hsl(var(--muted))"
            strokeWidth={strokeWidth}
          />

          {segmentPaths.filter((segment) => segment.value > 0).map((segment) => (
            <path
              key={segment.label}
              d={segment.path}
              fill="none"
              stroke={segment.color}
              strokeWidth={hoveredSegment === segment.label ? strokeWidth + 4 : strokeWidth}
              strokeLinecap="butt"
              onMouseEnter={() => setHoveredSegment(segment.label)}
              onMouseLeave={() => setHoveredSegment(null)}
              onClick={() => handleSegmentClick(segment.route)}
              className="cursor-pointer transition-[stroke-width] duration-150"
            />
          ))}
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <span className="text-3xl font-semibold tabular-nums text-foreground">{total}</span>
          <span className="text-xs text-muted-foreground font-medium">Total vehicles</span>
        </div>
      </div>

      {/* Legend: each entry is a button to the list behind the number */}
      <div className="flex flex-wrap justify-center gap-x-2 gap-y-1">
        {segmentPaths.map((segment) => (
          <button
            key={segment.label}
            type="button"
            onClick={() => handleSegmentClick(segment.route)}
            aria-label={`${segment.value} ${segment.label}. Open ${segment.destination}`}
            className={`flex items-center gap-2 px-3 min-h-10 rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              hoveredSegment === segment.label ? 'bg-muted' : 'hover:bg-muted/60'
            }`}
            onMouseEnter={() => setHoveredSegment(segment.label)}
            onMouseLeave={() => setHoveredSegment(null)}
          >
            <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: segment.color }} aria-hidden="true" />
            <span className="text-sm font-medium tabular-nums text-foreground">{segment.value}</span>
            <span className="text-xs text-muted-foreground">{segment.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
};
