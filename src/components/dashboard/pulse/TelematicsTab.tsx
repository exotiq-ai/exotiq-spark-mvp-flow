import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { DriverPerformanceTrend } from "@/components/charts/DriverPerformanceTrend";
import { useTeam } from "@/contexts/TeamContext";
import { isDemoTeam } from "@/lib/pulseTabs";
import { Plug, Info } from "lucide-react";

// Demo data for showcase purposes
const drivers = [
  {
    id: '1',
    name: 'Priya Sharma',
    vehicle: 'Ferrari SF90 Stradale',
    score: 98,
    status: 'excellent' as const,
    smoothDriving: 'Exceptional',
    safety: 99
  },
  {
    id: '2',
    name: 'Elena Rodriguez',
    vehicle: 'Porsche 911 Turbo S',
    score: 94,
    status: 'excellent' as const,
    smoothDriving: 'Excellent',
    safety: 96
  },
  {
    id: '3',
    name: 'Marcus Chen',
    vehicle: 'Lamborghini Huracán',
    score: 86,
    status: 'excellent' as const,
    smoothDriving: 'Excellent',
    safety: 89
  },
  {
    id: '4',
    name: 'James Wilson',
    vehicle: 'McLaren 720S',
    score: 81,
    status: 'excellent' as const,
    smoothDriving: 'Good',
    safety: 84
  },
  {
    id: '5',
    name: 'Aisha Thompson',
    vehicle: 'Bentley Continental GT',
    score: 92,
    status: 'excellent' as const,
    smoothDriving: 'Excellent',
    safety: 95
  },
  {
    id: '6',
    name: 'David Park',
    vehicle: 'Aston Martin DB12',
    score: 72,
    status: 'needs-improvement' as const,
    smoothDriving: 'Fair',
    safety: 78
  }
];

// A score is coloured only when it is the message: below 80 is a warning, below 60 is a problem.
const getScoreColor = (score: number) => {
  if (score >= 80) return { text: 'text-foreground', bg: 'bg-primary' };
  if (score >= 60) return { text: 'text-warning-text', bg: 'bg-warning' };
  return { text: 'text-destructive-text', bg: 'bg-destructive' };
};

export const TelematicsTab = () => {
  // Sample drivers are for a demo team only (teams.is_demo_account, the flag the Pulse tab bar hides this tab
  // by). This used to read DemoContext, whose isDemo is always true, so every team was shown these drivers.
  const { currentTeam } = useTeam();
  if (!isDemoTeam(currentTeam)) return null;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold">Driver performance</h2>
          <p className="text-sm text-muted-foreground">Sample telematics data</p>
        </div>
        <Badge variant="outline" className="text-xs text-muted-foreground border-muted-foreground/30">
          <Plug className="w-3 h-3 mr-1" aria-hidden="true" />
          Demo Data
        </Badge>
      </div>

      {/* Driver cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {drivers.map((driver) => {
          const colors = getScoreColor(driver.score);
          
          return (
            <Card
              key={driver.id}
              variant="flat"
              className="p-4"
            >
              <div className="flex items-center justify-between gap-3 mb-3">
                <div className="min-w-0">
                  <h3 className="font-medium text-sm truncate">{driver.name}</h3>
                  <p className="text-xs text-muted-foreground truncate">{driver.vehicle}</p>
                </div>
                <div className={`text-xl font-semibold tabular-nums ${colors.text}`}>
                  {driver.score}%
                </div>
              </div>
              
              {/* Progress bar */}
              <div className="h-1.5 bg-muted rounded-full overflow-hidden mb-2">
                <div 
                  className={`h-full ${colors.bg}`} 
                  style={{ width: `${driver.score}%` }}
                />
              </div>
              
              {/* Stats */}
              <div className="flex justify-between text-xs mb-3">
                <span className="text-muted-foreground">
                  Driving: <span className="font-medium text-foreground">{driver.smoothDriving}</span>
                </span>
                <span className="text-muted-foreground">
                  Safety: <span className="font-medium text-foreground tabular-nums">{driver.safety}/100</span>
                </span>
              </div>
              
              {/* Mini trend chart */}
              <DriverPerformanceTrend
                driverName={driver.name}
                currentScore={driver.score}
                vehicle={driver.vehicle}
                status={driver.status}
              />
            </Card>
          );
        })}
      </div>

      {/* CTA */}
      <Card variant="flat" className="p-4 bg-muted/30">
        <p className="flex items-start justify-center gap-2 text-sm text-muted-foreground">
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>This is demo data. Connect your telematics provider for live tracking and driver behavior monitoring.</span>
        </p>
      </Card>
    </div>
  );
};
