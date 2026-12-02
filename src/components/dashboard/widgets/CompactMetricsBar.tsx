import { Calendar, Car, BarChart3 } from "lucide-react";
import { cn, formatCurrency } from "@/lib/utils";

interface CompactMetricsBarProps {
  activeBookings: number;
  utilization: number;
  averageRate: number;
  onNavigate: (moduleId: string) => void;
}

export const CompactMetricsBar = ({
  activeBookings,
  utilization,
  averageRate,
  onNavigate,
}: CompactMetricsBarProps) => {
  const metrics = [
    {
      id: "book",
      label: "Active",
      value: activeBookings,
      icon: Calendar,
      color: "text-muted-foreground",
      borderColor: "hover:border-foreground/25",
      bgColor: "hover:bg-muted",
    },
    {
      id: "pulse",
      label: "Utilization",
      value: `${utilization}%`,
      icon: Car,
      color: "text-muted-foreground",
      borderColor: "hover:border-foreground/25",
      bgColor: "hover:bg-muted",
    },
    {
      id: "motoriq",
      label: "Avg Rate",
      value: formatCurrency(averageRate),
      icon: BarChart3,
      color: "text-muted-foreground",
      borderColor: "hover:border-foreground/25",
      bgColor: "hover:bg-muted",
    },
  ];

  return (
    <div className="flex items-center gap-2 sm:gap-3 overflow-x-auto pb-1 scrollbar-hide">
      {metrics.map((metric) => (
        <button
          key={metric.id}
          type="button"
          onClick={() => onNavigate(metric.id)}
          className={cn(
            "flex items-center gap-2 px-3 sm:px-4 py-2 sm:py-2.5",
            "rounded-full border border-border bg-card",
            "transition-colors duration-200",
            "flex-shrink-0 touch-target",
            metric.borderColor,
            metric.bgColor
          )}
          title={`Click to view ${metric.label} details`}
        >
          <metric.icon className={cn("h-4 w-4", metric.color)} />
          <span className="font-bold text-sm sm:text-base tabular-nums text-foreground">
            {metric.value}
          </span>
          <span className="text-xs sm:text-sm text-muted-foreground hidden sm:inline">
            {metric.label}
          </span>
        </button>
      ))}
    </div>
  );
};
