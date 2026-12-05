import { describe, expect, it } from "vitest";
import { PHONE_TAB_MARKER_CLASS, phoneTabClass } from "@/components/mobile/phoneTabStyle";

describe("phone bottom bar tab style", () => {
  it("marks the current tab with Gulf Blue words, not a filled block", () => {
    const active = phoneTabClass(true);
    expect(active).toContain("text-primary-text");
    expect(active).not.toMatch(/\bbg-primary\b/);
    expect(active).not.toContain("shadow");
  });

  it("keeps the other tabs quiet", () => {
    const idle = phoneTabClass(false);
    expect(idle).toContain("text-muted-foreground");
    expect(idle).not.toContain("text-primary-text");
  });

  it("keeps a full-size touch target either way", () => {
    for (const cls of [phoneTabClass(true), phoneTabClass(false)]) {
      expect(cls).toContain("min-h-[56px]");
      expect(cls).toContain("min-w-[44px]");
    }
  });

  it("draws the small orange marker with the accent fill", () => {
    expect(PHONE_TAB_MARKER_CLASS).toContain("bg-accent");
    expect(PHONE_TAB_MARKER_CLASS).toContain("h-0.5");
  });
});
