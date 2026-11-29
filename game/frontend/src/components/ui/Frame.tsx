import type { CSSProperties, ElementType, HTMLAttributes } from 'react';
import { cn } from '../../lib/utils';
import { panelFrame } from '../../theme/frameStyle';

export type FrameKind = 'bar' | 'panel' | 'plaque' | 'parchment' | 'slot';

export interface FrameProps extends HTMLAttributes<HTMLElement> {
  kind: FrameKind;
  as?: ElementType;
}

// Colours come from the CSS variables App sets on its root (frameCssVariables), never inline literals.
const panelInlineStyle: CSSProperties = {
  borderTop: `${panelFrame.borderWidthPx}px solid var(--frame-border-light)`,
  borderLeft: `${panelFrame.borderWidthPx}px solid var(--frame-border-light)`,
  borderBottom: `${panelFrame.borderWidthPx}px solid var(--frame-border-dark)`,
  borderRight: `${panelFrame.borderWidthPx}px solid var(--frame-border-dark)`,
  boxShadow: 'var(--frame-inner-shadow)',
  borderRadius: 0,
};

export function Frame({ kind, as: Tag = 'div', className, style, ...props }: FrameProps) {
  return (
    <Tag
      className={cn(`sf-frame-${kind}`, className)}
      data-frame={kind}
      style={{ ...panelInlineStyle, ...style }}
      {...props}
    />
  );
}
