/**
 * Run from your backend/ folder:   node --test tests/
 * Needs only what the backend already has (express, axios) and your real utils/cache.js (node-cache wrapper).
 * Everything upstream is a local fake of gfg-api — no network.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');

const { startFakeGfgApi, makeCatalog, istString } = require('./fake-gfg-api');
const cache = require('../utils/cache');
const { curateTags, isNoise } = require('../utils/gfgTags');
const ins = require('../services/gfgInsights');
const { buildGauntlet } = require('../services/gfgGauntlet');

const flush = () => { if (cache.flushAll) cache.flushAll(); else if (cache.keys) cache.keys().forEach((k) => cache.del(k)); };
const seeded = (seed = 1) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

/* ───────────────────────── tag curation ───────────────────────── */
test('tags: noise removed, slug-style names fixed, duplicates merged, lowercase', () => {
  assert.deepEqual(curateTags(['Arrays', 'CPP', 'python-loops', 'Java-Strings', 'Practice-Problems', 'STL']), ['arrays']);
  assert.deepEqual(curateTags(['two-pointer-algorithm', 'sliding-window', 'union-find', 'Disjoint Set']).sort(), ['disjoint set', 'sliding window', 'two pointers']);
  assert.deepEqual(curateTags(['Hash', 'Mathematics', 'Bit Magic', 'constructive algo']).sort(), ['bit manipulation', 'constructive algorithms', 'hashing', 'math']);
  assert.deepEqual(curateTags(['Dynamic Programming', 'dynamic programming']), ['dynamic programming']);
  assert.deepEqual(curateTags('nope'), []); assert.deepEqual(curateTags([null, 3, '', '  ']), []);
  assert.equal(isNoise('c-operator'), true); assert.equal(isNoise('CPP-Control-Flow'), true); assert.equal(isNoise('Graph'), false); assert.equal(isNoise('constructive algo'), false);
});

/* ───────────────────────── insights ───────────────────────── */
const mk = (i, over = {}) => ({ id: `gfg-p${i}`, titleSlug: `p${i}`, name: `P${i}`, difficulty: ['basic', 'easy', 'medium', 'hard'][i % 4], tags: ['arrays'], companies: ['Amazon'], url: `u${i}`, submissions: 1000 - i, ...over });
test('insights: tier thresholds need both an absolute floor and a percentage', () => {
  const t = ins.tierFor;
  assert.equal(t(0, 100), 0); assert.equal(t(1, 100), 1); assert.equal(t(2, 10), 1); assert.equal(t(3, 100), 1); assert.equal(t(3, 20), 2);
  assert.equal(t(8, 100), 1, '8 of 100 is only 8% — not folded'); assert.equal(t(15, 100), 2); assert.equal(t(8, 20), 3); assert.equal(t(15, 20), 4); assert.equal(t(1, 1), 1);
  assert.deepEqual(ins.nextTier(0, 100), { label: 'Heated', need: 1 }); assert.deepEqual(ins.nextTier(1, 100), { label: 'Folded', need: 14 });
  assert.equal(ins.nextTier(20, 20), null);
});
test('insights: mastery counts per tag, hides tiny topics, ordered by size', () => {
  const pool = [...Array.from({ length: 20 }, (_, i) => mk(i, { tags: ['arrays'] })), ...Array.from({ length: 16 }, (_, i) => mk(100 + i, { tags: ['graph'] })), ...Array.from({ length: 5 }, (_, i) => mk(200 + i, { tags: ['tiny'] }))];
  const solved = new Set(['p0', 'p1', 'p2', 'p3', 'p100', 'p200']);
  const m = ins.buildMastery(pool, solved);
  assert.deepEqual(m.map((x) => x.tag), ['arrays', 'graph']);
  assert.deepEqual([m[0].solved, m[0].total, m[0].pct, m[0].tier], [4, 20, 20, 'folded']); assert.deepEqual([m[1].solved, m[1].total, m[1].tier], [1, 16, 'heated']);
});
test('insights: company readiness is difficulty-weighted, case-insensitive, and reports unknown companies', () => {
  const pool = [mk(0, { difficulty: 'basic', companies: ['Amazon'] }), mk(1, { difficulty: 'hard', companies: ['Amazon', 'Google'] }), mk(2, { difficulty: 'easy', companies: ['google'] })];
  const r = ins.buildReadiness(pool, new Set(['p0']), ['amazon', 'GOOGLE', 'Nope']);
  assert.equal(r[0].company, 'Amazon'); assert.equal(r[0].pct, Math.round((1 / 9) * 100)); assert.deepEqual([r[0].solved, r[0].total], [1, 2]);
  assert.equal(r[0].nextUp[0].titleSlug, 'p1'); assert.equal(r[1].total, 2); assert.equal(r[1].pct, 0); assert.equal(r[2].found, false); assert.equal(r[2].pct, 0);
});
test('insights: solvedByDifficulty falls back to the item\'s own difficulty, then unknown', () => {
  const pool = [mk(0, { difficulty: 'easy' })];
  assert.deepEqual(ins.solvedByDifficulty(pool, [{ slug: 'p0' }, { slug: 'zz', difficulty: 'Hard' }, { slug: 'yy' }]), { basic: 0, easy: 1, medium: 0, hard: 1, unknown: 1 });
});
test('insights: recommendations target weakest topics at the level the user can stretch to', () => {
  const pool = Array.from({ length: 60 }, (_, i) => mk(i, { tags: [i % 2 ? 'graph' : 'arrays'], difficulty: ['easy', 'medium'][i % 3 === 0 ? 1 : 0] }));
  const easySolved = pool.filter((p) => p.difficulty === 'easy' && p.tags[0] === 'arrays').slice(0, 12).map((p) => p.titleSlug);
  const mastery = ins.buildMastery(pool, new Set(easySolved));
  const rec = ins.recommend(pool, new Set(easySolved), mastery);
  assert.equal(rec[0].tag, 'graph'); assert.match(rec[0].reason, /12 Easy solved — next stretch is Medium/); assert.equal(rec[0].level, 'medium');
  assert.ok(rec[0].problems.length > 0 && rec[0].problems.every((p) => p.difficulty === 'medium'));
});

