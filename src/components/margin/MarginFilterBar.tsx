import { useEffect, useState } from "react";
import { useMarginFilters, SOURCE_OPTIONS, DateRangePreset } from "./MarginFiltersContext";
import { supabase } from "@/integrations/supabase/client";
import { useTeam } from "@/contexts/TeamContext";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Calendar as CalendarIcon, ChevronDown, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { format } from "date-fns";
import { formatDayRange } from "@/lib/statusLabels";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const PRESETS: { value: DateRangePreset; label: string }[] = [
  { value: "this_month", label: "This month" },
  { value: "last_month", label: "Last month" },
  { value: "qtd", label: "Quarter to date" },
  { value: "ytd", label: "Year to date" },
  { value: "custom", label: "Custom range" },
];

export function MarginFilterBar({ vertical = false }: { vertical?: boolean } = {}) {
  const { currentTeam } = useTeam();
  const f = useMarginFilters();
  const [locations, setLocations] = useState<{ id: string; name: string }[]>([]);
  const [vehicles, setVehicles] = useState<{ id: string; name: string; location_id: string | null }[]>([]);

  useEffect(() => {
    if (!currentTeam?.id) return;
    (async () => {
      const [{ data: locs }, { data: vehs }] = await Promise.all([
        supabase.from("locations").select("id, name").eq("team_id", currentTeam.id).eq("is_active", true).order("name"),
        supabase.from("vehicles").select("id, make, model, location_id").eq("team_id", currentTeam.id).is("trashed_at", null).is("archived_at", null).order("make"),
      ]);
      setLocations((locs || []) as any);
      setVehicles(((vehs || []) as any[]).map((v) => ({ id: v.id, name: `${v.make} ${v.model}`, location_id: v.location_id })));
    })();
  }, [currentTeam?.id]);

  const visibleVehicles = f.locationIds.length === 0
    ? vehicles
    : vehicles.filter((v) => v.location_id && f.locationIds.includes(v.location_id));

  const hasFilters = f.locationIds.length || f.vehicleIds.length || f.sources.length || f.preset !== "this_month";

  // In the page header the bar is one row that never wraps: it sits in Margin's reserved controls row,
  // whose height must not change with the filters chosen or the tab open (round 7, fable-B R7-1). Margin
  // shows it only where its widest state fits (marginFilterFit.ts; elsewhere the "Filters" sheet), so it
  // never needs to scroll; no scrollbar is drawn inside the 44 px row even if a large text setting makes it
  // (round 8, fable-B R8-1). The 4 px padding, taken back by the negative margin, keeps focus rings inside.
  // In the sheet every button is full width; only the three menus spread label and chevron to the two edges.
  // Reset stays centred and the From / To buttons read icon then date from the left (round 10, opus-B R10-1).
  const containerClass = vertical
    ? "flex flex-col gap-3 [&>button]:w-full"
    : "-m-1 flex flex-nowrap items-center gap-2 overflow-x-auto p-1 scrollbar-hide [&>*]:shrink-0";

  return (
    <div className={containerClass}>
      <Select value={f.preset} onValueChange={(v) => f.setPreset(v as DateRangePreset)}>
        <SelectTrigger className={vertical ? "h-10 w-full" : "h-9 w-[160px]"}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {PRESETS.map((p) => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}
        </SelectContent>
      </Select>

      {f.preset === "custom" && (
        <>
          <DatePopover label="From" value={f.start} onChange={(d) => f.setRange(d, f.end, "custom")} vertical={vertical} />
          <DatePopover label="To" value={f.end} onChange={(d) => f.setRange(f.start, d, "custom")} vertical={vertical} />
        </>
      )}

      {f.preset !== "custom" && !vertical && (
        <span className="hidden whitespace-nowrap text-xs text-muted-foreground md:inline">
          {formatDayRange(f.start, f.end)}
        </span>
      )}

      <MultiSelectMenu
        label="Locations"
        selected={f.locationIds}
        options={locations.map((l) => ({ id: l.id, label: l.name }))}
        onChange={f.setLocationIds}
        vertical={vertical}
      />

      <MultiSelectMenu
        label="Vehicles"
        selected={f.vehicleIds}
        options={visibleVehicles.map((v) => ({ id: v.id, label: v.name }))}
        onChange={f.setVehicleIds}
        vertical={vertical}
      />

      <MultiSelectMenu
        label="Sources"
        selected={f.sources}
        options={dedupeSources()}
        onChange={f.setSources}
        vertical={vertical}
      />

      {hasFilters ? (
        <Button variant="ghost" size="sm" onClick={f.reset} className={vertical ? "h-10 w-full" : "h-9"}>
          <X className="h-3.5 w-3.5 mr-1" /> Reset
        </Button>
      ) : null}
    </div>
  );
}

export function useMarginActiveFilterCount() {
  const f = useMarginFilters();
  return (
    f.locationIds.length +
    f.vehicleIds.length +
    f.sources.length +
    (f.preset !== "this_month" ? 1 : 0)
  );
}

function dedupeSources(): { id: string; label: string }[] {
  const seen = new Set<string>();
  const out: { id: string; label: string }[] = [];
  for (const s of SOURCE_OPTIONS) {
    if (seen.has(s.label)) continue;
    seen.add(s.label);
    // Use the canonical value; for Drive Exotiq we'll match both via context comparison
    out.push({ id: s.value, label: s.label });
  }
  return out;
}

function DatePopover({
  label, value, onChange, vertical = false,
}: { label: string; value: Date; onChange: (d: Date) => void; vertical?: boolean }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        {/* 40 px in the sheet, like the other rows there (round 9, opus-B R9-4). */}
        <Button variant="outline" size="sm" className={cn(vertical ? "h-10 justify-start" : "h-9", "font-normal")}>
          <CalendarIcon className="h-3.5 w-3.5 mr-1.5" />
          {label}: {format(value, "MMM d, yyyy")}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0 z-[60]" align="start">
        <Calendar
          mode="single"
          selected={value}
          onSelect={(d) => d && onChange(d)}
          initialFocus
          className={cn("p-3 pointer-events-auto")}
        />
      </PopoverContent>
    </Popover>
  );
}

function MultiSelectMenu({
  label, options, selected, onChange, vertical = false,
}: { label: string; options: { id: string; label: string }[]; selected: string[]; onChange: (v: string[]) => void; vertical?: boolean }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {/* The same chevron as the period select, so the three read as menus, not text fields (round 9,
            opus-B R9-2). Label and count stay together at the left of a full-width button in the sheet. */}
        <Button variant="outline" size="sm" className={vertical ? "h-10 justify-between font-normal" : "h-9 font-normal"}>
          <span className="inline-flex items-center">
            {label}
            {selected.length > 0 && (
              <Badge variant="neutral" className="ml-2 h-5 px-1.5 text-xs tabular-nums">{selected.length}</Badge>
            )}
          </span>
          <ChevronDown className="-mr-1 opacity-50" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="z-[60] max-h-[320px] overflow-y-auto w-[220px]">
        <DropdownMenuLabel className="text-xs">{label}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {options.length === 0 ? (
          <div className="px-2 py-3 text-xs text-muted-foreground">No options</div>
        ) : (
          options.map((o) => (
            <DropdownMenuCheckboxItem
              key={o.id}
              checked={selected.includes(o.id)}
              onCheckedChange={() =>
                onChange(selected.includes(o.id) ? selected.filter((s) => s !== o.id) : [...selected, o.id])
              }
              onSelect={(e) => e.preventDefault()}
            >
              {o.label}
            </DropdownMenuCheckboxItem>
          ))
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
