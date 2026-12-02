import { useState, useMemo, useCallback, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

import { useLocationFilteredFleet } from "@/hooks/useLocationFilteredFleet";
import { useRealtimeTable } from "@/hooks/useRealtimeTable";
import { useFleet } from "@/contexts/FleetContext";
import { useTeam } from "@/contexts/TeamContext";
import { useRevenueGrowth } from "@/hooks/useGrowthCalculation";
import { SkeletonMetric, SkeletonTable } from "@/components/ui/skeleton-card";
import { EmptyState } from "@/components/common/EmptyState";
import { CustomerListRow } from "@/components/dashboard/CustomerListRow";
import { 
  Users, 
  Search, 
  Star, 
  AlertTriangle,
  TrendingUp,
  TrendingDown,
  Phone,
  Mail,
  Plus,
  Filter,
  Calendar,
  Download,
  LayoutGrid,
  List,
  Upload,
  ChevronLeft,
  ChevronRight
} from "lucide-react";
import { CustomerProfileDialog } from "@/components/dialogs/CustomerProfileDialog";
import { AddCustomerDialog } from "@/components/dialogs/AddCustomerDialog";
import { ImportWizard } from "@/components/import/ImportWizard";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { NewBookingDialog } from "@/components/dialogs/NewBookingDialog";
import { formatCurrency, formatCurrencyCompact } from "@/lib/utils";
import { splitCustomerBookingDates, pageCount, pageSlice } from "@/lib/customerBookingDates";
import { Database } from "@/integrations/supabase/types";
import { formatDistanceToNow } from "date-fns";

type Customer = Database['public']['Tables']['customers']['Row'];

/** Customers mounted per page (cards or rows). */
const PAGE_SIZE = 24;

export const CRMSection = () => {
  const { customers, bookings, vehicles, createCustomer, createBooking, loading, isAllLocations, currentLocation } = useLocationFilteredFleet();
  const { refreshCustomers } = useFleet();
  const { currentTeam } = useTeam();
  const [searchParams, setSearchParams] = useSearchParams();

  // Page-level realtime subscription for customers table
  useRealtimeTable('customers', {
    teamId: currentTeam?.id,
    onUpdate: refreshCustomers,
    enabled: !loading,
  });

  const [searchQuery, setSearchQuery] = useState("");
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [page, setPage] = useState(0);
  const [viewMode, setViewMode] = useState<'cards' | 'list'>(() => {
    if (typeof window === 'undefined') return 'cards';
    const stored = localStorage.getItem('exotiq-crm-view-mode') as 'cards' | 'list' | null;
    if (stored) return stored;
    // Default to list view on mobile for better scanability
    return window.innerWidth < 768 ? 'list' : 'cards';
  });
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [showCustomerProfile, setShowCustomerProfile] = useState(false);
  const [showAddCustomer, setShowAddCustomer] = useState(false);
  const [showImportCustomers, setShowImportCustomers] = useState(false);
  const [showNewBooking, setShowNewBooking] = useState(false);
  const [prefillCustomer, setPrefillCustomer] = useState<Customer | null>(null);

  useEffect(() => {
    localStorage.setItem('exotiq-crm-view-mode', viewMode);
  }, [viewMode]);

  // Deep-link: auto-open customer profile from URL params
  // Deep-link: auto-open customer profile from URL params
  useEffect(() => {
    const customerId = searchParams.get('customerId');
    if (customerId && customers.length > 0) {
      const exists = customers.find(c => c.id === customerId);
      if (exists) {
        setSelectedCustomerId(customerId);
        setShowCustomerProfile(true);
        const newParams = new URLSearchParams(searchParams);
        newParams.delete('customerId');
        setSearchParams(newParams, { replace: true });
      }
    }
  }, [searchParams, customers]);

  // Deep-link: auto-open add customer dialog from action param
  useEffect(() => {
    const action = searchParams.get('action');
    if (action === 'add-customer') {
      setShowAddCustomer(true);
      const newParams = new URLSearchParams(searchParams);
      newParams.delete('action');
      setSearchParams(newParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const filteredCustomers = customers.filter(customer => {
    const matchesSearch = 
      customer.full_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      customer.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (customer.phone && customer.phone.includes(searchQuery));
    
    const matchesFilter = 
      filterStatus === "all" || 
      customer.customer_status === filterStatus;
    
    return matchesSearch && matchesFilter;
  });

  // Only one page of customers is mounted; a new search or filter goes back to the first page.
  const totalPages = pageCount(filteredCustomers.length, PAGE_SIZE);
  const currentPage = Math.min(page, totalPages - 1);
  const pagedCustomers = pageSlice(filteredCustomers, currentPage, PAGE_SIZE);
  useEffect(() => {
    setPage(0);
  }, [searchQuery, filterStatus]);

  const vipCustomers = customers.filter(c => c.customer_status === 'vip');
  const flaggedCount = customers.filter(c => c.customer_status === 'blacklisted').length;
  const totalRevenue = customers.reduce((sum, c) => sum + (c.lifetime_value || 0), 0);
  const avgBookings = customers.length > 0 
    ? (customers.reduce((sum, c) => sum + (c.total_bookings || 0), 0) / customers.length).toFixed(1)
    : '0';

  // Calculate real growth percentages
  const { growth: revenueGrowth } = useRevenueGrowth(
    customers.map(c => ({ created_at: c.created_at, total_value: c.lifetime_value }))
  );

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'vip':
        return <Badge className="bg-primary/10 text-primary border-primary/30"><Star className="w-3 h-3 mr-1" />VIP</Badge>;
      case 'blacklisted':
        return <Badge className="bg-destructive/10 text-destructive-text border-destructive/30"><AlertTriangle className="w-3 h-3 mr-1" />Blacklisted</Badge>;
      default:
        return <Badge className="bg-success/10 text-success-text border-success/30">Active</Badge>;
    }
  };
  // Last booking = latest start that is not in the future; next booking = earliest start still ahead.
  // (One "last booking" value used to hold whichever was latest, so it read "in 25 days".)
  const { last: lastBookingMap, next: nextBookingMap } = useMemo(
    () => splitCustomerBookingDates(bookings),
    [bookings],
  );

  const handleExport = useCallback(async () => {
    const XLSX = await import("xlsx");
    const data = filteredCustomers.map(c => ({
      Name: c.full_name,
      Email: c.email,
      Phone: c.phone || '',
      Status: c.customer_status || 'active',
      'Total Bookings': c.total_bookings || 0,
      'Lifetime Value': c.lifetime_value || 0,
      'Last Booking': lastBookingMap[c.id] ? new Date(lastBookingMap[c.id]).toLocaleDateString() : 'Never',
      'Next Booking': nextBookingMap[c.id] ? new Date(nextBookingMap[c.id]).toLocaleDateString() : '',
    }));
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Customers");
    XLSX.writeFile(wb, "customers_export.xlsx");
  }, [filteredCustomers, lastBookingMap, nextBookingMap]);

  const handleCustomerClick = (customerId: string) => {
    const exists = customers.find(c => c.id === customerId);
    if (!exists) return;
    setSelectedCustomerId(customerId);
    setShowCustomerProfile(true);
  };


  const selectedCustomer = customers.find(c => c.id === selectedCustomerId);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
          <SkeletonMetric />
          <SkeletonMetric />
          <SkeletonMetric />
          <SkeletonMetric />
        </div>
        <Card className="card-premium p-6">
          <SkeletonTable rows={6} />
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="sr-only">Customers</h1>
      {/* CRM Overview Stats: two columns until there is room for four beside the sidebar */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 md:gap-6">
        <Card className="card-premium p-4 md:p-6">
          <div className="flex items-center justify-between mb-2">
            <Users className="h-5 w-5 text-primary" />
          </div>
          <div className="text-xl md:text-2xl font-bold">{customers.length}</div>
          <div className="text-xs md:text-sm text-muted-foreground">Total Customers</div>
        </Card>

        <Card className="card-premium p-4 md:p-6">
          <div className="flex items-center justify-between mb-2">
            <Star className="h-5 w-5 text-primary" />
            <Badge className="bg-primary/10 text-primary">{vipCustomers.length}</Badge>
          </div>
          <div className="text-xl md:text-2xl font-bold">{Math.round((vipCustomers.length / Math.max(customers.length, 1)) * 100)}%</div>
          <div className="text-xs md:text-sm text-muted-foreground">VIP Customers</div>
        </Card>

        <Card className="card-premium p-4 md:p-6">
          <div className="flex items-center justify-between mb-2">
            {revenueGrowth !== null && revenueGrowth >= 0 ? (
              <TrendingUp className="h-5 w-5 text-success-text" />
            ) : revenueGrowth !== null ? (
              <TrendingDown className="h-5 w-5 text-destructive-text" />
            ) : (
              <TrendingUp className="h-5 w-5 text-muted-foreground" />
            )}
            {revenueGrowth !== null && (
              <span className={`text-xs ${revenueGrowth >= 0 ? 'text-success-text' : 'text-destructive-text'}`}>
                {revenueGrowth >= 0 ? '+' : ''}{revenueGrowth}%
              </span>
            )}
          </div>
          {/* Never cut the figure: the full amount where it fits, the short form ($9.07M) on narrow cards. */}
          <div className="text-xl md:text-2xl font-bold tabular-nums" title={formatCurrency(totalRevenue)}>
            <span className="sm:hidden">{formatCurrencyCompact(totalRevenue)}</span>
            <span className="hidden sm:inline">{formatCurrency(totalRevenue)}</span>
          </div>
          <div className="text-xs md:text-sm text-muted-foreground">Total CLV</div>
        </Card>

        <Card className="card-premium p-4 md:p-6">
          <div className="flex items-center justify-between mb-2">
            <Calendar className="h-5 w-5 text-muted-foreground" />
          </div>
          <div className="text-xl md:text-2xl font-bold">{avgBookings}</div>
          <div className="text-xs md:text-sm text-muted-foreground">Avg bookings per customer</div>
        </Card>
      </div>

      {/* Customer List */}
      <Card className="card-premium p-4 md:p-6">
        <div className="flex items-center justify-between mb-4 md:mb-6 flex-wrap gap-3">
          <h2 className="text-lg md:text-xl font-semibold">Customer Database</h2>
          <div className="flex items-center gap-2 flex-wrap">
            <ToggleGroup
              type="single"
              value={viewMode}
              onValueChange={(value) => value && setViewMode(value as 'cards' | 'list')}
              variant="outline"
              size="sm"
            >
              <ToggleGroupItem value="cards" aria-label="Cards view" className="h-10 min-w-10 sm:h-9 sm:min-w-0">
                <LayoutGrid className="w-4 h-4 sm:mr-1" />
                <span className="hidden sm:inline">Cards</span>
              </ToggleGroupItem>
              <ToggleGroupItem value="list" aria-label="List view" className="h-10 min-w-10 sm:h-9 sm:min-w-0">
                <List className="w-4 h-4 sm:mr-1" />
                <span className="hidden sm:inline">List</span>
              </ToggleGroupItem>
            </ToggleGroup>
            <Button variant="outline" size="sm" onClick={handleExport} disabled={customers.length === 0} aria-label="Export customers" className="h-10 min-w-10 sm:h-9 sm:min-w-0">
              <Download className="w-4 h-4 sm:mr-2" />
              <span className="hidden sm:inline">Export</span>
            </Button>
            <Button variant="outline" size="sm" onClick={() => setShowImportCustomers(true)} data-testid="import-customers-button" aria-label="Import customers" className="h-10 min-w-10 sm:h-9 sm:min-w-0">
              <Upload className="w-4 h-4 sm:mr-2" />
              <span className="hidden sm:inline">Import</span>
            </Button>
            <Button onClick={() => setShowAddCustomer(true)} size="sm" aria-label="Add customer" className="h-10 min-w-10 sm:h-9 sm:min-w-0">
              <Plus className="w-4 h-4 sm:mr-2" />
              <span className="hidden sm:inline">Add Customer</span>
            </Button>
          </div>
        </div>

        {/* Search and Filter */}
        <div className="flex flex-col sm:flex-row gap-4 mb-6">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search name, email or phone"
              aria-label="Search customers by name, email or phone"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10"
            />
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter customers">
            <Button
              variant={filterStatus === "all" ? "default" : "outline"}
              size="sm"
              aria-pressed={filterStatus === "all"}
              onClick={() => setFilterStatus("all")}
              className="h-10 sm:h-9"
            >
              <Filter className="hidden sm:block w-4 h-4 mr-2" />
              All ({customers.length})
            </Button>
            <Button
              variant={filterStatus === "vip" ? "default" : "outline"}
              size="sm"
              aria-pressed={filterStatus === "vip"}
              onClick={() => setFilterStatus("vip")}
              className="h-10 sm:h-9"
            >
              <Star className="hidden sm:block w-4 h-4 mr-2" />
              VIP ({vipCustomers.length})
            </Button>
            <Button
              variant={filterStatus === "blacklisted" ? "default" : "outline"}
              size="sm"
              aria-pressed={filterStatus === "blacklisted"}
              onClick={() => setFilterStatus("blacklisted")}
              className="h-10 sm:h-9"
            >
              <AlertTriangle className="hidden sm:block w-4 h-4 mr-2" />
              Flagged ({flaggedCount})
            </Button>
          </div>
        </div>

        {/* Cards View */}
        {viewMode === 'cards' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {pagedCustomers.map((customer) => {
              const lastBooking = lastBookingMap[customer.id];
              const nextBooking = nextBookingMap[customer.id];
              return (
              // A plain container: the name is the button that opens the profile, and the quick
              // actions are its siblings (they used to be buttons nested inside a role="button" card).
              <div
                key={customer.id}
                className="group p-4 rounded-lg bg-muted/30 border border-primary/10 hover:border-primary/30 transition-colors"
              >
                <div className="flex items-start justify-between gap-2 mb-3">
                  <div className="min-w-0 flex-1">
                    <h3 className="font-semibold text-lg leading-tight">
                      <button
                        type="button"
                        onClick={() => handleCustomerClick(customer.id)}
                        aria-label={`Open ${customer.full_name} profile`}
                        className="max-w-full text-left break-words hover:text-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm"
                      >
                        {customer.full_name}
                      </button>
                    </h3>
                    <p className="text-sm text-muted-foreground break-all">{customer.email}</p>
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    {getStatusBadge(customer.customer_status)}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
                  <div>
                    <div className="text-muted-foreground text-xs">Bookings</div>
                    <div className="font-medium tabular-nums">{customer.total_bookings || 0}</div>
                  </div>
                  <div>
                    <div className="text-muted-foreground text-xs">Lifetime Value</div>
                    <div className="font-medium tabular-nums">{formatCurrency(customer.lifetime_value || 0)}</div>
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <div className="text-muted-foreground text-xs">Last Booking</div>
                    <div className="font-medium text-xs">
                      {lastBooking ? formatDistanceToNow(new Date(lastBooking), { addSuffix: true }) : 'Never'}
                    </div>
                    {nextBooking && (
                      <div className="text-xs text-muted-foreground mt-0.5">
                        Next {formatDistanceToNow(new Date(nextBooking), { addSuffix: true })}
                      </div>
                    )}
                  </div>
                </div>

                {/* Quick Actions */}
                <div className="flex items-center justify-between mt-3 pt-3 border-t border-border/50">
                  <div className="flex gap-1">
                    {customer.phone && (
                      <Button variant="ghost" size="icon" className="h-10 w-10" aria-label={`Call ${customer.full_name}`} onClick={() => { window.open(`tel:${customer.phone}`); }}>
                        <Phone className="w-4 h-4" />
                      </Button>
                    )}
                    <Button variant="ghost" size="icon" className="h-10 w-10" aria-label={`Email ${customer.full_name}`} onClick={() => { window.open(`mailto:${customer.email}`); }}>
                      <Mail className="w-4 h-4" />
                    </Button>
                    <Button variant="ghost" size="icon" className="h-10 w-10" aria-label={`New booking for ${customer.full_name}`} onClick={() => {
                      setPrefillCustomer(customer);
                      setShowNewBooking(true);
                    }}>
                      <Calendar className="w-4 h-4" />
                    </Button>
                  </div>
                  {customer.tags && customer.tags.length > 0 && (
                    <div className="flex gap-1">
                      {customer.tags.slice(0, 2).map((tag: string) => (
                        <Badge key={tag} variant="secondary" className="text-xs px-1.5 py-0">{tag}</Badge>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              );
            })}

            {filteredCustomers.length === 0 && searchQuery === "" && filterStatus === "all" && (
              <div className="lg:col-span-2">
                <EmptyState
                  icon={<Users className="h-16 w-16" />}
                  title="No customers yet"
                  description="Start building your customer base by adding your first customer. Track bookings, lifetime value, and communication history."
                  action={{
                    label: "Add First Customer",
                    onClick: () => setShowAddCustomer(true)
                  }}
                />
              </div>
            )}
            
            {filteredCustomers.length === 0 && (searchQuery !== "" || filterStatus !== "all") && (
              <div className="lg:col-span-2 text-center py-12 text-muted-foreground">
                <Search className="w-12 h-12 mx-auto mb-3 opacity-50" />
                <p>No customers match your filters</p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSearchQuery("");
                    setFilterStatus("all");
                  }}
                  className="mt-4"
                >
                  Clear Filters
                </Button>
              </div>
            )}
          </div>
        )}

        {/* List View */}
        {viewMode === 'list' && (
          <div className="space-y-2">
            {filteredCustomers.length > 0 && (
              <div className="hidden md:grid grid-cols-12 gap-4 px-4 pb-2 text-xs text-muted-foreground uppercase tracking-wider">
                <div className="col-span-4">Customer</div>
                <div className="col-span-4">Email</div>
                <div className="col-span-2">Lifetime Value</div>
                <div className="col-span-2">Last Booking</div>
              </div>
            )}
            {pagedCustomers.map((customer) => (
              <CustomerListRow
                key={customer.id}
                customer={customer}
                lastBooking={lastBookingMap[customer.id]}
                onClick={() => handleCustomerClick(customer.id)}
              />
            ))}

            {filteredCustomers.length === 0 && searchQuery === "" && filterStatus === "all" && (
              <EmptyState
                icon={<Users className="h-16 w-16" />}
                title="No customers yet"
                description="Start building your customer base by adding your first customer. Track bookings, lifetime value, and communication history."
                action={{
                  label: "Add First Customer",
                  onClick: () => setShowAddCustomer(true)
                }}
              />
            )}
            
            {filteredCustomers.length === 0 && (searchQuery !== "" || filterStatus !== "all") && (
              <div className="text-center py-12 text-muted-foreground">
                <Search className="w-12 h-12 mx-auto mb-3 opacity-50" />
                <p>No customers match your filters</p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSearchQuery("");
                    setFilterStatus("all");
                  }}
                  className="mt-4"
                >
                  Clear Filters
                </Button>
              </div>
            )}
          </div>
        )}

        {totalPages > 1 && (
          <nav className="flex items-center justify-between gap-3 mt-6 pt-4 border-t border-border/50" aria-label="Customer pages">
            <Button
              type="button"
              variant="outline"
              className="h-10"
              disabled={currentPage === 0}
              onClick={() => setPage(currentPage - 1)}
            >
              <ChevronLeft className="w-4 h-4 sm:mr-1" />
              <span className="hidden sm:inline">Previous</span>
              <span className="sr-only sm:hidden">Previous page</span>
            </Button>
            <p className="text-sm text-muted-foreground text-center tabular-nums" aria-live="polite">
              {currentPage * PAGE_SIZE + 1}–{Math.min((currentPage + 1) * PAGE_SIZE, filteredCustomers.length)} of {filteredCustomers.length}
            </p>
            <Button
              type="button"
              variant="outline"
              className="h-10"
              disabled={currentPage >= totalPages - 1}
              onClick={() => setPage(currentPage + 1)}
            >
              <span className="hidden sm:inline">Next</span>
              <span className="sr-only sm:hidden">Next page</span>
              <ChevronRight className="w-4 h-4 sm:ml-1" />
            </Button>
          </nav>
        )}
      </Card>

      {/* Dialogs */}
      {selectedCustomer && (
        <CustomerProfileDialog
          open={showCustomerProfile}
          onOpenChange={setShowCustomerProfile}
          customer={selectedCustomer}
          bookings={bookings.filter(b => b.customer_id === selectedCustomer.id)}
          onAddBooking={(customer) => {
            setShowCustomerProfile(false);
            setPrefillCustomer(customer);
            setShowNewBooking(true);
          }}
        />
      )}

      <AddCustomerDialog
        open={showAddCustomer}
        onOpenChange={setShowAddCustomer}
        onSubmit={createCustomer}
      />

      <Dialog open={showImportCustomers} onOpenChange={setShowImportCustomers}>
        <DialogContent className="w-[95vw] max-w-4xl max-h-[90vh] overflow-hidden flex flex-col">
          <DialogHeader>
            <DialogTitle>Import customers</DialogTitle>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto">
            <ImportWizard
              initialEntityType="customers"
              onClose={() => setShowImportCustomers(false)}
              onComplete={() => setShowImportCustomers(false)}
            />
          </div>
        </DialogContent>
      </Dialog>

      <NewBookingDialog
        open={showNewBooking}
        onOpenChange={(open) => {
          setShowNewBooking(open);
          if (!open) setPrefillCustomer(null);
        }}
        vehicles={vehicles}
        onSubmit={createBooking}
        prefillCustomer={prefillCustomer ? {
          id: prefillCustomer.id,
          name: prefillCustomer.full_name,
          email: prefillCustomer.email,
          phone: prefillCustomer.phone || undefined,
        } : undefined}
      />
    </div>
  );
};
