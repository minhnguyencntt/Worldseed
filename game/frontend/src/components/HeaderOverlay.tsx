import { useEffect, useState, type Ref } from 'react';
import { Volume2, VolumeX, Settings } from 'lucide-react';
import { useUiStore } from '../store/uiStore';
import { world } from '../runtime/content';
import { Button } from './ui/button';
import { Frame } from './ui/Frame';
import { HeaderMenu } from './HeaderMenu';
import { StartOverDialog } from './StartOverDialog';
import { fonts, surfaceColors, themePairs } from '../theme';
import { bodyTextStyle } from '../theme/fonts';
import {
  HEADER_CONTROL_MIN_PX,
  HEADER_EDGE_PX,
  HEADER_SUGGEST_MIN_PX,
  HEADER_TEXT_MIN_PX,
  PANE_BREAKPOINT_PX,
  PANE_GAP,
  headerLayout,
} from './canvasRect';
import { deriveSuggestState } from '../lib/suggestButtonState';
import { formatCountdown } from '../lib/countdown';

export interface HeaderOverlayProps {
  onSuggest?: () => void;
  suggestRef?: Ref<HTMLButtonElement>;
  worldTitle?: string;
  /** @deprecated StartOverDialog calls startOver; kept for callers. */
  onStartOver?: () => void;
}

