import { describe, it, expect } from 'vitest';
import { moduleRouteAction, isRoutedModule, pathToModuleId, moduleIdToPath } from '@/lib/moduleRoutes';

describe('moduleRouteAction (what the shell does for the address in the bar)', () => {
  it('opens team chat for /dashboard/messages and puts the dashboard in the address bar', () => {
    const action = moduleRouteAction(pathToModuleId('/dashboard/messages'));
    expect(action).toEqual({ openChat: true, redirectTo: '/dashboard' });
  });

  it('leaves every real page alone', () => {
    for (const id of ['dashboard', 'book', 'customers', 'fleet', 'pulse', 'motoriq', 'core', 'vault', 'margin', 'settings', 'team-hub']) {
      expect(moduleRouteAction(pathToModuleId(moduleIdToPath(id)))).toEqual({ openChat: false, redirectTo: null });
    }
  });

  it('keeps the old addresses that still resolve to a page', () => {
    expect(moduleRouteAction(pathToModuleId('/dashboard/optimize'))).toEqual({ openChat: false, redirectTo: null });
    expect(moduleRouteAction(pathToModuleId('/dashboard/activity'))).toEqual({ openChat: false, redirectTo: null });
  });

  it('sends an address with no page behind it to the dashboard instead of drawing it under a wrong name', () => {
    expect(moduleRouteAction(pathToModuleId('/dashboard/help'))).toEqual({ openChat: false, redirectTo: '/dashboard' });
    expect(moduleRouteAction(pathToModuleId('/dashboard/profile'))).toEqual({ openChat: false, redirectTo: '/dashboard' });
    expect(moduleRouteAction('nope')).toEqual({ openChat: false, redirectTo: '/dashboard' });
  });
});

describe('isRoutedModule', () => {
  it('knows which ids have a page of their own', () => {
    expect(isRoutedModule('fleet')).toBe(true);
    expect(isRoutedModule('dashboard')).toBe(true);
    expect(isRoutedModule('messages')).toBe(false);
    expect(isRoutedModule('help')).toBe(false);
  });
});
