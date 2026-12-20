/* Tetsuji — a procedural 3D swordsmith (no model files).
   Built from lathe-profiled limbs, anatomical add-on masses, layered garments, and driven by 3D two-bone IK.
   Local body space: +y up, +z front, +x = character's LEFT. All limbs live in world space (solved every frame). */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { grainTexture, weaveTexture, rng } from './util.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

/** Two-bone IK in 3D. Writes mid (elbow/knee) and end (hand/foot, reach-clamped) into `out`. */
const _d = V(), _p = V(), _pp = V();
export function ik3(a, target, l1, l2, pole, out) {
  _d.subVectors(target, a); let dist = _d.length(); const reach = l1 + l2 - 1e-4;
  if (dist > reach) { _d.multiplyScalar(reach / dist); dist = reach; } else if (dist < 0.02) { dist = 0.02; }
  const dir = _d.clone().normalize();
  const x = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist), h = Math.sqrt(Math.max(l1 * l1 - x * x, 0));
  _p.copy(pole); _p.addScaledVector(dir, -pole.dot(dir));
  if (_p.lengthSq() < 1e-8) _p.set(0, 1, 0).addScaledVector(dir, -dir.y);
  _p.normalize();
  out.mid.copy(a).addScaledVector(dir, x).addScaledVector(_p, h);
  out.end.copy(a).addScaledVector(dir, dist);
  return out;
}

/** Lathe limb along +y from 0..len with a muscle swell. */
function limbGeo(len, r0, r1, { swell = 0, at = 0.35, width = 0.3, steps = 14, seg = 20, folds = 0 } = {}) {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, base = r0 + (r1 - r0) * t, bump = swell * Math.exp(-(((t - at) / width) ** 2));
    pts.push(new THREE.Vector2(base + bump, t * len));
  }
  const g = new THREE.LatheGeometry(pts, seg);
  if (folds) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const t = y / len, angle = Math.atan2(x, z);
      const scale = 1 + folds * Math.sin(Math.PI * t) * Math.cos(5 * angle + 1.8 * t);
      p.setXYZ(i, x * scale, y, z * scale);
    }
  }
  g.computeVertexNormals(); return g;
}

/** Orient a +y-aligned mesh from a to b. */
const _q = new THREE.Quaternion(), _dir = V();
export function placeLimb(mesh, a, b, baseLen) {
  _dir.subVectors(b, a); const l = _dir.length() || 1e-4; _dir.divideScalar(l);
  mesh.position.copy(a); mesh.quaternion.setFromUnitVectors(UP, _dir); mesh.scale.set(1, l / baseLen, 1);
}

/** Basis helper: y along `dir`, z toward `toward` (orthogonalised). */
const _bx = V(), _bz = V(), _m = new THREE.Matrix4();
export function orient(obj, dir, toward) {
  const y = _dir.copy(dir).normalize();
  _bz.copy(toward).addScaledVector(y, -toward.dot(y)); if (_bz.lengthSq() < 1e-6) _bz.set(0, 0, 1); _bz.normalize();
  _bx.crossVectors(y, _bz);
  _m.makeBasis(_bx, y.clone(), _bz); obj.quaternion.setFromRotationMatrix(_m);
}

