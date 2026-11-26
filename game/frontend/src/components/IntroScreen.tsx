import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Button } from './ui/button';
import { Dialog, DialogTitle } from './ui/dialog';
import { surfaceColors, themePairs, fonts } from '../theme';

export interface IntroScreenProps {
  onBegin: () => void;
}

function introTextOnSurface() {
  const pair = themePairs.find((entry) => entry.id === 'intro.text');
  if (!pair || pair.surface !== 'intro') {
    throw new Error('theme is missing intro.text');
  }
  if (pair.text !== 'text' && pair.text !== 'textMuted') {
    throw new Error('intro.text does not name a text token');
  }
  if (pair.background !== 'background') {
    throw new Error('intro.text does not name a background token');
  }
  const surface = surfaceColors[pair.surface];
  return {
    color: surface[pair.text],
    backgroundColor: surface[pair.background],
  };
}

export function IntroScreen({ onBegin }: IntroScreenProps) {
  const intro = introTextOnSurface();
  return (
    <section
      className="intro-screen sf-fullscreen-bg"
      style={{ backgroundColor: intro.backgroundColor, color: intro.color }}
    >
      <Dialog open onOpenChange={(next) => { if (!next) onBegin(); }}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0" />
          <DialogPrimitive.Content
            className="sf-frame-parchment sf-dialog text-center fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-full max-w-lg rounded-lg p-6 shadow-lg"
            style={{ backgroundColor: intro.backgroundColor, color: intro.color }}
          >
            <DialogTitle className="sr-only" style={{ color: intro.color, fontFamily: fonts.display }}>
              Introduction
            </DialogTitle>
            <DialogPrimitive.Description asChild>
              <div style={{ color: intro.color, fontFamily: fonts.body }}>
                <p>Every great adventure begins with a question.</p>
                <p>I'm just a boy in my room. I don't know what happens next.</p>
                <p>You decide.</p>
                <p>What should I do?</p>
              </div>
            </DialogPrimitive.Description>
            <Button
              variant="gold"
              onClick={onBegin}
              style={{
                backgroundColor: intro.backgroundColor,
                color: intro.color,
                fontFamily: fonts.display,
              }}
            >
              Begin
            </Button>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </Dialog>
    </section>
  );
}
