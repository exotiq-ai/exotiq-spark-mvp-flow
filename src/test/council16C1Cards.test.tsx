/**
 * Council round 16, C1 (owner decision 2026-12-03, "cards if the reviewers agree"; all three agreed): a module's
 * working lists move onto cards, the same card as Home's.
 * - ONE card per titled section that holds a list; its title, count and actions in the card's header row; its rows
 *   hairline-divided inside it and hovering edge to edge on the card. Never a card per row, never a card in a card.
 * - What stays on the page: the page title, the tab bar, the figures row, and prose (MotorIQ's "What deserves your
 *   attention"). MotorIQ's summary card stays as it was.
 * - An empty section keeps its card and header, with one muted line.
 * Sections: Pulse → Happening now (Fleet status, Next 4 hours, On rent, Late returns), MotorIQ → Overview "Your
 * cars", FleetCopilot → Insights (AI insights, System alerts).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HOME_CARD, SECTION_CARD } from "@/lib/homeSurface";
import type { MotorIQState } from "@/hooks/useMotorIQ";

const fleet = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
const copilot = vi.hoisted(() => ({
  insights: [] as Array<Record<string, unknown>>,
  notifications: [] as Array<Record<string, unknown>>,
  insightsError: null as null | { message: string },
  pending: false,
}));

vi.mock("@/hooks/useLocationFilteredFleet", () => ({ useLocationFilteredFleet: () => fleet.current }));
vi.mock("@/hooks/useMoney", () => ({
  useMoney: () => ({ money: (n: number | string | null | undefined) => `$${Number(n ?? 0).toLocaleString("en-US")}` }),
}));
vi.mock("@/components/motoriq/UtilizationRateChart", () => ({ UtilizationRateChart: () => null }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("@/components/common/AskRariQuickAction", () => ({ AskRariQuickAction: () => null }));
vi.mock("@/components/rari/RariVoiceInterface", () => ({ RariVoiceInterface: () => null }));
vi.mock("@/integrations/supabase/client", () => {
  const from = (table: string) => {
    const query: Record<string, unknown> = {};
    for (const step of ["select", "eq", "order"]) query[step] = () => query;
    query.limit = () =>
      copilot.pending
        ? new Promise(() => undefined)
        : Promise.resolve(
            table === "notifications"
              ? { data: copilot.notifications, error: null }
              : { data: copilot.insightsError ? null : copilot.insights, error: copilot.insightsError },
          );
    return query;
  };
  return { supabase: { from } };
});

import { HappeningNow } from "@/components/dashboard/pulse/HappeningNow";
import { MotorIQOverview } from "@/components/motoriq/MotorIQOverview";
import { CoreEnhanced } from "@/components/dashboard/CoreEnhanced";

const root = resolve(__dirname, "../..");
const read = (file: string) => readFileSync(resolve(root, file), "utf8");
const classesOf = (el: Element) => (el.getAttribute("class") ?? "").split(/\s+/).filter(Boolean);

/** A card: the card fill, the card corner and an edge (`<Card>`, HOME_CARD, SECTION_CARD). */
const isCard = (el: Element) => {
  const c = classesOf(el);
  return c.includes("bg-card") && c.some((x) => /^rounded-(xl|2xl)$/.test(x)) && c.some((x) => /^border(-\d)?$/.test(x));
};
/** The nearest card around an element, or null when it sits on the page. */
const cardAround = (el: Element): HTMLElement | null => {
  let node = el.parentElement;
  while (node && node !== document.body) {
    if (isCard(node)) return node;
    node = node.parentElement;
  }
  return null;
};
/** The heading and every row sit in the same one card, with no card inside it and none around it. */
const expectOneCard = (heading: HTMLElement, rows: HTMLElement[] = []) => {
  const card = cardAround(heading);
  expect(card, `card around "${heading.textContent}"`).not.toBeNull();
  for (const row of rows) expect(cardAround(row), row.textContent ?? "").toBe(card);
  const nested = Array.from((card as HTMLElement).querySelectorAll("*")).filter(isCard);
  expect(nested, `cards inside "${heading.textContent}"`).toHaveLength(0);
  expect(cardAround(card as HTMLElement), `card around the "${heading.textContent}" card`).toBeNull();
  // The title (and its count and actions) is the card's header row, on the rows' inset.
  const header = (card as HTMLElement).firstElementChild as HTMLElement;
  expect(header.contains(heading)).toBe(true);
  expect(classesOf(header)).toEqual(expect.arrayContaining(["flex", "px-4", "sm:px-5"]));
  return card as HTMLElement;
};
/** A row in a card hovers edge to edge on the card, on the card's inset: not the canvas overhang. */
const expectCardRow = (row: HTMLElement) => {
  const c = classesOf(row);
  expect(c).toEqual(expect.arrayContaining(["w-full", "px-4", "sm:px-5"]));
  expect(c).not.toContain("-mx-2");
  expect(c.some((x) => x.startsWith("w-[calc("))).toBe(false);
  expect(c.some((x) => /^hover:bg-muted(\/\d+)?$/.test(x))).toBe(true);
};
/** The list's hairlines are the soft second level inside the white card. */
const expectCardList = (row: HTMLElement) => {
  const list = row.closest("ul, ol") as HTMLElement;
  expect(classesOf(list)).toEqual(expect.arrayContaining(["divide-y", "divide-border/60"]));
  expect(classesOf(list)).not.toContain("divide-border");
};

