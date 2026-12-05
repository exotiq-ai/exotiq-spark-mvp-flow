import { describe, expect, it } from 'vitest';
import { importBatchBadge } from '@/lib/importBatchStatus';
import { paymentProcessingDescription, toggledPaymentMethods } from '@/lib/paymentMethodsToggle';
import { withPreference } from '@/lib/notificationPrefsSave';
import { teamAddressLine } from '@/lib/onboardingEditWrites';
import { READINESS_PAGE_SIZE, vehicleListingBadge } from '@/lib/marketplaceReadinessDisplay';

// Council round 3, area C: the rules behind the Settings fixes.

describe('Data → Recent imports (Opus M4)', () => {
  it('a finished import that brought nothing in is neutral "Nothing imported", not green "Completed"', () => {
    expect(importBatchBadge({ status: 'completed', imported_count: 0, skipped_count: 2 })).toEqual({
      label: 'Nothing imported',
      variant: 'neutral',
    });
    expect(importBatchBadge({ status: 'completed', imported_count: null })).toEqual({
      label: 'Nothing imported',
      variant: 'neutral',
    });
    expect(importBatchBadge({ status: 'completed', imported_count: 3, skipped_count: 2 })).toEqual({
      label: 'Completed',
      variant: 'success',
    });
    expect(importBatchBadge({ status: 'failed', imported_count: 0 }).label).toBe('Failed');
  });
});

describe('Payments (Opus F15, Fable M9)', () => {
  it('flips one method, and never switches off the last one', () => {
    expect(toggledPaymentMethods(['cash', 'zelle'], 'zelle')).toEqual({ next: ['cash'], refused: false });
    expect(toggledPaymentMethods(['cash'], 'zelle')).toEqual({ next: ['cash', 'zelle'], refused: false });
    expect(toggledPaymentMethods(['cash'], 'cash')).toEqual({ next: ['cash'], refused: true });
  });

  it('describes payment processing by the account state', () => {
    expect(paymentProcessingDescription('not_connected')).toMatch(/^Connect your Stripe account/);
    for (const status of ['active', 'onboarding', 'restricted'] as const) {
      expect(paymentProcessingDescription(status)).not.toMatch(/^Connect your Stripe account/);
    }
  });
});

describe('Notifications: each switch is saved on its own', () => {
  it('writes what is stored with the one value changed, for this user', () => {
    const stored = { user_id: '', email_mentions: true, slack_enabled: false, slack_webhook_url: 'https://hooks.example/x' };
    expect(withPreference(stored, 'slack_enabled', true, 'user-1')).toEqual({
      user_id: 'user-1',
      email_mentions: true,
      slack_enabled: true,
      slack_webhook_url: 'https://hooks.example/x',
    });
  });
});

describe('Setup wizard, edit mode: the address is shown, not typed (Opus M2)', () => {
  it('reads the team address as one line', () => {
    expect(teamAddressLine({ line1: '1 Example Way', city: 'Sampletown', region: 'CA', postal_code: '90000' })).toBe(
      '1 Example Way, Sampletown, CA 90000',
    );
    expect(teamAddressLine({ line1: ' ', city: '' })).toBeNull();
    expect(teamAddressLine(null)).toBeNull();
  });
});

describe('Marketplace vehicle readiness (Sonnet M4, Fable M6, Opus M7)', () => {
  it('a vehicle that is not ready has no badge; the list pages like the others', () => {
    expect(vehicleListingBadge({ ready: false, marketplace_visible: true })).toBeNull();
    expect(vehicleListingBadge({ ready: true, marketplace_visible: true })?.label).toBe('Listed');
    expect(READINESS_PAGE_SIZE).toBe(25);
  });
});
