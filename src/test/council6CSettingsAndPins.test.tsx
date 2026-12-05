import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fireEvent, render, screen } from '@testing-library/react';
import { SettingSwitchRow } from '@/components/dashboard/settings/SettingSwitchRow';
import { pinErrorMessage } from '@/hooks/usePinnedMessages';

// Council round 5 → 6, area C: pins, switch rows, Settings details and the Directory column.

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

const source = (path: string) => readFileSync(resolve(__dirname, '..', path), 'utf8');

describe('pinning a message that fails (fable-C R5-7)', () => {
  it('reads the unique-violation code of a plain-object Supabase error, not String(error)', () => {
    expect(pinErrorMessage({ code: '23505', message: 'duplicate key value violates unique constraint' })).toBe(
      'Message is already pinned',
    );
    expect(pinErrorMessage({ code: '23505', message: '' })).toBe('Message is already pinned');
  });

  it('says what went wrong otherwise, never "[object Object]"', () => {
    expect(pinErrorMessage({ code: '42501', message: 'permission denied' })).toBe("Couldn't pin the message: permission denied");
    expect(pinErrorMessage({})).toBe("Couldn't pin the message. Please try again.");
    expect(source('hooks/usePinnedMessages.ts')).not.toMatch(/String\(error\)\.includes/);
  });
});

describe('a switch row is one 44 px target (fable-C R5-6)', () => {
  const row = (onChange = vi.fn(), checked = false) => {
    render(
      <SettingSwitchRow
        id="team-updates"
        label="Team updates"
        description="When someone joins or leaves"
        checked={checked}
        onCheckedChange={onChange}
      />,
    );
    return onChange;
  };

  it('the row itself, switch included, is the label: a tap on its padding toggles', () => {
    const onChange = row();
    const toggle = screen.getByRole('switch', { name: /Team updates/ });
    const rowEl = toggle.closest('[data-setting-switch-row]') as HTMLElement;
    expect(rowEl.tagName).toBe('LABEL');
    expect(rowEl.className).toContain('min-h-[44px]');
    expect(rowEl.className).toContain('lg:min-h-0');
    fireEvent.click(rowEl);
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('a tap on the switch toggles it exactly once', () => {
    const onChange = row();
    fireEvent.click(screen.getByRole('switch', { name: /Team updates/ }));
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('every switch in the area sits in SettingSwitchRow or a label that covers its row', () => {
    for (const file of [
      'components/dashboard/settings/ComplianceOpsPanels.tsx',
      'components/dashboard/settings/BannerCustomizationSection.tsx',
    ]) {
      expect(source(file), file).not.toMatch(/<Switch\b/);
    }
    expect(source('components/settings/MileageRulesTable.tsx')).toMatch(
      /<label className=\{cn\("flex min-h-\[44px\][^"]*"[^}]*\}>\s*<Switch/,
    );
  });
});

describe('Settings details', () => {
  it('Legal: acceptance history loads with skeleton rows, like the lists above it (opus-C R5-5)', () => {
    const src = source('components/dashboard/settings/LegalSection.tsx');
    expect(src).toContain('data-testid="acceptance-history-loading"');
    expect(src).not.toMatch(/Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" \/>\s*Loading…/);
  });

  it('My account: password fields carry no bullets that read as a stored password (sonnet-C R5-2)', () => {
    const src = source('components/dashboard/settings/MyAccountSection.tsx');
    expect(src).not.toContain('placeholder="••••••••"');
    expect(src).toContain('placeholder="At least 8 characters"');
  });

  it('Business: "Preview" is the same label element as its neighbour, labelling an output (sonnet-C R5-3)', () => {
    const src = source('components/dashboard/settings/BusinessProfileSection.tsx');
    expect(src).toContain('<Label htmlFor="business-preview">Preview</Label>');
    expect(src).toContain('<output id="business-preview"');
    expect(src).not.toContain('<p className="text-sm font-medium leading-none">Preview</p>');
  });

  it('Business: "Change logo" and "Remove" stay on one line on a phone (opus-C R5-7)', () => {
    const src = source('components/shared/CompanyLogoUpload.tsx');
    expect(src).toContain('flex min-w-0 flex-nowrap items-center gap-2" data-testid="logo-actions"');
    expect(src).not.toMatch(/flex flex-wrap items-center gap-2/);
    expect(src).toMatch(/h-16 w-16"\} shrink-0 rounded-xl/);
  });
});

describe('Directory: the role badge is a column (fable-C R5-3)', () => {
  it("keeps the actions button's 40 px on your own row, from sm up", () => {
    const src = source('components/dashboard/TeamDirectorySection.tsx');
    expect(src).toMatch(/isAdmin && member\.isCurrentUser && \(\s*<span className="hidden h-10 w-10 sm:block" aria-hidden="true"/);
  });
});
