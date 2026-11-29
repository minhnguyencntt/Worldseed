import { startOver } from '../runtime/startOver';
import { fonts, fontSizes } from '../theme';
import { Dialog, DialogContent, DialogTitle } from './ui/dialog';
import { Button } from './ui/button';
import { Frame } from './ui/Frame';

export function StartOverDialog({
  open,
  onCancel,
  onConfirm,
  confirmDisabled,
}: {
  open: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  confirmDisabled?: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onCancel(); }}>
      <DialogContent aria-describedby={undefined}>
        <Frame kind="panel" className="p-0">
          <DialogTitle style={{ fontFamily: fonts.display, fontSize: fontSizes.display.md }}>
            Start over? Your progress will be lost.
          </DialogTitle>
          <p className="mt-3" style={{ fontFamily: fonts.body, fontSize: fontSizes.body.sm }}>This clears the saved game on this device.</p>
          <div className="mt-4 flex justify-end gap-2">
            <Button
              type="button"
              variant="frame"
              state="normal"
              onClick={onCancel}
              style={{ fontFamily: fonts.display, minHeight: 44 }}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="gold"
              state={confirmDisabled ? 'disabled' : 'normal'}
              onClick={() => {
                startOver();
                onConfirm();
              }}
              style={{ fontFamily: fonts.display, minHeight: 44 }}
            >
              Start over
            </Button>
          </div>
        </Frame>
      </DialogContent>
    </Dialog>
  );
}
