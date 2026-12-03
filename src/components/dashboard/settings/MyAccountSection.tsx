import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  SettingsActions,
  SettingsBlock,
  SettingsRow,
  SettingsSection,
  UnsavedAnnouncer,
} from "./SettingsSection";
import { onSubmitKey } from "@/lib/submitOnEnter";
import { GuardedLink } from "./GuardedLink";
import { useReportUnsavedChanges } from "./UnsavedChangesContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AvatarUpload } from "./AvatarUpload";
import { Save, LogOut } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/AuthContext";
import { useTeam } from "@/contexts/TeamContext";
import { useUserRole } from "@/hooks/useUserRole";
import { useUserSettings } from "@/hooks/useUserSettings";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { describeError } from "@/lib/describeError";
import { accountBusinessName } from "@/lib/accountBusinessName";
import { hasUnsavedChanges } from "@/lib/unsavedChanges";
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
  // What the profile held when it was loaded or last saved: the form says "Unsaved changes" when it differs.
  const [savedForm, setSavedForm] = useState<{ fullName: string; phone: string; handle: string } | null>(null);
  const profileUnsaved = hasUnsavedChanges(savedForm, {
    fullName: formData.fullName,
    phone: formData.phone,
    handle: formData.handle.trim().toLowerCase(),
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
        setSavedForm({ fullName: data.full_name || "", phone: data.phone || "", handle: data.handle || "" });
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

  // Resolves true when the profile was saved (the leave question waits on it).
  const handleSaveProfile = async (): Promise<boolean> => {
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
          return false;
        }
        updates.handle = newHandle;
      }
      const { error } = await supabase
        .from('profiles')
        .update(updates)
        .eq('id', user?.id);

      if (error) throw error;

      setSavedForm({ fullName: formData.fullName, phone: formData.phone, handle: newHandle });
      if (updates.handle) setProfile((prev) => (prev ? { ...prev, handle: newHandle } : prev));
      toast({
        title: "Profile updated",
        description: "Your account information has been saved."
      });
      return true;
    } catch (error: unknown) {
      toast({
        title: "Couldn't save your profile",
        description: describeError(error, "Failed to update profile. Please try again."),
        variant: "destructive"
      });
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  // Switching section or leaving with an unsaved profile asks first; a way out that cannot ask keeps the edits
  // as a draft for this tab, put back on return.
  type ProfileDraft = { fullName: string; phone: string; handle: string };
  useReportUnsavedChanges<ProfileDraft>(profileUnsaved, {
    label: "your profile",
    save: handleSaveProfile,
    draft: {
      key: user?.id ? `profile:${user.id}` : null,
      value: { fullName: formData.fullName, phone: formData.phone, handle: formData.handle },
      ready: savedForm !== null,
      restore: (draft) => setFormData((prev) => ({ ...prev, ...draft })),
      differs: (draft) => hasUnsavedChanges(savedForm, { ...draft, handle: draft.handle.trim().toLowerCase() }),
    },
  });

  const discardProfile = () => {
    if (!savedForm) return;
    setFormData((prev) => ({ ...prev, ...savedForm }));
  };

  // The password block has its action only once something is typed in it: no dead second footer.
  const passwordStarted = Boolean(
    passwordData.currentPassword || passwordData.newPassword || passwordData.confirmPassword,
  );

  const handlePasswordChange = async () => {
    if (passwordData.newPassword !== passwordData.confirmPassword) {
      toast({
        title: "Passwords don't match",
        description: "Type the same new password in both fields.",
        variant: "destructive"
      });
      return;
    }

    if (passwordData.newPassword.length < 8) {
      toast({
        title: "Password too short",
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
        title: "Password updated",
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
    <div className="space-y-8">
      {/* Profile */}
      <SettingsSection title="Profile information">
        {/* The photo and its buttons are one line above the fields, at every width: beside the fields it was a
            column of its own that left empty space under it at desktop width and squeezed the inputs on a tablet.
            The fields pair up so each row's hints line up: name and phone, handle and email (each with a hint),
            then the business name across the row. */}
        <SettingsBlock
          className="flex flex-col gap-6"
          onKeyDown={onSubmitKey(() => {
            if (profileUnsaved && !isLoading) void handleSaveProfile();
          })}
        >
          <AvatarUpload
            layout="row"
            currentAvatarUrl={profile?.avatar_url || null}
            displayName={formData.fullName || 'User'}
            onAvatarChange={(url) => setProfile(prev => prev ? { ...prev, avatar_url: url } : null)}
          />

          {/* Form Section */}
          <div className="flex-1 min-w-0">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="account-full-name">Full name</Label>
                <Input
                  id="account-full-name"
                  autoComplete="name"
                  value={formData.fullName}
                  onChange={(e) => setFormData(prev => ({ ...prev, fullName: e.target.value }))}
                  placeholder="John Doe"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="account-phone">Phone number</Label>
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
                  handleError ? "text-destructive-text" :
                    handleAvailable === true ? "text-success-text" :
                    handleAvailable === false ? "text-destructive-text" :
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
                <Label htmlFor="account-email">Email address</Label>
                <Input
                  id="account-email"
                  aria-describedby="account-email-hint"
                  value={formData.email}
                  disabled
                  className="bg-muted/50"
                />
                <p id="account-email-hint" className="text-xs text-muted-foreground">Email cannot be changed</p>
              </div>

              <div className="space-y-2 sm:col-span-2">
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
                    <GuardedLink
                      to={business.changePath}
                      className="link-hit text-primary-text underline underline-offset-2"
                    >
                      Change in Settings → Business
                    </GuardedLink>
                  </p>
                )}
              </div>
            </div>
          </div>
        </SettingsBlock>
        {/* Save: the last block of the surface, as in every Settings form, and only while something differs
            from what is stored (a filled Save that does nothing was the loudest thing on the page). */}
        <UnsavedAnnouncer unsaved={profileUnsaved} />
        {profileUnsaved && (
          <SettingsBlock className="py-4">
            <SettingsActions className="sm:justify-between">
              <p className="text-sm text-muted-foreground" aria-hidden="true">
                Unsaved changes
              </p>
              <div className="flex flex-col gap-2 sm:flex-row sm:gap-3">
                <Button variant="outline" onClick={discardProfile} disabled={isLoading} className="w-full sm:w-auto">
                  Discard
                </Button>
                <Button onClick={handleSaveProfile} disabled={isLoading} className="w-full sm:w-auto">
                  <Save className="w-4 h-4 mr-2" aria-hidden="true" />
                  Save changes
                </Button>
              </div>
            </SettingsActions>
          </SettingsBlock>
        )}
      </SettingsSection>

      {/* The company logo is the team's, not the person's: it is set in Settings → Business. */}

      {/* Password */}
      <SettingsSection title="Change password">
        <SettingsBlock>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-2">
            <Label htmlFor="account-current-password">Current password</Label>
            <Input
              id="account-current-password"
              autoComplete="current-password"
              type="password"
              value={passwordData.currentPassword}
              onChange={(e) => setPasswordData(prev => ({ ...prev, currentPassword: e.target.value }))}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="account-new-password">New password</Label>
            <Input
              id="account-new-password"
              autoComplete="new-password"
              type="password"
              value={passwordData.newPassword}
              onChange={(e) => setPasswordData(prev => ({ ...prev, newPassword: e.target.value }))}
              // A real hint, not bullets: bullets in an empty field read as a stored password.
              placeholder="At least 8 characters"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="account-confirm-password">Confirm new password</Label>
            <Input
              id="account-confirm-password"
              autoComplete="new-password"
              type="password"
              value={passwordData.confirmPassword}
              onChange={(e) => setPasswordData(prev => ({ ...prev, confirmPassword: e.target.value }))}
            />
          </div>
        </div>
        </SettingsBlock>
        {passwordStarted && (
          <SettingsBlock className="py-4">
            <SettingsActions>
              <Button
                onClick={handlePasswordChange}
                disabled={isLoading || !passwordData.newPassword}
                variant="outline"
                className="w-full sm:w-auto"
              >
                Update password
              </Button>
            </SettingsActions>
          </SettingsBlock>
        )}
      </SettingsSection>

      {/* Session timeout is read per signed-in person (useSessionHealth), so it is set here, not for the team.
          Signing out sits with it: both are about this sign-in. */}
      <SettingsSection title="This sign-in">
        <SettingsRow
          label="Session timeout"
          htmlFor="account-session-timeout"
          descriptionId="account-session-timeout-hint"
          description="Signs you out after this long without activity. Applies to your own sign-in, not to the rest of your team."
        >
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
        </SettingsRow>

        <SettingsRow label="Sign out" description="Sign out of your account on this device">
          <Button
            variant="outline"
            className="w-full text-destructive-text hover:text-destructive-text sm:w-auto"
            onClick={handleSignOut}
          >
            <LogOut className="w-4 h-4 mr-2" aria-hidden="true" />
            Sign out
          </Button>
        </SettingsRow>
      </SettingsSection>

      {/* Setup & tour */}
      <SettingsSection title="Setup & tour">
        {/* Owners and admins only: the wizard writes the phone, website and locations. In edit mode it shows the
            business name and address read-only, with a link to Business, and leaves region and tax alone. */}
        {business.changePath && (
          <SettingsRow
            label="Company setup"
            description="Update your phone, website and locations"
          >
            <Button
              variant="outline"
              className="w-full sm:w-auto"
              onClick={() => navigate('/onboarding?edit=true')}
            >
              Edit setup
            </Button>
          </SettingsRow>
        )}

        <SettingsRow label="Dashboard tour" description="Take a 2-minute tour of all key features">
          <Button
            variant="outline"
            className="w-full sm:w-auto"
            onClick={async () => {
              // Reset tour_completed in database
              if (user?.id) {
                await supabase
                  .from('profiles')
                  .update({ tour_completed: false })
                  .eq('id', user.id);
              }
              toast({
                title: "Tour restarting",
                description: "Starting the demo tour now...",
              });
              navigate('/dashboard');
              setTimeout(() => window.dispatchEvent(new Event('start-demo-tour')), 500);
            }}
          >
            Restart tour
          </Button>
        </SettingsRow>
      </SettingsSection>
    </div>
  );
};
