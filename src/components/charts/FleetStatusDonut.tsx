import { useEffect, useState, useMemo } from "react";
import { motion } from "framer-motion";
import { useLocationFilteredFleet } from "@/hooks/useLocationFilteredFleet";
import { useNavigate } from "react-router-dom";
import { useIsMobile } from "@/hooks/use-mobile";
import { fleetStatusCounts } from "@/lib/fleetMetrics";
import { moduleIdToPath } from "@/lib/moduleRoutes";

interface DonutSegment {
  label: string;
  value: number;
  color: string;
  colorVar: string;
  route: string;
  /** Where the legend button leads, for its accessible name. */
  destination: string;
}

export const FleetStatusDonut = () => {
  const { vehicles, bookings } = useLocationFilteredFleet();
  const navigate = useNavigate();
  const [animationProgress, setAnimationProgress] = useState(0);
  const [hoveredSegment, setHoveredSegment] = useState<string | null>(null);
  const isMobile = useIsMobile();

  const segments: DonutSegment[] = useMemo(() => {
    // The same split as the "Vehicles Out" tile and list (src/lib/fleetMetrics.ts), so the three agree.
    const counts = fleetStatusCounts(vehicles, bookings, new Date());

    // Destinations go through moduleIdToPath with params the module actually reads
    // ("/fleet?status=available" was a 404; MotorIQ has no maintenance view).
    return [
      { label: 'Available', value: counts.available, color: 'hsl(var(--success))', colorVar: '--success', route: moduleIdToPath('fleet'), destination: 'Fleet' },
      { label: 'On rent', value: counts.onRent, color: 'hsl(var(--primary))', colorVar: '--primary', route: moduleIdToPath('book'), destination: 'Bookings' },
      { label: 'Maintenance', value: counts.maintenance, color: 'hsl(var(--warning))', colorVar: '--warning', route: moduleIdToPath('fleet', { tab: 'maintenance' }), destination: 'Fleet maintenance' },
    ];
  }, [vehicles, bookings]);

  const total = segments.reduce((sum, seg) => sum + seg.value, 0);
  const size = isMobile ? 140 : 180;
  const strokeWidth = isMobile ? 20 : 24;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const center = size / 2;

  useEffect(() => {
    const timer = setTimeout(() => {
      setAnimationProgress(1);
    }, 100);
    return () => clearTimeout(timer);
  }, []);

  const getSegmentPath = (startAngle: number, endAngle: number) => {
    const start = polarToCartesian(center, center, radius, endAngle);
    const end = polarToCartesian(center, center, radius, startAngle);
    const largeArcFlag = endAngle - startAngle <= 180 ? 0 : 1;

    return [
      'M', start.x, start.y,
      'A', radius, radius, 0, largeArcFlag, 0, end.x, end.y
    ].join(' ');
  };

  const polarToCartesian = (cx: number, cy: number, r: number, angle: number) => {
    const rad = (angle - 90) * Math.PI / 180;
    return {
      x: cx + r * Math.cos(rad),
      y: cy + r * Math.sin(rad)
    };
  };

  let currentAngle = 0;
  const segmentPaths = segments.map((segment) => {
    const segmentAngle = total > 0 ? (segment.value / total) * 360 : 0;
    const startAngle = currentAngle;
    const endAngle = currentAngle + segmentAngle * animationProgress;
    currentAngle += segmentAngle;
    
    return {
      ...segment,
      path: getSegmentPath(startAngle, endAngle),
      startAngle,
      endAngle: startAngle + segmentAngle,
      percentage: total > 0 ? Math.round((segment.value / total) * 100) : 0
    };
  });

  const handleSegmentClick = (route: string) => {
    navigate(route);
  };

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="relative">
        <svg 
          width={size} 
          height={size} 
          viewBox={`0 0 ${size} ${size}`}
          className="transform -rotate-90"
          aria-hidden="true"
        >
          {/* Background circle */}
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke="hsl(var(--muted))"
            strokeWidth={strokeWidth}
            className="opacity-30"
          />
          
          {/* Animated segments */}
          {segmentPaths.map((segment, index) => (
            <motion.path
              key={segment.label}
              d={segment.path}
              fill="none"
              stroke={segment.color}
              strokeWidth={hoveredSegment === segment.label ? strokeWidth + 4 : strokeWidth}
              strokeLinecap="butt"
              initial={{ pathLength: 0, opacity: 0 }}
              animate={{ 
                pathLength: animationProgress, 
                opacity: 1,
                strokeWidth: hoveredSegment === segment.label ? strokeWidth + 4 : strokeWidth
              }}
              transition={{ 
                duration: 1.2,
                delay: index * 0.2,
                ease: [0.4, 0, 0.2, 1]
              }}
              onMouseEnter={() => setHoveredSegment(segment.label)}
              onMouseLeave={() => setHoveredSegment(null)}
              onClick={() => handleSegmentClick(segment.route)}
              className="cursor-pointer transition-all duration-200 drop-shadow-sm"
              style={{
                filter: hoveredSegment === segment.label 
                  ? `drop-shadow(0 0 8px ${segment.color})` 
                  : 'none'
              }}
            />
          ))}
        </svg>

        {/* Center content */}
        <motion.div 
          className="absolute inset-0 flex flex-col items-center justify-center"
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.8, duration: 0.4, ease: [0.4, 0, 0.2, 1] }}
        >
          <motion.span 
            className="text-3xl font-bold text-foreground"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 1, duration: 0.3 }}
          >
            {total}
          </motion.span>
          <span className="text-xs text-muted-foreground font-medium">
            Total Vehicles
          </span>
        </motion.div>
      </div>

      {/* Legend - clickable */}
      <div className="flex flex-wrap justify-center gap-x-4 gap-y-1">
        {segmentPaths.map((segment, index) => (
          <motion.button
            key={segment.label}
            type="button"
            onClick={() => handleSegmentClick(segment.route)}
            aria-label={`${segment.value} ${segment.label}. Open ${segment.destination}`}
            className={`flex items-center gap-2 px-3 min-h-10 rounded-full transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              hoveredSegment === segment.label 
                ? 'bg-muted scale-105' 
                : 'hover:bg-muted/50'
            }`}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 1 + index * 0.1, duration: 0.3 }}
            onMouseEnter={() => setHoveredSegment(segment.label)}
            onMouseLeave={() => setHoveredSegment(null)}
          >
            <motion.div 
              className="w-3 h-3 rounded-full"
              style={{ backgroundColor: segment.color }}
              animate={{
                scale: hoveredSegment === segment.label ? 1.2 : 1,
                boxShadow: hoveredSegment === segment.label 
                  ? `0 0 8px ${segment.color}` 
                  : 'none'
              }}
            />
            <span className="text-sm font-medium text-foreground">
              {segment.value}
            </span>
            <span className="text-xs text-muted-foreground">
              {segment.label}
            </span>
          </motion.button>
        ))}
      </div>
    </div>
  );
};
