// Zero-dependency unit tests for the pure parts of the forge (math, IK, physics, grading).
// Run:  node src/components/forge/forge.test.mjs      (Node ≥ 20.19 / 22.7)
import assert from 'node:assert/strict';
import * as G from './geometry.js';
import * as P from './physics.js';

let n = 0; const t = (name, fn) => { fn(); n++; console.log('  ✓', name); };

t('clamp / ss / easing bounds', () => {
  assert.equal(G.clamp(5), 1); assert.equal(G.clamp(-5), 0);
  assert.equal(G.ss(0), 0); assert.equal(G.ss(1), 1); assert.equal(G.ss(0.5), 0.5);
  assert.equal(G.easeOut(1), 1); assert.equal(G.easeIn(0), 0);
});

t('IK: bone lengths are preserved and the hand is reach-clamped', () => {
  for (const [tx, ty] of [[40, 30], [10, 5], [300, 200], [-60, 10], [0, 80]]) {
    const r = G.ik(0, 0, tx, ty, 30, 28, 1);
    assert.ok(Math.abs(Math.hypot(r.ex, r.ey) - 30) < 1e-6, 'upper arm length');
    assert.ok(Math.abs(Math.hypot(r.hx - r.ex, r.hy - r.ey) - 28) < 0.6, 'forearm length');
    assert.ok(Math.hypot(r.hx, r.hy) <= 57.5 + 1e-9, 'never over-extends');
  }
  const a = G.ik(0, 0, 40, 0, 30, 28, 1), b = G.ik(0, 0, 40, 0, 30, 28, -1);
  assert.ok(a.ey > 0 && b.ey < 0, 'bend flips the elbow');
  assert.ok(Number.isFinite(G.ik(5, 5, 5, 5, 30, 28).ex), 'zero distance is safe');
});

t('weaponFor: rating and difficulty ladders', () => {
  assert.equal(G.weaponFor({ rating: 800 }), 'tanto'); assert.equal(G.weaponFor({ rating: 1299 }), 'tanto');
  assert.equal(G.weaponFor({ rating: 1300 }), 'katana'); assert.equal(G.weaponFor({ rating: 1900 }), 'odachi');
  assert.equal(G.weaponFor({ rating: 2400 }), 'naginata');
  assert.equal(G.weaponFor({ difficulty: 'easy' }), 'tanto'); assert.equal(G.weaponFor({ difficulty: 'hard' }), 'odachi');
  assert.equal(G.weaponFor({}), 'katana');
});

t('expectedMinutes', () => {
  assert.equal(G.expectedMinutes({ rating: 800 }), 10); assert.equal(G.expectedMinutes({ rating: 1800 }), 60);
  assert.equal(G.expectedMinutes({ rating: 5000 }), 100);
  assert.equal(G.expectedMinutes({ difficulty: 'medium' }), 30);
});

t('gradeFor: thresholds, manual cap, failed-strike penalty', () => {
  const lc = { difficulty: 'medium' };                         // 30 min budget
  assert.equal(G.gradeFor(lc, 10 * 60), 'masterwork');
  assert.equal(G.gradeFor(lc, 10 * 60, true), 'fine');          // self-reported never masterwork
  assert.equal(G.gradeFor(lc, 30 * 60), 'fine');
  assert.equal(G.gradeFor(lc, 50 * 60), 'tempered');
  assert.equal(G.gradeFor(lc, 90 * 60), 'rough');
  assert.equal(G.gradeFor(lc, 17 * 60, false, 0), 'masterwork'); // 17/30 = 0.57
  assert.equal(G.gradeFor(lc, 17 * 60, false, 1), 'fine');       // ×1.1 → 0.62
  assert.equal(G.gradeFor(lc, 60, false, 99), 'masterwork');     // penalty is capped (max ×2)
});

t('stageIndex + fmtTime', () => {
  assert.deepEqual([0, 0.07, 0.08, 0.34, 0.35, 0.7, 5].map(G.stageIndex), [0, 0, 1, 1, 2, 3, 3]);
  assert.equal(G.fmtTime(0), '0:00'); assert.equal(G.fmtTime(75), '1:15'); assert.equal(G.fmtTime(3725), '1:02:05');
  assert.equal(G.fmtTime(-4), '0:00');
});

t('blade paths: valid SVG numbers for every weapon, no NaN', () => {
  for (const [k, w] of Object.entries(G.WEAPONS)) {
    for (const s of [0.1, 0.5, 1]) for (const d of [G.bladeD(w.L, w.h, s, w.curve), G.hamonD(w.L, w.h, w.curve), G.shinogiD(w.L, w.h, w.curve)])
      assert.ok(typeof d === 'string' && d.startsWith('M') && !/NaN|undefined|Infinity/.test(d), `${k} ${s}`);
  }
});

