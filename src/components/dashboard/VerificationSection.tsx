import { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Progress } from "@/components/ui/progress";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  ShieldCheck,
  IdCard,
  FileCheck,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Clock,
  Search,
  Upload,
  Eye,
  RefreshCw,
  Users,
  ShieldQuestion,
  Copy,
  Mail,
  ExternalLink,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useLocationFilteredFleet } from "@/hooks/useLocationFilteredFleet";
import { toast } from "sonner";
import { format, differenceInDays } from "date-fns";
import { InsuranceUploadDialog } from "@/components/dialogs/InsuranceUploadDialog";
import { verificationRows, type VerificationFilter } from "@/lib/vaultVerification";
import { cn } from "@/lib/utils";

interface CustomerVerification {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  drivers_license: string | null;
  license_expiry: string | null;
  insurance_provider: string | null;
  insurance_policy: string | null;
  insurance_expiry: string | null;
  id_verified: boolean;
  id_document_url: string | null;
  id_verified_at: string | null;
  insurance_verified: boolean;
  insurance_document_url: string | null;
  insurance_verified_at: string | null;
  total_bookings: number | null;
  identity_status: string | null;
  identity_session_id: string | null;
}

type IdentityStatus =
  | "created"
  | "processing"
  | "verified"
  | "requires_input"
  | "manual_review"
  | "canceled"
  | "redacted";

