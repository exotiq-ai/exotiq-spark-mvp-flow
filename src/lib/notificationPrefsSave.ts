// Settings → Notifications saves each switch the moment it is flipped. The stored row is written whole (an
// upsert on user_id), so the write is "what is stored, with this one value changed", never a form that may
// hold other, unsaved edits.

/** The row to write: `current` with `key` set to `value`, for this user. */
export function withPreference<T extends { user_id: string }, K extends keyof T>(
  current: T,
  key: K,
  value: T[K],
  userId: string,
): T {
  return { ...current, [key]: value, user_id: userId };
}
