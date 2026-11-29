// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { GameLayout } from '../src/components/GameLayout';

describe('GameLayout header slot', () => {
  afterEach(() => {
    cleanup();
  });

  it('header outside main: Given GameLayout with a header, a scene and a story, when rendered, then the header renders outside main and no aside exists', () => {
    // Given GameLayout rendered with header, scene and story nodes,
    // when the header test id is queried,
    // then it is not a descendant of the main column (the header spans the full window) and no aside element is rendered.
    const { container } = render(
      <GameLayout
        header={<div data-testid="hdr" />}
        scene={<div data-testid="scene-node" />}
        story={<div data-testid="story-node" />}
      />,
    );

    const main = container.querySelector('main');
    expect(main).not.toBeNull();
    expect(container.querySelector('aside')).toBeNull();

    const header = screen.getByTestId('hdr');
    expect((main as HTMLElement).contains(header)).toBe(false);
  });

  it('omitted header leaves layout unchanged: Given GameLayout without a header, when rendered, then scene and story nodes are present and no header node exists', () => {
    // Given GameLayout rendered with only scene and story nodes,
    // when the DOM is queried,
    // then the scene node and the story node are present,
    // and no element with the header test id is rendered.
    render(<GameLayout scene={<div data-testid="scene-node" />} story={<div data-testid="story-node" />} />);

    expect(screen.getByTestId('scene-node')).toBeInTheDocument();
    expect(screen.getByTestId('story-node')).toBeInTheDocument();
    expect(screen.queryByTestId('hdr')).toBeNull();
  });
});
