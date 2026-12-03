import { useState, useRef } from "react";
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
  const [isUploading, setIsUploading] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const initials = displayName.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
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

    // Create preview
    const reader = new FileReader();
    reader.onload = (e) => {
      setPreviewUrl(e.target?.result as string);
      setDialogOpen(true);
    };
    reader.readAsDataURL(file);
  };

  const handleUpload = async () => {
    if (!user?.id || !fileInputRef.current?.files?.[0]) return;

    setIsUploading(true);
    try {
      const file = fileInputRef.current.files[0];
      const fileExt = file.name.split('.').pop();
      const fileName = `${user.id}/avatar.${fileExt}`;

      // Delete old avatar if exists
      if (currentAvatarUrl) {
        const oldPath = currentAvatarUrl.split('/').slice(-2).join('/');
        await supabase.storage.from('user-avatars').remove([oldPath]);
      }

      // Upload new avatar
      const { error: uploadError } = await supabase.storage
        .from('user-avatars')
        .upload(fileName, file, { upsert: true });

      if (uploadError) throw uploadError;

      // Get public URL
      const { data: { publicUrl } } = supabase.storage
        .from('user-avatars')
        .getPublicUrl(fileName);

      // Update profile
      const { error: updateError } = await supabase
        .from('profiles')
        .update({ 
          avatar_url: publicUrl,
          updated_at: new Date().toISOString()
        })
        .eq('id', user.id);

      if (updateError) throw updateError;

      onAvatarChange(publicUrl);
      setDialogOpen(false);
      setPreviewUrl(null);
      
      toast({
        title: "Avatar updated",
        description: "Your profile photo has been updated successfully."
      });
    } catch (error) {
      console.error('Error uploading avatar:', error);
      toast({
        title: "Upload failed",
        description: describeError(error, "Failed to upload avatar. Please try again."),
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
      // Delete from storage if exists
      if (currentAvatarUrl) {
        const path = currentAvatarUrl.split('/').slice(-2).join('/');
        await supabase.storage.from('user-avatars').remove([path]);
      }

      // Update profile
      const { error } = await supabase
        .from('profiles')
        .update({ 
          avatar_url: null,
          updated_at: new Date().toISOString()
        })
        .eq('id', user.id);

      if (error) throw error;

      onAvatarChange(null);
      
      toast({
        title: "Avatar removed",
        description: "Your profile photo has been removed."
      });
    } catch (error) {
      console.error('Error removing avatar:', error);
      toast({
        title: "Error",
        description: describeError(error, "Failed to remove avatar. Please try again."),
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
