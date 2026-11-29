import Phaser from 'phaser';
import type { RenderContext, RenderHandle, RenderSpriteSpec } from '@game/engine/renderContext';
import { OBJECT_SCALE, spriteBounds } from '../layout/roomLayout';
import { applyObjectDepth } from './depthSort';
import { displayTextStyle } from './textStyles';

// Phaser-backed implementation of the engine's RenderContext for scene objects.
export function createPhaserRenderContext(
  scene: Phaser.Scene,
  resolveKey: (id: string) => string,
): RenderContext {
  return {
    createSprite(spec: RenderSpriteSpec): RenderHandle {
      const image = scene.add
        .image(spec.x, spec.y, resolveKey(spec.key))
        .setOrigin(0)
        .setScale(OBJECT_SCALE);
      // The drawn rect in room space: spriteBounds at the object position, origin top-left, one scale for every object.
      const bounds = spriteBounds({ x: spec.x, y: spec.y }, { x: 0, y: 0 }, OBJECT_SCALE, { width: image.width, height: image.height });
      applyObjectDepth(image, spec.key, bounds);
      // The click area is the same rect in the image's own space, whose origin is its top-left corner.
      image.setInteractive(new Phaser.Geom.Rectangle(0, 0, bounds.width, bounds.height), Phaser.Geom.Rectangle.Contains);
      if (image.input) image.input.cursor = 'pointer';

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
