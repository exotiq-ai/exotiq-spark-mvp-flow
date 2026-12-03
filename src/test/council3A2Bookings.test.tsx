/**
 * Council round 3, area A2 (bookings): the two booking lists on the Overview, and the Payments tab
 * whose summary figures are its filter.
 */
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent, render, screen } from "@testing-library/react";
import { UpcomingBookingsCard } from "@/components/dashboard/UpcomingBookingsCard";
import { PreviousBookingsCard } from "@/components/dashboard/PreviousBookingsCard";
import { bookingListSummary, rentalLengthLabel } from "@/lib/bookingListSummary";
import { PAYMENT_FILTER_ACTION, PAYMENT_FILTER_HEADING } from "@/lib/paymentDueStatus";

vi.mock("@/contexts/TeamContext", () => ({ useTeam: () => ({ currentTeam: null }) }));

type CardProps = Parameters<typeof UpcomingBookingsCard>[0];
type Booking = CardProps["bookings"][number];
type Vehicle = CardProps["vehicles"][number];

const day = 24 * 60 * 60 * 1000;
const iso = (offsetDays: number) => new Date(Date.now() + offsetDays * day).toISOString();

const vehicle = { id: "car-1", name: "Test Roadster", year: 2024, make: "Acme", model: "Roadster", image_url: null } as unknown as Vehicle;
const booking = (over: Partial<Booking>): Booking =>
  ({
    id: "b1",
    vehicle_id: "car-1",
    vehicle_name: null,
    customer_name: "Pat Example",
    status: "confirmed",
    total_value: 1200,
    start_date: iso(3),
    end_date: iso(6),
    ...over,
  }) as unknown as Booking;

const read = (p: string) => readFileSync(resolve(__dirname, "..", p), "utf8");

describe("booking list wording", () => {
  it("shows nothing beside the title for an empty list", () => {
    expect(bookingListSummary(0)).toBeNull();
    expect(bookingListSummary(0, "$0 booked")).toBeNull();
  });

  it("states the count, and the value when there is one", () => {
    expect(bookingListSummary(3)).toBe("3");
    expect(bookingListSummary(3, "$4,200 booked")).toBe("3 · $4,200 booked");
  });

  it("writes the rental length in words", () => {
    expect(rentalLengthLabel("2026-03-01T10:00:00Z", "2026-03-02T10:00:00Z")).toBe("1 day");
    expect(rentalLengthLabel("2026-03-01T10:00:00Z", "2026-03-04T12:00:00Z")).toBe("4 days");
    expect(rentalLengthLabel("2026-03-01T10:00:00Z", "2026-03-01T13:00:00Z")).toBe("1 day");
  });
});

describe("upcoming bookings", () => {
  it("has a sentence-case title and no zero badge when the list is empty", () => {
    render(<UpcomingBookingsCard bookings={[]} vehicles={[vehicle]} onBookingClick={() => {}} />);
    const header = screen.getByRole("button", { name: /Upcoming bookings/ });
    expect(header).toHaveTextContent(/^Upcoming bookings$/);
    expect(screen.getByText("No upcoming bookings in the next 15 days.")).toBeInTheDocument();
  });

  it("lists each booking as one flat row that opens it, with a worded status", () => {
    const onBookingClick = vi.fn();
    const pending = booking({ id: "b2", status: "pending", customer_name: "Lee Example" });
    render(<UpcomingBookingsCard bookings={[booking({}), pending]} vehicles={[vehicle]} onBookingClick={onBookingClick} />);

    expect(screen.getByRole("button", { name: /Upcoming bookings/ })).toHaveTextContent("2 · $2,400 booked");
    const row = screen.getByRole("button", { name: "Open booking: 2024 Acme Roadster, Lee Example" });
    expect(row.className).not.toMatch(/rounded-lg|shadow|border-primary/);
    fireEvent.click(row);
    expect(onBookingClick).toHaveBeenCalledWith(pending);

    // The label map, never the database key; token colours that are readable as text.
    expect(screen.getByText("Confirmed").className).toContain("text-success-text");
    expect(screen.getByText("Pending").className).toContain("text-warning-text");
    expect(screen.queryByText("confirmed")).not.toBeInTheDocument();
  });

  it("leaves out cancelled bookings and ones past the 15 days", () => {
    render(
      <UpcomingBookingsCard
        bookings={[booking({ id: "c", status: "cancelled" }), booking({ id: "far", start_date: iso(40), end_date: iso(42) })]}
        vehicles={[vehicle]}
        onBookingClick={() => {}}
      />,
    );
    expect(screen.getByText("No upcoming bookings in the next 15 days.")).toBeInTheDocument();
  });
});

describe("completed bookings", () => {
  it("has a sentence-case title and no zero badge", () => {
    render(<PreviousBookingsCard bookings={[]} vehicles={[vehicle]} onBookingClick={() => {}} />);
    expect(screen.getByRole("button", { name: /Completed bookings/ })).toHaveTextContent(/^Completed bookings$/);
  });

  it("uses tokens and no per-row status badge", () => {
    const src = read("components/dashboard/PreviousBookingsCard.tsx");
    expect(src).not.toMatch(/text-\[10px\]/);
    expect(src).not.toMatch(/\btext-success(?![-/a-z])/);
    expect(src).not.toContain("<Badge");
    expect(read("components/dashboard/UpcomingBookingsCard.tsx")).not.toMatch(/\btext-(?:success|warning)(?![-/a-z])/);
  });
});

describe("payments tab", () => {
  const src = read("components/dashboard/PaymentTracker.tsx");

  it("names the list by its filter, so the active filter is stated in words", () => {
    expect(PAYMENT_FILTER_HEADING).toEqual({
      all: "Outstanding payments",
      overdue: "Overdue payments",
      not_due: "Payments not yet due",
    });
    expect(Object.values(PAYMENT_FILTER_ACTION).every((a) => a.startsWith("Show "))).toBe(true);
  });

  it("uses the summary figures as the filter and has no second row of count chips", () => {
    expect(src).toContain("onClick: () => chooseFilter('overdue')");
    expect(src).toContain("actionLabel: PAYMENT_FILTER_ACTION.overdue");
    expect(src).not.toContain('aria-label="Filter by due status"');
    expect(src).not.toMatch(/\{f\.label\} \(\{f\.count\}\)/);
  });

  it("keeps the count out of the heading", () => {
    expect(src).toMatch(/<h2[^>]*>\{PAYMENT_FILTER_HEADING\[dueFilter\]\}<\/h2>/);
  });

  it("never breaks a booking reference, and the row title is not a second link to the booking", () => {
    // Round 4: the reference is whole (nowrap) and on a phone its own line, with the dot from sm only.
    expect(src).toMatch(/whitespace-nowrap">\{booking\.booking_ref\}/);
    // One route into the booking per row: the "View booking" button.
    expect(src.match(/goToBookingDetails\(booking\.id\)/g)).toHaveLength(1);
  });

  it("writes dates one way", () => {
    expect(src).not.toMatch(/toLocale(?:Date|Time)?String\(/);
    expect(src).toContain('"MMM d, yyyy"');
    expect(src).toContain('"MMM d, yyyy · h:mm a"');
  });
});

describe("today's schedule", () => {
  const src = read("components/dashboard/BookEnhanced.tsx");

  it("says a quiet day in one line, not in a boxed empty state", () => {
    expect(src).toContain("No pickups today and no cars out on rental right now.");
    expect(src).not.toContain("<EmptyState");
  });
});
