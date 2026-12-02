import { describe, expect, it } from 'vitest';
import { accountBusinessName } from '@/lib/accountBusinessName';
import {
  DEFAULT_SESSION_TIMEOUT_MINUTES,
  SESSION_TIMEOUT_CATEGORY,
  sessionTimeoutLabel,
  sessionTimeoutMinutes,
  sessionTimeoutOptions,
  withSessionTimeout,
} from '@/lib/sessionTimeoutSetting';

// Council round 1, owner decisions: the company name has one home (Settings → Business), and the session
// timeout is a personal setting, so it lives in My Account.
describe('business name shown in My Account', () => {
  it('shows the team name, read-only, with the way to change it for an owner or admin', () => {
    for (const role of ['owner', 'admin'] as const) {
      expect(accountBusinessName({ role, teamName: 'Example Rentals' })).toEqual({
        name: 'Example Rentals',
        changePath: '/dashboard/settings?tab=business',
      });
    }
  });

  it('shows only the name to roles that cannot open Settings → Business', () => {
    for (const role of ['manager', 'operator', 'viewer', null] as const) {
      expect(accountBusinessName({ role, teamName: 'Example Rentals' })).toEqual({
        name: 'Example Rentals',
        changePath: null,
      });
    }
  });

  it('has no name to show before a team is loaded or named', () => {
    expect(accountBusinessName({ role: 'owner', teamName: null }).name).toBeNull();
    expect(accountBusinessName({ role: 'owner', teamName: undefined }).name).toBeNull();
    expect(accountBusinessName({ role: 'operator', teamName: '   ' })).toEqual({ name: null, changePath: null });
  });

  it('trims the name', () => {
    expect(accountBusinessName({ role: 'viewer', teamName: '  Example Rentals ' }).name).toBe('Example Rentals');
  });
});

describe('session timeout setting', () => {
  it('is stored where the sign-in check reads it', () => {
    // src/hooks/useSessionHealth.ts reads user_settings, category "team", key "sessionTimeout".
    expect(SESSION_TIMEOUT_CATEGORY).toBe('team');
    expect(withSessionTimeout({}, '120')).toEqual({ sessionTimeout: '120' });
  });

  it('reads a stored value the way the sign-in check does', () => {
    expect(sessionTimeoutMinutes('30')).toBe(30);
    expect(sessionTimeoutMinutes(120)).toBe(120);
    expect(sessionTimeoutMinutes('45 minutes')).toBe(45);
  });

  it('shows the default the sign-in check starts from when nothing usable is stored', () => {
    expect(DEFAULT_SESSION_TIMEOUT_MINUTES).toBe(60);
    for (const stored of [undefined, null, '', 0, 'soon', -5]) {
      expect(sessionTimeoutMinutes(stored)).toBe(60);
    }
  });

  it('keeps every other stored key when the timeout changes, so nothing saved earlier is lost', () => {
    const stored = { companyName: 'Example Rentals', requireTwoFactor: true, sessionTimeout: '30' };
    expect(withSessionTimeout(stored, '480')).toEqual({
      companyName: 'Example Rentals',
      requireTwoFactor: true,
      sessionTimeout: '480',
    });
    expect(stored.sessionTimeout).toBe('30');
  });

  it('labels the choices in words', () => {
    expect(sessionTimeoutLabel(15)).toBe('15 minutes');
    expect(sessionTimeoutLabel(60)).toBe('1 hour');
    expect(sessionTimeoutLabel(120)).toBe('2 hours');
    expect(sessionTimeoutLabel(480)).toBe('8 hours');
    expect(sessionTimeoutLabel(45)).toBe('45 minutes');
    expect(sessionTimeoutLabel(1)).toBe('1 minute');
  });

  it('offers the standard choices, plus the stored one when it is not among them', () => {
    expect(sessionTimeoutOptions(60).map((o) => o.value)).toEqual(['15', '30', '60', '120', '480']);
    expect(sessionTimeoutOptions(45)).toEqual([
      { value: '15', label: '15 minutes' },
      { value: '30', label: '30 minutes' },
      { value: '45', label: '45 minutes' },
      { value: '60', label: '1 hour' },
      { value: '120', label: '2 hours' },
      { value: '480', label: '8 hours' },
    ]);
  });
});
