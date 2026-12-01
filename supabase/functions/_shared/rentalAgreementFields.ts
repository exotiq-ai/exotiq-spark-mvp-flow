// Values for a team's rental agreement PDF, keyed by form-field name. fill-rental-template fills every field whose
// name is here; a template may use any subset. Pure: no Deno or Supabase imports, so vitest covers it
// (src/test/rentalAgreementFields.test.ts).
//
// Rules:
// - Dates and times are shown in the team's time zone (or the pickup location's). The function runs in UTC, so an
//   evening pickup used to print as the next day. Without any zone, times say "UTC" rather than pretend to be local.
// - Calendar dates (date of birth, licence and insurance expiry) are printed as stored, never shifted by a zone.
// - Mileage is the booking's own allowance and rate: that is what check-in charges (computeMileageOverage).
// - A missing value is an empty string. Nothing is invented.

type Num = number | string | null | undefined;
type Str = string | null | undefined;

export interface AgreementBooking {
  id: string;
  booking_ref?: Str;
  start_date: string;
  end_date: string;
  daily_rate?: Num;
  total_value?: Num;
  deposit_amount?: Num;
  security_deposit_amount?: Num;
  delivery_fee?: Num;
  pickup_location?: Str;
  dropoff_location?: Str;
  delivery_address?: Str;
  mileage_limit?: Num;
  mileage_overage_fee?: Num;
  unlimited_mileage?: boolean | null;
  pickup_odometer?: Num;
  pickup_fuel_level?: Num;
  customer_name?: Str;
  customer_email?: Str;
  customer_phone?: Str;
  vehicle_name?: Str;
}

export interface AgreementCustomer {
  full_name?: Str;
  email?: Str;
  phone?: Str;
  address?: Str;
  drivers_license?: Str;
  license_expiry?: Str;
  date_of_birth?: Str;
  insurance_provider?: Str;
  insurance_policy?: Str;
  insurance_expiry?: Str;
}

export interface AgreementVehicle {
  name?: Str;
  year?: Num;
  make?: Str;
  model?: Str;
  color?: Str;
  vin?: Str;
  license_plate?: Str;
}

/** teams.business_address as Settings → Business profile saves it. */
export interface BusinessAddressParts {
  line1?: Str;
  line2?: Str;
  city?: Str;
  region?: Str;
  postal_code?: Str;
}

export interface AgreementTeam {
  name?: Str;
  /** Saved as parts by Settings; a plain string is accepted too. */
  business_address?: BusinessAddressParts | string | null;
  support_phone?: Str;
  support_email?: Str;
  timezone?: Str;
}

export interface AgreementFieldInput {
  booking: AgreementBooking;
  customer?: AgreementCustomer | null;
  vehicle?: AgreementVehicle | null;
  team?: AgreementTeam | null;
  /** Time zone of the booking's pickup location, used when the team has none. */
  locationTimezone?: Str;
  now: Date;
}

const text = (v: unknown): string => (v === null || v === undefined ? "" : String(v).trim());

