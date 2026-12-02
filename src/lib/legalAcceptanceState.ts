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
