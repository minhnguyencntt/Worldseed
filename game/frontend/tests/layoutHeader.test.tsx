// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameLayout } from '../src/components/GameLayout';
import { HeaderOverlay } from '../src/components/HeaderOverlay';
import { HEADER_HEIGHT } from '../src/components/canvasRect';
import { useUiStore } from '../src/store/uiStore';

// PhaserHost is replaced with a stub so no canvas or Phaser game starts.
vi.mock('../src/components/PhaserHost', () => ({
  PhaserHost: () => <div data-testid="phaser-host-stub" />,
}));
vi.mock('phaser', () => ({
  default: { AUTO: 0, Scale: { FIT: 3, CENTER_BOTH: 1 }, Game: class {}, Scene: class {} },
}));

// Matches the other layout tests: the docked placement is driven by the viewport size.
function setViewport(width: number, height: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: height });
}

describe('GameLayout header slot with HeaderOverlay', () => {
  beforeEach(() => {
    setViewport(1280, 800);
    useUiStore.setState(useUiStore.getInitialState(), true);
  });

  afterEach(() => {
    cleanup();
  });

  it('header slot height: Given GameLayout with HeaderOverlay as the header, when rendered, then the header slot is HEADER_HEIGHT px tall', () => {
    // Given GameLayout rendered with HeaderOverlay, a stubbed PhaserHost scene and a story node,
    // when the header slot is queried,
    // then its inline height is HEADER_HEIGHT px.
    render(
      <GameLayout
        header={<HeaderOverlay />}
        scene={<div data-testid="phaser-host-stub" />}
        story={<div data-testid="story-node" />}
      />,
    );

    expect(screen.getByTestId('header-slot').style.height).toBe(`${HEADER_HEIGHT}px`);
  });

  it('header slot holds one HeaderOverlay: Given GameLayout with HeaderOverlay, when rendered, then exactly one banner sits inside the header slot', () => {
    // Given GameLayout rendered with HeaderOverlay as the header,
    // when the banner role elements inside the header slot are queried,
    // then there is exactly one, which is the HeaderOverlay header bar.
    render(
      <GameLayout
        header={<HeaderOverlay />}
        scene={<div data-testid="phaser-host-stub" />}
        story={<div data-testid="story-node" />}
      />,
    );

    expect(within(screen.getByTestId('header-slot')).getAllByRole('banner')).toHaveLength(1);
  });

  it('header slot position: Given GameLayout with HeaderOverlay, when rendered, then the header slot is a full-width sibling outside the main column and the scene stays inside main', () => {
    // Given GameLayout rendered with HeaderOverlay, a scene and a story node,
    // when the header slot's parent and the main column are read,
    // then the header slot is outside main, is a direct child of the layout root,
    // and the scene is inside main.
    const { container } = render(
      <GameLayout
        header={<HeaderOverlay />}
        scene={<div data-testid="phaser-host-stub" />}
        story={<div data-testid="story-node" />}
      />,
    );

    const main = container.querySelector('main') as HTMLElement;
    const headerSlot = screen.getByTestId('header-slot');
    expect(main.contains(headerSlot)).toBe(false);
    expect(headerSlot.parentElement).toBe(container.firstElementChild);
    expect(main.contains(screen.getByTestId('phaser-host-stub'))).toBe(true);
  });

  it('fills the slot: Given GameLayout with HeaderOverlay as the header, when rendered, then the header root has class h-full and no inline height', () => {
    // Given GameLayout rendered with HeaderOverlay as the header,
    // when the banner inside the header slot is queried,
    // then the banner has class h-full and an empty inline height,
    // so the header root fills the HEADER_HEIGHT slot instead of setting its own height.
    render(
      <GameLayout
        header={<HeaderOverlay />}
        scene={<div data-testid="phaser-host-stub" />}
        story={<div data-testid="story-node" />}
      />,
    );

    const header = within(screen.getByTestId('header-slot')).getByRole('banner');
    expect(header).toHaveClass('h-full');
    expect(header.style.height).toBe('');
  });
});

describe('GameLayout header at 375x812 and 1440x900', () => {
  afterEach(() => {
    cleanup();
  });

  function renderLayout() {
    return render(
      <GameLayout
        header={<HeaderOverlay />}
        scene={<div data-testid="phaser-host-stub" />}
        story={<div data-testid="story-node" />}
      />,
    );
  }

  it('375x812: header slot is HEADER_HEIGHT tall, title maxWidth is 203, Menu is present and no inline sound, settings or Start over', () => {
    setViewport(375, 812);
    useUiStore.setState(useUiStore.getInitialState(), true);
    renderLayout();

    expect(screen.getByTestId('header-slot').style.height).toBe(`${HEADER_HEIGHT}px`);
    expect(screen.getByTestId('header-world-name').style.maxWidth).toBe('203px');
    expect(screen.getByRole('button', { name: 'Menu' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Toggle sound' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Settings' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Start over' })).toBeNull();
  });

  it('1440x900: header slot is HEADER_HEIGHT tall, no Menu, and sound, settings and Start over are inline', () => {
    setViewport(1440, 900);
    useUiStore.setState(useUiStore.getInitialState(), true);
    renderLayout();

    expect(screen.getByTestId('header-slot').style.height).toBe(`${HEADER_HEIGHT}px`);
    expect(screen.queryByRole('button', { name: 'Menu' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Toggle sound' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Settings' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start over' })).toBeInTheDocument();
  });
});

