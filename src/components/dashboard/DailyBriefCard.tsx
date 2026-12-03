import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import {
  ChevronRight,
  CheckCircle2,
  CalendarDays,
  Sun,
} from "lucide-react";
import {
  useDailyBrief,
  type DailyBriefIssue,
  type IssueSeverity,
} from "@/hooks/useDailyBrief";
import { useLocationFilteredFleet } from "@/hooks/useLocationFilteredFleet";
import { WeeklyDigestCard } from "./WeeklyDigestCard";
import { useModuleNavigation } from "@/hooks/useModuleNavigation";
import { useNavigate } from "react-router-dom";
import { moduleIdToPath } from "@/lib/moduleRoutes";
import { HeroKpiRail } from "./widgets/HeroKpiRail";
import { MODULE_TITLE_CLASS } from "./ModuleHeader";
import { briefIssueTier, orderBriefIssues } from "@/lib/dashboardHome";

interface DailyBriefCardProps {
  onModuleClick: (moduleId: string) => void;
}

type Mode = "today" | "week";

const greetingFor = (hour: number) => {
  if (hour < 5) return "Good evening";
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
};


// Role-aware re-rank: nudge the most relevant categories to the top
// without changing the underlying severity contract.
const roleBoost = (role: string | null) => (issue: DailyBriefIssue): number => {
  const base = issue.severity === "high" ? 30 : issue.severity === "medium" ? 20 : 10;
  if (role === "owner" || role === "admin") {
    if (issue.category === "payment" || issue.category === "pricing") return base + 5;
  } else if (role === "manager") {
    if (issue.category === "booking" || issue.category === "task") return base + 5;
  } else if (role === "operator") {
    if (issue.category === "task" || issue.category === "maintenance") return base + 5;
  }
  return base;
};

export const DailyBriefCard = ({ onModuleClick }: DailyBriefCardProps) => {
  const facts = useDailyBrief();
  const fleet = useLocationFilteredFleet();
  const nav = useModuleNavigation();
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>("today");
  const [showAllIssues, setShowAllIssues] = useState(false);

  const greeting = useMemo(() => greetingFor(new Date().getHours()), []);

  const handleIssueClick = (issue: DailyBriefIssue) => {
    const meta = issue.meta ?? {};
    const bookingId = meta.bookingId ? String(meta.bookingId) : undefined;
    const taskId = meta.taskId ? String(meta.taskId) : undefined;
    const damageClaimId = meta.damageClaimId ? String(meta.damageClaimId) : undefined;
    const vehicleId = meta.vehicleId ? String(meta.vehicleId) : undefined;

    switch (issue.id) {
      case "overdue-returns":
      case "pending-confirmations":
        if (bookingId) return nav.goToBookingDetails(bookingId);
        break;
      case "never-picked-up":
        // One booking opens it; several go to Bookings, as Pulse's "Never picked up" row does.
        if (bookingId && meta.count === 1) return nav.goToBookingDetails(bookingId);
        break;
      case "outstanding-balance":
        return nav.goToPayments(bookingId);
      case "overdue-tasks":
      case "urgent-tasks":
        if (taskId) return nav.goToTask(taskId);
        break;
      case "open-damage":
        if (damageClaimId) return nav.goToDamageReport(damageClaimId);
        break;
      case "maintenance":
        return nav.goToMaintenance();
      case "pricing-opportunity":
        if (vehicleId) {
          return navigate(moduleIdToPath("motoriq", { vehicleId }));
        }
        break;
    }
    if (issue.module) onModuleClick(issue.module);
  };


  // Operator role hides the "This Week" toggle — they live in the now.
  const showWeekToggle = facts.role !== "operator";

  // Role-aware re-rank on top of severity sort
  const rankedIssues = useMemo(() => {
    const boost = roleBoost(facts.role);
    return [...facts.issues].sort((a, b) => boost(b) - boost(a));
  }, [facts.issues, facts.role]);

  const visibleIssues = showAllIssues ? rankedIssues : rankedIssues.slice(0, 5);

  // ----- Loading -----
  if (facts.loading) {
    return (
      <section className="space-y-5">
        <div className="space-y-1.5">
          <Skeleton className="h-6 md:h-7 w-56" />
          <Skeleton className="h-3 w-72" />
        </div>
        <Skeleton className="h-16 w-full rounded-md" />
        <div className="space-y-1">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className={i === 0 ? "h-[44px] rounded-sm" : "h-[36px] rounded-sm"} />
          ))}
        </div>
      </section>
    );
  }

  // ----- This Week -----
  if (mode === "week") {
    return (
      <section className="space-y-5">
        <BriefHeader
          greeting={greeting}
          name={facts.greetingName}
          company={facts.companyName}
          dateLabel={facts.dateLabel}
          mode={mode}
          onModeChange={setMode}
          showWeekToggle={showWeekToggle}
        />
        <WeeklyDigestCard bookings={fleet.bookings} vehicles={fleet.vehicles} />
      </section>
    );
  }

  // ----- Today -----
  return (
    <section className="space-y-5" aria-label="Daily brief">
      <BriefHeader
        greeting={greeting}
        name={facts.greetingName}
        company={facts.companyName}
        dateLabel={facts.dateLabel}
        mode={mode}
        onModeChange={setMode}
        showWeekToggle={showWeekToggle}
      />

      {/* KPI rail — large tabular numerals, delta chips, hairline dividers */}
      <HeroKpiRail
        out={facts.out}
        pickupsToday={facts.pickupsToday}
        returnsToday={facts.returnsToday}
        collectedToday={facts.collectedToday}
        utilization={facts.utilization}
      />

      {/* Punch list first — the reason the user opened the app */}
      {facts.isClear ? (
        <AllClear />
      ) : (
        <TieredPunchList
          issues={rankedIssues}
          visibleIssues={visibleIssues}
          showAllIssues={showAllIssues}
          onToggleShowAll={() => setShowAllIssues((s) => !s)}
          onIssueClick={handleIssueClick}
        />
      )}

      {/* Week-in-review glance — tap to expand the full digest */}
      {showWeekToggle && (
        <WeeklyDigestCard
          bookings={fleet.bookings}
          vehicles={fleet.vehicles}
          variant="strip"
          onExpand={() => setMode("week")}
        />
      )}
    </section>
  );
};