describe("the shared section card (src/lib/homeSurface.ts)", () => {
  it("is Home's card, clipped so a row's hover keeps the card's corners", () => {
    expect(HOME_CARD).toBe("rounded-xl border bg-card");
    for (const c of HOME_CARD.split(" ")) expect(SECTION_CARD.split(" ")).toContain(c);
    expect(SECTION_CARD.split(" ")).toContain("overflow-hidden");
    // One elevation device: an edge, no shadow.
    expect(SECTION_CARD).not.toMatch(/shadow/);
  });
});

// ─── Pulse → Happening now ──────────────────────────────────────────────────

const HOUR = 60 * 60 * 1000;
const iso = (hoursFromNow: number) => new Date(Date.now() + hoursFromNow * HOUR).toISOString();
const vehicles = [
  { id: "v1", make: "Test", model: "Coupe", status: "available" },
  { id: "v2", make: "Test", model: "Roadster", status: "available" },
  { id: "v3", make: "Test", model: "Wagon", status: "available" },
];
const booking = (id: string, vehicle_id: string, status: string, start: number, end: number, phone: string | null = null) => ({
  id,
  vehicle_id,
  status,
  start_date: iso(start),
  end_date: iso(end),
  customer_name: `Renter ${id}`,
  customer_phone: phone,
});
const renderPulse = () =>
  render(
    <MemoryRouter>
      <HappeningNow />
    </MemoryRouter>,
  );

