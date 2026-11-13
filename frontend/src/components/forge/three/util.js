/* Shared helpers for the 3D forge: theme colours, seeded noise, procedural canvas textures (no image assets). */
import * as THREE from 'three';

/** Resolve a theme token (`--orange`) or a `var(--x)` string to a THREE.Color. Falls back safely. */
export function cssColor(el, token, fallback) {
  try {
    let name = token;
    const m = /var\((--[\w-]+)\)/.exec(token || '');
    if (m) name = m[1];
    if (name && name.startsWith('--') && el && typeof getComputedStyle === 'function') {
      const v = getComputedStyle(el).getPropertyValue(name).trim();
      if (/^(#|rgb|hsl)/i.test(v)) return new THREE.Color(v);
    } else if (/^(#|rgb|hsl)/i.test(token || '')) return new THREE.Color(token);
  } catch { /* fall through */ }
  return new THREE.Color(fallback);
}

export function rng(seed = 1) {            // mulberry32
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
function tex(c, { repeat = [1, 1], srgb = true, aniso = 4 } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; return t;
}

/** Fine grain (leather / skin pores / cloth). Mostly used as bumpMap + subtle colour variation. */
export function grainTexture({ size = 128, base = '#808080', amp = 40, seed = 3, repeat = [2, 2], srgb = false } = {}) {
  const c = canvas(size, size), g = c.getContext('2d'), r = rng(seed);
  g.fillStyle = base; g.fillRect(0, 0, size, size);
  const id = g.getImageData(0, 0, size, size);
  for (let i = 0; i < id.data.length; i += 4) { const n = (r() - 0.5) * amp; id.data[i] += n; id.data[i + 1] += n; id.data[i + 2] += n; }
  g.putImageData(id, 0, 0);
  return tex(c, { repeat, srgb });
}

/** Woven cloth: crossing threads. */
export function weaveTexture({ size = 128, a = '#2c3d63', b = '#243457', seed = 5, repeat = [4, 4] } = {}) {
  const c = canvas(size, size), g = c.getContext('2d'), r = rng(seed), n = 32, s = size / n;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { g.fillStyle = (x + y) % 2 ? a : b; g.globalAlpha = 0.85 + r() * 0.15; g.fillRect(x * s, y * s, s, s); }
  g.globalAlpha = 0.07; g.fillStyle = '#000'; for (let i = 0; i < 90; i++) g.fillRect(r() * size, r() * size, 1 + r() * 14, 1);
  return tex(c, { repeat });
}

/** Wooden planks with grain; `horizontal` plank orientation. */
export function plankTexture({ w = 512, h = 512, base = '#4a3322', seam = '#1d130b', planks = 6, seed = 7, repeat = [2, 2], horizontal = false } = {}) {
  const c = canvas(w, h), g = c.getContext('2d'), r = rng(seed);
  const col = new THREE.Color(base);
  for (let i = 0; i < planks; i++) {
    const t = r() * 0.28 - 0.14, cc = col.clone().offsetHSL(0, 0, t);
    g.fillStyle = `#${cc.getHexString()}`;
    if (horizontal) g.fillRect(0, (i * h) / planks, w, h / planks + 1); else g.fillRect((i * w) / planks, 0, w / planks + 1, h);
    g.globalAlpha = 0.16;
    for (let k = 0; k < 34; k++) {
      g.strokeStyle = r() > 0.5 ? '#000' : '#fff'; g.lineWidth = 0.6 + r() * 1.4; g.beginPath();
      if (horizontal) { const y = (i * h) / planks + r() * (h / planks); g.moveTo(0, y); g.bezierCurveTo(w * 0.3, y + (r() - 0.5) * 6, w * 0.6, y + (r() - 0.5) * 6, w, y); }
      else { const x = (i * w) / planks + r() * (w / planks); g.moveTo(x, 0); g.bezierCurveTo(x + (r() - 0.5) * 6, h * 0.3, x + (r() - 0.5) * 6, h * 0.6, x, h); }
      g.stroke();
    }
    g.globalAlpha = 1;
    g.fillStyle = seam;
    if (horizontal) g.fillRect(0, (i * h) / planks - 1, w, 3); else g.fillRect((i * w) / planks - 1, 0, 3, h);
  }
  return tex(c, { repeat });
}

/** Stone / brick wall. */
export function brickTexture({ w = 512, h = 512, base = '#3a3835', mortar = '#16140f', rows = 8, cols = 4, seed = 11, repeat = [1, 1] } = {}) {
  const c = canvas(w, h), g = c.getContext('2d'), r = rng(seed); g.fillStyle = mortar; g.fillRect(0, 0, w, h);
  const col = new THREE.Color(base), bh = h / rows, bw = w / cols;
  for (let y = 0; y < rows; y++) for (let x = -1; x < cols; x++) {
    const cc = col.clone().offsetHSL((r() - 0.5) * 0.02, 0, (r() - 0.5) * 0.12);
    g.fillStyle = `#${cc.getHexString()}`; const ox = (y % 2) * (bw / 2);
    g.beginPath(); g.roundRect(x * bw + ox + 2, y * bh + 2, bw - 4, bh - 4, 5); g.fill();
    g.globalAlpha = 0.18; g.fillStyle = '#000'; for (let k = 0; k < 40; k++) g.fillRect(x * bw + ox + r() * bw, y * bh + r() * bh, 1 + r() * 3, 1 + r() * 2); g.globalAlpha = 1;
  }
  return tex(c, { repeat });
}

/** Plaster wall with stains. */
export function plasterTexture({ size = 512, base = '#2a2723', seed = 21, repeat = [2, 1] } = {}) {
  const c = canvas(size, size), g = c.getContext('2d'), r = rng(seed); g.fillStyle = base; g.fillRect(0, 0, size, size);
  for (let i = 0; i < 60; i++) { const x = r() * size, y = r() * size, rad = 30 + r() * 120; const gr = g.createRadialGradient(x, y, 0, x, y, rad); const d = r() > 0.5; gr.addColorStop(0, d ? 'rgba(0,0,0,.22)' : 'rgba(255,240,220,.07)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2); }
  return tex(c, { repeat });
}

/** Soft round glow (sprites). */
export function glowTexture(size = 128, stops = [[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,255,255,.55)'], [1, 'rgba(255,255,255,0)']]) {
  const c = canvas(size, size), g = c.getContext('2d'), gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([o, col]) => gr.addColorStop(o, col)); g.fillStyle = gr; g.fillRect(0, 0, size, size); return tex(c, { srgb: true });
}

/** Horizontal streak (sparks): bright head on the right fading to the left. */
export function streakTexture() {
  const c = canvas(128, 16), g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 128, 0);
  gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.7, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,1)');
  g.fillStyle = gr; g.beginPath(); g.moveTo(0, 8); g.quadraticCurveTo(100, 0, 128, 5); g.lineTo(128, 11); g.quadraticCurveTo(100, 16, 0, 8); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** Soft smoke puff. */
export function smokeTexture(seed = 4) {
  const size = 128, c = canvas(size, size), g = c.getContext('2d'), r = rng(seed);
  for (let i = 0; i < 14; i++) { const x = size / 2 + (r() - 0.5) * 40, y = size / 2 + (r() - 0.5) * 40, rad = 22 + r() * 26; const gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, 'rgba(255,255,255,.22)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, size, size); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** Flame tongue (sprites): teardrop gradient. */
export function flameTexture() {
  const w = 128, h = 192, c = canvas(w, h), g = c.getContext('2d');
  const gr = g.createRadialGradient(w / 2, h * 0.72, 4, w / 2, h * 0.62, h * 0.55);
  gr.addColorStop(0, 'rgba(255,250,215,1)'); gr.addColorStop(0.3, 'rgba(255,200,70,.95)'); gr.addColorStop(0.65, 'rgba(255,110,20,.55)'); gr.addColorStop(1, 'rgba(255,60,0,0)');
  g.fillStyle = gr; g.beginPath(); g.moveTo(w / 2, 4); g.bezierCurveTo(w * 0.95, h * 0.45, w * 0.98, h * 0.9, w / 2, h - 2); g.bezierCurveTo(w * 0.02, h * 0.9, w * 0.05, h * 0.45, w / 2, 4); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** Light rays for the finale (sprite, rotated). */
export function raysTexture(n = 14) {
  const s = 512, c = canvas(s, s), g = c.getContext('2d'); g.translate(s / 2, s / 2);
  for (let i = 0; i < n; i++) {
    g.save(); g.rotate((i / n) * Math.PI * 2); const L = s * (i % 2 ? 0.34 : 0.48), wd = i % 2 ? 0.035 : 0.06;
    const gr = g.createLinearGradient(0, 0, L, 0); gr.addColorStop(0, 'rgba(255,255,255,.75)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.beginPath(); g.moveTo(0, -L * wd * 0.2); g.lineTo(L, -L * wd); g.lineTo(L, L * wd); g.lineTo(0, L * wd * 0.2); g.fill(); g.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** Ring (shockwave). */
export function ringTexture() {
  const s = 256, c = canvas(s, s), g = c.getContext('2d'), gr = g.createRadialGradient(s / 2, s / 2, s * 0.36, s / 2, s / 2, s * 0.5);
  gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.7, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, s, s); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** Polished steel with a wavy hamon along the edge. v: 0 = edge … 1 = spine. */
let _hamon = null;
export function hamonTexture() {
  if (_hamon) return _hamon;
  return (_hamon = makeHamon());
}
function makeHamon() {
  const W = 1024, H = 128, c = canvas(W, H), g = c.getContext('2d'), r = rng(9);
  const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#f4f7fa'); gr.addColorStop(0.5, '#a7b2bf'); gr.addColorStop(1, '#6b7683');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  g.globalAlpha = 0.09; for (let i = 0; i < 260; i++) { g.strokeStyle = r() > 0.5 ? '#fff' : '#000'; g.lineWidth = 0.5; const y = r() * H; g.beginPath(); g.moveTo(0, y); g.lineTo(W, y + (r() - 0.5) * 3); g.stroke(); }
  g.globalAlpha = 1;
  // hardened edge (yakiba): milky band with a wavy upper boundary (notare + gunome)
  const wave = x => H * (0.3 + 0.045 * Math.sin(x / 16) + 0.03 * Math.sin(x / 7.3 + 1.4) + 0.02 * Math.sin(x / 41));
  g.beginPath(); g.moveTo(0, 0); for (let x = 0; x <= W; x += 4) g.lineTo(x, wave(x)); g.lineTo(W, 0); g.closePath();
  const hg = g.createLinearGradient(0, 0, 0, H * 0.4); hg.addColorStop(0, 'rgba(255,255,255,.95)'); hg.addColorStop(1, 'rgba(235,242,250,.7)'); g.fillStyle = hg; g.fill();
  g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 2; g.beginPath(); for (let x = 0; x <= W; x += 4) { const y = wave(x) + 3; x ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke();
  g.globalAlpha = 0.55; for (let i = 0; i < 220; i++) { const x = r() * W; g.fillStyle = '#fff'; g.fillRect(x, wave(x) + r() * 8, 1 + r() * 2, 1 + r() * 2); } g.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

/** Diamond cord wrap (tsuka-ito). */
export function ito({ cord = '#1d2a4a', under = '#d9d2c0' } = {}) {
  const s = 128, c = canvas(s, s), g = c.getContext('2d'); g.fillStyle = under; g.fillRect(0, 0, s, s);
  g.strokeStyle = cord; g.lineWidth = 14; g.lineCap = 'round';
  for (let y = -s; y < s * 2; y += 32) { g.beginPath(); g.moveTo(-8, y); g.lineTo(s / 2, y + s / 2); g.lineTo(s + 8, y); g.stroke(); }
  g.globalAlpha = 0.25; g.strokeStyle = '#000'; g.lineWidth = 2; for (let y = -s; y < s * 2; y += 32) { g.beginPath(); g.moveTo(-8, y + 7); g.lineTo(s / 2, y + s / 2 + 7); g.lineTo(s + 8, y + 7); g.stroke(); }
  return tex(c, { repeat: [1, 1] });
}

/** Blotchy ember glow (emissiveMap for the coal bed): bright patches on black. */
export function coalGlowTexture(seed = 31) {
  const size = 256, c = canvas(size, size), g = c.getContext('2d'), r = rng(seed);
  g.fillStyle = '#000'; g.fillRect(0, 0, size, size);
  for (let i = 0; i < 70; i++) { const x = r() * size, y = r() * size, rad = 6 + r() * 26, gr = g.createRadialGradient(x, y, 0, x, y, rad); const a = 0.25 + r() * 0.75; gr.addColorStop(0, `rgba(255,${150 + r() * 90 | 0},${40 + r() * 60 | 0},${a})`); gr.addColorStop(1, 'rgba(255,90,10,0)'); g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2); }
  return tex(c, { repeat: [1, 1] });
}
