import { useState, useEffect } from "react";
import { SettingSwitchRow } from "./SettingSwitchRow";
import { SettingsBlock, SettingsFormActions, SettingsSection, SettingsSurface } from "./SettingsSection";
import { describeError } from "@/lib/describeError";
import { describeFunctionError } from "@/lib/functionError";
import { canSavePreferences } from "@/lib/notificationPrefsGuard";
import { hasUnsavedChanges } from "@/lib/unsavedChanges";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { 
  Check,
  Loader2,
  Eye,
  EyeOff
} from "lucide-react";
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

  // What is stored (or the defaults, when nothing is yet). These switches look instant but are written only
  // by Save, so the page says "Unsaved changes" while the form differs from this.
  const [savedPreferences, setSavedPreferences] = useState<NotificationPreferences | null>(null);
  const unsaved = hasUnsavedChanges(savedPreferences, preferences);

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
        setSavedPreferences(data as NotificationPreferences);
      } else {
        // Create default preferences
        const defaults = { ...preferences, user_id: user.id };
        setPreferences(defaults);
        setSavedPreferences(defaults);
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

  const savePreferences = async () => {
    if (!user) return;
    if (!canSavePreferences({ loading, loadFailed: loadError !== null, saving })) return;

    setSaving(true);
    try {
      const { error } = await supabase
        .from("notification_preferences")
        .upsert({
          ...preferences,
          user_id: user.id,
        }, { onConflict: "user_id" });

      if (error) throw error;

      setSavedPreferences({ ...preferences, user_id: user.id });
      toast.success("Notification preferences saved");
    } catch (error) {
      console.error("Error saving preferences:", error);
      toast.error("Couldn't save your preferences", { description: describeError(error) });
    } finally {
      setSaving(false);
    }
  };

  const testSlackWebhook = async () => {
    if (!preferences.slack_webhook_url) {
      toast.error("Please enter a Slack webhook URL first");
      return;
    }

    setTestingSlack(true);
    try {
      const { error } = await supabase.functions.invoke("slack-notify", {
        body: {
          webhookUrl: preferences.slack_webhook_url,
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

  const updatePreference = <K extends keyof NotificationPreferences>(
    key: K,
    value: NotificationPreferences[K]
  ) => {
    setPreferences(prev => ({ ...prev, [key]: value }));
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
      <SettingsSurface
        role="alert"
        className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between"
      >
        <p className="text-sm">
          Couldn't load your notification preferences.{" "}
          <span className="text-muted-foreground">{loadError}</span>
        </p>
        <Button variant="outline" size="sm" className="shrink-0 self-start" onClick={fetchPreferences}>
          Retry
        </Button>
      </SettingsSurface>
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
          onCheckedChange={(checked) => updatePreference("email_mentions", checked)}
        />
        <SettingSwitchRow
          id="email-dm"
          label="Direct messages"
          description="Receive an email for new direct messages when offline"
          checked={preferences.email_direct_messages}
          onCheckedChange={(checked) => updatePreference("email_direct_messages", checked)}
        />
        <SettingSwitchRow
          id="email-updates"
          label="Team updates"
          description="Weekly digest of team activity and updates"
          checked={preferences.email_team_updates}
          onCheckedChange={(checked) => updatePreference("email_team_updates", checked)}
        />
      </SettingsSection>

      {/* Slack */}
      <SettingsSection
        title="Slack integration"
        description="Send notifications to your Slack workspace"
        action={
          <Badge variant={preferences.slack_enabled ? "success" : "neutral"}>
            {preferences.slack_enabled ? "Connected" : "Disabled"}
          </Badge>
        }
      >
        <SettingSwitchRow
          id="slack-enabled"
          label="Enable Slack notifications"
          description="Send notifications to your connected Slack channel"
          checked={preferences.slack_enabled}
          onCheckedChange={(checked) => updatePreference("slack_enabled", checked)}
        />

        <SettingsBlock className="space-y-3">
          <Label htmlFor="slack-webhook">Webhook URL</Label>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Input
                id="slack-webhook"
                type={showWebhook ? "text" : "password"}
                placeholder="https://hooks.slack.com/services/..."
                value={preferences.slack_webhook_url || ""}
                onChange={(e) => updatePreference("slack_webhook_url", e.target.value || null)}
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
              disabled={testingSlack || !preferences.slack_webhook_url}
            >
              {testingSlack ? <Loader2 className="w-4 h-4 animate-spin" aria-label="Sending test" /> : "Test"}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Create an incoming webhook in your Slack workspace settings.{" "}
            <a
              href="https://api.slack.com/messaging/webhooks"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[40px] items-center text-primary-text hover:underline lg:min-h-0"
            >
              Learn how →
            </a>
          </p>
        </SettingsBlock>

        {/* What goes to Slack, once it is on */}
        {preferences.slack_enabled && (
          <>
            <h3 className="px-4 py-2.5 text-xs font-medium text-muted-foreground sm:px-5">Notification types</h3>
            <SettingSwitchRow
              id="slack-mentions"
              label="@Mentions"
              checked={preferences.slack_mentions}
              onCheckedChange={(checked) => updatePreference("slack_mentions", checked)}
            />
            <SettingSwitchRow
              id="slack-bookings"
              label="New bookings"
              checked={preferences.slack_bookings}
              onCheckedChange={(checked) => updatePreference("slack_bookings", checked)}
            />
            <SettingSwitchRow
              id="slack-payments"
              label="Payments received"
              checked={preferences.slack_payments}
              onCheckedChange={(checked) => updatePreference("slack_payments", checked)}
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
          onCheckedChange={(checked) => updatePreference("push_enabled", checked)}
        />
      </SettingsSection>

      {/* Save: the last block of a surface, at the right, as in every Settings form. */}
      <SettingsFormActions unsaved={unsaved}>
        <Button
          onClick={savePreferences}
          disabled={!canSavePreferences({ loading, loadFailed: loadError !== null, saving })}
          className="w-full sm:w-auto"
        >
          {saving ? (
            <>
              <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden="true" />
              Saving...
            </>
          ) : (
            <>
              <Check className="w-4 h-4 mr-2" aria-hidden="true" />
              Save preferences
            </>
          )}
        </Button>
      </SettingsFormActions>
    </div>
  );
};
