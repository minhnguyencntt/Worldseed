import Phaser from 'phaser';
import type { RenderContext, RenderHandle, RenderSpriteSpec } from '@game/engine/renderContext';
import type { Box } from '../layout/roomLayout';
import { applyObjectDepth } from './depthSort';
import { displayTextStyle } from './textStyles';

function depthBoundsFor(spec: RenderSpriteSpec, image: Phaser.GameObjects.Image): Box {
  const b = spec.bounds;
  if (b) {
    return {
      x: spec.x + b.x * spec.scale,
      y: spec.y + b.y * spec.scale,
      width: b.width * spec.scale,
      height: b.height * spec.scale,
    };
  }
  return { x: spec.x, y: spec.y, width: image.displayWidth, height: image.displayHeight };
}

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
        .setScale(spec.scale);
      const bounds = depthBoundsFor(spec, image);
      applyObjectDepth(image, spec.key, bounds);
      if (spec.bounds) {
        const { x, y, width, height } = spec.bounds;
        image.setInteractive(new Phaser.Geom.Rectangle(x, y, width, height), Phaser.Geom.Rectangle.Contains);
        if (image.input) image.input.cursor = 'pointer';
      } else {
        image.setInteractive({ useHandCursor: true });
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
