import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DRIVE_EXOTIQ_LOGO_URL, driveExotiqCheckoutBranding } from '../../supabase/functions/_shared/checkoutBranding.ts';

const fn = (name: string) => readFileSync(`supabase/functions/${name}/index.ts`, 'utf8');

describe('Drive Exotiq look on the marketplace payment page', () => {
  it('uses the site colours, a readable button and the hosted white logo', () => {
    const b = driveExotiqCheckoutBranding();
    expect(b.display_name).toBe('Drive Exotiq');
    expect(b.background_color).toBe('#0D0F14');
    expect(b.button_color).toBe('#9E8351');
    expect(b.font_family).toBe('inter');
    expect(b.logo).toEqual({ type: 'url', url: DRIVE_EXOTIQ_LOGO_URL });
    expect(DRIVE_EXOTIQ_LOGO_URL).toMatch(/^https:\/\/book\.exotiq\.rent\//);
    for (const c of [b.background_color, b.button_color]) expect(c).toMatch(/^#[0-9A-F]{6}$/);
  });

  it('is set on the marketplace page only, never on the payment links sent for a rental company\'s own customers', () => {
    expect(fn('rent-checkout')).toContain('branding_settings: driveExotiqCheckoutBranding()');
    expect(fn('create-payment-checkout')).not.toContain('branding_settings');
  });

  it('keeps the split and the rental company on the statement', () => {
    const src = fn('rent-checkout');
    expect(src).toContain('on_behalf_of: operatorAccountId');
    expect(src).toContain('destination: operatorAccountId');
  });
});
