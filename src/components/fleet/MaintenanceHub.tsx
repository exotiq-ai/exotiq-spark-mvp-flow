import { useState, useMemo, useEffect } from 'react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { VehicleThumbnail } from '@/components/common/VehicleThumbnail';
import { EmptyState } from '@/components/common/EmptyState';
import { useWorkOrders, WorkOrder, type CreateWorkOrderInput } from '@/hooks/useWorkOrders';
import { useLocationFilteredFleet } from '@/hooks/useLocationFilteredFleet';
import { useSearchParams } from 'react-router-dom';
import { WorkOrderDetailSheet } from './WorkOrderDetailSheet';
import { CreateWorkOrderDialog } from './CreateWorkOrderDialog';
import {
  Plus, Search, Wrench, Clock, ChevronRight,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { isPast } from 'date-fns';
import { workOrderDueLabel, workOrderPriorityLabel, workOrderStatusLabel } from '@/lib/workOrderLabels';
import { InlineList } from '@/components/common/InlineList';
import { Skeleton } from '@/components/ui/skeleton';
import { useMoney } from '@/hooks/useMoney';

// One emphasis per row (the red "N overdue" when a job is late): the status is plain text, coloured only
// when the job is stuck (blocked) or done; priority shows only when it is Urgent; "Out of service" is
// a muted fact in the meta line (the Fleet card already carries it as the car's status).
const STATUS_TEXT: Record<string, string> = {
  blocked_parts: 'text-warning-text',
  blocked_vendor: 'text-warning-text',
  completed: 'text-success-text',
};

type StatusFilter = 'active' | 'blocked' | 'completed' | 'all';

export const MaintenanceHub = () => {
  const { workOrders, activeOrders, blockedOrders, loading } = useWorkOrders();
  const { vehicles } = useLocationFilteredFleet();
  const { money } = useMoney();
  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active');
  const [selectedOrder, setSelectedOrder] = useState<WorkOrder | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [createPrefill, setCreatePrefill] = useState<Partial<CreateWorkOrderInput> | undefined>();

  const vehicleMap = useMemo(() => {
    return vehicles.reduce((acc, v) => {
      acc[v.id] = v;
      return acc;
    }, {} as Record<string, (typeof vehicles)[number]>);
  }, [vehicles]);

  // Deep-link: open specific work order
  useEffect(() => {
    const woId = searchParams.get('workOrderId');
    if (woId && workOrders.length > 0) {
      const wo = workOrders.find(w => w.id === woId);
      if (wo) setSelectedOrder(wo);
    }
  }, [searchParams, workOrders]);

  // Handle prefill from CheckInOut or task conversion via sessionStorage
  useEffect(() => {
    const prefillStr = sessionStorage.getItem('wo-prefill');
    if (prefillStr) {
      try {
        setCreatePrefill(JSON.parse(prefillStr));
        setShowCreate(true);
      } catch { /* ignore */ }
      sessionStorage.removeItem('wo-prefill');
    }
  }, []);

  // Listen for create-work-order event (from CheckInOut or task detail)
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail) {
        setCreatePrefill(detail);
        setShowCreate(true);
      }
    };
    window.addEventListener('create-work-order', handler);
    return () => window.removeEventListener('create-work-order', handler);
  }, []);

  const filteredOrders = useMemo(() => {
    let result = [...workOrders];

    if (statusFilter === 'active') {
      result = result.filter(wo => !['completed', 'cancelled'].includes(wo.status));
    } else if (statusFilter === 'blocked') {
      result = result.filter(wo => wo.status === 'blocked_parts' || wo.status === 'blocked_vendor');
    } else if (statusFilter === 'completed') {
      result = result.filter(wo => wo.status === 'completed');
    }

    if (search) {
      const q = search.toLowerCase();
      result = result.filter(wo => {
        const vehicle = vehicleMap[wo.vehicle_id];
        return wo.title.toLowerCase().includes(q) ||
          vehicle?.name?.toLowerCase().includes(q) ||
          vehicle?.make?.toLowerCase().includes(q) ||
          vehicle?.model?.toLowerCase().includes(q);
      });
    }

    result.sort((a, b) => {
      const aOverdue = a.due_at && isPast(new Date(a.due_at)) && !['completed', 'cancelled'].includes(a.status);
      const bOverdue = b.due_at && isPast(new Date(b.due_at)) && !['completed', 'cancelled'].includes(b.status);
      if (aOverdue && !bOverdue) return -1;
      if (!aOverdue && bOverdue) return 1;
      const pri: Record<string, number> = { urgent: 0, normal: 1, low: 2 };
      if ((pri[a.priority] ?? 1) !== (pri[b.priority] ?? 1)) return (pri[a.priority] ?? 1) - (pri[b.priority] ?? 1);
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });

    return result;
  }, [workOrders, statusFilter, search, vehicleMap]);

  if (loading) {
    return (
      // Flat rows on hairlines, the shape of the list that replaces them (the page header and tab bar
      // are already on screen above this tab).
      <div aria-hidden="true" className="divide-y divide-border/60 border-y border-border/60">
        {[0, 1, 2, 3].map(i => (
          <div key={i} className="flex items-center gap-4 py-4">
            <Skeleton className="h-14 w-14 sm:h-16 sm:w-24 rounded-md" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-4 w-48 max-w-full" />
              <Skeleton className="h-3 w-32 max-w-full" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  const filterTabs: { key: StatusFilter; label: string; count: number }[] = [
    { key: 'active', label: 'Active', count: activeOrders.length },
    { key: 'blocked', label: 'Blocked', count: blockedOrders.length },
    { key: 'completed', label: 'Completed', count: workOrders.filter(wo => wo.status === 'completed').length },
    { key: 'all', label: 'All', count: workOrders.length },
  ];

  return (
    <div className="space-y-6">
      {/* Filters on the left, the tab's one primary action on the right. The tab bar already names
          the page, so there is no second title here. */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter work orders">
          {filterTabs.map(tab => (
            <Button
              key={tab.key}
              variant="outline"
              size="sm"
              aria-pressed={statusFilter === tab.key}
              onClick={() => setStatusFilter(tab.key)}
              className={cn(
                'gap-1.5 h-10 lg:h-9 tabular-nums',
                statusFilter === tab.key && 'border-primary/40 bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary'
              )}
            >
              {tab.label}
              {tab.count > 0 && <span className="text-xs opacity-80">{tab.count}</span>}
            </Button>
          ))}
        </div>
        <Button onClick={() => { setCreatePrefill(undefined); setShowCreate(true); }}>
          <Plus className="h-4 w-4 mr-2" />
          New work order
        </Button>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="Search work orders or vehicles..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-10"
          aria-label="Search work orders"
        />
      </div>

      {/* Work Order List */}
      {filteredOrders.length === 0 ? (
        <EmptyState
          icon={Wrench}
          title={search ? 'No matching work orders' : 'No work orders yet'}
          description={search ? 'Try adjusting your search' : 'Create your first work order to start tracking maintenance'}
          action={!search ? { label: 'Create work order', onClick: () => setShowCreate(true) } : undefined}
        />
      ) : (
        // One surface, flat rows. The list scrolls with the page: the old fixed-height box clipped
        // orders it could not scroll to.
        <Card variant="flat" className="overflow-hidden divide-y divide-border/60">
            {filteredOrders.map(order => {
              const vehicle = vehicleMap[order.vehicle_id];
              const isOverdue = !!order.due_at && isPast(new Date(order.due_at)) && !['completed', 'cancelled'].includes(order.status);
              const statusLabel = workOrderStatusLabel(order.status);

              const isUrgent = order.priority === 'urgent';
              const tags = (
                <>
                  <span className={cn('text-xs whitespace-nowrap', STATUS_TEXT[order.status] ?? 'text-muted-foreground')}>
                    {statusLabel}
                  </span>
                  {isUrgent && (
                    <Badge variant="destructive" className="text-xs">{workOrderPriorityLabel(order.priority)}</Badge>
                  )}
                </>
              );

              return (
                <div
                  key={order.id}
                  className="p-4 cursor-pointer transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
                  onClick={() => setSelectedOrder(order)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedOrder(order);
                    }
                  }}
                  aria-label={`Work order: ${order.title}`}
                >
                  <div className="flex items-start sm:items-center gap-3 sm:gap-4">
                    <VehicleThumbnail
                      vehicleName={vehicle?.name || 'Unknown'}
                      imageUrl={vehicle?.image_url}
                      size="md"
                      className="w-14 h-14 sm:w-24 sm:h-16"
                    />

                    <div className="flex-1 min-w-0">
                      {/* A row title in the body face, like every other list's row title; not a heading. */}
                      <p className="row-title text-sm text-foreground line-clamp-2 sm:line-clamp-1">{order.title}</p>
                      <InlineList
                        className="mt-1 text-xs text-muted-foreground"
                        items={[
                          <span className="break-words">{vehicle?.name || 'Unknown vehicle'}</span>,
                          order.due_at && (
                            <span className={cn('inline-flex items-center gap-1 whitespace-nowrap', isOverdue && 'text-destructive-text font-medium')}>
                              <Clock className="h-3 w-3" aria-hidden="true" />
                              {workOrderDueLabel(order.due_at, isOverdue)}
                            </span>
                          ),
                          order.out_of_rotation && <span className="whitespace-nowrap">Out of service</span>,
                          order.estimate_cost && <span className="whitespace-nowrap tabular-nums">Est. {money(order.estimate_cost)}</span>,
                          order.actual_cost && <span className="whitespace-nowrap tabular-nums">Actual {money(order.actual_cost)}</span>,
                        ]}
                      />

                      {/* Phone: status (and Urgent) under the text instead of squeezing the title out. */}
                      <div className="flex flex-wrap items-center gap-2 mt-2 sm:hidden">{tags}</div>
                    </div>

                    <div className="hidden sm:flex flex-col items-end gap-1.5 flex-shrink-0">{tags}</div>

                    <ChevronRight className="h-4 w-4 text-muted-foreground flex-shrink-0 hidden sm:block" />
                  </div>
                </div>
              );
            })}
        </Card>
      )}

      {/* Work Order Detail Sheet */}
      <WorkOrderDetailSheet
        workOrder={selectedOrder}
        open={!!selectedOrder}
        onOpenChange={(open) => !open && setSelectedOrder(null)}
        vehicleMap={vehicleMap}
      />

      {/* Create Work Order Dialog */}
      <CreateWorkOrderDialog
        key={createPrefill ? JSON.stringify(createPrefill) : 'default'}
        open={showCreate}
        onOpenChange={setShowCreate}
        prefill={createPrefill}
      />
    </div>
  );
};