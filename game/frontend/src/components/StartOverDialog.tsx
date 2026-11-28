import { Dialog, DialogContent, DialogTitle } from './ui/dialog';
import { Button } from './ui/button';
import { play } from '../runtime/sfx';
import { playStartOver } from '../runtime/startOverSound';
import { useUiStore } from '../store/uiStore';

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
            onClick={() => {
              playStartOver(play, useUiStore.getState().soundEnabled);
              onConfirm();
            }}
          >
            Start over
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
