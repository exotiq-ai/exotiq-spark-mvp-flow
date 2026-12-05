import { useMemo, useState, type ReactNode } from "react";
import { motion } from "framer-motion";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { HOME_CARD } from "@/lib/homeSurface";
import {
  ChevronRight,
  CheckCircle2,
  CalendarDays,
  Sun,
} from "lucide-react";
import {
  useDailyBrief,
  type DailyBriefIssue,
} from "@/hooks/useDailyBrief";
import { useLocationFilteredFleet } from "@/hooks/useLocationFilteredFleet";
import { WeeklyDigestCard } from "./WeeklyDigestCard";
import { useModuleNavigation } from "@/hooks/useModuleNavigation";
import { useNavigate } from "react-router-dom";
import { moduleIdToPath } from "@/lib/moduleRoutes";
import { HeroKpiRail } from "./widgets/HeroKpiRail";
import { MODULE_TITLE_CLASS } from "./ModuleHeader";
import { briefIssueTier, orderBriefIssues } from "@/lib/dashboardHome";
import { briefIssueTarget, rankBriefIssues } from "@/lib/briefIssueRouting";
import { joinPresent } from "@/components/common/InlineList";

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


export const DailyBriefCard = ({ onModuleClick }: DailyBriefCardProps) => {
  const facts = useDailyBrief();
  const fleet = useLocationFilteredFleet();
  const nav = useModuleNavigation();
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>("today");
  const [showAllIssues, setShowAllIssues] = useState(false);

  const greeting = useMemo(() => greetingFor(new Date().getHours()), []);

  // Where each row leads lives in src/lib/briefIssueRouting.ts: a row that counts several things
  // opens a page that lists them.
  const handleIssueClick = (issue: DailyBriefIssue) => {
    const target = briefIssueTarget(issue);
    switch (target.kind) {
      case "booking":
        return nav.goToBookingDetails(target.bookingId);
      case "payments":
        return nav.goToPayments();
      case "task":
        return nav.goToTask(target.taskId);
      case "damage":
        return nav.goToDamageReport(target.damageClaimId);
      case "maintenance":
        return nav.goToMaintenance();
      case "path":
        return navigate(moduleIdToPath(target.moduleId, target.query));
      case "module":
        return onModuleClick(target.moduleId);
    }
  };


  // Operator role hides the "This Week" toggle — they live in the now.
  const showWeekToggle = facts.role !== "operator";

  // Role-aware rank on top of the tier, so an urgent row is never under "See N more".
  const rankedIssues = useMemo(() => rankBriefIssues(facts.issues, facts.role), [facts.issues, facts.role]);

  const visibleIssues = showAllIssues ? rankedIssues : rankedIssues.slice(0, 5);

  // ----- Loading -----
  if (facts.loading) {
    return (
      <section className="space-y-6">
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
      <section className="space-y-6">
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
  // Last week's line: tap to open the full digest. It is the last row of the "needs you" card (its own rule
  // above it), or the card itself when nothing needs you.
  const weekRow = showWeekToggle ? (
    <div data-testid="brief-digest-strip">
      <WeeklyDigestCard
        bookings={fleet.bookings}
        vehicles={fleet.vehicles}
        variant="strip"
        onExpand={() => setMode("week")}
        stripClassName={cn("px-4 sm:px-5", facts.isClear && "border-t-0 rounded-xl")}
      />
    </div>
  ) : null;

  return (
    <section className="space-y-6" aria-label="Daily brief">
      <BriefHeader
        greeting={greeting}
        name={facts.greetingName}
        company={facts.companyName}
        dateLabel={facts.dateLabel}
        mode={mode}
        onModeChange={setMode}
        showWeekToggle={showWeekToggle}
      />

      {/* KPI rail — large tabular numerals, delta chips, hairline dividers — on the page, not boxed:
          the figures are the page's headline, and a card around them is the hero-metric template. */}
      <HeroKpiRail
        out={facts.out}
        pickupsToday={facts.pickupsToday}
        returnsToday={facts.returnsToday}
        collectedToday={facts.collectedToday}
        utilization={facts.utilization}
      />

      {/* Punch list first — the reason the user opened the app */}
      {/* What needs you, and last week's line under it, on one card. When nothing needs you, "All clear"
          sits on the page and last week's line is the card. */}
      {facts.isClear ? (
        <>
          <AllClear />
          {weekRow && <div className={HOME_CARD}>{weekRow}</div>}
        </>
      ) : (
        <TieredPunchList
          issues={rankedIssues}
          visibleIssues={visibleIssues}
          showAllIssues={showAllIssues}
          onToggleShowAll={() => setShowAllIssues((s) => !s)}
          onIssueClick={handleIssueClick}
          footer={weekRow}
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
  footer,
}: {
  issues: DailyBriefIssue[];
  visibleIssues: DailyBriefIssue[];
  showAllIssues: boolean;
  onToggleShowAll: () => void;
  onIssueClick: (issue: DailyBriefIssue) => void;
  /** The card's last row (last week's line). */
  footer?: ReactNode;
}) => {
  // One list, one style: hairlines between every row, the critical tier first. (Two lists, one with
  // rules and one without, left a single rule between the tiers that looked accidental.) The list is a
  // card; its rows run edge to edge so a row's hover fills the card's width.
  const ordered = orderBriefIssues(visibleIssues);

  return (
    <div className={cn(HOME_CARD, "overflow-hidden")}>
      {ordered.length > 0 && (
        <ul className="divide-y divide-border/60" data-testid="brief-issues">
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
          // The card's footer: a 40 px row under a rule, on the rows' inset.
          className="block w-full min-h-10 border-t border-border/60 px-4 sm:px-5 text-left text-xs text-muted-foreground hover:bg-muted/40 hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          {showAllIssues ? "Show top 5" : `See ${issues.length - 5} more`}
        </button>
      )}
      {footer}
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
          "group w-full text-left flex items-center gap-3 px-4 sm:px-5",
          "transition-colors hover:bg-muted/40 disabled:hover:bg-transparent disabled:cursor-default",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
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
          {/* A title can end in a figure ("458 balances outstanding · $2,238,066"), and a figure is never
              cut: on a phone the title wraps; from 640 px it fits one line. */}
          <p
            className={cn(
              "text-sm leading-snug break-words sm:truncate text-foreground",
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
        {joinPresent([dateLabel, company])}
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

// Fleet's view-switch pattern: a full muted track with the selected option on the page colour, so the selected
// option has a shape in the dark theme too (there the card tone and a faint track were the same 12 %).
const ModeToggle = ({ mode, onChange }: { mode: Mode; onChange: (m: Mode) => void }) => (
  <div
    role="tablist"
    aria-label="Brief timeframe"
    className="inline-flex items-center p-0.5 rounded-full border border-border bg-muted text-xs self-start sm:self-auto"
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
