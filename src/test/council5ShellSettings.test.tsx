import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import { SettingsLayout } from "@/components/dashboard/settings/SettingsLayout";

// Council round 5 (fable-C R4-1, the shell half): a change of `?tab=` (a link inside a form, Back) goes
// through the same leave question as the section list; "Keep editing" puts the address back.

const form = vi.hoisted(() => ({ dirty: true }));

vi.mock("@/hooks/useUserRole", () => ({ useUserRole: () => ({ isAdmin: true, isOwner: true, role: "owner" }) }));
vi.mock("@/hooks/use-mobile", () => ({
  useBreakpoint: () => ({ isMobile: false, isTablet: false, isDesktop: true, breakpoint: "desktop" }),
}));
vi.mock("@/components/dashboard/settings/BusinessProfileSection", async () => {
  const { useReportUnsavedChanges: report } = await vi.importActual<
    typeof import("@/components/dashboard/settings/UnsavedChangesContext")
  >("@/components/dashboard/settings/UnsavedChangesContext");
  const BusinessProfileSection = () => {
    report(form.dirty, { label: "Business" });
    return <div>body:business</div>;
  };
  return { BusinessProfileSection };
});
vi.mock("@/components/dashboard/settings/MyAccountSection", () => ({ MyAccountSection: () => <div>body:account</div> }));
vi.mock("@/components/dashboard/settings/LocationsSection", () => ({ LocationsSection: () => <div>body:locations</div> }));
vi.mock("@/components/dashboard/settings/NotificationSettingsSection", () => ({
  NotificationSettingsSection: () => <div>body:notifications</div>,
}));
vi.mock("@/components/dashboard/settings/SubscriptionSection", () => ({ SubscriptionSection: () => <div>body:billing</div> }));
vi.mock("@/components/dashboard/settings/IntegrationsSection", () => ({ IntegrationsSection: () => null }));
vi.mock("@/components/dashboard/settings/DataManagementSection", () => ({ DataManagementSection: () => null }));
vi.mock("@/components/settings/PaymentMethodsSection", () => ({ PaymentMethodsSection: () => null }));
vi.mock("@/components/dashboard/settings/LegalSection", () => ({ LegalSection: () => null }));
vi.mock("@/components/dashboard/settings/MarketplaceSection", () => ({ MarketplaceSection: () => null }));

// Stands in for an in-form link that changes ?tab= ("Change in Settings → Business").
const AddressLink = () => {
  const navigate = useNavigate();
  const location = useLocation();
  return (
    <>
      <button type="button" onClick={() => navigate("/dashboard/settings?tab=locations")}>
        in-form link
      </button>
      <output data-testid="address">{location.search}</output>
    </>
  );
};

const open = () =>
  render(
    <MemoryRouter initialEntries={["/dashboard/settings?tab=business"]}>
      <SettingsLayout />
      <AddressLink />
    </MemoryRouter>,
  );

describe("Settings: a ?tab= change with unsaved edits", () => {
  beforeEach(() => {
    form.dirty = true;
  });

  it("asks first, and Keep editing stays on the form and puts the address back", async () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "in-form link" }));
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("Save your changes to Business?");
    fireEvent.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(screen.getByText("body:business")).toBeInTheDocument();
    expect(screen.queryByText("body:locations")).toBeNull();
    await vi.waitFor(() => expect(screen.getByTestId("address").textContent).toContain("tab=business"));
  });

  it("Discard changes follows the link", async () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "in-form link" }));
    fireEvent.click(await screen.findByRole("button", { name: "Discard changes" }));
    expect(await screen.findByText("body:locations")).toBeInTheDocument();
  });

  it("follows at once when nothing is unsaved", async () => {
    form.dirty = false;
    open();
    fireEvent.click(screen.getByRole("button", { name: "in-form link" }));
    expect(await screen.findByText("body:locations")).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});
