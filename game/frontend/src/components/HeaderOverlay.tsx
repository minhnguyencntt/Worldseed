import { useEffect, useState, type Ref } from 'react';
import { Volume2, VolumeX, Settings } from 'lucide-react';
import { useUiStore } from '../store/uiStore';
import { world } from '../runtime/content';
import { Button } from './ui/button';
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
} from './headerMetrics';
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
  return <span role="timer" style={{ fontFamily: fonts.display, fontSize: HEADER_TEXT_MIN_PX, lineHeight: bodyTextStyle.lineHeight, whiteSpace: 'nowrap' }}>{formatCountdown(endsAt, now)}</span>;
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
  const mobile = viewportWidth < PANE_BREAKPOINT_PX;
  const controlStyle = {
    minWidth: HEADER_CONTROL_MIN_PX,
    minHeight: HEADER_CONTROL_MIN_PX,
    flexShrink: 0,
    width: 'auto',
    lineHeight: bodyTextStyle.lineHeight,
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

  const ordinaryLabelStyle = { ...bodyTextStyle, fontSize: HEADER_TEXT_MIN_PX, lineHeight: bodyTextStyle.lineHeight } as const;

  const roundStatus = error ? (
    <>
      <span data-testid="round-pill" data-state="error" className="sf-pill min-w-0" style={{ color: headerText.color, backgroundColor: headerText.backgroundColor, fontFamily: fonts.display, fontSize: HEADER_TEXT_MIN_PX, lineHeight: bodyTextStyle.lineHeight, whiteSpace: 'nowrap' }}>
        <span role="alert" style={{ color: headerText.color, backgroundColor: headerText.backgroundColor, fontFamily: fonts.display, fontSize: HEADER_TEXT_MIN_PX, lineHeight: bodyTextStyle.lineHeight, whiteSpace: 'nowrap' }}>Round unavailable: {error}</span>
      </span>
      <Button type="button" variant="frame" className="shrink-0 whitespace-nowrap" onClick={() => { void loadRound(); }} style={{ color: headerText.color, backgroundColor: headerText.backgroundColor, ...ordinaryLabelStyle }}><span style={ordinaryLabelStyle}>Retry</span></Button>
    </>
  ) : loading ? (
    <span data-testid="round-pill" data-state="loading" className="sf-pill min-w-0" style={{ color: headerText.color, backgroundColor: headerText.backgroundColor, fontFamily: fonts.display, fontSize: HEADER_TEXT_MIN_PX, lineHeight: bodyTextStyle.lineHeight, whiteSpace: 'nowrap' }}>Loading round…</span>
  ) : round ? (
    <>
      <span data-testid="round-pill" data-state="ready" className="sf-pill min-w-0" style={{ color: headerText.color, fontFamily: fonts.display, fontSize: HEADER_TEXT_MIN_PX, lineHeight: bodyTextStyle.lineHeight, whiteSpace: 'nowrap' }}>
        <span data-testid="round-dot" data-status={round.status} className="sf-dot" aria-hidden="true" />
        {!mobile ? <span style={{ fontFamily: fonts.display, fontSize: HEADER_TEXT_MIN_PX, lineHeight: bodyTextStyle.lineHeight, whiteSpace: 'nowrap' }}>{round.id}</span> : null}
        <span data-status={round.status} style={ordinaryLabelStyle}>{roundStatusLabel(round.status)}</span>
      </span>
      {round.status === 'OPEN' && !mobile ? (
        <span className="min-w-0" style={{ color: headerText.color, fontFamily: fonts.display, fontSize: HEADER_TEXT_MIN_PX, lineHeight: bodyTextStyle.lineHeight, whiteSpace: 'nowrap' }}>
          <Countdown endsAt={round.ends_at} />
        </span>
      ) : null}
    </>
  ) : (
    <span data-testid="round-pill" data-state="empty" className="sf-pill min-w-0" style={{ color: headerText.color, backgroundColor: headerText.backgroundColor, fontFamily: fonts.display, fontSize: HEADER_TEXT_MIN_PX, lineHeight: bodyTextStyle.lineHeight, whiteSpace: 'nowrap' }}><span id="round-status-empty" style={{ fontSize: HEADER_TEXT_MIN_PX, lineHeight: bodyTextStyle.lineHeight, whiteSpace: 'nowrap' }}>{mobile ? 'No round' : 'No active round'}</span></span>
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
      className="sf-frame-bar sf-brass-corners relative z-10 flex flex-nowrap items-center min-w-0 w-full gap-2"
      style={{
        boxSizing: 'border-box',
        display: 'flex',
        flexWrap: 'nowrap',
        alignItems: 'center',
        gap: 10,
        height: 56,
        minHeight: 56,
        overflow: 'hidden',
        padding: `0 ${HEADER_EDGE_PX}px`,
        backgroundColor: headerText.backgroundColor,
        color: headerText.color,
      }}
    >
      {!mobile ? <span className="sf-logo font-pixel shrink-0 whitespace-nowrap" style={{ color: headerText.color, fontFamily: fonts.display, fontSize: HEADER_TEXT_MIN_PX, lineHeight: bodyTextStyle.lineHeight, whiteSpace: 'nowrap' }}>StoryForge</span> : null}
      <span
        data-testid="header-world-name"
        className="min-w-0 truncate"
        style={{
          color: headerText.color,
          fontFamily: fonts.display,
          fontSize: HEADER_TEXT_MIN_PX,
          lineHeight: bodyTextStyle.lineHeight,
          minWidth: 0,
          flex: '1 1 0',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {title}
      </span>
      <div className="min-w-0 flex items-center shrink" style={{ gap: PANE_GAP, minWidth: 0 }}>
        {roundStatus}
      </div>
      <Button
        type="button"
        variant="gold"
        ref={suggestRef}
        className="shrink-0 whitespace-nowrap"
        disabled={!suggest.enabled}
        aria-label="Suggest what happens next"
        aria-describedby={suggest.enabled ? undefined : round ? 'suggest-reason' : 'round-status-empty'}
        onClick={handleSuggest}
        style={{
          ...controlStyle,
          minWidth: mobile ? HEADER_CONTROL_MIN_PX : HEADER_SUGGEST_MIN_PX,
          paddingInline: mobile ? 8 : undefined,
          backgroundColor: suggestButton.backgroundColor,
          color: suggestButton.color,
          ...ordinaryLabelStyle,
        }}
      >
        {mobile ? 'Suggest' : 'Suggest what happens next'}
      </Button>
      {!suggest.enabled && round && (
        <p
          id="suggest-reason"
          className="min-w-0 truncate"
          style={{ color: headerText.color, fontFamily: fonts.display, fontSize: HEADER_TEXT_MIN_PX, lineHeight: bodyTextStyle.lineHeight, whiteSpace: 'nowrap' }}
        >
          {suggest.reason}
        </p>
      )}
      <div role="group" aria-label="Header controls" className="ml-auto flex items-center shrink-0 whitespace-nowrap" style={{ gap: 10 }}>
        {mobile ? (
          <HeaderMenu
            items={[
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
