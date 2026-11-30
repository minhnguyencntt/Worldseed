import Phaser from 'phaser';
import type { RenderContext, RenderHandle, RenderSpriteSpec } from '@game/engine/renderContext';
import { OBJECT_SCALE, ROOM_OBJECT_SIZES, hasSpriteSize, spriteBounds } from '../layout/roomLayout';
import { applyObjectDepth } from './depthSort';
import { displayTextStyle } from './textStyles';

// Phaser-backed implementation of the engine's RenderContext for scene objects.
export function createPhaserRenderContext(
  scene: Phaser.Scene,
  resolveKey: (id: string) => string,
): RenderContext {
  return {
    createSprite(spec: RenderSpriteSpec): RenderHandle {
      const key = resolveKey(spec.key);
      const image = scene.add
        .image(spec.x, spec.y, key)
        .setOrigin(0)
        .setScale(OBJECT_SCALE)
        .setAlpha(1)
        .setVisible(true);
      // Size and depth use ROOM_OBJECT_SIZES when known; otherwise the loaded texture size.
      const size = ROOM_OBJECT_SIZES[spec.key] ?? { width: image.width, height: image.height };
      const bounds = spriteBounds({ x: spec.x, y: spec.y }, { x: 0, y: 0 }, OBJECT_SCALE, size);
      applyObjectDepth(image, spec.key, bounds);
      if (!scene.textures.exists(key)) {
        console.warn('[renderContext] missing texture', key, spec.key);
      }
      // The click area is the same rect in the image's own space, whose origin is its top-left corner.
      if (hasSpriteSize(spec.key)) {
        image.setInteractive(new Phaser.Geom.Rectangle(0, 0, bounds.width, bounds.height), Phaser.Geom.Rectangle.Contains);
        if (image.input) image.input.cursor = 'pointer';
      }

      const label = scene.add
        .text(spec.x, spec.y - 12, spec.label ?? '', { ...displayTextStyle, backgroundColor: '#000000' })
        .setDepth(image.depth + 1)
        .setVisible(false);

      let hoverCb: ((over: boolean) => void) | undefined;
      let clickCb: (() => void) | undefined;
      image.on(Phaser.Input.Events.POINTER_OVER, () => hoverCb?.(true));
      image.on(Phaser.Input.Events.POINTER_OUT, () => hoverCb?.(false));
      image.on(Phaser.Input.Events.POINTER_DOWN, () => clickCb?.());

      return {
        setVisible: (visible) => image.setVisible(visible),
        setHighlighted: (on) => (on ? image.setTint(0xffff66) : image.clearTint()),
        setLabelVisible: (on) => label.setVisible(on),
        onHover: (cb) => {
          hoverCb = cb;
        },
        onClick: (cb) => {
          clickCb = cb;
        },
        getBounds: () => image.getBounds(),
        destroy: () => {
          image.destroy();
          label.destroy();
        },
      };
    },
  };
}
