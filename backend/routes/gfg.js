/**
 * routes/gfg.js — mount at /api/gfg   (mirrors routes/leetcode.js conventions)
 *
 * GET  /tags                           → { platform, tags[], counts[{tag,count}] }          popularity-ordered, noise removed
 * GET  /companies?limit=60             → { companies:[{name,count}] }
 * GET  /potd?handle=&fresh=1           → { problem, date, expiresAt, remainingSeconds, fallback, solved|null, streak|null, atRisk|null }
 * GET  /problem/:slug/preview          → statement text, constraints, flags
 * GET  /user/:handle/solved            → { username, solvedCount, solvedSlugs[], listComplete }      (same shape as LeetCode)
 * GET  /user/:handle/stats             → CF-shaped stats (+ basic/easy/medium/hard)
 * GET  /user/:handle/insights?companies=Amazon,Google  → mastery ("folds") + company readiness + suggestions
 * POST /gauntlet   { company, handle? }                → Easy→Medium→Hard loop for a company
 * POST /gauntlet/check { handle, slugs[], since }      → { results: { [slug]: { solved, submittedAt?|alreadySolved? } } }
 * GET  /status                         → pool mode (live|stale|static), size, last error  (debugging)
 */
'use strict';

const express = require('express');
const router = express.Router();
const svc = require('../services/gfgService');

const SLUG_RE = /^[A-Za-z0-9_-]{1,200}$/;
const ah = (fn) => async (req, res, next) => {
  try { await fn(req, res, next); }
  catch (err) {
    if (err && err.status && err.status < 500) return res.status(err.status).json({ error: err.message });
    if (err && err.status) { console.warn(`[GFG] ${req.method} ${req.originalUrl} → ${err.status} ${err.code || ''} ${err.message}`); return res.status(err.status).json({ error: err.message }); }
    next(err);
  }
};
const bad = (message) => Object.assign(new Error(message), { status: 400 });
const csv = (v, max = 5) => String(v || '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, max);

router.get('/tags', ah(async (req, res) => {
  const counts = await svc.getTagCounts();
  res.json({ platform: 'gfg', tags: counts.map((c) => c.tag), counts });
}));

router.get('/companies', ah(async (req, res) => {
  const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 60));
  res.json({ platform: 'gfg', companies: await svc.getCompanies(limit) });
}));

router.get('/potd', ah(async (req, res) => {
  const handle = req.query.handle ? String(req.query.handle).trim() : null;
  const fresh = req.query.fresh === '1';                                                // set when the user comes back from GFG: re-read their solves now
  const d = await svc.getDailyProblem();
  let solved = null, streak = null;
  if (handle) {
    solved = (await svc.getUserSolved(handle, { fresh })).slugs.has(d.problem.titleSlug);   // 404 → "User not found", 400 → invalid handle
    try { const p = await svc.getUserProfile(handle, { fresh }); streak = { current: p.streak.current, longest: p.streak.longest }; } catch { /* streak is a nicety */ }
  }
  // null = unknown (no handle / no countdown); otherwise "not solved yet and under 4 h left"
  const atRisk = solved === null || d.remainingSeconds == null ? null : (solved === false && d.remainingSeconds < 4 * 3600);
  res.set('Cache-Control', 'no-store');
  res.json({ ...d, solved, streak, atRisk });
}));

router.get('/problem/:slug/preview', ah(async (req, res) => {
  if (!SLUG_RE.test(req.params.slug)) throw bad('Invalid problem slug.');
  res.json(await svc.getProblemPreview(req.params.slug));
}));

router.get('/user/:handle/solved', ah(async (req, res) => {
  const handle = req.params.handle.trim();
  const [s, p] = await Promise.all([svc.getUserSolved(handle), svc.getUserProfile(handle).catch(() => null)]);
  res.json({ username: handle, solvedCount: s.slugs.size, solvedSlugs: [...s.slugs], listComplete: p && p.totalSolved != null ? s.slugs.size >= p.totalSolved : null });
}));

router.get('/user/:handle/stats', ah(async (req, res) => { res.json(await svc.getUserStats(req.params.handle.trim())); }));

router.get('/user/:handle/insights', ah(async (req, res) => {
  res.json(await svc.getInsights(req.params.handle.trim(), { companies: csv(req.query.companies, 6) }));
}));

router.post('/gauntlet', ah(async (req, res) => {
  const { company, handle } = req.body || {};
  if (!company || typeof company !== 'string' || company.length > 60) throw bad('company is required.');
  if (handle !== undefined && handle !== null && typeof handle !== 'string') throw bad('Invalid handle.');
  res.set('Cache-Control', 'no-store');
  res.json(await svc.createGauntlet({ company: company.trim(), handle: handle ? handle.trim() : undefined }));
}));

router.post('/gauntlet/check', ah(async (req, res) => {
  const { handle, slugs, since } = req.body || {};
  const s = Number(since);
  if (typeof handle !== 'string' || !handle.trim()) throw bad('handle is required.');
  if (!Array.isArray(slugs) || slugs.length < 1 || slugs.length > 5 || !slugs.every((x) => typeof x === 'string' && SLUG_RE.test(x))) throw bad('slugs must be 1–5 valid problem slugs.');
  if (!Number.isFinite(s)) throw bad('since (unix seconds) is required.');
  res.set('Cache-Control', 'no-store');
  res.json({ results: await svc.checkSolvedBatch(handle.trim(), slugs, Math.floor(s)) });
}));

router.get('/status', (req, res) => res.json(svc.status()));

module.exports = router;
