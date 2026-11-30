import { useEffect, useState } from 'react';
import manifestJson from '../../../public/assets/worlds/the-boys-room/manifest.json';
import { humaniseId } from '../lib/storyPanelData';
import { bodyTextStyle } from '../theme/fonts';
import { Button } from './ui/button';
import { Frame } from './ui/Frame';

export interface ItemViewProps {
  itemId: string;
  onClose: () => void;
}

type ItemCatalogEntry = {
  name: string;
  description: string;
  pages?: string[];
};

// Item copy shown in the inspect view. Pages drive the Page N of M controls when present.
const ITEM_CATALOG: Record<string, ItemCatalogEntry> = {
  'dragons-book': {
    name: 'Dragons Book',
    description: 'A worn adventure book filled with pencil sketches of dragons.',
    pages: [
      'The first page shows a sleeping dragon curled around a mountain peak.',
      'The last page maps a hidden door behind a bookshelf in a boy\'s room.',
    ],
  },
};

const manifestAssets: { id: string; path: string }[] = manifestJson.assets;

function pictureSrc(itemId: string): string | undefined {
  const entry = manifestAssets.find((asset) => asset.id === `item-picture:${itemId}`);
  return entry ? `/assets/${entry.path}` : undefined;
}

const controlStyle = {
  ...bodyTextStyle,
  fontSize: 16,
  minWidth: 44,
  minHeight: 44,
} as const;

export function ItemView({ itemId, onClose }: ItemViewProps) {
  const catalog = ITEM_CATALOG[itemId];
  const name = catalog?.name ?? humaniseId(itemId);
  const description = catalog?.description ?? '';
  const pages = catalog?.pages;
  const pageCount = pages?.length ?? 0;
  const [page, setPage] = useState(1);
  const picture = pictureSrc(itemId);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <Frame
      kind="panel"
      data-testid="item-view"
      role="dialog"
      aria-label={name}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        padding: 8,
        maxWidth: '100%',
        maxHeight: '100%',
        overflow: 'hidden',
        color: 'var(--theme-text)',
        background: 'var(--theme-surface)',
        boxSizing: 'border-box',
      }}
    >
      {picture && (
        <img
          src={picture}
          alt={name}
          width={64}
          height={64}
          style={{ imageRendering: 'pixelated', alignSelf: 'center', flexShrink: 0 }}
        />
      )}
      <h2 style={{ ...bodyTextStyle, fontSize: 16, margin: 0 }}>{name}</h2>
      <p data-testid="item-description" style={{ ...bodyTextStyle, fontSize: 16, margin: 0 }}>
        {description}
      </p>
      {pageCount > 0 && (
        <p style={{ ...bodyTextStyle, fontSize: 16, margin: 0 }}>{pages![page - 1]}</p>
      )}
      {pageCount > 0 && (
        <p style={{ ...bodyTextStyle, fontSize: 16, margin: 0 }}>{`Page ${page} of ${pageCount}`}</p>
      )}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
        {pageCount > 0 && (
          <>
            <Button
              type="button"
              variant="frame"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              style={controlStyle}
            >
              Back
            </Button>
            <Button
              type="button"
              variant="frame"
              disabled={page >= pageCount}
              onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
              style={controlStyle}
            >
              Next
            </Button>
          </>
        )}
        <Button type="button" variant="frame" onClick={onClose} style={controlStyle}>
          Close
        </Button>
      </div>
    </Frame>
  );
}
