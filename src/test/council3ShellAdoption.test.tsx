import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { TeamHub } from "@/components/dashboard/TeamHub";
import { SettingsLayout } from "@/components/dashboard/settings/SettingsLayout";
import { CoreEnhanced } from "@/components/dashboard/CoreEnhanced";
import { MODULE_TITLE_CLASS } from "@/components/dashboard/ModuleHeader";

// Council round 3: Team Hub and Settings use the shared page header and the shared (scrolling) tab bar,
// their open tab is in the address, and FleetCopilot's "System alerts" count is the count of what it lists.

const role = vi.hoisted(() => ({ isAdmin: true }));
const screenSize = vi.hoisted(() => ({ isMobile: true }));
const alerts = vi.hoisted(() => ({ rows: [] as Array<Record<string, unknown>> }));

vi.mock("@/hooks/useUserRole", () => ({
  useUserRole: () => ({ isAdmin: role.isAdmin, isOwner: role.isAdmin, role: role.isAdmin ? "owner" : "operator" }),
}));
vi.mock("@/hooks/use-mobile", () => ({
  useBreakpoint: () => ({
    isMobile: screenSize.isMobile,
    isTablet: false,
    isDesktop: !screenSize.isMobile,
    breakpoint: screenSize.isMobile ? "mobile" : "desktop",
  }),
}));

vi.mock("@/components/dashboard/TeamActivityDashboard", () => ({ TeamActivityDashboard: () => <div>body:activity</div> }));
vi.mock("@/components/dashboard/TeamDirectorySection", () => ({ TeamDirectorySection: () => <div>body:directory</div> }));
vi.mock("@/components/dashboard/TeamGroupsPanel", () => ({ TeamGroupsPanel: () => <div>body:groups</div> }));
vi.mock("@/components/dashboard/TeamInvitationsSection", () => ({
  TeamInvitationsSection: () => <div>body:invitations</div>,
}));
vi.mock("@/components/dashboard/RoleAuditLogSection", () => ({ RoleAuditLogSection: () => <div>body:audit</div> }));
vi.mock("@/components/dialogs/InviteUserDialog", () => ({
  InviteUserDialog: ({ open }: { open: boolean }) => (open ? <div>dialog:invite</div> : null),
}));

vi.mock("@/components/dashboard/settings/MyAccountSection", () => ({ MyAccountSection: () => <div>body:account</div> }));
vi.mock("@/components/dashboard/settings/LocationsSection", () => ({ LocationsSection: () => <div>body:locations</div> }));
vi.mock("@/components/dashboard/settings/NotificationSettingsSection", () => ({
  NotificationSettingsSection: () => <div>body:notifications</div>,
}));
vi.mock("@/components/dashboard/settings/SubscriptionSection", () => ({ SubscriptionSection: () => <div>body:billing</div> }));
vi.mock("@/components/dashboard/settings/IntegrationsSection", () => ({ IntegrationsSection: () => null }));
vi.mock("@/components/dashboard/settings/DataManagementSection", () => ({ DataManagementSection: () => null }));
vi.mock("@/components/settings/PaymentMethodsSection", () => ({ PaymentMethodsSection: () => <div>body:payments</div> }));
vi.mock("@/components/dashboard/settings/LegalSection", () => ({ LegalSection: () => null }));
vi.mock("@/components/dashboard/settings/BusinessProfileSection", () => ({
  BusinessProfileSection: () => <div>body:business</div>,
}));
vi.mock("@/components/dashboard/settings/MarketplaceSection", () => ({ MarketplaceSection: () => null }));

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("@/hooks/useLocationFilteredFleet", () => ({
  useLocationFilteredFleet: () => ({ vehicles: [], bookings: [], loading: false }),
}));
vi.mock("@/components/rari/RariVoiceInterface", () => ({ RariVoiceInterface: () => <div>body:rari</div> }));
vi.mock("@/components/common/AskRariQuickAction", () => ({ AskRariQuickAction: () => null }));
vi.mock("@/integrations/supabase/client", () => {
  const from = (table: string) => {
    const query: Record<string, unknown> = {};
    for (const step of ["select", "eq", "order"]) query[step] = () => query;
    query.limit = async () => ({ data: table === "notifications" ? alerts.rows : [], error: null });
    return query;
  };
  return { supabase: { from } };
});

const Address = () => {
  const location = useLocation();
  return <output data-testid="address">{location.pathname + location.search}</output>;
};
const at = (path: string, page: React.ReactNode) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      {page}
      <Address />
    </MemoryRouter>,
  );
const openTab = (name: string) => fireEvent.mouseDown(screen.getByRole("tab", { name }), { button: 0 });
const selected = () => screen.getByRole("tab", { selected: true }).textContent;
const address = () => screen.getByTestId("address").textContent;

