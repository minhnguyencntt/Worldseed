import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { getSceneView } from '@game/engine/scene';
import { anchorFor } from '../lib/anchor';
import { useActiveObject } from '../lib/useActiveObject';
import { handleMenuKey } from '../phaser/menuKeys';
import { scene, sceneSpec } from '../runtime/content';
import { performObjectAction } from '../runtime/objectActions';
import { useGameStore } from '../store/gameStore';
import { useUiStore } from '../store/uiStore';
import { labelAnchor, type Rect } from '../ui-layout/labelAnchor';
import { Button } from './ui/button';
import { Frame } from './ui/Frame';

// Colour values stay on the shared theme. This overlay only names the CSS variables
// the App root sets from those tokens.
const objectOverlayThemeStyles = {
  label: { color: 'var(--theme-object-overlay-text-accent)' },
  panel: { backgroundColor: 'var(--theme-object-overlay-surface)' },
  button: {
    backgroundColor: 'var(--theme-object-overlay-surface)',
    color: 'var(--theme-object-overlay-text)',
  },
} as const;

// Name plaque above the object's top edge and its action buttons below the bottom edge, both anchored to the canvas.
export function ObjectOverlay() {
  const layout = useUiStore((s) => s.canvasLayout);
  const state = useGameStore((s) => s.state);
  const { activeId, focusFirst } = useActiveObject();
  const firstButtonRef = useRef<HTMLButtonElement>(null);
  const theme = objectOverlayThemeStyles;
  // The label's rendered size is measured after layout so labelAnchor can keep it inside the canvas.
  const [labelSize, setLabelSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    if (focusFirst) firstButtonRef.current?.focus();
  }, [focusFirst, activeId]);

  useLayoutEffect(() => {
    const el = document.querySelector<HTMLElement>('[data-testid="object-label"]');
    if (!el) return;
    if (el.offsetWidth !== labelSize.width || el.offsetHeight !== labelSize.height) {
      setLabelSize({ width: el.offsetWidth, height: el.offsetHeight });
    }
  });

  if (state === null || !activeId || !layout) return null;

  const view = getSceneView(state, scene);
  const object = view.find((o) => o.id === activeId);
  const spec = sceneSpec.objects.find((o) => o.id === activeId);
  if (!object || !spec || !spec.interactionBounds) return null;

  // Object rectangle in viewport CSS pixels, the same mapping anchorFor applies to the bounds.
  const z = layout.zoom / layout.dpr;
  const objectRect: Rect = {
    x: layout.left + (spec.position.x + spec.interactionBounds.x * spec.scale) * z,
    y: layout.top + (spec.position.y + spec.interactionBounds.y * spec.scale) * z,
    width: spec.interactionBounds.width * spec.scale * z,
    height: spec.interactionBounds.height * spec.scale * z,
  };
  // The canvas rectangle is the viewport, because the layout only reports the canvas origin.
  const canvasRect: Rect = { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight };
  const labelPosition = labelAnchor(objectRect, canvasRect, null, labelSize);

  // The action group stays under the object's bottom-centre point.
  const anchor = anchorFor({
    position: spec.position,
    bounds: spec.interactionBounds,
    scale: spec.scale,
    zoom: layout.zoom,
    offset: { left: layout.left, top: layout.top },
    dpr: layout.dpr,
  });
  if (!anchor) return null;

  const announcement = `${object.name}. Actions: ${object.actions.map((action) => action.label).join(', ')}`;

  return (
    <>
      <div role="status" aria-live="polite" className="sr-only">
        {announcement}
      </div>
      <Frame
        kind="plaque"
        className="pointer-events-none fixed z-20 px-3 py-1 font-pixel text-sf-sm"
        style={{ left: labelPosition.x, top: labelPosition.y, ...theme.label }}
        data-testid="object-label"
      >
        {object.name.toUpperCase()}
      </Frame>
      <Frame
        kind="panel"
        className="fixed z-20 flex -translate-x-1/2 gap-2 p-2"
        style={{ left: anchor.bottom.x, top: anchor.bottom.y, ...theme.panel }}
        data-testid="object-actions"
        onKeyDown={(e) => { handleMenuKey(e.key); }}
      >
        {object.actions.map((action, index) => (
          <Button
            key={action.id}
            ref={index === 0 ? firstButtonRef : undefined}
            variant="frame"
            style={theme.button}
            aria-label={`${action.label} ${object.name}`}
            onClick={() => performObjectAction(object.id, action.id)}
          >
            {action.label.toUpperCase()}
          </Button>
        ))}
      </Frame>
    </>
  );
}
