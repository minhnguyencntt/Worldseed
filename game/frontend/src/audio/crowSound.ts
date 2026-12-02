/**
 * A short synthesised crow call made with Web Audio.
 *
 * The audio context is created lazily, on the first playCrow() call, which is made from a player tap.
 * While one crow call is still sounding, further calls do nothing, so sounds never stack.
 */

const CALL_DURATION_S = 0.35;

let context: AudioContext | null = null;
let sounding = false;

function getContext(): AudioContext {
  if (!context) {
    context = new AudioContext();
  }
  return context;
}

export function playCrow(): void {
  if (sounding) {
    return;
  }
  sounding = true;

  const ctx = getContext();
  const now = ctx.currentTime;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  // A harsh caw: a sawtooth-ish tone whose pitch drops quickly, with a short amplitude envelope.
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(620, now);
  osc.frequency.exponentialRampToValueAtTime(240, now + CALL_DURATION_S);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.25, now + 0.03);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + CALL_DURATION_S);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.onended = () => {
    sounding = false;
  };
  osc.start(now);
  osc.stop(now + CALL_DURATION_S);
}
