/**
 * Council round 9, area A (sonnet R8-1, fable taste note): the shell's small text holds the 12 px floor. The
 * search hint "⌘K" is 12 px in the full muted colour, the unread digits are 12 px, and the chat's badge has the
 * bell's size and treatment (a 20 px Gulf Blue count; red stays for the count that needs action).
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(__dirname, '..', p), 'utf8');

const files = [
  'components/dashboard/DashboardBottomActionBar.tsx',
  'components/dashboard/DashboardHeader.tsx',
  'components/dashboard/DashboardSidebarEnhanced.tsx',
  // Round 10 (opus R9-3, fable R9-3): the phone header's own chat button, and the bell's panel.
  'pages/Dashboard.tsx',
  'components/common/UnifiedNotificationCenter.tsx',
  'components/common/UnreadBadge.tsx',
];

describe('shell text holds the 12 px floor (sonnet R8-1)', () => {
  it.each(files)('%s has no 10 or 11 px text', (f) => {
    const src = read(f);
    expect(src).not.toContain('text-[10px]');
    expect(src).not.toContain('text-[11px]');
  });

  it('the ⌘K hint is 12 px in the full muted colour, keeping the key look', () => {
    const src = read('components/dashboard/DashboardBottomActionBar.tsx');
    const kbd = src.slice(src.indexOf('<kbd'), src.indexOf('>', src.indexOf('<kbd')));
    expect(kbd).toContain('text-xs');
    expect(kbd).toContain('text-muted-foreground');
    expect(kbd).not.toContain('text-muted-foreground/');
    expect(kbd).toContain('border');
    expect(kbd).toContain('rounded');
  });
});

describe("the chat's unread badge matches the bell's (fable taste note; round 10: one shared badge)", () => {
  const badgeSrc = read('components/common/UnreadBadge.tsx');
  const base = badgeSrc.slice(badgeSrc.indexOf('"inline-flex h-5'), badgeSrc.indexOf('",', badgeSrc.indexOf('"inline-flex h-5')));

  it('is 20 px high, 12 px digits, Gulf Blue like the bell when nothing is urgent', () => {
    expect(base).toContain('h-5');
    expect(base).toContain('min-w-5');
    expect(base).toContain('text-xs');
    expect(base).toContain('font-semibold');
    expect(badgeSrc).toContain('"bg-primary text-primary-foreground"');
  });

  it('caps the count as the bell does', () => {
    expect(badgeSrc).toContain('count > 9 ? "9+"');
  });

  it.each(['components/dashboard/DashboardHeader.tsx', 'pages/Dashboard.tsx', 'components/common/UnifiedNotificationCenter.tsx'])(
    '%s uses it, with Gulf Blue for the chat',
    (f) => {
      const src = read(f);
      expect(src).toContain('<UnreadBadge count={');
      expect(src).not.toMatch(/bg-destructive text-destructive-foreground text-\[10px\]/);
    },
  );
});

// Found in the round-9 captures: the "⌘K" an operator actually sees at 1440 is the header search's own hint,
// and MotorIQ's month arrows were squeezed to 32 px on a phone while "Loading events…" shared their row.
describe('leftovers the round-9 captures measured', () => {
  it('the header search hint is 12 px too', () => {
    const src = read('components/common/EnhancedGlobalSearch.tsx');
    const at = src.indexOf('data-testid="global-search-trigger"');
    const kbd = src.slice(src.indexOf('<kbd', at), src.indexOf('>', src.indexOf('<kbd', at)));
    expect(kbd).toContain('text-xs');
    expect(kbd).not.toContain('text-[10px]');
  });

  it("the pricing calendar's month arrows never shrink below their 40 px", () => {
    const src = read('components/dashboard/PricingCalendar.tsx');
    for (const name of ['Previous month', 'Next month']) {
      const at = src.indexOf(`aria-label="${name}"`);
      const tag = src.slice(src.lastIndexOf('<Button', at), src.indexOf('>', at));
      expect(tag).toContain('shrink-0');
    }
  });
});
