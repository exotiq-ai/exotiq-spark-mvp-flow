/**
 * Council round 10, area A.
 * - sonnet R9-1, fable R9-1: from 1024 to about 1140 px with the sidebar open the header pushed the theme switch
 *   and the account menu off the screen. The right-hand cluster never shrinks; the search is what gives way
 *   (an icon button until xl, a field that may narrow from xl), then the location picker's label truncates.
 * - opus R9-3, fable R9-3: one unread badge for the desktop header, the phone header and the bell.
 * - fable R9-2, R9-5, sonnet R9-3: the bell's panel names its row buttons, gives them 40 px below lg, and keeps
 *   its counts and labels at 12 px.
 */
import React from 'react';
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render } from '@testing-library/react';
import { UnreadBadge, formatUnread } from '@/components/common/UnreadBadge';

const read = (p: string) => readFileSync(resolve(__dirname, '..', p), 'utf8');
const openTag = (src: string, at: number) => src.slice(src.lastIndexOf('<', at), src.indexOf('>', at));
const classList = (tag: string) => (tag.match(/className="([^"]*)"/)?.[1] ?? '').split(/\s+/);

describe('the shared unread badge (opus R9-3, fable R9-3)', () => {
  it('is 20 px high, at least 20 px wide, 12 px digits, Gulf Blue', () => {
    const { container } = render(<UnreadBadge count={3} />);
    const el = container.firstElementChild!;
    const c = el.className.split(/\s+/);
    for (const k of ['h-5', 'min-w-5', 'text-xs', 'font-semibold', 'bg-primary', 'text-primary-foreground']) {
      expect(c).toContain(k);
    }
    expect(el.textContent).toBe('3');
  });

  it('caps at 9+, draws nothing at 0, and turns red only when asked', () => {
    expect(formatUnread(12)).toBe('9+');
    expect(formatUnread(9)).toBe('9');
    expect(render(<UnreadBadge count={0} />).container.firstElementChild).toBeNull();
    const red = render(<UnreadBadge count={2} tone="destructive" />).container.firstElementChild!;
    expect(red.className).toContain('bg-destructive');
    expect(red.className).not.toContain('bg-primary ');
  });

  it('is pinned to the corner of an icon button, or sits inline after a label', () => {
    const corner = render(<UnreadBadge count={1} />).container.firstElementChild!;
    expect(corner.className).toContain('absolute');
    const inline = render(<UnreadBadge count={1} placement="inline" />).container.firstElementChild!;
    expect(inline.className).not.toContain('absolute');
    expect(inline.className).toContain('ml-2');
  });

  it.each([
    'components/dashboard/DashboardHeader.tsx',
    'pages/Dashboard.tsx',
    'components/common/UnifiedNotificationCenter.tsx',
  ])('%s draws its counts with it and no hand-built badge', (f) => {
    const src = read(f);
    expect(src).toContain('<UnreadBadge');
    expect(src).not.toContain('text-[10px]');
    expect(src).not.toContain('min-w-[16px]');
  });

  it('the phone header chat button uses a 20 px icon like the bell', () => {
    const src = read('pages/Dashboard.tsx');
    const at = src.indexOf('<MessageSquare', src.indexOf('Top Navigation - Mobile'));
    expect(openTag(src, at + 1)).toContain('h-5 w-5');
  });
});

