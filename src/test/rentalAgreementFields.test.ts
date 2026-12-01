// What the rental agreement's front page is filled with. fill-rental-template fills a team's PDF by form-field name;
// these are the values it uses. Dates and times are shown in the team's time zone (the edge function runs in UTC, so
// an evening pickup used to print as the next day), mileage is what check-in will actually charge, and nothing is
// invented when a value is missing.
import { describe, expect, test } from "vitest";
import {
  buildRentalAgreementFields,
  rentalDaysInZone,
} from "../../supabase/functions/_shared/rentalAgreementFields";

const NOW = new Date("2026-12-01T15:00:00Z");

const booking = {
  id: "b-1",
  booking_ref: "BK-00042",
  start_date: "2026-12-12T15:00:00Z", // 10:00 AM in New York
  end_date: "2026-12-14T15:00:00Z",
  daily_rate: 700,
  total_value: 1400,
  deposit_amount: 1000,
  delivery_fee: 0,
  pickup_location: "Main lot",
  dropoff_location: "Main lot",
  delivery_address: null,
  mileage_limit: 100,
  mileage_overage_fee: 5.6,
  unlimited_mileage: false,
  pickup_odometer: 12034,
  pickup_fuel_level: 75,
  customer_name: "Booking Name",
  customer_email: "booking@example.test",
  customer_phone: "555-0100",
  vehicle_name: "Booking Vehicle",
};

const customer = {
  full_name: "Test Renter",
  email: "renter@example.test",
  phone: "555-0199",
  address: "1 Test St, Testville, FL",
  drivers_license: "T000-000-00-000-0",
  license_expiry: "2029-08-17",
  date_of_birth: "1990-01-31",
  insurance_provider: "Test Mutual",
  insurance_policy: "POL-1",
  insurance_expiry: "2027-06-30",
};

const vehicle = {
  name: "Test Coupe",
  year: 2024,
  make: "Testmake",
  model: "Coupe",
  color: "Silver",
  vin: "1TESTVIN000000001",
  license_plate: "TST 001",
};

const team = {
  name: "Test Fleet",
  business_address: "100 Harbor Way, Testville, FL 00000",
  support_phone: "(813) 555-0100",
  support_email: "rentals@example.test",
  timezone: "America/New_York",
};

const build = (over: Partial<Parameters<typeof buildRentalAgreementFields>[0]> = {}) =>
  buildRentalAgreementFields({ booking, customer, vehicle, team, now: NOW, ...over });