describe("Pulse → Happening now: each section is one card", () => {
  it("Fleet status, Next 4 hours, On rent and Late returns: heading, count and rows in one card each", () => {
    fleet.current = {
      vehicles,
      payments: [],
      bookings: [
        booking("out-1", "v1", "active", -5, 30),
        booking("late-1", "v2", "active", -72, -5),
        booking("p1", "v3", "confirmed", 1, 30, "+10000000000"),
      ],
    };
    renderPulse();

    const status = screen.getByRole("heading", { name: "Fleet status" });
    const statusRows = [
      screen.getByRole("button", { name: /^1 Available\. Open Fleet$/ }),
      screen.getByRole("button", { name: /On rent\. Open Bookings$/ }),
    ];
    const statusCard = expectOneCard(status, statusRows);
    expect(within(statusCard).getByText(/vehicles in the fleet/)).toBeInTheDocument();

    const next = screen.getByRole("heading", { name: "Next 4 hours" });
    const pickup = screen.getByRole("button", { name: /Test Wagon, Renter p1\. View booking/ });
    const call = screen.getByRole("link", { name: "Call Renter p1" });
    expectOneCard(next, [pickup, call]);

    const onRent = screen.getByRole("heading", { name: "On rent" });
    const onRentRow = screen.getByRole("button", { name: /^Test Coupe, Renter out-1, On time: .*\. View booking$/ });
    expectOneCard(onRent, [onRentRow]);

    const late = screen.getByRole("heading", { name: "Late returns" });
    const lateRow = screen.getByRole("button", { name: /^Test Roadster, Renter late-1, Late: .* late\. View booking$/ });
    const lateCard = expectOneCard(late, [lateRow]);
    expect(within(lateCard).getByText(/its return time has passed/)).toBeInTheDocument();
    // The count stays beside the title, red only when it is the problem.
    expect(within(lateCard).getByText("1").className).toContain("text-destructive-text");

    for (const row of [...statusRows, pickup, onRentRow, lateRow]) {
      expectCardRow(row);
      expectCardList(row);
    }
    // Four sections, four cards.
    const cards = new Set([status, next, onRent, late].map((h) => cardAround(h)));
    expect(cards.size).toBe(4);
  });

  it("the day's figures stay on the page, and the side-by-side cards stack on a phone", () => {
    fleet.current = { vehicles, payments: [], bookings: [] };
    renderPulse();
    expect(cardAround(screen.getByText("Vehicles out"))).toBeNull();
    const pair = cardAround(screen.getByRole("heading", { name: "Fleet status" }))?.parentElement as HTMLElement;
    expect(classesOf(pair)).toEqual(expect.arrayContaining(["grid", "grid-cols-1", "lg:grid-cols-2"]));
    expect(within(pair).getByRole("heading", { name: "Next 4 hours" })).toBeInTheDocument();
  });

  it("an empty section keeps its card and header, with one muted line", () => {
    fleet.current = { vehicles, payments: [], bookings: [] };
    renderPulse();
    for (const [title, text] of [
      ["Next 4 hours", "Nothing due in the next 4 hours."],
      ["On rent", "No cars on rent right now."],
    ]) {
      const card = expectOneCard(screen.getByRole("heading", { name: title }));
      const line = within(card).getByText(text);
      expect(classesOf(line)).toEqual(expect.arrayContaining(["text-sm", "text-muted-foreground", "px-4", "sm:px-5"]));
    }
    // Late returns appears only when a car is late.
    expect(screen.queryByRole("heading", { name: "Late returns" })).toBeNull();
  });

  it("'more not listed here' is the card's last row, not a button floating under it", () => {
    fleet.current = {
      vehicles,
      payments: [],
      bookings: Array.from({ length: 9 }, (_, i) => booking(`out-${i}`, "v1", "active", -5, 30 + i)),
    };
    renderPulse();
    const card = expectOneCard(screen.getByRole("heading", { name: "On rent" }));
    const more = within(card).getByRole("button", { name: /1 more on rent not listed here\. Open Bookings/ });
    expect(card.lastElementChild).toBe(more);
    expect(classesOf(more)).toEqual(expect.arrayContaining(["w-full", "rounded-none", "border-t", "border-border/60"]));
  });
});

// ─── MotorIQ → Overview, "Your cars" ────────────────────────────────────────

const car = (id: string, name: string, outOfService = false) => ({
  id,
  name,
  segment: "sports",
  outOfService,
  currentRate: 600,
  forward7: { share: 0 },
  trailing30: { share: 0.3 },
});
const motoriq = (cars: ReturnType<typeof car>[], insights: unknown[] = []) =>
  ({
    eventsReady: true,
    blockedUnavailable: false,
    activeRateOverrides: [],
    snapshot: {
      asOf: "2026-12-03",
      timeZone: "America/Phoenix",
      scope: "all locations",
      summary: "Test summary.",
      insights,
      outcomes: null,
      facts: {
        vehicles: cars,
        fleet: {
          forward7: { share: 0, booked: 0, available: 14 },
          trailing30: { share: 0.3 },
          bookedRevenueNext30: { value: 0 },
          earnedLast30: { value: 1000 },
        },
      },
      recommendations: [],
    },
  }) as unknown as MotorIQState;
