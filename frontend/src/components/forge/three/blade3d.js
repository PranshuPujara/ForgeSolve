/* A forged blade as live-updated 3D geometry: station rings along the length, shinogi ridge, curved sori, bar → blade morph.
   Local space: origin at the start of the tang, blade points +x, edge toward -y, spine toward +y, flat faces toward ±z. Units: metres. */
import * as THREE from 'three';
import { hamonTexture, ito } from './util.js';

export const KPX = 0.0085;                                     // 2D "px" of geometry.js → metres
export const N = 44;                                          // stations along the blade
// cross-section ring: [y fraction of half-width, z fraction of half-thickness] — edge, +z faces, spine, −z faces
const SEC = [[-1, 0], [-0.62, 0.5], [-0.2, 0.85], [0.15, 1], [1, 0.8], [1, -0.8], [0.15, -1], [-0.2, -0.85], [-0.62, -0.5]];
const F = SEC.length;
const VPS = F * 2;                                            // vertices per station (each face has its own pair → crisp ridges)
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Profile at u∈[0,1]: half-width, half-thickness, centre-line offset. s: 0 raw bar … 1 finished blade. */
export function profile(u, s, { h, curve, barH, barT, tb }) {
  const tip = u > 0.9 ? Math.sqrt(Math.max(0, 1 - ((u - 0.9) / 0.1) ** 2)) : 1;
  const tipF = 1 + (tip - 1) * s;                              // bar keeps a square end
  const wFin = h * (1 - 0.2 * u);
  const w = (barH + (wFin - barH) * s) * (0.12 + 0.88 * tipF);
  const t = (barT + (tb * (1 - 0.45 * u) - barT) * s) * (0.15 + 0.85 * tipF);
  return { w, t, yc: curve * u * u * s };
}

export function buildBladeGeometry() {
  const geo = new THREE.BufferGeometry();
  const nv = (N + 1) * VPS + 2 * (F + 1);                      // + two end caps (ring copy + centre)
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nv * 3), 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nv * 3), 3));
  const uv = new Float32Array(nv * 2), idx = [];
  const vi = (i, k, e) => (i * F + k) * 2 + e;
  for (let i = 0; i <= N; i++) for (let k = 0; k < F; k++) for (let e = 0; e < 2; e++) {
    const row = SEC[(k + e) % F]; const o = vi(i, k, e) * 2; uv[o] = i / N; uv[o + 1] = (row[0] + 1) / 2;
  }
  for (let i = 0; i < N; i++) for (let k = 0; k < F; k++) {
    const a0 = vi(i, k, 0), a1 = vi(i, k, 1), b0 = vi(i + 1, k, 0), b1 = vi(i + 1, k, 1);
    idx.push(a0, b0, a1, a1, b0, b1);
  }
  // caps: tang end (i = 0) and tip end (i = N)
  const capBase = (N + 1) * VPS;
  for (let c = 0; c < 2; c++) {
    const base = capBase + c * (F + 1), ctr = base + F;
    for (let k = 0; k < F; k++) idx.push(...(c === 0 ? [ctr, base + ((k + 1) % F), base + k] : [ctr, base + k, base + ((k + 1) % F)]));
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return geo;
}

/** Fill positions for the current state and recompute normals. */
export function updateBladeGeometry(geo, L, s, prm) {
  const pos = geo.attributes.position.array;
  const ring = [], P = (i, k) => ring[i * F + k];
  for (let i = 0; i <= N; i++) {
    const u = i / N, { w, t, yc } = profile(u, s, prm), x = u * L;
    for (let k = 0; k < F; k++) ring[i * F + k] = [x, yc + SEC[k][0] * w, SEC[k][1] * t];
  }
  for (let i = 0; i <= N; i++) for (let k = 0; k < F; k++) for (let e = 0; e < 2; e++) {
    const p = P(i, (k + e) % F), o = vi3(i, k, e); pos[o] = p[0]; pos[o + 1] = p[1]; pos[o + 2] = p[2];
  }
  const capBase = (N + 1) * VPS;
  for (let c = 0; c < 2; c++) {
    const i = c === 0 ? 0 : N, base = capBase + c * (F + 1);
    let cx = 0, cy = 0, cz = 0;
    for (let k = 0; k < F; k++) { const p = P(i, k), o = (base + k) * 3; pos[o] = p[0]; pos[o + 1] = p[1]; pos[o + 2] = p[2]; cx += p[0]; cy += p[1]; cz += p[2]; }
    const o = (base + F) * 3; pos[o] = cx / F; pos[o + 1] = cy / F; pos[o + 2] = cz / F;
  }
  geo.attributes.position.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
}
const vi3 = (i, k, e) => ((i * F + k) * 2 + e) * 3;

