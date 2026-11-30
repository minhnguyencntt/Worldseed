import { create } from 'zustand';
import { openContainer, takeItem, withRunDefaults } from '@game/state/runState';
import { useGameStore } from '../store/gameStore';
import { world } from './content';

// The container whose panel is showing; null when none is.
export const useOpenContainer = create<{ id: string | null; set: (id: string | null) => void }>()((set) => ({
  id: null,
  set: (id) => set({ id }),
}));

// The container's items minus the ones already taken.
export function visibleItems(w: { containers?: { id: string; items: string[] }[] }, containerId: string, takenItems: string[]): string[] {
  const container = w.containers?.find((c) => c.id === containerId);
  return (container?.items ?? []).filter((id) => !takenItems.includes(id));
}

// Opens the container that belongs to a scene object (the look_inside action); returns whether one exists.
export function openContainerForObject(objectId: string): boolean {
  const container = world.containers?.find((c) => c.objectId === objectId);
  if (!container) return false;
  useGameStore.getState().setState((prev) => openContainer(prev, container.id));
  useOpenContainer.getState().set(container.id);
  return true;
}

// Wires openContainer and takeItem to the game store; its setState notifies the session autosave.
export function useContainers() {
  const openId = useOpenContainer((s) => s.id);
  const state = useGameStore((s) => s.state);
  const taken = state ? withRunDefaults(state).takenItems : [];
  return {
    openId,
    items: openId ? visibleItems(world, openId, taken) : [],
    take: (itemId: string) => {
      if (openId) useGameStore.getState().setState((prev) => takeItem(prev, openId, itemId));
    },
    close: () => useOpenContainer.getState().set(null),
  };
}
