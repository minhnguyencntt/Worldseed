import { useEffect, useRef, useState } from 'react';
import { phaserToReact } from '../phaser/events';
import { play } from '../runtime/sfx';
import { useGameStore } from '../store/gameStore';
import { useUiStore } from '../store/uiStore';

export interface ActiveObject {
  activeId: string | null;
  // True when keyboard focus landed on the object, so its first action button should take focus.
  focusFirst: boolean;
}

// Hover previews the object under the pointer; keyboard focus and the last click keep its actions reachable.
export function useActiveObject(): ActiveObject {
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const focusedObjectId = useGameStore((s) => s.focusedObjectId);
  // The menuClose handler reads the active id as of the last render, so it can tell whether a menu was open.
  const activeIdRef = useRef<string | null>(null);
  // True from a walk start until its arrival or cancel: hover over the object does not open its menu mid-walk.
  const walkPending = useRef(false);

  useEffect(() => {
    const offWalkStart = phaserToReact.on('walkStart', () => {
      walkPending.current = true;
      // A stale hover or selection must not keep the menu open for the whole walk.
      setHoverId(null);
      setSelectedId(null);
    });
    const offWalkEnd = phaserToReact.on('walkEnd', () => {
      walkPending.current = false;
    });
    const offHover = phaserToReact.on('objectHover', ({ id }) => {
      if (walkPending.current) return;
      setHoverId(id);
    });
    const offClick = phaserToReact.on('objectClick', ({ id }) => setSelectedId(id));
    const offClose = phaserToReact.on('menuClose', () => setSelectedId(null));
    // Escape on document or window bubbles here. menu-close plays once per Escape while the menu is open, and never when muted.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (activeIdRef.current !== null && useUiStore.getState().soundEnabled) play('menu-close');
      setSelectedId(null);
      setHoverId(null);
      useGameStore.getState().setFocusedObject(null);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      offWalkStart();
      offWalkEnd();
      offHover();
      offClick();
      offClose();
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  // While a walk is pending, only the arrival focus can make an object active.
  const activeId = walkPending.current
    ? (focusedObjectId ?? null)
    : (hoverId ?? focusedObjectId ?? selectedId ?? null);
  activeIdRef.current = activeId;
  const focusFirst = focusedObjectId !== null && activeId === focusedObjectId;
  return { activeId, focusFirst };
}
