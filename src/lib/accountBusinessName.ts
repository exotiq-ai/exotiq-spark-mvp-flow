import { moduleIdToPath } from '@/lib/moduleRoutes';
import type { AppRole } from '@/hooks/useUserRole';

/** Settings → Business: the one place the business name is edited. */
export const BUSINESS_SETTINGS_PATH = moduleIdToPath('settings', { tab: 'business' });

export interface AccountBusinessName {
  /** The team's business name, or null when there is none to show yet. */
  name: string | null;
  /** Where to change it, or null for a role that cannot open Settings → Business. */
  changePath: string | null;
}

/**
 * What Settings → My Account shows for the business name.
 * The name is the team's (teams.name, edited in Settings → Business), never a per-person copy, so two
 * teammates cannot see two different names. Only an owner or admin can open Business, so only they get the link.
 */
export function accountBusinessName(input: {
  role: AppRole | null | undefined;
  teamName: string | null | undefined;
}): AccountBusinessName {
  const name = (input.teamName ?? '').trim() || null;
  const canOpenBusiness = input.role === 'owner' || input.role === 'admin';
  return { name, changePath: canOpenBusiness ? BUSINESS_SETTINGS_PATH : null };
}
