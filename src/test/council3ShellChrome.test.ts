import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

// Council round 3, shell: what was removed stays removed, and the fixed sizes stay fixed. These read the
// source because the behaviour is layout (classes) or the absence of something.

const root = path.resolve(__dirname, "../..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");

describe("phone header and floating +", () => {
  const dashboard = read("src/pages/Dashboard.tsx");

  it("the phone header no longer repeats the page title as a chip", () => {
    expect(dashboard).not.toContain("moduleLabel(activeModule)");
  });

  it('the "+" starts a booking and nothing else: no "View Insights", no dead Bookings branch', () => {
    expect(dashboard).not.toContain('label: "View Insights"');
    expect(dashboard).not.toContain('handleModuleChange("pulse")');
    expect(dashboard).not.toMatch(/onMainClick=\{activeModule === "book"/);
    expect(dashboard).toContain("<FloatingActionMenu onMainClick={startNewBooking}");
    expect(dashboard).not.toMatch(/On Bookings it stays/);
  });
});

describe("More sheet", () => {
  const more = read("src/components/mobile/MobileMoreMenu.tsx");
  const descriptions = [...more.matchAll(/description: "([^"]+)"/g)].map((m) => m[1]);

  it("describes each page in a few plain words that fit a phone row", () => {
    expect(descriptions.length).toBeGreaterThanOrEqual(8);
    for (const text of descriptions) {
      expect(text.length, text).toBeLessThanOrEqual(34);
      expect(text, text).not.toMatch(/AI-powered|Knowledge Base|&|intelligence/i);
    }
  });

  it("says what Vault holds", () => {
    expect(more).toContain('vault: { description: "Documents, payments and claims"');
  });
});

describe("sheet close button", () => {
  it("is a 40 px target", () => {
    const sheet = read("src/components/ui/sheet.tsx");
    const close = sheet.slice(sheet.indexOf("<SheetPrimitive.Close className="));
    expect(close.slice(0, close.indexOf(">"))).toMatch(/\bh-10 w-10\b/);
  });
});

describe("header at tablet width", () => {
  const header = read("src/components/dashboard/DashboardHeader.tsx");
  const switcher = read("src/components/common/LocationSwitcher.tsx");

  it("the right-hand group never shrinks", () => {
    expect(header).toContain('<div className="flex shrink-0 items-center space-x-2">');
  });

  it("the location picker can shrink, and truncates its label instead of overflowing", () => {
    expect(switcher).toMatch(/hidden md:flex min-w-0 max-w-full[^"]*h-10 lg:h-9/);
    expect(switcher).toContain('<span className="min-w-0 max-w-[150px] truncate">{getDisplayName()}</span>');
  });
});

describe("sidebar", () => {
  const sidebar = read("src/components/dashboard/DashboardSidebarEnhanced.tsx");

  it("animates its width only after the user presses the toggle, never from first render", () => {
    expect(sidebar).toContain('animateWidth && "transition-[width] duration-300"');
    expect(sidebar).not.toMatch(/border-sidebar-border transition-\[width\]/);
    expect(sidebar).toContain("useState(false)");
  });

  it("opened on a tablet it is an overlay with a scrim, and a spacer keeps the page where it was", () => {
    expect(sidebar).toContain('data-testid="sidebar-scrim"');
    expect(sidebar).toContain('overlay ? "fixed left-0 z-[60] w-[240px] shadow-xl" : "sticky"');
    expect(sidebar).toContain('<div className="hidden w-[72px] shrink-0 md:block" aria-hidden="true" />');
  });
});

describe("modules moved onto the shared tab bar", () => {
  it("Margin, Team Hub and Settings have no hand-built tab strip left", () => {
    for (const file of [
      "src/components/dashboard/MarginEnhanced.tsx",
      "src/components/dashboard/TeamHub.tsx",
      "src/components/dashboard/settings/SettingsLayout.tsx",
    ]) {
      const source = read(file);
      expect(source, file).toContain("<ModuleTabs");
      expect(source, file).toContain('variant="scroll"');
      expect(source, file).not.toMatch(/<TabsList|<TabsTrigger|overflow-x-auto/);
      expect(source, file).toContain("<ModuleHeader");
    }
  });

  it("the Settings section list is not sticky (it jumped 16 px between short and long sections)", () => {
    expect(read("src/components/dashboard/settings/SettingsLayout.tsx")).not.toMatch(/className="[^"]*\bsticky\b/);
  });

  it("MotorIQ no longer clips the tab bar's edge-to-edge rule", () => {
    expect(read("src/components/dashboard/MotorIQEnhanced.tsx")).not.toMatch(/className="[^"]*overflow-x-hidden/);
  });

  it("Pulse's tab row has no unlabelled Ask Rari sparkle", () => {
    const pulse = read("src/components/dashboard/PulseEnhanced.tsx");
    expect(pulse).not.toContain("AskRariQuickAction");
    expect(pulse).not.toContain("rightContent");
  });

  it("FleetCopilot mounts none of the six dialogs nothing could open", () => {
    const core = read("src/components/dashboard/CoreEnhanced.tsx");
    expect(core).not.toMatch(/components\/dialogs\//);
    expect(core).not.toMatch(/setShow(AddVehicle|CreateBooking|ScheduleMaintenance|SendMessage|GenerateReport|UpdatePricing)/);
  });

  it("Vault keeps ?view= links working as an alias of ?tab=", () => {
    const vault = read("src/components/dashboard/VaultEnhanced.tsx");
    expect(vault).toContain('urlAliases={["view"]}');
  });
});
