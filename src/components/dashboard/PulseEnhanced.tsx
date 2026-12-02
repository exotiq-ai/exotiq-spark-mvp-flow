import { useState } from "react";
import { ModuleTabs, TabsContent, type ModuleTab } from "@/components/common/ModuleTabs";
import { HappeningNow } from "@/components/dashboard/pulse/HappeningNow";
import { AttentionRequiredTab } from "@/components/dashboard/pulse/AttentionRequiredTab";
import { TelematicsTab } from "@/components/dashboard/pulse/TelematicsTab";
import { FleetMapTab } from "@/components/dashboard/pulse/FleetMapTab";
import { AskRariQuickAction } from "@/components/common/AskRariQuickAction";
import { ModuleHeader } from "@/components/dashboard/ModuleHeader";
import { SkeletonCard, SkeletonMetric } from "@/components/ui/skeleton-card";
import { useLocationFilteredFleet } from "@/hooks/useLocationFilteredFleet";
import { useTeam } from "@/contexts/TeamContext";
import { resolvePulseTab, visiblePulseTabIds, type PulseTabId } from "@/lib/pulseTabs";
import { 
  Activity,
  AlertTriangle,
  Gauge,
  MapPin
} from "lucide-react";

// Every Pulse tab. Which of them a team is offered is decided in src/lib/pulseTabs.ts: Telematics and
// Fleet Map show sample data, so only a demo team sees them.
const pulseTabs: (ModuleTab & { id: PulseTabId })[] = [
  { id: 'now', label: 'Happening Now', shortLabel: 'Now', icon: Activity },
  { id: 'attention', label: 'Attention Required', shortLabel: 'Attention', icon: AlertTriangle },
  { id: 'telematics', label: 'Telematics', shortLabel: 'Telematics', icon: Gauge },
  { id: 'map', label: 'Fleet Map', shortLabel: 'Map', icon: MapPin },
];

export const PulseEnhanced = () => {
  const { loading } = useLocationFilteredFleet();
  const { selectedLocationId, currentLocation, locations, currentTeam } = useTeam();

  const visibleTabIds = visiblePulseTabIds(currentTeam);
  const tabs = pulseTabs.filter((tab) => visibleTabIds.includes(tab.id));
  // The open tab is resolved against what this team may see, so state left on a hidden tab (after switching
  // from a demo team to a real one) shows the first tab instead of an empty page.
  const [requestedTab, setRequestedTab] = useState<string>(pulseTabs[0].id);
  const activeTab = resolvePulseTab(requestedTab, visibleTabIds);

  const showLocationIndicator = selectedLocationId !== 'all' && locations.length > 1;

  if (loading) {
    return (
      <div className="space-y-4" aria-busy="true">
        <ModuleHeader title="Pulse" />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map(i => (
            <SkeletonMetric key={i} />
          ))}
        </div>
        <SkeletonCard />
        <SkeletonCard />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* One visible page title, the same in every module; the place filter, when one is set, sits beside it. */}
      <ModuleHeader title="Pulse">
        {showLocationIndicator && (
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{currentLocation?.name}</span>
          </p>
        )}
      </ModuleHeader>
      {/* Tabbed navigation with Rari action */}
      <ModuleTabs 
        tabs={tabs}
        value={activeTab}
        onValueChange={setRequestedTab}
        data-tour="pulse-tabs"
        rightContent={
          <AskRariQuickAction
            variant="icon"
            prompt="Give me a quick overview of today's operations. Any concerns or opportunities I should know about?"
          />
        }
      >
        <TabsContent value="now">
          <HappeningNow />
        </TabsContent>

        <TabsContent value="attention">
          <AttentionRequiredTab />
        </TabsContent>

        {visibleTabIds.includes('telematics') && (
          <TabsContent value="telematics">
            <TelematicsTab />
          </TabsContent>
        )}

        {visibleTabIds.includes('map') && (
          <TabsContent value="map">
            <FleetMapTab />
          </TabsContent>
        )}
      </ModuleTabs>
    </div>
  );
};

export default PulseEnhanced;
