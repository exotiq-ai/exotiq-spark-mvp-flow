import { describeError } from '@/lib/describeError';

/**
 * What the renter acknowledges before signing a rental agreement in person. Shown for every team, so each point
 * refers to the team's own agreement instead of stating one team's rules.
 */
export const RENTAL_ACKNOWLEDGEMENTS: readonly string[] = [
  'I have read and understand all terms and conditions of this Agreement.',
  "I confirm that I hold a valid driver's license and am legally authorized to operate a motor vehicle.",
  'I confirm that my insurance policy covers exotic/high-value vehicles and have provided proof of coverage.',
  'I have inspected the Vehicle and acknowledge its current condition as documented.',
  'I understand that I am personally liable for any damage, loss, or violation occurring during the rental period.',
  'I understand that the Vehicle is equipped with GPS tracking and I consent to location monitoring.',
  "I have been informed of the Vehicle's fuel requirements stated in this Agreement.",
  'I understand that this Vehicle may not be operated by anyone not listed on this Agreement.',
];

interface TemplateDocument {
  file_url: string;
}

// One shape (not a union): this project compiles without strictNullChecks, so `ok` would not narrow a union.
export interface SigningDocumentResult<T> {
  ok: boolean;
  document?: T;
  message?: string;
}

/**
 * The document to sign after fill-rental-template ran. Without a filled PDF the renter would be handed the blank
 * template to sign, so any failure is refused with the real reason.
 */
export function signingDocumentFromFill<T extends TemplateDocument>(
  doc: T,
  result: { filledPdfUrl?: string; error?: unknown } | null | undefined,
  error: unknown,
): SigningDocumentResult<T> {
  const failure = error ?? result?.error;
  if (failure) {
    return { ok: false, message: describeError(failure, 'The agreement could not be filled from this booking.') };
  }
  if (!result?.filledPdfUrl) {
    return { ok: false, message: 'The agreement could not be filled from this booking.' };
  }
  return { ok: true, document: { ...doc, file_url: result.filledPdfUrl } };
}
