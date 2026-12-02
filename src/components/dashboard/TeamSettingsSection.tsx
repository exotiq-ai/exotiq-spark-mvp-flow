import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { useUserSettings } from "@/hooks/useUserSettings";
import { Link } from "react-router-dom";
import { Save, Building2, Bell, Loader2, ShieldCheck } from "lucide-react";
import { SettingSwitchRow } from "./settings/SettingSwitchRow";

interface TeamSettings {
  companyName: string;
  timezone: string;
  notifyOnNewMember: boolean;
  notifyOnRoleChange: boolean;
  requireTwoFactor: boolean;
  sessionTimeout: string;
}

const defaultSettings: TeamSettings = {
  companyName: "",
  timezone: "America/New_York",
  notifyOnNewMember: true,
  notifyOnRoleChange: true,
  requireTwoFactor: false,
  sessionTimeout: "30",
};

export const TeamSettingsSection = () => {
  const { toast } = useToast();
  const {
    settings,
    updateSetting,
    saveSettings,
    isLoading,
    isSaving
  } = useUserSettings<TeamSettings>({
    category: 'team',
    defaultSettings,
  });

  const handleSave = async () => {
    const success = await saveSettings();
    if (success) {
      toast({
        title: "Settings saved",
        description: "Team settings have been updated successfully",
      });
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-6">
        {[1, 2, 3].map((i) => (
          <Card key={i} className="p-6">
            <Skeleton className="h-6 w-48 mb-4" />
            <div className="space-y-4">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          </Card>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Company Info */}
      <Card className="p-6">
        <div className="flex items-center gap-2 mb-4">
          <Building2 className="w-5 h-5 text-muted-foreground" aria-hidden="true" />
          <h3 className="text-lg font-semibold">Company Information</h3>
        </div>
        
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="companyName">Company Name</Label>
            <Input
              id="companyName"
              placeholder="Your company name"
              value={settings.companyName}
              onChange={(e) => updateSetting('companyName', e.target.value)}
            />
          </div>
          
          <div className="space-y-2">
            <Label htmlFor="timezone">Timezone</Label>
            <Select 
              value={settings.timezone} 
              onValueChange={(value) => updateSetting('timezone', value)}
            >
              <SelectTrigger id="timezone">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="America/New_York">Eastern Time (ET)</SelectItem>
                <SelectItem value="America/Chicago">Central Time (CT)</SelectItem>
                <SelectItem value="America/Denver">Mountain Time (MT)</SelectItem>
                <SelectItem value="America/Los_Angeles">Pacific Time (PT)</SelectItem>
                <SelectItem value="Europe/London">London (GMT)</SelectItem>
                <SelectItem value="Europe/Paris">Paris (CET)</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </Card>

      {/* Notifications */}
      <Card className="p-6">
        <div className="flex items-center gap-2 mb-4">
          <Bell className="w-5 h-5 text-muted-foreground" aria-hidden="true" />
          <h3 className="text-lg font-semibold">Team Notifications</h3>
        </div>
        
        <div className="space-y-4">
          <SettingSwitchRow
            id="team-notify-new-member"
            label="New member joins"
            description="Get notified when someone joins the team"
            checked={settings.notifyOnNewMember}
            onCheckedChange={(checked) => updateSetting('notifyOnNewMember', checked)}
          />
          <SettingSwitchRow
            id="team-notify-role-change"
            label="Role changes"
            description="Get notified when roles are updated"
            checked={settings.notifyOnRoleChange}
            onCheckedChange={(checked) => updateSetting('notifyOnRoleChange', checked)}
          />
        </div>
      </Card>

      {/* Security */}
      <Card className="p-6">
        <div className="flex items-center gap-2 mb-4">
          <ShieldCheck className="w-5 h-5 text-muted-foreground" aria-hidden="true" />
          <h3 className="text-lg font-semibold">Security</h3>
        </div>
        
        <div className="space-y-4">
          <SettingSwitchRow
            id="team-require-2fa"
            label="Require two-factor authentication"
            description="All team members must use 2FA"
            checked={settings.requireTwoFactor}
            onCheckedChange={(checked) => updateSetting('requireTwoFactor', checked)}
          />
          
          <div className="space-y-2">
            <Label htmlFor="sessionTimeout">Session timeout</Label>
            {/* Read per signed-in user (useSessionHealth), so say so rather than imply a team-wide policy. */}
            <p className="text-sm text-muted-foreground">
              Signs you out after this long without activity. Applies to your own sign-in.
            </p>
            <Select 
              value={settings.sessionTimeout} 
              onValueChange={(value) => updateSetting('sessionTimeout', value)}
            >
              <SelectTrigger id="sessionTimeout" className="w-full sm:w-[200px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="15">15 minutes</SelectItem>
                <SelectItem value="30">30 minutes</SelectItem>
                <SelectItem value="60">1 hour</SelectItem>
                <SelectItem value="120">2 hours</SelectItem>
                <SelectItem value="480">8 hours</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </Card>

      {/* Pricing moved to Fleet → Pricing (next to the cars it prices) */}
      <Card className="p-6 border-dashed">
        <p className="font-medium">Pricing has moved to Fleet → Pricing</p>
        <p className="text-sm text-muted-foreground mt-1">
          The minimum rental rate, default deposit, gas / re-fuelling fee and mileage rules are now set next to the cars,
          for the whole team, in{" "}
          <Link to="/dashboard/fleet?tab=pricing" className="text-primary underline underline-offset-2">Fleet → Pricing</Link>.
        </p>
      </Card>

      <div className="flex justify-end">
        <Button onClick={handleSave} disabled={isSaving} className="w-full sm:w-auto">
          {isSaving ? (
            <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden="true" />
          ) : (
            <Save className="w-4 h-4 mr-2" aria-hidden="true" />
          )}
          {isSaving ? 'Saving...' : 'Save Settings'}
        </Button>
      </div>
    </div>
  );
};
