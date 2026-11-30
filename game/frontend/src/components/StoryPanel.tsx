import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { getActiveNode } from '@game/systems/dialogue';
import { useGameStore } from '../store/gameStore';
import { useSessionStore } from '../store/sessionStore';
import { useUiStore } from '../store/uiStore';
import { buildInventorySlots, portraitPath } from '../lib/storyPanelData';
import { storyPanelPlacement, type StoryPanelPlacement } from '../layout/storyPanelPlacement';
import { DOCKED_PANEL_WIDTH_PX } from '../layout/storyPanelLayout';
import { chooseOption } from '../runtime/chooseOption';
import { scene } from '../runtime/content';
import { notifySession } from '../runtime/sessionAutosave';
import { play as sfxPlay } from '../runtime/sfx';
import { fonts, fontSizes, surfaceColors } from '../theme';
import { BODY_FONT_FAMILY, bodyTextStyle } from '../theme/fonts';
import { createTypewriterThrottle } from '../runtime/typewriterThrottle';
import { KIT_INK as KIT_INK_TOKENS } from '../theme/pairs';
import { Button } from './ui/button';

const KIT_INK = KIT_INK_TOKENS.text;
const KIT_INK_MUTED = KIT_INK_TOKENS.muted;
import { Frame } from './ui/Frame';

// Width cap for the story panel when it is docked beside the room (REQ-SG2-3).
export const STORY_PANEL_DOCKED_WIDTH_PX = DOCKED_PANEL_WIDTH_PX;

// Character reveal cadence; the typewriter throttle caps sound ticks at 12/s.
const REVEAL_INTERVAL_MS = 40;

// Body text role: dialogue, choices, speaker name, journey log and labels (REQ-017). Titles are the only
// DISPLAY_FONT_FAMILY users. Sizes come from the bodyText token (16px / 1.5).
const bodyText = { fontFamily: BODY_FONT_FAMILY, fontSize: bodyTextStyle.fontSize, lineHeight: bodyTextStyle.lineHeight } as const;

