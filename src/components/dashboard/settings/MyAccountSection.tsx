import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AvatarUpload } from "./AvatarUpload";
import { 
  User, 
  Building, 
  Save,
  Lock,
  LogOut,
  RotateCcw,
  Building2,
  Sparkles,
  Timer
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/AuthContext";
import { useTeam } from "@/contexts/TeamContext";
import { useUserRole } from "@/hooks/useUserRole";
import { useUserSettings } from "@/hooks/useUserSettings";
import { supabase } from "@/integrations/supabase/client";
import { CompanyLogoUpload } from "@/components/shared/CompanyLogoUpload";
import { cn } from "@/lib/utils";
import { describeError } from "@/lib/describeError";
import { accountBusinessName } from "@/lib/accountBusinessName";
import {
  DEFAULT_SESSION_TIMEOUT_MINUTES,
  SESSION_TIMEOUT_CATEGORY,
  sessionTimeoutMinutes,
  sessionTimeoutOptions,
  withSessionTimeout,
} from "@/lib/sessionTimeoutSetting";

interface Profile {
  full_name: string | null;
  phone: string | null;
  avatar_url: string | null;
  handle: string | null;
  handle_changed_at: string | null;
}

// The row useSessionHealth reads. Only the timeout is edited here; whatever else that row holds is kept on save.
interface SessionSettings {
  sessionTimeout: string;
}
const defaultSessionSettings: SessionSettings = { sessionTimeout: String(DEFAULT_SESSION_TIMEOUT_MINUTES) };

export const MyAccountSection = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { user, signOut } = useAuth();
  const { currentTeam } = useTeam();
  const { role } = useUserRole();
  // The business name is the team's, edited only in Settings → Business; here it is shown, not typed.
  const business = accountBusinessName({ role, teamName: currentTeam?.name });
  const {
    settings: sessionSettings,
    saveSettings: saveSessionSettings,
    isLoading: sessionSettingsLoading,
    isSaving: sessionSettingsSaving,
  } = useUserSettings<SessionSettings>({
    category: SESSION_TIMEOUT_CATEGORY,
    defaultSettings: defaultSessionSettings,
  });
  const sessionMinutes = sessionTimeoutMinutes(sessionSettings.sessionTimeout);
  const [isLoading, setIsLoading] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [formData, setFormData] = useState({
    fullName: "",
    email: user?.email || "",
    phone: "",
    handle: ""
  });
  const [handleAvailable, setHandleAvailable] = useState<null | boolean>(null);
  const [handleError, setHandleError] = useState<string | null>(null);
  const [passwordData, setPasswordData] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: ""
  });

  // Fetch profile data
  useEffect(() => {
    const fetchProfile = async () => {
      if (!user?.id) return;
      
      const { data } = await supabase
        .from('profiles')
        .select('full_name, phone, avatar_url, handle, handle_changed_at')
        .eq('id', user.id)
        .single();

      if (data) {
        setProfile(data as Profile);
        setFormData({
          fullName: data.full_name || "",
          email: user.email || "",
          phone: data.phone || "",
          handle: data.handle || ""
        });
      }
    };

    fetchProfile();
  }, [user]);

  // Live handle availability check (debounced)
  useEffect(() => {
    const h = formData.handle.trim().toLowerCase();
    setHandleError(null);
    setHandleAvailable(null);
    if (!h || h === (profile?.handle || "")) return;
    if (!/^[a-z0-9][a-z0-9_.]{1,23}$/.test(h)) {
      setHandleError("2–24 chars, letters/numbers/underscore/dot, starts with letter or number");
      return;
    }
    const t = setTimeout(async () => {
      const { data } = await supabase
        .from('profiles')
        .select('id')
        .eq('handle', h)
        .maybeSingle();
      setHandleAvailable(!data || data.id === user?.id);
    }, 350);
    return () => clearTimeout(t);
  }, [formData.handle, profile?.handle, user?.id]);

  const handleSaveProfile = async () => {
    setIsLoading(true);
    try {
      const newHandle = formData.handle.trim().toLowerCase();
      const updates: Record<string, unknown> = {
        full_name: formData.fullName,
        phone: formData.phone,
        updated_at: new Date().toISOString(),
      };
      // Only attempt handle update if changed AND valid
      if (newHandle && newHandle !== (profile?.handle || "")) {
        if (handleError || handleAvailable === false) {
          toast({
            title: "Handle unavailable",
            description: handleError || "That handle is already taken.",
            variant: "destructive",
          });
          setIsLoading(false);
          return;
        }
        updates.handle = newHandle;
      }
      const { error } = await supabase
        .from('profiles')
        .update(updates)
        .eq('id', user?.id);

      if (error) throw error;

      toast({
        title: "Profile Updated",
        description: "Your account information has been saved."
      });
    } catch (error: unknown) {
      toast({
        title: "Couldn't save your profile",
        description: describeError(error, "Failed to update profile. Please try again."),
        variant: "destructive"
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handlePasswordChange = async () => {
    if (passwordData.newPassword !== passwordData.confirmPassword) {
      toast({
        title: "Password Mismatch",
        description: "New passwords do not match.",
        variant: "destructive"
      });
      return;
    }

    if (passwordData.newPassword.length < 8) {
      toast({
        title: "Weak Password",
        description: "Password must be at least 8 characters.",
        variant: "destructive"
      });
      return;
    }

    setIsLoading(true);
    try {
      const { error } = await supabase.auth.updateUser({
        password: passwordData.newPassword
      });

      if (error) throw error;

      toast({
        title: "Password Updated",
        description: "Your password has been changed successfully."
      });
      setPasswordData({ currentPassword: "", newPassword: "", confirmPassword: "" });
    } catch (error) {
      toast({
        title: "Couldn't update your password",
        description: describeError(error, "Failed to update password. Please try again."),
        variant: "destructive"
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleSessionTimeoutChange = async (minutes: string) => {
    const saved = await saveSessionSettings(withSessionTimeout(sessionSettings, minutes));
    // A failed save is reported by the settings hook itself.
    if (saved) {
      toast({
        title: "Session timeout saved",
        description: "It applies from the next time you open the app.",
      });
    }
  };

  const handleSignOut = async () => {
    await signOut();
  };

  const initials = formData.fullName
    ? formData.fullName.split(' ').map(n => n[0]).join('').toUpperCase()
    : 'U';

  return (
    <div className="space-y-6">
      {/* Profile Card */}
      <Card className="card-premium p-6">
        <div className="flex items-center space-x-3 mb-6">
          <User className="w-5 h-5 text-muted-foreground" aria-hidden="true" />
          <h3 className="text-lg font-semibold">Profile Information</h3>
        </div>

        <div className="flex flex-col md:flex-row gap-8">
          {/* Avatar Section */}
          <div className="flex flex-col items-center space-y-4 md:self-start">
            <AvatarUpload
              currentAvatarUrl={profile?.avatar_url || null}
              displayName={formData.fullName || 'User'}
              onAvatarChange={(url) => setProfile(prev => prev ? { ...prev, avatar_url: url } : null)}
            />
          </div>

          {/* Form Section */}
          <div className="flex-1 grid gap-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="account-full-name">Full Name</Label>
                <Input
                  id="account-full-name"
                  autoComplete="name"
                  value={formData.fullName}
                  onChange={(e) => setFormData(prev => ({ ...prev, fullName: e.target.value }))}
                  placeholder="John Doe"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="account-handle">Handle</Label>
                <div className="relative">
                  <span aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm pointer-events-none">@</span>
                  <Input
                    id="account-handle"
                    aria-describedby="account-handle-hint"
                    value={formData.handle}
                    onChange={(e) =>
                      setFormData(prev => ({ ...prev, handle: e.target.value.toLowerCase() }))
                    }
                    placeholder="yourhandle"
                    className="pl-7"
                    maxLength={24}
                  />
                </div>
                <p id="account-handle-hint" aria-live="polite" className={cn(
                  "text-xs",
                  handleError ? "text-destructive" :
                    handleAvailable === true ? "text-success" :
                    handleAvailable === false ? "text-destructive" :
                    "text-muted-foreground"
                )}>
                  {handleError
                    ? handleError
                    : handleAvailable === true
                      ? "Available"
                      : handleAvailable === false
                        ? "Already taken"
                        : "Teammates use this to @mention you. Can be changed once every 30 days."}
                </p>
              </div>


              <div className="space-y-2">
                <Label htmlFor="account-email">Email Address</Label>
                <Input
                  id="account-email"
                  aria-describedby="account-email-hint"
                  value={formData.email}
                  disabled
                  className="bg-muted/50"
                />
                <p id="account-email-hint" className="text-xs text-muted-foreground">Email cannot be changed</p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="account-phone">Phone Number</Label>
                <Input
                  id="account-phone"
                  type="tel"
                  autoComplete="tel"
                  value={formData.phone}
                  onChange={(e) => setFormData(prev => ({ ...prev, phone: e.target.value }))}
                  placeholder="+1 (555) 000-0000"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="account-business-name">Business name</Label>
                <Input
                  id="account-business-name"
                  aria-describedby={business.changePath ? "account-business-name-hint" : undefined}
                  value={business.name ?? "Not set yet"}
                  disabled
                  className="bg-muted/50"
                />
                {business.changePath && (
                  <p id="account-business-name-hint" className="text-xs text-muted-foreground">
                    <Link to={business.changePath} className="text-primary underline underline-offset-2">
                      Change in Settings → Business
                    </Link>
                  </p>
                )}
              </div>
            </div>

            <div className="flex justify-end">
              <Button onClick={handleSaveProfile} disabled={isLoading} className="btn-premium w-full sm:w-auto">
                <Save className="w-4 h-4 mr-2" aria-hidden="true" />
                Save Changes
              </Button>
            </div>
          </div>
        </div>
      </Card>

      {/* Company Branding */}
      <Card className="card-premium p-6">
        <div className="flex items-center space-x-3 mb-6">
          <Building className="w-5 h-5 text-muted-foreground" aria-hidden="true" />
          <h3 className="text-lg font-semibold">Company Branding</h3>
        </div>
        <CompanyLogoUpload />
      </Card>

      {/* Password Section */}
      <Card className="card-premium p-6">
        <div className="flex items-center space-x-3 mb-6">
          <Lock className="w-5 h-5 text-muted-foreground" aria-hidden="true" />
          <h3 className="text-lg font-semibold">Change Password</h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-2">
            <Label htmlFor="account-current-password">Current Password</Label>
            <Input
              id="account-current-password"
              autoComplete="current-password"
              type="password"
              value={passwordData.currentPassword}
              onChange={(e) => setPasswordData(prev => ({ ...prev, currentPassword: e.target.value }))}
              placeholder="••••••••"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="account-new-password">New Password</Label>
            <Input
              id="account-new-password"
              autoComplete="new-password"
              type="password"
              value={passwordData.newPassword}
              onChange={(e) => setPasswordData(prev => ({ ...prev, newPassword: e.target.value }))}
              placeholder="••••••••"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="account-confirm-password">Confirm New Password</Label>
            <Input
              id="account-confirm-password"
              autoComplete="new-password"
              type="password"
              value={passwordData.confirmPassword}
              onChange={(e) => setPasswordData(prev => ({ ...prev, confirmPassword: e.target.value }))}
              placeholder="••••••••"
            />
          </div>
        </div>

        <div className="flex justify-end mt-4">
          <Button 
            onClick={handlePasswordChange} 
            disabled={isLoading || !passwordData.newPassword}
            variant="outline"
          >
            <Lock className="w-4 h-4 mr-2" aria-hidden="true" />
            Update Password
          </Button>
        </div>
      </Card>

      {/* Session timeout: read per signed-in person (useSessionHealth), so it is set here, not for the team. */}
      <Card className="card-premium p-6">
        <div className="flex items-center space-x-3 mb-6">
          <Timer className="w-5 h-5 text-muted-foreground" aria-hidden="true" />
          <h3 className="text-lg font-semibold">Session timeout</h3>
        </div>

        <div className="space-y-2">
          {/* The card title is the visible name; the label gives the control the same name for a screen reader. */}
          <Label htmlFor="account-session-timeout" className="sr-only">Session timeout</Label>
          <p id="account-session-timeout-hint" className="text-sm text-muted-foreground">
            Signs you out after this long without activity. Applies to your own sign-in, not to the rest of your team.
          </p>
          <Select
            value={String(sessionMinutes)}
            onValueChange={handleSessionTimeoutChange}
            disabled={sessionSettingsLoading || sessionSettingsSaving}
          >
            <SelectTrigger
              id="account-session-timeout"
              aria-describedby="account-session-timeout-hint"
              className="w-full sm:w-[200px]"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {sessionTimeoutOptions(sessionMinutes).map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </Card>

      {/* Setup & Tour Section */}
      <Card className="card-premium p-6">
        <div className="flex items-center space-x-3 mb-6">
          <Sparkles className="w-5 h-5 text-muted-foreground" aria-hidden="true" />
          <h3 className="text-lg font-semibold">Setup & Tour</h3>
        </div>

        <div className="space-y-4">
          {/* Edit Company Setup */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h4 className="font-medium">Company Setup</h4>
              <p className="text-sm text-muted-foreground">
                Update business info, locations, and fleet details
              </p>
            </div>
            <Button 
              variant="outline" 
              onClick={() => navigate('/onboarding?edit=true')}
            >
              <Building2 className="w-4 h-4 mr-2" aria-hidden="true" />
              Edit Setup
            </Button>
          </div>

          <Separator />

          {/* Restart Tour */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h4 className="font-medium">Dashboard Tour</h4>
              <p className="text-sm text-muted-foreground">
                Take a 2-minute tour of all key features
              </p>
            </div>
            <Button 
              variant="outline" 
              onClick={async () => {
                // Reset tour_completed in database
                if (user?.id) {
                  await supabase
                    .from('profiles')
                    .update({ tour_completed: false })
                    .eq('id', user.id);
                }
                toast({
                  title: "Tour Restarting",
                  description: "Starting the demo tour now...",
                });
                navigate('/dashboard');
                setTimeout(() => window.dispatchEvent(new Event('start-demo-tour')), 500);
              }}
            >
              <RotateCcw className="w-4 h-4 mr-2" aria-hidden="true" />
              Restart Tour
            </Button>
          </div>
        </div>
      </Card>

      {/* Sign Out */}
      <Card className="card-premium p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h3 className="font-semibold">Sign Out</h3>
            <p className="text-sm text-muted-foreground">
              Sign out of your account on this device
            </p>
          </div>
          <Button variant="destructive" onClick={handleSignOut}>
            <LogOut className="w-4 h-4 mr-2" aria-hidden="true" />
            Sign Out
          </Button>
        </div>
      </Card>
    </div>
  );
};
