import { describe, expect, it } from 'vitest';
import {
  activityBookingId,
  activityDetail,
  activityDetailParts,
  auditAffectedName,
  auditByline,
  auditSentence,
  collapseDuplicateJoins,
  latestWindowNote,
} from '@/lib/teamHubLabels';

// Council round 2, area C. N1: an invitation row is written with user_id = the inviter, so reading the
// user_id profile made the Audit Log say the owner invited himself. N5 / N7: the second line repeated the
// verb, credited a join to the inviter, and one join showed twice.
describe('audit log: who an invitation is about', () => {
  const inviterRow = { profileName: 'Olive Owner', metadata: { invited_email: 'new.hire@example.com', invitation_id: 'i1' } };

  it('names the invitee from metadata, never the inviter the row is stored against', () => {
    for (const action of ['user_invited', 'super_admin_invite_sent', 'invitation_resent']) {
      expect(auditAffectedName({ action, ...inviterRow })).toBe('new.hire@example.com');
    }
    expect(auditSentence('user_invited', auditAffectedName({ action: 'user_invited', ...inviterRow }))).toEqual({
      before: 'Invited ',
      name: 'new.hire@example.com',
      after: '',
    });
  });

  it('never falls back to the inviter when an invitation row carries no invitee', () => {
    expect(auditAffectedName({ action: 'user_invited', profileName: 'Olive Owner', metadata: {} })).toBeNull();
    expect(auditSentence('user_invited', null).name).toBe('a team member');
  });

  it('still reads the profile for every other action', () => {
    expect(
      auditAffectedName({ action: 'invitation_accepted', profileName: 'Sam Sample', metadata: { email: 's@example.com' } }),
    ).toBe('Sam Sample');
    expect(auditAffectedName({ action: 'user_deactivated', profileName: 'Sam Sample', metadata: {} })).toBe('Sam Sample');
    expect(auditAffectedName({ profileName: 'Sam Sample', metadata: {} })).toBe('Sam Sample');
  });
});

describe('audit log: the line under the sentence', () => {
  it('names the actor without repeating the verb', () => {
    expect(auditByline({ action: 'user_deactivated', actorId: 'owner', actorName: 'Olive Owner', subjectId: 'sam' })).toBe(
      'by Olive Owner',
    );
  });

  it('reads "invited by" on a join: the recorded actor is the inviter, not the person who joined', () => {
    for (const action of ['invitation_accepted', 'invitation_accepted_existing_user', 'invitation_claimed_by_email']) {
      expect(auditByline({ action, actorId: 'owner', actorName: 'Olive Owner', subjectId: 'sam' })).toBe(
        'invited by Olive Owner',
      );
    }
  });

  it('names the inviter on an invitation, where the stored subject id is the inviter too', () => {
    expect(auditByline({ action: 'user_invited', actorId: 'owner', actorName: 'Olive Owner', subjectId: 'owner' })).toBe(
      'by Olive Owner',
    );
  });

  it('says nothing when a person changed their own record, or nobody is on record', () => {
    expect(auditByline({ action: 'permissions_updated', actorId: 'sam', actorName: 'Sam Sample', subjectId: 'sam' })).toBe('');
    expect(auditByline({ action: 'user_deleted', actorId: null, actorName: null, subjectId: 'sam' })).toBe('');
    expect(auditByline({ action: 'user_deleted', actorId: 'x', actorName: '  ', subjectId: 'sam' })).toBe('');
  });
});

describe('audit log: one join, one row', () => {
  const row = (id: string, action: string, user_id: string | null, created_at: string) => ({ id, action, user_id, created_at });

  it('drops the second "joined" row for the same person inside a minute', () => {
    const rows = [
      row('a', 'invitation_claimed_by_email', 'sam', '2026-11-12T12:08:40Z'),
      row('b', 'invitation_accepted_existing_user', 'sam', '2026-11-12T12:08:05Z'),
      row('c', 'user_invited', 'owner', '2026-11-12T12:00:00Z'),
    ];
    expect(collapseDuplicateJoins(rows).map((r) => r.id)).toEqual(['a', 'c']);
  });

  it('keeps joins by different people, joins far apart, and everything that is not a join', () => {
    const rows = [
      row('a', 'invitation_accepted', 'sam', '2026-11-12T12:08:40Z'),
      row('b', 'invitation_accepted', 'pat', '2026-11-12T12:08:30Z'),
      row('c', 'invitation_accepted', 'sam', '2026-10-01T09:00:00Z'),
      row('d', 'role_change', 'sam', '2026-11-12T12:08:40Z'),
      row('e', 'role_change', 'sam', '2026-11-12T12:08:40Z'),
      row('f', 'invitation_accepted', null, '2026-11-12T12:08:40Z'),
      row('g', 'invitation_accepted', null, '2026-11-12T12:08:40Z'),
    ];
    expect(collapseDuplicateJoins(rows).map((r) => r.id)).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g']);
  });
});

// N8 / N9 / N18 and Sonnet N8: the booking reference opens the booking, and a filter says what it covers.
describe('team activity: detail parts', () => {
  const money = (n: number) => `$${n.toFixed(2)}`;

  it('keeps the booking apart from the rest, so it can be a link', () => {
    expect(activityDetailParts({ booking_ref: 'BK-1042', vehicle_name: 'Test Roadster', amount: 250 }, money)).toEqual({
      booking: 'Booking BK-1042',
      rest: 'Test Roadster · $250.00',
    });
    expect(activityDetailParts({ new_role: 'manager' }, money)).toEqual({ booking: null, rest: 'now Manager' });
    expect(activityDetailParts(null, money)).toEqual({ booking: null, rest: '' });
  });

  it('reads the same as before when joined', () => {
    expect(activityDetail({ booking_ref: 'BK-1042', vehicle_name: 'Test Roadster' }, money)).toBe(
      'Booking BK-1042 · Test Roadster',
    );
  });

  it('finds the booking a row is about', () => {
    expect(activityBookingId({ entity_type: 'booking', entity_id: 'b-1', metadata: {} })).toBe('b-1');
    expect(activityBookingId({ entity_type: null, entity_id: null, metadata: { booking_id: 'b-2' } })).toBe('b-2');
    expect(activityBookingId({ entity_type: 'vehicle', entity_id: 'v-1', metadata: { booking_ref: 'BK-1' } })).toBeNull();
  });
});

describe('filters over the latest rows only', () => {
  it('says so when the list is full and something is narrowing it', () => {
    expect(latestWindowNote({ loaded: 100, limit: 100, narrowed: true, noun: 'events' })).toBe(
      'Filters look at the latest 100 events only.',
    );
  });

  it('says nothing when the whole history is loaded or no filter is on', () => {
    expect(latestWindowNote({ loaded: 42, limit: 100, narrowed: true, noun: 'events' })).toBeNull();
    expect(latestWindowNote({ loaded: 100, limit: 100, narrowed: false, noun: 'entries' })).toBeNull();
  });
});
