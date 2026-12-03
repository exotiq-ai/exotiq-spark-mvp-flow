/**
 * The phone's bottom bar: Home / Bookings / Fleet / More.
 *
 * One place for the rules the bar, the More sheet and the floating "+" share:
 * which tabs a role gets, which tab is lit for the page on screen, what More lists,
 * and where the "+" is drawn. No React and no icons here, so it can be tested on its own.
 */

/** The roles a page can ask for, as in the sidebar's `minRole`. */
export type PhoneNavMinRole = 'admin' | 'manager' | 'operator' | 'viewer';

export type PhoneTabId = 'dashboard' | 'book' | 'fleet';

export interface PhoneNavTab {
  id: PhoneTabId;
  /** The page's sidebar name ("Bookings", "Fleet"); the dashboard is "Home" on the phone. */
  label: string;
  /** Lowest role that sees the tab; the same value the sidebar gives the page. */
  minRole?: PhoneNavMinRole;
}

const TABS: readonly PhoneNavTab[] = [
  { id: 'dashboard', label: 'Home' },
  { id: 'book', label: 'Bookings', minRole: 'operator' },
  { id: 'fleet', label: 'Fleet', minRole: 'operator' },
];

/**
 * The tabs in front of "More" for this user. `can` is `hasRoleOrHigher` from useUserRole,
 * the check the sidebar filters with, so a role never gets a tab the sidebar hides.
 * While the role is still being fetched every tab is kept: most users get all of them,
 * and a bar that grows from two tabs to four on every load is worse than one that
 * shrinks once for a view-only user.
 */
export function phoneNavTabs(
  can: (minRole: PhoneNavMinRole) => boolean,
  options: { roleLoading?: boolean } = {},
): PhoneNavTab[] {
  if (options.roleLoading) return [...TABS];
  return TABS.filter((tab) => !tab.minRole || can(tab.minRole));
}

/** Which tab is lit: the page's own tab, or "more" for every page that has none in `tabs`. */
export function activePhoneTab(moduleId: string, tabs: readonly PhoneNavTab[]): PhoneTabId | 'more' {
  const own = tabs.find((tab) => tab.id === moduleId);
  return own ? own.id : 'more';
}

export interface PhoneMoreItem {
  id: string;
  /** The page's sidebar name. */
  label: string;
}

export interface PhoneMoreGroup {
  id: 'operations' | 'intelligence' | 'team' | 'management';
  label: string;
  items: PhoneMoreItem[];
}

/**
 * What the More sheet lists: the sidebar's groups, in the sidebar's order, without the pages
 * that have a tab of their own (Dashboard, Bookings, Fleet). A group left empty is dropped.
 */
export function phoneMoreGroups(show: { margin: boolean; teamHub: boolean; superAdmin: boolean }): PhoneMoreGroup[] {
  const groups: PhoneMoreGroup[] = [
    {
      id: 'operations',
      label: 'Operations',
      items: [
        { id: 'customers', label: 'Customers' },
        { id: 'pulse', label: 'Pulse' },
      ],
    },
    {
      id: 'intelligence',
      label: 'Intelligence',
      items: [
        { id: 'motoriq', label: 'MotorIQ' },
        { id: 'core', label: 'FleetCopilot™' },
        { id: 'vault', label: 'Vault' },
        ...(show.margin ? [{ id: 'margin', label: 'Margin' }] : []),
      ],
    },
    {
      id: 'team',
      label: 'Team',
      items: show.teamHub ? [{ id: 'team-hub', label: 'Team Hub' }] : [],
    },
    {
      id: 'management',
      label: 'Management',
      items: [
        { id: 'settings', label: 'Settings' },
        ...(show.superAdmin ? [{ id: 'super-admin', label: 'Super Admin' }] : []),
      ],
    },
  ];
  return groups.filter((group) => group.items.length > 0);
}

/**
 * Pages where the floating "+" is not drawn. The "+" does one thing, start a booking, so it is
 * left out wherever the page already has its own primary action in the header or where it would
 * sit on top of that page's main control:
 * - Bookings: "New Booking" sits above all three tabs.
 * - Fleet: "Add Vehicle" is in the header on every view.
 * - Customers: the header has "Add", and the "+" covered the status column of the list.
 * - FleetCopilot: the page's one action is "Start conversation", and the "+" sat on its end.
 * - Settings: nothing to add.
 * - Home: the brief's alerts and links are the page's actions (owner decision, council round 4).
 * - Team Hub: its own action is "Invite member"; a booking "+" there was a second filled button for
 *   an unrelated task, over the last row of the activity feed.
 * - Vault and Margin: each has its own create action ("Upload", "New claim", "Add expense"); the
 *   booking "+" was a second filled button that crossed their amounts and row actions (round 5).
 * It stays on Pulse and MotorIQ, which have no primary action of their own.
 */
const NO_FAB = new Set(['dashboard', 'book', 'fleet', 'customers', 'core', 'settings', 'team-hub', 'vault', 'margin']);

export function showPhoneFab(moduleId: string): boolean {
  return !NO_FAB.has(moduleId);
}

/** The lowest role that can start a booking, and so the lowest role that gets the "+". */
export const PHONE_FAB_MIN_ROLE: PhoneNavMinRole = 'operator';
