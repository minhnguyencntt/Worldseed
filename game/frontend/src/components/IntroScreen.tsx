import { useState } from 'react';
import type { CSSProperties } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Dialog, DialogTitle } from './ui/dialog';
import { Button } from './ui/button';
import { Frame } from './ui/Frame';
import type { FrameKind } from './ui/Frame';
import { surfaceColors, themePairs, fonts } from '../theme';
import { BODY_FONT_FAMILY, DISPLAY_FONT_FAMILY, fontSizes } from '../theme/fonts';
import { portraitPath } from '../lib/storyPanelData';

export interface IntroScreenProps {
  onBegin: () => void;
}

export const INTRO_TITLE_PX = 96;
export const INTRO_TITLE_GAP_PX = 24;
export const INTRO_PANEL_PAD_PX = 24;
export const INTRO_PORTRAIT_PX = 128;
export const INTRO_PORTRAIT_GAP_PX = 16;
export const INTRO_LINES = 4;
export const INTRO_BODY_PX = fontSizes.introBody;
export const INTRO_LINE_PX = 24;
export const INTRO_BEGIN_TOP_GAP_PX = 24;
export const INTRO_BEGIN_PX = 44;

/** Panel frame kind used for the intro panel (the game panel member of FrameKind). */
export const INTRO_FRAME_KIND: FrameKind = 'panel';

/** Geometry of the centred title, subtitle and panel column for a viewport of vw by vh. */
export function introLayout(vw: number, vh: number) {
  const portraitAbove = vw < 768;
  // Title scales with the window on the 8 px grid: ten glyphs must fit in the width minus 32 px.
  const titlePx = Math.min(INTRO_TITLE_PX, Math.max(8, 8 * Math.floor((vw - 32) / 80)));
  const subtitleBottomPx = titlePx + INTRO_TITLE_GAP_PX + INTRO_LINE_PX;
  const panelTopPx = subtitleBottomPx + INTRO_TITLE_GAP_PX;
  const body = INTRO_LINES * INTRO_LINE_PX + INTRO_BEGIN_TOP_GAP_PX + INTRO_BEGIN_PX;
  const inner = portraitAbove
    ? INTRO_PORTRAIT_PX + INTRO_PORTRAIT_GAP_PX + body
    : Math.max(INTRO_PORTRAIT_PX, body);
  const panel = inner + 2 * INTRO_PANEL_PAD_PX;
  const contentHeight = titlePx + INTRO_TITLE_GAP_PX + INTRO_LINE_PX + INTRO_TITLE_GAP_PX + panel;
  const topGap = Math.floor((vh - contentHeight) / 2);
  const bottomGap = vh - contentHeight - topGap;
  return {
    titlePx,
    subtitleBottomPx,
    panelTopPx,
    portraitAbove,
    contentHeight,
    topGap,
    bottomGap,
    beginTopGap: INTRO_BEGIN_TOP_GAP_PX,
  };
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
  const layout = introLayout(window.innerWidth, window.innerHeight);
  const portraitAbove = layout.portraitAbove;
  const portrait = (
    <img
      src={portraitPath('boy')}
      alt="The boy"
      width={INTRO_PORTRAIT_PX}
      height={INTRO_PORTRAIT_PX}
      style={{ imageRendering: 'pixelated', objectFit: 'contain' }}
    />
  );
  return (
    <section
      className="intro-root"
      style={{
        boxSizing: 'border-box',
        width: '100vw',
        height: '100dvh',
        overflow: 'hidden',
        overflowY: 'hidden',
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
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <header
              className="intro-title"
              style={{
                boxSizing: 'border-box',
                width: '100%',
                height: layout.subtitleBottomPx,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                textAlign: 'center',
              }}
            >
              <h1
                data-testid="intro-title"
                style={{
                  fontFamily: DISPLAY_FONT_FAMILY,
                  fontSize: `${layout.titlePx}px`,
                  lineHeight: 1,
                  margin: 0,
                  color: intro.color,
                }}
              >
                STORYFORGE
              </h1>
              <p
                data-testid="intro-subtitle"
                style={{
                  fontFamily: fonts.display,
                  fontSize: 20,
                  lineHeight: `${INTRO_LINE_PX}px`,
                  marginTop: INTRO_TITLE_GAP_PX,
                  marginBottom: INTRO_TITLE_GAP_PX,
                  color: introMuted,
                }}
              >
                The Boy's Room
              </p>
            </header>
            <Frame
              kind={INTRO_FRAME_KIND}
              data-testid="intro-panel"
              className="intro-panel text-center rounded-lg"
              style={{
                background: PANEL_BG,
                backgroundColor: PANEL_BG,
                color: intro.color,
                padding: INTRO_PANEL_PAD_PX,
                width: 'min(calc(100vw - 32px), 640px)',
                display: 'flex',
                flexDirection: portraitAbove ? 'column' : 'row',
                alignItems: 'center',
                gap: INTRO_PORTRAIT_GAP_PX,
              }}
            >
              {portrait}
              <div style={{ flex: 1, minWidth: 0 }}>
                <DialogTitle asChild>
                  <span className="sr-only" style={{ color: intro.color, fontFamily: fonts.display }}>
                    Introduction
                  </span>
                </DialogTitle>
                <DialogPrimitive.Description asChild>
                  <div
                    className="intro-lines"
                    data-testid="intro-body"
                    style={{
                      fontFamily: BODY_FONT_FAMILY,
                      fontSize: `${fontSizes.introBody}px`,
                      lineHeight: `${INTRO_LINE_PX}px`,
                      color: intro.color,
                      marginBottom: INTRO_BEGIN_TOP_GAP_PX,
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
                  style={{ ...beginStyle(hover, pressed, focused) }}
                  onMouseEnter={() => setHover(true)}
                  onMouseLeave={() => { setHover(false); setPressed(false); }}
                  onMouseDown={() => setPressed(true)}
                  onMouseUp={() => setPressed(false)}
                  onFocus={() => setFocused(true)}
                  onBlur={() => setFocused(false)}
                >
                  BEGIN
                </Button>
              </div>
            </Frame>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </Dialog>
    </section>
  );
}
