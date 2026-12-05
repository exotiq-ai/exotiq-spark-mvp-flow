/**
 * Council closing pass: the last small items the two closing agents listed as outside their files.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(__dirname, '..', p), 'utf8');

describe('closing-pass leftovers', () => {
  it('the damage severity menu uses one punctuation style', () => {
    const src = read('components/dialogs/DamageReportDialog.tsx');
    expect(src).toContain('>Minor, cosmetic only<');
    expect(src).toContain('>Moderate, requires repair<');
    expect(src).toContain('>Severe, vehicle out of service<');
    expect(src).toContain('>Total loss, unrepairable<');
  });

  it('the comment thread\'s audit note is 12 px', () => {
    const src = read('components/comments/EntityCommentThread.tsx');
    expect(src).not.toContain('text-[10px]');
  });

  it('Rari entity previews use sentence-case labels', () => {
    const src = read('components/rari/EntityPreview.tsx');
    expect(src).not.toContain('Total Value');
    expect(src).not.toContain('Daily Rate');
  });

  it("the document signer's page arrows are named", () => {
    const src = read('components/signing/TenantDocumentSigner.tsx');
    expect(src).toContain('aria-label="Previous page"');
    expect(src).toContain('aria-label="Next page"');
  });
});