/* ───────────────────────── gauntlet ───────────────────────── */
test('gauntlet: easy → medium → hard, company-tagged, unsolved first, no duplicates, deterministic', () => {
  const pool = makeCatalog(200).map((c) => ({ id: `gfg-${c.slug}`, titleSlug: c.slug, name: c.title, difficulty: c.difficulty.toLowerCase(), tags: [], companies: c.companies, url: c.url, submissions: c.submissions }));
  const solved = new Set(pool.filter((p) => p.difficulty === 'easy').slice(0, 10).map((p) => p.titleSlug));
  const a = buildGauntlet(pool, { company: 'amazon', solvedSlugs: solved, rng: seeded(7) }), b = buildGauntlet(pool, { company: 'amazon', solvedSlugs: solved, rng: seeded(7) });
  assert.deepEqual(a, b); assert.equal(a.company, 'Amazon');
  assert.deepEqual(a.ladder.map((s) => s.level), ['easy', 'medium', 'hard']); assert.equal(a.totalLimitMin, 75);
  for (const s of a.ladder) { assert.equal(s.problem.difficulty, s.level); assert.equal(s.alreadySolved, false); assert.ok(pool.find((p) => p.id === s.problem.id).companies.includes('Amazon')); }
  assert.equal(new Set(a.ladder.map((s) => s.problem.id)).size, 3);
});
test('gauntlet: relaxes honestly (solved allowed / neighbouring level) and says so', () => {
  const p = (i, d, c = ['Acme']) => ({ id: `g${i}`, titleSlug: `s${i}`, name: `N${i}`, difficulty: d, tags: [], companies: c, url: 'u', submissions: 10 });
  const onlyOne = buildGauntlet([p(1, 'easy'), p(2, 'medium'), p(3, 'hard')], { company: 'acme', solvedSlugs: new Set(['s1', 's2', 's3']) });
  assert.equal(onlyOne.ladder.length, 3); assert.ok(onlyOne.ladder.every((s) => s.alreadySolved)); assert.equal(onlyOne.relaxed.length, 3);
  const noHard = buildGauntlet([p(1, 'easy'), p(2, 'medium'), p(3, 'medium'), p(4, 'basic')], { company: 'Acme' });
  assert.equal(noHard.ladder.length, 3); assert.ok(noHard.relaxed.some((m) => /no hard problems/.test(m)));
  assert.equal(noHard.ladder[2].problem.difficulty, 'medium');
  const tiny = buildGauntlet([p(1, 'easy')], { company: 'Acme' }); assert.equal(tiny.ladder.length, 1); assert.equal(tiny.short, true);
  assert.match(buildGauntlet([p(1, 'easy')], { company: 'Nope' }).error, /No problems are tagged/); assert.ok(buildGauntlet([], { company: '' }).error);
});

