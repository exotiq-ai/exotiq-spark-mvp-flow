import { motion, AnimatePresence } from 'framer-motion';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { ScrollArea } from '@/components/ui/scroll-area';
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

  // Group tasks by priority
  const urgentTasks = tasks.filter(t => t.priority === 'urgent');
  const normalTasks = tasks.filter(t => t.priority === 'normal');
  const lowTasks = tasks.filter(t => t.priority === 'low');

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
        {/* A flat row in the queue's one surface, not a card per task. */}
        <div
          role="button"
          tabIndex={0}
          aria-label={`Open task: ${task.title}, ${vehicleName}`}
          className={cn(
            'p-3 cursor-pointer transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary',
            task.priority === 'urgent' && 'bg-destructive/5 hover:bg-destructive/10',
            compact && 'p-2'
          )}
          onClick={() => onViewTask(task)}
          onKeyDown={(e) => {
            if (e.target !== e.currentTarget) return;
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onViewTask(task);
            }
          }}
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
                {/* A row title, not a heading: the row's own name already announces it. */}
                <p className={cn(
                  'font-medium text-foreground truncate',
                  compact && 'text-sm'
                )}>
                  {task.title}
                </p>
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

            {/* Actions */}
            <div className="flex items-center gap-2 flex-shrink-0">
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

              <ChevronRight className="h-4 w-4 text-muted-foreground" />
            </div>
          </div>
        </div>
      </motion.div>
    );
  };

  return (
    <div className="space-y-4">
      {title && (
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-foreground">{title}</h2>
          <span className="text-sm text-muted-foreground tabular-nums">{tasks.length}</span>
        </div>
      )}

      <ScrollArea className="max-h-[400px]">
        <div className="divide-y divide-border/60 overflow-hidden rounded-lg border border-border/60 bg-card">
          <AnimatePresence mode="popLayout">
            {/* Urgent first */}
            {urgentTasks.map(renderTask)}
            
            {/* Then normal */}
            {normalTasks.map(renderTask)}
            
            {/* Then low */}
            {lowTasks.map(renderTask)}
          </AnimatePresence>
        </div>
      </ScrollArea>
    </div>
  );
};
