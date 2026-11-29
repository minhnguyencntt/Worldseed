import { buildInventorySlots } from '../lib/storyPanelData';
import { bodyTextStyle } from '../theme/fonts';

export interface InventoryTabProps {
  inventory: string[];
}

// Renders the slots from buildInventorySlots in array order. Colours come from the
// theme CSS variables the App root sets from the shared surface tokens.
export function InventoryTab({ inventory }: InventoryTabProps) {
  const slots = buildInventorySlots(inventory);
  return (
    <ul
      role='list'
      aria-label='Inventory'
      className="grid grid-cols-3 gap-2"
      style={{ color: 'var(--theme-text)', background: 'var(--theme-surface)' }}
    >
      {slots.map((slot, index) => (
        <li
          key={index}
          className="sf-frame-slot"
          data-slot={index}
          data-slot-index={index}
          data-empty={slot.id === null}
        >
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
              <span style={bodyTextStyle}>{slot.name}</span>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}
