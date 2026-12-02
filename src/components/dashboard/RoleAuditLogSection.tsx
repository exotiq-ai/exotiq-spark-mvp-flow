import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/integrations/supabase/client";
import { useTeam } from "@/contexts/TeamContext";
import { format } from "date-fns";
import { History, Search, UserPlus, UserMinus, UserCheck, Shield, Mail } from "lucide-react";
import { describeError } from "@/lib/describeError";
import {
  auditActionInfo,
  auditAffectedName,
  auditFilterOptions,
  auditSentence,
  humanizeKey,
  matchesAuditFilter,
  type AuditIcon,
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
  changed_by_name?: string;
  /** Null when neither a profile nor the entry's metadata names the person. */
  affected_user_name: string | null;
}

// State tokens, not palette literals, so the log follows the theme.
const TONE_CLASS: Record<AuditTone, string> = {
  info: "bg-primary/10 text-primary border-primary/20",
  warning: "bg-warning/10 text-warning-tinted border-warning/30",
  success: "bg-success/10 text-success border-success/20",
  destructive: "bg-destructive/10 text-destructive border-destructive/20",
  neutral: "bg-muted text-muted-foreground border-border",
};

const ICONS: Record<AuditIcon, React.ComponentType<{ className?: string }>> = {
  shield: Shield,
  "user-plus": UserPlus,
  "user-minus": UserMinus,
  "user-check": UserCheck,
  mail: Mail,
};

const metaText = (metadata: Record<string, unknown> | null, key: string): string => {
  const value = metadata?.[key];
  return typeof value === "string" ? value : "";
};

// A role name inside a sentence. A span, because the lines it sits in are paragraphs (Badge is a div).
const RoleChip = ({ role }: { role: string }) => (
  <span className="inline-flex items-center rounded-full border border-border px-2 py-0.5 text-xs font-semibold">
    {humanizeKey(role)}
  </span>
);

const PAGE_SIZE = 25;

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
        .limit(100);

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
          changed_by_name: log.changed_by ? profilesMap[log.changed_by] || "Unknown" : "System",
          affected_user_name: auditAffectedName({
            profileName: log.user_id ? profilesMap[log.user_id] : undefined,
            metadata,
          }),
        };
      });

      setLogs(enrichedLogs);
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
  const shownLogs = filteredLogs.slice(0, visibleCount);

  const formatPermissionChange = (oldPerms: string[] | null, newPerms: string[] | null) => {
    const added = newPerms?.filter(p => !oldPerms?.includes(p)) || [];
    const removed = oldPerms?.filter(p => !newPerms?.includes(p)) || [];
    
    return { added, removed };
  };

  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <History className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
            Audit Log
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-16 w-full" />
            ))}
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <History className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
          Audit Log
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Filters */}
        <div className="flex flex-col gap-3 sm:flex-row">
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

        {/* Log Entries: the list grows with the page (no inner scroll box) and pages by 25. */}
        {loadError ? (
          <div role="alert" className="flex flex-col items-center gap-3 py-8 text-center">
            <p className="text-sm">
              Couldn't load the audit log. <span className="text-muted-foreground">{loadError}</span>
            </p>
            <Button variant="outline" size="sm" onClick={fetchAuditLogs}>
              Retry
            </Button>
          </div>
        ) : filteredLogs.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground">
            <History className="h-8 w-8 mx-auto mb-2 opacity-50" aria-hidden="true" />
            <p>No audit log entries found</p>
          </div>
        ) : (
          <>
            <ul className="space-y-2">
              {shownLogs.map((log) => {
                const info = auditActionInfo(log.action);
                const Icon = ICONS[info.icon];
                const tone = TONE_CLASS[info.tone];
                const sentence = auditSentence(log.action, log.affected_user_name);
                const permChanges = formatPermissionChange(log.old_permissions, log.new_permissions);
                const reason = metaText(log.metadata, "reason");

                return (
                  <li key={log.id} className="flex items-start gap-3 p-3 rounded-lg border bg-card">
                    {/* Action Icon */}
                    <div className={`p-2 rounded-full shrink-0 ${tone}`}>
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    </div>

                    {/* Content */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-x-2 gap-y-1 flex-wrap">
                        <Badge variant="outline" className={`max-w-full whitespace-normal break-words ${tone}`}>
                          {info.label}
                        </Badge>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {format(new Date(log.created_at), "MMM d, yyyy 'at' h:mm a")}
                        </span>
                      </div>

                      <div className="mt-1 text-sm break-words">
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
                        <p className="text-xs text-success mt-1 break-words">
                          Added: {permChanges.added.map(humanizeKey).join(", ")}
                        </p>
                      )}
                      {log.action === "permissions_updated" && permChanges.removed.length > 0 && (
                        <p className="text-xs text-destructive mt-1 break-words">
                          Removed: {permChanges.removed.map(humanizeKey).join(", ")}
                        </p>
                      )}
                      {reason && reason !== "No reason provided" && (
                        <p className="text-xs text-muted-foreground mt-1 break-words">Reason: {reason}</p>
                      )}

                      <p className="text-xs text-muted-foreground mt-1">by {log.changed_by_name}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
            {filteredLogs.length > shownLogs.length && (
              <div className="text-center">
                <Button
                  variant="outline"
                  size="sm"
                  className="min-h-[40px] md:min-h-0"
                  onClick={() => setVisibleCount((n) => n + PAGE_SIZE)}
                >
                  Show {Math.min(PAGE_SIZE, filteredLogs.length - shownLogs.length)} more
                </Button>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
