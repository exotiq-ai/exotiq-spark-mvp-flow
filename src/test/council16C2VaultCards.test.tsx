/**
 * Council round 16, C2: Vault's working lists sit on cards (owner, 2026-12-03, with the three reviewers).
 * - One card per titled section that holds a list: Compliance overview, Documents, Awaiting payment, Upcoming
 *   payouts, Payment history, Customers (Verification) and Damage claims. The card is Home's (`HOME_CARD`).
 * - The title, its count and its actions (Upload, View all, search, filter, refresh, Export, New claim) are in
 *   the card's header; the rows are hairline-divided at the card's second level (`divide-border/60`), inset
 *   like Home's rows (`px-4 sm:px-5`). Never a card per row and never a card inside a card.
 * - The page keeps the tab bar, the summary rows (KpiRail), the Stripe note and the sign banner.
 * - An empty section keeps its card and its header, with one muted line.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HOME_CARD } from "@/lib/homeSurface";

const invoke = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: { user: { id: "u1" } } } }) },
    functions: { invoke: (...args: unknown[]) => invoke(...args) },
  },
}));
const fleet = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
vi.mock("@/hooks/useLocationFilteredFleet", () => ({ useLocationFilteredFleet: () => fleet.current }));
vi.mock("@/hooks/useRealtimeTable", () => ({ useRealtimeTable: () => undefined }));
vi.mock("@/contexts/FleetContext", () => ({
  useFleet: () => ({ refreshMaintenance: () => undefined, refreshDamageClaims: () => undefined }),
}));
vi.mock("@/contexts/TeamContext", () => ({ useTeam: () => ({ currentTeam: { id: "team-1" } }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: () => undefined }) }));
vi.mock("@/hooks/useMoney", () => ({
  useMoney: () => ({ money: (n: number | string | null | undefined) => `$${Number(n ?? 0).toLocaleString("en-US")}` }),
}));
vi.mock("@/hooks/useModuleNavigation", () => ({
  useModuleNavigation: () => ({ goToPayments: vi.fn(), goToBookingDetails: vi.fn() }),
}));
// Not under test: dialogs, the sign banner, thumbnails and comment threads.
vi.mock("@/components/dialogs/PaymentExportDialog", () => ({ PaymentExportDialog: () => null }));
vi.mock("@/components/dialogs/InsuranceUploadDialog", () => ({ InsuranceUploadDialog: () => null }));
vi.mock("@/components/dialogs/DamageReportDialog", () => ({ DamageReportDialog: () => null }));
vi.mock("@/components/dialogs/VehicleDetailsDialog", () => ({ VehicleDetailsDialog: () => null }));
vi.mock("@/components/dialogs/DocumentUploadDialog", () => ({ DocumentUploadDialog: () => null }));
vi.mock("@/components/common/DocumentPreviewDialog", () => ({ DocumentPreviewDialog: () => null }));
vi.mock("@/components/signing/TenantDocumentSigner", () => ({ TenantDocumentSigner: () => null }));
vi.mock("@/components/dashboard/AwaitingSignatureBanner", () => ({ AwaitingSignatureBanner: () => null }));
vi.mock("@/components/common/AskRariQuickAction", () => ({ AskRariQuickAction: () => null }));
vi.mock("@/components/common/VehicleThumbnail", () => ({ VehicleThumbnail: () => null }));
vi.mock("@/components/comments/EntityCommentThread", () => ({ EntityCommentThread: () => null }));

import { VaultEnhanced } from "@/components/dashboard/VaultEnhanced";
import { ComplianceStackedBar } from "@/components/charts/ComplianceStackedBar";
import { PaymentsSection } from "@/components/dashboard/PaymentsSection";
import { VerificationSection } from "@/components/dashboard/VerificationSection";
import { DamageClaimsSection } from "@/components/dashboard/DamageClaimsSection";

const CARD = HOME_CARD.split(/\s+/).map((c) => `.${c}`).join("");
const cardOf = (el: Element) => el.closest(CARD) as HTMLElement | null;

/** Every card in the view is a top-level card: none sits inside another. */
const expectNoNestedCard = (root: HTMLElement) => {
  const cards = [...root.querySelectorAll(CARD)];
  expect(cards.length).toBeGreaterThan(0);
  for (const card of cards) expect(card.parentElement?.closest(CARD)).toBeNull();
};

