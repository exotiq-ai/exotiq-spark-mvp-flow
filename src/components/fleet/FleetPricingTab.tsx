import { useSearchParams } from "react-router-dom";
import { Gauge, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";
import { useMoney } from "@/hooks/useMoney";
import { currencySymbol } from "@/lib/currencySymbol";
import { MileageSettings } from "@/components/settings/MileageSettings";
import { RateRulesTable } from "@/components/fleet/RateRulesTable";
import { TeamPricingDefaults } from "@/components/fleet/TeamPricingDefaults";

const VIEWS = [
  { id: "rates", label: "Rates & deposit", icon: Wallet },
  { id: "mileage", label: "Mileage", icon: Gauge },
] as const;
type View = (typeof VIEWS)[number]["id"];

/**
 * Fleet → Pricing: the money rules that belong to the cars, in one place.
 * Views: Rates & deposit (was MotorIQ → Rate Tiers) and Mileage. The view is kept in the URL (?view=).
 */
export const FleetPricingTab = () => {
  const [params, setParams] = useSearchParams();
  const { currency } = useMoney();
  const view: View = params.get("view") === "mileage" ? "mileage" : "rates";

  const choose = (next: View) => {
    const p = new URLSearchParams(params);
    p.set("tab", "pricing");
    p.set("view", next);
    setParams(p, { replace: true });
  };

  return (
    <div className="space-y-4">
      {/* The tab bar already says "Pricing": no second title, only what the tab is for and its two views. */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          The rules each car is rented under. Changes apply to bookings made after you save.
        </p>
        <div role="group" aria-label="Pricing view" className="inline-flex rounded-lg border p-1 bg-muted/40 self-start flex-shrink-0">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              type="button"
              aria-pressed={view === v.id}
              onClick={() => choose(v.id)}
              className={cn(
                "flex items-center gap-2 rounded-md px-3 py-2 text-sm min-h-[40px] transition-colors",
                view === v.id ? "bg-background shadow-sm font-medium" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <v.icon className="h-4 w-4" />
              {v.label}
            </button>
          ))}
        </div>
      </div>

      {/* Sections on the page, not boxes: a title and its rows, separated by one hairline (as on the
          other Fleet tabs). */}
      {view === "rates" ? (
        <div className="divide-y divide-border/60 border-t border-border/60">
          <div className="py-6">
            <TeamPricingDefaults currencySymbol={currencySymbol(currency)} />
          </div>
          <section className="py-6" aria-labelledby="each-car-heading">
            <h2 id="each-car-heading" className="text-base font-semibold mb-3">Each car</h2>
            <RateRulesTable currencySymbol={currencySymbol(currency)} />
          </section>
        </div>
      ) : (
        <div className="border-t border-border/60 pt-6">
          <MileageSettings />
        </div>
      )}
    </div>
  );
};

export default FleetPricingTab;
