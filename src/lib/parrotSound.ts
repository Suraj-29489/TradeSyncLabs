/**
 * Lightweight Web Audio API synthesizer for Kiki the Trading Parrot's
 * squawks and chirps (zero external audio files).
 */

let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  try {
    if (!sharedCtx) {
      sharedCtx = new AudioCtx();
    }
    if (sharedCtx.state === 'suspended') {
      void sharedCtx.resume().catch(() => {});
    }
    return sharedCtx;
  } catch {
    return null;
  }
}

function playToneBurst(
  ctx: AudioContext,
  startOffset: number,
  duration: number,
  startFreq: number,
  midFreq: number,
  endFreq: number,
  type: OscillatorType = 'triangle',
  peakGain = 0.08
) {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(startFreq, now);
  osc.frequency.exponentialRampToValueAtTime(Math.max(40, midFreq), now + duration * 0.45);
  osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(peakGain, now + Math.min(0.018, duration * 0.2));
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

/** Playful upward/downward parrot tweet for normal / idle replies */
export function chirp(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    playToneBurst(ctx, 0, 0.14, 920, 1720, 1180, 'triangle', 0.075);
  } catch {}
}

export const squawk = chirp;

/** Bright ascending double-chirp for happy / hyped replies */
export function happyChirp(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    playToneBurst(ctx, 0, 0.11, 1020, 1850, 1480, 'triangle', 0.07);
    playToneBurst(ctx, 0.12, 0.14, 1280, 2240, 1760, 'sine', 0.075);
  } catch {}
}

/** Sharper double-squawk for roasting / bully / side-eye / angry / CLOSE_CHAT */
export function angrySquawk(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    playToneBurst(ctx, 0, 0.12, 1360, 1980, 820, 'sawtooth', 0.032);
    playToneBurst(ctx, 0.13, 0.14, 1520, 2120, 740, 'sawtooth', 0.036);
  } catch {}
}
