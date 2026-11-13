/* The forge room: furnace, anvil, stump, quench trough, wall, window + moonlight, shelf of trophies, props.
   World units are metres; floor y = 0; wall z = -1.45; camera looks down -z. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { plankTexture, brickTexture, plasterTexture, grainTexture, glowTexture, flameTexture, smokeTexture, coalGlowTexture, rng } from './util.js';
import { createBlade } from './blade3d.js';
import { WEAPONS, GRADES } from '../geometry.js';
import { cssColor } from './util.js';

export const LAYOUT = {
  anvil: new THREE.Vector3(1.0, 0.62, -0.02), anvilTop: 0.93,
  trough: new THREE.Vector3(2.55, 0, 0.1), troughSurface: 0.7,
  furnaceMouth: new THREE.Vector3(-1.05, 0.62, -0.42),
};

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export function createWorld(T, hostEl) {
  const group = new THREE.Group(); group.name = 'forge-room';
  const R = rng(5);
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const add = (geo, mat, parent = group, { cast = true, receive = true } = {}) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = receive; parent.add(m); return m; };

  /* floor + wall + beams */
  const floorTex = plankTexture({ w: 512, h: 512, base: '#2a1f16', planks: 7, repeat: [4, 3], horizontal: true });
  const floorBump = grainTexture({ amp: 70, seed: 2, repeat: [6, 4] });
  const floor = add(new THREE.PlaneGeometry(14, 9), std({ map: floorTex, bumpMap: floorBump, bumpScale: 1, roughness: 0.92, color: '#b8a898' }), group, { cast: false });
  floor.rotation.x = -Math.PI / 2; floor.position.set(0.8, 0, 0.5);
  const wallTex = plasterTexture({ base: '#221f1c', repeat: [3, 1.5] });
  const wall = add(new THREE.PlaneGeometry(14, 6), std({ map: wallTex, roughness: 0.96, color: '#9a928a' }), group, { cast: false });
  wall.position.set(0.8, 2.6, -1.45);
  const timber = std({ color: '#2d2016', roughness: 0.95, metalness: 0, map: plankTexture({ w: 128, h: 512, base: '#2f2218', planks: 1, seed: 3 }) });
  for (const x of [-2.05, 0.15, 2.0, 3.6]) add(new THREE.BoxGeometry(0.17, 5, 0.12), timber).position.set(x, 2.5, -1.38);
  for (const y of [2.55, 0.2]) add(new THREE.BoxGeometry(14, 0.15, 0.12), timber).position.set(0.8, y, -1.38);

  /* ── furnace ── */
  const furn = new THREE.Group(); furn.position.set(-1.05, 0, -0.92); group.add(furn);
  const brick = std({ map: brickTexture({ base: '#34302c', mortar: '#0d0b09', repeat: [1, 1] }), roughness: 0.95, bumpMap: grainTexture({ amp: 110, seed: 6, repeat: [3, 3] }), bumpScale: 1.1, color: '#cfc6bd' });
  const mouthW = 0.78, mouthH = 0.5, mouthY = 0.42;
  add(new THREE.BoxGeometry(1.5, mouthY, 1.0), brick, furn).position.set(0, mouthY / 2, 0);
  add(new THREE.BoxGeometry(1.5, 0.55, 1.0), brick, furn).position.set(0, mouthY + mouthH + 0.275, 0);
  for (const sx of [-1, 1]) add(new THREE.BoxGeometry((1.5 - mouthW) / 2, mouthH, 1.0), brick, furn).position.set(sx * (mouthW / 2 + (1.5 - mouthW) / 4), mouthY + mouthH / 2, 0);
  add(new THREE.BoxGeometry(mouthW, mouthH, 0.1), std({ color: '#0c0807', roughness: 1 }), furn).position.set(0, mouthY + mouthH / 2, -0.45);
  const lintel = add(new RoundedBoxGeometry(1.0, 0.1, 0.16, 2, 0.02), std({ color: '#2d2016', roughness: 0.85 }), furn); lintel.position.set(0, mouthY + mouthH + 0.04, 0.5);
  // hood + chimney
  const hood = add(new THREE.CylinderGeometry(0.28, 0.68, 0.9, 4, 1), brick, furn); hood.rotation.y = Math.PI / 4; hood.position.set(0, 1.45 + 0.1, 0); hood.scale.set(1, 1, 0.8);
  add(new THREE.BoxGeometry(0.42, 1.6, 0.42), brick, furn).position.set(0, 2.5, -0.15);
  // coals + flames
  const coalGeo = new THREE.IcosahedronGeometry(0.34, 2);
  { const p = coalGeo.attributes.position; for (let i = 0; i < p.count; i++) { const n = 1 + (R() - 0.5) * 0.28; p.setXYZ(i, p.getX(i) * n, p.getY(i) * n * 0.34, p.getZ(i) * n); } coalGeo.computeVertexNormals();
    const uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) * 1.4 + 0.5; uv[i * 2 + 1] = p.getZ(i) * 1.4 + 0.5; } coalGeo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); }
  const coalMat = std({ color: '#100a07', emissive: new THREE.Color(0xff7a1c), emissiveMap: coalGlowTexture(), emissiveIntensity: 0.2, roughness: 0.95 });
  const coals = add(coalGeo, coalMat, furn, { cast: false }); coals.position.set(0, mouthY + 0.04, 0.1); coals.scale.set(1.0, 1, 0.95);
  const flameTex = flameTexture(), glowTex = glowTexture(), smokeTex = smokeTexture();
  const flames = [];
  for (let i = 0; i < 6; i++) {
    const m = new THREE.SpriteMaterial({ map: flameTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.9, color: i % 2 ? 0xffc060 : 0xff8a30 });
    const s = new THREE.Sprite(m); s.position.set(-0.24 + i * 0.1, mouthY + 0.32, 0.12 + (i % 2) * 0.06); s.userData = { ph: R() * 6, bw: 0.2 + R() * 0.12, bh: 0.34 + R() * 0.16, x0: s.position.x }; furn.add(s); flames.push(s);
  }
  const mouthGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, color: 0xff7a1c, opacity: 0.0 }));
  mouthGlow.position.set(0, mouthY + 0.3, 0.55); mouthGlow.scale.set(1.9, 1.5, 1); furn.add(mouthGlow);
  // one spot (a single shadow pass) instead of a point light (six)
  const furnLight = new THREE.SpotLight(new THREE.Color(T.orange).lerp(new THREE.Color(0xffa040), 0.4), 0, 9, 1.25, 0.9, 1.5);
  furnLight.position.set(-1.05, 0.85, -0.2); furnLight.target.position.set(0.7, 0.95, 0.1);
  furnLight.castShadow = true; furnLight.shadow.mapSize.set(1024, 1024); furnLight.shadow.bias = -0.0006; furnLight.shadow.radius = 4; furnLight.shadow.camera.near = 0.2; furnLight.shadow.camera.far = 9;
  group.add(furnLight, furnLight.target);
  const furnFill = new THREE.PointLight(new THREE.Color(0xff8a30), 0, 5, 1.8); furnFill.position.set(-0.7, 0.8, 0.3); group.add(furnFill);
  // chimney smoke (sprites)
  const smoke = [];
  for (let i = 0; i < 8; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, depthWrite: false, transparent: true, opacity: 0, color: 0x6c7480 })); s.userData = { t: i / 8 }; s.position.set(-1.05, 3.3, -1.1); group.add(s); smoke.push(s); }
  // embers floating from the coals
  const emberPos = new Float32Array(24 * 3), emberGeo = new THREE.BufferGeometry(); emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
  const embers = new THREE.Points(emberGeo, new THREE.PointsMaterial({ map: glowTex, size: 0.05, color: 0xffa040, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
  embers.frustumCulled = false; group.add(embers);
  const emberSeed = Array.from({ length: 24 }, () => ({ t: R(), x: (R() - 0.5) * 0.5, z: (R() - 0.5) * 0.3, sp: 0.18 + R() * 0.2, sw: R() * 6 }));

  /* ── anvil + stump ── */
  const ANV_S = 1.28, STUMP_H = 0.54;
  const stump = add(new THREE.CylinderGeometry(0.25, 0.28, STUMP_H, 28), std({ map: plankTexture({ w: 256, h: 256, base: '#4b3220', planks: 5, seed: 12 }), roughness: 0.9, bumpMap: grainTexture({ amp: 110, seed: 5, repeat: [4, 2] }), bumpScale: 1.8 }));
  stump.position.set(LAYOUT.anvil.x, STUMP_H / 2, LAYOUT.anvil.z);
  add(new THREE.TorusGeometry(0.265, 0.014, 6, 28), std({ color: '#2a2a2e', metalness: 0.8, roughness: 0.5 })).position.set(LAYOUT.anvil.x, 0.44, LAYOUT.anvil.z);
  const ap = [[-0.2, 0.31], [0.14, 0.31], [0.3, 0.3], [0.43, 0.275], [0.3, 0.255], [0.2, 0.24], [0.12, 0.2], [0.08, 0.15], [0.1, 0.06], [0.16, 0.03], [0.16, 0], [-0.16, 0], [-0.16, 0.03], [-0.1, 0.06], [-0.08, 0.15], [-0.12, 0.2], [-0.2, 0.24], [-0.23, 0.28]];
  const shape = new THREE.Shape(); ap.forEach(([x, y], i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y))); shape.closePath();
  const anvGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.2, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2 }); anvGeo.translate(0, 0, -0.1);
  const anvilMat = std({ color: '#3d424b', metalness: 0.92, roughness: 0.42, bumpMap: grainTexture({ amp: 120, seed: 14, repeat: [4, 2] }), bumpScale: 0.6, envMapIntensity: 1.1 });
  const anvil = add(anvGeo, anvilMat); anvil.position.set(LAYOUT.anvil.x, STUMP_H, LAYOUT.anvil.z); anvil.scale.setScalar(ANV_S);
  const face = add(new RoundedBoxGeometry(0.36 * ANV_S, 0.014, 0.19 * ANV_S, 2, 0.005), std({ color: '#8b929c', metalness: 0.95, roughness: 0.2, envMapIntensity: 1.2 })); face.position.set(LAYOUT.anvil.x - 0.04 * ANV_S, LAYOUT.anvilTop + 0.004, LAYOUT.anvil.z);
  add(new THREE.BoxGeometry(0.04, 0.016, 0.04), std({ color: '#0a0a0b', roughness: 1 })).position.set(LAYOUT.anvil.x + 0.09, LAYOUT.anvilTop + 0.01, LAYOUT.anvil.z);

  /* ── quench trough ── */
  const tr = new THREE.Group(); tr.position.copy(LAYOUT.trough); group.add(tr);
  const trWood = std({ color: '#d8c8b8', map: plankTexture({ w: 256, h: 256, base: '#5a3f29', planks: 4, seed: 18, horizontal: true }), roughness: 0.85, bumpMap: grainTexture({ amp: 100, seed: 16, repeat: [3, 1] }), bumpScale: 1.4 });
  const TW = 1.25, TD = 0.5, TH = 0.8;
  add(new THREE.BoxGeometry(TW, TH - 0.1, 0.06), trWood, tr).position.set(0, (TH - 0.1) / 2, TD / 2);
  add(new THREE.BoxGeometry(TW, TH - 0.1, 0.06), trWood, tr).position.set(0, (TH - 0.1) / 2, -TD / 2);
  for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.06, TH - 0.1, TD), trWood, tr).position.set(sx * TW / 2, (TH - 0.1) / 2, 0);
  add(new THREE.BoxGeometry(TW, 0.06, TD), trWood, tr).position.set(0, 0.03, 0);
  for (const x of [-0.4, 0.4]) { add(new THREE.BoxGeometry(0.035, TH - 0.06, TD + 0.1), std({ color: '#26262a', metalness: 0.8, roughness: 0.5 }), tr).position.set(x, (TH - 0.06) / 2, 0); }
  for (const sz of [-1, 1]) add(new THREE.BoxGeometry(TW + 0.08, 0.04, 0.1), trWood, tr).position.set(0, TH - 0.03, sz * (TD / 2 + 0.01));
  for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.1, 0.04, TD), trWood, tr).position.set(sx * (TW / 2 + 0.01), TH - 0.03, 0);
  const waterGeo = new THREE.PlaneGeometry(TW - 0.14, TD - 0.12, 24, 8); waterGeo.rotateX(-Math.PI / 2);
  const water = add(waterGeo, new THREE.MeshPhysicalMaterial({ color: new THREE.Color(T.blue || '#3b82f6').multiplyScalar(0.28), roughness: 0.05, metalness: 0, transparent: true, opacity: 0.9, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.4, emissive: new THREE.Color(0x0f3a5e), emissiveIntensity: 0.9 }), tr, { cast: false });
  water.position.y = LAYOUT.troughSurface + 0.03;
  const waterBase = Float32Array.from(waterGeo.attributes.position.array);

  /* ── props: bucket, barrel, coal bin, hanging tools ── */
  const barrel = new THREE.Group(); barrel.position.set(-2.25, 0, -0.75); group.add(barrel);
  add(new THREE.CylinderGeometry(0.3, 0.27, 0.75, 24), std({ map: plankTexture({ w: 256, h: 256, base: '#3f2c1c', planks: 9, seed: 20 }), roughness: 0.85 }), barrel).position.y = 0.375;
  for (const y of [0.12, 0.6]) { const h = add(new THREE.TorusGeometry(0.285, 0.014, 6, 28), std({ color: '#2c2c30', metalness: 0.8, roughness: 0.5 }), barrel); h.rotation.x = Math.PI / 2; h.position.y = y; }
  add(new THREE.CircleGeometry(0.27, 24), std({ color: '#0e2230', roughness: 0.1, metalness: 0.1 }), barrel).position.set(0, 0.73, 0);
  barrel.children[barrel.children.length - 1].rotation.x = -Math.PI / 2;
  const bin = new THREE.Group(); bin.position.set(-2.1, 0, 0.1); group.add(bin);
  add(new RoundedBoxGeometry(0.6, 0.36, 0.42, 2, 0.02), std({ map: plankTexture({ w: 128, h: 128, base: '#38271a', planks: 4, seed: 22 }), roughness: 0.9 }), bin).position.y = 0.18;
  const coalPile = add(new THREE.IcosahedronGeometry(0.26, 1), std({ color: '#141210', roughness: 0.6, metalness: 0.2 }), bin); coalPile.position.y = 0.36; coalPile.scale.set(1.1, 0.5, 0.7);
  // wall-hung tools near the furnace
  const toolMat = std({ color: '#4b525c', metalness: 0.85, roughness: 0.5 });
  const rack = add(new THREE.BoxGeometry(1.1, 0.05, 0.06), timber); rack.position.set(-0.35, 1.7, -1.35);
  for (let i = 0; i < 4; i++) {
    const g = new THREE.Group(); g.position.set(-0.75 + i * 0.26, 1.66, -1.33); group.add(g);
    if (i % 2 === 0) { add(new THREE.CylinderGeometry(0.012, 0.012, 0.55, 8), toolMat, g).position.y = -0.27; const j = add(new THREE.BoxGeometry(0.09, 0.05, 0.04), toolMat, g); j.position.y = -0.56; }
    else { add(new THREE.CylinderGeometry(0.016, 0.016, 0.46, 8), std({ color: '#6b4a2b', roughness: 0.8 }), g).position.y = -0.23; add(new THREE.BoxGeometry(0.12, 0.06, 0.06), toolMat, g).position.y = -0.48; }
  }

  const troughLight = new THREE.PointLight(0x7da2e0, 1.1, 4.5, 1.8); troughLight.position.set(2.5, 1.5, 0.9); group.add(troughLight);

  /* ── window + moonlight ── */
  const win = new THREE.Group(); win.position.set(2.9, 1.8, -1.4); group.add(win);
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.85), new THREE.MeshBasicMaterial({ color: new THREE.Color(0x1d2c52), toneMapped: false })); win.add(sky);
  const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xcfe0ff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); moon.position.set(0.18, 0.12, 0.02); moon.scale.set(0.55, 0.55, 1); win.add(moon);
  const moonDisc = new THREE.Mesh(new THREE.CircleGeometry(0.055, 20), new THREE.MeshBasicMaterial({ color: 0xeaf2ff, toneMapped: false })); moonDisc.position.set(0.18, 0.12, 0.01); win.add(moonDisc);
  for (const [w, h, x, y] of [[1.05, 0.06, 0, 0.45], [1.05, 0.06, 0, -0.45], [0.06, 0.96, -0.5, 0], [0.06, 0.96, 0.5, 0], [0.04, 0.9, 0, 0], [1.0, 0.04, 0, 0]]) add(new THREE.BoxGeometry(w, h, 0.07), timber, win).position.set(x, y, 0.03);
  const moonLight = new THREE.DirectionalLight(0x8db0ff, 0.75); moonLight.position.set(3.6, 3.6, -0.6); moonLight.target.position.set(0.8, 0.8, 0.1);
  moonLight.castShadow = true; moonLight.shadow.mapSize.set(1024, 1024); const sc = moonLight.shadow.camera; sc.left = -3; sc.right = 3; sc.top = 3; sc.bottom = -1; sc.near = 0.5; sc.far = 12; moonLight.shadow.bias = -0.0005; moonLight.shadow.radius = 3;
  group.add(moonLight, moonLight.target);
  // light shaft
  const shaftTex = (() => { const c = document.createElement('canvas'); c.width = 64; c.height = 128; const g = c.getContext('2d'); const gr = g.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, 'rgba(160,190,255,.34)'); gr.addColorStop(1, 'rgba(160,190,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 128); g.globalCompositeOperation = 'destination-in'; const gx = g.createLinearGradient(0, 0, 64, 0); gx.addColorStop(0, 'rgba(0,0,0,0)'); gx.addColorStop(0.3, 'rgba(0,0,0,1)'); gx.addColorStop(0.7, 'rgba(0,0,0,1)'); gx.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gx; g.fillRect(0, 0, 64, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const shaft = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 2.6), new THREE.MeshBasicMaterial({ map: shaftTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, opacity: 0.28, toneMapped: false }));
  shaft.position.set(2.25, 0.7, -1.2); shaft.rotation.set(0, 0, -0.55); group.add(shaft);

  /* ── lantern ── */
  const lan = new THREE.Group(); lan.position.set(0.3, 3.2, -0.55); group.add(lan);
  add(new THREE.CylinderGeometry(0.006, 0.006, 1.0, 6), std({ color: '#222', metalness: 0.7, roughness: 0.6 }), lan).position.y = -0.5;
  const lanBody = add(new THREE.CylinderGeometry(0.085, 0.07, 0.2, 14), std({ color: '#d98a3a', emissive: new THREE.Color(0xff9a3a), emissiveIntensity: 1.3, roughness: 0.5 }), lan, { cast: false }); lanBody.position.y = -1.1;
  add(new THREE.ConeGeometry(0.1, 0.07, 14), std({ color: '#1d1a17', metalness: 0.7, roughness: 0.5 }), lan).position.y = -0.975;
  const lanGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffa040, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.4 })); lanGlow.position.y = -1.1; lanGlow.scale.set(0.7, 0.7, 1); lan.add(lanGlow);
  const lanLight = new THREE.PointLight(0xffa860, 0.55, 4.5, 1.8); lanLight.position.set(0.3, 1.9, 0.55); group.add(lanLight);

  /* ── trophy rack (katana-kake): three stacked pegs on a backing plank ── */
  const shelf = new THREE.Group(); shelf.position.set(1.78, 1.52, -1.38); group.add(shelf);
  add(new THREE.BoxGeometry(0.9, 0.66, 0.03), std({ color: '#8a6644', roughness: 0.9, map: plankTexture({ w: 128, h: 256, base: '#5a3f29', planks: 3, seed: 40 }) }), shelf).position.set(0.0, 0.2, -0.015);
  const trophyGroup = new THREE.Group(); shelf.add(trophyGroup);
  const emptyTag = new THREE.Group(); shelf.add(emptyTag);
  { const c = document.createElement('canvas'); c.width = 256; c.height = 48; const g = c.getContext('2d'); g.fillStyle = '#8b949e'; g.font = '700 20px ui-monospace, Menlo, monospace'; g.textAlign = 'center'; g.fillText('RACK EMPTY', 128, 32);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const m = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.094), new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: 0.5 })); m.position.set(0, 0.2, 0.01); emptyTag.add(m); }
  let trophyKey = '';
  function setTrophies(list) {
    const key = list.map(t => `${t.weapon}:${t.grade}`).join('|');
    if (key === trophyKey) return; trophyKey = key;
    while (trophyGroup.children.length) { const c = trophyGroup.children.pop(); c.traverse(o => { o.geometry && o.geometry.dispose && o.geometry.dispose(); }); }
    emptyTag.visible = !list.length;
    list.slice(0, 3).forEach((tr, i) => {
      const wp = WEAPONS[tr.weapon] || WEAPONS.katana;
      const gc = cssColor(hostEl, GRADES[tr.grade]?.color || 'var(--t3)', '#8b949e');
      const b = createBlade(wp, { cordColor: gc.clone().multiplyScalar(0.55), goldColor: gc });
      b.update({ L: wp.L, s: 1, curve: wp.curve, h: wp.h, heat: 0, hamon: 1, fitting: 1, glowColor: gc, snap: true });
      const k = Math.min(0.66, 0.78 / ((wp.L + 30 + (wp.pole || 0)) * 0.0085 + 0.2) * 0.62);
      b.group.scale.setScalar(k); b.group.position.set(-0.2, 0.4 - i * 0.2, 0.05); trophyGroup.add(b.group);
      for (const px of [-0.3, 0.12]) { const peg = add(new THREE.BoxGeometry(0.03, 0.03, 0.07), timber, trophyGroup); peg.position.set(px, 0.37 - i * 0.2, 0.04); }
      const gem = add(new THREE.SphereGeometry(0.018, 12, 10), new THREE.MeshStandardMaterial({ color: gc, emissive: gc, emissiveIntensity: 1.6, roughness: 0.3 }), trophyGroup, { cast: false }); gem.position.set(0.36, 0.4 - i * 0.2, 0.03);
    });
  }

  const water0 = { t: 0, amp: 0 };
  function update(t, dt, { fh = 1, flare = 0, nz = 0.5, lanSwing = 0, steelHeat = 0, ripple = 0 } = {}) {
    const f = Math.max(0, fh);
    furnLight.intensity = (3.6 + 7.5 * f + 3 * flare) * (0.84 + 0.3 * nz); furnFill.intensity = (0.4 + 1.6 * f + flare) * (0.85 + 0.3 * nz);
    mouthGlow.material.opacity = Math.min(1, f * (0.5 + 0.35 * nz) + flare * 0.3);
    coalMat.emissiveIntensity = 0.1 + f * (1.15 + 0.4 * nz) + flare * 0.8;
    flames.forEach((s, i) => { const u = s.userData; const k = 0.55 + 0.45 * Math.sin(t * (7 + i) + u.ph) * Math.sin(t * 3.1 + u.ph * 2); const hgt = u.bh * (0.3 + f * 1.0 + flare * 0.45) * (0.8 + 0.3 * k); s.scale.set(u.bw * (0.7 + 0.3 * f), Math.max(0.01, hgt), 1); s.position.y = 0.42 + hgt * 0.5 - 0.02; s.position.x = u.x0 + Math.sin(t * 2 + u.ph) * 0.02; s.material.opacity = Math.min(0.95, 0.15 + f * 0.8); });
    smoke.forEach(s => { const u = s.userData; u.t = (u.t + dt * 0.06) % 1; s.position.y = 3.3 + u.t * 1.2; s.position.x = -1.05 + u.t * 0.25 + Math.sin(u.t * 5 + t) * 0.04; const sz = 0.5 + u.t * 1.2; s.scale.set(sz, sz, 1); s.material.opacity = 0.16 * Math.sin(Math.PI * u.t) * Math.min(1, f + 0.1); });
    embers.material.opacity = Math.min(1, f * 1.1);
    for (let i = 0; i < emberSeed.length; i++) { const e = emberSeed[i]; e.t = (e.t + dt * e.sp * 0.5) % 1; emberPos[i * 3] = -1.05 + e.x + Math.sin(t * 1.3 + e.sw) * 0.08 * e.t; emberPos[i * 3 + 1] = 0.55 + e.t * 1.6; emberPos[i * 3 + 2] = -0.62 + e.z + e.t * 0.4; }
    emberGeo.attributes.position.needsUpdate = true;
    lan.rotation.z = lanSwing; lanLight.intensity = 0.5 + 0.12 * nz;
    // water: gentle swell + quench ripples
    water0.amp += (ripple - water0.amp) * Math.min(1, dt * 5);
    const p = waterGeo.attributes.position.array;
    for (let i = 0; i < p.length; i += 3) { const x = waterBase[i], z = waterBase[i + 2]; p[i + 1] = Math.sin(x * 5 + t * 1.6) * 0.004 + Math.sin(z * 8 + t * 2.1) * 0.003 + water0.amp * 0.02 * Math.sin(x * 14 - t * 11 + z * 5) * Math.exp(-Math.abs(x - 0.0) * 0.8); }
    waterGeo.attributes.position.needsUpdate = true; waterGeo.computeVertexNormals();
    moonLight.intensity = 0.65 + 0.1 * Math.sin(t * 0.5);
  }
  return { group, update, setTrophies, furnLight, moonLight, lanLight, water, coals, dispose() { group.traverse(o => { o.geometry && o.geometry.dispose && o.geometry.dispose(); }); } };
}