describe("buildRentalAgreementFields", () => {
  test("fills renter, vehicle and operator details from the customer, vehicle and team", () => {
    const f = build();
    expect(f.customer_name).toBe("Test Renter");
    expect(f.customer_email).toBe("renter@example.test");
    expect(f.customer_address).toBe("1 Test St, Testville, FL");
    expect(f.drivers_license).toBe("T000-000-00-000-0");
    expect(f.vehicle_vin).toBe("1TESTVIN000000001");
    expect(f.vehicle_plate).toBe("TST 001");
    expect(f.vehicle_year).toBe("2024");
    expect(f.operator_name).toBe("Test Fleet");
    expect(f.operator_address).toBe("100 Harbor Way, Testville, FL 00000");
    expect(f.operator_contact).toBe("(813) 555-0100 · rentals@example.test");
    expect(f.booking_ref).toBe("BK-00042");
  });

  test("the team's business address is stored as parts (Settings → Business profile) and printed on one line", () => {
    const f = build({
      team: { ...team, business_address: { line1: "100 Harbor Way", line2: "Suite 2", city: "Testville", region: "FL", postal_code: "00000" } },
    });
    expect(f.operator_address).toBe("100 Harbor Way, Suite 2, Testville, FL 00000");
    const partial = build({ team: { ...team, business_address: { city: "Testville", region: "FL" } } });
    expect(partial.operator_address).toBe("Testville, FL");
    expect(build({ team: { ...team, business_address: {} } }).operator_address).toBe("");
  });

  test("dates of birth and licence expiry are calendar dates, not shifted by a time zone", () => {
    const f = build();
    expect(f.date_of_birth).toBe("Jan 31, 1990");
    expect(f.license_expiry).toBe("Aug 17, 2029");
    expect(f.insurance_expiry).toBe("Jun 30, 2027");
  });

  test("pickup and return are shown with the time, in the team's time zone", () => {
    const f = build();
    expect(f.rental_start).toBe("Dec 12, 2026");
    expect(f.rental_end).toBe("Dec 14, 2026");
    expect(f.rental_start_at).toBe("Dec 12, 2026, 10:00 AM");
    expect(f.rental_end_at).toBe("Dec 14, 2026, 10:00 AM");
    expect(f.agreement_date).toBe("December 1, 2026");
  });

  test("an evening pickup keeps its own date in the team's zone", () => {
    const f = build({ booking: { ...booking, start_date: "2026-12-13T01:30:00Z" } }); // 8:30 PM on the 12th in NY
    expect(f.rental_start).toBe("Dec 12, 2026");
    expect(f.rental_start_at).toBe("Dec 12, 2026, 8:30 PM");
  });

  test("without a time zone, times are labelled UTC instead of pretending to be local", () => {
    const f = build({ team: { ...team, timezone: null }, locationTimezone: null });
    expect(f.rental_start_at).toBe("Dec 12, 2026, 3:00 PM UTC");
  });

  test("the pickup location's time zone is used when the team has none", () => {
    const f = build({ team: { ...team, timezone: null }, locationTimezone: "America/Los_Angeles" });
    expect(f.rental_start_at).toBe("Dec 12, 2026, 7:00 AM");
  });

  test("charges: days, rate, total, deposit; a zero delivery fee is left blank", () => {
    const f = build();
    expect(f.rental_days).toBe("2");
    expect(f.daily_rate).toBe("$700.00");
    expect(f.total_value).toBe("$1,400.00");
    expect(f.deposit_amount).toBe("$1,000.00");
    expect(f.delivery_fee).toBe("");
    expect(build({ booking: { ...booking, delivery_fee: 150 } }).delivery_fee).toBe("$150.00");
  });

  test("mileage is the booking's own allowance and rate — what check-in charges", () => {
    const f = build();
    expect(f.mileage_limit).toBe("100");
    expect(f.miles_included).toBe("100 / day (200 total)");
    expect(f.excess_mile_rate).toBe("$5.60 / mile");
  });

  test("unlimited mileage says so and has no excess rate", () => {
    const f = build({ booking: { ...booking, unlimited_mileage: true } });
    expect(f.miles_included).toBe("Unlimited");
    expect(f.excess_mile_rate).toBe("");
  });

  test("a booking with no mileage rule leaves both mileage fields blank", () => {
    const f = build({ booking: { ...booking, mileage_limit: null, mileage_overage_fee: null } });
    expect(f.miles_included).toBe("");
    expect(f.excess_mile_rate).toBe("");
  });

  test("odometer and fuel at pickup come from the check-out readings", () => {
    const f = build();
    expect(f.odometer_out).toBe("12,034");
    expect(f.fuel_out).toBe("75%");
    const none = build({ booking: { ...booking, pickup_odometer: null, pickup_fuel_level: null } });
    expect(none.odometer_out).toBe("");
    expect(none.fuel_out).toBe("");
  });

  test("falls back to the booking's own contact details when no customer is linked", () => {
    const f = build({ customer: null, vehicle: null });
    expect(f.customer_name).toBe("Booking Name");
    expect(f.customer_email).toBe("booking@example.test");
    expect(f.vehicle_name).toBe("Booking Vehicle");
    expect(f.drivers_license).toBe("");
  });

  test("missing values are empty strings, never 'null' or 'undefined'", () => {
    const f = buildRentalAgreementFields({
      booking: { id: "b-2", start_date: "2026-12-12T15:00:00Z", end_date: "2026-12-13T15:00:00Z" },
      customer: null,
      vehicle: null,
      team: null,
      now: NOW,
    });
    for (const [key, value] of Object.entries(f)) {
      expect(typeof value, key).toBe("string");
      expect(value, key).not.toMatch(/null|undefined|NaN/);
    }
  });
});

describe("rentalDaysInZone", () => {
  test("counts calendar days in the zone, at least one", () => {
    expect(rentalDaysInZone("2026-12-12T15:00:00Z", "2026-12-14T15:00:00Z", "America/New_York")).toBe(2);
    expect(rentalDaysInZone("2026-12-12T15:00:00Z", "2026-12-12T20:00:00Z", "America/New_York")).toBe(1);
    // 10 AM on the 12th to 10 PM on the 14th in New York is two days; read in UTC the end falls on the 15th.
    expect(rentalDaysInZone("2026-12-12T15:00:00Z", "2026-12-15T03:00:00Z", "America/New_York")).toBe(2);
  });
});
