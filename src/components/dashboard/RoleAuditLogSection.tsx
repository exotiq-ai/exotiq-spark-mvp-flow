import { useState, useEffect } from "react";
import { SettingsSurface } from "@/components/dashboard/settings/SettingsSection";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/integrations/supabase/client";
import { useTeam } from "@/contexts/TeamContext";
import { Search } from "lucide-react";
import { describeError } from "@/lib/describeError";
import { formatTeamDateTime } from "@/lib/teamDateTime";
import {
  auditActionInfo,
  auditAffectedName,
  auditByline,
  auditFilterOptions,
  auditSentence,
  collapseDuplicateJoins,
  humanizeKey,
  latestWindowNote,
  matchesAuditFilter,
  type AuditTone,
} from "@/lib/teamHubLabels";

interface AuditLogEntry {
  id: string;
  user_id: string;
  changed_by: string | null;
  action: string;
  old_role: string | null;
  new_role: string | null;
  old_permissions: string[] | null;
  new_permissions: string[] | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
  /** Null when nobody is on record, or the actor's profile cannot be read. */
  changed_by_name: string | null;
  /** Null when neither a profile nor the entry's metadata names the person. */
  affected_user_name: string | null;
}

// The kind of change, as one small dot before the sentence. State tokens, so the log follows the theme.
const TONE_DOT: Record<AuditTone, string> = {
  info: "bg-primary",
  warning: "bg-warning",
  success: "bg-success",
  destructive: "bg-destructive",
  neutral: "bg-muted-foreground/40",
};

// Rows sit on the page surface, so they carry no horizontal padding: their text lines up with the tab bar.
const ROW = "";

const metaText = (metadata: Record<string, unknown> | null, key: string): string => {
  const value = metadata?.[key];
  return typeof value === "string" ? value : "";
};

// A role name inside a sentence. A span, because the lines it sits in are paragraphs (Badge is a div). The
// words are the page's text colour at 80 %: the muted grey on the muted pill was 4.4:1 at 12 px.
const RoleChip = ({ role }: { role: string }) => (
  <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-foreground/80">
    {humanizeKey(role)}
  </span>
);

const PAGE_SIZE = 25;
// The newest entries are loaded and searched in the browser; the list says so when a filter is on (see
// latestWindowNote).
const LOAD_LIMIT = 100;

