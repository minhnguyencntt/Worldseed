import type { CSSProperties } from 'react';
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
/** Hover lifts the button to the light intro text token; active drops to the muted token. */
const BEGIN_ACCENT_HOVER = surfaceColors.intro.text;
const BEGIN_ACCENT_ACTIVE = surfaceColors.intro.textMuted;
const BEGIN_BORDER = surfaceColors.intro.text;
const BEGIN_LABEL = surfaceColors.intro.background;

/**
 * BEGIN colours reach the stylesheet as CSS custom properties set from the theme tokens,
 * so the style element itself carries no colour literal.
 */
const BEGIN_VARIABLES = {
  '--intro-begin-bg': BEGIN_ACCENT,
  '--intro-begin-hover': BEGIN_ACCENT_HOVER,
  '--intro-begin-active': BEGIN_ACCENT_ACTIVE,
  '--intro-begin-border': BEGIN_BORDER,
  '--intro-begin-label': BEGIN_LABEL,
  '--intro-begin-focus': BEGIN_BORDER,
} as CSSProperties;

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
        ...BEGIN_VARIABLES,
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
  background:var(--intro-begin-bg);
  border:2px solid var(--intro-begin-border);
  color:var(--intro-begin-label);
  text-transform:uppercase;
}
.intro-begin:hover{background:var(--intro-begin-hover)}
.intro-begin:active{transform:translateY(2px);background:var(--intro-begin-active)}
.intro-begin:focus-visible{outline:3px solid var(--intro-begin-focus);outline-offset:3px}
`}</style>
      <Dialog open onOpenChange={(next) => { if (!next) onBegin(); }}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0" />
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
            {/* The title lives inside the dialog: Radix sets aria-hidden on everything outside it. */}
            <header style={{ textAlign: 'center', marginBottom: 16 }}>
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
            <DialogTitle asChild>
              <span className="sr-only" style={{ color: intro.color, fontFamily: fonts.display }}>
                Introduction
              </span>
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
