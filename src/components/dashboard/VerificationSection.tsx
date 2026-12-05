import { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { describeFunctionError } from "@/lib/functionError";
import { KpiRail } from "@/components/common/KpiRail";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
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
  ShieldQuestion,
  Copy,
  Mail,
  ExternalLink,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useLocationFilteredFleet } from "@/hooks/useLocationFilteredFleet";
import { toast } from "sonner";
import { InsuranceUploadDialog } from "@/components/dialogs/InsuranceUploadDialog";
import {
  offersVerificationFilter,
  verificationRows,
  verificationLevel,
  verificationLevelLabel,
  verificationState,
  type VerificationFilter,
  type VerificationState,
} from "@/lib/vaultVerification";
import { expiryBadge, identityStatusBadge } from "@/lib/statusLabels";
import { TabBodySkeleton } from "@/components/dashboard/TabBodySkeleton";
import { cn } from "@/lib/utils";
import {
  SECTION_CARD,
  SECTION_CARD_EMPTY,
  SECTION_CARD_HEADER,
  SECTION_CARD_INSET,
  SECTION_CARD_LIST,
} from "@/lib/homeSurface";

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

/** The icon beside each ID-check state; the word and colour come from identityStatusBadge(). */
const IDENTITY_ICON: Record<string, typeof CheckCircle2> = {
  verified: CheckCircle2,
  created: Clock,
  processing: Clock,
  requires_input: AlertTriangle,
  manual_review: AlertTriangle,
  canceled: XCircle,
  redacted: XCircle,
};

