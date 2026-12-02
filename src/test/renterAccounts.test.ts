import { describe, expect, it } from 'vitest';
import { mintRenterProof, verifyRenterProof, PROOF_MAX_SECONDS } from '../../supabase/functions/_shared/renterProof.ts';
import { renterBookingSummary } from '../../supabase/functions/_shared/renterBookings.ts';

// The contract with the renter site (exotiq-rent domain/accounts/proof.ts tests the same vector with Node's crypto).
const SECRET = 'exotiq-renter-proof-test-vector-secret-0001';
const VECTOR = 'v1.eyJlIjoicmVudGVyQGV4YW1wbGUuY29tIiwieCI6MTc5NzAwMDAwMH0.smjqiRloaY1QTjsXXqcMmFZ6Hu59K-4WxNsQwt7Wecg';
const X = 1797000000;

describe('renter address proof', () => {
  it('matches the shared test vector', async () => {
    expect(await mintRenterProof(' Renter@Example.com ', X, SECRET)).toBe(VECTOR);
    expect(await verifyRenterProof(VECTOR, SECRET, X - 60)).toEqual({ ok: true, email: 'renter@example.com', expiresAt: X });
  });

  it('rejects a wrong secret, a changed address, and garbage', async () => {
    expect(await verifyRenterProof(VECTOR, SECRET.replace('0001', '0002'), X - 60)).toEqual({ ok: false, reason: 'bad_signature' });
    const [, , sig] = VECTOR.split('.');
    const other = Buffer.from(JSON.stringify({ e: 'other@example.com', x: X })).toString('base64url');
    expect((await verifyRenterProof(`v1.${other}.${sig}`, SECRET, X - 60)).ok).toBe(false);
    for (const bad of [null, 42, '', 'v1.a', 'v2.a.b', 'v1.@@.##', 'x'.repeat(2000)]) {
      expect((await verifyRenterProof(bad, SECRET, X - 60)).ok).toBe(false);
    }
  });

  it('is off without a secret of 32 characters or more', async () => {
    expect(await verifyRenterProof(VECTOR, undefined, X - 60)).toEqual({ ok: false, reason: 'not_configured' });
    expect(await verifyRenterProof(VECTOR, 'short', X - 60)).toEqual({ ok: false, reason: 'not_configured' });
  });

  it('expires, and refuses a proof that lives longer than 15 minutes', async () => {
    expect(await verifyRenterProof(VECTOR, SECRET, X + 120)).toEqual({ ok: false, reason: 'expired' });
    const now = 1_800_000_000;
    const long = await mintRenterProof('renter@example.com', now + PROOF_MAX_SECONDS + 600, SECRET);
    expect(await verifyRenterProof(long, SECRET, now)).toEqual({ ok: false, reason: 'too_long' });
    const fine = await mintRenterProof('renter@example.com', now + PROOF_MAX_SECONDS, SECRET);
    expect((await verifyRenterProof(fine, SECRET, now)).ok).toBe(true);
  });

  it('refuses an address that is not normalised in the payload', async () => {
    const payload = Buffer.from(JSON.stringify({ e: 'Renter@Example.com', x: X })).toString('base64url');
    const { createHmac } = await import('node:crypto');
    const sig = createHmac('sha256', SECRET).update(`v1.${payload}`).digest('base64url');
    expect(await verifyRenterProof(`v1.${payload}.${sig}`, SECRET, X - 60)).toEqual({ ok: false, reason: 'malformed' });
  });
});

describe('renter booking list', () => {
  const row = {
    booking_ref: 'BK-01001',
    status: 'pending_payment',
    start_date: '2026-12-14T17:00:00Z',
    end_date: '2026-12-17T17:00:00Z',
    created_at: '2026-12-02T10:00:00Z',
    vehicle_id: 'v1',
    vehicle_name: null,
    team_id: 't1',
    total_value: 3597,
    platform_fee_cents: 25179,
    protection_total_cents: 0,
    state_fee_cents: 600,
    processing_fee_cents: 10191,
    confirmation_token: 'tok',
  };

  it('lists the listing name, the full total and local times, with no operator contact', () => {
    const s = renterBookingSummary(
      row,
      { slug: 'demo-team', name: 'Desert Exotic Rentals', currency: 'usd', timezone: 'America/Phoenix' },
      { year: 2024, make: 'McLaren', model: '750S Spider', hero_photo_url: 'https://demo.test/m.jpg' },
    );
    expect(s.vehicle_name).toBe('2024 McLaren 750S Spider');
    expect(s.total_cents).toBe(395670);
    expect(s.currency).toBe('USD');
    expect(s.start_day).toBe('Mon, Dec 14');
    expect(s.start_time).toBe('10:00 AM MST');
    expect(s.vehicle_photo_url).toBe('https://demo.test/m.jpg');
    expect(JSON.stringify(s)).not.toMatch(/support|phone|address|@/i);
  });
});
