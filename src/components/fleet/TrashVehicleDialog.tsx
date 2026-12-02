import { useEffect, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2, Trash2 } from 'lucide-react';

interface TrashVehicleDialogProps {
  /** The car to move to Trash; null keeps the dialog closed. */
  vehicle: { id: string; name: string } | null;
  onOpenChange: (open: boolean) => void;
  /** Runs the move; resolve when it is done (the caller reports success or failure). */
  onConfirm: (vehicle: { id: string; name: string }) => Promise<void>;
}

/**
 * Type-the-name confirmation for moving one car to Trash (owner only, 30 days to restore).
 * Replaces the browser's own prompt box, which could not be styled and hid the text behind a scroll.
 */
export const TrashVehicleDialog = ({ vehicle, onOpenChange, onConfirm }: TrashVehicleDialogProps) => {
  const [typed, setTyped] = useState('');
  const [working, setWorking] = useState(false);

  useEffect(() => {
    if (vehicle) setTyped('');
  }, [vehicle]);

  const matches = !!vehicle && typed.trim() === vehicle.name.trim();

  const submit = async () => {
    if (!vehicle || !matches || working) return;
    setWorking(true);
    try {
      await onConfirm(vehicle);
    } finally {
      setWorking(false);
    }
  };

  return (
    <Dialog open={!!vehicle} onOpenChange={(open) => !working && onOpenChange(open)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Trash2 className="h-5 w-5 text-destructive-text" />
            Delete {vehicle?.name}?
          </DialogTitle>
          <DialogDescription>
            This vehicle moves to Trash for 30 days, then is permanently removed. You can restore it before then
            from Settings → Trash. Bookings, inspections and customer history keep their records.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
          className="space-y-4"
        >
          <div className="space-y-2">
            <Label htmlFor="trash-vehicle-name">
              Type <span className="font-semibold text-foreground">{vehicle?.name}</span> to confirm
            </Label>
            <Input
              id="trash-vehicle-name"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="off"
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={working}>
              Keep vehicle
            </Button>
            <Button type="submit" variant="destructive" disabled={!matches || working}>
              {working ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Trash2 className="h-4 w-4 mr-2" />}
              Move to Trash
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
