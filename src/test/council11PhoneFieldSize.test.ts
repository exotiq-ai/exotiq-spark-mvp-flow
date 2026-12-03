/**
 * Council round 11 (fable-C R10-1, carried to the fields outside chat): a text field under 16 px makes iPhone
 * Safari zoom the page when it is tapped. The shared Input and Textarea are 16 px below md; these fields set
 * their own smaller size and must follow the same rule.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(__dirname, '..', p), 'utf8');
const lineWith = (src: string, needle: string) => src.split('\n').filter((l) => l.includes(needle));

describe('text fields are 16 px on a phone', () => {
  it('the comment composer', () => {
    const [line] = lineWith(read('components/comments/EntityCommentComposer.tsx'), 'min-h-[36px] px-1 py-1.5');
    expect(line).toContain('text-base md:text-sm');
  });

  it("the booking calendar's search", () => {
    const [line] = lineWith(read('components/dashboard/BookingCalendar.tsx'), 'className="h-10 lg:h-8 pl-8');
    expect(line).toContain('text-base md:text-sm');
  });

  it("the record-payment dialog's small fields", () => {
    const src = read('components/dialogs/RecordPaymentDialog.tsx');
    // Input props sit on their own line; the Select triggers beside them are buttons, which do not zoom.
    const fields = src.split('\n').filter((l) => /^\s*className="h-8[^"]*text-/.test(l));
    expect(fields.length).toBeGreaterThanOrEqual(3);
    for (const line of fields) expect(line).toContain('text-base md:text-xs');
  });

  it('the quiet-hours time fields in notification preferences', () => {
    const fields = lineWith(read('components/common/NotificationPreferences.tsx'), 'border rounded-md bg-background');
    expect(fields.length).toBe(2);
    for (const line of fields) expect(line).toContain('text-base md:text-sm');
  });
});
