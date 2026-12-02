// Small wording helpers for the booking lists on the Bookings overview.

/**
 * The quiet line beside a list title: "3 · $4,200 booked". Null when the list is empty, so an empty
 * list shows no "0" badge.
 */
export function bookingListSummary(count: number, detail?: string | null): string | null {
  if (count <= 0) return null;
  return detail ? `${count} · ${detail}` : String(count);
}

/** How long a rental runs, in words: "1 day", "3 days". Part-days count as a day. */
export function rentalLengthLabel(start: string | Date, end: string | Date): string {
  const ms = new Date(end).getTime() - new Date(start).getTime();
  const days = Number.isFinite(ms) ? Math.max(1, Math.ceil(ms / (1000 * 60 * 60 * 24))) : 1;
  return `${days} ${days === 1 ? 'day' : 'days'}`;
}
