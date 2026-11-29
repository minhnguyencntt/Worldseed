import type { CSSProperties, ElementType, HTMLAttributes } from 'react';
import { cn } from '../../lib/utils';
import { buttonStateVars, panelFrame } from '../../theme/frameStyle';

export type FrameKind = 'bar' | 'panel' | 'plaque' | 'parchment' | 'slot';

export interface FrameProps extends HTMLAttributes<HTMLElement> {
  kind: FrameKind;
  as?: ElementType;
}

const panelInlineStyle: CSSProperties = {
  borderTop: `${panelFrame.borderWidthPx}px solid ${panelFrame.borderLight}`,
  borderLeft: `${panelFrame.borderWidthPx}px solid ${panelFrame.borderLight}`,
  borderBottom: `${panelFrame.borderWidthPx}px solid ${panelFrame.borderDark}`,
  borderRight: `${panelFrame.borderWidthPx}px solid ${panelFrame.borderDark}`,
  boxShadow: panelFrame.innerShadow,
  borderRadius: 0,
  ...(buttonStateVars as CSSProperties),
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
