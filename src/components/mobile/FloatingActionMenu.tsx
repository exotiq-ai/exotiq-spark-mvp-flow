import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Plus, X, Calendar, DollarSign, UserPlus, FileText } from "lucide-react";
import { cn } from "@/lib/utils";

interface ActionItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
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
              className="fixed inset-0 bg-background/60 backdrop-blur-sm"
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
              {actions.map((action, index) => (
                <motion.button
                  key={action.id}
                  initial={{ opacity: 0, y: 20, scale: 0.8 }}
                  animate={{ 
                    opacity: 1, 
                    y: 0, 
                    scale: 1,
                  }}
                  exit={{ 
                    opacity: 0, 
                    y: 10, 
                    scale: 0.8,
                  }}
                  transition={{
                    type: "spring",
                    stiffness: 400,
                    damping: 25,
                    delay: index * 0.04,
                  }}
                  onClick={() => handleAction(action)}
                  whileTap={{ scale: 0.95 }}
                  whileHover={{ scale: 1.02 }}
                  className="flex items-center gap-3 pl-3 pr-4 py-2.5 bg-card/90 backdrop-blur-lg rounded-full shadow-lg border border-border/80 hover:border-border active:bg-muted hover:shadow-xl transition-all duration-200"
                >
                  <div className={cn(
                    "w-9 h-9 rounded-full flex items-center justify-center shadow-sm",
                    action.color || "bg-primary text-primary-foreground"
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

      {/* Main button. One flat disc, 48 px: big enough to hit, small enough to cover less of the
          row behind it. (The old inline shadow used hsla() with space-separated colour tokens,
          which is invalid CSS, so the browser dropped it.) */}
      <motion.button
        type="button"
        whileTap={{ scale: 0.9 }}
        onClick={handleMainClick}
        className={cn(
          "w-12 h-12 rounded-full flex items-center justify-center border shadow-lg transition-colors duration-200",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
          isOpen
            ? "bg-muted text-foreground border-border"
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
    color: "bg-primary text-primary-foreground",
  },
  {
    id: "record-payment",
    label: "Record Payment",
    icon: <DollarSign className="h-4 w-4" />,
    onClick: handlers.onRecordPayment || (() => {}),
    color: "bg-success text-success-foreground",
  },
  {
    id: "add-customer",
    label: "Add Customer",
    icon: <UserPlus className="h-4 w-4" />,
    onClick: handlers.onAddCustomer || (() => {}),
    color: "bg-secondary text-secondary-foreground",
  },
  {
    id: "generate-report",
    label: "Generate Report",
    icon: <FileText className="h-4 w-4" />,
    onClick: handlers.onGenerateReport || (() => {}),
    color: "bg-accent text-accent-foreground",
  },
];