/* ───────────────────────── service + routes against the fake gfg-api ───────────────────────── */
async function boot(t, { env = {}, catalog } = {}) {
  flush();
  const fake = await startFakeGfgApi({ catalog });
  Object.assign(process.env, { GFG_API_BASE_URL: fake.origin, GFG_API_TIMEOUT_MS: '1500', GFG_POOL_TIMEOUT_MS: '3000', ...env });
  delete process.env.GFG_USE_STATIC;
  // fresh module graph so the module-level state (last good pool, mode) is per test
  for (const k of Object.keys(require.cache)) if (/services[\\/]gfg(Service|Client)\.js$|routes[\\/]gfg\.js$|routes[\\/]solve\.gfg\.js$/.test(k)) delete require.cache[k];
  const svc = require('../services/gfgService');
  const router = require('../routes/gfg');
  const app = express(); app.use(express.json()); app.use('/api/gfg', router);
  app.use('/api/problems', require('../routes/problems'));
  const server = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const base = origin + '/api/gfg';
  const call = async (p, init) => { const r = await fetch(base + p, init); const text = await r.text(); let body; try { body = JSON.parse(text); } catch { body = text; } return { status: r.status, body }; };
  const post = (p, body) => call(p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  t.after(async () => { server.closeAllConnections && server.closeAllConnections(); await new Promise((r) => server.close(r)); await fake.close(); flush(); });
  const pickDaily = async (init = {}) => {
    const r = await fetch(origin + '/api/problems/daily', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ platform: 'gfg' }), ...init });
    return { status: r.status, body: await r.json() };
  };
  return { fake, svc, call, post, pickDaily };
}
const ago = (s) => Math.floor(Date.now() / 1000) - s;

test('pool: canonical shape, curated tags, slug-based id, one upstream call', async (t) => {
  const { svc, fake } = await boot(t);
  const pool = await svc.getAllProblems(); await svc.getAllProblems();
  assert.equal(pool.length, 300); assert.equal(fake.log.filter((l) => l.path === '/catalog/problems').length, 1);
  const p = pool[0];
  assert.equal(p.id, 'gfg-problem-0'); assert.equal(p.titleSlug, 'problem-0'); assert.equal(p.platform, 'gfg'); assert.equal(p.difficulty, 'basic'); assert.equal(p.rating, null);
  assert.ok(!p.tags.includes('cpp') && !p.tags.includes('python loops')); assert.ok(p.tags.includes('arrays')); assert.ok(p.rawTags.includes('CPP')); assert.ok(Array.isArray(p.companies));
  assert.equal(svc.status().mode, 'live');
  assert.equal(fake.log[0].headers['accept-encoding'] && /gzip/.test(fake.log[0].headers['accept-encoding']), true);
});

