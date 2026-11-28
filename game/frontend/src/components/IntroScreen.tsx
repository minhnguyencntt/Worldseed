import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Dialog, DialogTitle } from './ui/dialog';
import { surfaceColors, themePairs, fonts } from '../theme';

export interface IntroScreenProps {
  onBegin: () => void;
}

/** Dark panel fill; contrast vs intro text/muted is ≥ 4.5. */
const PANEL_BG = surfaceColors.intro.background;

/** Dark root backdrop behind the panel; a different palette colour from PANEL_BG so the panel stands out. */
const BACKDROP = surfaceColors.objectOverlay.background;

/** Intro has no accent token; reuse the shared gold accent used elsewhere. */
const BEGIN_ACCENT = surfaceColors.storyPanel.accent;
const BEGIN_ACCENT_HOVER = '#FFE08A';
const BEGIN_ACCENT_ACTIVE = '#E6B84D';
const BEGIN_BORDER = surfaceColors.intro.text;
const BEGIN_LABEL = surfaceColors.intro.background;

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
  const introMuted = surfaceColors.intro.textMuted;
  return (
    <section
      className="intro-screen"
      style={{
        height: '100vh',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'flex-start',
        boxSizing: 'border-box',
        background: BACKDROP,
        color: intro.color,
      }}
    >
      <style>{`
.intro-screen{height:100dvh !important}
@media (min-width:1200px){.intro-lines{font-size:22px}}
.intro-begin{
  display:block;
  margin:24px auto 0;
  min-width:160px;
  min-height:44px;
  font-family:${fonts.display};
  cursor:pointer;
  background:${BEGIN_ACCENT};
  border:2px solid ${BEGIN_BORDER};
  color:${BEGIN_LABEL};
  text-transform:uppercase;
}
.intro-begin:hover{background:${BEGIN_ACCENT_HOVER}}
.intro-begin:active{transform:translateY(2px);background:${BEGIN_ACCENT_ACTIVE}}
.intro-begin:focus-visible{outline:3px solid #fff;outline-offset:3px}
`}</style>
      <Dialog open onOpenChange={(next) => { if (!next) onBegin(); }}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0" />
          {/* Header sits above the panel in the portal so it clears the overlay stacking. */}
          <header
            style={{
              textAlign: 'center',
              marginTop: '6vh',
              position: 'fixed',
              top: 0,
              left: 0,
              right: 0,
              zIndex: 51,
              backgroundColor: PANEL_BG,
              color: intro.color,
            }}
          >
            <h1
              style={{
                fontFamily: fonts.display,
                fontSize: 32,
                margin: 0,
                color: intro.color,
              }}
            >
              STORYFORGE
            </h1>
            <h2
              style={{
                fontFamily: fonts.display,
                fontSize: 16,
                margin: '8px 0 0',
                color: introMuted,
              }}
            >
              The Boy's Room
            </h2>
          </header>
          <DialogPrimitive.Content
            className="sf-frame-parchment sf-dialog text-center fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-full max-w-lg rounded-lg p-6 shadow-lg"
            style={{
              background: PANEL_BG,
              backgroundColor: PANEL_BG,
              color: intro.color,
              border: `4px solid ${BEGIN_ACCENT}`,
              boxShadow: '0 8px 24px rgba(0,0,0,0.6)',
              padding: 24,
              maxHeight: 'calc(100vh - 160px)',
              overflow: 'hidden',
              margin: 'auto 0',
              maxWidth: '90vw',
            }}
          >
            <DialogTitle className="sr-only" style={{ color: intro.color, fontFamily: fonts.display }}>
              Introduction
            </DialogTitle>
            <DialogPrimitive.Description asChild>
              <div
                className="intro-lines"
                style={{
                  fontFamily: fonts.body,
                  fontSize: 20,
                  lineHeight: 1.4,
                  color: intro.color,
                }}
              >
                <p>Every great adventure begins with a question.</p>
                <p>I'm just a boy in my room. I don't know what happens next.</p>
                <p>You decide.</p>
                <p>What should I do?</p>
              </div>
            </DialogPrimitive.Description>
            <button type="button" className="intro-begin" onClick={onBegin}>BEGIN</button>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </Dialog>
    </section>
  );
}
