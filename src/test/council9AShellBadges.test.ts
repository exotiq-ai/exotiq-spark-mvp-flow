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

describe("the chat's unread badge matches the bell's (fable taste note)", () => {
  const src = read('components/dashboard/DashboardHeader.tsx');
  const at = src.indexOf('{totalUnread > 0 && (');
  const badge = src.slice(src.indexOf('<span', at), src.indexOf('>', src.indexOf('<span', at)));

  it('is 20 px high, 12 px digits, Gulf Blue like the bell when nothing is urgent', () => {
    expect(badge).toContain('h-5');
    expect(badge).toContain('min-w-5');
    expect(badge).toContain('text-xs');
    expect(badge).toContain('font-semibold');
    expect(badge).toContain('bg-primary');
    expect(badge).toContain('text-primary-foreground');
    expect(badge).not.toContain('bg-destructive');
  });

  it("caps the count as the bell does", () => {
    expect(src).toContain("totalUnread > 9 ? '9+' : totalUnread");
  });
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
