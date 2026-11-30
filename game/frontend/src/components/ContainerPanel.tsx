import { useEffect, useRef, useState } from 'react';
import manifestJson from '../../../public/assets/worlds/the-boys-room/manifest.json';
import { humaniseId } from '../lib/storyPanelData';
import { world } from '../runtime/content';
import { bodyTextStyle } from '../theme/fonts';
import { ItemView } from './ItemView';
import { Button } from './ui/button';
import { Frame } from './ui/Frame';

export interface ContainerPanelProps {
  items: string[];
  onTake?: (itemId: string) => void;
  onClose: () => void;
}

const manifestAssets: { id: string; path: string }[] = manifestJson.assets;

function iconSrc(itemId: string): string | undefined {
  const entry = manifestAssets.find((asset) => asset.id === `item/${itemId}`);
  return entry ? `/assets/${entry.path}` : undefined;
}

export function ContainerPanel({ items, onTake, onClose }: ContainerPanelProps) {
  const [inspecting, setInspecting] = useState<string | null>(null);
  const openerRef = useRef<HTMLButtonElement | null>(null);

  // Escape closes the panel; while an item is inspected, the item view handles Escape itself.
  useEffect(() => {
    if (inspecting !== null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [inspecting, onClose]);

  if (inspecting !== null) {
    return (
      <ItemView
        itemId={inspecting}
        onClose={() => {
          setInspecting(null);
          queueMicrotask(() => openerRef.current?.focus());
        }}
      />
    );
  }

  return (
    <Frame
      kind="panel"
      role="dialog"
      aria-label="Container"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        padding: 8,
        maxWidth: '100%',
        maxHeight: '100%',
        overflowY: 'auto',
        boxSizing: 'border-box',
        color: 'var(--theme-text)',
        background: 'var(--theme-surface)',
      }}
    >
      <ul
        style={{
          listStyle: 'none',
          margin: 0,
          padding: 0,
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
        }}
      >
        {items.map((id) => {
          const src = iconSrc(id);
          const name = world.items?.find((i) => i.id === id)?.name ?? humaniseId(id);
          return (
            <li key={id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {src && (
                <img src={src} width={32} height={32} alt="" style={{ imageRendering: 'pixelated' }} />
              )}
              <span style={{ ...bodyTextStyle, fontSize: 16, flex: 1 }}>{name}</span>
              <Button
                type="button"
                variant="frame"
                style={{ ...bodyTextStyle, fontSize: 16, minWidth: 44, minHeight: 44 }}
                onClick={(event) => {
                  openerRef.current = event.currentTarget;
                  setInspecting(id);
                }}
              >
                Inspect
              </Button>
              <Button
                type="button"
                variant="frame"
                aria-label={`Take ${name}`}
                style={{ ...bodyTextStyle, fontSize: 16, minWidth: 44, minHeight: 44 }}
                onClick={() => onTake?.(id)}
              >
                Take
              </Button>
            </li>
          );
        })}
      </ul>
      {items.length === 0 && <p style={{ ...bodyTextStyle, fontSize: 16, margin: 0 }}>Empty</p>}
      <Button
        type="button"
        variant="frame"
        onClick={onClose}
        style={{ ...bodyTextStyle, fontSize: 16, minWidth: 44, minHeight: 44 }}
      >
        Close
      </Button>
    </Frame>
  );
}