t('heatColor is defined across the whole range', () => {
  for (const h of [-1, 0, 0.25, 0.5, 0.75, 1, 2]) assert.ok(/NaN|undefined/.test(String(G.heatColor(h))) === false);
});

t('rope: anchor pinned, segment lengths ≈ rest length, settles under gravity, wind pushes sideways', () => {
  const r = P.createRope(7, 6);
  for (let i = 0; i < 240; i++) P.stepRope(r, 100, 50, 1 / 60, { wind: 0 });
  assert.equal(r.p[0].x, 100); assert.equal(r.p[0].y, 50);
  for (let i = 1; i < r.n; i++) {
    const d = Math.hypot(r.p[i].x - r.p[i - 1].x, r.p[i].y - hY(r, i - 1));
    assert.ok(Math.abs(d - 6) < 1.5, `seg ${i} = ${d.toFixed(2)}`);
  }
  assert.ok(r.p[6].y > 50 + 20, 'hangs down');
  const w = P.createRope(7, 6);
  for (let i = 0; i < 240; i++) P.stepRope(w, 100, 50, 1 / 60, { wind: 900 });
  assert.ok(w.p[6].x > r.p[6].x + 3, 'wind blows it sideways');
  for (const p of w.p) assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y));
  function hY(rr, i) { return rr.p[i].y; }
});

t('springStep: converges, no NaN, bounded overshoot', () => {
  const s = { x: 0, v: 0 }; let peak = 0;
  for (let i = 0; i < 600; i++) { P.springStep(s, 10, 1 / 60); peak = Math.max(peak, s.x); }
  assert.ok(Math.abs(s.x - 10) < 0.01 && Math.abs(s.v) < 0.01); assert.ok(peak < 14);
  const z = { x: 0, v: 0 }; for (let i = 0; i < 100; i++) P.springStep(z, 5, 1 / 30, 400, 30);   // worst documented case
  assert.ok(Number.isFinite(z.x));
});

t('approach is frame-rate independent', () => {
  let a = 0, b = 0;
  for (let i = 0; i < 60; i++) a = P.approach(a, 1, 1 / 60, 8);
  for (let i = 0; i < 30; i++) b = P.approach(b, 1, 1 / 30, 8);
  assert.ok(Math.abs(a - b) < 1e-9);
});

const SW = await import('./three/swing.js');

t('swing: periodic, continuous, hits the steel exactly once per stroke', () => {
  assert.ok(Math.abs(SW.armB(0) - SW.armB(1)) < 1e-9, 'periodic');
  assert.ok(Math.abs(SW.armB(SW.U_IMP) - 1) < 1e-9, 'contact is b = 1');
  let max = 0, over = 0;
  for (let i = 0; i < 4000; i++) { const a = SW.armB(i / 4000), b = SW.armB((i + 1) / 4000); max = Math.max(max, Math.abs(b - a)); if (a > 0.999) over++; }
  assert.ok(max < 0.02, 'no teleporting between samples: ' + max);
  assert.ok(over < 12, 'the arm is at the steel only briefly');
  for (let i = 0; i <= 200; i++) { const v = SW.armB(i / 200); assert.ok(v <= 1 + 1e-9 && v >= SW.B_MIN - 1e-9, 'bounded'); }
});

t('swing: accelerates into the hit, decelerates into the top (asymmetric stroke)', () => {
  const v = u => Math.abs(SW.armB(u + 1e-4) - SW.armB(u - 1e-4)) / 2e-4;
  assert.ok(v(SW.U_IMP - 0.01) > 4 * v(SW.TOP + 0.03), 'peak speed is at the hit');
  assert.ok(v(SW.U_IMP + 0.01) > 3 * v(SW.TOP - 0.03 + 1), 'the lift leaves fast and arrives slowly');
});

t('swing: kinetic chain order — hips lead chest lead shoulder lead arm; the wrist snaps last', () => {
  const rise = f => { for (let i = 0; i <= 1000; i++) { const u = SW.TOP + (SW.U_IMP - SW.TOP) * i / 1000; if (f(u) >= 0.5) return u; } return 9; };
  const tHip = rise(u => SW.swing(u).hip), tChest = rise(u => SW.swing(u).chest), tSh = rise(u => SW.swing(u).sh), tArm = rise(u => SW.swing(u).arm), tWr = rise(u => SW.swing(u).wrist);
  assert.ok(tHip < tChest && tChest < tSh && tSh < tArm && tArm < tWr, [tHip, tChest, tSh, tArm, tWr].map(x => x.toFixed(3)).join(' < '));
});

