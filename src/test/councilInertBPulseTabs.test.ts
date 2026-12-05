import { describe, expect, it } from 'vitest';
import { isDemoTeam, resolvePulseTab, visiblePulseTabIds } from '@/lib/pulseTabs';

// Council round 1, owner decision: a control that looks real but does nothing is hidden until it is real.
// Pulse → Telematics and Pulse → Fleet Map show sample data, so only a demo team sees them.

describe('which Pulse tabs a team sees', () => {
  it('a real team sees only the tabs backed by its own data', () => {
    expect(visiblePulseTabIds({ is_demo_account: false })).toEqual(['now', 'attention']);
  });

  it('a demo team keeps the sample-data tabs, in the original order', () => {
    expect(visiblePulseTabIds({ is_demo_account: true })).toEqual(['now', 'attention', 'telematics', 'map']);
  });

  it('an unknown team is treated as a real one: no flag, a null flag and no team all hide the sample tabs', () => {
    expect(visiblePulseTabIds({})).toEqual(['now', 'attention']);
    expect(visiblePulseTabIds({ is_demo_account: null })).toEqual(['now', 'attention']);
    expect(visiblePulseTabIds(null)).toEqual(['now', 'attention']);
    expect(visiblePulseTabIds(undefined)).toEqual(['now', 'attention']);
  });

  it('only an explicit true marks a demo team', () => {
    expect(isDemoTeam({ is_demo_account: true })).toBe(true);
    expect(isDemoTeam({ is_demo_account: false })).toBe(false);
    expect(isDemoTeam({ is_demo_account: null })).toBe(false);
    expect(isDemoTeam(null)).toBe(false);
  });
});

describe('which Pulse tab is shown', () => {
  const real = visiblePulseTabIds({ is_demo_account: false });
  const demo = visiblePulseTabIds({ is_demo_account: true });

  it('a visible tab is shown as asked', () => {
    expect(resolvePulseTab('attention', real)).toBe('attention');
    expect(resolvePulseTab('map', demo)).toBe('map');
    expect(resolvePulseTab('telematics', demo)).toBe('telematics');
  });

  it('a hidden tab falls back to the first tab instead of an empty page', () => {
    expect(resolvePulseTab('map', real)).toBe('now');
    expect(resolvePulseTab('telematics', real)).toBe('now');
  });

  it('an unknown, empty or missing tab falls back to the first tab', () => {
    expect(resolvePulseTab('nope', real)).toBe('now');
    expect(resolvePulseTab('', demo)).toBe('now');
    expect(resolvePulseTab(null, demo)).toBe('now');
    expect(resolvePulseTab(undefined, real)).toBe('now');
  });

  it('never returns a tab outside the visible list, even when the list is empty', () => {
    expect(resolvePulseTab('map', [])).toBe('now');
  });
});
