import * as THREE from 'three';
const STOPS = [[0, '#9aa3ad'], [0.28, '#7a2312'], [0.5, '#d4400d'], [0.7, '#ff7a14'], [0.85, '#ff9f24'], [1, '#ffd36e']].map(([k, c]) => [k, new THREE.Color(c)]);
const _o = new THREE.Color();
/** Incandescent steel colour for heat 0…1 (written into `out`). */
export function heatRGB(h, out = _o) {
  h = Math.min(1, Math.max(0, h));
  for (let i = 1; i < STOPS.length; i++) if (h <= STOPS[i][0]) { const a = STOPS[i - 1], b = STOPS[i]; return out.copy(a[1]).lerp(b[1], (h - a[0]) / (b[0] - a[0])); }
  return out.copy(STOPS[STOPS.length - 1][1]);
}