/** The section is one card: its heading, its list and the given controls are all inside that one card. */
const expectOneCard = (heading: HTMLElement, list: HTMLElement | null, controls: HTMLElement[] = []) => {
  const card = cardOf(heading);
  expect(card).not.toBeNull();
  if (list) {
    expect(cardOf(list)).toBe(card);
    // The card's second level: soft hairlines between the rows, never a full-strength rule.
    expect(list.className).toContain("divide-border/60");
    expect(list.className.split(/\s+/)).not.toContain("divide-border");
    // One card for the list, not a card per row.
    for (const row of [...list.children]) expect(row.querySelector(CARD)).toBeNull();
    expect(list.querySelector(CARD)).toBeNull();
  }
  for (const control of controls) expect(cardOf(control)).toBe(card);
  return card as HTMLElement;
};

const iso = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();

describe("Vault → Documents: Compliance overview and Documents are one card each", () => {
  const doc = (i: number, over: Record<string, unknown> = {}) => ({
    id: `d${i}`,
    name: `Document ${i}`,
    type: "insurance",
    status: "active",
    created_at: "2026-11-03T12:00:00Z",
    expires_at: iso(24 * 300),
    file_url: null,
    ...over,
  });
  const renderVault = () =>
    render(
      <MemoryRouter>
        <VaultEnhanced />
      </MemoryRouter>,
    );

  beforeEach(() => {
    fleet.current = {
      documents: Array.from({ length: 25 }, (_, i) => doc(i, i === 0 ? { expires_at: iso(-24 * 3) } : {})),
      vehicles: [],
      uploadDocument: async () => undefined,
      deleteDocument: async () => undefined,
      loading: false,
    };
  });

  it("puts the compliance rows and the legend in one card, under its title", () => {
    const { container } = renderVault();
    const region = screen.getByRole("region", { name: "Compliance overview" });
    const card = expectOneCard(
      screen.getByRole("heading", { name: "Compliance overview" }),
      within(region).getByRole("list", { name: "Compliance by category" }),
      [within(region).getByRole("list", { name: "Legend" })],
    );
    expect(card).toBe(region);
    expectNoNestedCard(container);
  });

  it("puts the title, its count, Upload, the search and the rows in one card", () => {
    const { container } = renderVault();
    const heading = screen.getByRole("heading", { name: "Documents" });
    // The count stays beside the title.
    expect(heading.parentElement).toHaveTextContent("Documents20 of 25");
    const list = screen.getAllByRole("button", { name: /^View Document/ })[0].closest("ul") as HTMLElement;
    const card = expectOneCard(heading, list, [
      screen.getByRole("button", { name: "Upload" }),
      screen.getByRole("textbox", { name: /Search documents/ }),
      screen.getByRole("button", { name: /Show 5 more/ }),
    ]);
    // The rows sit on the card's inset, like Home's.
    expect((list.firstElementChild as HTMLElement).className).toMatch(/\bpx-4\b.*\bsm:px-5\b/);
    expect(card.tagName).toBe("SECTION");
    expectNoNestedCard(container);
  });

  it("an empty Documents card keeps its header and says so in one muted line", () => {
    fleet.current = { ...fleet.current, documents: [] };
    renderVault();
    const heading = screen.getByRole("heading", { name: "Documents" });
    const card = cardOf(heading) as HTMLElement;
    expect(card).not.toBeNull();
    const line = within(card).getByText(/^No documents yet\./);
    expect(line.tagName).toBe("P");
    expect(line.className).toContain("text-muted-foreground");
    // The one Upload is in the header; no second empty-state block with its own heading.
    expect(within(card).getAllByRole("button", { name: /Upload/ })).toHaveLength(1);
    expect(within(card).getAllByRole("heading")).toHaveLength(1);
  });
});

describe("Vault → Documents: an empty Compliance overview keeps its card", () => {
  it("shows its title and one muted line", () => {
    fleet.current = { documents: [], vehicles: [] };
    render(<ComplianceStackedBar onUpload={() => undefined} />);
    const region = screen.getByRole("region", { name: "Compliance overview" });
    expect(region.matches(CARD)).toBe(true);
    expect(within(region).getByRole("heading", { name: "Compliance overview" })).toBeInTheDocument();
    const line = within(region).getByText(/^No compliance documents yet\./);
    expect(line.tagName).toBe("P");
    expect(line.className).toContain("text-muted-foreground");
  });
});

