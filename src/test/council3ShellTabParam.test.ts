import { describe, expect, it } from "vitest";
import { resolveTab, scrollEdges, tabFromSearch, withTabParam } from "@/lib/moduleTabParam";

// Council round 3: the open tab of a module is kept in the address as ?tab=<id>.

const TABS = ["vehicles", "expenses", "payouts"];

describe("tab in the address", () => {
  it("reads the tab named by ?tab=", () => {
    expect(tabFromSearch("?tab=payouts", TABS)).toBe("payouts");
    expect(tabFromSearch(new URLSearchParams("period=month&tab=expenses"), TABS)).toBe("expenses");
  });

  it("ignores a value that names no tab on this page", () => {
    expect(tabFromSearch("?tab=settings", TABS)).toBeNull();
    expect(tabFromSearch("?tab=", TABS)).toBeNull();
    expect(tabFromSearch("", TABS)).toBeNull();
  });

  it("falls back to the first tab for an unknown or missing value", () => {
    expect(resolveTab("?tab=nope", TABS)).toBe("vehicles");
    expect(resolveTab("", TABS)).toBe("vehicles");
  });

  it("uses the page's own default when it has one, but only if that tab exists", () => {
    expect(resolveTab("", TABS, "expenses")).toBe("expenses");
    expect(resolveTab("?tab=nope", TABS, "expenses")).toBe("expenses");
    expect(resolveTab("", TABS, "gone")).toBe("vehicles");
    expect(resolveTab("?tab=payouts", TABS, "expenses")).toBe("payouts");
  });

  it("treats an alias as the same parameter, with ?tab= winning", () => {
    const vault = ["documents", "payments", "claims"];
    const options = { aliases: ["view"] };
    expect(tabFromSearch("?view=payments", vault, options)).toBe("payments");
    expect(tabFromSearch("?view=payments&tab=claims", vault, options)).toBe("claims");
    expect(tabFromSearch("?view=other", vault, options)).toBeNull();
    // An unknown ?tab= does not hide a valid alias.
    expect(tabFromSearch("?tab=nope&view=payments", vault, options)).toBe("payments");
  });

  it("writes ?tab=, keeps every other parameter and drops the alias", () => {
    expect(withTabParam("?period=month", "payouts").toString()).toBe("period=month&tab=payouts");
    expect(withTabParam("?tab=vehicles&period=month", "payouts").toString()).toBe("tab=payouts&period=month");
    expect(withTabParam("?view=payments&bookingId=b1", "claims", { aliases: ["view"] }).toString()).toBe(
      "bookingId=b1&tab=claims",
    );
  });

  it("does not change the parameters it was given", () => {
    const before = new URLSearchParams("tab=vehicles");
    withTabParam(before, "payouts");
    expect(before.toString()).toBe("tab=vehicles");
  });

  it("returns an empty id when the page has no tabs at all", () => {
    expect(resolveTab("?tab=a", [])).toBe("");
  });
});

describe("scrolling tab row edges", () => {
  it("shows no cue when everything fits", () => {
    expect(scrollEdges({ scrollLeft: 0, scrollWidth: 320, clientWidth: 320 })).toEqual({ start: false, end: false });
    expect(scrollEdges({ scrollLeft: 0, scrollWidth: 324, clientWidth: 320 })).toEqual({ start: false, end: false });
  });

  it("shows the end cue at the start, both in the middle, the start cue at the end", () => {
    expect(scrollEdges({ scrollLeft: 0, scrollWidth: 800, clientWidth: 320 })).toEqual({ start: false, end: true });
    expect(scrollEdges({ scrollLeft: 200, scrollWidth: 800, clientWidth: 320 })).toEqual({ start: true, end: true });
    expect(scrollEdges({ scrollLeft: 480, scrollWidth: 800, clientWidth: 320 })).toEqual({ start: true, end: false });
  });
});
