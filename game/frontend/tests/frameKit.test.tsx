// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as uiFrames from '../src/art/uiFrames';
import { FRAME_KIT } from '../src/art/uiFrames';
import { UI_KIT_SPEC } from '../src/ui-kit/uiKitSpec';
import { Button, type ButtonState } from '../src/components/ui/button';
import { Frame } from '../src/components/ui/Frame';
import { GameLayout } from '../src/components/GameLayout';
import { HeaderOverlay } from '../src/components/HeaderOverlay';
import { StoryPanel } from '../src/components/StoryPanel';
import { useUiStore } from '../src/store/uiStore';
import { useGameStore } from '../src/store/gameStore';

vi.mock('phaser', () => ({ default: { AUTO: 0, Scale: { FIT: 3, CENTER_BOTH: 1 }, Game: class {}, Scene: class {} } }));
vi.mock('../src/phaser/createGame', () => ({
  createGame: vi.fn(() => ({ scale: { displaySize: { width: 0, height: 0 } }, destroy: vi.fn() })),
}));
vi.mock('../src/phaser/BootScene', () => ({ BootScene: class BootScene {} }));
vi.mock('../src/theme/loadFonts', () => ({ loadFonts: vi.fn(() => Promise.resolve()) }));
vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });

describe('frame kit', () => {
  afterEach(() => {
    cleanup();
  });

  it('frame classes use border-image and pixelated', () => {
    // Given the frame kit generator exported from the frame sources,
    // when frameComponentClasses is called,
    // then each sf-frame class is pixelated with a border-image from its FRAME_KIT file and slice,
    // and the sf-btn states carry distinct border-image values.
    const frameComponentClasses = (uiFrames as Record<string, unknown>).frameComponentClasses;
    expect(typeof frameComponentClasses, 'frameComponentClasses must be exported from src/art/uiFrames').toBe('function');

    const classes = (frameComponentClasses as () => Record<string, Record<string, string>>)();

    for (const name of ['bar', 'panel', 'plaque', 'parchment', 'slot']) {
      const entry = FRAME_KIT.find((f) => f.file === name);
      expect(entry, `FRAME_KIT entry for ${name}`).toBeDefined();
      const rule = classes[`.sf-frame-${name}`];
      expect(rule, `.sf-frame-${name} rule`).toBeDefined();
      expect(rule.imageRendering).toBe('pixelated');
      expect(rule.borderImage).toContain(name);
      expect(rule.borderImage).toContain(String(entry!.slice));
    }

    const selectors = ['.sf-btn', '.sf-btn:disabled', ".sf-btn[data-state='hover']", ".sf-btn[data-state='pressed']"];
    for (const selector of selectors) {
      expect(classes[selector], `${selector} rule`).toBeDefined();
      expect(classes[selector].borderImage, `${selector} borderImage`).toBeDefined();
    }
    const values = selectors.map((s) => classes[s]?.borderImage);
    expect(new Set(values).size).toBe(selectors.length);
  });

  it('button shows three states', () => {
    // Given a frame Button rendered in each of the three states,
    // when it is rendered,
    // then each has the sf-btn class and its data-state, the disabled one is disabled,
    // and a Frame of kind panel carries the sf-frame-panel class.
    const states: ButtonState[] = ['normal', 'pressed', 'disabled'];
    for (const state of states) {
      const { unmount } = render(
        <Button variant="frame" state={state}>
          {state}
        </Button>,
      );
      const button = screen.getByRole('button', { name: state });
      expect(button).toHaveClass('sf-btn');
      expect(button).toHaveAttribute('data-state', state);
      if (state === 'disabled') {
        expect(button).toBeDisabled();
      } else {
        expect(button).not.toBeDisabled();
      }
      unmount();
    }

    const { container } = render(<Frame kind="panel">Panel</Frame>);
    expect(container.firstElementChild).toHaveClass('sf-frame-panel');
  });

  it('game screen components apply the kit', () => {
    // Given the game layout, header overlay and story panel rendered with the kit props,
    // when they are rendered,
    // then the centered story dialog is a sf-frame-panel, the header is a sf-frame-bar with an sf-btn Settings button,
    // the story panel root is a sf-frame-panel without the legacy bg-stone-900 or border-amber-900 classes,
    // the Story pane has no Event log region, every inventory slot is a sf-frame-slot,
    // and the Dialogue region is a sf-frame-parchment.
    useUiStore.setState({ drawerOpen: false, soundEnabled: true });

    // A phone-sized viewport puts GameLayout in its stacked branch, which renders the story-dialog wrapper.
    const prevW = window.innerWidth;
    const prevH = window.innerHeight;
    window.innerWidth = 390;
    window.innerHeight = 844;
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    try {
      const layout = render(
        <GameLayout header={<div>Header</div>} scene={<div>Scene</div>} story={<div>Story</div>} />,
      );
      expect(layout.getByTestId('story-dialog')).toHaveClass('sf-frame-panel');
      layout.unmount();
    } finally {
      window.innerWidth = prevW;
      window.innerHeight = prevH;
    }

    const header = render(<HeaderOverlay worldTitle="W" />);
    const bar = header.container.querySelector('header');
    expect(bar).toHaveClass('sf-frame-bar');
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    expect(screen.getByRole('button', { name: 'Settings' })).toHaveClass('sf-btn');
    header.unmount();

    // The store supplies the story: the bundled 'intro' node (speaker 'boy') and one inventory item.
    useGameStore.getState().hydrate();
    useGameStore.getState().setState((prev) => ({ ...prev, inventory: ['key'] }));
    const story = render(<StoryPanel />);
    const root = story.container.firstElementChild as HTMLElement;
    expect(root).toHaveClass('sf-frame-panel');
    expect(root.className).not.toContain('bg-stone-900');
    expect(root.className).not.toContain('border-amber-900');
    expect(screen.queryByRole('region', { name: 'Event log' })).toBeNull();
    const inventory = screen.getByRole('region', { name: 'Inventory' });
    const slots = within(inventory).getAllByRole('listitem');
    expect(slots).toHaveLength(6);
    for (const slot of slots) {
      expect(slot).toHaveClass('sf-frame-slot');
    }
    expect(screen.getByRole('region', { name: 'Dialogue' })).toHaveClass('sf-frame-parchment');
    story.unmount();
  });

  const setViewport = (w: number, h: number) => {
    window.innerWidth = w;
    window.innerHeight = h;
  };

  it('panel frame uses panel-normal nine-slice from UI_KIT_SPEC', () => {
    // Given a panel Frame at 375x812, then its border image is panel-normal with the UI_KIT_SPEC border.
    setViewport(375, 812);
    const spec = UI_KIT_SPEC.find((e) => e.name === 'panel-normal')!;
    const { container } = render(<Frame kind="panel">P</Frame>);
    const el = container.firstElementChild as HTMLElement;
    expect(el.style.borderImageSource).toContain('panel-normal.png');
    expect(el.style.borderImageSlice).toBe(String(spec.border.top));
    expect(el.style.borderImageWidth).toBe('1');
    expect(el.style.borderWidth).toBe(`${spec.border.top}px`);
  });

  it('normal button draws button-normal', () => {
    // Given a Button with no state at 375x812, then it draws button-normal and is 44px tall at least.
    setViewport(375, 812);
    render(<Button>Go</Button>);
    const b = screen.getByRole('button', { name: 'Go' });
    expect(b.style.borderImageSource).toContain('button-normal.png');
    expect(b.style.minHeight).toBe('44px');
  });

  it('pressed button draws button-pressed', () => {
    // Given a pressed Button, then it draws button-pressed.
    setViewport(375, 812);
    render(<Button state="pressed">Go</Button>);
    expect(screen.getByRole('button', { name: 'Go' }).style.borderImageSource).toContain('button-pressed.png');
  });

  it('disabled button shows button-disabled', () => {
    // Given a disabled Button, then it draws button-disabled and carries the disabled attribute.
    setViewport(375, 812);
    render(<Button disabled>Go</Button>);
    const b = screen.getByRole('button', { name: 'Go' });
    expect(b.style.borderImageSource).toContain('button-disabled.png');
    expect(b).toBeDisabled();
  });

  it('tab button draws tab image', () => {
    // Given a tab variant Button at 1440x900, then it draws tab.png.
    setViewport(1440, 900);
    render(<Button variant="tab">Tab</Button>);
    expect(screen.getByRole('button', { name: 'Tab' }).style.borderImageSource).toContain('tab.png');
  });
});

describe('frameKit', () => {
  afterEach(cleanup);

  it('panel frames resolve to served files', async () => {
    // Given Frame rendered for each panel-* kind, then each /assets/ui/panel-*.png exists in game/public/assets/ui.
    const fsm = await import('node:fs');
    const pathm = await import('node:path');
    const panelNames = UI_KIT_SPEC.map((e) => e.name).filter((n) => n.startsWith('panel-'));
    expect(panelNames.length).toBeGreaterThan(0);
    for (const kind of ['bar', 'panel', 'plaque', 'parchment', 'slot'] as const) {
      const { unmount } = render(<Frame kind={kind} data-testid="f" />);
      const src = screen.getByTestId('f').style.borderImageSource;
      const m = /\/assets\/ui\/(panel-[a-z]+)\.png/.exec(src);
      expect(m, `${kind} uses a panel-* picture`).not.toBeNull();
      expect(panelNames).toContain(m![1]);
      unmount();
    }
    for (const n of panelNames) {
      expect(fsm.existsSync(pathm.resolve(__dirname, '../../public/assets/ui', `${n}.png`))).toBe(true);
    }
  });
});
