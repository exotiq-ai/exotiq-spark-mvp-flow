import { describe, expect, it } from 'vitest';
import { templates, type TemplateName } from '../../supabase/functions/send-renter-email/templates.ts';
import { missingVariables, renderTemplate } from '../../supabase/functions/send-renter-email/render.ts';
import {
  listingVehicleName,
  rentalDays,
  renterEmailVariables,
  renterSubject,
  vehicleNameForEmail,
} from '../../supabase/functions/_shared/renterEmailVars.ts';

// Demo data only. The booking has no stored car name, as every marketplace booking made before 2026-12 does:
// the emails must look the name up from the car and never print the word "Vehicle".
const booking = {
  booking_ref: 'BK-01001',
  start_date: '2026-12-14T17:00:00Z',
  end_date: '2026-12-17T17:00:00Z',
  pickup_location: '100 Demo Way',
  vehicle_name: null,
  total_value: 3597,
  platform_fee_cents: 25179,
  protection_total_cents: 0,
  state_fee_cents: 600,
  processing_fee_cents: 10191,
  confirmation_token: 'tok123',
  payment_due_at: '2026-12-10T17:00:00Z',
  paid_at: null,
};
const team = {
  slug: 'demo-team',
  name: 'Desert Exotic Rentals',
  currency: 'USD',
  timezone: 'America/Phoenix',
  support_email: 'help@demo.test',
  support_phone: '555-0100',
};
const vehicle = {
  name: null,
  year: 2024,
  make: 'McLaren',
  model: '750S Spider',
  slug: 'mclaren-750s',
  hero_photo_url: 'https://demo.test/cars/mclaren.jpg',
  pickup_city: 'Scottsdale',
  pickup_state: 'AZ',
};

const base = renterEmailVariables({
  booking,
  team,
  vehicle,
  idVerified: false,
  origin: 'https://book.exotiq.rent',
  replyTo: 'help@demo.test',
});

// What each sender adds on top of the shared variables (see the edge functions that send each template).
const extras: Record<TemplateName, Record<string, string>> = {
  bookingRequest: {},
  paymentApproved: {},
  paymentReminder: {},
  receiptConfirmed: {},
  refundConfirmation: {},
  paymentExpired: {},
  operatorExpired: { OPERATOR_URL: 'https://app.exotiq.ai/bookings?ref=BK-01001' },
  verifyIdRequested: { VERIFY_URL: 'https://book.exotiq.rent/verify?ref=BK-01001&token=tok123' },
  holdWarning: { DEADLINE: 'Dec 10, 10:00 AM MST', ACTION_NEEDED: 'your ID check', ACTION_URL: 'https://x.test', ACTION_LABEL: 'Verify my ID' },
  holdCancelled: { REASON_HUMAN: 'the ID check was not finished in time', ACTION_URL: 'https://x.test', ACTION_LABEL: 'Browse other dates' },
  bookingExtended: {
    ADDED_DAYS_LABEL: '2 days',
    NEW_RETURN_DAY: 'Sat, Dec 19',
    RATE_PER_DAY: '$1,199.00',
    EXTENSION_RENTAL: '$2,398.00',
    EXTENSION_SERVICE_FEE: '$240.00',
    EXTENSION_TOTAL: '$2,638.00',
    CHANNEL: 'by phone',
  },
};

const names = Object.keys(templates) as TemplateName[];
const render = (name: TemplateName, over: Record<string, string> = {}) =>
  renderTemplate(templates[name], { ...base, ...extras[name], ...over });

describe('renter emails: the car name', () => {
  it('has all eleven templates', () => {
    expect(names.sort()).toEqual([
      'bookingExtended', 'bookingRequest', 'holdCancelled', 'holdWarning', 'operatorExpired', 'paymentApproved',
      'paymentExpired', 'paymentReminder', 'receiptConfirmed', 'refundConfirmation', 'verifyIdRequested',
    ]);
  });

  it('uses the listing name: own name first, else year make model', () => {
    expect(listingVehicleName({ name: '  2024 McLaren 750S Spider ', year: 2023, make: 'X', model: 'Y' })).toBe('2024 McLaren 750S Spider');
    expect(listingVehicleName(vehicle)).toBe('2024 McLaren 750S Spider');
    expect(vehicleNameForEmail({ vehicle_name: 'Stored Name' }, vehicle)).toBe('Stored Name');
    expect(vehicleNameForEmail({ vehicle_name: '' }, vehicle)).toBe('2024 McLaren 750S Spider');
    expect(vehicleNameForEmail({ vehicle_name: null }, null)).not.toMatch(/\bVehicle\b/i);
  });

  it.each(names)('%s names the car and never says "Vehicle" (body, text, subject)', (name) => {
    const { html, text } = render(name);
    expect(html).toContain('2024 McLaren 750S Spider');
    expect(text).toContain('2024 McLaren 750S Spider');
    expect(html).not.toMatch(/\bVehicle\b/);
    expect(text).not.toMatch(/\bVehicle\b/);
  });

  it('subjects name the car', () => {
    for (const kind of ['bookingRequest', 'paymentApproved', 'paymentReminder', 'receiptConfirmed', 'verifyIdRequested',
      'refundConfirmation', 'paymentExpired', 'holdWarningRenter', 'holdCancelledRenter', 'bookingExtended', 'paymentLinkResend']) {
      const s = renterSubject(kind, base);
      expect(s).toContain('2024 McLaren 750S Spider');
      expect(s).not.toMatch(/\bVehicle\b/);
    }
  });
});

