// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Button, type ButtonState } from '../src/components/ui/button';
import { UI_KIT_SPEC } from '../src/ui-kit/uiKitSpec';

afterEach(() => {
  cleanup();
});

const cases: Array<[ButtonState, string]> = [
  ['normal', 'button-normal.png'],
  ['pressed', 'button-pressed.png'],
  ['disabled', 'button-disabled.png'],
];

describe('Button image states', () => {
  for (const [state, file] of cases) {
    it(`state ${state} renders ${file} as nine-slice with slice from UI_KIT_SPEC and minWidth 44`, () => {
      render(<Button state={state}>Start over</Button>);
      const el = screen.getByRole('button');
      const entry = UI_KIT_SPEC.find((e) => e.name === file.replace('.png', ''))!;
      expect(entry).toBeDefined();

      expect(el.style.borderImageSource).toContain(file);
      expect(el.style.borderImageSlice).toContain(String(entry.border.top));
      expect(el.style.minWidth).toBe('44px');
      expect(el.getAttribute('data-state')).toBe(state);
    });
  }

  it('disabled state sets the disabled attribute and shows the disabled image', () => {
    render(<Button state="disabled">Start over</Button>);
    const el = screen.getByRole('button');
    expect(el).toBeDisabled();
    expect(el.style.borderImageSource).toContain('button-disabled.png');
  });
});
