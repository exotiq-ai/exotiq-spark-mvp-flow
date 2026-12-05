// Settings → Locations: how a location's address and time zone are written out.

interface LocationAddressParts {
  address?: string | null;
  city?: string | null;
  state?: string | null;
  zip_code?: string | null;
}

const clean = (value: string | null | undefined): string => (value ?? '').trim();

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** True when `part` already appears in `address` as a whole word ("AZ" is not in "Plaza"). */
const alreadyIn = (address: string, part: string): boolean =>
  new RegExp(`(^|[^A-Za-z0-9])${escapeRegExp(part)}($|[^A-Za-z0-9])`, 'i').test(address);

/**
 * One address line. `address` is often the full formatted address already (street, city, state, zip),
 * so city / state / zip are added only when it does not contain them: it used to read
 * "100 Example Rd, Springfield, AZ 85000, Springfield, AZ".
 */
export function formatLocationAddress(location: LocationAddressParts): string {
  const address = clean(location.address);
  const city = clean(location.city);
  const state = clean(location.state);
  const zip = clean(location.zip_code);

  const missing = (part: string) => part !== '' && !(address && alreadyIn(address, part));
  const stateZip = [missing(state) ? state : '', missing(zip) ? zip : ''].filter(Boolean).join(' ');

  return [address, missing(city) ? city : '', stateZip].filter(Boolean).join(', ');
}

/**
 * "America/Phoenix" → "Phoenix time (MST)". The IANA identifier is an engineer's string; an operator
 * knows the city and the abbreviation. Unknown zones never throw: the place name is shown alone.
 */
export function formatTimeZoneLabel(timeZone: string | null | undefined, at: Date = new Date()): string {
  const zone = clean(timeZone);
  if (!zone) return '';
  const place = (zone.split('/').pop() ?? zone).replace(/_/g, ' ');
  let abbreviation = '';
  try {
    abbreviation =
      new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'short' })
        .formatToParts(at)
        .find((part) => part.type === 'timeZoneName')?.value ?? '';
  } catch {
    // Not a zone this runtime knows.
  }
  return abbreviation ? `${place} time (${abbreviation})` : `${place} time`;
}
