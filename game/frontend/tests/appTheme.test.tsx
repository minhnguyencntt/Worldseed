// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { themeVariables } from '../src/theme/cssVariables';
import { frameCssVariables } from '../src/theme/frameStyle';

// Every theme variable the App root must set: themeVariables plus frameCssVariables().
const expectedVariables: Record<string, string> = {
  ...(Object.fromEntries(Object.entries(themeVariables)) as Record<string, string>),
  ...frameCssVariables(),
};

// Shared log: each surface probe records the --theme-text value its nearest styled ancestor
// holds at layout time, i.e. before the browser paints the surface.
// The probe walks up from the surface to its nearest ancestor that sets --theme-text (App sets it on the
// root .contents wrapper) and records that value; an empty string means no ancestor carried the variable.
const { probeLog, nearestThemeText } = vi.hoisted(() => ({
  probeLog: { records: [] as string[] },
  nearestThemeText: (start: HTMLElement | null): string => {
    let node: HTMLElement | null = start;
    while (node) {
      const value = node.style.getPropertyValue('--theme-text');
      if (value !== '') return value;
      node = node.parentElement;
    }
    return '';
  },
}));

vi.mock('../src/components/IntroScreen', async () => {
  const { useLayoutEffect, useRef } = await import('react');
  return {
    IntroScreen: ({ onBegin }: { onBegin: () => void }) => {
      const ref = useRef<HTMLSpanElement>(null);
      useLayoutEffect(() => {
        probeLog.records.push(nearestThemeText(ref.current));
      }, []);
      return (
        <div>
          <span ref={ref} data-probe="intro" />
          <button type="button" onClick={onBegin}>Begin probe</button>
        </div>
      );
    },
  };
});

vi.mock('../src/components/HeaderOverlay', async () => {
  const { useLayoutEffect, useRef } = await import('react');
  return {
    HeaderOverlay: () => {
      const ref = useRef<HTMLSpanElement>(null);
      useLayoutEffect(() => {
        probeLog.records.push(nearestThemeText(ref.current));
      }, []);
      return <span ref={ref} data-probe="header" />;
    },
  };
});

vi.mock('../src/components/StoryPanel', async () => {
  const { useLayoutEffect, useRef } = await import('react');
  return {
    StoryPanel: () => {
      const ref = useRef<HTMLSpanElement>(null);
      useLayoutEffect(() => {
        probeLog.records.push(nearestThemeText(ref.current));
      }, []);
      return <span ref={ref} data-probe="story" />;
    },
  };
});

vi.mock('../src/components/ObjectOverlay', async () => {
  const { useLayoutEffect, useRef } = await import('react');
  return {
    ObjectOverlay: () => {
      const ref = useRef<HTMLSpanElement>(null);
      useLayoutEffect(() => {
        probeLog.records.push(nearestThemeText(ref.current));
      }, []);
      return <span ref={ref} data-probe="object" />;
    },
  };
});

// The canvas host and the Phaser scene are replaced: nothing starts a canvas or a network request.
vi.mock('../src/components/PhaserHost', () => ({ PhaserHost: () => null }));
vi.mock('../src/phaser/BootScene', () => ({ BootScene: class {} }));
vi.mock('../src/components/ContributionSheet', () => ({ ContributionSheet: () => null }));
vi.mock('../src/runtime/storage', () => ({
  readSaved: () => null,
  writeSaved: () => true,
}));
vi.mock('../src/api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/api/client')>();
  return {
    ...actual,
    getCurrentRound: vi.fn(() => Promise.resolve(null)),
  };
});

afterEach(() => {
  cleanup();
  probeLog.records.length = 0;
});

describe('App theme root', () => {
  it('probes record ancestor variables', () => {
    // Given the App renders in the intro state
    const { getByRole } = render(<App />);

    // When the game starts and the four surfaces mount
    fireEvent.click(getByRole('button', { name: 'Begin probe' }));

    // Then every surface saw a non-empty --theme-text on its nearest styled ancestor
    expect(probeLog.records).toHaveLength(4);
    for (const value of probeLog.records) {
      expect(value).not.toBe('');
    }
  });

  it('App root carries the exact 24 theme variables', () => {
    // Given the App is rendered
    const { container } = render(<App />);
    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toBe('contents');

    // Then its inline style holds exactly the 24 names and values
    const keys = Object.keys(expectedVariables);
    expect(keys).toHaveLength(24);
    expect(root.style.length).toBe(24);
    const actual = Array.from({ length: root.style.length }, (_, i) => root.style.item(i)).sort();
    expect(actual).toEqual([...keys].sort());
    for (const key of keys) {
      expect(expectedVariables[key], `value for ${key}`).toBeTruthy();
      expect(root.style.getPropertyValue(key)).toBe(expectedVariables[key]);
    }
  });
});
