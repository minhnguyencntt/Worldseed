import { useRef, useState } from 'react';
import manifestJson from '../../../public/assets/worlds/the-boys-room/manifest.json';
import { humaniseId } from '../lib/storyPanelData';
import { bodyTextStyle } from '../theme/fonts';
import { ItemView } from './ItemView';
import { Button } from './ui/button';
import { Frame } from './ui/Frame';

export interface ContainerPanelProps {
  items: string[];
  onClose: () => void;
}

const manifestAssets: { id: string; path: string }[] = manifestJson.assets;

function iconSrc(itemId: string): string | undefined {
  const entry = manifestAssets.find((asset) => asset.id === `item/${itemId}`);
  return entry ? `/assets/${entry.path}` : undefined;
}

export function ContainerPanel({ items, onClose }: ContainerPanelProps) {
  const [inspecting, setInspecting] = useState<string | null>(null);
  const openerRef = useRef<HTMLButtonElement | null>(null);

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
          return (
            <li key={id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {src && (
                <img src={src} width={32} height={32} alt="" style={{ imageRendering: 'pixelated' }} />
              )}
              <span style={{ ...bodyTextStyle, fontSize: 16, flex: 1 }}>{humaniseId(id)}</span>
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
            </li>
          );
        })}
      </ul>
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
