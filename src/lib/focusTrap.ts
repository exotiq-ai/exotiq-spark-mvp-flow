/**
 * Keeping keyboard focus inside a panel drawn over the page (the tablet sidebar overlay).
 *
 * `focusTrapTarget` is the pure rule: given how many focusable elements the panel has, which one
 * has focus (-1 = focus is outside the panel) and whether Shift is held, it returns the index to
 * move focus to, or null to let the browser's own Tab step happen inside the panel.
 */
export function focusTrapTarget(count: number, activeIndex: number, shift: boolean): number | null {
  if (count <= 0) return null;
  if (activeIndex < 0) return shift ? count - 1 : 0;
  if (!shift && activeIndex === count - 1) return 0;
  if (shift && activeIndex === 0) return count - 1;
  return null;
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Handles one Tab keydown for `container`; call it from a keydown listener. */
export function trapTabKey(container: HTMLElement, event: KeyboardEvent): void {
  if (event.key !== "Tab") return;
  const items = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE));
  const active = document.activeElement as HTMLElement | null;
  const index = active ? items.indexOf(active) : -1;
  const target = focusTrapTarget(items.length, index, event.shiftKey);
  if (target === null) return;
  event.preventDefault();
  items[target]?.focus();
}