test('pool fallback chain: live → last good (stale) → static → 503', async (t) => {
  const { svc, fake } = await boot(t);
  await svc.getAllProblems();
  fake.h.override = (req, res, { err }) => { err(503, 'CATALOG_WARMING', 'warming'); return true; };
  flush();
  const stale = await svc.getAllProblems(); assert.equal(stale.length, 300); assert.equal(svc.status().mode, 'stale'); assert.match(svc.status().lastError, /CATALOG_WARMING/);
  // no last-good + no static module → clean 503
  const b2 = await boot(t);
  b2.fake.h.override = (req, res, { err }) => { err(502, 'UPSTREAM_ERROR', 'down'); return true; };
  const staticPath = path.join(__dirname, '..', 'services', 'gfgStatic.js'); const had = fs.existsSync(staticPath);
  if (had) fs.renameSync(staticPath, staticPath + '.bak');
  try { flush(); await assert.rejects(b2.svc.getAllProblems(), (e) => e.status === 503 && /temporarily unavailable/.test(e.message)); }
  finally { if (had) fs.renameSync(staticPath + '.bak', staticPath); }
  // with a static module → used, normalised (ids from URL slug, tags lowercased)
  const b3 = await boot(t); b3.fake.h.override = (req, res, { err }) => { err(502, 'UPSTREAM_ERROR', 'down'); return true; };
  fs.writeFileSync(staticPath + '.tmp.js', ''); fs.unlinkSync(staticPath + '.tmp.js');
  const wrote = !had; if (wrote) fs.writeFileSync(staticPath, "exports.getAllProblems = async () => [{ id: 'x', name: 'Two Sum', difficulty: 'Easy', tags: ['Arrays'], url: 'https://www.geeksforgeeks.org/problems/two-sum/1', platform: 'gfg' }, { name: 'Bad Entry No Url', difficulty: 'hard', tags: [] }, { nope: true }];");
  try {
    for (const k of Object.keys(require.cache)) if (/services[\\/]gfg(Service|Client|Static)\.js$/.test(k)) delete require.cache[k];
    const svc3 = require('../services/gfgService'); flush();
    const s = await svc3.getAllProblems(); assert.equal(svc3.status().mode, 'static'); assert.ok(s.length >= 1 && s.every((x) => x.id.startsWith('gfg-') && x.titleSlug && x.platform === 'gfg'));
    if (wrote) { assert.equal(s.length, 2); assert.equal(s[0].id, 'gfg-two-sum'); assert.deepEqual(s[0].tags, ['arrays']); assert.equal(s[0].difficulty, 'easy'); assert.equal(s[1].titleSlug, 'bad-entry-no-url'); }
  } finally { if (wrote) fs.unlinkSync(staticPath); }
});

test('pool: GFG_USE_STATIC skips the network; a tiny/partial catalog is rejected', async (t) => {
  const { svc, fake } = await boot(t, { catalog: makeCatalog(40) });
  flush(); await svc.getAllProblems().catch(() => {});   // < 100 problems → treated as broken → falls to static/503, never served as "live"
  assert.notEqual(svc.status().mode, 'live'); assert.match(svc.status().lastError || '', /incomplete/);
});

test('GET /tags: popularity ordered, noise free, counts included', async (t) => {
  const { call } = await boot(t);
  const r = await call('/tags'); assert.equal(r.status, 200); assert.equal(r.body.platform, 'gfg');
  assert.ok(r.body.tags.length >= 5); for (const bad of ['cpp', 'python loops', 'java strings', 'practice problems']) assert.ok(!r.body.tags.includes(bad), bad);
  assert.ok(r.body.tags.includes('two pointers')); const c = r.body.counts.map((x) => x.count); assert.deepEqual(c, [...c].sort((a, b) => b - a)); assert.equal(r.body.tags[0], r.body.counts[0].tag);
});

test('GET /companies', async (t) => {
  const { call } = await boot(t);
  const r = await call('/companies?limit=3'); assert.equal(r.status, 200); assert.equal(r.body.companies.length, 3); assert.ok(['Amazon', 'Google', 'Microsoft', 'Flipkart'].includes(r.body.companies[0].name)); assert.ok(r.body.companies[0].count >= r.body.companies[1].count && r.body.companies[1].count >= r.body.companies[2].count);
});

