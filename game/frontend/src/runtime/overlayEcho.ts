// Time-based guard against the Phaser pointer echo of an overlay button click.
let lastOverlayActionAt = Number.NEGATIVE_INFINITY;
export const OVERLAY_ECHO_MS = 400;
export function markOverlayAction(): void { lastOverlayActionAt = Date.now(); }
export function isOverlayEcho(): boolean { return Date.now() - lastOverlayActionAt < OVERLAY_ECHO_MS; }
