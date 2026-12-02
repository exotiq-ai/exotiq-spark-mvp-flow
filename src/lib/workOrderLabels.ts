import { formatDistance } from 'date-fns';

// Labels for the Maintenance work-order list.

const PRIORITY_LABELS: Record<string, string> = {
  low: 'Low',
  normal: 'Normal',
  urgent: 'Urgent',
};

/** "urgent" → "Urgent"; an unknown stored value is shown in sentence case instead of raw. */
export function workOrderPriorityLabel(priority: string | null | undefined): string {
  if (!priority) return PRIORITY_LABELS.normal;
  if (PRIORITY_LABELS[priority]) return PRIORITY_LABELS[priority];
  const words = priority.replace(/_/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** "5 months overdue" for a late order, "Due in 3 days" for one that is still ahead. */
export function workOrderDueLabel(dueAt: string, isOverdue: boolean, now: Date = new Date()): string {
  const due = new Date(dueAt);
  if (isOverdue) return `${formatDistance(due, now)} overdue`;
  return `Due ${formatDistance(due, now, { addSuffix: true })}`;
}
