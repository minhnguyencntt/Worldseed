import { useState } from 'react';
import type { CSSProperties } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Dialog, DialogTitle } from './ui/dialog';
import { Button } from './ui/button';
import { Frame } from './ui/Frame';
import { surfaceColors, themePairs, fonts } from '../theme';

export interface IntroScreenProps {
  onBegin: () => void;
}

/** Dark panel fill; contrast vs intro text/muted is ≥ 4.5. */
const PANEL_BG = surfaceColors.intro.background;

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
  '--intro-panel-bg': PANEL_BG,
} as CSSProperties;

/** Inline style for BEGIN; hover, pressed and focus change background, inset shadow and outline. */
function beginStyle(hover: boolean, pressed: boolean, focused: boolean): CSSProperties {
  return {
    display: 'block',
    margin: '0 auto',
    minWidth: 160,
    minHeight: 44,
    fontFamily: fonts.display,
    background: pressed ? BEGIN_ACCENT_ACTIVE : hover ? BEGIN_ACCENT_HOVER : BEGIN_ACCENT,
    color: BEGIN_LABEL,
    border: `2px solid ${BEGIN_BORDER}`,
    boxShadow: pressed ? `inset 0 3px 0 ${PANEL_BG}` : undefined,
    outline: focused ? `3px solid ${BEGIN_BORDER}` : undefined,
    outlineOffset: focused ? 3 : undefined,
  };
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
  const introMuted = surfaceColors.intro.textMuted;
  const [hover, setHover] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [focused, setFocused] = useState(false);
  return (
    <section
      className="intro-root"
      style={{
        boxSizing: 'border-box',
        width: '100vw',
        height: '100vh',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: surfaceColors.intro.background,
        color: intro.color,
        position: 'relative',
      }}
    >
      <Dialog open onOpenChange={(next) => { if (!next) onBegin(); }}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0" />
          <DialogPrimitive.Content
            className="fixed inset-0 z-50 flex items-center justify-center border-0 bg-transparent p-0 shadow-none outline-none"
            style={{
              color: intro.color,
              background: PANEL_BG,
              ...BEGIN_VARIABLES,
              maxWidth: 'none',
              maxHeight: 'none',
              width: '100%',
              transform: 'none',
            }}
          >
            <header
              className="intro-title"
              style={{
                position: 'absolute',
                top: 'clamp(24px, 6vh, 64px)',
                left: 0,
                right: 0,
                textAlign: 'center',
              }}
            >
              <h1
                style={{
                  fontFamily: fonts.display,
                  fontSize: 'clamp(28px, 5vw, 56px)',
                  margin: 0,
                  color: intro.color,
                }}
              >
                STORYFORGE
              </h1>
              <p
                style={{
                  fontFamily: fonts.display,
                  fontSize: 20,
                  marginTop: 8,
                  marginBottom: 0,
                  color: introMuted,
                }}
              >
                The Boy's Room
              </p>
            </header>
            <Frame
              kind="panel"
              className="intro-panel text-center w-full rounded-lg p-6"
              style={{
                background: PANEL_BG,
                backgroundColor: PANEL_BG,
                border: `3px solid ${BEGIN_BORDER}`,
                color: intro.color,
                padding: 24,
                maxWidth: 'min(640px, 90vw)',
              }}
            >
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
              <Button
                type="button"
                variant="gold"
                className="intro-begin"
                onClick={onBegin}
                style={beginStyle(hover, pressed, focused)}
                onMouseEnter={() => setHover(true)}
                onMouseLeave={() => { setHover(false); setPressed(false); }}
                onMouseDown={() => setPressed(true)}
                onMouseUp={() => setPressed(false)}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
              >
                BEGIN
              </Button>
            </Frame>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </Dialog>
    </section>
  );
}
