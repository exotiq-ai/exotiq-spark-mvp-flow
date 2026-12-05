/**
 * The session timeout is a personal setting: src/hooks/useSessionHealth.ts reads it for the signed-in person
 * from their own user_settings row, category "team", key "sessionTimeout" (minutes), and starts from 60 minutes
 * when nothing is stored. It was first saved from Team Hub, which is why the category is "team"; the place it is
 * edited moved to Settings → My Account, the row and key did not, so values saved earlier keep working.
 */
export const SESSION_TIMEOUT_CATEGORY = 'team' as const;
export const DEFAULT_SESSION_TIMEOUT_MINUTES = 60;

const STANDARD_MINUTES = [15, 30, 60, 120, 480];

/** Minutes for a stored value, read the way the sign-in check reads it; the default when it is unusable. */
export function sessionTimeoutMinutes(stored: unknown): number {
  const minutes = parseInt(String(stored || DEFAULT_SESSION_TIMEOUT_MINUTES), 10);
  return Number.isFinite(minutes) && minutes > 0 ? minutes : DEFAULT_SESSION_TIMEOUT_MINUTES;
}

/** "30 minutes", "1 hour", "8 hours". */
export function sessionTimeoutLabel(minutes: number): string {
  if (minutes >= 60 && minutes % 60 === 0) {
    const hours = minutes / 60;
    return `${hours} ${hours === 1 ? 'hour' : 'hours'}`;
  }
  return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
}

/** The choices on offer; a stored value outside the standard ones is listed too, so it is never shown blank. */
export function sessionTimeoutOptions(currentMinutes: number): { value: string; label: string }[] {
  const all = STANDARD_MINUTES.includes(currentMinutes) ? STANDARD_MINUTES : [...STANDARD_MINUTES, currentMinutes];
  return [...all].sort((a, b) => a - b).map((m) => ({ value: String(m), label: sessionTimeoutLabel(m) }));
}

/** The stored settings with a new timeout: every other key saved in that row is kept as it was. */
export function withSessionTimeout<T extends object>(stored: T, minutes: string): T & { sessionTimeout: string } {
  return { ...stored, sessionTimeout: minutes };
}
