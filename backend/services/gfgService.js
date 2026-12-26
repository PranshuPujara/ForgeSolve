/**
 * GFG service — the single place ForgeSolve talks about GeeksforGeeks.
 *
 *   problem pool : gfg-api  GET /catalog/problems  (≈2.9k problems, one gzip request)
 *   fallback     : last good pool in memory  →  static dataset (services/gfgStatic.js)  →  error
 *   user data    : gfg-api  /users/:handle  and  /users/:handle/solved
 *
 * Canonical ForgeSolve GFG problem (superset of the LeetCode one, so filterEngine + the UI work unchanged):
 *   { id:'gfg-<slug>', gfgId, titleSlug, name, difficulty:'basic|easy|medium|hard', tags:[curated lowercase], rawTags,
 *     companies:[as GFG spells them], url, platform:'gfg', rating:null, solvedCount:0, accuracy, submissions, marks }
 * The id embeds the slug on purpose: History "re-attempt" and URL building work from the id alone.
 */
'use strict';

const cache = require('../utils/cache');
const client = require('./gfgClient');
const { curateTags, MIN_PICKER_COUNT } = require('../utils/gfgTags');
const { buildMastery, buildReadiness, solvedByDifficulty, topCompanies, recommend } = require('./gfgInsights');
const { buildGauntlet } = require('./gfgGauntlet');

const POOL_KEY = 'gfg_problemset';
const POOL_TTL = parseInt(process.env.GFG_CACHE_TTL_SECONDS, 10) || 3600;
const USER_TTL = parseInt(process.env.GFG_USER_CACHE_TTL_SECONDS, 10) || 120;
const IST_OFFSET_MIN = Number.isFinite(parseInt(process.env.GFG_SOLVED_TZ_OFFSET_MIN, 10)) ? parseInt(process.env.GFG_SOLVED_TZ_OFFSET_MIN, 10) : 330;
const HANDLE_RE = /^[A-Za-z0-9_.-]{1,60}$/;
const SLUG_RE = /^[A-Za-z0-9_-]{1,200}$/;

const state = { mode: 'unknown', lastGood: null, lastGoodAt: null, lastError: null, inflight: null };

