import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { InlineList } from "@/components/common/InlineList";

// Council round 7, area S, item 2: a part that wraps inside itself must not lose the start of its
// second line to the clip that hides the leading dot.
describe("InlineList: a long part that wraps inside itself", () => {
  it("keeps the dot out of the text flow, so a continuation line is indented, not clipped", () => {
    const longName = "Ferrari SF90 Stradale Assetto Fiorano long-wheelbase special edition";
    const { container } = render(
      <div style={{ width: 120 }}>
        <InlineList items={[longName, "AST001"]} />
      </div>,
    );
    const parts = container.querySelectorAll<HTMLElement>("[data-inline-list] > span > span");
    expect(parts).toHaveLength(2);
    for (const part of parts) {
      // The dot sits in the part's own left padding, absolutely placed: the text never starts under it.
      expect(part.className).toContain("relative");
      expect(part.className).toContain("pl-[1.25em]");
      expect(part.className).toContain("before:absolute");
      expect(part.className).toContain("before:left-0");
      expect(part.className).not.toContain("before:inline-block");
    }
    // The row is still shifted by exactly the dot's width, so only the first dot on a line is clipped.
    const row = container.querySelector<HTMLElement>("[data-inline-list] > span");
    expect(row?.className).toContain("-ml-[1.25em]");
    expect(parts[0].textContent).toBe(longName);
  });
});