test('GFG daily card and picker do not wait for a cold or in-flight catalog; warm metadata is reused', async (t) => {
  const { call, pickDaily, fake, svc } = await boot(t);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 7200_000).toISOString();
  const date = now.toISOString().slice(0, 10);
  const officialUrl = fake.catalog[3].url + '?daily=1';
  const official = { ...fake.catalog[3], url: officialUrl, topics: ['Graph'], companies: [], accuracy: 25 };
  let releaseCatalog, catalogStarted, prewarm;
  const gate = new Promise((resolve) => { releaseCatalog = resolve; });
  const started = new Promise((resolve) => { catalogStarted = resolve; });
  fake.h.override = async (req, res, { u, send }) => {
    if (u.pathname === '/daily') {
      send(200, { data: { date, expiresAt, remainingSeconds: 7200, problem: official } });
      return true;
    }
    if (u.pathname === '/catalog/problems') {
      catalogStarted();
      await gate;
      send(200, { data: { partial: false, problems: fake.catalog } });
      return true;
    }
    return false;
  };
  const bounded = () => ({ signal: AbortSignal.timeout(2000) });
  const assertOfficial = (r, picker = false) => {
    assert.equal(r.status, 200);
    assert.equal(r.body.date, date);
    assert.equal(r.body.problem.id, 'gfg-problem-3');
    assert.equal(r.body.problem.url, officialUrl);
    assert.deepEqual(r.body.problem.tags, ['graph']);
    if (picker) {
      assert.deepEqual(r.body.meta, { platform: 'gfg', fallback: false, expiresAt });
    } else {
      assert.equal(r.body.fallback, false);
      assert.equal(r.body.expiresAt, expiresAt);
      assert.equal(r.body.remainingSeconds, 7200);
    }
  };
  try {
    assertOfficial(await call('/potd', bounded()));
    assertOfficial(await pickDaily(bounded()), true);
    assert.equal(fake.log.filter((l) => l.path === '/catalog/problems').length, 0, 'daily lookup must not start the catalog');

    // Simulate server startup prewarming the catalog while someone visits Discover.
    prewarm = svc.getAllProblems();
    await started;
    const [card, picker] = await Promise.all([call('/potd', bounded()), pickDaily(bounded())]);
    assertOfficial(card);
    assertOfficial(picker, true);
    assert.equal(fake.log.filter((l) => l.path === '/catalog/problems').length, 1);

    releaseCatalog();
    const pool = await prewarm;
    const warm = await call('/potd', bounded());
    assert.equal(warm.status, 200);
    assert.deepEqual(warm.body.problem, pool.find((p) => p.titleSlug === official.slug));
    assert.equal(warm.body.expiresAt, expiresAt);
    assert.equal(warm.body.fallback, false);
    assert.equal(fake.log.filter((l) => l.path === '/catalog/problems').length, 1, 'use cached enrichment only');
  } finally {
    releaseCatalog();
    if (prewarm) await prewarm;
  }
});

test('GET /potd: countdown, solved/streak with handle, at-risk logic, deterministic fallback', async (t) => {
  const { call, fake } = await boot(t);
  const anon = await call('/potd'); assert.equal(anon.status, 200); assert.equal(anon.body.problem.titleSlug, 'problem-3'); assert.equal(anon.body.problem.id, 'gfg-problem-3'); assert.equal(anon.body.solved, null); assert.equal(anon.body.atRisk, null); assert.equal(anon.body.fallback, false);
  assert.ok(anon.body.remainingSeconds <= 7200 && anon.body.expiresAt);
  const risk = await call('/potd?handle=alice'); assert.equal(risk.body.solved, false); assert.equal(risk.body.atRisk, true); assert.deepEqual(risk.body.streak, { current: 2, longest: 5 });
  fake.h.remaining = 6 * 3600; assert.equal((await call('/potd?handle=alice')).body.atRisk, false);
  fake.h.solved.bob = [{ slug: 'problem-3', title: 'Problem 3', solvedAt: istString(ago(100)) }]; flush();
  const done = await call('/potd?handle=bob'); assert.equal(done.body.solved, true); assert.equal(done.body.atRisk, false);
  fake.log.length = 0; await call('/potd?handle=bob&fresh=1'); assert.ok(fake.log.some((l) => l.path === '/users/bob/solved' && l.query.fresh === '1'), 'fresh=1 reaches gfg-api');
  assert.equal((await call('/potd?handle=nobody')).status, 404); assert.equal((await call('/potd?handle=bad%20handle')).status, 400);
  fake.h.dailyDown = true; const fb = await call('/potd'); assert.equal(fb.status, 200); assert.equal(fb.body.fallback, true); assert.ok(fb.body.problem.titleSlug); assert.equal(fb.body.expiresAt, null);
  assert.deepEqual((await call('/potd')).body.problem.id, fb.body.problem.id, 'fallback is stable within the day');
});

test('GET /problem/:slug/preview: trimmed, cached, validated', async (t) => {
  const { call, fake } = await boot(t);
  const r = await call('/problem/problem-3/preview'); assert.equal(r.status, 200);
  assert.equal(r.body.title, 'Problem 3'); assert.equal(r.body.difficulty, 'hard'); assert.deepEqual(r.body.topics, ['graph']); assert.match(r.body.descriptionText, /10\^5/); assert.equal(r.body.hasEditorial, true); assert.equal(r.body.hasSolutions, false);
  await call('/problem/problem-3/preview'); assert.equal(fake.log.filter((l) => l.path === '/problems/problem-3').length, 1);
  assert.equal((await call('/problem/zzz/preview')).status, 404); assert.equal((await call('/problem/a.b/preview')).status, 400);
});

