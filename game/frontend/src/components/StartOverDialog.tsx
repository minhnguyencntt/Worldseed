import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog';
import { Button } from './ui/button';
import { Frame } from './ui/Frame';
import { fonts, fontSizes } from '../theme';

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
        <Frame kind="panel" className="p-0">
          <DialogTitle style={{ fontFamily: fonts.display, fontSize: fontSizes.display.md }}>
            Start over?
          </DialogTitle>
          <DialogDescription style={{ fontFamily: fonts.body, fontSize: fontSizes.body.sm }}>
            Your progress will be lost.
          </DialogDescription>
          <div className="mt-4 flex justify-end gap-2">
            <Button type="button" variant="frame" onClick={onCancel} style={{ fontFamily: fonts.display }}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="gold"
              onClick={onConfirm}
              style={{ fontFamily: fonts.display }}
            >
              Start over
            </Button>
          </div>
        </Frame>
      </DialogContent>
    </Dialog>
  );
}