describe("Team Hub", () => {
  beforeEach(() => {
    role.isAdmin = true;
  });

  it("opens with the shared page header: the same h1 as every module, Invite as its action", () => {
    at("/dashboard/team-hub", <TeamHub />);
    const header = screen.getByRole("banner");
    const title = within(header).getByRole("heading", { level: 1, name: "Team Hub" });
    expect(title.className).toBe(MODULE_TITLE_CLASS);
    fireEvent.click(within(header).getByRole("button", { name: /Invite member/ }));
    expect(screen.getByText("dialog:invite")).toBeInTheDocument();
  });

  it("uses the scrolling tab bar, one full label per tab", () => {
    at("/dashboard/team-hub", <TeamHub />);
    expect(screen.getByTestId("module-tabs-scroller")).toBeInTheDocument();
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
      "Activity",
      "Directory",
      "Groups",
      "Invitations",
      "Audit log",
    ]);
  });

  it("keeps the open tab in the address, so Invitations and the Audit Log can be linked to", () => {
    at("/dashboard/team-hub?tab=audit", <TeamHub />);
    expect(selected()).toBe("Audit log");
    expect(screen.getByText("body:audit")).toBeInTheDocument();

    openTab("Invitations");
    expect(address()).toBe("/dashboard/team-hub?tab=invitations");
    expect(screen.getByText("body:invitations")).toBeInTheDocument();
  });

  it("a link to an admin tab shows the first tab to someone who is not an admin", () => {
    role.isAdmin = false;
    at("/dashboard/team-hub?tab=audit", <TeamHub />);
    expect(selected()).toBe("Activity");
    expect(screen.queryByText("body:audit")).toBeNull();
  });
});

describe("Settings on a phone", () => {
  beforeEach(() => {
    role.isAdmin = true;
    screenSize.isMobile = true;
  });

  it("opens with the shared page header and the scrolling tab bar", () => {
    at("/dashboard/settings", <SettingsLayout />);
    expect(screen.getByRole("heading", { level: 1, name: "Settings" }).className).toBe(MODULE_TITLE_CLASS);
    const list = screen.getByRole("tablist", { name: "Settings sections" });
    expect(screen.getByTestId("module-tabs-scroller").contains(list)).toBe(true);
    expect(selected()).toBe("My account");
    expect(screen.getByText("body:account")).toBeInTheDocument();
  });

  it("opens the section named in the address and writes the next one back", async () => {
    at("/dashboard/settings?tab=payments", <SettingsLayout />);
    expect(selected()).toBe("Payments");
    expect(screen.getByText("body:payments")).toBeInTheDocument();

    openTab("Billing");
    // Switching section first asks the unsaved-changes guard, so it lands on the next tick.
    expect(await screen.findByText("body:billing")).toBeInTheDocument();
    await waitFor(() => expect(address()).toBe("/dashboard/settings?tab=subscription"));
  });

  it("an unknown section, or an admin-only one for someone who is not an admin, shows My account selected", () => {
    const first = at("/dashboard/settings?tab=nope", <SettingsLayout />);
    expect(selected()).toBe("My account");
    expect(screen.getByText("body:account")).toBeInTheDocument();
    first.unmount();

    role.isAdmin = false;
    at("/dashboard/settings?tab=business", <SettingsLayout />);
    expect(selected()).toBe("My account");
    expect(screen.queryByText("body:business")).toBeNull();
  });

  it("on a desktop the same sections are a list beside the content, with one current item", () => {
    screenSize.isMobile = false;
    at("/dashboard/settings?tab=locations", <SettingsLayout />);
    expect(screen.queryByRole("tab")).toBeNull();
    const nav = screen.getByRole("navigation", { name: "Settings sections" });
    const current = within(nav).getAllByRole("button").filter((b) => b.getAttribute("aria-current") === "page");
    expect(current.map((b) => b.textContent)).toEqual(["Locations"]);
    expect(current[0].className).toContain("text-primary-text");
    expect(screen.getByText("body:locations")).toBeInTheDocument();
  });
});

describe("FleetCopilot → System alerts", () => {
  const alert = (n: number, read: boolean) => ({
    id: `n${n}`,
    title: `Alert ${n}`,
    message: `Alert ${n}`,
    type: "info",
    read,
    created_at: "2026-11-30T10:00:00Z",
    data: null,
  });
  const openInsights = async () => {
    at("/dashboard/core?tab=insights", <CoreEnhanced />);
    await waitFor(() => expect(screen.getByRole("heading", { name: "System alerts" })).toBeInTheDocument());
  };
  const alertsCard = () => screen.getByRole("heading", { name: "System alerts" }).closest("div")!.parentElement!;

  it("counts as unread only the rows it lists, and says where the rest are", async () => {
    // Ten fetched, all unread; six are listed.
    alerts.rows = Array.from({ length: 10 }, (_, i) => alert(i + 1, false));
    await openInsights();
    await waitFor(() => expect(within(alertsCard()).getByText("Alert 1")).toBeInTheDocument());
    const card = alertsCard();
    expect(within(card).getAllByText(/^Alert \d+$/)).toHaveLength(6);
    expect(within(card).getByText("6 unread")).toBeInTheDocument();
    expect(within(card).queryByText("10 unread")).toBeNull();
    expect(within(card).getByText(/Showing the latest 6\. Older alerts are under the bell/)).toBeInTheDocument();
  });

  it("shows no unread figure and no footer when everything listed is read and nothing is left out", async () => {
    alerts.rows = [alert(1, true), alert(2, true)];
    await openInsights();
    await waitFor(() => expect(within(alertsCard()).getByText("Alert 1")).toBeInTheDocument());
    const card = alertsCard();
    expect(within(card).queryByText(/unread/)).toBeNull();
    expect(within(card).queryByText(/Showing the latest/)).toBeNull();
  });
});