// ─────────────────────────────────────────────────────────────────────────────

const TieredPunchList = ({
  issues,
  visibleIssues,
  showAllIssues,
  onToggleShowAll,
  onIssueClick,
}: {
  issues: DailyBriefIssue[];
  visibleIssues: DailyBriefIssue[];
  showAllIssues: boolean;
  onToggleShowAll: () => void;
  onIssueClick: (issue: DailyBriefIssue) => void;
}) => {
  // One list, one style: hairlines between every row, the critical tier first. (Two lists, one with
  // rules and one without, left a single rule between the tiers that looked accidental.)
  const ordered = orderBriefIssues(visibleIssues);

  return (
    <div className="space-y-2">
      {ordered.length > 0 && (
        <ul className="divide-y divide-border/40" data-testid="brief-issues">
          {ordered.map((issue, i) => (
            <IssueRow
              key={issue.id}
              issue={issue}
              tier={briefIssueTier(issue)}
              index={i}
              onClick={() => onIssueClick(issue)}
            />
          ))}
        </ul>
      )}

      {issues.length > 5 && (
        <button
          type="button"
          onClick={onToggleShowAll}
          aria-expanded={showAllIssues}
          className="inline-flex items-center min-h-[40px] px-2 text-xs text-muted-foreground hover:text-foreground transition-colors rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {showAllIssues ? "Show top 5" : `See ${issues.length - 5} more`}
        </button>
      )}
    </div>
  );
};