const renderMotorIQ = (state: MotorIQState) =>
  render(
    <MemoryRouter>
      <MotorIQOverview state={state} canApply onApplyRates={() => undefined} onOpenVehicle={() => undefined} onOpenTab={() => undefined} />
    </MemoryRouter>,
  );

describe("MotorIQ → Your cars is one card", () => {
  beforeEach(() => {
    fleet.current = { vehicles: [], locations: [] };
  });

  it("holds the title, the count, the lg column names and every row; the rows hover edge to edge", () => {
    renderMotorIQ(motoriq(Array.from({ length: 10 }, (_, i) => car(`c${i}`, `Test Car ${i}`))));
    const section = screen.getByRole("region", { name: "Your cars" });
    const heading = within(section).getByRole("heading", { level: 2, name: "Your cars" });
    const rows = within(section).getAllByRole("button", { name: /open rate editor/ });
    expect(rows).toHaveLength(8);
    const card = expectOneCard(heading, rows);
    expect(card).toBe(section);
    expect(within(card).getByText("10")).toBeInTheDocument();
    for (const row of rows) {
      expectCardRow(row);
      expectCardList(row);
      // The card's inset takes 40 px from the name's column: at 1024 px a long name wraps instead of being cut.
      expect((row.querySelector(".row-title") as HTMLElement).className).not.toMatch(/truncate/);
    }
    // The column names share the rows' inset, so the header starts where the rows' content does.
    const columns = section.querySelector('[aria-hidden="true"].lg\\:grid') as HTMLElement;
    expect(classesOf(columns)).toEqual(expect.arrayContaining(["px-4", "sm:px-5"]));
    // "Show all" is the card's last row.
    const more = within(card).getByRole("button", { name: /Show all 10 cars/ });
    expect(card.lastElementChild).toBe(more);
    expect(classesOf(more)).toEqual(expect.arrayContaining(["rounded-none", "border-t", "border-border/60"]));
  });

  it("the summary card stays as it was; the figures and the attention prose stay on the page", () => {
    renderMotorIQ(motoriq([car("c1", "Test Car")]));
    const summary = screen.getByRole("region", { name: "MotorIQ summary" });
    expect(summary.className).toBe("rounded-xl border bg-card p-4");
    expect(cardAround(summary)).toBeNull();
    const attention = screen.getByRole("region", { name: "What deserves attention" });
    expect(isCard(attention)).toBe(false);
    expect(cardAround(attention)).toBeNull();
    expect(cardAround(screen.getByText("Next 7 days booked"))).toBeNull();
  });

  it("with every car in maintenance the card keeps its header and says so in one line", () => {
    renderMotorIQ(motoriq([car("c1", "Test Car", true)]));
    const section = screen.getByRole("region", { name: "Your cars" });
    const card = expectOneCard(within(section).getByRole("heading", { name: "Your cars" }));
    expect(within(card).getByText("0 of 1")).toBeInTheDocument();
    const line = within(card).getByText("No cars to price: every car is in maintenance.");
    expect(classesOf(line)).toEqual(expect.arrayContaining(["text-sm", "text-muted-foreground", "px-4", "sm:px-5"]));
    expect(within(card).queryByRole("list")).toBeNull();
  });
});

// ─── FleetCopilot → Insights ────────────────────────────────────────────────

const alert = (id: string, message: string, read = false) => ({
  id,
  type: "deposit_due",
  title: "Title",
  message,
  read,
  data: { booking_id: `b-${id}` },
  created_at: new Date().toISOString(),
});
const insight = (id: string, title: string) => ({
  id,
  title,
  description: `About ${title}`,
  priority: "high",
  action_items: null,
  metadata: null,
  is_read: false,
  is_dismissed: false,
  created_at: new Date().toISOString(),
});
const renderInsights = () =>
  render(
    <MemoryRouter initialEntries={["/dashboard/core?tab=insights"]}>
      <CoreEnhanced />
    </MemoryRouter>,
  );

