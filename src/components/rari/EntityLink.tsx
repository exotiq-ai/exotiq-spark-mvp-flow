import { Phone, Mail, Calendar, User, Car } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useModuleNavigation } from '@/hooks/useModuleNavigation';
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from '@/components/ui/hover-card';
import { EntityPreview } from './EntityPreview';
import type { DetectedEntity } from '@/hooks/useEntityDetection';
import type { EnrichedEntity } from '@/hooks/useEntityEnrichment';

interface EntityLinkProps {
  entity: DetectedEntity | EnrichedEntity;
  isOwnMessage?: boolean;
}

export const EntityLink = ({ entity, isOwnMessage = false }: EntityLinkProps) => {
  const navigation = useModuleNavigation();

  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    
    // Haptic feedback on mobile
    if (navigator.vibrate) {
      navigator.vibrate(10);
    }
    
    switch (entity.type) {
      case 'phone':
        window.location.href = `tel:${entity.value}`;
        break;
      case 'email':
        window.location.href = `mailto:${entity.value}`;
        break;
      case 'booking':
        navigation.goToBookingDetails(entity.value);
        break;
      case 'customer':
        navigation.goToCustomerProfile(entity.value);
        break;
      case 'vehicle':
        navigation.goToVehicleDetails(entity.value);
        break;
    }
  };

  const getIcon = () => {
    switch (entity.type) {
      case 'phone':
        return <Phone className="h-3 w-3" />;
      case 'email':
        return <Mail className="h-3 w-3" />;
      case 'booking':
        return <Calendar className="h-3 w-3" />;
      case 'customer':
        return <User className="h-3 w-3" />;
      case 'vehicle':
        return <Car className="h-3 w-3" />;
    }
  };

  // One link colour for every kind of entity (the icon already says which kind it is): Gulf Blue on Rari's
  // bubbles, the bubble's own text colour on the user's blue bubble.
  const getColorClasses = () =>
    cn(
      "inline-flex items-center gap-1 transition-colors rounded px-1.5 py-0.5 -mx-1 min-h-[32px] lg:min-h-0 underline underline-offset-2",
      isOwnMessage
        ? "text-primary-foreground decoration-primary-foreground/60 hover:bg-primary-foreground/15"
        : "text-primary-text decoration-primary-text/50 hover:bg-muted",
    );

  // Check if entity has enrichment data
  const enrichedEntity = entity as EnrichedEntity;
  const hasEnrichment = enrichedEntity.enrichedData && 
    (entity.type === 'customer' || entity.type === 'booking' || entity.type === 'vehicle');

  const linkContent = (
    <button
      onClick={handleClick}
      className={cn(
        getColorClasses(),
        "cursor-pointer font-medium decoration-dotted underline-offset-2"
      )}
      title={`Click to ${entity.type === 'phone' ? 'call' : entity.type === 'email' ? 'email' : 'view'} ${entity.displayText}`}
    >
      {getIcon()}
      <span>{entity.displayText}</span>
    </button>
  );

  // Wrap with hover card if we have enrichment data
  if (hasEnrichment) {
    return (
      <HoverCard openDelay={200}>
        <HoverCardTrigger asChild>
          {linkContent}
        </HoverCardTrigger>
        <HoverCardContent 
          side="top" 
          align="start"
          className="w-auto p-0"
        >
          <EntityPreview
            type={entity.type as 'customer' | 'booking' | 'vehicle'}
            data={
              entity.type === 'customer' 
                ? enrichedEntity.enrichedData?.customer
                : entity.type === 'booking'
                ? enrichedEntity.enrichedData?.booking
                : enrichedEntity.enrichedData?.vehicle
            }
            isLoading={enrichedEntity.isLoading}
            error={enrichedEntity.error}
          />
        </HoverCardContent>
      </HoverCard>
    );
  }

  return linkContent;
};
