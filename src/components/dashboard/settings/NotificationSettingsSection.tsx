import { useState, useEffect } from "react";
import { SettingSwitchRow } from "./SettingSwitchRow";
import { SettingsActions, SettingsBlock, SettingsNotice, SettingsSection } from "./SettingsSection";
import { useReportUnsavedChanges } from "./UnsavedChangesContext";
import { describeError } from "@/lib/describeError";
import { describeFunctionError } from "@/lib/functionError";
import { canSavePreferences } from "@/lib/notificationPrefsGuard";
import { withPreference } from "@/lib/notificationPrefsSave";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Loader2, Eye, EyeOff } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";

interface NotificationPreferences {
  id?: string;
  user_id: string;
  email_mentions: boolean;
  email_direct_messages: boolean;
  email_team_updates: boolean;
  push_enabled: boolean;
  slack_webhook_url: string | null;
  slack_enabled: boolean;
  slack_mentions: boolean;
  slack_bookings: boolean;
  slack_payments: boolean;
}

export const NotificationSettingsSection = () => {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [testingSlack, setTestingSlack] = useState(false);
  const [showWebhook, setShowWebhook] = useState(false);
  const [preferences, setPreferences] = useState<NotificationPreferences>({
    user_id: user?.id || "",
    email_mentions: true,
    email_direct_messages: true,
    email_team_updates: false,
    push_enabled: true,
    slack_webhook_url: null,
    slack_enabled: false,
    slack_mentions: true,
    slack_bookings: true,
    slack_payments: false,
  });

  // Each switch is saved the moment it is flipped (with a toast), like every other switch in Settings. The
  // webhook URL is typed, so it has its own Save beside it; `webhookDraft` is what is in the field.
  const [webhookDraft, setWebhookDraft] = useState("");
  const savedWebhook = preferences.slack_webhook_url ?? "";
  const webhookUnsaved = !loading && loadError === null && webhookDraft.trim() !== savedWebhook;

  useEffect(() => {
    if (user) {
      fetchPreferences();
    }
  }, [user]);

  const fetchPreferences = async () => {
    if (!user) return;

    setLoading(true);
    try {
      const { data, error } = await supabase
        .from("notification_preferences")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle();

      if (error) throw error;

      if (data) {
        setPreferences(data as NotificationPreferences);
        setWebhookDraft((data as NotificationPreferences).slack_webhook_url ?? "");
      } else {
        // Nothing stored yet: the defaults, written on the first change.
        setPreferences({ ...preferences, user_id: user.id });
        setWebhookDraft("");
      }
      setLoadError(null);
    } catch (error) {
      console.error("Error fetching preferences:", error);
      // The form is not shown after a failed load: saving it would write the built-in defaults over
      // the stored preferences.
      setLoadError(describeError(error));
    } finally {
      setLoading(false);
    }
  };

  // Writes the whole row with one value changed. The switch moves at once; a refused write puts it back.
  // Resolves true when the change was stored.
  const savePreference = async <K extends keyof NotificationPreferences>(
    key: K,
    value: NotificationPreferences[K],
    successMessage: string,
  ): Promise<boolean> => {
    if (!user) return false;
    if (!canSavePreferences({ loading, loadFailed: loadError !== null, saving })) return false;

    const previous = preferences;
    const next = withPreference(previous, key, value, user.id);
    setPreferences(next);
    setSaving(true);
    try {
      const { error } = await supabase.from("notification_preferences").upsert(next, { onConflict: "user_id" });
      if (error) throw error;
      toast.success(successMessage);
      return true;
    } catch (error) {
      console.error("Error saving preferences:", error);
      setPreferences(previous);
      toast.error("Couldn't save your preferences", { description: describeError(error) });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const toggle = (key: Exclude<keyof NotificationPreferences, "id" | "user_id" | "slack_webhook_url">) =>
    (checked: boolean) => void savePreference(key, checked, "Notification preferences saved");

  const saveWebhook = () => savePreference("slack_webhook_url", webhookDraft.trim() || null, "Webhook URL saved");

  // Leaving with a typed, unsaved webhook URL asks first.
  useReportUnsavedChanges(webhookUnsaved, { label: "the Slack webhook URL", save: saveWebhook });

  const testSlackWebhook = async () => {
    const webhookUrl = webhookDraft.trim();
    if (!webhookUrl) {
      toast.error("Please enter a Slack webhook URL first");
      return;
    }

    setTestingSlack(true);
    try {
      const { error } = await supabase.functions.invoke("slack-notify", {
        body: {
          webhookUrl,
          message: "🎉 exotiq Slack integration test successful!",
          test: true,
        },
      });

      if (error) throw error;

      toast.success("Test message sent to Slack!");
    } catch (error) {
      console.error("Slack test failed:", error);
      toast.error("Couldn't send the test message. Check your webhook URL.", {
        description: await describeFunctionError(error, ""),
      });
    } finally {
      setTestingSlack(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" aria-label="Loading" />
      </div>
    );
  }

  if (loadError) {
    return (
      <SettingsNotice role="alert" className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm">
          Couldn't load your notification preferences.{" "}
          <span className="text-muted-foreground">{loadError}</span>
        </p>
        <Button variant="outline" size="sm" className="shrink-0 self-start" onClick={fetchPreferences}>
          Retry
        </Button>
      </SettingsNotice>
    );
  }

  return (
    <div className="space-y-8">
      {/* Email */}
      <SettingsSection title="Email notifications" description="Configure when you receive email notifications">
        <SettingSwitchRow
          id="email-mentions"
          label="@Mentions"
          description="Receive an email when someone mentions you in a message"
          checked={preferences.email_mentions}
          onCheckedChange={toggle("email_mentions")}
          disabled={saving}
        />
        <SettingSwitchRow
          id="email-dm"
          label="Direct messages"
          description="Receive an email for new direct messages when offline"
          checked={preferences.email_direct_messages}
          onCheckedChange={toggle("email_direct_messages")}
          disabled={saving}
        />
        <SettingSwitchRow
          id="email-updates"
          label="Team updates"
          description="Weekly digest of team activity and updates"
          checked={preferences.email_team_updates}
          onCheckedChange={toggle("email_team_updates")}
          disabled={saving}
        />
      </SettingsSection>

      {/* Slack */}
      {/* No "Connected" badge: the switch under the title says whether Slack is on, and it is stored the moment
          it moves. When it is on with no webhook saved, the row says where the messages are missing. */}
      <SettingsSection title="Slack integration" description="Send notifications to your Slack workspace">
        <SettingSwitchRow
          id="slack-enabled"
          label="Enable Slack notifications"
          description={
            preferences.slack_enabled && !savedWebhook
              ? "On, but no webhook URL is saved yet, so nothing is sent. Add one below."
              : "Send notifications to the Slack channel of the webhook below"
          }
          checked={preferences.slack_enabled}
          onCheckedChange={toggle("slack_enabled")}
          disabled={saving}
        />

        <SettingsBlock className="space-y-3">
          <Label htmlFor="slack-webhook">Webhook URL</Label>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Input
                id="slack-webhook"
                type={showWebhook ? "text" : "password"}
                placeholder="https://hooks.slack.com/services/..."
                value={webhookDraft}
                onChange={(e) => setWebhookDraft(e.target.value)}
                className="pr-10"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="absolute right-0 top-1/2 -translate-y-1/2 h-10 w-10 lg:right-1 lg:h-7 lg:w-7"
                onClick={() => setShowWebhook(!showWebhook)}
                aria-label={showWebhook ? "Hide webhook URL" : "Show webhook URL"}
                aria-pressed={showWebhook}
              >
                {showWebhook ? <EyeOff className="w-4 h-4" aria-hidden="true" /> : <Eye className="w-4 h-4" aria-hidden="true" />}
              </Button>
            </div>
            <Button
              variant="outline"
              onClick={testSlackWebhook}
              disabled={testingSlack || !webhookDraft.trim()}
            >
              {testingSlack ? <Loader2 className="w-4 h-4 animate-spin" aria-label="Sending test" /> : "Test"}
            </Button>
          </div>
          {/* The link's vertical padding widens its tap area on touch widths without stretching the line. */}
          <p className="text-xs text-muted-foreground">
            Create an incoming webhook in your Slack workspace settings.{" "}
            <a
              href="https://api.slack.com/messaging/webhooks"
              target="_blank"
              rel="noopener noreferrer"
              className="py-3 text-primary-text underline-offset-2 hover:underline lg:py-0"
            >
              Learn how →
            </a>
          </p>
          {/* The URL is typed, so it is the one thing on this page with a Save of its own. */}
          {webhookUnsaved && (
            <SettingsActions unsaved>
              <Button onClick={() => void saveWebhook()} disabled={saving} className="w-full sm:w-auto">
                {saving ? "Saving…" : "Save webhook URL"}
              </Button>
            </SettingsActions>
          )}
        </SettingsBlock>

        {/* What goes to Slack, once it is on */}
        {preferences.slack_enabled && (
          <>
            <h3 className="py-2.5 text-xs font-medium text-muted-foreground">Notification types</h3>
            <SettingSwitchRow
              id="slack-mentions"
              label="@Mentions"
              checked={preferences.slack_mentions}
              onCheckedChange={toggle("slack_mentions")}
              disabled={saving}
            />
            <SettingSwitchRow
              id="slack-bookings"
              label="New bookings"
              checked={preferences.slack_bookings}
              onCheckedChange={toggle("slack_bookings")}
              disabled={saving}
            />
            <SettingSwitchRow
              id="slack-payments"
              label="Payments received"
              checked={preferences.slack_payments}
              onCheckedChange={toggle("slack_payments")}
              disabled={saving}
            />
          </>
        )}
      </SettingsSection>

      {/* In-app */}
      <SettingsSection
        title="In-app notifications"
        description="Configure browser and in-app notification settings"
      >
        <SettingSwitchRow
          id="push-enabled"
          label="Enable notifications"
          description="Show real-time notifications in the app"
          checked={preferences.push_enabled}
          onCheckedChange={toggle("push_enabled")}
          disabled={saving}
        />
      </SettingsSection>

    </div>
  );
};
