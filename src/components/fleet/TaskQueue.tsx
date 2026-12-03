import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { ShowMoreRow } from '@/components/dashboard/ShowMoreRow';
import { showMoreSlice } from '@/lib/showMore';
import {
  CheckCircle2,
  Clock,
  User,
  Droplets,
  Fuel,
  ClipboardCheck,
  Wrench,
  LogIn,
  LogOut,
  Sparkles,
  AlertCircle,
  ChevronRight,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { VehicleTask, TaskType, TaskPriority } from '@/hooks/useFleetTasks';
import { formatDistanceToNow } from 'date-fns';

interface TaskQueueProps {
  tasks: VehicleTask[];
  vehicleMap: Record<string, { name: string }>;
  onCompleteTask: (taskId: string) => void;
  onClaimTask: (taskId: string) => void;
  onViewTask: (task: VehicleTask) => void;
  showClaimButton?: boolean;
  title?: string;
  emptyMessage?: string;
  compact?: boolean;
}

const TASK_TYPE_CONFIG: Record<TaskType, { icon: React.ComponentType<{ className?: string }>; color: string }> = {
  wash: { icon: Droplets, color: 'text-muted-foreground' },
  fuel: { icon: Fuel, color: 'text-muted-foreground' },
  inspection: { icon: ClipboardCheck, color: 'text-muted-foreground' },
  maintenance: { icon: Wrench, color: 'text-muted-foreground' },
  check_in: { icon: LogIn, color: 'text-muted-foreground' },
  check_out: { icon: LogOut, color: 'text-muted-foreground' },
  detail: { icon: Sparkles, color: 'text-muted-foreground' },
  repair: { icon: Wrench, color: 'text-muted-foreground' },
  other: { icon: AlertCircle, color: 'text-muted-foreground' },
};

/**
 * Rows listed at first and added per "Show N more". Three (about 200 px), with the view switch on the
 * search row from lg, put the first row of cars at y ≈ 785 at 1440 × 900; five pushed it below the fold.
 */
export const TASK_QUEUE_STEP = 3;

const PRIORITY_CONFIG: Record<TaskPriority, { label: string; color: string; bg: string }> = {
  low: { label: 'Low', color: 'text-muted-foreground', bg: 'bg-muted' },
  normal: { label: 'Normal', color: 'text-foreground', bg: 'bg-secondary' },
  urgent: { label: 'Urgent', color: 'text-destructive-text', bg: 'bg-destructive/10' },
};

export const TaskQueue = ({
  tasks,
  vehicleMap,
  onCompleteTask,
  onClaimTask,
  onViewTask,
  showClaimButton = false,
  title = 'Tasks',
  emptyMessage = 'No tasks',
  compact = false,
}: TaskQueueProps) => {
  const [visibleCount, setVisibleCount] = useState(TASK_QUEUE_STEP);

  if (tasks.length === 0) {
    return (
      <Card className="p-6 text-center">
        <div className="flex flex-col items-center gap-2 text-muted-foreground">
          <CheckCircle2 className="h-8 w-8 text-success-text" />
          <p className="text-sm">{emptyMessage}</p>
        </div>
      </Card>
    );
  }

  // Urgent first, then normal, then low; the page grows with the list (no inner scroll box).
  const ordered = [
    ...tasks.filter(t => t.priority === 'urgent'),
    ...tasks.filter(t => t.priority === 'normal'),
    ...tasks.filter(t => t.priority === 'low'),
  ];
  const { shown, nextStep } = showMoreSlice(ordered, visibleCount, { step: TASK_QUEUE_STEP });

  const renderTask = (task: VehicleTask) => {
    const typeConfig = TASK_TYPE_CONFIG[task.task_type] || TASK_TYPE_CONFIG.other;
    const priorityConfig = PRIORITY_CONFIG[task.priority];
    const TaskIcon = typeConfig.icon;
    const vehicleName = vehicleMap[task.vehicle_id]?.name || 'Unknown vehicle';
    const dueText = task.due_at 
      ? formatDistanceToNow(new Date(task.due_at), { addSuffix: true })
      : null;

    return (
      <motion.div
        key={task.id}
        layout
        initial={false}
        exit={{ opacity: 0 }}
      >
        {/* A flat row in the queue's one surface, not a card per task. The row is a container, not a
            button: the title is the button, its ::after stretched over the row, and Claim and Done sit
            beside it above that area (a button may not hold another button). */}
        <div
          // One emphasis per row: an urgent task carries the "Urgent" pill, not a red wash as well.
          className={cn(
            'relative p-3 cursor-pointer transition-colors hover:bg-muted/40',
            compact && 'p-2'
          )}
          onClick={() => onViewTask(task)}
        >
          <div className="flex items-center gap-3">
            {/* Task Type Icon */}
            <div className={cn(
              'p-2 rounded-lg bg-muted flex-shrink-0',
              compact && 'p-1.5'
            )}>
              <TaskIcon className={cn('h-4 w-4', typeConfig.color)} />
            </div>

            {/* Task Info */}
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                {/* The row's button: named for the task and its car, it covers the whole row. */}
                <button
                  type="button"
                  aria-label={`Open task: ${task.title}, ${vehicleName}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onViewTask(task);
                  }}
                  className={cn(
                    'row-title min-w-0 truncate text-left text-foreground focus-visible:outline-none',
                    "after:absolute after:inset-0 after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-primary",
                    compact && 'text-sm'
                  )}
                >
                  {task.title}
                </button>
                {task.priority === 'urgent' && (
                  <Badge variant="destructive" className="text-xs px-1.5">
                    Urgent
                  </Badge>
                )}
              </div>
              <div className="flex items-center gap-2 text-xs text-muted-foreground mt-0.5">
                <span className="truncate min-w-0">{vehicleName}</span>
                {dueText && (
                  <>
                    <span aria-hidden="true" className="shrink-0">·</span>
                    {/* The due time stays on one line; the car's name is the part that gives way. */}
                    <span className="flex items-center gap-1 whitespace-nowrap shrink-0">
                      <Clock className="h-3 w-3" />
                      {dueText}
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* Actions: siblings of the row's button, raised above its stretched area. */}
            <div className="relative z-10 flex items-center gap-2 flex-shrink-0">
              {showClaimButton && !task.assigned_to && (
                <Button
                  variant="outline"
                  size="sm"
                  className="h-10 lg:h-8 text-xs"
                  onClick={(e) => {
                    e.stopPropagation();
                    onClaimTask(task.id);
                  }}
                >
                  <User className="h-3 w-3 mr-1" />
                  Claim
                </Button>
              )}
              
              {task.status === 'in_progress' && (
                <Button
                  variant="outline"
                  size="sm"
                  className="h-10 lg:h-8 text-xs"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCompleteTask(task.id);
                  }}
                >
                  <CheckCircle2 className="h-3 w-3 mr-1" />
                  Done
                </Button>
              )}

              <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
          </div>
        </div>
      </motion.div>
    );
  };

  return (
    <section className="space-y-3">
      {title && (
        // The count sits beside the heading, as on Recent inspections.
        <div className="flex items-baseline gap-2">
          <h2 className="section-title text-foreground">{title}</h2>
          <span
            className="text-sm text-muted-foreground tabular-nums"
            aria-label={`${tasks.length} ${tasks.length === 1 ? 'task' : 'tasks'}`}
          >
            {tasks.length}
          </span>
        </div>
      )}

      <div className="overflow-hidden rounded-lg border border-border/60 bg-card">
        <div className="divide-y divide-border/60">
          <AnimatePresence mode="popLayout">
            {shown.map(renderTask)}
          </AnimatePresence>
        </div>
        <ShowMoreRow
          className="border-t border-border/60"
          nextStep={nextStep}
          shown={shown.length}
          total={ordered.length}
          noun="tasks"
          onShowMore={() => setVisibleCount(c => c + TASK_QUEUE_STEP)}
        />
      </div>
    </section>
  );
};