const httpError = (status, message) => Object.assign(new Error(message), { status });
const slugOf = (url) => { const m = typeof url === 'string' && url.match(/\/problems\/([^/?#]+)/); return m ? m[1] : null; };
const slugify = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const lower = (v) => (typeof v === 'string' ? v.toLowerCase() : null);

/** gfg-api item → ForgeSolve problem */
function toProblem(it) {
  const slug = it && it.slug;
  if (!slug || !it.title) return null;
  return {
    id: `gfg-${slug}`, gfgId: it.id ?? null, titleSlug: slug, name: it.title,
    difficulty: lower(it.difficulty), tags: curateTags(it.topics), rawTags: Array.isArray(it.topics) ? it.topics : [],
    companies: Array.isArray(it.companies) ? it.companies : [], url: it.url || `https://www.geeksforgeeks.org/problems/${slug}/1`,
    platform: 'gfg', rating: null, solvedCount: 0, accuracy: it.accuracy ?? null, submissions: it.submissions ?? null, marks: it.marks ?? null,
  };
}

/** whatever the old static file looked like → canonical */
function fromStatic(e) {
  if (!e || !e.name) return null;
  const slug = e.titleSlug || slugOf(e.url) || slugify(e.name);
  return {
    id: `gfg-${slug}`, gfgId: null, titleSlug: slug, name: e.name, difficulty: lower(e.difficulty),
    tags: Array.isArray(e.tags) ? [...new Set(e.tags.map((t) => String(t).toLowerCase()))] : [], rawTags: [], companies: Array.isArray(e.companies) ? e.companies : [],
    url: e.url || `https://www.geeksforgeeks.org/problems/${slug}/1`, platform: 'gfg', rating: null, solvedCount: 0, accuracy: null, submissions: null, marks: null,
  };
}

async function loadStatic() {
  let mod; try { mod = require('./gfgStatic'); } catch { return []; }
  const raw = await mod.getAllProblems();
  const seen = new Set(); const out = [];
  for (const e of raw || []) { const p = fromStatic(e); if (p && !seen.has(p.id)) { seen.add(p.id); out.push(p); } }
  return out;
}

async function loadLive() {
  const data = await client.get('/catalog/problems', { timeout: parseInt(process.env.GFG_POOL_TIMEOUT_MS, 10) || 60000, retries: 2 });
  if (!data || !Array.isArray(data.problems)) throw new client.GfgApiError('Catalog payload has no "problems" array.', 502, 'GFG_API_BAD_RESPONSE');
  const seen = new Set(); const pool = [];
  for (const it of data.problems) { const p = toProblem(it); if (p && !seen.has(p.id)) { seen.add(p.id); pool.push(p); } }
  if (pool.length < 100) throw new client.GfgApiError(`Catalog looks incomplete (${pool.length} problems).`, 502, 'GFG_API_BAD_RESPONSE');
  return { pool, partial: !!data.partial };
}

async function getAllProblems() {
  const hit = cache.get(POOL_KEY);
  if (hit) return hit;
  if (state.inflight) return state.inflight;
  state.inflight = (async () => {
    try {
      if (process.env.GFG_USE_STATIC === 'true') { state.mode = 'static'; const s = await loadStatic(); cache.set(POOL_KEY, s, POOL_TTL); return s; }
      try {
        const { pool, partial } = await loadLive();
        state.mode = partial ? 'live-partial' : 'live'; state.lastGood = pool; state.lastGoodAt = Date.now(); state.lastError = null;
        cache.set(POOL_KEY, pool, partial ? Math.min(POOL_TTL, 300) : POOL_TTL);       // a partial catalog is retried sooner
        console.log(`[GFG] Fetched ${pool.length} problems${partial ? ' (partial)' : ''}`);
        return pool;
      } catch (err) {
        state.lastError = `${err.code || 'ERROR'}: ${err.message}`;
        if (state.lastGood) { state.mode = 'stale'; console.warn(`[GFG] live API failed (${state.lastError}), serving last good pool (${state.lastGood.length})`); cache.set(POOL_KEY, state.lastGood, 120); return state.lastGood; }
        const s = await loadStatic();
        if (s.length) { state.mode = 'static'; console.warn(`[GFG] live API failed (${state.lastError}), using static (${s.length} problems)`); cache.set(POOL_KEY, s, 120); return s; }
        throw httpError(503, 'GFG problems are temporarily unavailable.');
      }
    } finally { state.inflight = null; }
  })();
  return state.inflight;
}

/** popularity-ordered tags, hiding the long tail */
async function getTagCounts() {
  const pool = await getAllProblems(); const m = new Map();
  for (const p of pool) for (const t of p.tags) m.set(t, (m.get(t) || 0) + 1);
  const floor = pool.length > 500 ? MIN_PICKER_COUNT : 1;           // the tiny static fallback keeps all its tags
  return [...m].filter(([, c]) => c >= floor).map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}
async function getAllTags() { return (await getTagCounts()).map((x) => x.tag); }

async function getCompanies(limit = 60) {
  const pool = await getAllProblems(); return topCompanies(pool, limit);
}

async function findById(id) { return (await getAllProblems()).find((p) => p.id === id) || null; }
async function getProblemBySlug(slug) { return (await getAllProblems()).find((p) => p.titleSlug === slug) || null; }

/* ───────── Problem of the Day ───────── */
async function getDailyProblem() {
  try {
    const d = await client.get('/daily', { retries: 1 });
    // The official daily payload is usable on its own. Enrich from an available
    // catalog, but never block on a cold or already-running catalog fetch.
    const pool = cache.get(POOL_KEY) || state.lastGood || [];
    const fromPool = pool.find((p) => p.titleSlug === d.problem.slug);
    const problem = fromPool || toProblem(d.problem);
    if (!problem) throw new client.GfgApiError('POTD payload unusable.', 502, 'GFG_API_BAD_RESPONSE');
    return { problem, date: d.date, expiresAt: d.expiresAt, remainingSeconds: d.remainingSeconds, fallback: false };
  } catch (err) {
    const pool = await getAllProblems();
    if (!pool.length) throw err;
    const today = new Date().toISOString().slice(0, 10);
    const seed = today.split('-').reduce((a, n) => a + parseInt(n, 10), 0);
    const mid = pool.filter((p) => p.difficulty === 'medium' || p.difficulty === 'easy');
    const list = mid.length ? mid : pool;
    return { problem: list[seed % list.length], date: today, expiresAt: null, remainingSeconds: null, fallback: true };
  }
}

/* ───────── Preview ───────── */
async function getProblemPreview(slug) {
  if (!SLUG_RE.test(slug || '')) throw httpError(400, 'Invalid problem slug.');
  const key = `gfg:preview:${slug}`; const hit = cache.get(key); if (hit) return hit;
  const d = await client.get(`/problems/${encodeURIComponent(slug)}`, { retries: 1 });
  const out = {
    slug: d.slug, title: d.title, difficulty: lower(d.difficulty), accuracy: d.accuracy, submissions: d.submissions, marks: d.marks,
    topics: curateTags(d.topics), companies: d.companies || [], publishedAt: d.publishedAt || null,
    descriptionText: typeof d.descriptionText === 'string' ? d.descriptionText.slice(0, 6000) : null,
    constraints: typeof d.constraints === 'string' ? d.constraints.slice(0, 1000) : null,
    languages: d.languages || [], hasHints: !!d.hasHints, hasEditorial: !!d.hasEditorial, hasSolutions: !!d.hasSolutions, isPotdToday: !!d.isPotdToday,
    url: d.url,
  };
  cache.set(key, out, 6 * 3600);
  return out;
}

/* ───────── Users ───────── */
const validHandle = (h) => { const s = String(h || '').trim(); if (!HANDLE_RE.test(s)) throw httpError(400, 'Invalid GeeksforGeeks handle.'); return s; };

/** "YYYY-MM-DD HH:MM:SS" in GFG's wall-clock (assumed IST, see GFG_SOLVED_TZ_OFFSET_MIN) → unix seconds, or null */
function solvedAtToEpoch(str, offsetMin = IST_OFFSET_MIN) {
  const m = typeof str === 'string' && str.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
  if (!m) return null;
  return Math.floor(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) / 1000) - offsetMin * 60;
}

async function getUserSolved(handle, { fresh = false } = {}) {
  const h = validHandle(handle); const key = `gfg:solved:${h.toLowerCase()}`;
  if (!fresh) { const hit = cache.get(key); if (hit) return hit; }
  const d = await client.get(`/users/${encodeURIComponent(h)}/solved`, { params: fresh ? { fresh: 1 } : undefined, retries: 1 });
  const items = Array.isArray(d.problems) ? d.problems : [];
  const out = { handle: h, items, slugs: new Set(items.map((p) => p.slug)), at: Date.now() };
  cache.set(key, out, USER_TTL);
  return out;
}
async function getUserProfile(handle, { fresh = false } = {}) {
  const h = validHandle(handle); const key = `gfg:profile:${h.toLowerCase()}`;
  if (!fresh) { const hit = cache.get(key); if (hit) return hit; }
  const d = await client.get(`/users/${encodeURIComponent(h)}`, { params: fresh ? { fresh: 1 } : undefined, retries: 1 });
  cache.set(key, d, USER_TTL);
  return d;
}

/** CF-shaped stats so the existing ProfileStats panel can render GFG (extra fields are additive) */
async function getUserStats(handle) {
  const h = validHandle(handle);
  const [profile, solved, pool] = await Promise.all([getUserProfile(h), getUserSolved(h).catch((e) => { if (e.status === 404) throw e; return null; }), getAllProblems().catch(() => [])]);
  const bySlug = new Map(pool.map((p) => [p.titleSlug, p]));
  const diff = solved ? solvedByDifficulty(pool, solved.items) : { basic: 0, easy: 0, medium: 0, hard: 0, unknown: 0 };
  const tagCount = new Map(); const months = new Map();
  if (solved) for (const it of solved.items) {
    const p = bySlug.get(it.slug); if (p) for (const t of p.tags) tagCount.set(t, (tagCount.get(t) || 0) + 1);
    const mo = typeof it.solvedAt === 'string' ? it.solvedAt.slice(0, 7) : null; if (mo && /^\d{4}-\d{2}$/.test(mo)) months.set(mo, (months.get(mo) || 0) + 1);
  }
  const monthlyActivity = []; const now = new Date();
  for (let i = 11; i >= 0; i--) { const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1)); const k = d.toISOString().slice(0, 7); monthlyActivity.push({ month: k, count: months.get(k) || 0 }); }
  const listCount = solved ? solved.items.length : 0;
  return {
    platform: 'gfg', handle: h, name: profile.name, avatar: profile.avatarUrl, country: null,
    rating: profile.score, rank: profile.instituteRank ? `Institute rank #${profile.instituteRank}` : `Score ${profile.score ?? 0}`,
    score: profile.score, monthlyScore: profile.monthlyScore, instituteRank: profile.instituteRank, institute: profile.institute,
    solvedCount: listCount || profile.totalSolved || 0, profileSolved: profile.totalSolved, listComplete: solved ? listCount >= (profile.totalSolved || 0) : false,
    basicSolved: diff.basic, easySolved: diff.easy, mediumSolved: diff.medium, hardSolved: diff.hard,
    attemptedCount: 0, totalSubmissions: null, acRate: null,
    currentStreak: profile.streak.current, maxStreak: profile.streak.longest, potdCorrectSubmissions: profile.potdCorrectSubmissions,
    topTags: [...tagCount].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count).slice(0, 10),
    monthlyActivity, ratingDist: [],
  };
}

