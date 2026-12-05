/**
 * Which Pulse tabs a team sees.
 *
 * Telematics and Fleet Map show sample data (invented drivers, fixed map positions) until a telematics
 * provider is connected. A control that looks real but does nothing is hidden until it is real, so only a
 * demo team (`teams.is_demo_account`) is offered them; there they stay labelled as sample data.
 */

export const PULSE_TAB_IDS = ['now', 'attention', 'telematics', 'map'] as const;
export type PulseTabId = (typeof PULSE_TAB_IDS)[number];

const SAMPLE_DATA_TABS: ReadonlySet<PulseTabId> = new Set<PulseTabId>(['telematics', 'map']);

type TeamLike = { is_demo_account?: boolean | null } | null | undefined;

/** Only an explicit flag makes a demo team: no team, or a team still loading, is treated as a real one. */
export const isDemoTeam = (team: TeamLike): boolean => team?.is_demo_account === true;

export function visiblePulseTabIds(team: TeamLike): PulseTabId[] {
  const demo = isDemoTeam(team);
  return PULSE_TAB_IDS.filter((id) => demo || !SAMPLE_DATA_TABS.has(id));
}

/**
 * The tab to show for a requested one. A hidden or unknown tab (an old link, state kept from a demo team
 * after switching to a real one) falls back to the first visible tab, never to an empty page.
 */
export function resolvePulseTab(requested: string | null | undefined, visible: readonly PulseTabId[]): PulseTabId {
  return visible.find((id) => id === requested) ?? visible[0] ?? PULSE_TAB_IDS[0];
}