function Countdown({ endsAt }: { endsAt: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return <span role="timer" style={{ fontFamily: fonts.display, fontSize: HEADER_TEXT_MIN_PX }}>{formatCountdown(endsAt, now)}</span>;
}

function roundStatusLabel(status: string): string {
  if (status === 'OPEN') return 'Open';
  if (status === 'CLOSED') return 'Closed';
  return status;
}

function headerPairStyle(id: string) {
  const pair = themePairs.find((entry) => entry.id === id);
  if (!pair || pair.surface !== 'header') {
    throw new Error(`theme is missing ${id}`);
  }
  if (pair.text !== 'text' && pair.text !== 'textAccent') {
    throw new Error(`${id} does not name a text token`);
  }
  if (pair.background !== 'background') {
    throw new Error(`${id} does not name a background token`);
  }
  const surface = surfaceColors[pair.surface];
  return {
    color: surface[pair.text],
    backgroundColor: surface[pair.background],
  };
}

export function HeaderOverlay({ onSuggest, suggestRef, worldTitle }: HeaderOverlayProps) {
  const title = worldTitle ?? world.title;
  const [startOverOpen, setStartOverOpen] = useState(false);
  const [viewportWidth, setViewportWidth] = useState(() => window.innerWidth);
  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  const layout = headerLayout(viewportWidth);
  const mobile = viewportWidth < PANE_BREAKPOINT_PX;
  const controlStyle = {
    minWidth: HEADER_CONTROL_MIN_PX,
    minHeight: HEADER_CONTROL_MIN_PX,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
  } as const;
  const headerText = headerPairStyle('header.text');
  const suggestButton = headerPairStyle('header.textAccent');
  const soundEnabled = useUiStore((s) => s.soundEnabled);
  const toggleSound = useUiStore((s) => s.toggleSound);
  const toggleSettings = useUiStore((s) => s.toggleSettings);
  const round = useUiStore((s) => s.round);
  const loading = useUiStore((s) => s.roundLoading);
  const error = useUiStore((s) => s.roundError);
  const loadRound = useUiStore((s) => s.loadRound);
  const openModal = useUiStore((s) => s.openModal);
  const suggest = deriveSuggestState(round ?? null);

  const handleSuggest = () => {
    if (!suggest.enabled) return;
    openModal('contribution');
    onSuggest?.();
  };

  const ordinaryLabelStyle = { ...bodyTextStyle, fontSize: HEADER_TEXT_MIN_PX } as const;

  const roundStatus = error ? (
    <>
      <span data-testid="round-pill" data-state="error" className="sf-pill shrink-0 whitespace-nowrap" style={{ color: headerText.color, backgroundColor: headerText.backgroundColor, fontFamily: fonts.display, fontSize: HEADER_TEXT_MIN_PX }}>
        <span role="alert" style={{ color: headerText.color, backgroundColor: headerText.backgroundColor, fontFamily: fonts.display, fontSize: HEADER_TEXT_MIN_PX }}>Round unavailable: {error}</span>
      </span>
      <Button type="button" variant="frame" className="shrink-0 whitespace-nowrap" onClick={() => { void loadRound(); }} style={{ color: headerText.color, backgroundColor: headerText.backgroundColor, ...ordinaryLabelStyle }}><span style={ordinaryLabelStyle}>Retry</span></Button>
    </>
  ) : loading ? (
    <span data-testid="round-pill" data-state="loading" className="sf-pill shrink-0 whitespace-nowrap" style={{ color: headerText.color, backgroundColor: headerText.backgroundColor, fontFamily: fonts.display, fontSize: HEADER_TEXT_MIN_PX }}>Loading round…</span>
  ) : round ? (
    <>
      <span data-testid="round-pill" data-state="ready" className="sf-pill shrink-0 whitespace-nowrap" style={{ color: headerText.color, fontFamily: fonts.display, fontSize: HEADER_TEXT_MIN_PX }}>
        <span data-testid="round-dot" data-status={round.status} className="sf-dot" aria-hidden="true" />
        <span style={{ fontFamily: fonts.display, fontSize: HEADER_TEXT_MIN_PX }}>{round.id}</span>
        <span data-status={round.status} style={ordinaryLabelStyle}>{roundStatusLabel(round.status)}</span>
      </span>
      {round.status === 'OPEN' ? (
        <span className="shrink-0 whitespace-nowrap" style={{ color: headerText.color, fontFamily: fonts.display, fontSize: HEADER_TEXT_MIN_PX }}>
          <Countdown endsAt={round.ends_at} />
        </span>
      ) : null}
    </>
  ) : (
    <span data-testid="round-pill" data-state="empty" className="sf-pill shrink-0 whitespace-nowrap" style={{ color: headerText.color, backgroundColor: headerText.backgroundColor, fontFamily: fonts.display, fontSize: HEADER_TEXT_MIN_PX }}><span style={{ fontSize: HEADER_TEXT_MIN_PX }}>No active round</span><span className="sr-only" style={{ fontSize: HEADER_TEXT_MIN_PX }}>No round</span></span>
  );

  const soundButton = (
    <Button type="button" variant="frame" aria-label="Toggle sound" aria-pressed={soundEnabled} onClick={toggleSound} style={{ ...controlStyle, fontFamily: fonts.display }}>
      {soundEnabled ? <Volume2 aria-hidden="true" className="h-4 w-4" /> : <VolumeX aria-hidden="true" className="h-4 w-4" />}
    </Button>
  );
  const settingsButton = (
    <Button type="button" variant="frame" aria-label="Settings" onClick={toggleSettings} style={{ ...controlStyle, fontFamily: fonts.display }}>
      <Settings aria-hidden="true" className="h-4 w-4" />
    </Button>
  );
  const startOverButton = (
    <Button type="button" variant="frame" className="shrink-0 whitespace-nowrap" onClick={() => setStartOverOpen(true)} style={{ ...controlStyle, color: suggestButton.color, backgroundColor: headerText.backgroundColor, ...ordinaryLabelStyle }}>
      <span style={ordinaryLabelStyle}>Start over</span>
    </Button>
  );

  return (
    <header
      data-testid="header-bar"
      data-ui-block="header"
      className="sf-frame-bar sf-brass-corners absolute inset-x-0 top-0 z-10 flex flex-nowrap items-center min-w-0 w-full h-full overflow-hidden gap-2"
      style={{
        top: 0,
        left: 0,
        right: 0,
        boxSizing: 'border-box',
        display: 'flex',
        alignItems: 'center',
        gap: PANE_GAP,
        padding: `0 ${HEADER_EDGE_PX}px`,
        backgroundColor: headerText.backgroundColor,
        color: headerText.color,
      }}
    >
      {!mobile ? <span className="sf-logo font-pixel shrink-0 whitespace-nowrap" style={{ color: headerText.color, fontFamily: fonts.display, fontSize: HEADER_TEXT_MIN_PX }}>StoryForge</span> : null}
      <div
        className="min-w-0 flex flex-col justify-center"
        style={{
          minWidth: 0,
          maxWidth: layout.titleMaxWidth ?? undefined,
          overflow: 'hidden',
        }}
      >
        <Frame
          kind="plaque"
          as="span"
          data-testid="header-world-name"
          className="min-w-0 truncate whitespace-nowrap px-3 py-1"
          style={{
            color: headerText.color,
            fontFamily: fonts.display,
            fontSize: HEADER_TEXT_MIN_PX,
            overflow: 'hidden',
            whiteSpace: 'nowrap',
            textOverflow: 'ellipsis',
            maxWidth: layout.titleMaxWidth ?? undefined,
          }}
        >
          {title}
        </Frame>
      </div>
      {mobile ? (
        // Phone: the round status stays in the same row as the title; it shrinks inside the header instead of wrapping.
        <div className="min-w-0 flex items-center overflow-hidden" style={{ gap: PANE_GAP }}>
          {roundStatus}
        </div>
      ) : (
        roundStatus
      )}
      <Button
        type="button"
        variant="gold"
        ref={suggestRef}
        className={mobile ? 'min-w-0 overflow-hidden' : 'shrink-0 whitespace-nowrap'}
        disabled={!suggest.enabled}
        aria-label="Suggest what happens next"
        aria-describedby={suggest.enabled ? undefined : 'suggest-reason'}
        onClick={handleSuggest}
        style={{
          ...controlStyle,
          minWidth: HEADER_SUGGEST_MIN_PX,
          backgroundColor: suggestButton.backgroundColor,
          color: suggestButton.color,
          ...ordinaryLabelStyle,
        }}
      >
        Suggest what happens next
      </Button>
      {!suggest.enabled && (
        <p
          id="suggest-reason"
          className={mobile ? 'min-w-0 truncate' : 'shrink-0 whitespace-nowrap'}
          style={{ color: headerText.color, fontFamily: fonts.display, fontSize: HEADER_TEXT_MIN_PX }}
        >
          {suggest.reason}
        </p>
      )}
      <div role="group" aria-label="Header controls" className="ml-auto flex items-center shrink-0 whitespace-nowrap" style={{ gap: PANE_GAP }}>
        {mobile ? (
          <HeaderMenu
            items={[
              { label: 'Suggest what happens next', onSelect: handleSuggest },
              { label: 'Toggle sound', onSelect: toggleSound },
              { label: 'Settings', onSelect: toggleSettings },
              { label: 'Start over', onSelect: () => setStartOverOpen(true) },
            ]}
          />
        ) : (
          <>
            {startOverButton}
            {soundButton}
            {settingsButton}
          </>
        )}
      </div>
      <StartOverDialog
        open={startOverOpen}
        onCancel={() => setStartOverOpen(false)}
        onConfirm={() => setStartOverOpen(false)}
      />
    </header>
  );
}
