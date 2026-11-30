import { useState } from 'react';
import { Menu } from 'lucide-react';
import { bodyTextStyle } from '../theme/fonts';
import { HEADER_CONTROL_MIN_PX, HEADER_ICON_BUTTON_PX, HEADER_TEXT_MIN_PX, PANE_GAP } from './headerMetrics';
import { Button } from './ui/button';

export function HeaderMenu({ items, compact = false }: { items: { label: string; onSelect: () => void; pressed?: boolean }[]; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const itemLabelStyle = { ...bodyTextStyle, fontSize: HEADER_TEXT_MIN_PX } as const;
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
          ...itemLabelStyle,
          minWidth: HEADER_CONTROL_MIN_PX,
          minHeight: HEADER_CONTROL_MIN_PX,
          flexShrink: 0,
          paddingInline: compact ? 0 : 12,
          ...(compact ? { width: HEADER_ICON_BUTTON_PX, height: HEADER_ICON_BUTTON_PX } : {}),
          justifyContent: 'center',
          whiteSpace: 'nowrap',
          fontSize: HEADER_TEXT_MIN_PX,
        }}
      >
        <Menu aria-hidden="true" size={20} />
      </Button>
      {open ? (
        <div className="absolute right-0 top-full z-20 flex flex-col" style={{ gap: PANE_GAP }}>
          {items.map((item) => (
            <Button
              key={item.label}
              type="button"
              variant="frame"
              state="normal"
              aria-pressed={item.pressed}
              style={{ minHeight: HEADER_CONTROL_MIN_PX, height: HEADER_CONTROL_MIN_PX, ...itemLabelStyle }}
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
