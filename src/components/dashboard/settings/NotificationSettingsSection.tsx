import { useState, useEffect } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { SettingSwitchRow } from "./SettingSwitchRow";
import { describeError } from "@/lib/describeError";
import { describeFunctionError } from "@/lib/functionError";
import { canSavePreferences } from "@/lib/notificationPrefsGuard";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { 
  Bell, 
  Mail, 
  MessageSquare, 
  Calendar, 
  DollarSign, 
  Slack,
  Check,
  AlertCircle,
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
      } else {
        // Create default preferences
        setPreferences(prev => ({ ...prev, user_id: user.id }));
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
      <Card>
        <CardContent className="p-6">
          <div role="alert" className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2 text-sm">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-destructive" aria-hidden="true" />
              <p>
                Couldn't load your notification preferences.{" "}
                <span className="text-muted-foreground">{loadError}</span>
              </p>
            </div>
            <Button variant="outline" size="sm" className="shrink-0 self-start" onClick={fetchPreferences}>
              Retry
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Email Notifications */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Mail className="w-5 h-5 text-muted-foreground" aria-hidden="true" />
            <CardTitle className="text-lg">Email Notifications</CardTitle>
          </div>
          <CardDescription>
            Configure when you receive email notifications
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <SettingSwitchRow
            id="email-mentions"
            label="@Mentions"
            description="Receive an email when someone mentions you in a message"
            checked={preferences.email_mentions}
            onCheckedChange={(checked) => updatePreference("email_mentions", checked)}
          />

          <Separator />

          <SettingSwitchRow
            id="email-dm"
            label="Direct Messages"
            description="Receive an email for new direct messages when offline"
            checked={preferences.email_direct_messages}
            onCheckedChange={(checked) => updatePreference("email_direct_messages", checked)}
          />

          <Separator />

          <SettingSwitchRow
            id="email-updates"
            label="Team Updates"
            description="Weekly digest of team activity and updates"
            checked={preferences.email_team_updates}
            onCheckedChange={(checked) => updatePreference("email_team_updates", checked)}
          />
        </CardContent>
      </Card>

      {/* Slack Integration */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Slack className="w-5 h-5 text-muted-foreground" aria-hidden="true" />
              <CardTitle className="text-lg">Slack Integration</CardTitle>
            </div>
            <Badge variant="outline" className={preferences.slack_enabled ? "border-success/30 bg-success/10 text-success" : "text-muted-foreground"}>
              {preferences.slack_enabled ? "Connected" : "Disabled"}
            </Badge>
          </div>
          <CardDescription>
            Send notifications to your Slack workspace
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <SettingSwitchRow
            id="slack-enabled"
            label="Enable Slack Notifications"
            description="Send notifications to your connected Slack channel"
            checked={preferences.slack_enabled}
            onCheckedChange={(checked) => updatePreference("slack_enabled", checked)}
          />

          <Separator />

          <div className="space-y-3">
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
                  className="absolute right-0 top-1/2 -translate-y-1/2 h-10 w-10 md:right-1 md:h-7 md:w-7"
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
                className="text-primary hover:underline"
              >
                Learn how →
              </a>
            </p>
          </div>

          {preferences.slack_enabled && (
            <>
              <Separator />
              
              <div className="space-y-4">
                <p className="text-sm font-medium">Notification Types</p>
                
                <div className="flex items-center justify-between gap-4">
                  <Label
                    htmlFor="slack-mentions"
                    className="flex min-h-[44px] flex-1 cursor-pointer items-center gap-2 font-normal md:min-h-0"
                  >
                    <MessageSquare className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
                    <span className="text-sm">@Mentions</span>
                  </Label>
                  <Switch
                    id="slack-mentions"
                    checked={preferences.slack_mentions}
                    onCheckedChange={(checked) => updatePreference("slack_mentions", checked)}
                  />
                </div>

                <div className="flex items-center justify-between gap-4">
                  <Label
                    htmlFor="slack-bookings"
                    className="flex min-h-[44px] flex-1 cursor-pointer items-center gap-2 font-normal md:min-h-0"
                  >
                    <Calendar className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
                    <span className="text-sm">New Bookings</span>
                  </Label>
                  <Switch
                    id="slack-bookings"
                    checked={preferences.slack_bookings}
                    onCheckedChange={(checked) => updatePreference("slack_bookings", checked)}
                  />
                </div>

                <div className="flex items-center justify-between gap-4">
                  <Label
                    htmlFor="slack-payments"
                    className="flex min-h-[44px] flex-1 cursor-pointer items-center gap-2 font-normal md:min-h-0"
                  >
                    <DollarSign className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
                    <span className="text-sm">Payments Received</span>
                  </Label>
                  <Switch
                    id="slack-payments"
                    checked={preferences.slack_payments}
                    onCheckedChange={(checked) => updatePreference("slack_payments", checked)}
                  />
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Push Notifications */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Bell className="w-5 h-5 text-muted-foreground" aria-hidden="true" />
            <CardTitle className="text-lg">In-App Notifications</CardTitle>
          </div>
          <CardDescription>
            Configure browser and in-app notification settings
          </CardDescription>
        </CardHeader>
        <CardContent>
          <SettingSwitchRow
            id="push-enabled"
            label="Enable Notifications"
            description="Show real-time notifications in the app"
            checked={preferences.push_enabled}
            onCheckedChange={(checked) => updatePreference("push_enabled", checked)}
          />
        </CardContent>
      </Card>

      {/* Save Button */}
      <div className="flex justify-end">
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
              Save Preferences
            </>
          )}
        </Button>
      </div>
    </div>
  );
};
