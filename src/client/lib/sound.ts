/**
 * Loom sounds, synthesised with Web Audio so there are no files to fetch.
 * Off by default; only played when the weaver turns sound on.
 */
let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === 'undefined' || !('AudioContext' in window)) return null;
  ctx ??= new AudioContext();
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

/** A soft wooden clack: a short burst of filtered noise with a quick knock. */
export function clack(lift: boolean): void {
  const a = audio();
  if (!a) return;
  const t = a.currentTime;
  const len = Math.floor(a.sampleRate * 0.06);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 4;
  const noise = a.createBufferSource();
  noise.buffer = buf;
  const band = a.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = lift ? 1400 : 1000;
  band.Q.value = 4;
  const knock = a.createOscillator();
  knock.frequency.setValueAtTime(lift ? 240 : 190, t);
  knock.frequency.exponentialRampToValueAtTime(90, t + 0.08);
  const kg = a.createGain();
  kg.gain.setValueAtTime(0.18, t);
  kg.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
  const ng = a.createGain();
  ng.gain.value = 0.35;
  noise.connect(band).connect(ng).connect(a.destination);
  knock.connect(kg).connect(a.destination);
  noise.start(t);
  knock.start(t);
  knock.stop(t + 0.1);
}

/** A warm open chord for the solve moment. */
export function chord(): void {
  const a = audio();
  if (!a) return;
  const t = a.currentTime;
  [196, 246.94, 293.66, 392].forEach((f, i) => {
    const o = a.createOscillator();
    o.type = 'triangle';
    o.frequency.value = f;
    const g = a.createGain();
    const start = t + i * 0.06;
    g.gain.setValueAtTime(0, start);
    g.gain.linearRampToValueAtTime(0.07, start + 0.05);
    g.gain.exponentialRampToValueAtTime(0.001, start + 1.6);
    o.connect(g).connect(a.destination);
    o.start(start);
    o.stop(start + 1.7);
  });
}
