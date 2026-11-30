// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { Button, type ButtonState } from '../src/components/ui/button';
import { UI_KIT_SPEC } from '../src/ui-kit/uiKitSpec';

afterEach(() => {
  cleanup();
});

function assertNineSlice(state: ButtonState, file: string) {
  render(<Button state={state}>Start over</Button>);
  const el = screen.getByRole('button');
  const entry = UI_KIT_SPEC.find((e) => e.name === file.replace('.png', ''))!;
  expect(entry).toBeDefined();

  expect(el.style.borderImageSource).toContain(file);
  expect(el.style.borderImageSlice).toContain(String(entry.border.top));
  expect(el.style.minWidth).toBe('44px');
  expect(el.getAttribute('data-state')).toBe(state);
}

describe('Button image states', () => {
  it('state normal renders button-normal.png as nine-slice with slice from UI_KIT_SPEC and minWidth 44', () => {
    assertNineSlice('normal', 'button-normal.png');
  });

  it('state pressed renders button-pressed.png as nine-slice with slice from UI_KIT_SPEC and minWidth 44', () => {
    assertNineSlice('pressed', 'button-pressed.png');
  });

  it('state disabled renders button-disabled.png as nine-slice with slice from UI_KIT_SPEC and minWidth 44', () => {
    assertNineSlice('disabled', 'button-disabled.png');
  });

  it('disabled state sets the disabled attribute and shows the disabled image', () => {
    render(<Button state="disabled">Start over</Button>);
    const el = screen.getByRole('button');
    expect(el).toBeDisabled();
    expect(el.style.borderImageSource).toContain('button-disabled.png');
  });
});

describe('uiButton', () => {
  it('button images exist in the served folder', () => {
    // Given Button in normal, pressed and disabled states, then each border-image URL names a file in game/public/assets/ui.
    for (const state of ['normal', 'pressed', 'disabled'] as ButtonState[]) {
      const { unmount } = render(<Button state={state}>Go</Button>);
      const src = screen.getByRole('button').style.borderImageSource;
      expect(src).toContain(`/assets/ui/button-${state}.png`);
      expect(fs.existsSync(path.resolve(__dirname, '../../public/assets/ui', `button-${state}.png`))).toBe(true);
      unmount();
    }
  });
});
