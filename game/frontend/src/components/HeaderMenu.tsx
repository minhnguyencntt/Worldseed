import { useState } from 'react';
import { HEADER_CONTROL_MIN_PX, PANE_GAP } from './canvasRect';
import { Button } from './ui/button';

export function HeaderMenu({ items }: { items: { label: string; onSelect: () => void }[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative shrink-0">
      <Button
        type="button"
        variant="frame"
        aria-label="Menu"
        aria-expanded={open}
        state={open ? 'pressed' : 'normal'}
        onClick={() => setOpen((value) => !value)}
        style={{
          minWidth: HEADER_CONTROL_MIN_PX,
          minHeight: HEADER_CONTROL_MIN_PX,
          width: HEADER_CONTROL_MIN_PX,
          height: HEADER_CONTROL_MIN_PX,
        }}
      >
        Menu
      </Button>
      {open ? (
        <div role="menu" className="absolute right-0 top-full z-20 flex flex-col" style={{ gap: PANE_GAP }}>
          {items.map((item) => (
            <Button
              key={item.label}
              type="button"
              variant="frame"
              role="menuitem"
              state="normal"
              style={{ minHeight: HEADER_CONTROL_MIN_PX, height: HEADER_CONTROL_MIN_PX }}
              onClick={() => {
                item.onSelect();
                setOpen(false);
              }}
            >
              {item.label}
            </Button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
