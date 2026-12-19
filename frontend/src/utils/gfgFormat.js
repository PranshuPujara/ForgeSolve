/** tiny pure helpers shared by the GFG components */

/** 19394 → "05:23:14" (hours not capped) */
export function clock(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds || 0));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}
/** 4500 → "75:00" (minutes may exceed 59) */
export function mmss(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds || 0));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
/** 7260 → "2h 1m", 540 → "9m", 30 → "<1m" */
export function humanLeft(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds || 0));
  if (s < 60) return '<1m';
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m}m`;
}
/** 1952932 → "1.95M", 12400 → "12.4K", 940 → "940" */
export function compact(n) {
  if (n == null || !Number.isFinite(Number(n))) return '—';
  const v = Number(n);
  if (v >= 1e6) return `${(v / 1e6).toFixed(v >= 1e7 ? 0 : 2).replace(/\.?0+$/, '')}M`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(v >= 1e5 ? 0 : 1).replace(/\.0$/, '')}K`;
  return String(v);
}
export const pct1 = (n) => (n == null || !Number.isFinite(Number(n)) ? '—' : `${Number(n).toFixed(1).replace(/\.0$/, '')}%`);
export const titleCase = (s) => String(s || '').replace(/\b\w/g, (c) => c.toUpperCase());

export const LEVEL_META = {
  basic:  { label: 'Basic',  color: 'var(--t2)' },
  easy:   { label: 'Easy',   color: 'var(--green)' },
  medium: { label: 'Medium', color: 'var(--orange)' },
  hard:   { label: 'Hard',   color: 'var(--red)' },
};
export const TIER_META = {
  ore:        { color: 'var(--t3)' },
  heated:     { color: 'var(--orange)' },
  folded:     { color: 'var(--yellow)' },
  tempered:   { color: 'var(--primary)' },
  masterwork: { color: 'var(--green)' },
};
