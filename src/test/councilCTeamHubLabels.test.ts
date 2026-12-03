import { describe, expect, it } from 'vitest';
import {
  humanizeKey,
  activityCategory,
  activityLabel,
  activityDetail,
  auditActionInfo,
  auditAffectedName,
  auditSentence,
  auditFilterOptions,
  matchesAuditFilter,
} from '@/lib/teamHubLabels';

// Council round 1, area C: Team Hub showed database keys as labels.
describe('humanizeKey', () => {
  it('turns a snake_case key into a sentence-cased phrase', () => {
    expect(humanizeKey('invitation_accepted_existing_user')).toBe('Invitation accepted existing user');
    expect(humanizeKey('user_deactivated')).toBe('User deactivated');
  });

  it('copes with empty and odd input', () => {
    expect(humanizeKey('')).toBe('');
    expect(humanizeKey('__login__')).toBe('Login');
  });
});

describe('team activity', () => {
  it('labels marketplace events in words', () => {
    // Round 3 (Opus M1): named as on Home, and not credited to anyone.
    expect(activityLabel('marketplace_booking_created')).toBe('New booking request from your booking site');
    expect(activityLabel('marketplace_booking_approved')).toBe('Approved marketplace booking');
    expect(activityLabel('settings_changed')).toBe('Updated settings');
  });

  it('falls back to a humanised label, never the raw key', () => {
    expect(activityLabel('renter_cancel_refund_failed')).toBe('Renter cancel refund failed');
  });

  it('puts marketplace booking events in Bookings, the same rule the "Bookings Today" count uses', () => {
    for (const type of [
      'booking_created',
      'booking_updated',
      'booking_cancelled',
      'marketplace_booking_created',
      'marketplace_booking_approved',
      'marketplace_booking_cancelled',
      'marketplace_booking_refunded',
    ]) {
      expect(activityCategory(type)).toBe('bookings');
    }
  });

  it('sorts the other event families', () => {
    expect(activityCategory('login')).toBe('logins');
    expect(activityCategory('logout')).toBe('logins');
    expect(activityCategory('payment_recorded')).toBe('payments');
    expect(activityCategory('role_changed')).toBe('team');
    expect(activityCategory('settings_changed')).toBe('team');
    expect(activityCategory('settings_updated')).toBe('team');
    expect(activityCategory('vehicle_added')).toBe('other');
  });

  it('describes the subject from metadata: booking, vehicle, customer, amount', () => {
    const money = (n: number) => `$${n.toFixed(2)}`;
    expect(activityDetail({ booking_ref: 'BK-1042', source: 'rent-create-booking' }, money)).toBe('Booking BK-1042');
    expect(activityDetail({ vehicle_name: 'Test Roadster', customer_name: 'Alex Example' }, money)).toBe(
      'Test Roadster · for Alex Example',
    );
    expect(activityDetail({ amount: 250 }, money)).toBe('$250.00');
    expect(activityDetail({ new_role: 'manager' }, money)).toBe('now Manager');
    expect(activityDetail({}, money)).toBe('');
    expect(activityDetail(null, money)).toBe('');
  });
});

describe('audit log', () => {
  it('has a plain label for every action the app writes', () => {
    for (const action of [
      'role_change',
      'permissions_updated',
      'user_invited',
      'user_deleted',
      'user_deactivated',
      'user_reactivated',
      'invitation_accepted',
      'invitation_accepted_existing_user',
      'invitation_claimed_by_email',
      'invitation_resent',
      'bulk_role_change',
    ]) {
      const info = auditActionInfo(action);
      expect(info.label).not.toContain('_');
      expect(info.known).toBe(true);
    }
  });

  it('humanises an action it has never seen', () => {
    const info = auditActionInfo('tenant_archived');
    expect(info).toMatchObject({ label: 'Tenant archived', tone: 'neutral', known: false });
  });

  it('names the affected person from the profile, then from metadata', () => {
    expect(auditAffectedName({ profileName: 'Sam Sample', metadata: { email: 'x@example.com' } })).toBe('Sam Sample');
    expect(auditAffectedName({ profileName: undefined, metadata: { deleted_user_name: 'Pat Placeholder' } })).toBe(
      'Pat Placeholder',
    );
    expect(auditAffectedName({ profileName: undefined, metadata: { invited_email: 'new@example.com' } })).toBe(
      'new@example.com',
    );
    expect(auditAffectedName({ profileName: undefined, metadata: { email: 'joined@example.com' } })).toBe(
      'joined@example.com',
    );
    expect(auditAffectedName({ profileName: undefined, metadata: {} })).toBeNull();
  });

  it('writes a sentence that says who was affected', () => {
    expect(auditSentence('user_deactivated', 'Sam Sample')).toEqual({ before: 'Deactivated ', name: 'Sam Sample', after: '' });
    expect(auditSentence('user_reactivated', 'Sam Sample')).toEqual({ before: 'Reactivated ', name: 'Sam Sample', after: '' });
    expect(auditSentence('invitation_accepted', 'Sam Sample')).toEqual({ before: '', name: 'Sam Sample', after: ' joined the team' });
    expect(auditSentence('invitation_accepted_existing_user', 'Sam Sample').after).toBe(' joined the team');
    expect(auditSentence('user_invited', 'new@example.com').before).toBe('Invited ');
    expect(auditSentence('role_change', 'Sam Sample')).toEqual({ before: '', name: 'Sam Sample', after: '’s role changed' });
  });

  it('still names the person for an unknown action, and says so when nobody is on record', () => {
    expect(auditSentence('tenant_archived', 'Sam Sample')).toEqual({ before: 'Tenant archived: ', name: 'Sam Sample', after: '' });
    expect(auditSentence('user_deactivated', null)).toEqual({ before: 'Deactivated ', name: 'a team member', after: '' });
  });

  it('offers a filter for each family, plus any unknown action that is in the list', () => {
    const options = auditFilterOptions(['user_deactivated', 'tenant_archived']);
    const values = options.map((o) => o.value);
    expect(values).toEqual(expect.arrayContaining(['role_change', 'user_invited', 'invitation_accepted', 'user_deactivated', 'user_reactivated', 'user_deleted']));
    expect(options.find((o) => o.value === 'tenant_archived')?.label).toBe('Tenant archived');
    expect(new Set(values).size).toBe(values.length);
  });

  it('a family filter matches all of its variants', () => {
    expect(matchesAuditFilter('invitation_accepted_existing_user', 'invitation_accepted')).toBe(true);
    expect(matchesAuditFilter('invitation_claimed_by_email', 'invitation_accepted')).toBe(true);
    expect(matchesAuditFilter('invitation_resent', 'user_invited')).toBe(true);
    expect(matchesAuditFilter('bulk_role_change', 'role_change')).toBe(true);
    expect(matchesAuditFilter('user_deactivated', 'user_reactivated')).toBe(false);
    expect(matchesAuditFilter('anything', 'all')).toBe(true);
    expect(matchesAuditFilter('tenant_archived', 'tenant_archived')).toBe(true);
  });
});
