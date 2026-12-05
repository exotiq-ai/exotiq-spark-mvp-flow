/**
 * Council round 12 → 13, area X (sonnet-A R12-1): Fleet's filter panel had four or five buttons all named
 * "Clear", and each section title was a <Label> tied to no control. Each Clear now names its section, and each
 * section is a group labelled by its title. Nothing changes on screen.
 */
import React from "react";
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { DEFAULT_FLEET_FILTERS, FleetFilters, type FleetFacets } from "@/components/fleet/FleetFilters";

const facets: FleetFacets = {
  locations: ["North lot"],
  makes: ["Testmake"],
  ownership: ["owned", "partnered"],
  yearBounds: [2018, 2024],
  rateBounds: [500, 2500],
  mileageBounds: [1000, 50000],
};

const open = () => {
  render(
    <FleetFilters
      filters={{
        ...DEFAULT_FLEET_FILTERS,
        bookingStatus: ["available"],
        opsStatus: [],
        locations: ["North lot"],
        makes: ["Testmake"],
        ownership: ["owned"],
        yearRange: [2019, 2023],
      }}
      onFiltersChange={() => {}}
      viewMode="grid"
      onViewModeChange={() => {}}
      vehicleCount={10}
      filteredCount={4}
      facets={facets}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: /^Filters/ }));
};

describe("Fleet filter sections (sonnet-A R12-1)", () => {
  it("each Clear button names its section; none is just \"Clear\"", () => {
    open();
    for (const t of ["Booking status", "Location", "Make", "Ownership", "Model year"]) {
      expect(screen.getByRole("button", { name: `Clear ${t}` })).toBeTruthy();
    }
    expect(screen.queryByRole("button", { name: "Clear" })).toBeNull();
  });

  it("each section is a group named by its title, holding its own controls", () => {
    open();
    const booking = screen.getByRole("group", { name: "Booking status" });
    expect(within(booking).getByRole("button", { name: /Available/ })).toBeTruthy();
    expect(within(booking).getByRole("button", { name: "Clear Booking status" })).toBeTruthy();
    for (const t of ["Quick filters", "Ops status", "Location", "Make", "Ownership", "Model year", "Daily rate", "Mileage"]) {
      expect(screen.getByRole("group", { name: t })).toBeTruthy();
    }
  });

  it("the titles are plain text now, not labels for nothing, and look the same", () => {
    open();
    const title = screen.getByText("Booking status");
    expect(title.tagName).not.toBe("LABEL");
    expect(title.className.split(/\s+/)).toEqual(
      expect.arrayContaining(["text-xs", "font-semibold", "leading-none", "text-muted-foreground"]),
    );
  });
});