describe("FleetCopilot → Insights: AI insights and System alerts are one card each", () => {
  beforeEach(() => {
    fleet.current = { vehicles, bookings: [], payments: [], loading: false };
    copilot.insights = [];
    copilot.notifications = [];
    copilot.insightsError = null;
    copilot.pending = false;
  });

  it("each list in its own card, the rows edge to edge, the figures on the page", async () => {
    copilot.insights = [insight("i1", "Test insight one"), insight("i2", "Test insight two")];
    copilot.notifications = [alert("n1", "Deposit due from a test renter"), alert("n2", "Second test alert", true)];
    renderInsights();
    const alertsHeading = await screen.findByRole("heading", { name: "System alerts" });
    await screen.findByText("Test insight one");

    const insightsHeading = screen.getByRole("heading", { name: "AI insights" });
    const insightRows = [screen.getByText("Test insight one"), screen.getByText("Test insight two")].map(
      (t) => t.closest("li") as HTMLElement,
    );
    expectOneCard(insightsHeading, insightRows);
    for (const row of insightRows) {
      expect(classesOf(row)).toEqual(expect.arrayContaining(["px-4", "sm:px-5"]));
      expectCardList(row);
    }

    const alertRows = [
      screen.getByRole("button", { name: /Deposit due from a test renter/ }),
      screen.getByRole("button", { name: /Second test alert/ }),
    ];
    const alertsCard = expectOneCard(alertsHeading, alertRows);
    expect(within(alertsCard).getByText("1 unread")).toBeInTheDocument();
    for (const row of alertRows) {
      expectCardRow(row);
      expectCardList(row);
    }
    expect(cardAround(insightsHeading)).not.toBe(alertsCard);
    expect(cardAround(screen.getByText("Fleet size"))).toBeNull();
  });

  it("empty: each card keeps its header and one muted line", async () => {
    renderInsights();
    await screen.findByText("No alerts.");
    const alertsCard = expectOneCard(screen.getByRole("heading", { name: "System alerts" }));
    expect(classesOf(within(alertsCard).getByText("No alerts."))).toEqual(expect.arrayContaining(["px-4", "sm:px-5"]));
    const insightsCard = expectOneCard(screen.getByRole("heading", { name: "AI insights" }));
    expect(within(insightsCard).getByText(/^No insights yet\./).className).toContain("text-muted-foreground");
  });

  it("loading: placeholder rows inside each card, never a card inside the card", async () => {
    copilot.pending = true;
    renderInsights();
    const alertsHeading = await screen.findByRole("heading", { name: "System alerts" });
    expectOneCard(alertsHeading);
    expectOneCard(screen.getByRole("heading", { name: "AI insights" }));
    expect(read("src/components/dashboard/CoreEnhanced.tsx")).not.toContain("SkeletonAIInsight");
  });

  it("a failed load: the message and Try again sit inside the list's card", async () => {
    copilot.insightsError = { message: "Test failure" };
    renderInsights();
    const error = await screen.findByRole("alert");
    expect(within(error).getByText("Insights could not be loaded")).toBeInTheDocument();
    const card = expectOneCard(screen.getByRole("heading", { name: "AI insights" }));
    expect(card.contains(error)).toBe(true);
    expect(within(card).getByRole("button", { name: /Try again/ })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("heading", { name: "System alerts" })).toBeInTheDocument());
  });
});

// ─── The rule, written down ─────────────────────────────────────────────────

describe("DESIGN_SYSTEM.md says module lists sit on cards", () => {
  const doc = read("DESIGN_SYSTEM.md");
  const prose = doc.replace(/\s+/g, " ").toLowerCase();
  it("states the card rule and drops 'module lists on the canvas'", () => {
    expect(doc).toContain("**Module lists are cards**");
    expect(doc).toContain("`SECTION_CARD`");
    expect(doc).not.toContain("Module lists that sit straight on the canvas");
    expect(prose).toContain("never a card per row");
    expect(prose).toContain("never a card inside a card");
    expect(prose).toContain("an empty section keeps its card and header");
  });
  it("keeps the canvas row hover for rows that still sit on the page", () => {
    expect(doc).toContain("**Row hover on the canvas:** one recipe, `CANVAS_ROW_HOVER`");
  });
});