export const VerificationSection = () => {
  const { customers, loading: fleetLoading, refreshCustomers } = useLocationFilteredFleet();
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  // The list opens on the customers who need action, a page at a time: rendering every customer at once
  // made a 27,000 px page on a phone with the few actionable rows lost in it.
  // The list opens on everyone, those who need action first; the summary cells narrow it.
  const [listFilter, setListFilter] = useState<VerificationFilter>("all");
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
  // One rule for the counts and the filter they apply (src/lib/vaultVerification.ts).
  const countOf = (state: VerificationState) => customerList.filter((c) => verificationState(c, state)).length;
  const verifiedCount = countOf("verified");
  const partialCount = countOf("partial");
  const unverifiedCount = countOf("unverified");
  const expiringCount = countOf("expiring");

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

  // A summary cell is the filter for its state (as on Claims), unless it would list nobody or everyone.
  const chooseFilter = (f: VerificationFilter) => { setListFilter(f); setPagesShown(1); };
  const filterCell = (state: VerificationState, count: number, what: string) =>
    offersVerificationFilter(count, customerList.length)
      ? { pressed: listFilter === state, onClick: () => chooseFilter(state), actionLabel: `Show ${what}` }
      : {};

  // The row status uses the same rule and the same words as the summary cell that counts it (opus-B R7-2).
  const getVerificationStatus = (customer: CustomerVerification) => {
    const level = verificationLevel(customer);
    const label = verificationLevelLabel[level];
    if (level === "verified") return { label, tone: "text-success-text", icon: CheckCircle2 };
    if (level === "partial") return { label, tone: "text-warning-text", icon: Clock };
    return { label, tone: "text-muted-foreground", icon: XCircle };
  };

  const handleUploadComplete = async () => {
    await refreshCustomers();
    setInsuranceUploadOpen(false);
    setSelectedCustomer(null);
    toast.success("Document uploaded successfully");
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
        // Read a copy, so the error's own body is still there for describeFunctionError below.
        const resp = (error as { context?: { clone?: () => { json: () => Promise<{ status?: string } | null> } } })?.context;
        if (resp && typeof resp.clone === "function") {
          try {
            const payload = await resp.clone().json();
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
    } catch (err) {
      toast.error(await describeFunctionError(err, "Could not start verification. Try again."));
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
    // The tab's own shape while it loads: the hairline summary row over flat rows (no stat-card boxes;
    // round 5, fable-B R5-2, opus-B R5-2).
    return <TabBodySkeleton figures={4} rows={6} label="Loading customer verification" />;
  }

  return (
    <div className="space-y-6">
      {/* Summary: one rail, and it is also the filter (the pressed cells), as on Claims: a second chip row under
          it offered the same choice again, and its "Needs action" often equalled "All" (round 6, opus-B R6-4).
          A state colour only on the two counts that mean "act". */}
      <div className="border-b border-border pb-4">
        <KpiRail
          label="Customer verification"
          items={[
            {
              key: "verified",
              label: verificationLevelLabel.verified,
              value: verifiedCount,
              // Short enough for one line in a rail cell; the share never breaks from its count (opus-B, sonnet-B r8).
              hint: <span className="whitespace-nowrap">{`On file · ${verificationRate}% of ${customerList.length}`}</span>,
              ...filterCell("verified", verifiedCount, "fully verified customers"),
            },
            {
              key: "partial",
              label: verificationLevelLabel.partial,
              value: partialCount,
              hint: "ID or insurance missing",
              ...filterCell("partial", partialCount, "partly verified customers"),
            },
            {
              key: "unverified",
              label: verificationLevelLabel.unverified,
              value: unverifiedCount,
              hint: "No documents on file",
              tone: unverifiedCount > 0 ? "danger" : "default",
              ...filterCell("unverified", unverifiedCount, "unverified customers"),
            },
            {
              key: "expiring",
              label: "Expiring soon",
              value: expiringCount,
              hint: "Within 30 days",
              tone: expiringCount > 0 ? "warning" : "default",
              ...filterCell("expiring", expiringCount, "customers with documents expiring soon"),
            },
            {
              key: "all",
              label: "All customers",
              value: customerList.length,
              ...(customerList.length > 0
                ? { pressed: listFilter === "all", onClick: () => chooseFilter("all"), actionLabel: "Show every customer" }
                : {}),
            },
          ]}
        />
      </div>

      {/* Customer verification list: one card (round 16), the search and refresh in its header, one hairline row
          per customer on the card's inset. */}
      <section aria-label="Customer verification" className={SECTION_CARD}>
        <div className={cn(SECTION_CARD_HEADER, "flex-col flex-nowrap items-stretch justify-between gap-4 md:flex-row md:items-center")}>
          <h2 className="text-lg font-semibold">Customers</h2>
          <div className="flex gap-2">
            <div className="relative flex-1 md:w-64">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" aria-hidden="true" />
              <Input
                aria-label="Search customers"
                placeholder="Search customers"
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
        <div>
          {matchingCount === 0 ? (
            // An empty card keeps its header, with one muted line.
            <p className={SECTION_CARD_EMPTY}>
              {filteredCustomers.length > 0
                ? 'No customers in this group. Choose "All customers" in the summary to see everyone.'
                : searchQuery.trim()
                  ? "No customers match your search. Try a different name, email or licence number."
                  : "No customers yet. Customers appear here once they book, ready to verify."}
            </p>
          ) : (
            <ul className={SECTION_CARD_LIST}>
              {visibleCustomers.map((customer) => {
                const status = getVerificationStatus(customer);
                const StatusIcon = status.icon;
                const licenseStatus = expiryBadge(customer.license_expiry);
                const insuranceStatus = expiryBadge(customer.insurance_expiry);

                return (
                  // From xl the row is a grid: the name takes the spare width, and the ID group, the insurance
                  // group and the view button each start on a column line, so "Upload insurance" sits at the
                  // same x in every row (round 3). Below xl the name sits over its actions.
                  <li
                    key={customer.id}
                    className={cn(
                      "flex flex-col gap-3 py-3 xl:grid xl:grid-cols-[minmax(0,1fr)_20rem_16rem_2.5rem] xl:items-center xl:gap-4",
                      SECTION_CARD_INSET,
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        role="img"
                        aria-label={status.label}
                        className={cn("shrink-0", status.tone)}
                      >
                        <StatusIcon className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="row-title truncate text-sm">{customer.full_name}</p>
                        <p className="text-sm text-muted-foreground truncate">{customer.email}</p>
                      </div>
                    </div>

                    {/* From sm to xl the two groups are two equal columns, so "Upload insurance" starts at the same
                        x in every row (it followed wherever the ID group ended; round 4, R4-11). */}
                    <div className="flex min-w-0 flex-wrap items-center gap-2 sm:grid sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2.5rem] sm:gap-4 xl:contents">
                      {/* ID Status */}
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <IdCard className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                        {(() => {
                          // The house state badges (one family across Vault): "Link sent" and "Processing" were
                          // grey words on a grey outlined pill, under the contrast floor (round 5, fable-B R5-5).
                          const badge = identityStatusBadge(customer.identity_status, customer.id_verified_at);
                          const Icon = IDENTITY_ICON[customer.identity_status ?? ""] ?? Clock;
                          if (customer.identity_status === "verified" && badge) {
                            return (
                              <Badge variant={badge.variant} className="gap-1">
                                <Icon className="h-3 w-3" aria-hidden="true" />
                                {badge.label}
                              </Badge>
                            );
                          }

                          return (
                            <>
                              {badge && (
                                <Badge variant={badge.variant} className="gap-1">
                                  <Icon className="h-3 w-3" aria-hidden="true" />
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
                                  className="min-h-10 lg:min-h-9"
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
                                  className="inline-flex h-10 w-10 items-center justify-center rounded-md text-xs text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:h-8 lg:w-8"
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
                          <Badge variant={licenseStatus.variant}>
                            {licenseStatus.label}
                          </Badge>
                        )}
                      </div>


                      {/* Insurance Status */}
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <FileCheck className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                        {customer.insurance_verified ? (
                          <Badge variant="success" className="gap-1">
                            <FileCheck className="h-3 w-3" aria-hidden="true" />
                            Insurance on file
                          </Badge>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            className="min-h-10 lg:min-h-9"
                            onClick={() => {
                              setSelectedCustomer(customer);
                              setInsuranceUploadOpen(true);
                            }}
                          >
                            <Upload className="h-3 w-3 mr-1" aria-hidden="true" />
                            Upload insurance
                          </Button>
                        )}
                        {insuranceStatus && (
                          <Badge variant={insuranceStatus.variant}>
                            {insuranceStatus.label}
                          </Badge>
                        )}
                      </div>

                      {/* View Documents */}
                      {(customer.id_document_url || customer.insurance_document_url) && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-10 w-10 p-0 lg:h-9 lg:w-9"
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
                  </li>
                );
              })}
              {remainingCount > 0 && (
                <li className={cn("flex justify-center py-4", SECTION_CARD_INSET)}>
                  <Button variant="outline" className="min-h-10" onClick={() => setPagesShown((n) => n + 1)}>
                    Show more ({remainingCount} left)
                  </Button>
                </li>
              )}
            </ul>
          )}
        </div>
      </section>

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
