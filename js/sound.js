// Soft UI sounds made with Web Audio (no files). Off until the user turns them on; the choice is kept.
let ctx, on = localStorage.getItem('sound') === 'on';

export const isOn = () => on;
export function setOn(v) { on = v; localStorage.setItem('sound', v ? 'on' : 'off'); }

function tone(from, to, dur, vol) {
  if (!on) return;
  ctx ??= new AudioContext();
  if (ctx.state === 'suspended') ctx.resume(); // iOS/Chrome start it paused until a tap
  const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + dur);
}

export const tap = () => tone(900, 600, 0.05, 0.04);
export const flip = dir => tone(dir < 0 ? 380 : 300, dir < 0 ? 300 : 420, 0.16, 0.035); // rises going forward, falls going back
