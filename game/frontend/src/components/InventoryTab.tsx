import { useRef, useState } from 'react';
import { buildInventorySlots } from '../lib/storyPanelData';
import { bodyTextStyle } from '../theme/fonts';
import { ItemView } from './ItemView';
import { Button } from './ui/button';
import { Frame } from './ui/Frame';

export interface InventoryTabProps {
  inventory: string[];
}

// Renders the slots from buildInventorySlots in array order, each in a panel kit frame.
// Colours come from the theme CSS variables the App root sets from the shared surface tokens.
export function InventoryTab({ inventory }: InventoryTabProps) {
  const slots = buildInventorySlots(inventory);
  const [inspecting, setInspecting] = useState<string | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);
  const openerRef = useRef<HTMLButtonElement | null>(null);

  if (inspecting !== null) {
    return (
      <ItemView
        itemId={inspecting}
        onClose={() => {
          setInspecting(null);
          queueMicrotask(() => {
            openerRef.current?.focus();
            listRef.current?.focus();
          });
        }}
      />
    );
  }

  return (
    <ul
      ref={listRef}
      tabIndex={-1}
      role="list"
      aria-label="Inventory"
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(4, minmax(44px, 1fr))',
        gap: 8,
        listStyle: 'none',
        margin: 0,
        padding: 0,
        color: 'var(--theme-text)',
        background: 'var(--theme-surface)',
      }}
    >
      {slots.map((slot, index) => (
        <Frame
          key={index}
          as="li"
          kind="panel"
          data-slot={index}
          data-slot-index={index}
          data-testid="inventory-slot"
          data-state={slot.id === null ? 'empty' : 'filled'}
          data-empty={slot.id === null}
          style={{
            minWidth: 44,
            minHeight: 44,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 4,
            padding: 4,
            background: slot.id === null ? 'transparent' : undefined,
          }}
        >
          {slot.id !== null && (
            <>
              {slot.icon && (
                <img
                  src={slot.icon}
                  width={32}
                  height={32}
                  alt=""
                  style={{ imageRendering: 'pixelated' }}
                />
              )}
              <span style={{ ...bodyTextStyle, fontSize: 16 }}>{slot.name}</span>
              <Button
                type="button"
                variant="frame"
                style={{ ...bodyTextStyle, fontSize: 16, minWidth: 44, minHeight: 44 }}
                onClick={(event) => {
                  openerRef.current = event.currentTarget;
                  setInspecting(slot.id);
                }}
              >
                Inspect
              </Button>
            </>
          )}
        </Frame>
      ))}
    </ul>
  );
}
