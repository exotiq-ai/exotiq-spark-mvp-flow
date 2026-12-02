import { useMemo } from "react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from "recharts";
import { Shield, FileText, CheckCircle, AlertTriangle, Upload } from "lucide-react";
import { motion } from "framer-motion";
import { useChartHeight, getMobileLegendProps } from "@/components/ui/adaptive-chart";
import { complianceSummary, type ComplianceCategoryKey } from "@/lib/vaultCompliance";
import { useIsMobile } from "@/hooks/use-mobile";
import { useLocationFilteredFleet } from "@/hooks/useLocationFilteredFleet";
import { Button } from "@/components/ui/button";

const CATEGORY_ICONS: Record<ComplianceCategoryKey, React.ComponentType<{ className?: string }>> = {
  insurance: Shield,
  registration: FileText,
  inspection: CheckCircle,
  license: AlertTriangle,
};

const STATUS_CHIP: Record<'good' | 'warning' | 'critical', { label: string; className: string }> = {
  good: { label: 'Good', className: 'bg-success/15 text-success' },
  warning: { label: 'Needs attention', className: 'bg-warning/15 text-warning-tinted' },
  critical: { label: 'Critical', className: 'bg-destructive/15 text-destructive' },
};

interface ComplianceStackedBarProps {
  /** Opens the upload dialog from the empty state. */
  onUpload?: () => void;
}

/**
 * The one compliance block of Vault → Documents: headline score, chart and category tiles all read
 * complianceSummary() (src/lib/vaultCompliance.ts), so they cannot show two different percentages.
 */
