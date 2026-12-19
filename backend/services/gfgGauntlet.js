/**
 * Company Gauntlet — a 3-problem "onsite loop" for one company: Easy → Medium → Hard, unsolved first,
 * popular ("classic") questions favoured. Pure; the RNG is injectable for tests.
 */
'use strict';

const DEFAULT_LADDER = [
  { level: 'easy', limitMin: 15 },
  { level: 'medium', limitMin: 25 },
  { level: 'hard', limitMin: 35 },
];
const ORDER = ['basic', 'easy', 'medium', 'hard'];

function weightedPick(list, rng) {
  const w = list.map((p) => Math.sqrt(Math.max(1, p.submissions || 1)));
  let r = rng() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < list.length; i++) { r -= w[i]; if (r <= 0) return list[i]; }
  return list[list.length - 1];
}
const ref = (p) => ({ id: p.id, name: p.name, titleSlug: p.titleSlug, difficulty: p.difficulty, tags: p.tags, url: p.url, accuracy: p.accuracy ?? null, submissions: p.submissions ?? null });

/**
 * @returns {{company, ladder:[{slot,level,limitMin,problem,alreadySolved}], totalLimitMin, poolSize, relaxed:string[]}|{error:string}}
 */
function buildGauntlet(pool, { company, solvedSlugs = new Set(), rng = Math.random, ladder = DEFAULT_LADDER } = {}) {
  const key = String(company || '').trim().toLowerCase();
  if (!key) return { error: 'company is required' };
  const all = pool.filter((p) => (p.companies || []).some((c) => c.toLowerCase() === key) && ORDER.includes(p.difficulty));
  if (!all.length) return { error: `No problems are tagged "${company}".` };
  const name = all[0].companies.find((c) => c.toLowerCase() === key);
  const used = new Set(), relaxed = [], slots = [];

  for (const step of ladder) {
    const byLevel = (lvl) => all.filter((p) => p.difficulty === lvl && !used.has(p.id));
    let cands = byLevel(step.level).filter((p) => !solvedSlugs.has(p.titleSlug));
    let alreadySolved = false;
    if (!cands.length) {                                           // nothing unsolved at this level → allow a solved one, then a neighbouring level
      cands = byLevel(step.level); alreadySolved = cands.length > 0;
      if (cands.length) relaxed.push(`No unsolved ${step.level} problems left for ${name}; included one you've solved.`);
    }
    if (!cands.length) {
      const i = ORDER.indexOf(step.level);
      for (const j of [i - 1, i + 1, i - 2]) {
        if (j < 0 || j >= ORDER.length) continue;
        const c = byLevel(ORDER[j]).filter((p) => !solvedSlugs.has(p.titleSlug));
        if (c.length) { cands = c; relaxed.push(`${name} has no ${step.level} problems here; used a ${ORDER[j]} one.`); break; }
      }
    }
    if (!cands.length) continue;
    const p = weightedPick(cands, rng); used.add(p.id);
    slots.push({ slot: slots.length + 1, level: step.level, limitMin: step.limitMin, problem: ref(p), alreadySolved: solvedSlugs.has(p.titleSlug) || alreadySolved });
  }
  if (!slots.length) return { error: `Could not build a loop for "${company}".` };
  return { company: name, ladder: slots, totalLimitMin: slots.reduce((a, s) => a + s.limitMin, 0), poolSize: all.length, relaxed, short: slots.length < ladder.length };
}

module.exports = { buildGauntlet, weightedPick, DEFAULT_LADDER };