const num = (v: Num): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const money = (v: Num): string => {
  const n = num(v);
  if (n === null) return "";
  return `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

// Intl puts narrow/no-break spaces before AM/PM; the PDF's standard font can only encode a plain space.
const plainSpaces = (s: string) => s.replace(/[\u202f\u00a0]/g, " ");

const validZone = (zone: Str): string | null => {
  const z = text(zone);
  if (!z) return null;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: z });
    return z;
  } catch {
    return null;
  }
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A stored calendar date ("1990-01-31" or a timestamp) printed as written: "Jan 31, 1990". */
const calendarDate = (v: Str): string => {
  const s = text(v);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return s;
  const month = MONTHS[Number(m[2]) - 1];
  return month ? `${month} ${Number(m[3])}, ${m[1]}` : s;
};

const ymdInZone = (d: Date, zone: string): string => {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
};

const dateInZone = (iso: Str, zone: string): string => {
  const d = new Date(text(iso));
  if (!text(iso) || Number.isNaN(d.getTime())) return "";
  return calendarDate(ymdInZone(d, zone));
};

const dateTimeInZone = (iso: Str, zone: string, labelUtc: boolean): string => {
  const d = new Date(text(iso));
  if (!text(iso) || Number.isNaN(d.getTime())) return "";
  const time = plainSpaces(
    new Intl.DateTimeFormat("en-US", { timeZone: zone, hour: "numeric", minute: "2-digit" }).format(d),
  );
  return `${dateInZone(iso, zone)}, ${time}${labelUtc ? " UTC" : ""}`;
};

/** "line1, line2, city, region postal_code" with empty parts left out. */
const oneLineAddress = (a: AgreementTeam["business_address"]): string => {
  if (!a) return "";
  if (typeof a === "string") return text(a);
  const regionZip = [text(a.region), text(a.postal_code)].filter(Boolean).join(" ");
  return [text(a.line1), text(a.line2), text(a.city), regionZip].filter(Boolean).join(", ");
};

/** Calendar days from pickup to return in the zone, at least one (same rule as calculateRentalDays). */
export function rentalDaysInZone(start: string, end: string, zone: string): number {
  const a = new Date(start);
  const b = new Date(end);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return 1;
  const toUtcMidnight = (ymd: string) => Date.parse(`${ymd}T00:00:00Z`);
  const days = Math.round((toUtcMidnight(ymdInZone(b, zone)) - toUtcMidnight(ymdInZone(a, zone))) / 86_400_000);
  return Math.max(1, days);
}

export function buildRentalAgreementFields(input: AgreementFieldInput): Record<string, string> {
  const { booking, now } = input;
  const customer = input.customer ?? {};
  const vehicle = input.vehicle ?? {};
  const team = input.team ?? {};

  const teamZone = validZone(team.timezone) ?? validZone(input.locationTimezone);
  const zone = teamZone ?? "UTC";
  const labelUtc = teamZone === null;

  const days = rentalDaysInZone(booking.start_date, booking.end_date, zone);

  const perDay = num(booking.mileage_limit);
  const rate = num(booking.mileage_overage_fee);
  const unlimited = booking.unlimited_mileage === true;
  const hasMileageRule = !unlimited && perDay !== null && perDay >= 0 && rate !== null && rate >= 0;
  const milesIncluded = unlimited
    ? "Unlimited"
    : hasMileageRule
      ? `${perDay!.toLocaleString("en-US")} / day (${(perDay! * days).toLocaleString("en-US")} total)`
      : "";

  const odometer = num(booking.pickup_odometer);
  const fuel = num(booking.pickup_fuel_level);
  const deliveryFee = num(booking.delivery_fee);

  const contact = [text(team.support_phone), text(team.support_email)].filter(Boolean).join(" · ");
  const longDate = plainSpaces(
    new Intl.DateTimeFormat("en-US", { timeZone: zone, month: "long", day: "numeric", year: "numeric" }).format(now),
  );

  return {
    // Renter
    customer_name: text(customer.full_name) || text(booking.customer_name),
    customer_email: text(customer.email) || text(booking.customer_email),
    customer_phone: text(customer.phone) || text(booking.customer_phone),
    customer_address: text(customer.address),
    drivers_license: text(customer.drivers_license),
    license_expiry: calendarDate(customer.license_expiry),
    date_of_birth: calendarDate(customer.date_of_birth),
    insurance_provider: text(customer.insurance_provider),
    insurance_policy: text(customer.insurance_policy),
    insurance_expiry: calendarDate(customer.insurance_expiry),

    // Vehicle
    vehicle_name: text(vehicle.name) || text(booking.vehicle_name),
    vehicle_year: num(vehicle.year) !== null ? String(num(vehicle.year)) : "",
    vehicle_make: text(vehicle.make),
    vehicle_model: text(vehicle.model),
    vehicle_vin: text(vehicle.vin),
    vehicle_plate: text(vehicle.license_plate),
    vehicle_color: text(vehicle.color),
    odometer_out: odometer !== null && odometer > 0 ? odometer.toLocaleString("en-US") : "",
    fuel_out: fuel !== null ? `${Math.round(fuel)}%` : "",

    // Rental period and charges
    rental_start: dateInZone(booking.start_date, zone),
    rental_end: dateInZone(booking.end_date, zone),
    rental_start_at: dateTimeInZone(booking.start_date, zone, labelUtc),
    rental_end_at: dateTimeInZone(booking.end_date, zone, labelUtc),
    rental_days: String(days),
    daily_rate: money(booking.daily_rate),
    total_value: money(booking.total_value),
    deposit_amount: money(num(booking.deposit_amount) || num(booking.security_deposit_amount)),
    delivery_fee: deliveryFee !== null && deliveryFee > 0 ? money(deliveryFee) : "",
    pickup_location: text(booking.pickup_location),
    dropoff_location: text(booking.dropoff_location),
    delivery_address: text(booking.delivery_address),
    mileage_limit: perDay !== null ? String(perDay) : "",
    miles_included: milesIncluded,
    excess_mile_rate: hasMileageRule ? `${money(rate)} / mile` : "",

    // Operator and agreement
    operator_name: text(team.name),
    operator_address: oneLineAddress(team.business_address),
    operator_contact: contact,
    agreement_date: longDate,
    today_date: longDate,
    booking_id: booking.id,
    booking_ref: text(booking.booking_ref),
  };
}
