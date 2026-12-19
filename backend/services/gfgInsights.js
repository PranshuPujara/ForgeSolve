/**
 * Pure analytics over (problem pool × the user's solved slugs). No I/O, no clock — unit-tested.
 *
 *  Mastery  ("folds")   per topic: solved / total, with five forge tiers
 *  Readiness            per company: difficulty-weighted coverage of that company's tagged problems
 *                       (basic 1 · easy 2 · medium 4 · hard 8). It is COVERAGE of GFG's tagged questions, not a hiring prediction.
 */
'use strict';

const LEVELS = ['basic', 'easy', 'medium', 'hard'];
const WEIGHT = { basic: 1, easy: 2, medium: 4, hard: 8 };
const TIERS = [
  { id: 'ore', label: 'Raw ore' }, { id: 'heated', label: 'Heated' }, { id: 'folded', label: 'Folded' },
  { id: 'tempered', label: 'Tempered' }, { id: 'masterwork', label: 'Masterwork' },
];

/** index into TIERS. Both an absolute floor and a percentage are required so tiny topics can't be "mastered" with 1 problem. */
function tierFor(solved, total) {
  const pct = total > 0 ? (solved / total) * 100 : 0;
  if (solved >= 15 && pct >= 70) return 4;
  if (solved >= 8 && pct >= 40) return 3;
  if (solved >= 3 && pct >= 15) return 2;
  if (solved >= 1) return 1;
  return 0;
}
/** how many MORE solves reach the next tier (null at the top / impossible) */
function nextTier(solved, total) {
  const cur = tierFor(solved, total);
  if (cur >= TIERS.length - 1) return null;
  for (let k = 1; solved + k <= total; k++) if (tierFor(solved + k, total) > cur) return { label: TIERS[cur + 1].label, need: k };
  return null;
}

const ref = (p) => ({ id: p.id, name: p.name, titleSlug: p.titleSlug, difficulty: p.difficulty, url: p.url, submissions: p.submissions ?? null });
const r1 = (x) => Math.round(x * 10) / 10;

function buildMastery(pool, solved, { minTotal = 15, limit = 18 } = {}) {
  const tot = new Map(), sol = new Map();
  for (const p of pool) {
    const done = solved.has(p.titleSlug);
    for (const t of p.tags || []) { tot.set(t, (tot.get(t) || 0) + 1); if (done) sol.set(t, (sol.get(t) || 0) + 1); }
  }
  return [...tot].filter(([, n]) => n >= minTotal)
    .map(([tag, total]) => { const s = sol.get(tag) || 0; const ti = tierFor(s, total); return { tag, solved: s, total, pct: r1((s / total) * 100), tier: TIERS[ti].id, tierLabel: TIERS[ti].label, tierIndex: ti, next: nextTier(s, total) }; })
    .sort((a, b) => b.total - a.total || a.tag.localeCompare(b.tag)).slice(0, limit);
}

function topCompanies(pool, n = 30) {
  const m = new Map();                                     // lowercase → { name (first spelling seen), count }
  for (const p of pool) for (const c of p.companies || []) { const k = c.toLowerCase(); const e = m.get(k); if (e) e.count++; else m.set(k, { name: c, count: 1 }); }
  return [...m.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, n);
}

function buildReadiness(pool, solved, companies) {
  return companies.map((raw) => {
    const key = String(raw).toLowerCase();
    const list = pool.filter((p) => (p.companies || []).some((c) => c.toLowerCase() === key));
    const name = list.length ? list[0].companies.find((c) => c.toLowerCase() === key) : raw;
    const byDifficulty = Object.fromEntries(LEVELS.map((l) => [l, { solved: 0, total: 0 }]));
    let wDone = 0, wAll = 0;
    for (const p of list) {
      const l = LEVELS.includes(p.difficulty) ? p.difficulty : 'medium'; const w = WEIGHT[l]; const done = solved.has(p.titleSlug);
      byDifficulty[l].total++; wAll += w; if (done) { byDifficulty[l].solved++; wDone += w; }
    }
    const open = list.filter((p) => !solved.has(p.titleSlug));
    // next up: the lowest level that still has unsolved work, most-submitted (most "classic") first
    const lvl = LEVELS.find((l) => byDifficulty[l].total > byDifficulty[l].solved);
    const nextUp = open.filter((p) => p.difficulty === lvl).sort((a, b) => (b.submissions || 0) - (a.submissions || 0)).slice(0, 3).map(ref);
    return {
      company: name, found: list.length > 0, solved: list.filter((p) => solved.has(p.titleSlug)).length, total: list.length,
      pct: wAll ? Math.round((wDone / wAll) * 100) : 0, byDifficulty, nextUp,
    };
  });
}

function solvedByDifficulty(pool, items) {
  const bySlug = new Map(pool.map((p) => [p.titleSlug, p]));
  const out = { basic: 0, easy: 0, medium: 0, hard: 0, unknown: 0 };
  for (const it of items || []) {
    const p = bySlug.get(it.slug); const l = (p && p.difficulty) || (typeof it.difficulty === 'string' ? it.difficulty.toLowerCase() : null);
    if (LEVELS.includes(l)) out[l]++; else out.unknown++;
  }
  return out;
}

/** "what next?" — weakest big topics at the level the user is ready to stretch to */
function recommend(pool, solved, mastery, { tags = 3, perTag = 3 } = {}) {
  const d = { basic: 0, easy: 0, medium: 0, hard: 0 };
  for (const p of pool) if (solved.has(p.titleSlug) && d[p.difficulty] !== undefined) d[p.difficulty]++;
  let level = 'basic', why = 'Start with fundamentals.';
  if (d.medium >= 10) { level = 'hard'; why = `You have ${d.medium} Medium solved — time to stretch to Hard.`; }
  else if (d.easy >= 10) { level = 'medium'; why = `You have ${d.easy} Easy solved — next stretch is Medium.`; }
  else if (d.basic + d.easy >= 3) { level = 'easy'; why = 'Fundamentals are in place — build Easy volume.'; }
  const weakest = [...mastery].filter((m) => m.solved < m.total).sort((a, b) => a.pct - b.pct || b.total - a.total).slice(0, tags);
  return weakest.map((m) => {
    const open = pool.filter((p) => (p.tags || []).includes(m.tag) && !solved.has(p.titleSlug));
    const at = open.filter((p) => p.difficulty === level);
    const pickFrom = at.length ? at : open;
    return { tag: m.tag, pct: m.pct, level: at.length ? level : (pickFrom[0] && pickFrom[0].difficulty) || level, reason: `${m.tag}: ${m.solved}/${m.total} solved. ${why}`, problems: pickFrom.sort((a, b) => (b.submissions || 0) - (a.submissions || 0)).slice(0, perTag).map(ref) };
  });
}

module.exports = { LEVELS, WEIGHT, TIERS, tierFor, nextTier, buildMastery, buildReadiness, topCompanies, solvedByDifficulty, recommend };
