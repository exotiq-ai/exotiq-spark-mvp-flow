import { describe, it, expect } from 'vitest';
import {
  phoneNavTabs,
  activePhoneTab,
  phoneMoreGroups,
  showPhoneFab,
  PHONE_FAB_MIN_ROLE,
  type PhoneNavMinRole,
} from '@/lib/phoneNav';
import { moduleLabel, isRoutedModule } from '@/lib/moduleRoutes';

// The same ladder useUserRole climbs; a role with no row yet (null) can open nothing gated.
const RANK: Record<string, number> = { owner: 5, admin: 4, manager: 3, operator: 2, viewer: 1 };
const as = (role: string | null) => (min: PhoneNavMinRole) => (role ? RANK[role] >= RANK[min] : false);

const ids = (role: string | null) => phoneNavTabs(as(role)).map((t) => t.id);

describe('phoneNavTabs (which tabs the phone bottom bar shows, before "More")', () => {
  it('gives an operator and everyone above Home, Bookings, Fleet in that order', () => {
    for (const role of ['operator', 'manager', 'admin', 'owner']) {
      expect(ids(role)).toEqual(['dashboard', 'book', 'fleet']);
    }
  });

  it('labels the tabs with the names the sidebar uses', () => {
    const tabs = phoneNavTabs(as('owner'));
    expect(tabs.map((t) => t.label)).toEqual(['Home', 'Bookings', 'Fleet']);
    expect(tabs[1].label).toBe(moduleLabel('book'));
    expect(tabs[2].label).toBe(moduleLabel('fleet'));
  });

  it('does not show a view-only user tabs the sidebar hides from them', () => {
    expect(ids('viewer')).toEqual(['dashboard']);
    expect(ids(null)).toEqual(['dashboard']);
  });

  it('keeps all the tabs while the role is still loading, so the bar does not jump', () => {
    expect(phoneNavTabs(as(null), { roleLoading: true }).map((t) => t.id)).toEqual(['dashboard', 'book', 'fleet']);
  });

  it('only points at pages that exist', () => {
    for (const tab of phoneNavTabs(as('owner'))) expect(isRoutedModule(tab.id)).toBe(true);
  });
});

describe('activePhoneTab (which tab is lit for the page on screen)', () => {
  const tabs = phoneNavTabs(as('owner'));

  it('lights the tab of its own page', () => {
    expect(activePhoneTab('dashboard', tabs)).toBe('dashboard');
    expect(activePhoneTab('book', tabs)).toBe('book');
    expect(activePhoneTab('fleet', tabs)).toBe('fleet');
  });

  it('lights More for every page that is not one of the tabs, FleetCopilot included', () => {
    for (const id of ['core', 'customers', 'pulse', 'motoriq', 'optimize', 'vault', 'margin', 'team-hub', 'settings', 'super-admin']) {
      expect(activePhoneTab(id, tabs)).toBe('more');
    }
  });

  it('lights More when the page is a tab this role does not get', () => {
    const viewerTabs = phoneNavTabs(as('viewer'));
    expect(activePhoneTab('book', viewerTabs)).toBe('more');
    expect(activePhoneTab('fleet', viewerTabs)).toBe('more');
    expect(activePhoneTab('dashboard', viewerTabs)).toBe('dashboard');
  });
});

describe('phoneMoreGroups (what the More sheet lists)', () => {
  const all = phoneMoreGroups({ margin: true, teamHub: true, superAdmin: true });

  it('keeps the groups in the sidebar order', () => {
    expect(all.map((g) => g.label)).toEqual(['Operations', 'Intelligence', 'Team', 'Management']);
  });

  it('lists FleetCopilot under Intelligence, by its sidebar name, in the sidebar position', () => {
    const intelligence = all.find((g) => g.id === 'intelligence');
    expect(intelligence?.items.map((i) => i.id)).toEqual(['motoriq', 'core', 'vault', 'margin']);
    const copilot = intelligence?.items.find((i) => i.id === 'core');
    expect(copilot?.label).toBe('FleetCopilot™');
    expect(copilot?.label).toBe(moduleLabel('core'));
  });

  it('does not repeat the pages that have a tab of their own', () => {
    const listed = all.flatMap((g) => g.items.map((i) => i.id));
    expect(listed).not.toContain('dashboard');
    expect(listed).not.toContain('book');
    expect(listed).not.toContain('fleet');
    expect(all.find((g) => g.id === 'operations')?.items.map((i) => i.id)).toEqual(['customers', 'pulse']);
  });

  it('leaves out what is switched off or not for this user, and drops a group left empty', () => {
    const plain = phoneMoreGroups({ margin: false, teamHub: false, superAdmin: false });
    expect(plain.map((g) => g.id)).toEqual(['operations', 'intelligence', 'management']);
    const listed = plain.flatMap((g) => g.items.map((i) => i.id));
    expect(listed).not.toContain('margin');
    expect(listed).not.toContain('team-hub');
    expect(listed).not.toContain('super-admin');
    expect(listed).toContain('settings');
  });
});

describe('showPhoneFab (where the floating "+" is drawn)', () => {
  it('is hidden where the page header has its own primary action on every tab, and on Settings', () => {
    expect(showPhoneFab('book')).toBe(false); // "New Booking" sits above all three Bookings tabs
    expect(showPhoneFab('fleet')).toBe(false); // "Add Vehicle"
    expect(showPhoneFab('settings')).toBe(false);
  });

  it('is hidden on Customers (its header has "Add") and on FleetCopilot (it covered "Start conversation")', () => {
    expect(showPhoneFab('customers')).toBe(false);
    expect(showPhoneFab('core')).toBe(false);
  });

  it('is hidden on Home (owner decision, council round 4)', () => {
    expect(showPhoneFab('dashboard')).toBe(false);
  });

  it('is hidden on Team Hub, whose own action is "Invite member" (council round 4)', () => {
    expect(showPhoneFab('team-hub')).toBe(false);
  });

  it('is hidden on Vault and Margin, which have their own create actions (council round 5)', () => {
    expect(showPhoneFab('vault')).toBe(false); // "Upload", "New claim"
    expect(showPhoneFab('margin')).toBe(false); // "Add expense"
  });

  it('stays on the pages with no primary action of their own', () => {
    for (const id of ['pulse', 'motoriq']) {
      expect(showPhoneFab(id)).toBe(true);
    }
  });

  it('is for the roles that can start a booking, the one thing it does', () => {
    expect(PHONE_FAB_MIN_ROLE).toBe('operator');
  });
});
