/**
 * Central mapping between internal module IDs and URL path segments.
 * Single source of truth for all dashboard routing.
 */

const MODULE_TO_SEGMENT: Record<string, string> = {
  dashboard: '',
  book: 'bookings',
  customers: 'customers',
  fleet: 'fleet',
  pulse: 'pulse',
  motoriq: 'motoriq',
  core: 'fleetcopilot',
  vault: 'vault',
  margin: 'margin',
  settings: 'settings',
  'team-hub': 'team-hub',
  messages: 'messages',
};

const SEGMENT_TO_MODULE: Record<string, string> = Object.fromEntries(
  Object.entries(MODULE_TO_SEGMENT)
    .filter(([_, seg]) => seg !== '')
    .map(([mod, seg]) => [seg, mod])
);

// Legacy aliases
SEGMENT_TO_MODULE['optimize'] = 'motoriq';
SEGMENT_TO_MODULE['activity'] = 'team-hub';

export const MODULE_TITLES: Record<string, string> = {
  dashboard: 'Dashboard | Exotiq.ai',
  book: 'Bookings | Exotiq.ai',
  customers: 'Customers | Exotiq.ai',
  fleet: 'Fleet | Exotiq.ai',
  pulse: 'Pulse Analytics | Exotiq.ai',
  motoriq: 'MotorIQ | Exotiq.ai',
  core: 'FleetCopilot™ | Exotiq.ai',
  vault: 'Vault | Exotiq.ai',
  margin: 'Margin | Exotiq.ai',
  settings: 'Settings | Exotiq.ai',
  'team-hub': 'Team Hub | Exotiq.ai',
  messages: 'Messages | Exotiq.ai',
};

/**
 * Convert a module ID to its dashboard path.
 * e.g. "book" → "/dashboard/bookings"
 */
export function moduleIdToPath(moduleId: string, queryParams?: Record<string, string>): string {
  const segment = MODULE_TO_SEGMENT[moduleId] ?? moduleId;
  const base = segment ? `/dashboard/${segment}` : '/dashboard';
  if (queryParams && Object.keys(queryParams).length > 0) {
    const params = new URLSearchParams(queryParams).toString();
    return `${base}?${params}`;
  }
  return base;
}

/**
 * Extract the module ID from a pathname.
 * e.g. "/dashboard/bookings" → "book", "/dashboard" → "dashboard"
 */
export function pathToModuleId(pathname: string): string {
  const match = pathname.match(/^\/dashboard\/?([^/?]*)/);
  if (!match || !match[1]) return 'dashboard';
  return SEGMENT_TO_MODULE[match[1]] ?? match[1];
}

/** Short page name for a module ("Fleet"), from MODULE_TITLES so the two never drift apart. */
export function moduleLabel(moduleId: string): string {
  const title = MODULE_TITLES[moduleId];
  return title ? title.replace(' | Exotiq.ai', '') : 'Dashboard';
}

/** Modules that are a panel over the page rather than a page of their own. */
const PANEL_MODULES = new Set(['messages']);

/** True when the module id has a page of its own under /dashboard. */
export function isRoutedModule(moduleId: string): boolean {
  return moduleId in MODULE_TO_SEGMENT && !PANEL_MODULES.has(moduleId);
}

export interface ModuleRouteAction {
  /** Open the team chat panel. */
  openChat: boolean;
  /** Replace the address with this path, or null to stay. */
  redirectTo: string | null;
}

/**
 * What the shell does for the module in the address bar.
 * - "messages" has no page: team chat is a panel, so open it and show the dashboard behind it.
 * - An address with no page behind it (an old bookmark, a mistyped link) goes to the dashboard,
 *   rather than drawing the dashboard under a wrong address and page name.
 */
export function moduleRouteAction(moduleId: string): ModuleRouteAction {
  if (moduleId === 'messages') return { openChat: true, redirectTo: '/dashboard' };
  if (!isRoutedModule(moduleId)) return { openChat: false, redirectTo: '/dashboard' };
  return { openChat: false, redirectTo: null };
}