describe("Vault → Payments: Awaiting payment, Upcoming payouts and Payment history are cards", () => {
  const booking = (id: string) => ({
    id,
    status: "confirmed",
    start_date: "2026-12-10T10:00:00Z",
    end_date: "2026-12-12T10:00:00Z",
    total_value: 1000,
    booking_source: "direct",
    payment_due_at: null,
    booking_ref: `BK-${id}`,
    customer_name: `Renter ${id}`,
    customer_email: null,
    vehicle_id: "v1",
    vehicle_name: "Test Coupe",
  });
  const history = {
    stripe_payments: [],
    local_total: 3,
    local_payments: [
      {
        id: "p1",
        amount: 250,
        payment_type: "rental",
        payment_method: "card",
        payment_status: "completed",
        transaction_date: "2026-11-13T10:00:00Z",
        created_at: "2026-11-13T10:00:00Z",
        notes: null,
        bookings: { customer_name: "Avery Example", customer_email: null, vehicle_id: "v1", vehicles: { name: "Demo", make: "Audi", model: "S8" } },
      },
    ],
  };

  beforeEach(() => {
    invoke.mockReset();
    invoke.mockImplementation(async (name: string) =>
      name === "stripe-payment-history"
        ? { data: history, error: null }
        : {
            data: {
              balance: { available: 500, pending: 40, unavailable: false, connected_account: true },
              payouts: [{ id: "po1", amount: 300, currency: "usd", status: "pending", arrival_date: "2026-12-06T00:00:00Z", created: "", description: "", method: "standard" }],
              summary: { total_collected: 900 },
            },
            error: null,
          },
    );
    fleet.current = {
      bookings: Array.from({ length: 8 }, (_, i) => booking(String(i + 1))),
      payments: [],
      vehicles: [],
      loading: false,
      error: null,
      isAllLocations: true,
    };
  });

  it("each list is one card with its title and actions; the summary row stays on the page", async () => {
    const { container } = render(<PaymentsSection />);
    await waitFor(() => expect(screen.getByText("Avery Example")).toBeInTheDocument());
    await waitFor(() => expect(screen.getByLabelText("Payment totals")).toBeInTheDocument());

    // The figures row is on the page, not in a card.
    expect(cardOf(screen.getByLabelText("Payment totals"))).toBeNull();

    const awaiting = screen.getByText("Renter 1").closest("ul") as HTMLElement;
    expectOneCard(screen.getByRole("heading", { name: "Awaiting payment" }), awaiting, [
      screen.getByRole("button", { name: /View all/ }),
    ]);
    expect(within(awaiting).getAllByRole("listitem")).toHaveLength(6);

    const payouts = screen.getByText("$300").closest("ul") as HTMLElement;
    expectOneCard(screen.getByRole("heading", { name: "Upcoming payouts" }), payouts);

    const historyList = screen.getByText("Avery Example").closest("ul") as HTMLElement;
    expectOneCard(screen.getByRole("heading", { name: "Payment history" }), historyList, [
      screen.getByRole("textbox", { name: "Search payment history" }),
      screen.getByRole("combobox", { name: "Filter by payment status" }),
      screen.getByRole("button", { name: "Refresh payments" }),
      screen.getByRole("button", { name: "Export" }),
      screen.getByRole("button", { name: /Load more/ }),
    ]);

    // Three cards, three titles, no card in a card.
    expect(container.querySelectorAll(CARD)).toHaveLength(3);
    expectNoNestedCard(container);
  });

  it("an empty Awaiting payment keeps its card and header, with one muted line", async () => {
    fleet.current = { ...fleet.current, bookings: [] };
    render(<PaymentsSection />);
    await waitFor(() => expect(screen.getByLabelText("Payment totals")).toBeInTheDocument());
    const card = cardOf(screen.getByRole("heading", { name: "Awaiting payment" })) as HTMLElement;
    expect(card).not.toBeNull();
    const line = within(card).getByText(/^Nothing awaiting payment\./);
    expect(line.tagName).toBe("P");
    expect(line.className).toContain("text-muted-foreground");
    expect(within(card).getAllByRole("heading")).toHaveLength(1);
  });

  it("loading rows sit inside the card on its inset", async () => {
    fleet.current = { ...fleet.current, bookings: [], loading: true };
    render(<PaymentsSection />);
    const status = screen.getByRole("status", { name: "Loading open balances" });
    expect(cardOf(status)).toBe(cardOf(screen.getByRole("heading", { name: "Awaiting payment" })));
    expect(status.innerHTML).not.toMatch(/divide-border(?!\/)/);
    await waitFor(() => expect(screen.getByLabelText("Payment totals")).toBeInTheDocument());
  });
});