describe('renter emails: every sender supplies every variable', () => {
  it.each(names)('%s has no unresolved placeholders', (name) => {
    expect(missingVariables(templates[name], { ...base, ...extras[name] })).toEqual([]);
    const { html } = render(name);
    expect(html).not.toMatch(/\{\{/);
  });

  it('reports a variable the caller forgot', () => {
    const { VEHICLE_PHOTO_URL: _omit, ...rest } = base;
    expect(missingVariables(templates.bookingRequest, rest)).toContain('VEHICLE_PHOTO_URL');
  });
});

describe('renter emails: money matches the site', () => {
  it('the first email shows the full total, the same sum as the quote', () => {
    // Rental $3,597.00 + service fee (251.79 + 6.00 + 101.91) = $3,956.70, as the site showed it.
    expect(base.GRAND_TOTAL).toBe('$3,956.70');
    expect(base.SERVICE_FEE).toBe('$359.70');
    const { html } = render('bookingRequest');
    expect(html).toContain('$3,956.70');
    expect(html).toContain('Includes all fees');
    expect(html).not.toContain('$3,597.00');
  });

  it('itemised emails read Rental, Service fee and Total; never "Trip fees"', () => {
    for (const name of ['paymentApproved', 'receiptConfirmed', 'refundConfirmation'] as TemplateName[]) {
      const { html } = render(name);
      expect(html).toContain('Rental');
      expect(html).toContain('Service fee');
      expect(html).toContain('$3,956.70');
    }
    for (const name of names) expect(render(name).html).not.toMatch(/trip fees|booking fee/i);
  });

  it('does not say reserved or confirmed before payment, and promises no response time', () => {
    for (const name of ['bookingRequest', 'paymentApproved', 'paymentReminder'] as TemplateName[]) {
      expect(render(name).html).not.toMatch(/reserved|confirmed|reservation/i);
    }
    expect(render('bookingRequest').html).not.toMatch(/within a few hours/i);
  });
});

describe('renter emails: the new look', () => {
  it.each(names)('%s uses one sans-serif family, no small letter-spaced capitals, no dim grey', (name) => {
    const t = templates[name];
    expect(t).not.toMatch(/Newsreader|Georgia|Times New Roman/);
    expect(t).not.toMatch(/text-transform:\s*uppercase/i);
    expect(t).not.toMatch(/letter-spacing:\s*[1-9]/);
    expect(t).not.toMatch(/#5C6272/i);
    const sizes = Array.from(t.matchAll(/font-size:\s*(\d+)px/g), (m) => Number(m[1]));
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(13);
    expect(t).toContain('drive-exotiq-lockup-transparent.png');
    expect((t.match(/background-color:#C8A664; border-radius:999px/g) ?? []).length).toBe(1);
  });

  it('shows the car photo when the listing has one, and leaves the row out when not', () => {
    expect(render('bookingRequest').html).toContain('https://demo.test/cars/mclaren.jpg');
    const without = render('bookingRequest', { VEHICLE_PHOTO_URL: '' }).html;
    expect(without).not.toContain('<img src="" ');
    expect(without).not.toContain('mclaren.jpg');
  });

  it('marks the ID step by the renter\'s status', () => {
    const before = render('bookingRequest').text;
    expect(before).toContain('You can do it now from your booking page.');
    const after = renderTemplate(templates.bookingRequest, { ...base, ID_VERIFIED: 'yes' }).text;
    expect(after).not.toContain('You can do it now from your booking page.');
  });

  it('escapes operator-entered text', () => {
    const { html } = render('bookingRequest', { OPERATOR_NAME: '<script>x</script>' });
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('shares the operator phone only after payment', () => {
    expect(base.SUPPORT_LINE).not.toContain('555-0100');
    const paid = renterEmailVariables({ booking: { ...booking, paid_at: '2026-12-09T00:00:00Z' }, team, vehicle, idVerified: true, origin: 'https://book.exotiq.rent', replyTo: 'help@demo.test' });
    expect(paid.SUPPORT_LINE).toContain('555-0100');
  });

  it('keeps the links the backend promises', () => {
    expect(base.BOOKING_URL).toBe('https://book.exotiq.rent/booking/BK-01001?t=tok123');
    expect(base.VEHICLE_URL).toBe('https://book.exotiq.rent/demo-team/mclaren-750s');
    expect(base.STOREFRONT_URL).toBe('https://book.exotiq.rent/demo-team');
  });

  it('counts rental days in the team\'s time zone', () => {
    expect(rentalDays(booking.start_date, booking.end_date, 'America/Phoenix')).toBe(3);
    expect(base.DAYS_LABEL).toBe('3 days');
    expect(base.PICKUP_DAY).toBe('Mon, Dec 14');
    expect(base.RETURN_DAY).toBe('Thu, Dec 17');
  });
});
