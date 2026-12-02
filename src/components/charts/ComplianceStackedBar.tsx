import { useMemo } from "react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Shield, Upload } from "lucide-react";
import { complianceSummary, EXPIRING_SOON_DAYS } from "@/lib/vaultCompliance";
import { useLocationFilteredFleet } from "@/hooks/useLocationFilteredFleet";
import { Button } from "@/components/ui/button";

const STATUS_CHIP: Record<'good' | 'warning' | 'critical', { label: string; className: string }> = {
  good: { label: 'Good', className: 'bg-success/15 text-success-text' },
  warning: { label: 'Needs attention', className: 'bg-warning/15 text-warning-text' },
  critical: { label: 'Critical', className: 'bg-destructive/15 text-destructive-text' },
};

interface ComplianceStackedBarProps {
  /** Opens the upload dialog from the empty state. */
  onUpload?: () => void;
}

/**
 * The one compliance block of Vault → Documents: the headline score and one row per category all read
 * complianceSummary() (src/lib/vaultCompliance.ts), so they cannot show two different percentages.
 */
export const ComplianceStackedBar = ({ onUpload }: ComplianceStackedBarProps = {}) => {
  const { documents } = useLocationFilteredFleet();

  const summary = useMemo(() => complianceSummary(documents), [documents]);
  const totalItems = summary.total;
  const compliancePercentage = summary.percentage;

  // Empty state when no documents
  if (totalItems === 0) {
    return (
      <Card
        variant="flat"
        className="p-4 sm:p-6 border-dashed"
        role="region"
        aria-label="Compliance overview"
      >
        <div className="flex flex-col items-center justify-center py-8 text-center">
          <Shield className="w-10 h-10 text-muted-foreground mb-4" aria-hidden="true" />
          <h2 className="text-lg font-semibold mb-2">No compliance documents yet</h2>
          <p className="text-sm text-muted-foreground max-w-md mb-4">
            Upload insurance, registration, inspection, and license documents to track compliance across your fleet.
          </p>
          {onUpload && (
            <Button variant="outline" className="min-h-10" onClick={onUpload}>
              <Upload className="w-4 h-4 mr-2" aria-hidden="true" />
              Upload document
            </Button>
          )}
        </div>
      </Card>
    );
  }

  const needsAttention = summary.expiringSoon + summary.expired;

  return (
    <Card
      variant="flat"
      className="p-4 sm:p-6"
      role="region"
      aria-label="Compliance overview"
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 mb-4">
        <div>
          <h2 className="text-lg font-semibold mb-1">Compliance overview</h2>
          <p className="text-sm text-muted-foreground">
            <span className="font-semibold text-foreground tabular-nums">{compliancePercentage}% compliant</span>
            {' · '}
            {summary.compliant} of {totalItems} documents
            {summary.expired > 0 && (
              <span className="text-destructive-text"> · {summary.expired} expired</span>
            )}
            {summary.expiringSoon > 0 && (
              <span className="text-warning-text"> · {summary.expiringSoon} expiring within {EXPIRING_SOON_DAYS} days</span>
            )}
            {needsAttention === 0 && ' · nothing needs attention'}
          </p>
        </div>
        {summary.status !== 'empty' && (
          <Badge className={`self-start whitespace-nowrap text-xs ${STATUS_CHIP[summary.status].className}`}>
            {STATUS_CHIP[summary.status].label}
          </Badge>
        )}
      </div>

      {/* One representation per category: a row with its score, a slim stacked bar and what needs doing.
          (It used to be drawn twice, as a chart and again as four percentage tiles.) The three segments are
          states, so they take the three state colours and nothing else. */}
      <ul className="divide-y divide-border/60 border-t border-border/60" aria-label="Compliance by category">
        {summary.categories.map((c) => {
          const share = (n: number) => (c.total > 0 ? `${(n / c.total) * 100}%` : "0%");
          return (
            <li
              key={c.key}
              data-testid={`compliance-${c.key}`}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 py-3 sm:grid-cols-[9rem_minmax(0,1fr)_auto]"
            >
              <span className="text-sm font-medium">{c.label}</span>
              <span className="text-right text-sm tabular-nums sm:order-3 sm:min-w-[9rem]">
                {c.total > 0 ? (
                  <>
                    <span className="font-semibold">{c.percentage}%</span>
                    <span className="text-muted-foreground"> · {c.compliant} of {c.total}</span>
                  </>
                ) : (
                  <span className="text-muted-foreground">No documents</span>
                )}
              </span>
              <div
                role="img"
                aria-label={
                  c.total > 0
                    ? `${c.label}: ${c.compliant} compliant, ${c.expiringSoon} expiring within ${EXPIRING_SOON_DAYS} days, ${c.expired} expired`
                    : `${c.label}: no documents`
                }
                className="col-span-2 flex h-2 overflow-hidden rounded-full bg-muted sm:order-2 sm:col-span-1"
              >
                <span className="h-full bg-success" style={{ width: share(c.compliant) }} />
                <span className="h-full bg-warning" style={{ width: share(c.expiringSoon) }} />
                <span className="h-full bg-destructive" style={{ width: share(c.expired) }} />
              </div>
              {(c.expired > 0 || c.expiringSoon > 0) && (
                <p className="col-span-2 flex flex-wrap gap-x-3 text-xs tabular-nums sm:order-4 sm:col-span-3">
                  {c.expired > 0 && <span className="text-destructive-text">{c.expired} expired</span>}
                  {c.expiringSoon > 0 && <span className="text-warning-text">{c.expiringSoon} expiring</span>}
                </p>
              )}
            </li>
          );
        })}
      </ul>

      {/* Legend: 12 px muted words beside a coloured swatch. Only the swatch carries the colour. */}
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Legend">
        {[
          ["bg-success", "Compliant"],
          ["bg-warning", `Expiring within ${EXPIRING_SOON_DAYS} days`],
          ["bg-destructive", "Expired"],
        ].map(([swatch, label]) => (
          <li key={label} className="inline-flex items-center gap-1.5">
            <span className={`h-2 w-2 rounded-full ${swatch}`} aria-hidden="true" />
            {label}
          </li>
        ))}
      </ul>
    </Card>
  );
};
