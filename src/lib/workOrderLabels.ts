import { formatDistance } from 'date-fns';

// Labels for the Maintenance work-order list.

const PRIORITY_LABELS: Record<string, string> = {
  low: 'Low',
  normal: 'Normal',
  urgent: 'Urgent',
};

/** A stored key as words in sentence case: "status_changed" → "Status changed". Never the raw key. */
export function sentenceCaseKey(key: string | null | undefined): string {
  const words = (key ?? '').replace(/_/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** "urgent" → "Urgent"; an unknown stored value is shown in sentence case instead of raw. */
export function workOrderPriorityLabel(priority: string | null | undefined): string {
  if (!priority) return PRIORITY_LABELS.normal;
  if (PRIORITY_LABELS[priority]) return PRIORITY_LABELS[priority];
  return sentenceCaseKey(priority);
}

/** "5 months overdue" for a late order, "Due in 3 days" for one that is still ahead. */
export function workOrderDueLabel(dueAt: string, isOverdue: boolean, now: Date = new Date()): string {
  const due = new Date(dueAt);
  if (isOverdue) return `${formatDistance(due, now)} overdue`;
  return `Due ${formatDistance(due, now, { addSuffix: true })}`;
}

// Work-order statuses as they are shown: sentence case, "QA" kept as the abbreviation it is.
const STATUS_LABELS: Record<string, string> = {
  new: 'New',
  triaged: 'Triaged',
  scheduled: 'Scheduled',
  in_progress: 'In progress',
  blocked_parts: 'Blocked: parts',
  blocked_vendor: 'Blocked: vendor',
  qa_review: 'QA review',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

/** "in_progress" → "In progress"; an unknown stored value in sentence case, never the raw key. */
export function workOrderStatusLabel(status: string | null | undefined): string {
  if (status && STATUS_LABELS[status]) return STATUS_LABELS[status];
  return sentenceCaseKey(status);
}
