import { useEffect, useRef, type RefObject } from 'react';
import type Phaser from 'phaser';
import { loadFonts } from '../theme/loadFonts';
import { useUiStore } from '../store/uiStore';

export interface PhaserHostProps {
  /** The game box element Phaser fits itself into (Scale.FIT). */
  parent: RefObject<HTMLElement | null>;
  scenes?: Phaser.Types.Scenes.SceneType[];
}

// Creates the Phaser game once in the game box and destroys it on unmount. It renders nothing:
// the box is sized by CSS and Scale.FIT sizes the canvas inside it.
export function PhaserHost({ parent, scenes }: PhaserHostProps) {
  const gameRef = useRef<Phaser.Game | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadFonts()
      .then(() => import('../phaser/createGame'))
      .then(({ createGame }) => {
        const box = parent.current;
        if (cancelled || gameRef.current || !box) return;
        gameRef.current = createGame(box, scenes ?? []);
        useUiStore.getState().setGame(gameRef.current);
      })
      .catch((error: unknown) => {
        console.error('PhaserHost: failed to create the game', error);
      });
    return () => {
      cancelled = true;
      useUiStore.getState().setGame(null);
      gameRef.current?.destroy(true);
      gameRef.current = null;
    };
    // Mount-once: one game instance per host, destroyed on unmount.
  }, []);

  return null;
}
