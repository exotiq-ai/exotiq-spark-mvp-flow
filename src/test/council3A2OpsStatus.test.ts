/**
 * Council round 3, area A2 (fleet ops statuses): every status draws from the five status tones.
 * No palette names, no orange (the accent has three jobs and a status is not one of them); within a
 * tone the icon and the word tell the statuses apart.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { OPS_STATUS_CONFIG, OPS_TONE_CLASSES, type OpsStatus } from "@/hooks/useVehicleOpsStatus";

const statuses = Object.keys(OPS_STATUS_CONFIG) as OpsStatus[];

const TOKEN_TEXT = /^text-(?:success-text|warning-text|destructive-text|primary-text|muted-foreground)$/;
const TOKEN_BG = /^bg-(?:success|warning|destructive|primary)\/10$|^bg-muted$/;
const TOKEN_BORDER = /^border-(?:success|warning|destructive|primary)\/30$|^border-border$/;
const PALETTE =
  /\b(?:purple|violet|indigo|blue|emerald|teal|amber|orange|green|red|yellow|cyan|sky|rose|pink|fuchsia|lime|slate|gray|zinc)-(?:50|[1-9]00|950)\b/;

describe("fleet ops status config", () => {
  it("covers all nine statuses", () => {
    expect(statuses).toHaveLength(9);
  });

  it.each(statuses)("%s uses token classes only", (status) => {
    const c = OPS_STATUS_CONFIG[status];
    expect(c.color).toMatch(TOKEN_TEXT);
    expect(c.bgColor).toMatch(TOKEN_BG);
    expect(c.borderColor).toMatch(TOKEN_BORDER);
    expect(`${c.color} ${c.bgColor} ${c.borderColor}`).not.toMatch(PALETTE);
    expect(`${c.color} ${c.bgColor} ${c.borderColor}`).not.toMatch(/accent|dark:/);
    // The classes are the tone's classes, not a one-off.
    expect({ color: c.color, bgColor: c.bgColor, borderColor: c.borderColor }).toEqual(OPS_TONE_CLASSES[c.tone]);
  });

  it("has no palette class anywhere in the file", () => {
    const src = readFileSync(resolve(__dirname, "../hooks/useVehicleOpsStatus.ts"), "utf8");
    expect(src).not.toMatch(PALETTE);
  });

  it("maps each status to the tone that says what to do about it", () => {
    const tone = (s: OpsStatus) => OPS_STATUS_CONFIG[s].tone;
    expect(tone("clean_ready")).toBe("success");
    expect(["needs_wash", "needs_fuel", "pending_inspection"].map((s) => tone(s as OpsStatus))).toEqual([
      "warning",
      "warning",
      "warning",
    ]);
    expect(tone("check_in_required")).toBe("destructive");
    expect(tone("check_out_ready")).toBe("primary");
    expect(tone("washing")).toBe("primary");
    expect(tone("renter_has")).toBe("muted");
    expect(tone("not_set")).toBe("muted");
  });

  it("tells statuses of one tone apart by icon and by word", () => {
    const byTone = new Map<string, OpsStatus[]>();
    for (const s of statuses) byTone.set(OPS_STATUS_CONFIG[s].tone, [...(byTone.get(OPS_STATUS_CONFIG[s].tone) ?? []), s]);
    for (const group of byTone.values()) {
      const icons = group.map((s) => OPS_STATUS_CONFIG[s].icon);
      const labels = group.map((s) => OPS_STATUS_CONFIG[s].label);
      expect(new Set(icons).size).toBe(group.length);
      expect(new Set(labels).size).toBe(group.length);
    }
  });

  it("writes labels in sentence case", () => {
    for (const s of statuses) {
      const label = OPS_STATUS_CONFIG[s].label;
      expect(label[0]).toBe(label[0].toUpperCase());
      // No capital after the first word ("Needs fuel", not "Needs Fuel").
      expect(label.slice(1)).toBe(label.slice(1).toLowerCase());
    }
  });
});
