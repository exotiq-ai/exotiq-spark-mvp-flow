import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Plus, X, Calendar, DollarSign, UserPlus, FileText } from "lucide-react";
import { cn } from "@/lib/utils";

interface ActionItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  /** Optional classes for the icon disc. Leave it out: the default is a neutral disc. */
  color?: string;
}

interface FloatingActionMenuProps {
  actions: ActionItem[];
  className?: string;
  onMainClick?: () => void;
}

export const FloatingActionMenu = ({ actions, className, onMainClick }: FloatingActionMenuProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const isMenuMode = !onMainClick;

  const toggleMenu = () => {
    if (navigator.vibrate) navigator.vibrate(isOpen ? 5 : 15);
    setIsOpen(!isOpen);
  };

  const handleAction = (action: ActionItem) => {
    if (navigator.vibrate) navigator.vibrate(10);
    action.onClick();
    setIsOpen(false);
  };

  const handleMainClick = () => {
    if (onMainClick) {
      if (navigator.vibrate) navigator.vibrate(15);
      onMainClick();
    } else {
      toggleMenu();
    }
  };

  return (
    <div 
      className={cn("fixed right-4 z-40 md:hidden", className)}
      style={{ 
        bottom: 'calc(6rem + env(safe-area-inset-bottom))' // Increased from 5rem to 6rem to clear nav bar
      }}
    >
      {/* Backdrop */}
      {isMenuMode && (
        <AnimatePresence>
          {isOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 bg-background/80"
              onClick={() => setIsOpen(false)}
            />
          )}
        </AnimatePresence>
      )}

      {/* Action Items */}
      {isMenuMode && (
        <AnimatePresence>
          {isOpen && (
            <div className="absolute bottom-14 right-0 flex flex-col-reverse gap-2.5">
              {/* The actions appear together (they used to arrive one after another), on a solid
                  surface with a neutral icon disc: the only filled blue here is the "+" itself. */}
              {actions.map((action) => (
                <motion.button
                  key={action.id}
                  type="button"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 8 }}
                  transition={{ duration: 0.15 }}
                  onClick={() => handleAction(action)}
                  className="flex min-h-[44px] items-center gap-3 pl-3 pr-4 py-2 bg-card rounded-full shadow-md border border-border active:bg-muted transition-colors"
                >
                  <div className={cn(
                    "w-8 h-8 rounded-full flex items-center justify-center",
                    action.color || "bg-muted text-foreground"
                  )}>
                    {action.icon}
                  </div>
                  <span className="text-sm font-medium whitespace-nowrap pr-1">{action.label}</span>
                </motion.button>
              ))}
            </div>
          )}
        </AnimatePresence>
      )}

      {/* Main button. One flat Gulf Blue disc, 48 px: big enough to hit, small enough to cover less
          of the row behind it. A plain neutral shadow lifts it off the list; no glow. */}
      <motion.button
        type="button"
        whileTap={{ scale: 0.9 }}
        onClick={handleMainClick}
        className={cn(
          "w-12 h-12 rounded-full flex items-center justify-center border shadow-md transition-colors duration-200",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
          isOpen
            ? "bg-card text-foreground border-border"
            : "bg-primary text-primary-foreground border-transparent"
        )}
        aria-label={isOpen ? "Close menu" : (onMainClick ? "New booking" : "Open quick actions")}
        aria-expanded={isMenuMode ? isOpen : undefined}
      >
        <motion.div
          animate={{ rotate: isOpen ? 45 : 0 }}
          transition={{ type: "spring", stiffness: 300, damping: 20 }}
        >
          <Plus className="h-5 w-5" strokeWidth={2.5} />
        </motion.div>
      </motion.button>
    </div>
  );
};

// Pre-configured action sets for different contexts
export const getDefaultActions = (handlers: {
  onNewBooking?: () => void;
  onRecordPayment?: () => void;
  onAddCustomer?: () => void;
  onGenerateReport?: () => void;
}): ActionItem[] => [
  {
    id: "new-booking",
    label: "New Booking",
    icon: <Calendar className="h-4 w-4" />,
    onClick: handlers.onNewBooking || (() => {}),
  },
  {
    id: "record-payment",
    label: "Record Payment",
    icon: <DollarSign className="h-4 w-4" />,
    onClick: handlers.onRecordPayment || (() => {}),
  },
  {
    id: "add-customer",
    label: "Add Customer",
    icon: <UserPlus className="h-4 w-4" />,
    onClick: handlers.onAddCustomer || (() => {}),
  },
  {
    id: "generate-report",
    label: "Generate Report",
    icon: <FileText className="h-4 w-4" />,
    onClick: handlers.onGenerateReport || (() => {}),
  },
];
