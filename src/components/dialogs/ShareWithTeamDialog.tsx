import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { useTeamMessaging } from "@/hooks/useTeamMessaging";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { formatCurrency } from "@/lib/utils";
import { describeError } from "@/lib/describeError";
import { 
  MessageSquare, 
  Send, 
  DollarSign,
  AlertTriangle,
  Car,
  Loader2
} from "lucide-react";

interface DamageClaim {
  id: string;
  claim_type: string;
  description: string;
  severity: string;
  claim_status: string | null;
  estimated_cost: number | null;
}

interface ShareWithTeamDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  claim: DamageClaim;
  vehicleName: string;
  vehicleId: string;
}

export function ShareWithTeamDialog({
  open,
  onOpenChange,
  claim,
  vehicleName,
  vehicleId,
}: ShareWithTeamDialogProps) {
  const { teamMembers, createConversation, sendMessageTo } = useTeamMessaging();
  const { user } = useAuth();
  // Someone who can read the claim: never the operator themselves (that would post into their latest chat with
  // someone else) and never a teammate whose access was removed.
  const recipients = teamMembers.filter((m) => m.id !== user?.id && m.is_active);
  const { toast } = useToast();
  const [selectedMemberId, setSelectedMemberId] = useState<string>("");
  const [additionalNote, setAdditionalNote] = useState("");
  const [isSending, setIsSending] = useState(false);
  // Why the last share was not sent, in words; the dialog stays open with what was entered.
  const [sendError, setSendError] = useState<string | null>(null);

  const getSeverityColor = (severity: string) => {
    switch (severity) {
      case 'minor': return 'bg-success/10 text-success-text';
      case 'moderate': return 'bg-warning/10 text-warning-text';
      case 'major': return 'bg-destructive/10 text-destructive-text';
      default: return 'bg-muted/20 text-muted-foreground';
    }
  };

  const composeMessage = () => `🚗 **${vehicleName}** - Damage Claim Update

📋 **Type:** ${claim.claim_type.replace('_', ' ')}
⚠️ **Severity:** ${claim.severity}
📊 **Status:** ${claim.claim_status || 'Open'}
💰 **Estimated Cost:** ${formatCurrency(claim.estimated_cost || 0)}

📝 **Description:**
${claim.description}

${additionalNote ? `\n💬 **Note:**\n${additionalNote}` : ''}

🔗 [View Claim](/dashboard?module=vault&tab=claims&claimId=${claim.id})`;

  const handleSend = async () => {
    if (!selectedMemberId) {
      toast({
        title: "Select a team member",
        description: "Please select a team member to share with",
        variant: "destructive"
      });
      return;
    }

    setIsSending(true);
    setSendError(null);

    try {
      // The conversation is resolved for this share, with the teammate chosen now (an existing chat with them, or
      // a new one), without opening it in the chat panel. The message goes to that conversation by its id.
      const conversation = await createConversation('direct', [selectedMemberId], undefined, undefined, false, { open: false });
      if (!conversation) {
        // createConversation has already said why; the dialog stays open.
        setSendError("Couldn't start a conversation with this teammate. Nothing was shared; try again.");
        return;
      }

      const { sent, error } = await sendMessageTo(conversation.id, composeMessage());
      if (!sent) {
        setSendError(error);
        toast({ title: "Couldn't share the claim", description: error ?? undefined, variant: "destructive" });
        return;
      }

      // Only a message that was sent is reported as sent.
      toast({
        title: "Message sent",
        description: `Shared damage claim with team member`,
      });

      onOpenChange(false);
      setAdditionalNote("");
      setSelectedMemberId("");
    } catch (error) {
      console.error('Error sharing claim:', error);
      const reason = describeError(error, "Couldn't reach the server. Check your connection and try again.");
      setSendError(reason);
      toast({ title: "Couldn't share the claim", description: reason, variant: "destructive" });
    } finally {
      setIsSending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <MessageSquare className="h-5 w-5 text-primary" />
            Share damage claim update
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* Claim Preview */}
          <div className="p-4 rounded-lg bg-muted/30 border">
            <div className="flex items-start gap-3 mb-3">
              <Car className="h-5 w-5 text-primary mt-0.5" />
              <div className="flex-1 min-w-0">
                <h4 className="font-semibold truncate">{vehicleName}</h4>
                <p className="text-sm text-muted-foreground capitalize">
                  {claim.claim_type.replace('_', ' ')} damage
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 mb-3">
              <Badge className={getSeverityColor(claim.severity)}>
                <AlertTriangle className="h-3 w-3 mr-1" />
                {claim.severity}
              </Badge>
              <Badge variant="outline" className="capitalize">
                {claim.claim_status || 'open'}
              </Badge>
              {claim.estimated_cost && (
                <Badge variant="outline">
                  <DollarSign className="h-3 w-3 mr-0.5" />
                  {formatCurrency(claim.estimated_cost)}
                </Badge>
              )}
            </div>

            <p className="text-sm text-muted-foreground line-clamp-2">
              {claim.description}
            </p>
          </div>

          {/* Team Member Selection */}
          <div className="space-y-2">
            <Label htmlFor="team-member">Send to</Label>
            <Select value={selectedMemberId} onValueChange={(id) => { setSelectedMemberId(id); setSendError(null); }}>
              <SelectTrigger id="team-member">
                <SelectValue placeholder="Select team member..." />
              </SelectTrigger>
              <SelectContent>
                {recipients.map(member => (
                  <SelectItem key={member.id} value={member.id}>
                    {member.name || member.email}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Additional Note */}
          <div className="space-y-2">
            <Label htmlFor="note">Add a note (optional)</Label>
            <Textarea
              id="note"
              placeholder="Any additional context or instructions..."
              value={additionalNote}
              onChange={(e) => setAdditionalNote(e.target.value)}
              rows={3}
            />
          </div>

          {sendError && (
            <p role="alert" className="text-sm text-destructive-text">
              {sendError}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleSend} disabled={isSending || !selectedMemberId}>
            {isSending ? (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <Send className="h-4 w-4 mr-2" />
            )}
            Send message
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
