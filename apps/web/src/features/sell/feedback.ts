/**
 * A short tone on every scan: high for "added", low for "not found". Generated in the browser,
 * so there are no sound files to load and it works offline.
 */
let ctx: AudioContext | null = null;

export function beep(kind: "ok" | "error"): void {
  try {
    ctx ??= new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = kind === "ok" ? 1320 : 220;
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + (kind === "ok" ? 0.09 : 0.3));
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (kind === "ok" ? 0.1 : 0.32));
  } catch {
    /* sound is a nicety; never let it break a sale */
  }
}
