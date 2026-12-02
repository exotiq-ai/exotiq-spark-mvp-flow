import { describe, expect, it } from 'vitest';
import { stripeConfirmState, stripeStatusBadge } from '@/lib/stripeStatusDisplay';
import { legalDocumentLabel } from '@/lib/legalAcceptanceState';
import { PLATFORM_FEE_CHECK, goLiveChecklist, vehicleNeedsSummary } from '@/lib/marketplaceReadinessDisplay';
import { chatInitials, directConversationName } from '@/lib/teamChatDisplay';

// Council round 2, area C: small display rules, each one a finding.

// Sonnet N3 / F16: a Stripe status is a green state only once Stripe confirmed it in this visit.
describe('Settings → Payments: status badges', () => {
  const active = { label: 'Active', variant: 'success' } as const;

  it('is the recorded state once confirmed', () => {
    expect(stripeStatusBadge(active, 'confirmed')).toEqual(active);
  });

  it('is "Last recorded: …" in neutral while the check is pending or has failed', () => {
    expect(stripeStatusBadge(active, 'pending')).toEqual({ label: 'Last recorded: Active', variant: 'neutral' });
    expect(stripeStatusBadge({ label: 'Enabled', variant: 'success' }, 'failed')).toEqual({
      label: 'Last recorded: Enabled',
      variant: 'neutral',
    });
    expect(stripeStatusBadge({ label: 'Restricted', variant: 'warning' }, 'failed').variant).toBe('neutral');
  });

  it('a failure wins over an earlier confirmation', () => {
    expect(stripeConfirmState({ confirmed: false, failed: false })).toBe('pending');
    expect(stripeConfirmState({ confirmed: true, failed: false })).toBe('confirmed');
    expect(stripeConfirmState({ confirmed: true, failed: true })).toBe('failed');
  });
});

// Fable N7: the acceptance history printed "Aup" and "Transfer_addendum".
describe('Settings → Legal: document names in the history', () => {
  it('uses the published label', () => {
    expect(legalDocumentLabel('aup')).toBe('Acceptable Use Policy');
    expect(legalDocumentLabel('terms')).toBe('Terms and Conditions');
    expect(legalDocumentLabel('privacy')).toBe('Privacy Policy');
  });

  it('puts an unknown key in words, never the raw key', () => {
    expect(legalDocumentLabel('partner_addendum')).toBe('Partner addendum');
    expect(legalDocumentLabel('')).toBe('Document');
    expect(legalDocumentLabel(null)).toBe('Document');
  });
});

// Opus N9 / Fable F22: "9/9 complete" sat above a tenth, uncounted line.
describe('Settings → Marketplace: go-live checklist', () => {
  const checks = { stripe_charges_enabled: true, logo_set: true, has_ready_vehicle: true };

  it('counts the platform fee as a line of the list', () => {
    const list = goLiveChecklist(checks, false);
    expect(list.total).toBe(4);
    expect(list.passing).toBe(3);
    expect(list.done).toBe(false);
    expect(list.progress).toBe(75);
    expect(list.items[list.items.length - 1]).toEqual({ key: PLATFORM_FEE_CHECK, ok: false });
  });

  it('is done only when every line, the fee included, is done', () => {
    expect(goLiveChecklist(checks, true)).toMatchObject({ total: 4, passing: 4, done: true, progress: 100 });
    expect(goLiveChecklist({ ...checks, logo_set: false }, true).done).toBe(false);
  });

  it('copes with no checks at all', () => {
    expect(goLiveChecklist(null, false)).toMatchObject({ total: 1, passing: 0, done: false });
  });
});

describe('Settings → Marketplace: what a vehicle is missing', () => {
  it('lists the failing checks in to-do words', () => {
    expect(
      vehicleNeedsSummary({ hero_photo_set: false, photos_min_5: false, rate_set: true, location_set: false }),
    ).toBe('Needs: hero photo, at least 5 photos, pickup location');
    expect(vehicleNeedsSummary({ status_available: false, not_archived: false })).toBe(
      'Needs: status set to available, to be unarchived',
    );
  });

  it('puts a check it has no words for in words', () => {
    expect(vehicleNeedsSummary({ insurance_on_file: false })).toBe('Needs: insurance on file');
  });

  it('is null when nothing is failing or the checks are unknown', () => {
    expect(vehicleNeedsSummary({ rate_set: true })).toBeNull();
    expect(vehicleNeedsSummary(undefined)).toBeNull();
  });
});

// Fable N19: an unread conversation was listed as "Direct Message", with no sender.
describe('team chat: who a direct conversation is with', () => {
  const members = [
    { user_id: 'me', user_email: 'me@example.com' },
    { user_id: 'u2', user_email: 'alex@example.com' },
  ];

  it('is the other person by name', () => {
    expect(directConversationName({ other_user: { id: 'u2', name: 'Alex Example' }, members })).toBe('Alex Example');
  });

  it('falls back to their handle, then their email, when the profile has no name', () => {
    expect(
      directConversationName({
        other_user: { id: 'u2', name: 'Unknown' },
        members: [{ user_id: 'u2', user_email: 'alex@example.com', user_handle: 'alex' }],
      }),
    ).toBe('@alex');
    expect(directConversationName({ other_user: { id: 'u2', name: '' }, members })).toBe('alex@example.com');
  });

  it('says "Former teammate" when nobody is on record, never "Direct Message"', () => {
    expect(directConversationName({ other_user: undefined, members: [] })).toBe('Former teammate');
    expect(directConversationName({ other_user: { id: 'u9', name: 'Unknown' }, members })).toBe('Former teammate');
  });

  it('makes initials from whichever name is shown', () => {
    expect(chatInitials('Alex Example')).toBe('AE');
    expect(chatInitials('@alex')).toBe('A');
    expect(chatInitials('Former teammate')).toBe('FT');
  });
});