describe('the header never pushes its right-hand controls off the screen (sonnet R9-1, fable R9-1)', () => {
  const src = read('components/dashboard/DashboardHeader.tsx');
  const search = read('components/common/EnhancedGlobalSearch.tsx');

  it('the right-hand cluster never shrinks', () => {
    expect(src).toContain('<div className="flex shrink-0 items-center space-x-2">');
  });

  it('the search field is drawn from xl only, in a wrapper that may narrow', () => {
    const at = src.indexOf('<EnhancedGlobalSearch');
    const wrapper = classList(openTag(src, src.lastIndexOf('<div', at) + 1));
    for (const k of ['hidden', 'xl:flex', 'flex-1', 'min-w-0', 'max-w-md']) expect(wrapper).toContain(k);
    expect(wrapper).not.toContain('lg:flex');
  });

  it('below xl the search is the named icon button', () => {
    const at = src.indexOf('aria-label="Search"');
    const tag = src.slice(src.lastIndexOf('<Button', at), at);
    expect(tag).toContain('className="xl:hidden"');
  });

  it('the location group may shrink from lg, so the picker truncates its label', () => {
    const at = src.indexOf('<LocationSwitcher');
    const group = classList(openTag(src, src.lastIndexOf('<div', at) + 1));
    expect(group).toContain('min-w-0');
    expect(group).toContain('lg:flex-initial');
    expect(group).not.toContain('lg:flex-none');
  });

  it('the search trigger can narrow inside its wrapper instead of holding 256 px', () => {
    const at = search.indexOf('data-testid="global-search-trigger"');
    const tag = search.slice(at, search.indexOf('>', at));
    expect(tag).toContain('min-w-0');
    expect(tag).toContain('max-w-full');
  });

  it('the arithmetic: the header fits at every width with the longest logo and location name', () => {
    // Header content width = viewport - scrollbar 15 - sidebar - gutters. Sidebar: 72 px rail at 768, 240 open from 1024.
    const content = (vw: number, sidebar: number, gutters: number) => Math.min(vw - 15 - sidebar - gutters, 1280 - gutters);
    const longLeft = 160 + 12 + (24 + 16 + 8 + 150 + 8 + 16); // logo cap + gap + picker with a 150 px label = 394
    const icons = (n: number) => n * 40 + (n - 1) * 8;
    // Below xl: five icons (search, bell, chat, theme, account) and one 16 px gap.
    expect(96 + 12 + 222 + 16 + icons(5)).toBeLessThanOrEqual(content(768, 72, 48)); // below lg the logo cap is 96 px
    expect(longLeft + 16 + icons(5)).toBeLessThanOrEqual(content(1024, 240, 64));
    // From xl: four icons, the field with its 2 × 16 margins and two 16 px gaps keeps at least 256 px.
    expect(content(1280, 240, 64) - longLeft - icons(4) - 64).toBeGreaterThanOrEqual(256);
  });
});

describe("the bell's panel (fable R9-2, R9-5, sonnet R9-3)", () => {
  const src = read('components/common/UnifiedNotificationCenter.tsx');

  it.each([
    ['markAsRead(notification)', 'Mark as read: '],
    ['deleteNotification(notification)', 'Delete notification: '],
  ])('the %s button is named after the notification and is 40 px below lg', (call, label) => {
    const at = src.lastIndexOf(call); // the row button is the last call (round 12: the swipe calls it too)
    const tag = src.slice(src.lastIndexOf('<Button', at), at);
    expect(tag).toContain(`aria-label={\`${label}\${notification.title}\``);
    expect(tag).toContain('h-10 w-10 lg:h-7 lg:w-7');
    expect(tag).not.toMatch(/"h-6 w-6"/);
  });

  it("the AI type label is 12 px", () => {
    // Round 11: the label is a sentence-case word from AI_LEVEL_LABEL, no longer the upper-cased key.
    const at = src.indexOf('{AI_LEVEL_LABEL[notification.type]}');
    expect(src.slice(src.lastIndexOf('<Badge', at), at)).toContain('text-xs');
  });
});

// Seen in the first capture of the bell's panel (round 10): two titles on a phone, title-case and 28 px
// "View Details" buttons, and 32 px tabs on touch.
describe("the bell's panel, as first captured", () => {
  const src = readFileSync(resolve(__dirname, '..', 'components/common/UnifiedNotificationCenter.tsx'), 'utf8');

  it('has one visible title on a phone (the drawer title is for assistive tech only)', () => {
    expect(src).not.toContain('Notifications & AI Insights');
    expect(src).toMatch(/<DrawerHeader className="sr-only">\s*<DrawerTitle>Notifications<\/DrawerTitle>/);
  });

  it('"View details" is sentence case and a 40 px touch target below lg', () => {
    expect(src).not.toContain('View Details');
    const buttons = src.split('View details').length - 1;
    expect(buttons).toBe(2);
    expect(src.split('className="mt-2 h-10 lg:h-7 text-xs"').length - 1).toBe(2);
  });

  it('the tabs are 40 px on touch widths and say "AI insights"', () => {
    expect(src).toContain('<TabsList className="mx-4 mt-4 h-12 lg:h-10">');
    expect(src.split('className="flex-1 min-h-[40px] lg:min-h-0"').length - 1).toBe(3);
    expect(src).toContain('AI insights');
    expect(src).not.toContain('AI Insights');
  });
});