describe("Vault → Verification: the customer list is one card", () => {
  const person = (id: string) => ({
    id, full_name: `Person ${id}`, email: `${id}@example.com`, phone: null, drivers_license: null, license_expiry: null,
    insurance_provider: null, insurance_policy: null, insurance_expiry: null, id_verified: false, id_document_url: null,
    id_verified_at: null, insurance_verified: false, insurance_document_url: null, insurance_verified_at: null,
    total_bookings: 0, identity_status: null, identity_session_id: null,
  });

  it("puts the title, the search, refresh and the rows in one card; the summary row stays on the page", () => {
    fleet.current = { loading: false, refreshCustomers: async () => undefined, customers: [person("a"), person("b")] };
    const { container } = render(
      <MemoryRouter>
        <VerificationSection />
      </MemoryRouter>,
    );
    expect(cardOf(screen.getByLabelText("Customer verification", { selector: "dl" }))).toBeNull();
    const list = screen.getByText("Person a").closest("ul") as HTMLElement;
    expectOneCard(screen.getByRole("heading", { name: "Customers" }), list, [
      screen.getByRole("textbox", { name: "Search customers" }),
      screen.getByRole("button", { name: "Refresh customers" }),
    ]);
    expectNoNestedCard(container);
  });

  it("an empty list keeps its card and header, with one muted line", () => {
    fleet.current = { loading: false, refreshCustomers: async () => undefined, customers: [] };
    render(
      <MemoryRouter>
        <VerificationSection />
      </MemoryRouter>,
    );
    const card = cardOf(screen.getByRole("heading", { name: "Customers" })) as HTMLElement;
    const line = within(card).getByText(/^No customers yet\./);
    expect(line.tagName).toBe("P");
    expect(within(card).getAllByRole("heading")).toHaveLength(1);
  });
});

describe("Vault → Claims: the claims list is one card", () => {
  const claim = (id: string, status: string) => ({
    id, vehicle_id: "v1", claim_status: status, severity: "minor", claim_type: "body_damage", description: `Claim ${id}`,
    estimated_cost: 100, actual_cost: null, reported_date: "2026-11-28", insurance_claim_number: null, team_id: null,
  });

  it("puts the title, New claim, the search and the rows in one card; the summary row stays on the page", () => {
    fleet.current = { vehicles: [{ id: "v1", name: "Demo GT" }], maintenance: [], damageClaims: [claim("c1", "open"), claim("c2", "resolved")] };
    const { container } = render(<DamageClaimsSection />);
    expect(cardOf(screen.getByLabelText("Claim totals"))).toBeNull();
    const list = screen.getByText("Claim c1").closest("ul") as HTMLElement;
    expect(list).not.toBeNull();
    expectOneCard(screen.getByRole("heading", { name: "Damage claims" }), list, [
      screen.getByRole("button", { name: "New claim" }),
      screen.getByRole("textbox", { name: "Search claims" }),
    ]);
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    expectNoNestedCard(container);
  });

  it("an empty list keeps its card and header, with one muted line", () => {
    fleet.current = { vehicles: [], maintenance: [], damageClaims: [] };
    render(<DamageClaimsSection />);
    const card = cardOf(screen.getByRole("heading", { name: "Damage claims" })) as HTMLElement;
    const line = within(card).getByText(/^No damage claims\./);
    expect(line.tagName).toBe("P");
    expect(line.className).toContain("text-muted-foreground");
    expect(within(card).getAllByRole("heading")).toHaveLength(1);
  });
});
