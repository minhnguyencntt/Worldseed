export function formatCountdown(endsAt: string, nowMs: number): string {
  const remainingSec = Math.max(0, Math.floor((Date.parse(endsAt) - nowMs) / 1000));
  const h = Math.floor(remainingSec / 3600);
  const m = Math.floor((remainingSec % 3600) / 60);
  const s = remainingSec % 60;
  return [h, m, s].map((n) => String(n).padStart(2, '0')).join(':');
}
