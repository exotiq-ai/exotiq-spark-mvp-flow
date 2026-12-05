import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Download, FileSpreadsheet, FileText, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { format, parseISO } from "date-fns";
import { useTeam } from "@/contexts/TeamContext";
import { useMoney } from "@/hooks/useMoney";
import { describeError } from "@/lib/describeError";
import { describeFunctionError } from "@/lib/functionError";
import { fetchAllPages } from "@/lib/fetchAllPages";
import {
  bookingOf,
  exportRange,
  notCountedLabel,
  operatorRows,
  paymentMethodLabel,
  paymentStatusLabel,
  paymentTypeLabel,
  rentalIncome,
  totalRentalIncome,
  vehicleOf,
  type ExportPayment,
} from "../../../supabase/functions/_shared/paymentExport.ts";

/** The browser's time zone, so the export files date each payment by the operator's day. */
const localTimeZone = (): string | undefined => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
};

interface PaymentExportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export const PaymentExportDialog = ({
  open,
  onOpenChange,
}: PaymentExportDialogProps) => {
  const [format_, setFormat] = useState<"csv" | "quickbooks" | "pdf">("csv");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [loading, setLoading] = useState(false);
  const { currentTeam } = useTeam();
  const { money } = useMoney();

  const handleExport = async () => {
    // Whole days in local time: To runs to the end of its day (a bare day was that day's midnight).
    const range = exportRange(startDate, endDate);
    if (range.error) {
      toast.error(range.error);
      return;
    }
    const teamId = currentTeam?.id;
    if (!teamId) {
      toast.error("Choose a team to export its payments.");
      return;
    }
    setLoading(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        toast.error("Please log in to export");
        return;
      }

      if (format_ === "pdf") {
        // For PDF, we'll generate client-side
        await generatePDF(teamId, range);
      } else {
        // For CSV and QuickBooks, use the edge function
        const { data, error } = await supabase.functions.invoke("export-payments", {
          body: {
            format: format_,
            team_id: teamId,
            start_date: range.start_date,
            end_date: range.end_date,
            time_zone: localTimeZone(),
          },
        });

        if (error) throw new Error(await describeFunctionError(error, "Could not export payments."));

        // Create blob and download
        const blob = new Blob([data], { 
          type: format_ === "csv" ? "text/csv" : "text/plain" 
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `payments-${format_}-${format(new Date(), "yyyy-MM-dd")}.${format_ === "csv" ? "csv" : "iif"}`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);

        toast.success(`${format_.toUpperCase()} export downloaded successfully`);
      }

      onOpenChange(false);
    } catch (error) {
      console.error("Export error:", error);
      toast.error(describeError(error, "Could not export payments."));
    } finally {
      setLoading(false);
    }
  };

  const generatePDF = async (teamId: string, range: { start_date?: string; end_date?: string }) => {
    // The team's payments (as the rest of Vault reads them; the payments table's own rules still apply), every
    // page of them: Supabase returns at most 1,000 rows a request.
    const { data: paymentRows, error } = await fetchAllPages<ExportPayment>((from, to) => {
      let query = supabase
        .from("payments")
        .select(`
          id,
          amount,
          payment_type,
          payment_method,
          payment_status,
          refund_amount,
          notes,
          created_at,
          bookings (
            customer_name,
            customer_email,
            vehicles (name, make, model)
          )
        `)
        .eq("team_id", teamId);
      if (range.start_date) query = query.gte("created_at", range.start_date);
      if (range.end_date) query = query.lte("created_at", range.end_date);
      return query
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to) as unknown as PromiseLike<{ data: ExportPayment[] | null; error: unknown }>;
    });
    if (error) throw error;
    // The operator's own payments only: the Exotiq charge of marketplace bookings is Exotiq's revenue.
    const payments = operatorRows(paymentRows);
    const moneyCell = (value: number | string | null | undefined) => money(value, { decimals: 2 });
    const dayOf = (day: string) => format(parseISO(day), "MMM d, yyyy");

    // HTML-escape all interpolated values to prevent stored XSS in the print window
    const escapeHtml = (value: unknown): string =>
      String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");

    // Allowlist status -> CSS class to prevent class-name injection
    const STATUS_CLASS: Record<string, string> = {
      completed: "status-completed",
      paid: "status-completed",
      succeeded: "status-completed",
      captured: "status-completed",
      pending: "status-pending",
      failed: "status-failed",
    };
    const statusClass = (status?: string | null) =>
      STATUS_CLASS[(status || "").toLowerCase()] || "";

    // Generate HTML for PDF
    const htmlContent = `
      <!DOCTYPE html>
      <html>
        <head>
          <style>
            body { font-family: Arial, sans-serif; padding: 40px; }
            h1 { color: #1a1a2e; border-bottom: 2px solid #e94560; padding-bottom: 10px; }
            table { width: 100%; border-collapse: collapse; margin-top: 20px; }
            th, td { border: 1px solid #ddd; padding: 12px; text-align: left; }
            th { background-color: #1a1a2e; color: white; }
            tr:nth-child(even) { background-color: #f9f9f9; }
            .total { font-weight: bold; font-size: 18px; margin-top: 20px; }
            .note { color: #555; font-size: 13px; }
            .not-counted { color: #777; }
            .status-completed { color: #10b981; }
            .status-pending { color: #f59e0b; }
            .status-failed { color: #ef4444; }
          </style>
        </head>
        <body>
          <h1>Payment report</h1>
          <p>Generated: ${escapeHtml(format(new Date(), "MMMM d, yyyy 'at' h:mm a"))}</p>
          ${startDate || endDate ? `<p>Period: ${escapeHtml(startDate ? dayOf(startDate) : "Start")} to ${escapeHtml(endDate ? dayOf(endDate) : "Present")}</p>` : ""}
          
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Customer</th>
                <th>Vehicle</th>
                <th>Type</th>
                <th>Method</th>
                <th>Amount</th>
                <th>Status</th>
                <th>Rental income</th>
              </tr>
            </thead>
            <tbody>
              ${payments.map(p => {
                const booking = bookingOf(p);
                const vehicle = vehicleOf(p) || "N/A";
                const income = rentalIncome(p);
                return `
                  <tr>
                    <td>${escapeHtml(p.created_at ? format(new Date(p.created_at), "MMM d, yyyy") : "N/A")}</td>
                    <td>${escapeHtml(booking?.customer_name || "Unknown")}</td>
                    <td>${escapeHtml(vehicle)}</td>
                    <td>${escapeHtml(paymentTypeLabel(p.payment_type))}</td>
                    <td>${escapeHtml(paymentMethodLabel(p.payment_method))}</td>
                    <td>${escapeHtml(moneyCell(p.amount))}</td>
                    <td class="${statusClass(p.payment_status)}">${escapeHtml(paymentStatusLabel(p.payment_status))}</td>
                    ${income.counted
                      ? `<td>${escapeHtml(moneyCell(income.income))}</td>`
                      : `<td class="not-counted">${escapeHtml(notCountedLabel(income))}</td>`}
                  </tr>
                `;
              }).join("")}
            </tbody>
          </table>
          
          <p class="total">
            Rental income received: ${escapeHtml(moneyCell(totalRentalIncome(payments)))}
          </p>
          <p class="note">
            The same rental income as the QuickBooks export: payments received, less refunds. Security deposits,
            refunds and payments not yet received are listed but not counted. Exotiq's own charges on marketplace
            bookings are Exotiq's revenue and are not listed.
          </p>
        </body>
      </html>
    `;

    // Open in new window for printing
    const printWindow = window.open("", "_blank");
    if (printWindow) {
      printWindow.document.write(htmlContent);
      printWindow.document.close();
      printWindow.print();
    }

    toast.success("PDF generated - use browser print to save");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Download className="h-5 w-5" />
            Export payments
          </DialogTitle>
          <DialogDescription>
            Download your payment history in your preferred format
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6 py-4">
          <div className="space-y-3">
            <Label id="payment-export-format-label">Export format</Label>
            <RadioGroup
              aria-labelledby="payment-export-format-label"
              value={format_}
              onValueChange={(value) => setFormat(value as typeof format_)}
              className="space-y-2"
            >
              <div className="flex items-center space-x-3 p-3 border rounded-lg hover:bg-muted/50 transition-colors">
                <RadioGroupItem value="csv" id="csv" />
                <Label htmlFor="csv" className="flex items-center gap-2 cursor-pointer flex-1">
                  <FileSpreadsheet className="h-5 w-5 text-muted-foreground" />
                  <div>
                    <p className="font-medium">CSV spreadsheet</p>
                    <p className="text-sm text-muted-foreground">Excel, Google Sheets compatible</p>
                  </div>
                </Label>
              </div>
              
              <div className="flex items-center space-x-3 p-3 border rounded-lg hover:bg-muted/50 transition-colors">
                <RadioGroupItem value="quickbooks" id="quickbooks" />
                <Label htmlFor="quickbooks" className="flex items-center gap-2 cursor-pointer flex-1">
                  <FileSpreadsheet className="h-5 w-5 text-muted-foreground" />
                  <div>
                    <p className="font-medium">QuickBooks (IIF)</p>
                    <p className="text-sm text-muted-foreground">Import directly to QuickBooks</p>
                  </div>
                </Label>
              </div>
              
              <div className="flex items-center space-x-3 p-3 border rounded-lg hover:bg-muted/50 transition-colors">
                <RadioGroupItem value="pdf" id="pdf" />
                <Label htmlFor="pdf" className="flex items-center gap-2 cursor-pointer flex-1">
                  <FileText className="h-5 w-5 text-muted-foreground" />
                  <div>
                    <p className="font-medium">PDF report</p>
                    <p className="text-sm text-muted-foreground">Printable payment report</p>
                  </div>
                </Label>
              </div>
            </RadioGroup>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="start-date">Start date (optional)</Label>
              <Input
                id="start-date"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="end-date">End date (optional)</Label>
              <Input
                id="end-date"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleExport} disabled={loading}>
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Exporting...
              </>
            ) : (
              <>
                <Download className="h-4 w-4 mr-2" />
                Export
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
