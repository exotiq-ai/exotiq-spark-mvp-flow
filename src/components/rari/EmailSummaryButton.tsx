import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Mail, Loader2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { describeFunctionError } from '@/lib/functionError';

interface EmailSummaryButtonProps {
  conversationId: string;
  disabled?: boolean;
}

export const EmailSummaryButton = ({ conversationId, disabled }: EmailSummaryButtonProps) => {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);

  const handleSend = async () => {
    if (!email.trim()) {
      toast.error('Please enter an email address');
      return;
    }

    setSending(true);
    try {
      const { error } = await supabase.functions.invoke('rari-email-summary', {
        body: {
          conversationId,
          recipientEmail: email,
        },
      });

      if (error) throw error;

      toast.success('Summary sent');
      setOpen(false);
      setEmail('');
    } catch (error) {
      console.error('[Email Summary] Error:', error);
      // An edge-function error is a plain object whose `message` is the SDK's generic line; say what the
      // function answered, or that it could not be reached.
      toast.error(await describeFunctionError(error, 'Could not send the email. Please try again.'));
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => setOpen(true)}
        disabled={disabled}
        className="h-10 lg:h-9"
      >
        <Mail className="h-3 w-3 mr-1" aria-hidden="true" />
        Email
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Email a summary of this conversation</DialogTitle>
            <DialogDescription>
              Rari writes a short summary and sends it to the address below.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div>
              <Label htmlFor="email">Email address</Label>
              <Input
                id="email"
                type="email"
                placeholder="your@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={sending}
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={sending}
            >
              Cancel
            </Button>
            <Button
              onClick={handleSend}
              disabled={sending}
            >
              {sending && <Loader2 className="h-3 w-3 mr-2 animate-spin" aria-hidden="true" />}
              Send email
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};
