/* What the smith is DOING (pure state machine, no three.js, unit-tested in forge.test.mjs).

   A real swordsmith never just hammers.  The steel goes into the fire, comes out, is hammered while it is bright, is looked at
   (straightness, twist, colour), goes back when it dulls, and is only then hammered again.  The director decides *when*; the scene
   decides *how it looks* by following the numbers it returns:

     fzT    0 = at the anvil, 1 = at the furnace      (the scene walks the smith there at ~1 m/s)
     inspT  0..1 lift the steel to eye height and sight along it
     roll   turns the bar about its own axis (looking at the other side)
     pull   0..1 withdraw the steel from the coals for a colour check
     soak   the steel is in the fire (it heats up)
     canHammer  the smith is at the anvil with a free hand

   Modes: work · inspect · toForge · soak · check · toAnvil   (+ stay · look = the same two at the furnace while the forge is still
   being fed, i.e. phase "heating"). */

export const DUR = { toForge: 0.95, soak: 1.8, check: 1.1, toAnvil: 0.95, inspect: 3.0, stay: 4.8, firstLook: 3.2, idleLook: 6.5 };
export const T_REHEAT = 0.52;          // below this the steel is too dull to move — back to the fire
export const STROKES_BEFORE_LOOK = 5;  // a look at the work every ~5 blows

const sss = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
const AWAY = new Set(['toForge', 'soak', 'check', 'stay', 'look']);

export function createDirector() { return { mode: 'work', m: 0, strokes: 0, idle: DUR.idleLook - DUR.firstLook, out: null }; }

const go = (d, mode) => { d.mode = mode; d.m = 0; };

/** inputs: { phase, heat, impact (a stroke has just landed) }  → d.out */
export function stepDirector(d, dt, { phase, heat = 1, impact = false }) {
  d.m += dt;
  const away = AWAY.has(d.mode);

  if (phase === 'heating') {
    if (!away) go(d, 'toForge');
    else if (d.mode === 'toForge' && d.m >= DUR.toForge) go(d, 'stay');
    else if ((d.mode === 'soak' || d.mode === 'check') && d.m >= DUR[d.mode]) go(d, 'stay');   // a reheat trip that ran into "heating"
    else if (d.mode === 'stay' && d.m >= DUR.stay) go(d, 'look');
    else if (d.mode === 'look' && d.m >= DUR.check) go(d, 'stay');
    d.strokes = 0;
  } else if (phase === 'accepted' || phase === 'cold') {
    if (away && d.mode !== 'toAnvil') go(d, 'toAnvil');
    else if (d.mode === 'inspect') go(d, 'work');
    else if (d.mode === 'toAnvil' && d.m >= DUR.toAnvil) go(d, 'work');
  } else {                                           // strike · ready · forging: working at the anvil
    if (d.mode === 'stay' || d.mode === 'look') go(d, 'toAnvil');             // came over from the fire: walk back first
    else if (d.mode === 'toForge' && d.m >= DUR.toForge) go(d, 'soak');
    else if (d.mode === 'soak' && d.m >= DUR.soak) go(d, 'check');
    else if (d.mode === 'check' && d.m >= DUR.check) go(d, 'toAnvil');
    else if (d.mode === 'toAnvil' && d.m >= DUR.toAnvil) go(d, 'work');
    else if (d.mode === 'inspect' && d.m >= DUR.inspect) go(d, 'work');
    else if (d.mode === 'work') {
      if (impact) d.strokes++;
      if ((phase === 'forging' || phase === 'strike') && impact && heat < T_REHEAT) { go(d, 'toForge'); d.strokes = 0; }
      else if (phase === 'forging' && impact && d.strokes >= STROKES_BEFORE_LOOK && heat > T_REHEAT + 0.08) { go(d, 'inspect'); d.strokes = 0; }
      else if (phase === 'ready') { d.idle += dt; if (d.idle >= DUR.idleLook) { go(d, 'inspect'); d.idle = 0; } }
      else if (phase !== 'ready') d.idle = DUR.idleLook - DUR.firstLook;
    }
  }

  const m = d.m, mode = d.mode;
  const o = d.out || (d.out = {});
  o.canHammer = mode === 'work';
  o.fzT = AWAY.has(mode) ? 1 : 0;
  o.soak = mode === 'soak' || mode === 'stay';
  o.inspT = mode === 'inspect' ? (m < 0.6 ? sss(m / 0.6) : m > DUR.inspect - 0.6 ? 1 - sss((m - (DUR.inspect - 0.6)) / 0.6) : 1) : 0;
  o.roll = mode === 'inspect' ? 1.2 * (sss((m - 0.9) / 0.6) - sss((m - 1.9) / 0.6)) : 0;
  o.pull = (mode === 'check' || mode === 'look') ? Math.sin(Math.PI * Math.min(1, m / DUR.check)) : 0;
  return o;
}
