import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { ChevronDown, TrendingUp, TrendingDown, Minus, X } from "lucide-react";

interface DriverTrendProps {
  driverName: string;
  currentScore: number;
  vehicle: string;
  status: 'excellent' | 'good' | 'needs-improvement';
}

// Generate mock historical data for a driver
const generateTrendData = (baseScore: number, trend: 'improving' | 'declining' | 'stable') => {
  const data = [];
  const periods = ['7 days ago', '6 days ago', '5 days ago', '4 days ago', '3 days ago', '2 days ago', 'Yesterday', 'Today'];
  
  for (let i = 0; i < 8; i++) {
    let score = baseScore;
    if (trend === 'improving') {
      score = baseScore - 8 + (i * 2) + (Math.random() * 4 - 2);
    } else if (trend === 'declining') {
      score = baseScore + 8 - (i * 2) + (Math.random() * 4 - 2);
    } else {
      score = baseScore + (Math.random() * 6 - 3);
    }
    
    data.push({
      period: periods[i],
      score: Math.max(0, Math.min(100, Math.round(score))),
    });
  }
  
  return data;
};

export const DriverPerformanceTrend = ({ driverName, currentScore, vehicle, status }: DriverTrendProps) => {
  const [timeRange, setTimeRange] = useState<'7' | '30' | '90'>('7');
  const [expanded, setExpanded] = useState(false);
  
  // Determine trend based on status
  const trend = status === 'excellent' ? 'improving' : 
                status === 'needs-improvement' ? 'declining' : 'stable';
  
  const trendData = generateTrendData(currentScore, trend);
  
  // Calculate trend direction
  const firstScore = trendData[0].score;
  const lastScore = trendData[trendData.length - 1].score;
  const scoreDiff = lastScore - firstScore;
  const trendDirection = scoreDiff > 3 ? 'up' : scoreDiff < -3 ? 'down' : 'stable';

  // One series: Gulf Blue. Whether it is going up or down is said by the badge, not by the line colour.
  const seriesColor = 'hsl(var(--chart-1))';

  const getTrendIcon = () => {
    if (trendDirection === 'up') return <TrendingUp className="h-4 w-4 text-success-text" aria-hidden="true" />;
    if (trendDirection === 'down') return <TrendingDown className="h-4 w-4 text-destructive-text" aria-hidden="true" />;
    return <Minus className="h-4 w-4 text-muted-foreground" aria-hidden="true" />;
  };

  if (!expanded) {
    return (
      <Button
        variant="ghost"
        size="sm"
        onClick={() => setExpanded(true)}
        aria-expanded={false}
        className="w-full min-h-10 justify-between text-xs text-muted-foreground hover:text-foreground"
      >
        <span>View performance trend</span>
        <ChevronDown className="h-4 w-4" aria-hidden="true" />
      </Button>
    );
  }

  return (
    <div
      className="mt-3 border-t border-border/60 pt-3"
      role="region"
      aria-label={`Performance history for ${driverName}`}
    >
      <div className="flex items-center justify-between mb-4">
        <div>
          <h4 className="text-sm font-semibold mb-1">Performance history</h4>
          <p className="text-xs text-muted-foreground">{driverName} · {vehicle}</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="gap-1">
            {getTrendIcon()}
            {trendDirection === 'up' ? 'Improving' : 
             trendDirection === 'down' ? 'Declining' : 'Stable'}
          </Badge>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setExpanded(false)}
            aria-label={`Hide performance history for ${driverName}`}
            className="h-10 w-10 p-0 sm:h-8 sm:w-8"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {/* Time Range Selector */}
      <div className="flex gap-2 mb-4">
        <Button
          variant={timeRange === '7' ? 'default' : 'outline'}
          size="sm"
          onClick={() => setTimeRange('7')}
          className="min-h-10 text-xs sm:min-h-9"
        >
          7 days
        </Button>
        <Button
          variant={timeRange === '30' ? 'default' : 'outline'}
          size="sm"
          onClick={() => setTimeRange('30')}
          className="min-h-10 text-xs sm:min-h-9"
          disabled
        >
          30 days
        </Button>
        <Button
          variant={timeRange === '90' ? 'default' : 'outline'}
          size="sm"
          onClick={() => setTimeRange('90')}
          className="min-h-10 text-xs sm:min-h-9"
          disabled
        >
          90 days
        </Button>
      </div>

      <div role="img" className="tabular-nums" aria-label={`Line chart showing ${driverName}'s performance trend over the last 7 days`}>
        <ResponsiveContainer width="100%" height={200}>
          <LineChart data={trendData}>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
          <XAxis 
            dataKey="period" 
            stroke="hsl(var(--muted-foreground))"
            tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 12 }}
            angle={-45}
            textAnchor="end"
            height={60}
          />
          <YAxis 
            domain={[0, 100]}
            stroke="hsl(var(--muted-foreground))"
            tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 12 }}
            label={{ value: 'Score', angle: -90, position: 'insideLeft', fontSize: 12, fill: 'hsl(var(--muted-foreground))' }}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: 'hsl(var(--card))',
              border: '1px solid hsl(var(--border))',
              borderRadius: '8px',
              fontSize: '12px',
              fontVariantNumeric: 'tabular-nums'
            }}
            formatter={(value: number) => [`${value}%`, 'Score']}
          />
          <Line 
            type="monotone" 
            dataKey="score" 
            stroke={seriesColor}
            strokeWidth={2}
            dot={{ fill: seriesColor, r: 3, strokeWidth: 2, stroke: 'hsl(var(--card))' }}
            activeDot={{ r: 5, stroke: seriesColor, strokeWidth: 2 }}
            isAnimationActive={false}
          />
        </LineChart>
        </ResponsiveContainer>
      </div>

      <div className="mt-3 p-2 bg-muted/50 rounded text-xs text-muted-foreground">
        {trendDirection === 'up' && (
          <p>Performance improving. {driverName} is showing consistent progress.</p>
        )}
        {trendDirection === 'down' && (
          <p>Performance declining. Consider additional driver training or review.</p>
        )}
        {trendDirection === 'stable' && (
          <p>Performance stable. {driverName} maintains consistent driving quality.</p>
        )}
      </div>
    </div>
  );
};