const IssueRow = ({
  issue,
  tier,
  index,
  onClick,
}: {
  issue: DailyBriefIssue;
  tier: "critical" | "headsup";
  index: number;
  onClick: () => void;
}) => {
  const clickable = Boolean(issue.module);
  const isCritical = tier === "critical";

  return (
    <motion.li
      initial={{ opacity: 0, y: 2 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
    >
      <button
        type="button"
        onClick={onClick}
        disabled={!clickable}
        className={cn(
          "group w-full text-left flex items-center gap-3 px-2",
          "transition-colors hover:bg-muted/40 disabled:hover:bg-transparent disabled:cursor-default",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm",
          isCritical ? "min-h-[44px] py-2" : "min-h-[40px] py-1.5",
        )}
      >
        {/* Severity is a leading dot (red = needs you now) plus weight, not a coloured bar down
            one side of a rounded row. */}
        <span
          aria-hidden
          className={cn(
            "h-2 w-2 rounded-full flex-shrink-0",
            isCritical ? "bg-destructive" : "bg-muted-foreground/30",
          )}
        />
        <div className="flex-1 min-w-0 flex items-baseline gap-x-2 flex-wrap">
          <p
            className={cn(
              "text-sm leading-snug truncate text-foreground",
              isCritical ? "font-semibold" : "font-medium",
            )}
          >
            {isCritical && <span className="sr-only">Urgent: </span>}
            {issue.title}
          </p>
          {/* No leading dot: this row wraps on a phone and a tablet, and the dot then started the
              second line like a stray bullet. Size and colour already set the detail apart. */}
          {issue.detail && (
            <p className="text-xs text-muted-foreground truncate">{issue.detail}</p>
          )}
        </div>
        {clickable && (
          <ChevronRight
            className={cn(
              "h-3.5 w-3.5 flex-shrink-0 transition-all duration-150",
              "text-muted-foreground/40 group-hover:text-foreground group-hover:translate-x-0.5",
            )}
          />
        )}
      </button>
    </motion.li>
  );
};

// ─────────────────────────────────────────────────────────────────────────────

const BriefHeader = ({
  greeting,
  name,
  company,
  dateLabel,
  mode,
  onModeChange,
  showWeekToggle,
}: {
  greeting: string;
  name: string;
  company?: string;
  dateLabel: string;
  mode: Mode;
  onModeChange: (m: Mode) => void;
  showWeekToggle: boolean;
}) => (
  <header className="flex items-start justify-between gap-3 flex-wrap">
    <div className="min-w-0">
      {/* Word spacing and tracking come from the heading rule in index.css (keyed to size). */}
      {/* The same size as every other page title (ModuleHeader). */}
      <h1 className={cn(MODULE_TITLE_CLASS, "leading-tight truncate")}>
        {greeting}, {name}.
      </h1>
      <p className="mt-0.5 text-xs text-muted-foreground truncate">
        {dateLabel}
        {company ? ` · ${company}` : ""}
      </p>
    </div>
    {showWeekToggle && <ModeToggle mode={mode} onChange={onModeChange} />}
  </header>
);


const AllClear = () => (
  <p className="flex items-center gap-2 py-1 text-sm text-foreground">
    <CheckCircle2 className="h-4 w-4 text-success flex-shrink-0" />
    All clear. Nothing needs you.
  </p>
);

const ModeToggle = ({ mode, onChange }: { mode: Mode; onChange: (m: Mode) => void }) => (
  <div
    role="tablist"
    aria-label="Brief timeframe"
    className="inline-flex items-center p-0.5 rounded-full border border-border bg-muted/40 text-xs self-start sm:self-auto"
  >
    {(
      [
        { id: "today" as Mode, label: "Today", icon: Sun },
        { id: "week" as Mode, label: "This week", icon: CalendarDays },
      ]
    ).map(({ id, label, icon: Icon }) => (
      <button
        key={id}
        type="button"
        role="tab"
        aria-selected={mode === id}
        onClick={() => onChange(id)}
        className={cn(
          "px-3.5 py-1.5 rounded-full font-medium transition-colors flex items-center gap-1.5 min-h-[40px]",
          mode === id
            ? "bg-background text-foreground shadow-sm"
            : "text-muted-foreground hover:text-foreground",
        )}
      >
        <Icon className="h-3 w-3" aria-hidden="true" />
        {label}
      </button>
    ))}
  </div>
);

export default DailyBriefCard;
