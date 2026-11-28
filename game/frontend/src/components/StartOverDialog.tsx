import { Dialog, DialogContent, DialogTitle } from './ui/dialog';
import { Button } from './ui/button';

export function StartOverDialog({
  open,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onCancel(); }}>
      <DialogContent>
        <DialogTitle>Start over? Your progress will be lost.</DialogTitle>
        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="frame" onClick={onCancel}>Cancel</Button>
          <Button
            type="button"
            variant="gold"
            onClick={onConfirm}
          >
            Start over
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
