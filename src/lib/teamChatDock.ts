import { useSyncExternalStore } from 'react';

// Where the open team-chat panel floats (from 768 px up), so something else fixed to the bottom of the screen
// (the Settings save bar) can stay clear of it instead of being covered. Null when the panel is closed,
// minimised, or full screen on a phone.

export interface DockRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

let current: DockRect | null = null;
const listeners = new Set<() => void>();

const same = (a: DockRect | null, b: DockRect | null) =>
  a === b ||
  (a !== null &&
    b !== null &&
    Math.round(a.top) === Math.round(b.top) &&
    Math.round(a.left) === Math.round(b.left) &&
    Math.round(a.width) === Math.round(b.width) &&
    Math.round(a.height) === Math.round(b.height));

export function setTeamChatDock(rect: DockRect | null): void {
  if (same(current, rect)) return;
  current = rect;
  listeners.forEach((listener) => listener());
}

export function getTeamChatDock(): DockRect | null {
  return current;
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useTeamChatDock(): DockRect | null {
  return useSyncExternalStore(subscribe, getTeamChatDock, () => null);
}

/** The space kept between the save bar and the chat panel, and the least room the bar needs above it. */
const GAP = 12;
const MIN_ROOM_ABOVE = 140;
/** Below this panel width the bar's text and buttons go on two lines. */
const ROW_MIN_WIDTH = 480;

export type SaveBarPlacement =
  /** No panel in the way: the bar's own position. */
  | { kind: 'default' }
  /** Directly above the open panel, the same width, so neither covers the other. */
  | { kind: 'above-chat'; style: { bottom: number; right: number; width: number }; stacked: boolean }
  /** No room above the panel (a short window): the bar is drawn over the panel rather than under it. */
  | { kind: 'over-chat' };

export function saveBarPlacement(dock: DockRect | null, viewport: { width: number; height: number }): SaveBarPlacement {
  if (!dock || viewport.width < 768) return { kind: 'default' };
  if (dock.top < MIN_ROOM_ABOVE) return { kind: 'over-chat' };
  return {
    kind: 'above-chat',
    style: {
      bottom: Math.round(viewport.height - dock.top + GAP),
      right: Math.round(viewport.width - (dock.left + dock.width)),
      width: Math.round(dock.width),
    },
    stacked: dock.width < ROW_MIN_WIDTH,
  };
}
