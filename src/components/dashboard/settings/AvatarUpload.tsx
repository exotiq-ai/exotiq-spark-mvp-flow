import { useState, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Camera, Loader2, X } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { describeError } from "@/lib/describeError";
import { profileQueryKey } from "@/hooks/useProfile";

const AVATAR_BUCKET = "user-avatars";

/** The storage path of a photo this app stored for this person ("<user id>/<file>"); null for any other address. */
const ownAvatarPath = (url: string | null, userId: string): string | null => {
  if (!url) return null;
  const marker = `/${AVATAR_BUCKET}/`;
  const at = url.indexOf(marker);
  if (at < 0) return null;
  const path = decodeURIComponent(url.slice(at + marker.length).split(/[?#]/)[0]);
  return path.startsWith(`${userId}/`) ? path : null;
};

/** Best effort: a file left behind is not the operator's problem, so a failed removal is not reported. */
const removeQuietly = async (path: string | null) => {
  if (!path) return;
  try {
    await supabase.storage.from(AVATAR_BUCKET).remove([path]);
  } catch {
    // ignore
  }
};

interface AvatarUploadProps {
  currentAvatarUrl: string | null;
  displayName: string;
  onAvatarChange: (url: string | null) => void;
  /** "stack" (default): photo above its buttons. "row": photo and buttons on one line. */
  layout?: "stack" | "row";
}

export const AvatarUpload = ({ currentAvatarUrl, displayName, onAvatarChange, layout = "stack" }: AvatarUploadProps) => {
  const { toast } = useToast();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [isUploading, setIsUploading] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  // The picked file is kept here, not read back from the input: the input is cleared as soon as a file is
  // read, so picking the same file again (after Cancel, or after a rejected file) still fires a change.
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const initials = displayName.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    // Validate file type
    if (!file.type.startsWith('image/')) {
      toast({
        title: "Invalid file type",
        description: "Please select an image file (JPG, PNG, GIF, etc.)",
        variant: "destructive"
      });
      return;
    }

    // Validate file size (max 5MB)
    if (file.size > 5 * 1024 * 1024) {
      toast({
        title: "File too large",
        description: "Please select an image smaller than 5MB",
        variant: "destructive"
      });
      return;
    }

    setPendingFile(file);
    // Create preview
    const reader = new FileReader();
    reader.onload = (e) => {
      setPreviewUrl(e.target?.result as string);
      setDialogOpen(true);
    };
    reader.readAsDataURL(file);
  };

  const handleUpload = async () => {
    const file = pendingFile;
    if (!user?.id || !file) return;

    setIsUploading(true);
    try {
      const fileExt = file.name.split('.').pop();
      // A new name for every photo (as the company logo does): at one fixed name the address never changed, so
      // the old photo stayed on screen and in the browser's cache after a replacement.
      const fileName = `${user.id}/avatar-${Date.now()}.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from(AVATAR_BUCKET)
        .upload(fileName, file, { upsert: true });

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage
        .from(AVATAR_BUCKET)
        .getPublicUrl(fileName);

      // Update profile
      const { error: updateError } = await supabase
        .from('profiles')
        .update({ 
          avatar_url: publicUrl,
          updated_at: new Date().toISOString()
        })
        .eq('id', user.id);

      if (updateError) {
        // The profile still points at the old photo, so that one stays; the new file goes.
        await removeQuietly(fileName);
        throw updateError;
      }

      // Only now that the profile points at the new photo is the old file removed.
      await removeQuietly(ownAvatarPath(currentAvatarUrl, user.id));

      onAvatarChange(publicUrl);
      void queryClient.invalidateQueries({ queryKey: profileQueryKey(user.id) });
      setDialogOpen(false);
      setPreviewUrl(null);
      setPendingFile(null);
      
      toast({
        title: "Photo updated",
        description: "Your profile photo has been updated successfully."
      });
    } catch (error) {
      console.error('Error uploading avatar:', error);
      toast({
        title: "Upload failed",
        description: describeError(error, "Couldn't upload the photo. Please try again."),
        variant: "destructive"
      });
    } finally {
      setIsUploading(false);
    }
  };

  const handleRemoveAvatar = async () => {
    if (!user?.id) return;

    setIsUploading(true);
    try {
      // The profile first, then the file: the other way round, a failed update left the profile pointing at a
      // deleted file.
      const { error } = await supabase
        .from('profiles')
        .update({ 
          avatar_url: null,
          updated_at: new Date().toISOString()
        })
        .eq('id', user.id);

      if (error) throw error;

      await removeQuietly(ownAvatarPath(currentAvatarUrl, user.id));

      onAvatarChange(null);
      void queryClient.invalidateQueries({ queryKey: profileQueryKey(user.id) });
      
      toast({
        title: "Photo removed",
        description: "Your profile photo has been removed."
      });
    } catch (error) {
      console.error('Error removing avatar:', error);
      toast({
        title: "Couldn't remove the photo",
        description: describeError(error, "Please try again."),
        variant: "destructive"
      });
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <>
      {/* "row": the photo and its two buttons on one line, above a form (My Account), so the photo does not
          take a column of its own beside the fields. */}
      <div className={layout === "row" ? "flex items-center gap-4" : "flex flex-col items-center space-y-4"}>
        <Avatar className={layout === "row" ? "h-16 w-16 shrink-0" : "w-24 h-24"}>
          <AvatarImage src={currentAvatarUrl || undefined} alt="" />
          <AvatarFallback className={layout === "row" ? "text-lg bg-primary text-primary-foreground" : "text-2xl bg-primary text-primary-foreground"}>
            {initials}
          </AvatarFallback>
        </Avatar>
        
        <div className={layout === "row" ? "flex flex-wrap gap-2" : "flex flex-wrap justify-center gap-2"}>
          <Button
            variant="outline"
            size="sm"
            className="gap-2 min-h-[40px] lg:min-h-0"
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading}
          >
            {isUploading ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Camera className="w-4 h-4" aria-hidden="true" />
            )}
            Change photo
          </Button>
          
          {currentAvatarUrl && (
            <Button
              variant="ghost"
              size="sm"
              onClick={handleRemoveAvatar}
              disabled={isUploading}
              className="gap-1 text-destructive-text hover:text-destructive-text min-h-[40px] lg:min-h-0"
              aria-label="Remove photo"
            >
              <X className="w-4 h-4" aria-hidden="true" />
              Remove
            </Button>
          )}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleFileSelect}
        />
      </div>

      {/* Preview Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Update profile photo</DialogTitle>
            <DialogDescription>
              Preview your new profile photo before saving.
            </DialogDescription>
          </DialogHeader>
          
          <div className="flex flex-col items-center space-y-4 py-4">
            {previewUrl && (
              <Avatar className="w-32 h-32">
                <AvatarImage src={previewUrl} alt="New profile photo preview" />
                <AvatarFallback>{initials}</AvatarFallback>
              </Avatar>
            )}
          </div>

          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setDialogOpen(false);
                setPreviewUrl(null);
                setPendingFile(null);
              }}
              disabled={isUploading}
            >
              Cancel
            </Button>
            <Button
              onClick={handleUpload}
              disabled={isUploading}
            >
              {isUploading ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Uploading...
                </>
              ) : (
                'Save photo'
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};
