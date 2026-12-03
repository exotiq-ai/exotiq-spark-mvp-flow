// Round 13, area Y: overlays reached from Vault.
// R12-6 — the document preview's header leaves room for the dialog's own close button; its icon buttons are named
//          and 40 px below lg; a long name truncates with a title.
// R12-7 — a claim photo's remove button is always visible, named, 40 px below lg (24 px from lg).
// R12-8 — a comment's menu button is reachable on touch widths and by focus, named, 40 px below lg; Send is 40 px.
// R12-10 — each file picker is a real button a keyboard reaches.
// R12-11 — no 10–11 px text in the comment row, composer or the signer's ESIGN line.
// R12-12 — "Document file *".
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import fs from 'fs';
import path from 'path';

vi.mock('@/integrations/supabase/client', () => {
  const result = { data: [], error: null };
  const chain: Record<string, unknown> = {};
  const self = () => chain;
  for (const k of ['select', 'eq', 'neq', 'in', 'order', 'limit', 'gte', 'lte', 'is', 'not', 'or', 'match']) chain[k] = self;
  chain.maybeSingle = () => Promise.resolve({ data: null, error: null });
  chain.single = () => Promise.resolve({ data: null, error: null });
  chain.then = (resolve: (v: typeof result) => unknown) => Promise.resolve(result).then(resolve);
  return {
    supabase: {
      from: () => chain,
      rpc: () => Promise.resolve({ data: null, error: null }),
      auth: { getUser: () => Promise.resolve({ data: { user: { id: 'user-1' } } }) },
      functions: { invoke: () => Promise.resolve({ data: null, error: null }) },
      storage: { from: () => ({ upload: vi.fn(), getPublicUrl: () => ({ data: { publicUrl: '' } }) }) },
    },
  };
});
vi.mock('@/lib/photoUpload', () => ({
  uploadVehiclePhoto: (file: File) => Promise.resolve({ url: `https://example.test/${file.name}`, error: null }),
}));
vi.mock('@/contexts/TeamContext', () => ({
  useTeam: () => ({ currentTeam: { id: 'team-1', currency: 'USD' }, currentLocation: null, selectedLocationId: 'all', locations: [] }),
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'user-1' } }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }), toast: vi.fn() }));
vi.mock('@/contexts/FleetContext', () => ({
  useFleet: () => ({
    createDamageClaim: vi.fn(),
    bookings: [],
    vehicles: [],
    customers: [],
    payments: [],
    documents: [],
  }),
}));

import { DocumentPreviewDialog } from '@/components/common/DocumentPreviewDialog';
import { DamageReportDialog } from '@/components/dialogs/DamageReportDialog';
import { InsuranceUploadDialog } from '@/components/dialogs/InsuranceUploadDialog';
import { EntityCommentItem } from '@/components/comments/EntityCommentItem';
import { EntityCommentComposer } from '@/components/comments/EntityCommentComposer';
import type { EntityComment } from '@/hooks/useEntityComments';

beforeAll(() => {
  Element.prototype.scrollIntoView = Element.prototype.scrollIntoView || (() => {});
  Element.prototype.hasPointerCapture = Element.prototype.hasPointerCapture || (() => false);
  globalThis.fetch = vi.fn(() => Promise.resolve(new Response('x'))) as typeof fetch;
  URL.createObjectURL = URL.createObjectURL || (() => 'blob:test');
  URL.revokeObjectURL = URL.revokeObjectURL || (() => {});
});

const read = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
const noop = () => {};

describe('council 13 Y — document preview header (R12-6)', () => {
  it('keeps room for the close button and names its 40 px icon buttons', () => {
    render(
      <DocumentPreviewDialog open onOpenChange={noop} documentUrl="https://example.test/a.pdf" documentName="Rental agreement with a very long name.pdf" />,
    );
    const title = screen.getByRole('heading', { name: 'Rental agreement with a very long name.pdf' });
    expect(title).toHaveAttribute('title', 'Rental agreement with a very long name.pdf');
    expect(title.className).toContain('truncate');
    // The header reserves 48 px on the right for the dialog's own close (absolute, right-4, 16 px wide).
    expect(title.parentElement?.className).toContain('pr-12');
    for (const name of ['Download', 'Open in new tab']) {
      const b = screen.getByRole('button', { name });
      expect(b.className).toContain('h-10');
      expect(b.className).toContain('w-10');
      expect(b.className).toContain('lg:h-8');
      expect(b.className).toContain('lg:w-8');
    }
  });
});

describe('council 13 Y — new claim photos (R12-7, R12-10)', () => {
  it('the photo picker is a button; a photo can be removed by a named, always-visible control', async () => {
    render(<DamageReportDialog open onOpenChange={noop} vehicles={[]} />);
    const picker = screen.getByRole('button', { name: /Click to upload damage photos/ });
    expect(picker.tagName).toBe('BUTTON');
    expect(picker).toHaveAttribute('type', 'button');
    expect(picker.className).toContain('focus-visible:ring-2');

    const input = screen.getByLabelText('Damage photos') as HTMLInputElement;
    const file = new File(['x'], 'front-bumper.jpg', { type: 'image/jpeg' });
    fireEvent.change(input, { target: { files: [file] } });

    const remove = await screen.findByRole('button', { name: 'Remove photo 1' });
    expect(remove.className).not.toMatch(/opacity-0/);
    expect(remove.className).toContain('h-10');
    expect(remove.className).toContain('w-10');
    expect(remove.className).toContain('lg:h-6');
    expect(remove.className).toContain('lg:w-6');
    fireEvent.click(remove);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Remove photo 1' })).not.toBeInTheDocument());
  });

  it('the picker (a native button, so Enter and Space click it) opens the file chooser', () => {
    render(<DamageReportDialog open onOpenChange={noop} vehicles={[]} />);
    const input = screen.getByLabelText('Damage photos') as HTMLInputElement;
    const click = vi.spyOn(input, 'click');
    fireEvent.click(screen.getByRole('button', { name: /Click to upload damage photos/ }));
    expect(click).toHaveBeenCalledTimes(1);
  });
});

