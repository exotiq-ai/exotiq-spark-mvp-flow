// Settings → Notifications: when Save may run.
// The form starts from built-in defaults. If the stored row failed to load and Save stayed enabled, one
// click upserted those defaults over the user's real preferences (including the Slack webhook).
export function canSavePreferences(state: { loading: boolean; loadFailed: boolean; saving: boolean }): boolean {
  return !state.loading && !state.loadFailed && !state.saving;
}