export function createSmith(T) {
  const world = new THREE.Group(); world.name = 'smith';
  const R = rng(17);
  /* ── materials ── */
  const skinBump = grainTexture({ size: 128, amp: 60, seed: 4, repeat: [3, 3] });
  const skin = new THREE.MeshPhysicalMaterial({ color: new THREE.Color('#c28b66'), roughness: 0.72, metalness: 0, clearcoat: 0.04, clearcoatRoughness: 0.7, bumpMap: skinBump, bumpScale: 0.003, sheen: 0.08, sheenColor: new THREE.Color('#ff9a62'), sheenRoughness: 0.6 });
  const skinDark = skin.clone(); skinDark.color = new THREE.Color('#a8714f');
  const cloth = new THREE.MeshStandardMaterial({ map: weaveTexture({ a: '#252f4a', b: '#1e2840', repeat: [3, 3] }), roughness: 0.94 });
  const clothLight = new THREE.MeshStandardMaterial({ map: weaveTexture({ a: '#cfc6b1', b: '#c1b7a0', seed: 8, repeat: [4, 4] }), roughness: 0.95 });
  const jacket = new THREE.MeshStandardMaterial({ map: weaveTexture({ a: '#d4c8ae', b: '#c6b99f', seed: 23, repeat: [3, 3] }), roughness: 1 });
  const binding = new THREE.MeshStandardMaterial({ color: '#9e9077', roughness: 0.98, side: THREE.DoubleSide });
  const leatherBump = grainTexture({ size: 128, amp: 90, seed: 9, repeat: [3, 3] });
  const leather = new THREE.MeshStandardMaterial({ color: '#6a4426', roughness: 0.72, bumpMap: leatherBump, bumpScale: 0.008, side: THREE.DoubleSide });
  const leatherDark = new THREE.MeshStandardMaterial({ color: '#2d1d12', roughness: 0.62, bumpMap: leatherBump, bumpScale: 0.006 });
  const apronLeather = leather.clone();
  apronLeather.color.set('#86532e');
  const pocketLeather = apronLeather.clone();
  pocketLeather.color.set('#744729');
  const thread = new THREE.LineBasicMaterial({ color: '#ad8052' });
  const hair = new THREE.MeshStandardMaterial({ color: '#15110f', roughness: 0.6, metalness: 0.1, bumpMap: leatherBump, bumpScale: 0.006 });
  const beardM = new THREE.MeshStandardMaterial({ color: '#2c2118', roughness: 0.95, bumpMap: grainTexture({ size: 128, amp: 140, seed: 12, repeat: [6, 6] }), bumpScale: 0.008 });
  const red = new THREE.MeshStandardMaterial({ color: T.red, roughness: 0.85, side: THREE.DoubleSide });
  const iron = new THREE.MeshStandardMaterial({ color: '#58606a', metalness: 0.85, roughness: 0.45 });
  const wood = new THREE.MeshStandardMaterial({ color: '#6b4a2b', roughness: 0.8, bumpMap: leatherBump, bumpScale: 0.8 });
  const eyeW = new THREE.MeshStandardMaterial({ color: '#e8dfd0', roughness: 0.3 });
  const eyeB = new THREE.MeshStandardMaterial({ color: '#0f0b09', roughness: 0.15 });
  const bootM = new THREE.MeshStandardMaterial({ color: '#17130f', roughness: 0.7 });

  const mesh = (g, m, parent, { cast = true, receive = true } = {}) => { const o = new THREE.Mesh(g, m); o.castShadow = cast; o.receiveShadow = receive; parent && parent.add(o); return o; };

  /* ── body hierarchy ── */
  const body = new THREE.Group(); world.add(body);
  const pelvis = new THREE.Group(); pelvis.position.y = 0.93; body.add(pelvis);
  const spine = new THREE.Group(); pelvis.add(spine);

  // A continuous cloth underlayer bridges the animated spine and pelvis.
  const waistUnderlayer = mesh(new THREE.SphereGeometry(0.17, 28, 18), cloth, pelvis);
  waistUnderlayer.position.y = 0.025;
  waistUnderlayer.scale.set(1.12, 0.85, 0.78);
  // hips / waist
  mesh(new THREE.SphereGeometry(0.16, 28, 18), cloth, pelvis).scale.set(1.12, 0.62, 0.72);
  const sashX = 1.12, sashZ = 0.82, sashRadius = 0.186;
  const sashProfile = [
    [0.157, -0.061], [0.181, -0.061], [sashRadius, -0.049],
    [0.192, -0.01], [0.186, 0.038], [0.177, 0.046], [0.157, 0.046],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const sash = mesh(new THREE.LatheGeometry(sashProfile, 44), pocketLeather, spine);
  sash.scale.set(sashX, 1, sashZ);
  // A continuous work jacket replaces the separate bare-torso muscle meshes.
  const prof = [[0.154, -0.036], [0.167, 0.025], [0.179, 0.11], [0.195, 0.20], [0.22, 0.30], [0.243, 0.40], [0.246, 0.48], [0.214, 0.535], [0.154, 0.575], [0.071, 0.603]];
  const torsoGeo = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 48);
  const torso = mesh(torsoGeo, jacket, spine); torso.scale.set(1.16, 1, 0.67);
  const seam = new THREE.PlaneGeometry(1, 1, 2, 28);
  const seamPos = seam.attributes.position;
  // Lay the crossover binding directly on the jacket's lathed surface.
  for (let i = 0; i < seamPos.count; i++) {
    const t = seamPos.getY(i) + 0.5;
    const y = 0.035 + 0.558 * t;
    const hi = prof.findIndex(([, height]) => height >= y);
    const [r0, y0] = prof[hi - 1], [r1, y1] = prof[hi];
    const r = THREE.MathUtils.lerp(r0, r1, (y - y0) / (y1 - y0));
    const angle = THREE.MathUtils.lerp(-0.64, 0.72, t) + seamPos.getX(i) * 0.019 / r;
    seamPos.setXYZ(i, (r + 0.003) * Math.sin(angle), y, (r + 0.003) * Math.cos(angle));
  }
  seam.computeVertexNormals();
  mesh(seam, binding, torso, { cast: false });
  const addMass = (r, x, y, z, sx, sy, sz, m = skin, parent = spine) => { const o = mesh(new THREE.SphereGeometry(r, 24, 16), m, parent); o.position.set(x, y, z); o.scale.set(sx, sy, sz); return o; };
  for (const side of [-1, 1]) addMass(0.083, side * 0.206, 0.494, 0, 1.02, 1, 0.88, jacket);
  const neck = mesh(new THREE.CylinderGeometry(0.052, 0.062, 0.12, 20), skin, spine); neck.position.set(0, 0.64, 0.005);

  // Each layer samples the same curved surface, including the pocket and its stitches.
  // The panels tuck under the sash instead of relying on free-standing straps.
  const apronLayers = [];
  function apronPoint(u, t, lift = 0) {
    const drop = Math.max(0, (t - 0.36) / 0.64);
    const rise = Math.max(0, 1 - t / 0.36);
    // Keep the leather above the widest part of the sash, fading into both panels.
    const waistClearance = 0.016 * (1 - THREE.MathUtils.smoothstep(Math.abs(t - 0.36), 0.02, 0.16));
    if (rise > 0) {
      const y = THREE.MathUtils.lerp(-0.027, 0.43 - 0.015 * (1 - u * u), rise);
      const hi = prof.findIndex(([, height]) => height >= y);
      const [r0, y0] = prof[hi - 1], [r1, y1] = prof[hi];
      const r = THREE.MathUtils.lerp(r0, r1, (y - y0) / (y1 - y0));
      const angle = u * THREE.MathUtils.lerp(0.83, 0.57, rise);
      const blend = THREE.MathUtils.smoothstep(rise, 0, 0.2);
      return V(
        THREE.MathUtils.lerp((sashRadius * sashX + lift) * Math.sin(u * 0.83),
          (r * 1.16 + lift + 0.004) * Math.sin(angle), blend),
        y,
        THREE.MathUtils.lerp((sashRadius * sashZ + lift) * Math.cos(u * 0.83),
          (r * 0.67 + lift + 0.004) * Math.cos(angle), blend) + waistClearance);
    }
    const angle = u * (0.83 - rise * 0.15 + drop * 0.07);
    const radius = sashRadius - 0.004;
    return V(
      (radius * sashX + lift) * Math.sin(angle) + u * drop * 0.008,
      t < 0.36 ? THREE.MathUtils.lerp(0.127, -0.027, t / 0.36)
        : -0.027 - drop * 0.105 + drop ** 5 * u ** 4 * 0.02,
      (radius * sashZ + lift) * Math.cos(angle) - rise * 0.018 + drop * (0.035 + drop * 0.015) + waistClearance);
  }
  function trackApronLayer(geo, surface = true) {
    const pos = geo.attributes.position;
    pos.setUsage(THREE.DynamicDrawUsage);
    apronLayers.push({ geo, pos, rest: pos.array.slice(), surface });
  }
  function leatherPanel(mat, point, rows) {
    const geo = new THREE.PlaneGeometry(2, 1, 16, rows);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const v = point(p.getX(i), 0.5 - p.getY(i));
      p.setXYZ(i, v.x, v.y, v.z);
    }
    geo.computeVertexNormals();
    trackApronLayer(geo);
    return mesh(geo, mat, spine);
  }
  leatherPanel(apronLeather, apronPoint, 25);
  // Leather bands follow the jacket's actual profile from bib to back waistband.
  for (const side of [-1, 1]) {
    const strap = new THREE.PlaneGeometry(1, 1, 2, 48);
    const vertices = strap.attributes.position;
    for (let i = 0; i < vertices.count; i++) {
      const t = 0.5 - vertices.getY(i);
      const y = t < 0.25
        ? THREE.MathUtils.lerp(0.43, 0.535, t / 0.25)
        : t < 0.5
          ? 0.535 + 0.015 * Math.sin(Math.PI * (t - 0.25) / 0.25)
          : THREE.MathUtils.lerp(0.535, 0.035, (t - 0.5) / 0.5);
      const hi = prof.findIndex(([, height]) => height >= y);
      const [r0, y0] = prof[hi - 1], [r1, y1] = prof[hi];
      const radius = THREE.MathUtils.lerp(r0, r1, (y - y0) / (y1 - y0));
      const angle = side * (t < 0.25
        ? THREE.MathUtils.lerp(0.5, 0.85, t / 0.25)
        : t < 0.5
          ? THREE.MathUtils.lerp(0.85, 2.25, (t - 0.25) / 0.25)
          : THREE.MathUtils.lerp(2.25, 3.65, (t - 0.5) * 2))
        + vertices.getX(i) * 0.043 / radius;
      const offset = 0.012 + 0.008 * Math.sin(Math.PI * t);
      vertices.setXYZ(i, (radius + offset) * Math.sin(angle), y, (radius + offset) * Math.cos(angle));
    }
    strap.computeVertexNormals();
    mesh(strap, apronLeather, torso);
  }
  const pocketPoint = (u, t, lift = 0) =>
    apronPoint(u * (0.52 - 0.06 * t ** 4), 0.48 + 0.35 * t, 0.004 + 0.006 * Math.sin(t * Math.PI) * (1 - u * u) + lift);
  leatherPanel(pocketLeather, pocketPoint, 8);

  const stitches = [];
  const stitch = (count, point) => {
    for (let i = 0; i < count; i++) {
      for (const t of [i / count, (i + 0.55) / count]) {
        const p = point(t);
        stitches.push(p.x, p.y, p.z);
      }
    }
  };
  for (const side of [-1, 1]) {
    stitch(24, t => apronPoint(side * 0.94, 0.025 + 0.94 * t, 0.002));
    stitch(7, t => pocketPoint(side * 0.89, 0.07 + 0.86 * t, 0.002));
  }
  stitch(18, t => apronPoint(1.88 * t - 0.94, 0.025, 0.002));
  stitch(23, t => apronPoint(1.88 * t - 0.94, 0.965, 0.002));
  stitch(10, t => pocketPoint(1.78 * t - 0.89, 0.93, 0.002));
  const stitchGeo = new THREE.BufferGeometry();
  stitchGeo.setAttribute('position', new THREE.Float32BufferAttribute(stitches, 3));
  trackApronLayer(stitchGeo, false);
  spine.add(new THREE.LineSegments(stitchGeo, thread));

  const apronThighs = [0, 1].map(() => ({ hip: V(), knee: V() }));
  const apronSkin = 0.112;
  const hemWeight = y => THREE.MathUtils.smoothstep(-y, 0.005, 0.06);
  let apronFlare = 0;
  function fitApron() {
    // A single smooth bend keeps leather, pocket and stitches in one continuous surface.
    let target = 0;
    const { rest: panelRest } = apronLayers[0];
    for (let i = 0; i < panelRest.length; i += 3) {
      const x = panelRest[i], y = panelRest[i + 1], weight = hemWeight(y);
      if (weight < 0.4) continue;
      for (const { hip, knee } of apronThighs) {
        const t = clamp((y - hip.y) / Math.min(-0.001, knee.y - hip.y));
        const centerX = THREE.MathUtils.lerp(hip.x, knee.x, t);
        const radius = apronSkin * (1 - 0.22 * t) + 0.006;
        const dx = Math.abs(x - centerX);
        if (dx < radius) {
          const front = THREE.MathUtils.lerp(hip.z, knee.z, t)
            + Math.sqrt(radius * radius - dx * dx) + 0.012;
          target = Math.max(target, (front - panelRest[i + 2]) / weight);
        }
      }
    }
    // Move out immediately for clearance; ease only the return toward the body.
    apronFlare = target > apronFlare ? target : apronFlare + (target - apronFlare) * 0.18;
    for (const { geo, pos, rest, surface } of apronLayers) {
      for (let i = 0; i < pos.count; i++) {
        const k = i * 3;
        pos.setZ(i, rest[k + 2] + apronFlare * hemWeight(rest[k + 1]));
      }
      pos.needsUpdate = true;
      if (surface) geo.computeVertexNormals();
      geo.computeBoundingSphere();
    }
  }

  /* ── head ── */
  const neckBase = new THREE.Group(); neckBase.position.set(0, 0.71, 0.015); spine.add(neckBase);
  const head = new THREE.Group(); head.position.set(0, 0.082, 0.02); head.scale.setScalar(1.1); neckBase.add(head);
  const cranium = mesh(new THREE.SphereGeometry(0.118, 44, 32), skin, head); cranium.scale.set(0.93, 1.06, 1.0);
  const jaw = mesh(new THREE.SphereGeometry(0.097, 36, 24), skin, head); jaw.position.set(0, -0.07, 0.022); jaw.scale.set(1.0, 0.92, 0.96);
  const cheek = (sx) => { const o = mesh(new THREE.SphereGeometry(0.03, 16, 12), skin, head); o.position.set(sx * 0.062, -0.025, 0.088); o.scale.set(1, 0.8, 0.7); };
  const nose = mesh(new THREE.SphereGeometry(0.021, 20, 16), skin, head); nose.position.set(0, -0.016, 0.116); nose.scale.set(0.85, 1.15, 1.35);
  const bridge = mesh(new THREE.CapsuleGeometry(0.011, 0.045, 6, 10), skin, head); bridge.position.set(0, 0.014, 0.108); bridge.rotation.x = -0.28;
  const brows = [];
  for (const sx of [-1, 1]) {
    const b = mesh(new THREE.CapsuleGeometry(0.0125, 0.052, 6, 10), hair, head); b.rotation.z = Math.PI / 2 + sx * 0.2; b.position.set(sx * 0.044, 0.045, 0.108); b.scale.set(1, 1, 0.8); brows.push(b);
    const ridge = mesh(new THREE.CapsuleGeometry(0.013, 0.07, 6, 10), skin, head); ridge.rotation.z = Math.PI / 2 + sx * 0.12; ridge.position.set(sx * 0.044, 0.038, 0.104); ridge.scale.set(1, 1, 0.75);
    cheek(sx);
    const ear = addMass(0.025, sx * 0.112, -0.015, -0.003, 0.7, 1.18, 0.76, skin, head);
    ear.rotation.z = -sx * 0.1;
    const innerEar = addMass(0.012, sx * 0.128, -0.014, 0, 0.22, 1.25, 0.65, skinDark, head);
    innerEar.rotation.z = -sx * 0.1;
  }
  const eyes = [];
  for (const sx of [-1, 1]) {
    const g = new THREE.Group(); g.position.set(sx * 0.044, 0.014, 0.104); head.add(g);
    const w = mesh(new THREE.SphereGeometry(0.0145, 18, 14), eyeW, g, { cast: false }); w.scale.set(1.1, 0.78, 0.65);
    const pu = mesh(new THREE.SphereGeometry(0.0075, 14, 10), eyeB, g, { cast: false }); pu.position.set(0, 0, 0.0075);
    const lid = mesh(new THREE.SphereGeometry(0.0158, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), skinDark, g, { cast: false }); lid.scale.set(1.15, 0.9, 0.72); lid.position.y = 0.002; lid.rotation.x = -0.12;
    eyes.push({ g, pu, lid });
  }
  const scar = mesh(new THREE.BoxGeometry(0.004, 0.036, 0.003), new THREE.MeshStandardMaterial({ color: '#b87a62', roughness: 0.6 }), head, { cast: false }); scar.position.set(0.058, 0.038, 0.1); scar.rotation.set(0, 0.35, 0.35);
  // beard: lower-face shell + chin tuft + moustache
  const beardGeo = new THREE.SphereGeometry(0.1262, 48, 28, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5);
  { // natural beard line: low at the front (under the mouth), rising along the cheeks to the sideburns
    const p = beardGeo.attributes.position, ymin = -0.1262, ytop = 0;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.abs(Math.atan2(x, z));
      const k = Math.min(1, Math.max(0, (a - 0.3) / 1.1)), lim = -0.072 + (0.018 - -0.072) * (k * k * (3 - 2 * k));
      const t = (y - ymin) / (ytop - ymin), ny = ymin + t * (lim - ymin), n = (R() - 0.5) * 0.005;
      p.setXYZ(i, x * (1 + n), ny, z * (1 + n));
    }
    beardGeo.computeVertexNormals();
  }
  const beard = mesh(beardGeo, beardM, head); beard.position.set(0, -0.012, 0.012); beard.scale.set(0.99, 1.0, 1.04);
  const chin = mesh(new THREE.SphereGeometry(0.05, 24, 18), beardM, head); chin.position.set(0, -0.14, 0.086); chin.scale.set(0.82, 1.35, 0.78);
  const mouthG = mesh(new THREE.CapsuleGeometry(0.004, 0.03, 4, 8), new THREE.MeshStandardMaterial({ color: '#3a1b14', roughness: 0.5 }), head, { cast: false }); mouthG.rotation.z = Math.PI / 2; mouthG.position.set(0, -0.067, 0.113);
  for (const sx of [-1, 1]) { const m = mesh(new THREE.CapsuleGeometry(0.0125, 0.05, 6, 10), beardM, head); m.position.set(sx * 0.028, -0.052, 0.117); m.rotation.z = Math.PI / 2 - sx * 0.55; m.scale.set(1, 1, 0.9); }
  // hair: cap, nape, topknot
  const hairCap = mesh(new THREE.SphereGeometry(0.1245, 44, 28, 0, Math.PI * 2, 0, Math.PI * 0.55), hair, head); hairCap.rotation.x = -0.42; hairCap.scale.set(0.95, 1.07, 1.02); hairCap.position.set(0, 0.002, -0.004);
  const nape = mesh(new THREE.SphereGeometry(0.115, 30, 18, Math.PI * 0.85, Math.PI * 1.3, Math.PI * 0.3, Math.PI * 0.4), hair, head); nape.position.set(0, -0.02, -0.03); nape.rotation.x = 0.0; nape.scale.set(0.96, 1, 0.96);
  const sideburn = (sx) => { const o = mesh(new THREE.CapsuleGeometry(0.009, 0.05, 4, 8), hair, head); o.position.set(sx * 0.108, -0.03, 0.04); o.rotation.z = sx * 0.1; };
  sideburn(-1); sideburn(1);
  const knot = new THREE.Group(); knot.position.set(0, 0.115, -0.045); knot.rotation.x = 0.7; head.add(knot);
  mesh(new THREE.CylinderGeometry(0.02, 0.026, 0.07, 14), hair, knot).position.y = 0.03;
  mesh(new THREE.SphereGeometry(0.028, 18, 14), hair, knot).position.y = 0.075;
  const band = mesh(new THREE.TorusGeometry(0.022, 0.004, 6, 16), red, knot); band.position.y = 0.012; band.rotation.x = Math.PI / 2;
  // hachimaki (headband) + knot at the back
  const hb = mesh(new THREE.CylinderGeometry(0.1275, 0.1305, 0.036, 44, 1, true), clothLight, head); hb.position.set(0, 0.052, -0.004); hb.rotation.x = -0.1; hb.scale.set(0.95, 1, 1.03);
  const hbKnot = mesh(new THREE.SphereGeometry(0.022, 14, 10), clothLight, head); hbKnot.position.set(0, 0.04, -0.128); hbKnot.scale.set(1.2, 0.9, 0.9);
  // tails: segmented ribbons driven by the verlet rope (world space)
  const tails = [0, 1].map(() => { const segs = []; for (let i = 0; i < 5; i++) { const s = mesh(new THREE.BoxGeometry(0.024 - i * 0.002, 1, 0.003), clothLight, world, { receive: false }); segs.push(s); } return segs; });
  const hbKnotAnchor = V();

  /* ── limbs (world space) ── */
  const ARM = { l1: 0.335, l2: 0.28 };        // shoulder→elbow, elbow→wrist (the fist centre sits GRIP further on)
  const GRIP = 0.08;
  /** A fist wrapped round a pole. Local frame: origin = grip centre, +y = pole axis, +x = towards the wrist, z = x × y.
      Palm = two overlapping ellipsoids (broad at the knuckles, narrow at the wrist); each finger = a tapered tube that
      loops round the pole and tucks back into the palm; the thumb folds over the index finger. */
  const taperedArc = (pts, r0, r1, mat, parent) => {
    const curve = new THREE.CatmullRomCurve3(pts), TS = 18, RS = 9;
    const g = new THREE.TubeGeometry(curve, TS, 1, RS, false), pos = g.attributes.position;
    for (let i = 0; i <= TS; i++) {
      const c = curve.getPointAt(i / TS), u = i / TS, r = r0 + (r1 - r0) * Math.pow(u, 0.8) * (1 - 0.12 * Math.sin(u * Math.PI * 3));
      for (let j = 0; j <= RS; j++) { const k = i * (RS + 1) + j; pos.setXYZ(k, c.x + (pos.getX(k) - c.x) * r, c.y + (pos.getY(k) - c.y) * r, c.z + (pos.getZ(k) - c.z) * r); }
    }
    g.computeVertexNormals();
    const m = mesh(g, mat, parent);
    const tip = mesh(new THREE.SphereGeometry(r1, 10, 8), mat, parent); tip.position.copy(pts[pts.length - 1]);
    const root = mesh(new THREE.SphereGeometry(r0 * 1.08, 10, 8), mat, parent); root.position.copy(pts[0]);
    return m;
  };
  const mkFist = (poleR) => {
    const f = new THREE.Group();
    const R = poleR + 0.0105, gap = 1.1, A0 = gap / 2, A1 = Math.PI * 2 - gap / 2;
    // palm: broad knuckle block + narrower heel, slightly domed on the back
    const palm = mesh(new THREE.SphereGeometry(0.5, 22, 16), skin, f); palm.scale.set(0.062, 0.096, 0.07); palm.position.set(0.046, 0, -0.002);
    const heel = mesh(new THREE.SphereGeometry(0.5, 18, 12), skin, f); heel.scale.set(0.05, 0.074, 0.058); heel.position.set(0.078, -0.002, -0.001);
    const thenar = mesh(new THREE.SphereGeometry(0.5, 16, 12), skinDark, f); thenar.scale.set(0.034, 0.04, 0.028); thenar.position.set(0.05, 0.036, 0.024);   // thumb muscle
    // fingers: index (top) … little finger (bottom): [y, base radius, tip radius, arc end]
    [[0.034, 0.0125, 0.0098, A1 - 0.05], [0.0115, 0.0128, 0.0100, A1], [-0.0105, 0.0122, 0.0095, A1], [-0.031, 0.0108, 0.0082, A1 - 0.12]].forEach(([y, r0, r1, end], i) => {
      const pts = []; const n = 9;
      for (let k = 0; k <= n; k++) { const a = A0 + (end - A0) * (k / n); const rr = R + 0.0012 * Math.sin((k / n) * Math.PI); pts.push(V(Math.cos(a) * rr, y - 0.0016 * (k / n) * (i < 2 ? 1 : -1), Math.sin(a) * rr)); }
      taperedArc(pts, r0, r1, skin, f);
      const kn = mesh(new THREE.SphereGeometry(r0 * 1.12, 10, 8), skinDark, f); kn.position.set(Math.cos(A0 - 0.12) * (R + 0.003), y, Math.sin(A0 - 0.12) * (R + 0.003)); // knuckle
    });
    // thumb: starts on the palm, crosses the index finger and ends on the far side of the pole
    taperedArc([V(0.046, 0.05, 0.028), V(0.02, 0.054, 0.04), V(-0.012, 0.05, 0.036), V(-R - 0.003, 0.046, 0.012), V(-R, 0.044, -0.014)], 0.0145, 0.0112, skin, f);
    return f;
  };
  const mkArm = (poleR = 0.02) => {
    const g = new THREE.Group(); world.add(g);
    const up = mesh(limbGeo(ARM.l1, 0.058, 0.047, { swell: 0.014, at: 0.32, width: 0.26 }), skin, g); up.userData.len = ARM.l1;
    const sleeveLen = ARM.l1 * 0.69;
    mesh(limbGeo(sleeveLen, 0.073, 0.067, { swell: 0.01, folds: 0.046 }), jacket, up);
    const cuff = mesh(new THREE.TorusGeometry(0.063, 0.006, 8, 24), binding, up);
    cuff.rotation.x = Math.PI / 2; cuff.position.y = sleeveLen;
    const fore = mesh(limbGeo(ARM.l2, 0.05, 0.034, { swell: 0.012, at: 0.22, width: 0.25 }), skin, g); fore.userData.len = ARM.l2;
    const wrap = mesh(limbGeo(ARM.l2 * 0.62, 0.0455, 0.0385, { swell: 0.003, at: 0.5, width: 0.4, steps: 8 }), clothLight, fore); wrap.position.y = ARM.l2 * 0.38; wrap.userData.len = ARM.l2 * 0.62;
    const band = mesh(new THREE.TorusGeometry(0.039, 0.0075, 8, 20), leatherDark, fore); band.position.y = ARM.l2 * 0.9; band.rotation.x = Math.PI / 2;
    const delt = mesh(new THREE.SphereGeometry(0.079, 24, 18), jacket, g); delt.scale.set(1.0, 1.08, 0.95);
    const elbow = mesh(new THREE.SphereGeometry(0.049, 18, 14), skin, g);
    // hand: a fist around the pole + a short "back of the hand" bridge so any wrist angle stays connected
    const fist = mkFist(poleR); g.add(fist);
    const backGeo = new THREE.SphereGeometry(0.04, 18, 12); backGeo.translate(0, 0.04, 0);
    const back = mesh(backGeo, skin, g); back.userData.len = 0.08;
    return { g, up, fore, delt, elbow, fist, back };
  };
  const armR = mkArm(0.02), armL = mkArm(0.0125);
  const LEG = { l1: 0.47, l2: 0.46 };
  const mkLeg = () => {
    const g = new THREE.Group(); world.add(g);
    const th = mesh(limbGeo(LEG.l1, 0.112, 0.084, { swell: 0.016, at: 0.3, width: 0.3, folds: 0.065 }), cloth, g); th.userData.len = LEG.l1;
    const sh = mesh(limbGeo(LEG.l2, 0.084, 0.06, { swell: 0.009, at: 0.2, width: 0.3, folds: 0.05 }), cloth, g); sh.userData.len = LEG.l2;
    const wr = mesh(limbGeo(LEG.l2 * 0.55, 0.065, 0.058, { swell: 0.002, steps: 6 }), clothLight, sh); wr.position.y = LEG.l2 * 0.42;
    const knee = mesh(new THREE.SphereGeometry(0.086, 16, 12), cloth, g);
    const foot = new THREE.Group(); g.add(foot);
    const fb = mesh(new RoundedBoxGeometry(0.11, 0.075, 0.27, 4, 0.032), bootM, foot); fb.position.set(0, 0.0375, 0.055);
    const sole = mesh(new RoundedBoxGeometry(0.115, 0.018, 0.285, 2, 0.008), leatherDark, foot); sole.position.set(0, 0.009, 0.055);
    return { g, th, sh, knee, foot };
  };
  const legR = mkLeg(), legL = mkLeg();

  /* ── solve ── */
  const io = { mid: V(), end: V() };
  const tmp = { a: V(), b: V(), c: V(), d: V(), e: V(), mid: V() };
  const shoulderR = V(), shoulderL = V(), hipR = V(), hipL = V();
  const wristR = V(), wristL = V(), gripR = V(), gripL = V();
  const footTargetR = V(), footTargetL = V();
  const _w = V(), _u = V(), _fx = V(), _fz = V(), _pm = V(), _pole = V(), _tl = V(), _mat = new THREE.Matrix4();
  head.rotation.order = 'YXZ'; neckBase.rotation.order = 'YXZ';

  /** Two-pass wrist solve: the fist centre must land on `grip`, the wrist sits GRIP behind it along the real forearm line. */
  function reach(arm, sh, grip, axis, pole, wristOut, gripOut) {
    _u.subVectors(grip, sh).normalize();
    _w.copy(grip).addScaledVector(_u, -GRIP); ik3(sh, _w, ARM.l1, ARM.l2, pole, io);
    _u.subVectors(grip, io.mid).normalize();
    _w.copy(grip).addScaledVector(_u, -GRIP); ik3(sh, _w, ARM.l1, ARM.l2, pole, io);
    wristOut.copy(io.end);
    _u.subVectors(grip, io.end); if (_u.length() > 1e-4) _u.normalize(); else _u.set(0, -1, 0);
    gripOut.copy(io.end).addScaledVector(_u, GRIP);                        // actual fist centre (differs from `grip` only when out of reach)
    placeLimb(arm.up, sh, io.mid, ARM.l1); placeLimb(arm.fore, io.mid, io.end, ARM.l2);
    arm.delt.position.copy(sh); arm.elbow.position.copy(io.mid);
    // fist frame: y = pole axis, x = towards the wrist (made perpendicular to y), z = x × y
    const y = tmp.e.copy(axis).normalize();
    _fx.copy(_u).negate(); _fx.addScaledVector(y, -_fx.dot(y)); if (_fx.lengthSq() < 1e-6) _fx.set(1, 0, 0).addScaledVector(y, -y.x); _fx.normalize();
    _fz.crossVectors(_fx, y);
    _mat.makeBasis(_fx, y, _fz); arm.fist.quaternion.setFromRotationMatrix(_mat); arm.fist.position.copy(gripOut);
    _pm.copy(gripOut).addScaledVector(_fx, 0.045);                         // palm centre
    placeLimb(arm.back, io.end, _pm, 0.08);
  }

  /**
   * p: { x, z, yaw, lean, twist, pelvisTwist, roll, crouch, bob, shift:{x,z}, breathe, nod,
   *      lookAt: Vector3|null, lookW, look:{x,y}, blink, flinch, flareR, handR:{pos,dir}, handL:{pos,dir},
   *      heelR, heelL, stride, walk, ropeA, ropeB }
   */
  function solve(p) {
    const sh = p.shift || { x: 0, z: 0 };
    body.position.set(p.x, 0, p.z); body.rotation.y = p.yaw;
    pelvis.position.set(sh.x, 0.93 - (p.crouch || 0) + (p.bob || 0), sh.z);
    pelvis.rotation.set(0, p.pelvisTwist || 0, p.roll || 0);
    spine.rotation.set(p.lean || 0, p.twist || 0, 0);
    const br = 1 + (p.breathe || 0) * 0.012; torso.scale.set(1.16 * br, 1, 0.67 * br);
    body.updateMatrixWorld(true);

    // head tracks the work: the neck takes ~30 %, the head the rest; the world gaze stays on target whatever the torso does
    let gy = 0, gp = 0, eyeYaw = 0;
    if (p.lookAt && p.lookW > 0.001) {
      spine.worldToLocal(_tl.copy(p.lookAt)).sub(neckBase.position);
      gy = Math.atan2(_tl.x, _tl.z); gp = Math.atan2(-_tl.y, Math.hypot(_tl.x, _tl.z));
      eyeYaw = clamp(gy * 0.4, -0.5, 0.5) * p.lookW; gy = clamp(gy * 0.6, -0.8, 0.8) * p.lookW; gp = clamp(gp - 0.12, -0.3, 0.5) * p.lookW;   // eyes take the last part of the downward gaze
    }
    neckBase.rotation.set(0.02 + gp * 0.25, gy * 0.3, 0);
    head.rotation.set((p.nod || 0) + gp * 0.5, gy * 0.7 + ((p.look && p.look.y) || 0), 0);
    body.updateMatrixWorld(true);

    spine.localToWorld(shoulderR.set(-0.262, 0.525, 0)); spine.localToWorld(shoulderL.set(0.262, 0.525, 0));
    pelvis.localToWorld(hipR.set(-0.105, -0.03, 0)); pelvis.localToWorld(hipL.set(0.105, -0.03, 0));
    const fwd = tmp.a.set(0, 0, 1).applyQuaternion(body.quaternion);
    const out = tmp.b.set(1, 0, 0).applyQuaternion(body.quaternion);   // character's left

    // shoulder girdle: the shoulder lifts and rolls forward as the hand rises above it (and shrugs a touch with each breath)
    for (const [s, h, sx] of [[shoulderR, p.handR, -1], [shoulderL, p.handL, 1]]) {
      const lift = clamp((h.pos.y - (s.y - 0.25)) / 0.5);
      s.y += 0.048 * lift + (p.breathe || 0) * 0.004; s.addScaledVector(fwd, 0.034 * lift); s.addScaledVector(out, -sx * 0.012 * lift);
    }

    // legs: planted stance (left foot forward — towards the anvil), heel-lift pivots about the toes
    const st = p.stride || 0, walk = p.walk || 0;
    body.localToWorld(footTargetR.set(-0.17, 0.0, -0.1 + Math.sin(st) * 0.16 * walk));
    body.localToWorld(footTargetL.set(0.19, 0.0, 0.12 + Math.sin(st + Math.PI) * 0.16 * walk));
    footTargetR.y += Math.max(0, Math.cos(st)) * 0.07 * walk; footTargetL.y += Math.max(0, -Math.cos(st)) * 0.07 * walk;
    for (const [leg, hipP, ft, sx, heel, yaw] of [[legR, hipR, footTargetR, -1, p.heelR || 0, -0.3], [legL, hipL, footTargetL, 1, p.heelL || 0, 0.14]]) {
      const lift = Math.sin(heel) * 0.17, ankle = tmp.c.copy(ft); ankle.y += 0.075 + lift;
      ik3(hipP, ankle, LEG.l1, LEG.l2, tmp.d.copy(fwd).addScaledVector(out, sx * 0.28).add(V(0, 0.1, 0)), io);
      placeLimb(leg.th, hipP, io.mid, LEG.l1); placeLimb(leg.sh, io.mid, io.end, LEG.l2);
      leg.knee.position.copy(io.mid);
      const thigh = apronThighs[sx < 0 ? 0 : 1];
      spine.worldToLocal(thigh.hip.copy(hipP));
      spine.worldToLocal(thigh.knee.copy(io.mid));
      leg.foot.position.copy(ft); leg.foot.position.y += lift; leg.foot.position.addScaledVector(fwd, -0.17 * (1 - Math.cos(heel)));
      leg.foot.rotation.set(0, body.rotation.y + yaw, 0); leg.foot.rotateX(-heel);
    }
    fitApron();

    // arms: elbows flare out when the hand is high, tuck in when it's low
    const fl = clamp(p.flareR || 0);
    _pole.set(0, -1 + fl * 0.5, 0).addScaledVector(out, -(0.5 + fl * 0.55)).addScaledVector(fwd, -0.15 + fl * 0.25);
    reach(armR, shoulderR, p.handR.pos, p.handR.dir, _pole, wristR, gripR);
    _pole.set(0, -1, 0).addScaledVector(out, 0.55).addScaledVector(fwd, -0.2);
    reach(armL, shoulderL, p.handL.pos, p.handL.dir, _pole, wristL, gripL);

    // eyes + blink + brows
    const bl = clamp(p.blink || 0), fk = clamp(p.flinch || 0), lk = p.look || { x: 0, y: 0 };
    for (const e of eyes) { e.lid.scale.y = 0.9 * (0.12 + 0.88 * (bl + fk * 0.55 > 1 ? 1 : (bl + fk * 0.55))) + 0.02; e.pu.position.x = lk.x * 0.003 + eyeYaw * 0.011; e.pu.position.y = lk.y * 0.004; }
    brows[0].position.y = 0.045 - fk * 0.008; brows[1].position.y = 0.045 - fk * 0.008;
    brows[0].rotation.z = Math.PI / 2 - 0.2 - fk * 0.25; brows[1].rotation.z = Math.PI / 2 + 0.2 + fk * 0.25;

    // headband tails: anchor + rope in world space
    head.localToWorld(hbKnotAnchor.set(0, 0.04, -0.14));
    tails.forEach((segs, k) => {
      const pts = k ? p.ropeB : p.ropeA; if (!pts) return;
      for (let i = 0; i < segs.length; i++) {
        const a = pts[i], b = pts[i + 1]; if (!a || !b) continue; placeLimb(segs[i], a, b, 1);
        segs[i].quaternion.multiply(_q.setFromAxisAngle(UP, k ? 0.5 : -0.4));
      }
    });
    return { shoulderR, shoulderL, hbKnot: hbKnotAnchor, wristR, wristL, gripR, gripL, headWorld: head.getWorldPosition(tmp.mid) };
  }

  /* hammer + tongs live here so they can be held by the hands */
  const hammer = new THREE.Group(); world.add(hammer);
  mesh(new THREE.CylinderGeometry(0.0185, 0.0215, 0.5, 14), wood, hammer).position.y = 0.17;
  const hHead = new THREE.Group(); hHead.position.y = 0.4; hammer.add(hHead);
  mesh(new RoundedBoxGeometry(0.17, 0.075, 0.075, 3, 0.012), iron, hHead);
  const face = mesh(new THREE.CylinderGeometry(0.036, 0.04, 0.02, 20), iron, hHead); face.rotation.z = Math.PI / 2; face.position.x = 0.09;
  const peen = mesh(new THREE.CylinderGeometry(0.022, 0.036, 0.05, 16), iron, hHead); peen.rotation.z = Math.PI / 2; peen.position.x = -0.1;
  mesh(new THREE.SphereGeometry(0.0235, 12, 8), wood, hammer).position.y = -0.076;
  const tongA = mesh(new THREE.CylinderGeometry(0.0085, 0.0075, 1, 8), iron, world), tongB = mesh(new THREE.CylinderGeometry(0.0085, 0.0075, 1, 8), iron, world);
  const jawA = mesh(new THREE.BoxGeometry(0.014, 0.05, 0.012), iron, world), jawB = mesh(new THREE.BoxGeometry(0.014, 0.05, 0.012), iron, world);

  return { world, body, pelvis, spine, head, solve, hammer, hHead, tongs: { a: tongA, b: tongB, jawA, jawB }, mats: { skin, cloth, leather, red, hair }, arms: { R: armR, L: armL }, ik3,
    dispose() { world.traverse(o => { o.geometry && o.geometry.dispose(); }); } };
}
