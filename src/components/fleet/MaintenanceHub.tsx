import { useState, useMemo, useEffect } from 'react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { VehicleThumbnail } from '@/components/common/VehicleThumbnail';
import { EmptyState } from '@/components/common/EmptyState';
import { SkeletonVehicleCard } from '@/components/ui/skeleton-specialized';
import { useWorkOrders, WorkOrder, type CreateWorkOrderInput } from '@/hooks/useWorkOrders';
import { useLocationFilteredFleet } from '@/hooks/useLocationFilteredFleet';
import { useSearchParams } from 'react-router-dom';
import { WorkOrderDetailSheet } from './WorkOrderDetailSheet';
import { CreateWorkOrderDialog } from './CreateWorkOrderDialog';
import {
  Plus, Search, Wrench, Clock, Ban, ChevronRight,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { isPast } from 'date-fns';
import { workOrderDueLabel, workOrderPriorityLabel, workOrderStatusLabel } from '@/lib/workOrderLabels';

const STATUS_COLORS: Record<string, string> = {
  new: 'bg-primary/10 text-primary border-primary/30',
  triaged: 'bg-warning/10 text-warning-text border-warning/30',
  scheduled: 'bg-primary/10 text-primary border-primary/30',
  in_progress: 'bg-primary/10 text-primary border-primary/30',
  blocked_parts: 'bg-destructive/10 text-destructive-text border-destructive/30',
  blocked_vendor: 'bg-destructive/10 text-destructive-text border-destructive/30',
  qa_review: 'bg-warning/10 text-warning-text border-warning/30',
  completed: 'bg-success/10 text-success-text border-success/30',
  cancelled: 'bg-muted text-muted-foreground border-border',
};

// Normal is the default and gets no badge: a badge is for a priority that stands out.
const PRIORITY_COLORS: Record<string, string> = {
  low: 'bg-muted text-muted-foreground',
  urgent: 'bg-destructive/10 text-destructive-text',
};

type StatusFilter = 'active' | 'blocked' | 'completed' | 'all';

export const MaintenanceHub = () => {
  const { workOrders, activeOrders, blockedOrders, loading } = useWorkOrders();
  const { vehicles } = useLocationFilteredFleet();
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
      <div className="space-y-4">
        {[1, 2, 3].map(i => <SkeletonVehicleCard key={i} />)}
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
              const isBlocked = order.status === 'blocked_parts' || order.status === 'blocked_vendor';

              const badges = (
                <>
                  <Badge variant="outline" className={cn('text-xs', STATUS_COLORS[order.status] || '')}>
                    {statusLabel}
                  </Badge>
                  {PRIORITY_COLORS[order.priority] && (
                    <Badge variant="outline" className={cn('text-xs border-transparent', PRIORITY_COLORS[order.priority])}>
                      {workOrderPriorityLabel(order.priority)}
                    </Badge>
                  )}
                </>
              );

              return (
                <div
                  key={order.id}
                  className={cn(
                    'p-4 cursor-pointer transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary',
                    isOverdue && 'bg-destructive/5 hover:bg-destructive/10',
                    isBlocked && !isOverdue && 'bg-warning/5 hover:bg-warning/10'
                  )}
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
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        {/* A row title in the body face, like every other list's row title; not a heading. */}
                        <p className="font-medium text-foreground line-clamp-2 sm:line-clamp-1 min-w-0">{order.title}</p>
                        {order.out_of_rotation && (
                          <Badge variant="outline" className="text-xs border-warning/50 text-warning-text flex-shrink-0">
                            <Ban className="h-3 w-3 mr-1" />
                            Out of service
                          </Badge>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground mt-1">
                        <span className="min-w-0 break-words">{vehicle?.name || 'Unknown vehicle'}</span>
                        {order.due_at && (
                          <span className={cn('flex items-center gap-1 whitespace-nowrap', isOverdue && 'text-destructive-text font-medium')}>
                            <Clock className="h-3 w-3" />
                            {workOrderDueLabel(order.due_at, isOverdue)}
                          </span>
                        )}
                      </div>

                      {(order.estimate_cost || order.actual_cost) && (
                        <div className="flex flex-wrap gap-x-4 gap-y-0.5 mt-1 text-xs text-muted-foreground tabular-nums">
                          {order.estimate_cost && <span>Est: ${Number(order.estimate_cost).toLocaleString()}</span>}
                          {order.actual_cost && <span>Actual: ${Number(order.actual_cost).toLocaleString()}</span>}
                        </div>
                      )}

                      {/* Phone: status and priority wrap under the text instead of squeezing the title out. */}
                      <div className="flex flex-wrap gap-1.5 mt-2 sm:hidden">{badges}</div>
                    </div>

                    <div className="hidden sm:flex flex-col items-end gap-1.5 flex-shrink-0">{badges}</div>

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