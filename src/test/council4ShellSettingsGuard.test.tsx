import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { SettingsLayout } from "@/components/dashboard/settings/SettingsLayout";
import { useReportUnsavedChanges } from "@/components/dashboard/settings/UnsavedChangesContext";

// Council round 4: switching Settings section while a Save-only form has unsaved edits asks first
// (Keep editing / Discard changes), instead of dropping the edits without a word.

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

// Keeps the import used: the mock above loads the real hook.
void useReportUnsavedChanges;

const open = () =>
  render(
    <MemoryRouter initialEntries={["/dashboard/settings?tab=business"]}>
      <SettingsLayout />
    </MemoryRouter>,
  );
const nav = () => screen.getByRole("navigation", { name: "Settings sections" });
const go = (name: string) => fireEvent.click(within(nav()).getByRole("button", { name }));

describe("Settings: leaving a section with unsaved edits", () => {
  beforeEach(() => {
    form.dirty = true;
  });

  it("asks before switching, and Keep editing stays on the form", async () => {
    open();
    go("Locations");
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("Save your changes to Business?");
    fireEvent.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(screen.getByText("body:business")).toBeInTheDocument();
    expect(screen.queryByText("body:locations")).toBeNull();
  });

  it("Discard changes switches section", async () => {
    open();
    go("Locations");
    fireEvent.click(await screen.findByRole("button", { name: "Discard changes" }));
    expect(await screen.findByText("body:locations")).toBeInTheDocument();
  });

  it("switches at once when nothing is unsaved", async () => {
    form.dirty = false;
    open();
    go("Locations");
    expect(await screen.findByText("body:locations")).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("names the first section in sentence case", () => {
    open();
    expect(within(nav()).getByRole("button", { name: "My account" })).toBeInTheDocument();
  });
});