async function getInsights(handle, { companies = [] } = {}) {
  const h = validHandle(handle);
  const [pool, solved, profile] = await Promise.all([getAllProblems(), getUserSolved(h), getUserProfile(h).catch(() => null)]);
  const mastery = buildMastery(pool, solved.slugs);
  const targets = companies.length ? companies : topCompanies(pool, 6).map((c) => c.name);
  const readiness = buildReadiness(pool, solved.slugs, targets);
  return {
    handle: h, solvedCount: solved.slugs.size, profileSolved: profile ? profile.totalSolved : null,
    listComplete: profile && profile.totalSolved != null ? solved.slugs.size >= profile.totalSolved : null,
    poolSize: pool.length, mode: state.mode,
    byDifficulty: solvedByDifficulty(pool, solved.items), mastery, readiness, suggestions: recommend(pool, solved.slugs, mastery),
  };
}

/* ───────── Gauntlet ───────── */
async function createGauntlet({ company, handle, rng } = {}) {
  const pool = await getAllProblems();
  let solvedSlugs = new Set();
  if (handle) { try { solvedSlugs = (await getUserSolved(handle)).slugs; } catch (e) { if (e.status === 400) throw e; /* no handle data → pick without solved info */ } }
  const g = buildGauntlet(pool, { company, solvedSlugs, rng });
  if (g.error) throw httpError(404, g.error);
  return g;
}

