// Home's "Recent activity": runs of the same event (six booking requests from the booking site in a
// row) are one line with their references, not six identical lines.

import { describeActivity, type ActivityLike } from "@/lib/dashboardActivity";

export interface GroupableActivity extends ActivityLike {
  id: string;
  created_at?: string | null;
}

export interface ActivityGroup {
  key: string;
  activityType: string;
  /** Who did it; null for an event nobody on the team performed (a request from the booking site). */
  actor: string | null;
  text: string;
  /** Booking references of every event in the run, newest first. */
  refs: string[];
  /** The booking to open when the run is a single event about a booking. */
  bookingId: string | null;
  count: number;
  /** The newest event's time. */
  createdAt: string | null;
}

export function groupActivities(activities: readonly GroupableActivity[]): ActivityGroup[] {
  const groups: ActivityGroup[] = [];
  for (const activity of activities) {
    const line = describeActivity(activity);
    const last = groups[groups.length - 1];
    if (last && last.actor === line.actor && last.text === line.text) {
      last.count += 1;
      if (line.detail) last.refs.push(line.detail);
      last.bookingId = null;
      continue;
    }
    groups.push({
      key: activity.id,
      activityType: activity.activity_type,
      actor: line.actor,
      text: line.text,
      refs: line.detail ? [line.detail] : [],
      bookingId: line.bookingId,
      count: 1,
      createdAt: activity.created_at ?? null,
    });
  }
  return groups;
}

/** "BK-03634", "BK-03634 and BK-03633", "BK-03634 and 5 more". */
export function activityRefsText(refs: readonly string[], count: number): string | null {
  if (count <= 1) return refs[0] ?? null;
  if (refs.length === 0) return `${count} of these`;
  if (count === 2 && refs.length === 2) return `${refs[0]} and ${refs[1]}`;
  return `${refs[0]} and ${count - 1} more`;
}
