import type { CSSProperties, ElementType, HTMLAttributes } from 'react';
import { cn } from '../../lib/utils';
import { UI_KIT_SPEC } from '../../ui-kit/uiKitSpec';

export type FrameKind = 'bar' | 'panel' | 'plaque' | 'parchment' | 'slot' | 'tab';

export interface FrameProps extends HTMLAttributes<HTMLElement> {
  kind: FrameKind;
  as?: ElementType;
}

// Kit picture each frame kind draws as its nine-slice border. Kinds without their own picture use panel-normal.
const FRAME_IMAGE: Record<FrameKind, string> = {
  bar: 'panel-normal',
  panel: 'panel-normal',
  plaque: 'panel-normal',
  parchment: 'panel-normal',
  slot: 'panel-normal',
  tab: 'tab',
};

/**
 * Nine-slice border style for a kit picture, read from UI_KIT_SPEC.
 * The border-image-width is unitless, so it multiplies the border-width; the border-width is 1px
 * so the drawn border is the spec width in pixels. All kit pictures use one border width on every side.
 */
export function nineSliceStyle(name: string): CSSProperties {
  const spec = UI_KIT_SPEC.find((entry) => entry.name === name);
  if (!spec) return {};
  return {
    borderImageSource: `url(/assets/ui/${name}.png)`,
    borderImageSlice: String(spec.border.top),
    borderImageWidth: String(spec.border.top),
    borderImageRepeat: 'stretch',
    borderStyle: 'solid',
    borderWidth: '1px',
    background: 'transparent',
  };
}

export function Frame({ kind, as: Tag = 'div', className, style, ...props }: FrameProps) {
  return (
    <Tag
      className={cn(`sf-frame-${kind}`, className)}
      data-frame={kind}
      style={{ ...nineSliceStyle(FRAME_IMAGE[kind]), ...style }}
      {...props}
    />
  );
}