export function RoleAuditLogSection() {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [actionFilter, setActionFilter] = useState<string>("all");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const { currentTeam } = useTeam();

  useEffect(() => {
    if (currentTeam?.id) {
      fetchAuditLogs();
    }
  }, [currentTeam?.id]);

  const fetchAuditLogs = async () => {
    if (!currentTeam?.id) return;
    setIsLoading(true);
    try {
      const { data: logsData, error } = await supabase
        .from("role_audit_log")
        .select("*")
        .eq("team_id", currentTeam.id)
        .order("created_at", { ascending: false })
        .limit(LOAD_LIMIT);

      if (error) throw error;

      // Fetch profile names for changed_by users
      const changedByIds = [...new Set((logsData || []).map(log => log.changed_by).filter(Boolean))];
      const userIds = [...new Set((logsData || []).map(log => log.user_id).filter(Boolean))];
      const allIds = [...new Set([...changedByIds, ...userIds])];

      let profilesMap: Record<string, string> = {};
      
      if (allIds.length > 0) {
        const { data: profiles } = await supabase
          .from("profiles")
          .select("id, full_name, email")
          .in("id", allIds);

        if (profiles) {
          profilesMap = profiles.reduce((acc, p) => {
            acc[p.id] = p.full_name || p.email;
            return acc;
          }, {} as Record<string, string>);
        }
      }

      const enrichedLogs: AuditLogEntry[] = (logsData || []).map(log => {
        const metadata = (typeof log.metadata === 'object' && log.metadata !== null && !Array.isArray(log.metadata))
          ? log.metadata as Record<string, unknown>
          : {};
        
        return {
          id: log.id,
          user_id: log.user_id,
          changed_by: log.changed_by,
          action: log.action,
          old_role: log.old_role,
          new_role: log.new_role,
          old_permissions: log.old_permissions,
          new_permissions: log.new_permissions,
          metadata,
          created_at: log.created_at,
          changed_by_name: log.changed_by ? profilesMap[log.changed_by] ?? null : null,
          // An invitation row is stored against the inviter: auditAffectedName reads the invitee from metadata.
          affected_user_name: auditAffectedName({
            action: log.action,
            profileName: log.user_id ? profilesMap[log.user_id] : undefined,
            metadata,
          }),
        };
      });

      // One join can be written twice inside the same minute; it is one event on screen.
      setLogs(collapseDuplicateJoins(enrichedLogs));
      setLoadError(null);
    } catch (error) {
      console.error("Failed to fetch audit logs:", error);
      // Shown in place of the list: a failed load must not read as "No audit log entries found".
      setLoadError(describeError(error));
    } finally {
      setIsLoading(false);
    }
  };

  const filteredLogs = logs.filter(log => {
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      [
        log.affected_user_name ?? "",
        log.changed_by_name ?? "",
        metaText(log.metadata, "invited_email"),
        metaText(log.metadata, "deleted_user_email"),
        metaText(log.metadata, "email"),
      ].some((value) => value.toLowerCase().includes(q));

    return matchesSearch && matchesAuditFilter(log.action, actionFilter);
  });

  const filterOptions = auditFilterOptions(logs.map((log) => log.action));
  const windowNote = latestWindowNote({
    loaded: logs.length,
    limit: LOAD_LIMIT,
    narrowed: searchQuery.trim() !== "" || actionFilter !== "all",
    noun: "entries",
  });
  const shownLogs = filteredLogs.slice(0, visibleCount);

  const formatPermissionChange = (oldPerms: string[] | null, newPerms: string[] | null) => {
    const added = newPerms?.filter(p => !oldPerms?.includes(p)) || [];
    const removed = oldPerms?.filter(p => !newPerms?.includes(p)) || [];
    
    return { added, removed };
  };

  if (isLoading) {
    return (
      <SettingsSurface underTabs className="divide-y divide-border">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className={`${ROW} py-3`}>
            <Skeleton className="h-10 w-full" />
          </div>
        ))}
      </SettingsSurface>
    );
  }

  return (
    <SettingsSurface underTabs className="divide-y divide-border">
      {/* Filters */}
      <div className={`${ROW} flex flex-col gap-3 py-3 sm:flex-row`}>
        <div className="relative flex-1 min-w-0">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" aria-hidden="true" />
          <Input
            aria-label="Search the audit log by person"
            placeholder="Search by person..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setVisibleCount(PAGE_SIZE);
            }}
            className="pl-9"
          />
        </div>
        <Select
          value={actionFilter}
          onValueChange={(value) => {
            setActionFilter(value);
            setVisibleCount(PAGE_SIZE);
          }}
        >
          <SelectTrigger className="w-full sm:w-[200px]" aria-label="Filter by action">
            <SelectValue placeholder="All actions" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All actions</SelectItem>
            {filterOptions.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Log entries: the list grows with the page (no inner scroll box) and pages by 25. */}
      {loadError ? (
        <div role="alert" className={`${ROW} flex flex-col items-center gap-3 py-8 text-center`}>
          <p className="text-sm">
            Couldn't load the audit log. <span className="text-muted-foreground">{loadError}</span>
          </p>
          <Button variant="outline" size="sm" onClick={fetchAuditLogs}>
            Retry
          </Button>
        </div>
      ) : filteredLogs.length === 0 ? (
        <div className={`${ROW} py-10 text-center text-sm text-muted-foreground`}>
          <p>No audit log entries found</p>
          {windowNote && <p className="mt-1">{windowNote} Older entries are not searched.</p>}
        </div>
      ) : (
        <>
          <ul className="divide-y divide-border">
            {shownLogs.map((log) => {
              const info = auditActionInfo(log.action);
              const sentence = auditSentence(log.action, log.affected_user_name);
              const permChanges = formatPermissionChange(log.old_permissions, log.new_permissions);
              const reason = metaText(log.metadata, "reason");
              const when = formatTeamDateTime(log.created_at);
              // Who did it, without the verb the sentence above already carries.
              const byline = auditByline({
                action: log.action,
                actorId: log.changed_by,
                actorName: log.changed_by_name,
                subjectId: log.user_id,
              });

              return (
                <li key={log.id} className={`${ROW} flex items-start gap-3 py-3`}>
                  <span
                    className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${TONE_DOT[info.tone]}`}
                    aria-hidden="true"
                  />

                  <div className="flex-1 min-w-0">
                    <div className="text-sm break-words">
                      {sentence.before}
                      <span className="font-medium">{sentence.name}</span>
                      {sentence.after}
                      {log.old_role && log.new_role && log.old_role !== log.new_role && (
                        <>
                          {" "}from <RoleChip role={log.old_role} /> to <RoleChip role={log.new_role} />
                        </>
                      )}
                      {!log.old_role && log.new_role && (
                        <>
                          {" "}as <RoleChip role={log.new_role} />
                        </>
                      )}
                    </div>

                    {log.action === "permissions_updated" && permChanges.added.length > 0 && (
                      <p className="text-xs text-success-text mt-1 break-words">
                        Added: {permChanges.added.map(humanizeKey).join(", ")}
                      </p>
                    )}
                    {log.action === "permissions_updated" && permChanges.removed.length > 0 && (
                      <p className="text-xs text-destructive-text mt-1 break-words">
                        Removed: {permChanges.removed.map(humanizeKey).join(", ")}
                      </p>
                    )}
                    {reason && reason !== "No reason provided" && (
                      <p className="text-xs text-muted-foreground mt-1 break-words">Reason: {reason}</p>
                    )}

                    {/* Phone: the time shares this line. Wider: it has its own column, so with no byline
                        there is no second line at all. */}
                    <p className={`text-xs text-muted-foreground mt-1 break-words${byline ? "" : " sm:hidden"}`}>
                      {byline}
                      {/* The timestamp wraps as one piece: "PM" never lands alone on a line. */}
                      <span className="tabular-nums sm:hidden">
                        {byline ? " · " : ""}
                        <span className="whitespace-nowrap">{when}</span>
                      </span>
                    </p>
                  </div>

                  <time
                    dateTime={log.created_at}
                    className="hidden shrink-0 pt-0.5 text-xs text-muted-foreground tabular-nums sm:block"
                  >
                    {when}
                  </time>
                </li>
              );
            })}
          </ul>
          {windowNote && filteredLogs.length <= shownLogs.length && (
            <p className={`${ROW} py-3 text-center text-xs text-muted-foreground`}>{windowNote}</p>
          )}
          {filteredLogs.length > shownLogs.length && (
            <div className={`${ROW} py-3 text-center`}>
              <Button
                variant="outline"
                size="sm"
                className="min-h-[40px] lg:min-h-0"
                onClick={() => setVisibleCount((n) => n + PAGE_SIZE)}
              >
                Show {Math.min(PAGE_SIZE, filteredLogs.length - shownLogs.length)} more
              </Button>
            </div>
          )}
        </>
      )}
    </SettingsSurface>
  );
}
