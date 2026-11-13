/* Pure motion curves for the hammer stroke (no three.js, unit-tested in forge.test.mjs).

   One stroke = u ∈ [0,1).  TOP: the hammer reverses at the top of the arc.  U_IMP: the face meets the steel.
   The stroke is NOT symmetric: the downswing accelerates from rest (ease-in) and hits at peak speed; the lift starts at
   speed (the hammer rebounds) and decelerates into the top (ease-out).  That asymmetry is most of what reads as "a person".

   Channels (all 0 = hammer at the top, 1 = at the steel) are phase-shifted along the kinetic chain — hips first, then
   chest, then shoulder, arm, and last the wrist — so the hammer head whips through instead of moving with the body. */

export const TOP = 0.10;
export const U_IMP = 0.40;
export const B_MIN = -0.05;           // the arm travels a little past "top" during the gather

const clamp01 = x => Math.min(1, Math.max(0, x));
const sss = x => { x = clamp01(x); return x * x * x * (x * (x * 6 - 15) + 10); };   // smootherstep
const wrap = u => ((u % 1) + 1) % 1;

/** Arm progress. */
export function armB(u) {
  u = wrap(u);
  if (u >= TOP && u < U_IMP) { const x = (u - TOP) / (U_IMP - TOP); return B_MIN + (1 - B_MIN) * Math.pow(x, 2.3); }
  const x = (u >= U_IMP ? u - U_IMP : u + 1 - U_IMP) / (1 + TOP - U_IMP);
  return 1 - (1 - B_MIN) * (1 - Math.pow(1 - x, 1.9));
}

/** Wrist (hammer-head) progress: lags the arm on the way down (late snap), leads on the way up (cocks early),
    and pops up after contact (the head bounces off the steel before the hand does). */
export function wristW(u) {
  u = wrap(u);
  let w;
  if (u >= TOP && u < U_IMP) { const x = (u - TOP) / (U_IMP - TOP); w = Math.pow(x, 3.4); }
  else { const x = (u >= U_IMP ? u - U_IMP : u + 1 - U_IMP) / (1 + TOP - U_IMP); w = 1 - sss(Math.min(1, x * 1.2)); }
  const d = (wrap(u - U_IMP + 0.5) - 0.5);                  // signed distance from the impact, in u
  return w - 0.22 * Math.exp(-Math.pow((d - 0.03) / 0.022, 2));   // bounce: head swings back up
}

/** Smooth body-drive curve (hips/chest): rises through the downswing, peaks at the hit, relaxes during the lift.
    `lead` shifts it earlier in time (proximal segments move first). */
export function drive(u, lead = 0) {
  const y = wrap(u + lead - 0.02);
  return y < U_IMP - 0.02 ? sss(y / (U_IMP - 0.02)) : 1 - sss((y - (U_IMP - 0.02)) / (1 - (U_IMP - 0.02)));
}

/** Everything the animator needs for one instant of one stroke. `amp` ∈ (0,1]: 1 = full stroke, ~0.5 = a light tap. */
export function swing(u, amp = 1) {
  const a = Math.min(1, Math.max(0.15, amp));
  const sc = v => 1 - a * (1 - v);                          // shrink the travel towards the steel for light strokes
  return {
    arm: sc(armB(u)),
    wrist: sc(wristW(u)),
    sh: sc(drive(u, 0.02)),
    chest: sc(drive(u, 0.035)),
    hip: sc(drive(u, 0.06)),
    pop: Math.exp(-Math.pow((wrap(u - U_IMP + 0.5) - 0.5 - 0.02) / 0.03, 2)),   // 0..1 bump just after contact
  };
}

/** Per-stroke character: a light tap every fourth stroke, small random variation otherwise. */
export function strokeProfile(k, rnd = Math.random) {
  const tap = k % 4 === 3;
  return { amp: tap ? 0.5 : 0.92 + rnd() * 0.08, speed: (tap ? 0.62 : 1) * (0.94 + rnd() * 0.12), tap };
}
