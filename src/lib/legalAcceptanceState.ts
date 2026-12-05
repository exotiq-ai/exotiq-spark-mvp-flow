import { LEGAL_DOCS } from '@/lib/legal/versions';

// Settings → Legal: what a policy row is allowed to say.
// A slow or failed fetch of the acceptance record used to read as "Not yet accepted" with live Accept
// buttons on every policy. "Not accepted" is a fact we may only state from a record that actually loaded.

export type LegalLoadPhase = 'loading' | 'error' | 'ready';
export type LegalRowState = 'loading' | 'error' | 'accepted' | 'older' | 'missing';

export function legalLoadPhase(input: { loading: boolean; hasLoaded: boolean; loadFailed: boolean }): LegalLoadPhase {
  if (input.loadFailed) return 'error';
  // A reload after an acceptance keeps the record already on screen.
  if (input.hasLoaded) return 'ready';
  return 'loading';
}

export function legalRowState(input: {
  phase: LegalLoadPhase;
  acceptedVersion: string | undefined;
  currentVersion: string;
}): LegalRowState {
  if (input.phase !== 'ready') return input.phase;
  if (input.acceptedVersion === undefined) return 'missing';
  return input.acceptedVersion === input.currentVersion ? 'accepted' : 'older';
}

/** Accept may be offered only when the loaded record shows the current version is not on file. */
export function canOfferAccept(state: LegalRowState): boolean {
  return state === 'older' || state === 'missing';
}

// The acceptance history named its documents by database key ("Aup · v2026-06-14", "Transfer_addendum"),
// directly under a list that names them properly.

/** "Acceptable Use Policy" for "aup". A key with no published document is put in words, never shown raw. */
export function legalDocumentLabel(documentType: string | null | undefined): string {
  const key = (documentType ?? '').trim();
  if (!key) return 'Document';
  const known = (LEGAL_DOCS as Record<string, { label: string } | undefined>)[key];
  if (known) return known.label;
  const words = key.replace(/_+/g, ' ').trim().toLowerCase();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : 'Document';
}
