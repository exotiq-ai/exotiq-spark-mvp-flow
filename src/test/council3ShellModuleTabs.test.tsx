import { describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import { Car, Receipt, Banknote } from "lucide-react";
import { ModuleTabs, TabsContent, type ModuleTab } from "@/components/common/ModuleTabs";

// Council round 3: one tab bar for every module. The open tab is in the address, the bar is
// content-width from lg, and long lists get a scrolling variant.

const TABS: ModuleTab[] = [
  { id: "vehicles", label: "Per-vehicle", shortLabel: "Cars", icon: Car },
  { id: "expenses", label: "Expenses", icon: Receipt },
  { id: "payouts", label: "Payouts", icon: Banknote },
];

const Address = () => {
  const location = useLocation();
  return <output data-testid="address">{location.pathname + location.search}</output>;
};

const Bodies = () => (
  <>
    <TabsContent value="vehicles">body:vehicles</TabsContent>
    <TabsContent value="expenses">body:expenses</TabsContent>
    <TabsContent value="payouts">body:payouts</TabsContent>
  </>
);

const page = (at: string, tabs = <ModuleTabs tabs={TABS}><Bodies /></ModuleTabs>) =>
  render(
    <MemoryRouter initialEntries={[at]}>
      {tabs}
      <Address />
    </MemoryRouter>,
  );

// Radix tabs switch on mouse down, not on click.
const openTab = (id: string) =>
  fireEvent.mouseDown(screen.getAllByRole("tab").find((tab) => tab.getAttribute("data-tab") === id)!, { button: 0 });
const selected = () => screen.getByRole("tab", { selected: true }).getAttribute("data-tab");
const address = () => screen.getByTestId("address").textContent;

describe("ModuleTabs and the address", () => {
  it("opens the tab named by ?tab= on arrival", () => {
    page("/dashboard/margin?tab=payouts");
    expect(selected()).toBe("payouts");
    expect(screen.getByText("body:payouts")).toBeInTheDocument();
  });

  it("opens the first tab, and leaves a clean address alone, when none is named", () => {
    page("/dashboard/margin");
    expect(selected()).toBe("vehicles");
    expect(address()).toBe("/dashboard/margin");
  });

  it("falls back to the first tab for a value that names no tab", () => {
    page("/dashboard/margin?tab=settings");
    expect(selected()).toBe("vehicles");
    expect(screen.getByText("body:vehicles")).toBeInTheDocument();
  });

  it("uses the page's default tab when the address names none", () => {
    page("/dashboard/margin", <ModuleTabs tabs={TABS} defaultValue="expenses"><Bodies /></ModuleTabs>);
    expect(selected()).toBe("expenses");
  });

  it("writes the tab to the address on change, keeping other parameters, without a new history entry", () => {
    const Back = () => {
      const navigate = useNavigate();
      return <button type="button" onClick={() => navigate(-1)}>back</button>;
    };
    render(
      <MemoryRouter initialEntries={["/dashboard/fleet", "/dashboard/margin?period=month"]} initialIndex={1}>
        <ModuleTabs tabs={TABS}><Bodies /></ModuleTabs>
        <Address />
        <Back />
      </MemoryRouter>,
    );
    openTab("expenses");
    expect(address()).toBe("/dashboard/margin?period=month&tab=expenses");
    openTab("payouts");
    expect(address()).toBe("/dashboard/margin?period=month&tab=payouts");
    // replace, not push: Back leaves the module instead of stepping through every tab opened.
    fireEvent.click(screen.getByRole("button", { name: "back" }));
    expect(address()).toBe("/dashboard/fleet");
  });

  it("follows the address when a link on the page names another tab", () => {
    const Jump = () => {
      const navigate = useNavigate();
      return <button type="button" onClick={() => navigate("/dashboard/margin?tab=payouts")}>jump</button>;
    };
    render(
      <MemoryRouter initialEntries={["/dashboard/margin"]}>
        <ModuleTabs tabs={TABS}><Bodies /></ModuleTabs>
        <Jump />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("button", { name: "jump" }));
    expect(selected()).toBe("payouts");
  });

  it("tells a controlled page about the tab in the address, and writes the page's own jumps back", () => {
    const seen = vi.fn();
    const Controlled = () => {
      const [tab, setTab] = useState("vehicles");
      return (
        <>
          <ModuleTabs tabs={TABS} value={tab} onValueChange={(next) => { seen(next); setTab(next); }}>
            <Bodies />
          </ModuleTabs>
          <button type="button" onClick={() => setTab("payouts")}>review payouts</button>
        </>
      );
    };
    page("/dashboard/margin?tab=expenses", <Controlled />);
    expect(seen).toHaveBeenCalledWith("expenses");
    expect(selected()).toBe("expenses");

    fireEvent.click(screen.getByRole("button", { name: "review payouts" }));
    expect(selected()).toBe("payouts");
    expect(address()).toBe("/dashboard/margin?tab=payouts");
  });

  it("honours an older parameter name as an alias and replaces it on the next change", () => {
    page(
      "/dashboard/vault?view=payouts",
      <ModuleTabs tabs={TABS} urlAliases={["view"]}><Bodies /></ModuleTabs>,
    );
    expect(selected()).toBe("payouts");
    openTab("expenses");
    expect(address()).toBe("/dashboard/vault?tab=expenses");
  });

  it("stays out of the address when asked to", () => {
    page("/dashboard/settings?tab=payouts", <ModuleTabs tabs={TABS} urlParam={false}><Bodies /></ModuleTabs>);
    expect(selected()).toBe("vehicles");
    openTab("expenses");
    expect(address()).toBe("/dashboard/settings?tab=payouts");
  });

  it("works without a router", () => {
    render(<ModuleTabs tabs={TABS}><Bodies /></ModuleTabs>);
    expect(selected()).toBe("vehicles");
    openTab("payouts");
    expect(screen.getByText("body:payouts")).toBeInTheDocument();
  });

  it("shows the first tab when the open one is no longer offered", () => {
    const view = page("/dashboard/margin?tab=payouts");
    expect(selected()).toBe("payouts");
    view.rerender(
      <MemoryRouter initialEntries={["/dashboard/margin?tab=payouts"]}>
        <ModuleTabs tabs={TABS.slice(0, 2)}><Bodies /></ModuleTabs>
      </MemoryRouter>,
    );
    expect(selected()).toBe("vehicles");
  });
});

describe("ModuleTabs layout", () => {
  it("equal columns below lg, a content-width row at the left from lg", () => {
    page("/dashboard/margin");
    const list = screen.getByRole("tablist");
    const classes = list.className.split(/\s+/);
    expect(classes).toContain("grid");
    expect(classes).toContain("lg:flex");
    expect(classes).toContain("lg:flex-none");
    expect(classes).toContain("lg:justify-start");
    expect(list.style.gridTemplateColumns).toBe("repeat(3, minmax(0, 1fr))");
    expect(screen.getAllByRole("tab")[0].className.split(/\s+/)).toContain("lg:flex-none");
  });

  it("the scroll variant is one sideways-scrolling row with every full label, and names its list", () => {
    page(
      "/dashboard/team-hub",
      <ModuleTabs tabs={TABS} variant="scroll" ariaLabel="Team sections"><Bodies /></ModuleTabs>,
    );
    const scroller = screen.getByTestId("module-tabs-scroller");
    expect(scroller.className).toContain("overflow-x-auto");
    const list = screen.getByRole("tablist", { name: "Team sections" });
    expect(scroller.contains(list)).toBe(true);
    expect(list.className.split(/\s+/)).toContain("w-max");
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Per-vehicle", "Expenses", "Payouts"]);
    for (const tab of screen.getAllByRole("tab")) {
      expect(tab.className.split(/\s+/)).toContain("shrink-0");
      expect(tab.className).toContain("min-h-[44px]");
    }
  });

  it("the scroll variant brings the active tab into view and shows a cue on the edge that has more", () => {
    const scrollTo = vi.fn();
    const original = {
      scrollTo: HTMLElement.prototype.scrollTo,
      scrollWidth: Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollWidth"),
      clientWidth: Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientWidth"),
    };
    HTMLElement.prototype.scrollTo = scrollTo as unknown as typeof HTMLElement.prototype.scrollTo;
    Object.defineProperty(HTMLElement.prototype, "scrollWidth", { configurable: true, get: () => 800 });
    Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 320 });
    try {
      const { container } = page(
        "/dashboard/team-hub?tab=payouts",
        <ModuleTabs tabs={TABS} variant="scroll"><Bodies /></ModuleTabs>,
      );
      expect(scrollTo).toHaveBeenCalled();
      // At scrollLeft 0 of an 800 px row in a 320 px box: more to the right, nothing to the left.
      // The cue is a named button kept out of the Tab order (tabs are reached through the tab list).
      const cues = container.querySelectorAll('button[tabindex="-1"]:not([role="tab"])');
      expect(cues).toHaveLength(1);
      expect(cues[0].getAttribute("aria-label")).toBe("Show more tabs");
    } finally {
      HTMLElement.prototype.scrollTo = original.scrollTo;
      if (original.scrollWidth) Object.defineProperty(HTMLElement.prototype, "scrollWidth", original.scrollWidth);
      else delete (HTMLElement.prototype as unknown as Record<string, unknown>).scrollWidth;
      if (original.clientWidth) Object.defineProperty(HTMLElement.prototype, "clientWidth", original.clientWidth);
      else delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth;
    }
  });
});