t('swing: a tap travels less than a full stroke and every 4th stroke is a tap', () => {
  assert.ok(SW.swing(SW.TOP, 0.5).arm > SW.swing(SW.TOP, 1).arm + 0.4, 'tap starts nearer the steel');
  assert.ok(Math.abs(SW.swing(SW.U_IMP, 0.5).arm - 1) < 1e-9);
  const kinds = [0, 1, 2, 3, 4, 5, 6, 7].map(k => SW.strokeProfile(k, () => 0.5).tap);
  assert.deepEqual(kinds, [false, false, false, true, false, false, false, true]);
});

const DR = await import('./three/director.js');
const run = (d, secs, inp, dt = 1 / 60) => { const seen = []; for (let t = 0; t < secs; t += dt) { const o = DR.stepDirector(d, dt, typeof inp === 'function' ? inp(t) : inp); if (seen[seen.length - 1] !== d.mode) seen.push(d.mode); void o; } return seen; };

t('director: heating = at the furnace, feeding the fire, with a colour check now and then', () => {
  const d = DR.createDirector(); const seen = run(d, 16, { phase: 'heating', heat: 0.5 });
  assert.deepEqual(seen.slice(0, 5), ['toForge', 'stay', 'look', 'stay', 'look']);
  assert.equal(d.out.fzT, 1); assert.equal(d.out.canHammer, false);
});

t('director: a dull billet goes back to the fire, is soaked, checked and carried back before hammering resumes', () => {
  const d = DR.createDirector(); let heat = 0.9, hits = 0;
  const seen = run(d, 40, t => { const imp = d.mode === 'work' && Math.floor(t / 0.66) !== Math.floor((t - 1 / 60) / 0.66); if (imp) { hits++; heat -= 0.2; } if (d.mode === 'soak') heat = 0.95; return { phase: 'forging', heat, impact: imp }; });
  const i = seen.indexOf('toForge'); assert.ok(i >= 0, seen.join());
  assert.deepEqual(seen.slice(i, i + 5), ['toForge', 'soak', 'check', 'toAnvil', 'work']);
});

t('director: every ~5 blows the smith looks at the work (and not while it is too cold)', () => {
  const d = DR.createDirector(); let n = 0;
  const seen = run(d, 20, t => { const imp = d.mode === 'work' && Math.floor(t / 0.5) !== Math.floor((t - 1 / 60) / 0.5); if (imp) n++; return { phase: 'forging', heat: 0.9, impact: imp }; });
  assert.ok(seen.includes('inspect')); const i = seen.indexOf('inspect'); assert.equal(seen[i + 1], 'work');
  const e = DR.createDirector(); assert.ok(!run(e, 20, t => ({ phase: 'forging', heat: 0.58, impact: e.mode === 'work' && Math.floor(t / 0.5) !== Math.floor((t - 1 / 60) / 0.5) })).includes('inspect'), 'too dull to inspect — it goes to the fire instead');
});

t('director: ready idles at the anvil, then lifts the steel to look at it', () => {
  const d = DR.createDirector(); const seen = run(d, 12, { phase: 'ready', heat: 0.9 });
  assert.deepEqual(seen.slice(0, 3), ['work', 'inspect', 'work']);
});

t('director: accepted pulls the smith back from wherever he is; outputs stay bounded', () => {
  for (const start of ['heating', 'forging']) {
    const d = DR.createDirector(); run(d, 3.5, { phase: start, heat: start === 'heating' ? 0.5 : 0.3, impact: start === 'forging' });
    const seen = run(d, 4, { phase: 'accepted', heat: 0.9 });
    assert.ok(seen[seen.length - 1] === 'work' && !seen.includes('soak'), start + ': ' + seen.join());
  }
  const d = DR.createDirector();
  for (let i = 0; i < 4000; i++) { const o = DR.stepDirector(d, 1 / 60, { phase: ['ready', 'forging', 'heating'][((i / 700) | 0) % 3], heat: 0.8, impact: i % 40 === 0 }); assert.ok(o.inspT >= 0 && o.inspT <= 1 && o.pull >= 0 && o.pull <= 1 && Math.abs(o.roll) <= 1.21); }
});

console.log(`\nALL ${n} FORGE UNIT TESTS PASSED`);
