// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ContainerPanel } from '../src/components/ContainerPanel';
import { InventoryTab } from '../src/components/InventoryTab';
import manifestJson from '../../public/assets/worlds/the-boys-room/manifest.json';

const manifestSrc = (id: string) => {
  const entry = (manifestJson as { assets: { id: string; path: string }[] }).assets.find((a) => a.id === id);
  expect(entry, `manifest entry ${id}`).toBeDefined();
  return `/assets/${entry!.path}`;
};

function setViewport(w: number, h: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: w });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: h });
}

describe('item icons in panels', () => {
  afterEach(cleanup);

  it.each([[375, 812], [1440, 900]])('container panel and inventory show an img per item at %i x %i', (w, h) => {
    // Given one item and the viewport
    setViewport(w, h);
    const src = manifestSrc('item/dragons-book');

    // When the container panel renders it
    const { container, unmount } = render(<ContainerPanel items={['dragons-book']} onClose={() => {}} />);
    // Then one img carries the manifest-resolved icon URL
    const panelImgs = container.querySelectorAll('img');
    expect(panelImgs).toHaveLength(1);
    expect(panelImgs[0].getAttribute('src')).toBe(src);
    unmount();

    // And the Inventory tab does the same
    const tab = render(<InventoryTab inventory={['dragons-book']} />);
    const tabImgs = tab.container.querySelectorAll('img');
    expect(tabImgs).toHaveLength(1);
    expect(tabImgs[0].getAttribute('src')).toBe(src);
    expect(screen.getByRole('list', { name: 'Inventory' })).toBeTruthy();
  });
});