/** 3D blade + fittings. update() is cheap enough to call every frame while the shape morphs. */
export function createBlade(wp, { steelColor = 0xaab3be, goldColor = 0xc9a227, cordColor = 0x1d2a4a } = {}) {
  const group = new THREE.Group();
  const geo = buildBladeGeometry();
  const hamonTex = hamonTexture();                           // shared (cached) — never disposed per blade
  const base = new THREE.MeshStandardMaterial({ color: steelColor, metalness: 0.88, roughness: 0.34, emissive: 0x000000, envMapIntensity: 0.9 });
  const body = new THREE.Mesh(geo, base); body.castShadow = true; body.frustumCulled = false;
  const over = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: hamonTex, metalness: 0.9, roughness: 0.2, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, envMapIntensity: 1.1 }));
  over.frustumCulled = false;
  group.add(body, over);

  // fittings (tsuka wrap, tsuba guard, habaki collar, kashira cap) — grow in from the tang after the quench
  const fit = new THREE.Group(); fit.visible = false; group.add(fit);
  const handleLen = 0.27 + (wp.pole || 0) * KPX;
  const itoTex = ito({ cord: `#${new THREE.Color(cordColor).getHexString()}` }); itoTex.repeat.set(2, handleLen / 0.075);
  const tsuka = new THREE.Mesh(new THREE.CylinderGeometry(0.0185, 0.0185, handleLen, 20, 1), new THREE.MeshStandardMaterial({ map: itoTex, roughness: 0.78, metalness: 0.02 }));
  tsuka.rotation.z = Math.PI / 2; tsuka.scale.set(1, 1, 0.86); tsuka.position.x = -0.012 - handleLen / 2; tsuka.castShadow = true;
  const gold = new THREE.MeshStandardMaterial({ color: goldColor, metalness: 0.85, roughness: 0.32 });
  const tsuba = new THREE.Mesh(new THREE.CylinderGeometry(wp.guard * 0.0042, wp.guard * 0.0042, 0.007, 36), new THREE.MeshStandardMaterial({ color: 0x1a1816, metalness: 0.8, roughness: 0.42 }));
  tsuba.rotation.z = Math.PI / 2; tsuba.position.x = -0.006; tsuba.scale.set(1, 1, 0.82); tsuba.castShadow = true;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(wp.guard * 0.0042, 0.0016, 8, 40), gold); rim.rotation.y = Math.PI / 2; rim.position.x = -0.006; rim.scale.set(1, 1, 0.82);
  const habaki = new THREE.Mesh(new THREE.CylinderGeometry(0.0125, 0.0125, 0.02, 16), gold); habaki.rotation.z = Math.PI / 2; habaki.position.x = 0.012; habaki.scale.set(1, 1, 0.45);
  const kashira = new THREE.Mesh(new THREE.SphereGeometry(0.02, 18, 12), gold); kashira.position.x = -0.012 - handleLen; kashira.scale.set(0.55, 1, 0.86);
  fit.add(tsuka, tsuba, rim, habaki, kashira);
  let handleK = 0;

  const state = { L: 0.5, s: 0, curve: 0 };
  function update({ L, s, curve, h, heat = 0, hamon = 0, fitting = 0, glowColor, snap = false }) {
    const prm = { h: h * 0.0046, curve: curve * KPX, barH: h * 1.25 * 0.0046, barT: 0.0072, tb: 0.0046 };
    const Lm = L * KPX;
    if (Math.abs(Lm - state.L) > 1e-4 || Math.abs(s - state.s) > 1e-3 || Math.abs(curve - state.curve) > 1e-3 || state.dirty !== false) {
      updateBladeGeometry(geo, Lm, s, prm); state.L = Lm; state.s = s; state.curve = curve; state.dirty = false;
    }
    over.material.opacity = hamon;
    over.visible = hamon > 0.01;
    // colour: cold steel → incandescent
    const k = heat;
    base.color.setHex(steelColor).lerp(glowColor.clone().multiplyScalar(0.55), Math.min(1, k * 1.25));
    base.emissive.copy(glowColor); base.emissiveIntensity = Math.max(0, (k - 0.12) / 0.88) * 1.45;
    base.metalness = 0.88 - 0.55 * Math.min(1, k * 1.5); base.roughness = 0.34 + 0.3 * Math.min(1, k * 1.3);
    // fittings
    handleK = snap ? fitting : handleK + (fitting - handleK) * 0.25;
    fit.visible = handleK > 0.02; fit.scale.set(0.2 + 0.8 * handleK, 1, 1); fit.position.x = 0;
    return Lm;
  }
  return { group, update, geo, bodyMat: base, tipLocal: (u = 1) => { const prm = profile(u, state.s, { h: 0.025, curve: state.curve * KPX, barH: 0.03, barT: 0.007, tb: 0.0046 }); return new THREE.Vector3(u * state.L, prm.yc, 0); }, dispose() { geo.dispose(); } };
}