export const VerificationSection = () => {
  const { customers, loading: fleetLoading, refreshCustomers } = useLocationFilteredFleet();
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  // The list opens on the customers who need action, a page at a time: rendering every customer at once
  // made a 27,000 px page on a phone with the few actionable rows lost in it.
  const [listFilter, setListFilter] = useState<VerificationFilter>("needs_action");
  const [pagesShown, setPagesShown] = useState(1);
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerVerification | null>(null);
  const [insuranceUploadOpen, setInsuranceUploadOpen] = useState(false);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [linkDialog, setLinkDialog] = useState<{
    customer: CustomerVerification;
    url: string;
  } | null>(null);


  useEffect(() => {
    if (!fleetLoading) {
      setLoading(false);
    }
  }, [fleetLoading]);

  const customerList = customers as unknown as CustomerVerification[];

  // Deep-link support: notifications route here with ?customerId=... to
  // pre-filter to a specific customer (e.g. from an identity_manual_review
  // notification). Seed the search box with that customer's name.
  const [searchParams, setSearchParams] = useSearchParams();
  useEffect(() => {
    const cid = searchParams.get("customerId");
    if (!cid || fleetLoading) return;
    const match = customerList.find((c) => c.id === cid);
    if (match?.full_name) {
      setSearchQuery(match.full_name);
      // The linked customer may already be fully verified: do not hide them behind the default filter.
      setListFilter("all");
    }
    // Clear the param so refreshes don't re-filter.
    const next = new URLSearchParams(searchParams);
    next.delete("customerId");
    setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fleetLoading, customerList.length]);

  // Calculate verification stats
  const isIdVerified = (c: CustomerVerification) => c.identity_status === "verified";
  const verifiedCount = customerList.filter(c => isIdVerified(c) && c.insurance_verified).length;
  const partialCount = customerList.filter(c => isIdVerified(c) !== c.insurance_verified).length;
  const unverifiedCount = customerList.filter(c => !isIdVerified(c) && !c.insurance_verified).length;
  const expiringCount = customerList.filter(c => {
    if (!c.license_expiry && !c.insurance_expiry) return false;
    const licenseExpiring = c.license_expiry && differenceInDays(new Date(c.license_expiry), new Date()) <= 30;
    const insuranceExpiring = c.insurance_expiry && differenceInDays(new Date(c.insurance_expiry), new Date()) <= 30;
    return licenseExpiring || insuranceExpiring;
  }).length;

  const verificationRate = customerList.length > 0 
    ? Math.round((verifiedCount / customerList.length) * 100) 
    : 0;

  const filteredCustomers = customerList.filter(customer => 
    customer.full_name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    customer.email?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    customer.drivers_license?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const { rows: visibleCustomers, matching: matchingCount, remaining: remainingCount } = verificationRows(
    filteredCustomers,
    { filter: listFilter, pagesShown },
  );
  const needsActionTotal = verificationRows(filteredCustomers, { filter: "needs_action", pagesShown: 1 }).matching;

  const getVerificationStatus = (customer: CustomerVerification) => {
    const idOk = customer.identity_status === "verified";
    if (idOk && customer.insurance_verified) {
      return { label: "ID verified · Doc on file", variant: "default" as const, icon: CheckCircle2 };
    }
    if (idOk || customer.insurance_verified) {
      return { label: "Partial", variant: "secondary" as const, icon: Clock };
    }
    return { label: "Unverified", variant: "outline" as const, icon: XCircle };
  };

  const getExpiryStatus = (expiryDate: string | null) => {
    if (!expiryDate) return null;
    const days = differenceInDays(new Date(expiryDate), new Date());
    if (days < 0) return { label: "Expired", variant: "destructive" as const };
    if (days <= 30) return { label: `${days}d left`, variant: "secondary" as const };
    return { label: "Valid", variant: "default" as const };
  };

  const handleUploadComplete = async () => {
    await refreshCustomers();
    setInsuranceUploadOpen(false);
    setSelectedCustomer(null);
    toast.success("Document uploaded successfully");
  };

  const getIdentityBadge = (
    status: string | null,
    idVerifiedAt: string | null,
  ): { label: string; className: string; Icon: typeof CheckCircle2 } | null => {
    switch (status as IdentityStatus | null) {
      case "verified":
        return {
          label: idVerifiedAt
            ? `ID Verified · ${format(new Date(idVerifiedAt), "MMM d, yyyy")}`
            : "ID Verified",
          className: "bg-success/10 text-success border-success/30 hover:bg-success/10",
          Icon: CheckCircle2,
        };
      case "created":
        return {
          label: "Link sent",
          className: "bg-muted text-muted-foreground border-border hover:bg-muted",
          Icon: Clock,
        };
      case "processing":
        return {
          label: "Processing",
          className: "bg-muted text-muted-foreground border-border hover:bg-muted",
          Icon: Clock,
        };
      case "requires_input":
        return {
          label: "Action needed",
          className: "bg-warning/10 text-warning-tinted border-warning/30 hover:bg-warning/10",
          Icon: AlertTriangle,
        };
      case "manual_review":
        return {
          label: "Needs review",
          className: "bg-destructive/10 text-destructive border-destructive/30 hover:bg-destructive/10",
          Icon: AlertTriangle,
        };
      case "canceled":
        return {
          label: "Canceled",
          className: "bg-muted text-muted-foreground border-border hover:bg-muted",
          Icon: XCircle,
        };
      case "redacted":
        return {
          label: "Expired / redacted",
          className: "bg-muted text-muted-foreground border-border hover:bg-muted",
          Icon: XCircle,
        };
      default:
        return null;
    }
  };

  const handleVerifyId = async (customer: CustomerVerification) => {
    setVerifyingId(customer.id);
    try {
      const { data, error } = await supabase.functions.invoke("identity-create-session", {
        body: { customer_id: customer.id },
      });

      // Manual review: edge function returns HTTP 409. supabase.functions.invoke
      // surfaces non-2xx as an error with a context.response we can inspect.
      if (error) {
        const resp = (error as any)?.context;
        if (resp && typeof resp.json === "function") {
          try {
            const payload = await resp.json();
            if (payload?.status === "manual_review") {
              toast.error("This customer has reached the self-serve attempt limit. Needs manual review.");
              await refreshCustomers();
              return;
            }
          } catch {
            /* fall through */
          }
        }
        throw error;
      }

      if (data?.status === "verified" && data?.reused) {
        toast.success("Already verified");
        await refreshCustomers();
        return;
      }

      if (data?.url) {
        setLinkDialog({ customer, url: data.url });
        await refreshCustomers();
        return;
      }

      toast.error("Could not start verification");
    } catch (err: any) {
      console.error("[VerificationSection] identity-create-session failed", err);
      toast.error(err?.message || "Could not start verification");
    } finally {
      setVerifyingId(null);
    }
  };

  const copyLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Verification link copied");
    } catch {
      toast.error("Copy failed — select the link manually");
    }
  };

  const emailLink = (customer: CustomerVerification, url: string) => {
    const subject = encodeURIComponent("Verify your ID for your upcoming rental");
    const body = encodeURIComponent(
      `Hi ${customer.full_name?.split(" ")[0] || "there"},\n\n` +
        `Please complete your ID verification using the secure link below. It only takes a minute:\n\n${url}\n\n` +
        `Thank you.`,
    );
    window.open(`mailto:${customer.email}?subject=${subject}&body=${body}`, "_blank");
  };


  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          {[...Array(4)].map((_, i) => (
            <Skeleton key={i} className="h-32" />
          ))}
        </div>
        <Skeleton className="h-96" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Summary Cards: neutral, with a state colour only on the two counts that mean "act" */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {[
          { title: "ID Verified · Doc on file", value: verifiedCount, note: "ID verified + insurance document on file", Icon: ShieldCheck, tone: "" },
          { title: "Partial Verification", value: partialCount, note: "Missing documents", Icon: Clock, tone: "" },
          { title: "Unverified", value: unverifiedCount, note: "No documents on file", Icon: XCircle, tone: unverifiedCount > 0 ? "text-destructive" : "" },
          { title: "Expiring Soon", value: expiringCount, note: "Within 30 days", Icon: AlertTriangle, tone: expiringCount > 0 ? "text-warning-tinted" : "" },
        ].map(({ title, value, note, Icon, tone }) => (
          <Card key={title}>
            <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 p-4 pb-2 sm:p-6 sm:pb-2">
              <CardTitle className="text-sm font-medium">{title}</CardTitle>
              <Icon className={cn("h-4 w-4 shrink-0", tone || "text-muted-foreground")} aria-hidden="true" />
            </CardHeader>
            <CardContent className="p-4 pt-0 sm:p-6 sm:pt-0">
              <div className={cn("text-2xl font-bold tabular-nums", tone)}>{value}</div>
              <p className="text-xs text-muted-foreground mt-1">{note}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Verification Progress */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Customer verification</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Customers fully verified</span>
              <span className="font-medium tabular-nums">{verificationRate}%</span>
            </div>
            <Progress value={verificationRate} className="h-3" aria-label="Customers fully verified" />
            <p className="text-xs text-muted-foreground">
              {verifiedCount} of {customerList.length} customers fully verified
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Customer Verification List */}
      <Card>
        <CardHeader>
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <CardTitle className="text-lg flex items-center gap-2">
              <Users className="h-5 w-5" aria-hidden="true" />
              Customer Verification Status
            </CardTitle>
            <div className="flex gap-2">
              <div className="relative flex-1 md:w-64">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" aria-hidden="true" />
                <Input
                  aria-label="Search customers"
                  placeholder="Search customers..."
                  value={searchQuery}
                  onChange={(e) => { setSearchQuery(e.target.value); setPagesShown(1); }}
                  className="pl-9"
                />
              </div>
              <Button variant="outline" size="icon" aria-label="Refresh customers" onClick={() => refreshCustomers()}>
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
          <div role="group" aria-label="Which customers to list" className="flex flex-wrap gap-2 pt-2">
            {([
              { id: "needs_action", label: "Needs action", count: needsActionTotal },
              { id: "all", label: "All customers", count: filteredCustomers.length },
            ] as { id: VerificationFilter; label: string; count: number }[]).map((f) => (
              <Button
                key={f.id}
                type="button"
                size="sm"
                variant={listFilter === f.id ? "default" : "outline"}
                aria-pressed={listFilter === f.id}
                className="min-h-10 md:min-h-9"
                onClick={() => { setListFilter(f.id); setPagesShown(1); }}
              >
                {f.label} <span className="ml-1.5 tabular-nums opacity-80">{f.count}</span>
              </Button>
            ))}
          </div>
        </CardHeader>
        <CardContent>
          {matchingCount === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              <Users className="h-12 w-12 mx-auto mb-4 opacity-50" aria-hidden="true" />
              {filteredCustomers.length > 0 ? (
                <>
                  <p>No one needs action</p>
                  <p className="text-sm">Everyone listed is verified with valid documents. Choose "All customers" to see them.</p>
                </>
              ) : searchQuery.trim() ? (
                <>
                  <p>No customers match your search</p>
                  <p className="text-sm">Try a different name, email or licence number.</p>
                </>
              ) : (
                <>
                  <p>No customers found</p>
                  <p className="text-sm">Add customers to start verification</p>
                </>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {visibleCustomers.map((customer) => {
                const status = getVerificationStatus(customer);
                const StatusIcon = status.icon;
                const licenseStatus = getExpiryStatus(customer.license_expiry);
                const insuranceStatus = getExpiryStatus(customer.insurance_expiry);

                return (
                  <div
                    key={customer.id}
                    className="flex flex-col lg:flex-row lg:items-center p-4 border rounded-lg hover:bg-muted/50 transition-colors gap-3 lg:gap-4"
                  >
                    {/* Fixed-width name column from lg, so every row's actions start at the same x. */}
                    <div className="flex min-w-0 items-center gap-3 lg:w-72 lg:shrink-0">
                      <div
                        role="img"
                        aria-label={status.label}
                        className={`h-10 w-10 shrink-0 rounded-full flex items-center justify-center ${
                        status.variant === "default" ? "bg-success/10 text-success" :
                        status.variant === "secondary" ? "bg-warning/10 text-warning-tinted" :
                        "bg-muted text-muted-foreground"
                      }`}>
                        <StatusIcon className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <p className="font-medium truncate">{customer.full_name}</p>
                        <p className="text-sm text-muted-foreground truncate">{customer.email}</p>
                      </div>
                    </div>

                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 lg:gap-4">
                      {/* ID Status */}
                      <div className="flex items-center gap-2">
                        <IdCard className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                        {(() => {
                          const badge = getIdentityBadge(
                            customer.identity_status,
                            customer.id_verified_at,
                          );
                          const isVerified = customer.identity_status === "verified";

                          if (isVerified) {
                            const Icon = badge?.Icon ?? CheckCircle2;
                            return (
                              <Badge
                                variant="outline"
                                className={
                                  badge?.className ??
                                  "bg-success/10 text-success border-success/30 hover:bg-success/10"
                                }
                              >
                                <Icon className="h-3 w-3 mr-1" />
                                {badge?.label ?? "ID Verified"}
                              </Badge>
                            );
                          }

                          return (
                            <>
                              {badge && (
                                <Badge variant="outline" className={badge.className}>
                                  <badge.Icon className="h-3 w-3 mr-1" />
                                  {badge.label}
                                </Badge>
                              )}
                              {/* Show verify button unless we're mid-flow */}
                              {(!badge ||
                                customer.identity_status === "requires_input" ||
                                customer.identity_status === "canceled") && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="min-h-10 md:min-h-9"
                                  disabled={verifyingId === customer.id}
                                  onClick={() => handleVerifyId(customer)}
                                >
                                  <ShieldQuestion className="h-3 w-3 mr-1" />
                                  {verifyingId === customer.id
                                    ? "Starting…"
                                    : customer.identity_status
                                      ? "Resend link"
                                      : "Verify ID"}
                                </Button>
                              )}
                              {customer.identity_session_id && (
                                <a
                                  href={`https://dashboard.stripe.com/${import.meta.env.PROD ? '' : 'test/'}identity/verification-sessions/${customer.identity_session_id}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex h-10 w-10 items-center justify-center rounded-md text-xs text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-8 md:w-8"
                                  title="View in Stripe"
                                  aria-label={`View ${customer.full_name}'s ID check in Stripe (opens in a new tab)`}
                                >
                                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                                </a>
                              )}
                            </>
                          );
                        })()}
                        {licenseStatus && (
                          <Badge variant={licenseStatus.variant} className="text-xs">
                            {licenseStatus.label}
                          </Badge>
                        )}
                      </div>


                      {/* Insurance Status */}
                      <div className="flex items-center gap-2">
                        <FileCheck className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                        {customer.insurance_verified ? (
                          <Badge variant="outline" className="gap-1 bg-muted text-muted-foreground">
                            <FileCheck className="h-3 w-3" />
                            Insurance on file
                          </Badge>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            className="min-h-10 md:min-h-9"
                            onClick={() => {
                              setSelectedCustomer(customer);
                              setInsuranceUploadOpen(true);
                            }}
                          >
                            <Upload className="h-3 w-3 mr-1" />
                            Upload Insurance
                          </Button>
                        )}
                        {insuranceStatus && (
                          <Badge variant={insuranceStatus.variant} className="text-xs">
                            {insuranceStatus.label}
                          </Badge>
                        )}
                      </div>

                      {/* View Documents */}
                      {(customer.id_document_url || customer.insurance_document_url) && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-10 w-10 p-0 md:h-9 md:w-9"
                          aria-label={`View documents for ${customer.full_name} (opens in a new tab)`}
                          onClick={() => {
                            // Open document preview
                            const url = customer.id_document_url || customer.insurance_document_url;
                            if (url) window.open(url, "_blank");
                          }}
                        >
                          <Eye className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
              {remainingCount > 0 && (
                <div className="flex justify-center pt-2">
                  <Button variant="outline" className="min-h-10" onClick={() => setPagesShown((n) => n + 1)}>
                    Show more ({remainingCount} left)
                  </Button>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Dialogs */}
      <InsuranceUploadDialog
        open={insuranceUploadOpen}
        onOpenChange={setInsuranceUploadOpen}
        customer={selectedCustomer}
        onComplete={handleUploadComplete}
      />

      {/* Verification link dialog (Stripe Identity hosted URL) */}
      <Dialog open={!!linkDialog} onOpenChange={(open) => !open && setLinkDialog(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Verification link ready</DialogTitle>
            <DialogDescription>
              Share this secure Stripe Identity link with {linkDialog?.customer.full_name}. The link
              guides them through document + selfie capture — no ID images are stored in exotiq.
            </DialogDescription>
          </DialogHeader>
          {linkDialog && (
            <div className="rounded-md border bg-muted/40 p-2 text-xs break-all font-mono">
              {linkDialog.url}
            </div>
          )}
          <DialogFooter className="gap-2 sm:gap-2">
            {linkDialog && (
              <>
                <Button variant="outline" onClick={() => copyLink(linkDialog.url)}>
                  <Copy className="h-4 w-4 mr-2" />
                  Copy link
                </Button>
                <Button onClick={() => emailLink(linkDialog.customer, linkDialog.url)}>
                  <Mail className="h-4 w-4 mr-2" />
                  Email to customer
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