describe('council 13 Y — insurance upload (R12-10)', () => {
  it('the picker is a focusable button that opens the file chooser', () => {
    render(
      <InsuranceUploadDialog
        open
        onOpenChange={noop}
        customer={{
          id: 'c1',
          full_name: 'Test renter',
          email: 'renter@example.test',
          insurance_provider: null,
          insurance_policy: null,
          insurance_expiry: null,
        }}
        onComplete={noop}
      />,
    );
    const picker = screen.getByRole('button', { name: /Click to upload or drag and drop/ });
    expect(picker).toHaveAttribute('type', 'button');
    expect(picker.className).toContain('focus-visible:ring-2');
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const click = vi.spyOn(input, 'click');
    fireEvent.click(picker);
    expect(click).toHaveBeenCalledTimes(1);
  });

  it('the preview remove button is named, sized and not nested inside the picker', () => {
    const src = read('src/components/dialogs/InsuranceUploadDialog.tsx');
    expect(src).toContain('aria-label="Remove file"');
    expect(src).toMatch(/h-10 w-10 lg:h-6 lg:w-6/);
    expect(src).not.toMatch(/<div[^>]*\n?[^>]*onClick=\{\(\) => fileInputRef\.current\?\.click\(\)\}/);
  });
});

describe('council 13 Y — document upload (R12-10, R12-12)', () => {
  it('the picker is a button, the label is sentence case', () => {
    const src = read('src/components/dialogs/DocumentUploadDialog.tsx');
    expect(src).toContain('Document file *');
    expect(src).not.toContain('Document File');
    expect(src).not.toMatch(/<label\s+htmlFor="doc-file-upload"/);
    expect(src).toMatch(/<button\s+type="button"\s+onClick=\{\(\) => fileInputRef\.current\?\.click\(\)\}/);
  });
});

const ctx = { conversationMemberIds: [], teamMembers: [], groups: [] };
const comment = (over: Partial<EntityComment> = {}): EntityComment => ({
  id: 'cm-1',
  user_id: 'user-1',
  entity_type: 'damage_claim',
  entity_id: 'claim-1',
  content: 'Checked the bumper',
  mentions: null,
  parent_id: null,
  is_resolved: false,
  created_at: '2026-11-30T15:00:00Z',
  updated_at: null,
  author: { id: 'user-1', full_name: 'Test operator', email: 'op@example.test', avatar_url: null, handle: null },
  ...over,
});

describe('council 13 Y — comment thread (R12-8, R12-11)', () => {
  it('the menu button is named, 40 px below lg and only hover-hidden from lg', () => {
    render(<EntityCommentItem comment={comment()} ctx={ctx} currentUserId="user-1" onDelete={noop} onToggleResolved={noop} />);
    const trigger = screen.getByRole('button', { name: 'Comment actions' });
    expect(trigger.className).toContain('h-10');
    expect(trigger.className).toContain('w-10');
    expect(trigger.className).toContain('lg:h-7');
    const wrapper = trigger.parentElement as HTMLElement;
    const hidden = wrapper.className.split(/\s+/).filter((c) => c.includes('opacity-0'));
    expect(hidden).toEqual(['lg:opacity-0']);
    expect(wrapper.className).toContain('lg:group-hover:opacity-100');
    expect(wrapper.className).toContain('lg:focus-within:opacity-100');
  });

  it('time and "Resolved" are 12 px; "Resolved" uses the status text token', () => {
    render(<EntityCommentItem comment={comment({ is_resolved: true })} ctx={ctx} currentUserId="user-1" />);
    const resolved = screen.getByText('Resolved');
    expect(resolved.className).toContain('text-xs');
    expect(resolved.className).toContain('text-success-text');
    const src = read('src/components/comments/EntityCommentItem.tsx');
    expect(src).not.toMatch(/text-\[1[01]px\][^"]*text-muted-foreground/);
  });

  it('Send is 40 px below lg and named', () => {
    render(<EntityCommentComposer ctx={ctx} canMentionAll={false} posting={false} onSubmit={noop} />);
    const send = screen.getByRole('button', { name: 'Send comment' });
    expect(send.className).toContain('h-10');
    expect(send.className).toContain('w-10');
    expect(send.className).toContain('lg:h-8');
    expect(send.className).toContain('lg:w-8');
  });

  it('no 10–11 px text in the composer, the comment row or the signer', () => {
    for (const f of [
      'src/components/comments/EntityCommentComposer.tsx',
      'src/components/signing/TenantDocumentSigner.tsx',
    ]) {
      expect(read(f), f).not.toMatch(/text-\[1[01]px\]/);
    }
    // The avatar's initials sit inside a 28 px circle and are not page text.
    const item = read('src/components/comments/EntityCommentItem.tsx').replace(/<AvatarFallback className="text-\[10px\]">/, '');
    expect(item).not.toMatch(/text-\[1[01]px\]/);
  });
});