/** one upstream call answers "which of these slugs did they solve after `since`?" for any number of slugs */
async function checkSolvedBatch(handle, slugs, since) {
  const s = await getUserSolved(handle, { fresh: true });
  const bySlug = new Map(s.items.map((i) => [i.slug, i]));
  const results = {};
  for (const slug of slugs) {
    const it = bySlug.get(slug);
    if (!it) { results[slug] = { solved: false }; continue; }
    const at = solvedAtToEpoch(it.solvedAt);
    if (at !== null && at >= since) results[slug] = { solved: true, submittedAt: at };
    else results[slug] = { solved: false, alreadySolved: true, solvedAt: it.solvedAt || null };
  }
  return results;
}

function status() { return { mode: state.mode, configured: client.configured(), poolSize: (cache.get(POOL_KEY) || state.lastGood || []).length, lastGoodAt: state.lastGoodAt ? new Date(state.lastGoodAt).toISOString() : null, lastError: state.lastError, solvedTzOffsetMin: IST_OFFSET_MIN }; }

module.exports = {
  getAllProblems, getSearchSeed: loadStatic, getAllTags, getTagCounts, getCompanies, findById, getProblemBySlug,
  getDailyProblem, getProblemPreview, getUserSolved, getUserProfile, getUserStats, getInsights,
  createGauntlet, checkSolvedBatch, status,
  _internal: { toProblem, fromStatic, solvedAtToEpoch, state, POOL_KEY },
};