// Same placement rule GameLayout uses, so the panel knows whether it is docked and its sheet heights.
function usePlacement(): StoryPanelPlacement {
  const [viewport, setViewport] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }));
  useEffect(() => {
    const onResize = () => setViewport({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return storyPanelPlacement(viewport.width, viewport.height);
}

// Dark ink for text on the cream parchment (#f0e6be) and mustard plaque (#d9a93a) kit surfaces.

// Theme colours as CSS variables published by cssVariables.ts; the guard checks the tokens exist before use.
function storyPanelThemeStyles() {
  const surface = surfaceColors.storyPanel;
  if (surface.background.length === 0 || surface.text.length === 0 || surface.textMuted.length === 0 || surface.accent.length === 0 || surface.accentText.length === 0) {
    throw new Error('theme is missing story panel tokens');
  }
  return {
    panel: { backgroundColor: 'var(--theme-surface)' },
    narration: { color: KIT_INK },
    secondary: { color: KIT_INK_MUTED },
    choice: {
      backgroundColor: 'var(--theme-accent)',
      color: surface.accentText,
    },
  } as const;
}

// Renders the full story line at once; the typewriter only drives a sound tick, one per character.
function StoryLineReveal({
  text,
  style,
}: {
  text: string;
  style: CSSProperties;
}) {
  const soundEnabled = useUiStore((s) => s.soundEnabled);
  const tickRef = useRef<() => void>(() => {});

  useEffect(() => {
    const throttle = createTypewriterThrottle(() => performance.now());
    tickRef.current = () => {
      if (throttle.tick() && soundEnabled) sfxPlay('typewriter');
    };
  }, [soundEnabled]);

  useEffect(() => {
    if (text.length === 0) return;
    let ticks = 0;
    const id = window.setInterval(() => {
      if (ticks >= text.length) {
        window.clearInterval(id);
        return;
      }
      tickRef.current();
      ticks += 1;
      if (ticks >= text.length) {
        window.clearInterval(id);
      }
    }, REVEAL_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [text]);

  return (
    <p className="narration-body" style={style}>
      {text}
    </p>
  );
}

function StoryPanelHeader({
  title,
  expanded,
  onToggle,
}: {
  title: string;
  expanded: boolean;
  onToggle: () => void;
}) {
  return (
    <div data-testid='story-panel-header' className="flex items-center justify-between gap-sf-2">
      <h1 className="text-[14px] whitespace-nowrap min-w-0 truncate"  style={{ fontFamily: fonts.display, fontSize: fontSizes.display.md }}>{title}</h1>
      <Button
        type='button'
        variant="frame"
        className="shrink-0 min-h-[44px] min-w-[44px]"
        aria-expanded={expanded}
        aria-controls={expanded ? 'story-panel-body' : undefined}
        onClick={onToggle}
        style={bodyText}
      >
        {expanded ? 'Collapse' : 'Expand'}
      </Button>
    </div>
  );
}

export function StoryPanel() {
  const panelCollapsed = useSessionStore((s) => s.panelCollapsed);
  const expanded = !panelCollapsed;
  const restoredStory = useSessionStore((s) => s.story);
  const placement = usePlacement();
  const state = useGameStore((s) => s.state);
  if (state === null) return null;
  const node = getActiveNode(state, scene);
  // The restored session story wins when it has content; otherwise the active game-state node drives the panel.
  const hasRestoredStory = restoredStory.speaker !== '' || restoredStory.line !== '';
  const story = hasRestoredStory
    ? { speaker: restoredStory.speaker, text: restoredStory.line, choices: restoredStory.choices }
    : node
      ? { speaker: node.speaker, text: node.text, choices: node.choices.map((c) => c.text) }
      : null;
  const sceneTitle = scene.title;
  const activeDialogue = state.activeDialogue;
  const history = state.history;
  const inventorySlots = buildInventorySlots(state.inventory);
  const theme = storyPanelThemeStyles();

  const sheetStyle =
    placement.kind === 'docked'
      ? { ...theme.panel, width: STORY_PANEL_DOCKED_WIDTH_PX, maxWidth: STORY_PANEL_DOCKED_WIDTH_PX }
      : {
          ...theme.panel,
          ...(expanded ? { flex: '1 1 auto', minHeight: 0 } : { height: placement.collapsedHeight }),
        };

  return (
    <Frame
      kind="panel"
      data-ui-block="story"
      className="story-content sf-frame-panel flex flex-col gap-sf-2 p-sf-3 box-border overflow-y-auto"
      style={sheetStyle}
    >
      <StoryPanelHeader
        title={sceneTitle}
        expanded={expanded}
        onToggle={() => {
          useSessionStore.getState().setSession({ panelCollapsed: expanded });
          notifySession();
        }}
      />
      {expanded && (<div id='story-panel-body' className="flex flex-col gap-sf-3">
      {story && (
        <section className="dialogue sf-frame-parchment p-sf-2" aria-label="Dialogue">
          <div className="flex items-start gap-2">
            {portraitPath(story.speaker) && (
              <img
                src={portraitPath(story.speaker)}
                width={32}
                height={32}
                alt=""
                style={{ imageRendering: 'pixelated' }}
              />
            )}
            <div className="narration" style={theme.narration}>
              <h2
                className="font-pixel narration-speaker"
                style={{ ...theme.secondary, ...bodyText, fontFamily: fonts.display, fontSize: fontSizes.display.md, lineHeight: bodyTextStyle.lineHeight }}
              >
                {story.speaker}
              </h2>
              <StoryLineReveal
                text={story.text}
                style={{ ...theme.narration, ...bodyText }}
              />
            </div>
          </div>
          {hasRestoredStory || activeDialogue !== null ? (
            <div role="group" aria-label="Dialogue choices" className="flex flex-col gap-sf-2">
              <ul aria-label="Choices" className="flex flex-col gap-sf-2">
                {story.choices.map((choice, index) => (
                  <li key={index}>
                    <Button
                      variant="frame"
                      className="w-full text-left p-sf-2"
                      style={{ ...theme.choice, ...bodyText }}
                      onClick={() => chooseOption(index)}
                    >
                      {choice}
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      )}
      <section role="region" aria-label="Event log" className="sf-frame-plaque flex flex-col gap-sf-2 p-sf-2">
        {history.length > 0 ? (
          <ul aria-label="Story history" className="flex flex-col gap-sf-1">
            {history.map((line, index) => (
              <li key={index} style={{ ...theme.narration, ...bodyText }}>{line}</li>
            ))}
          </ul>
        ) : (
          <p style={{ ...theme.secondary, ...bodyText }}>Nothing has happened yet</p>
        )}
      </section>
      <section role="region" aria-label="Inventory" className="flex flex-col gap-sf-2">
        <ul className="grid grid-cols-3 gap-sf-2" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)' }}>
          {inventorySlots.map((slot, index) => (
            <li
              key={index}
              data-slot-index={index}
              data-empty={slot.id === null ? 'true' : 'false'}
              className="sf-frame-slot flex items-center gap-1 min-h-[32px] p-1"
            >
              {slot.id !== null && (
                <>
                  <img src={slot.icon} width={16} height={16} alt="" style={{ imageRendering: 'pixelated' }} />
                  <span style={bodyText}>{slot.name}</span>
                </>
              )}
            </li>
          ))}
        </ul>
      </section>
      </div>)}
    </Frame>
  );
}
