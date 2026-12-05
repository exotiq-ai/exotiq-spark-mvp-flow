import { useState, useRef, useId } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { useTeam } from "@/contexts/TeamContext";
import { Upload, X, Building2, Loader2 } from "lucide-react";
import { describeError } from "@/lib/describeError";

interface CompanyLogoUploadProps {
  /** Optional label override */
  label?: string;
  /** Optional description override */
  description?: string;
  /** Compact mode for onboarding */
  compact?: boolean;
}

export const CompanyLogoUpload = ({
  label = "Company logo",
  description = "Your logo appears in the header and sidebar. Square or transparent background recommended.",
  compact = false,
}: CompanyLogoUploadProps) => {
  const { currentTeam, refreshTeam } = useTeam();
  const { toast } = useToast();
  const [isUploading, setIsUploading] = useState(false);
  const [logoUrl, setLogoUrl] = useState<string | null>(currentTeam?.logo_url ?? null);
  const inputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();

  // Sync from team context when it changes
  const effectiveLogoUrl = logoUrl ?? currentTeam?.logo_url ?? null;

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Cleared as soon as the file is read (as the profile photo does), so picking the same file again, after a
    // rejected type or size, still fires a change.
    e.target.value = "";
    if (!file || !currentTeam) return;

    const validTypes = ["image/png", "image/jpeg", "image/svg+xml", "image/webp"];
    if (!validTypes.includes(file.type)) {
      toast({ title: "Invalid file type", description: "Please upload PNG, JPG, SVG, or WebP.", variant: "destructive" });
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      toast({ title: "File too large", description: "Logo must be under 2MB.", variant: "destructive" });
      return;
    }

    setIsUploading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Not authenticated");

      const fileExt = file.name.split(".").pop();
      const fileName = `${user.id}/logo-${Date.now()}.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from("dashboard-banners")
        .upload(fileName, file, { cacheControl: "3600", upsert: true });

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage
        .from("dashboard-banners")
        .getPublicUrl(fileName);

      const { error: dbError } = await supabase
        .from("teams")
        .update({ logo_url: publicUrl })
        .eq("id", currentTeam.id);

      if (dbError) throw dbError;

      setLogoUrl(publicUrl);
      await refreshTeam();

      toast({ title: "Logo uploaded", description: "Your company logo has been updated." });
    } catch (error) {
      console.error("Logo upload error:", error);
      toast({
        title: "Couldn't upload the logo",
        description: describeError(error, "Please try again."),
        variant: "destructive",
      });
    } finally {
      setIsUploading(false);
    }
  };

  const handleRemove = async () => {
    if (!currentTeam) return;
    try {
      const { error } = await supabase
        .from("teams")
        .update({ logo_url: null })
        .eq("id", currentTeam.id);

      if (error) throw error;

      setLogoUrl(null);
      await refreshTeam();
      toast({ title: "Logo removed" });
    } catch (error) {
      console.error("Remove logo error:", error);
      toast({ title: "Couldn't remove the logo", description: describeError(error, "Please try again."), variant: "destructive" });
    }
  };

  return (
    <div className="space-y-2">
      {/* The title names the Upload / Remove group below: it was a <label> tied to no control (opus-C R13-7). */}
      {!compact && <p id={titleId} className="text-sm font-medium leading-none">{label}</p>}
      {!compact && (
        <p className="text-sm text-muted-foreground">{description}</p>
      )}
      {compact && (
        <p id={titleId} className="flex items-center gap-2 text-sm font-medium leading-none">
          <Building2 className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
          {label} <span className="text-muted-foreground font-normal">(Optional)</span>
        </p>
      )}
      <div className="flex items-center gap-4">
        <Avatar className={`${compact ? "h-12 w-12" : "h-16 w-16"} shrink-0 rounded-xl border-2 border-dashed border-muted-foreground/30`}>
          {/* In the dark theme the logo sits on the header's light plate (most logos are dark artwork on a
              transparent ground). The image shows only once a logo has loaded, so the empty preview has none. */}
          <AvatarImage src={effectiveLogoUrl || undefined} alt="" className="object-contain p-1 dark:bg-logo-plate" />
          <AvatarFallback className="rounded-xl bg-muted">
            <Building2 className={`${compact ? "h-4 w-4" : "h-6 w-6"} text-muted-foreground`} />
          </AvatarFallback>
        </Avatar>
        {/* Side by side, like the profile photo's "Change photo / Remove" pair, on one line at phone width too
            (the icon spacing was mr-2 on both, which pushed "Remove" onto a line of its own at 375 px). */}
        <div className="flex min-w-0 flex-nowrap items-center gap-2" data-testid="logo-actions" role="group" aria-labelledby={titleId}>
          <Button
            variant="outline"
            size="sm"
            type="button"
            className="gap-2 min-h-[40px] lg:min-h-0"
            onClick={() => inputRef.current?.click()}
            disabled={isUploading || !currentTeam}
          >
            {isUploading ? (
              <><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />Uploading…</>
            ) : (
              <><Upload className="h-4 w-4" aria-hidden="true" />{effectiveLogoUrl ? "Change logo" : "Upload logo"}</>
            )}
          </Button>
          {effectiveLogoUrl && (
            <Button
              variant="ghost"
              size="sm"
              type="button"
              onClick={handleRemove}
              aria-label="Remove logo"
              className="gap-1 px-2 min-h-[40px] text-destructive-text hover:text-destructive-text lg:min-h-0"
            >
              <X className="h-4 w-4" aria-hidden="true" />
              Remove
            </Button>
          )}
        </div>
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/svg+xml,image/webp"
          className="hidden"
          onChange={handleUpload}
        />
      </div>
    </div>
  );
};
