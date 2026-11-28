import { writeSession, type SessionSnapshot } from './sessionSnapshot';

/** Quiet period after the last notify before the session is written. */
export const SAVE_DELAY_MS = 5000;

export type AutosaveTarget = Pick<EventTarget, 'addEventListener' | 'removeEventListener'>;
export type AutosaveDocument = Pick<Document, 'addEventListener' | 'removeEventListener' | 'visibilityState'>;

export type AutosaverOptions = {
  collect: () => SessionSnapshot;
  write?: (snapshot: SessionSnapshot) => unknown;
  target?: AutosaveTarget;
  doc?: AutosaveDocument;
};

export type Autosaver = {
  /** Marks a change; the write happens SAVE_DELAY_MS after the last notify. */
  notify: () => void;
  /** Writes the pending change now, if any. Never throws. */
  flush: () => void;
  /** Cancels the pending timer and removes the page listeners. */
  dispose: () => void;
  /** Drops the pending timer and discards the dirty flag without writing. Listeners stay. */
  cancel: () => void;
};

/**
 * Debounced session autosaver. Writes once, SAVE_DELAY_MS after the last notify, and
 * immediately on pagehide or when the document becomes hidden. Never throws out of
 * notify, flush or the event handlers.
 */
export function createAutosaver({
  collect,
  write = (snapshot) => writeSession(snapshot),
  target = globalThis.window,
  doc = globalThis.document,
}: AutosaverOptions): Autosaver {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending = false;

  function flush(): void {
    if (!pending) return;
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    pending = false;
    try {
      write(collect());
    } catch {
      // A failing storage or collector must not break the game loop or the page event.
    }
  }

  function notify(): void {
    if (timer !== undefined) clearTimeout(timer);
    pending = true;
    timer = setTimeout(flush, SAVE_DELAY_MS);
  }

  const onPageHide = (): void => flush();
  const onVisibilityChange = (): void => {
    if (doc.visibilityState === 'hidden') flush();
  };

  target?.addEventListener('pagehide', onPageHide);
  doc?.addEventListener('visibilitychange', onVisibilityChange);

  function dispose(): void {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    pending = false;
    target?.removeEventListener('pagehide', onPageHide);
    doc?.removeEventListener('visibilitychange', onVisibilityChange);
  }

  function cancel(): void {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    pending = false;
  }

  return { notify, flush, dispose, cancel };
}

let activeAutosaver: Autosaver | null = null;

/** Registers the autosaver started by the app entry. Pass null to unregister. */
export function setActiveAutosaver(autosaver: Autosaver | null): void {
  activeAutosaver = autosaver;
}

/** Marks a session change on the registered autosaver. No-op when none is registered. */
export function notifySession(): void {
  activeAutosaver?.notify();
}

/** Writes the pending session change on the registered autosaver now. No-op when none is registered. */
export function flushSessionNow(): void {
  activeAutosaver?.flush();
}

/** Stops a scheduled write on the registered autosaver without writing. No-op when none is registered. */
export function cancelPendingAutosave(): void {
  activeAutosaver?.cancel();
}