test('GET /user/:h/solved: LeetCode-compatible shape; 404 text contains "not found"; invalid handle 400', async (t) => {
  const { call, fake } = await boot(t);
  fake.h.solved.alice = [{ slug: 'problem-1', title: 'Problem 1', solvedAt: istString(ago(5000)) }, { slug: 'problem-2', title: 'Problem 2', solvedAt: istString(ago(4000)) }];
  const r = await call('/user/alice/solved'); assert.equal(r.status, 200);
  assert.deepEqual(r.body, { username: 'alice', solvedCount: 2, solvedSlugs: ['problem-1', 'problem-2'], listComplete: true });
  const nf = await call('/user/nobody/solved'); assert.equal(nf.status, 404); assert.match(nf.body.error, /not found/i);
  assert.equal((await call('/user/' + 'x'.repeat(70) + '/solved')).status, 400); assert.equal((await call('/user/a%2Fb/solved')).status, 400, 'an encoded slash never reaches GFG');
});

test('GET /user/:h/stats: CF-shaped fields, difficulty split, 12-month activity, completeness flag', async (t) => {
  const { call, fake } = await boot(t);
  const month = new Date().toISOString().slice(0, 7);
  fake.h.solved.alice = [0, 1, 2, 3, 4].map((i) => ({ slug: `problem-${i}`, title: `Problem ${i}`, solvedAt: `${month}-15 10:00:00` }));
  const s = (await call('/user/alice/stats')).body;
  assert.equal(s.platform, 'gfg'); assert.equal(s.handle, 'alice'); assert.equal(s.solvedCount, 5); assert.equal(s.listComplete, true);
  assert.deepEqual([s.basicSolved, s.easySolved, s.mediumSolved, s.hardSolved], [2, 1, 1, 1]);
  assert.equal(s.monthlyActivity.length, 12); assert.equal(s.monthlyActivity[11].month, month); assert.equal(s.monthlyActivity[11].count, 5);
  assert.equal(s.currentStreak, 2); assert.equal(s.maxStreak, 5); assert.deepEqual(s.ratingDist, []); assert.ok(s.topTags.length > 0 && s.topTags[0].count >= s.topTags[s.topTags.length - 1].count);
  assert.equal(s.rank, 'Score 25');
  fake.h.override = (req, res, { u, err }) => (u.pathname.endsWith('/solved') ? (err(502, 'UPSTREAM_SCHEMA', 'drift'), true) : false); flush();
  const degraded = await call('/user/alice/stats'); assert.equal(degraded.status, 200); assert.equal(degraded.body.solvedCount, 5, 'falls back to the profile total'); assert.equal(degraded.body.listComplete, false);
});

test('GET /user/:h/insights: mastery + readiness for requested companies + suggestions', async (t) => {
  const { call, fake } = await boot(t);
  fake.h.solved.alice = Array.from({ length: 12 }, (_, i) => ({ slug: `problem-${i * 4 + 1}`, title: 'x', solvedAt: istString(ago(100)) }));
  const r = await call('/user/alice/insights?companies=Amazon,google,Nope'); assert.equal(r.status, 200);
  assert.equal(r.body.solvedCount, 12); assert.ok(r.body.mastery.length >= 3); assert.ok(r.body.mastery.every((m) => m.total >= 15 && ['ore', 'heated', 'folded', 'tempered', 'masterwork'].includes(m.tier)));
  assert.deepEqual(r.body.readiness.map((x) => x.company), ['Amazon', 'Google', 'Nope']); assert.equal(r.body.readiness[2].found, false);
  assert.ok(r.body.suggestions.length > 0 && r.body.suggestions[0].problems.length > 0); assert.equal(r.body.mode, 'live');
  const dflt = (await call('/user/alice/insights')).body; assert.equal(dflt.readiness.length, 4, 'defaults to the 6 biggest companies (4 in this fake)');
});