export const ComplianceStackedBar = ({ onUpload }: ComplianceStackedBarProps = {}) => {
  const isMobile = useIsMobile();
  const chartHeight = useChartHeight(200, 260, 300);
  const legendProps = getMobileLegendProps(isMobile);
  const { documents } = useLocationFilteredFleet();

  const summary = useMemo(() => complianceSummary(documents), [documents]);
  const complianceData = summary.categories.map((c) => ({
    category: c.label,
    compliant: c.compliant,
    expiringSoon: c.expiringSoon,
    expired: c.expired,
  }));
  const totalItems = summary.total;
  const compliancePercentage = summary.percentage;

  const CustomTooltip = ({
    active,
    payload,
    label,
  }: {
    active?: boolean;
    payload?: Array<{ value?: number }>;
    label?: string;
  }) => {
    if (active && payload && payload.length) {
      const total = payload.reduce((sum, entry) => sum + Number(entry.value || 0), 0);
      
      return (
        <motion.div 
          className="bg-card border border-border rounded-xl p-4 shadow-lg"
          initial={{ opacity: 0, scale: 0.9, y: -10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.2 }}
        >
          <p className="font-semibold mb-2">{label}</p>
          <div className="space-y-1.5 text-sm">
            <div className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-success" />
                Compliant:
              </span>
              <span className="font-semibold">{payload[0]?.value || 0}</span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-warning" />
                Expiring within 30 days:
              </span>
              <span className="font-semibold">{payload[1]?.value || 0}</span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-destructive" />
                Expired:
              </span>
              <span className="font-semibold">{payload[2]?.value || 0}</span>
            </div>
            <div className="flex items-center justify-between gap-4 pt-2 border-t border-border">
              <span className="text-muted-foreground">Total:</span>
              <span className="font-semibold">{total}</span>
            </div>
          </div>
        </motion.div>
      );
    }
    return null;
  };

  // Empty state when no documents
  if (totalItems === 0) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
      >
        <Card 
          className="p-4 sm:p-6 border-2 border-dashed border-border"
          role="region"
          aria-label="Compliance overview"
        >
          <div className="flex flex-col items-center justify-center py-8 text-center">
            <div className="p-4 rounded-full bg-muted/50 mb-4">
              <Shield className="w-10 h-10 text-muted-foreground" aria-hidden="true" />
            </div>
            <h2 className="text-lg font-semibold mb-2">No compliance documents yet</h2>
            <p className="text-sm text-muted-foreground max-w-md mb-4">
              Upload insurance, registration, inspection, and license documents to track compliance across your fleet.
            </p>
            {onUpload && (
              <Button onClick={onUpload}>
                <Upload className="w-4 h-4 mr-2" aria-hidden="true" />
                Upload Document
              </Button>
            )}
          </div>
        </Card>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
    >
      <Card 
        className="p-4 sm:p-6 border-2 border-border shadow-sm"
        role="region"
        aria-label="Compliance overview"
      >
        <motion.div 
          className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 mb-4"
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.4, delay: 0.1 }}
        >
          <div>
            <h2 className="text-lg sm:text-xl font-semibold mb-1">Compliance Overview</h2>
            <p className="text-sm text-muted-foreground">
              <span className="font-semibold text-foreground tabular-nums">{compliancePercentage}% compliant</span>
              {' · '}
              {summary.compliant} of {totalItems} documents
              {summary.expired > 0 && (
                <span className="text-destructive"> · {summary.expired} expired</span>
              )}
              {summary.expiringSoon > 0 && (
                <span className="text-warning-tinted"> · {summary.expiringSoon} expiring within 30 days</span>
              )}
            </p>
          </div>
          {summary.status !== 'empty' && (
            <Badge className={`self-start whitespace-nowrap text-xs ${STATUS_CHIP[summary.status].className}`}>
              {STATUS_CHIP[summary.status].label}
            </Badge>
          )}
        </motion.div>

        <motion.div 
          role="img" 
          aria-label={`Stacked bar chart of document status by category: ${summary.categories
            .map((c) => `${c.label} ${c.compliant} compliant, ${c.expiringSoon} expiring, ${c.expired} expired`)
            .join('; ')}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.6, delay: 0.2 }}
        >
          <ResponsiveContainer width="100%" height={chartHeight}>
            <BarChart data={complianceData} layout="vertical">
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.5} />
              {/* Document counts are whole numbers: no 0.75 / 1.5 ticks. */}
              <XAxis 
                type="number" 
                allowDecimals={false}
                stroke="hsl(var(--muted-foreground))"
                tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 12 }}
                tickLine={false}
              />
              <YAxis 
                dataKey="category" 
                type="category"
                stroke="hsl(var(--muted-foreground))"
                tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 12 }}
                width={isMobile ? 84 : 90}
              />
              <Tooltip content={<CustomTooltip />} cursor={{ fill: 'hsl(var(--muted) / 0.3)' }} />
              <Legend 
                {...legendProps}
                formatter={(value) => {
                  const labels: { [key: string]: string } = {
                    compliant: 'Compliant',
                    expiringSoon: 'Expiring',
                    expired: 'Expired'
                  };
                  return labels[value] || value;
                }}
              />
              <Bar 
                dataKey="compliant" 
                stackId="a" 
                fill="hsl(var(--success))" 
                radius={[0, 0, 0, 0]}
                animationDuration={1200}
                animationEasing="ease-out"
              />
              <Bar 
                dataKey="expiringSoon" 
                stackId="a" 
                fill="hsl(var(--warning))"
                animationDuration={1200}
                animationEasing="ease-out"
              />
              <Bar 
                dataKey="expired" 
                stackId="a" 
                fill="hsl(var(--destructive))" 
                radius={[0, 4, 4, 0]}
                animationDuration={1200}
                animationEasing="ease-out"
              />
            </BarChart>
          </ResponsiveContainer>
        </motion.div>

        {/* Category tiles: the same figures as the bars above, at every width */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 sm:gap-3 mt-4 sm:mt-6">
          {summary.categories.map((category) => {
            const CategoryIcon = CATEGORY_ICONS[category.key];
            return (
              <div key={category.key} className="p-3 sm:p-4 rounded-lg border border-border">
                <CategoryIcon className={`h-5 w-5 mb-2 ${
                  category.total === 0 ? 'text-muted-foreground' :
                  category.status === 'compliant' ? 'text-success' :
                  category.status === 'warning' ? 'text-warning' : 'text-destructive'
                }`} aria-hidden="true" />
                <div className="font-semibold text-sm mb-1">{category.label}</div>
                <div className="text-xl sm:text-2xl font-bold mb-1 tabular-nums">
                  {category.total > 0 ? `${category.percentage}%` : '—'}
                </div>
                <div className="text-xs text-muted-foreground">
                  {category.total > 0 ? `${category.compliant} of ${category.total} compliant` : 'No documents'}
                </div>
                {category.expired > 0 && (
                  <div className="text-xs text-destructive mt-0.5">{category.expired} expired</div>
                )}
                {category.expiringSoon > 0 && (
                  <div className="text-xs text-warning-tinted mt-0.5">{category.expiringSoon} expiring</div>
                )}
              </div>
            );
          })}
        </div>

        {/* Action summary */}
        <motion.div 
          className="mt-4 p-2 sm:p-3 bg-muted/30 rounded-lg text-xs text-muted-foreground"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.8 }}
        >
          {(() => {
            const needsAttention = summary.expiringSoon + summary.expired;
            if (needsAttention === 0) {
              return <><strong className="text-foreground">All clear!</strong> No documents need immediate attention.</>;
            }
            return <><strong className="text-foreground">Action:</strong> {needsAttention} document{needsAttention !== 1 ? 's' : ''} need attention.</>;
          })()}
        </motion.div>
      </Card>
    </motion.div>
  );
};
