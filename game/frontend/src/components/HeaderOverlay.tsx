import { useEffect, useState, type Ref } from 'react';
import { useUiStore } from '../store/uiStore';
import { world } from '../runtime/content';
import { Lightbulb } from 'lucide-react';
import { Button } from './ui/button';
import { HeaderMenu } from './HeaderMenu';
import { StartOverDialog } from './StartOverDialog';
import { surfaceColors, themePairs } from '../theme';
import { bodyTextStyle, fontSizes, DISPLAY_FONT_FAMILY } from '../theme/fonts';
import {
  HEADER_CONTROL_MIN_PX,
  HEADER_EDGE_PX,
  HEADER_ICON_BUTTON_PX,
  HEADER_TITLE_MIN_PX,
  HEADER_MAX_DESKTOP_PX,
  HEADER_MAX_PHONE_PX,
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
  return <span role="timer" style={{ ...bodyTextStyle, fontSize: HEADER_TEXT_MIN_PX, lineHeight: bodyTextStyle.lineHeight, whiteSpace: 'nowrap' }}>{formatCountdown(endsAt, now)}</span>;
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
  const toggleSound = useUiStore((s) => s.toggleSound);
  const soundEnabled = useUiStore((s) => s.soundEnabled);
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
  const pillStyle = { color: headerText.color, backgroundColor: headerText.backgroundColor, ...ordinaryLabelStyle, whiteSpace: 'nowrap' } as const;

  const compactLabel = round ? roundStatusLabel(round.status) : 'No round';
  const roundStatus = mobile && !error ? (
    <>
      <span
        role="status"
        aria-label={loading ? 'Loading round' : compactLabel}
        data-testid="round-pill"
        data-state={loading ? 'loading' : round ? 'ready' : 'empty'}
        style={{ display: 'inline-flex', alignItems: 'center' }}
      >
        <span data-testid="round-dot" data-status={round?.status} className="sf-dot" aria-hidden="true" style={{ width: 8, height: 8 }} />
        <span className="sr-only">{loading ? 'Loading round' : compactLabel}</span>
      </span>
      {round && round.status === 'OPEN' ? <span className="sr-only"><Countdown endsAt={round.ends_at} /></span> : null}
    </>
  ) : error ? (
    <>
      <span data-testid="round-pill" data-state="error" className="sf-pill min-w-0" style={pillStyle}>
        <span role="alert" style={pillStyle}>Round unavailable: {error}</span>
      </span>
      <Button type="button" variant="frame" className="shrink-0 whitespace-nowrap" onClick={() => { void loadRound(); }} style={{ color: headerText.color, ...ordinaryLabelStyle }}><span style={ordinaryLabelStyle}>Retry</span></Button>
    </>
  ) : loading ? (
    <span data-testid="round-pill" data-state="loading" className="sf-pill min-w-0" style={pillStyle}>Loading round…</span>
  ) : round ? (
    <>
      <span data-testid="round-pill" data-state="ready" className="sf-pill min-w-0" style={pillStyle}>
        <span data-testid="round-dot" data-status={round.status} className="sf-dot" aria-hidden="true" />
        {!mobile ? <span style={ordinaryLabelStyle}>{round.id}</span> : null}
        <span data-status={round.status} style={ordinaryLabelStyle}>{roundStatusLabel(round.status)}</span>
      </span>
      {round.status === 'OPEN' ? <Countdown endsAt={round.ends_at} /> : null}
    </>
  ) : (
    <span data-testid="round-pill" data-state="empty" className="sf-pill min-w-0" style={pillStyle}><span id="round-status-empty" style={ordinaryLabelStyle}>No round</span></span>
  );

  const titleEl = (
    <span
      data-testid="header-title"
      title={title}
      className="min-w-0"
      style={{
        color: headerText.color,
        fontFamily: DISPLAY_FONT_FAMILY,
        fontSize: fontSizes.display.md,
        lineHeight: bodyTextStyle.lineHeight,
        flex: '1 1 auto',
        minWidth: mobile ? HEADER_TITLE_MIN_PX : 0,
        flexShrink: mobile ? 0 : 1,
        overflow: 'visible',
        textOverflow: 'clip',
        whiteSpace: 'nowrap',
      }}
    >
      {title}
    </span>
  );
  const statusEl = (
    <div
      data-testid="header-status"
      className="flex items-center"
      style={{ ...ordinaryLabelStyle, color: headerText.color, gap: PANE_GAP, flexShrink: 1, minWidth: 0, whiteSpace: 'nowrap', ...(mobile && !error ? { marginInline: -4 } : {}) }}
    >
      {roundStatus}
    </div>
  );
  const suggestEl = (
    <Button
      type="button"
      variant="gold"
      ref={suggestRef}
      className="shrink-0 whitespace-nowrap"
      disabled={!suggest.enabled}
      aria-label="Suggest what happens next"
      title={suggest.enabled ? undefined : suggest.reason}
      onClick={handleSuggest}
      style={{
        ...controlStyle,
        paddingInline: mobile ? 0 : 8,
        ...(mobile ? { width: HEADER_ICON_BUTTON_PX } : {}),
        color: suggestButton.color,
        ...ordinaryLabelStyle,
      }}
    >
      {mobile ? <Lightbulb aria-hidden="true" size={20} /> : null}
      <span className={mobile ? 'sr-only' : undefined} style={ordinaryLabelStyle}>Suggest</span>
    </Button>
  );
  const controlsEl = (
    <div role="group" aria-label="Header controls" className="flex items-center shrink-0 whitespace-nowrap" style={{ gap: HEADER_EDGE_PX }}>
      {suggestEl}
      <HeaderMenu
        compact={mobile}
        items={[
          { label: 'Toggle sound', onSelect: toggleSound, pressed: soundEnabled },
          { label: 'Settings', onSelect: toggleSettings },
          { label: 'Start over', onSelect: () => setStartOverOpen(true) },
        ]}
      />
    </div>
  );
  const maxHeight = mobile ? HEADER_MAX_PHONE_PX : HEADER_MAX_DESKTOP_PX;

  return (
    <header
      data-testid="header-bar"
      data-ui-block="header"
      className="sf-frame-bar sf-brass-corners relative z-10 flex items-center gap-2 min-w-0 w-full"
      style={{
        boxSizing: 'border-box',
        display: 'flex',
        flexWrap: 'nowrap',
        alignItems: 'center',
        gap: HEADER_EDGE_PX,
        maxHeight,
        overflow: 'visible',
        padding: `0 ${HEADER_EDGE_PX}px`,
        backgroundColor: headerText.backgroundColor,
        color: headerText.color,
      }}
    >
      {titleEl}
      {statusEl}
      {controlsEl}
      <StartOverDialog
        open={startOverOpen}
        onCancel={() => setStartOverOpen(false)}
        onConfirm={() => setStartOverOpen(false)}
      />
    </header>
  );
}