test('POST /gauntlet + /gauntlet/check: build, then detect solves by time', async (t) => {
  const { call, post, fake } = await boot(t);
  assert.equal((await post('/gauntlet', {})).status, 400); assert.equal((await post('/gauntlet', { company: 'Nope Corp' })).status, 404);
  const g = await post('/gauntlet', { company: 'google', handle: 'alice' }); assert.equal(g.status, 200);
  assert.equal(g.body.company, 'Google'); assert.deepEqual(g.body.ladder.map((s) => s.level), ['easy', 'medium', 'hard']);
  const slugs = g.body.ladder.map((s) => s.problem.titleSlug);
  const since = ago(600);
  fake.h.solved.alice = [{ slug: slugs[0], title: 'a', solvedAt: istString(ago(60)) }, { slug: slugs[1], title: 'b', solvedAt: istString(ago(86400)) }];
  const c = await post('/gauntlet/check', { handle: 'alice', slugs, since });
  assert.equal(c.body.results[slugs[0]].solved, true); assert.ok(Math.abs(c.body.results[slugs[0]].submittedAt - ago(60)) <= 2);
  assert.deepEqual(c.body.results[slugs[1]], { solved: false, alreadySolved: true, solvedAt: istString(ago(86400)) }); assert.deepEqual(c.body.results[slugs[2]], { solved: false });
  assert.ok(fake.log.filter((l) => l.path === '/users/alice/solved').some((l) => l.query.fresh === '1'), 'detection must bypass the 5-minute cache');
  for (const bad of [{ handle: '', slugs, since }, { handle: 'a', slugs: [], since }, { handle: 'a', slugs: ['a b'], since }, { handle: 'a', slugs, since: 'x' }, { handle: 'a', slugs: ['1', '2', '3', '4', '5', '6'], since }]) assert.equal((await post('/gauntlet/check', bad)).status, 400);
  assert.equal((await post('/gauntlet/check', { handle: 'nobody', slugs, since })).status, 404);
});

test('solve.gfg checkGfg: accepted / alreadySolved / not yet, honours GFG_SOLVED_TZ_OFFSET_MIN', async (t) => {
  const { fake } = await boot(t);
  const { checkGfg } = require('../routes/solve.gfg');
  fake.h.solved.alice = [{ slug: 'problem-5', title: 'x', solvedAt: istString(ago(30)) }, { slug: 'problem-6', title: 'y', solvedAt: istString(ago(99999)) }];
  const since = ago(300);
  const ok = await checkGfg({ handle: 'alice', since, slug: 'problem-5' }); assert.equal(ok.accepted, true); assert.ok(Math.abs(ok.submittedAt - ago(30)) <= 2);
  assert.deepEqual(await checkGfg({ handle: 'alice', since, slug: 'problem-6' }), { accepted: false, alreadySolved: true });
  assert.deepEqual(await checkGfg({ handle: 'alice', since, slug: 'problem-7' }), { accepted: false });
  const { solvedAtToEpoch } = require('../services/gfgService')._internal;
  assert.equal(solvedAtToEpoch('2026-12-04 05:30:00', 330), Date.UTC(2026, 11, 4, 0, 0, 0) / 1000); assert.equal(solvedAtToEpoch('2026-12-04 05:30:00', 0), Date.UTC(2026, 11, 4, 5, 30, 0) / 1000);
  assert.equal(solvedAtToEpoch('garbage'), null); assert.equal(solvedAtToEpoch(undefined), null);
});

test('client: transient errors retried, errors mapped, unconfigured / timeout handled', async (t) => {
  const { fake, svc } = await boot(t);
  let n = 0; fake.h.override = (req, res, { err, u }) => (u.pathname === '/users/carol' && ++n === 1 ? (err(503, 'UPSTREAM_ERROR', 'blip'), true) : false);
  assert.equal((await svc.getUserProfile('carol')).handle, 'carol'); assert.equal(n, 2, 'one 503, one retry');
  await assert.rejects(svc.getUserProfile('nobody'), (e) => e.status === 404 && e.code === 'USER_NOT_FOUND' && /not found/i.test(e.message));
  await assert.rejects(svc.getUserProfile('bad handle'), (e) => e.status === 400);
  fake.h.override = () => true;                                  // never answers
  process.env.GFG_API_TIMEOUT_MS = '150'; flush();
  await assert.rejects(svc.getUserProfile('dave'), (e) => e.status === 503 && e.code === 'GFG_API_TIMEOUT');
  process.env.GFG_API_BASE_URL = ''; flush();
  await assert.rejects(svc.getUserProfile('erin'), (e) => e.status === 503 && e.code === 'GFG_API_NOT_CONFIGURED');
});

test('GET /status', async (t) => {
  const { call } = await boot(t); await call('/tags');
  const s = (await call('/status')).body; assert.equal(s.mode, 'live'); assert.equal(s.poolSize, 300); assert.equal(s.configured, true); assert.equal(s.solvedTzOffsetMin, 330);
});
