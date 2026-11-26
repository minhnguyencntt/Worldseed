import { useEffect, useState } from 'react';
import { getActiveNode } from '@game/systems/dialogue';
import { useGameStore } from '../store/gameStore';
import { buildInventorySlots } from '../lib/storyPanelData';
import { portraitPath } from '../lib/storyPanelData';
import { storyPanelPlacement, type StoryPanelPlacement } from '../layout/storyPanelPlacement';
import { DOCKED_PANEL_WIDTH_PX } from '../layout/storyPanelLayout';
import { chooseOption } from '../runtime/chooseOption';
import { scene } from '../runtime/content';
import { surfaceColors } from '../theme';
import { Button } from './ui/button';

// Width cap for the story panel when it is docked beside the room (REQ-SG2-3).
export const STORY_PANEL_DOCKED_WIDTH_PX = DOCKED_PANEL_WIDTH_PX;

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

// Colour values stay on the shared theme. This panel only names the CSS variables
// the App root sets from those tokens. The story-panel surface must still define
// the text, muted text and background the variables stand for.
function storyPanelThemeStyles() {
  const surface = surfaceColors.storyPanel;
  if (surface.background.length === 0 || surface.text.length === 0 || surface.textMuted.length === 0) {
    throw new Error('theme is missing story panel tokens');
  }
  return {
    panel: { backgroundColor: 'var(--theme-surface)' },
    narration: { color: 'var(--theme-text)' },
    secondary: { color: 'var(--theme-textMuted)' },
    choice: {
      backgroundColor: 'var(--theme-accent)',
      color: 'var(--theme-accentText)',
    },
  } as const;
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
      <h1 className="text-[14px] whitespace-nowrap">{title}</h1>
      <button
        type='button'
        aria-expanded={expanded}
        aria-controls={expanded ? 'story-panel-body' : undefined}
        onClick={onToggle}
      >
        {expanded ? 'Collapse' : 'Expand'}
      </button>
    </div>
  );
}

export function StoryPanel() {
  const [expanded, setExpanded] = useState(true);
  const placement = usePlacement();
  const state = useGameStore((s) => s.state);
  if (state === null) return null;
  const node = getActiveNode(state, scene);
  const sceneTitle = scene.title;
  const activeDialogue = state.activeDialogue;
  const history = state.history;
  const inventory = state.inventory;
  const theme = storyPanelThemeStyles();

  const sheetStyle =
    placement.kind === 'docked'
      ? { ...theme.panel, width: STORY_PANEL_DOCKED_WIDTH_PX, maxWidth: STORY_PANEL_DOCKED_WIDTH_PX }
      : {
          ...theme.panel,
          height: expanded ? placement.expandedHeight : placement.collapsedHeight,
        };

  return (
    <div
      className="story-content sf-frame-panel flex flex-col gap-sf-3 overflow-y-auto"
      style={sheetStyle}
    >
      <StoryPanelHeader
        title={sceneTitle}
        expanded={expanded}
        onToggle={() => setExpanded((e) => !e)}
      />
      {expanded && (<div id='story-panel-body' className="flex flex-col gap-sf-3">
      {node && (
        <section className="dialogue sf-frame-parchment" aria-label="Dialogue">
          <div className="flex items-start gap-2">
            {portraitPath(node.speaker) && (
              <img
                src={portraitPath(node.speaker)}
                width={32}
                height={32}
                alt=""
                style={{ imageRendering: 'pixelated' }}
              />
            )}
            <div className="narration" style={theme.narration}>
              <h2 className="font-pixel narration-speaker" style={theme.secondary}>{node.speaker}</h2>
              <p className="narration-body" style={theme.narration}>{node.text}</p>
            </div>
          </div>
          {activeDialogue !== null ? (
            <div role="group" aria-label="Dialogue choices" className="flex flex-col gap-sf-2">
              {node.choices.map((choice, index) => (
                <Button
                  key={index}
                  variant="frame"
                  className="w-full text-left p-sf-2"
                  style={theme.choice}
                  onClick={() => chooseOption(index)}
                >
                  {choice.text}
                </Button>
              ))}
            </div>
          ) : null}
        </section>
      )}

      <section className="sf-frame-plaque max-h-40 overflow-y-auto p-2" aria-label="Event log">
        <h2>Event log</h2>
        {history.length === 0 ? (
          <p>Nothing has happened yet</p>
        ) : (
          <ol aria-label="Story history">
            {history.map((line, index) => (
              <li key={index}>{line}</li>
            ))}
          </ol>
        )}
      </section>

      <section aria-label="Inventory">
        <h2>Inventory</h2>
        <ul className="grid grid-cols-3 gap-2">
          {buildInventorySlots(inventory).map((slot, i) => (
            <li key={i} className="sf-frame-slot" data-slot={i} data-empty={slot.id === null}>
              {slot.id !== null && (
                <>
                  {slot.icon && (
                    <img
                      src={slot.icon}
                      width={16}
                      height={16}
                      alt=""
                      style={{ imageRendering: 'pixelated' }}
                    />
                  )}
                  <span>{slot.name}</span>
                </>
              )}
            </li>
          ))}
        </ul>
        {inventory.length === 0 && <p>Empty</p>}
      </section>
      </div>)}
    </div>
  );
}
