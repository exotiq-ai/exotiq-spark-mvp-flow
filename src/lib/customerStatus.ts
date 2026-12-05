// A customer's status is shown only when it is the exception. Almost every customer is active, and
// a green "Active" pill on every row said nothing while it cost the name column its room.

export type CustomerStatusTone = 'vip' | 'flagged' | 'inactive';

export interface CustomerStatusBadgeInfo {
  label: 'VIP' | 'Flagged' | 'Inactive';
  tone: CustomerStatusTone;
}

/** The badge for a stored customer status, or null for the normal (active) state. */
export function customerStatusBadge(status: string | null | undefined): CustomerStatusBadgeInfo | null {
  switch ((status ?? '').trim().toLowerCase()) {
    case 'vip':
      return { label: 'VIP', tone: 'vip' };
    case 'blacklisted':
    case 'flagged':
    case 'blocked':
      return { label: 'Flagged', tone: 'flagged' };
    case 'inactive':
      return { label: 'Inactive', tone: 'inactive' };
    default:
      return null;
  }
}
