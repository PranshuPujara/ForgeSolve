const express = require('express');
const router  = express.Router();

const { getAllProblems: getCFProblems }  = require('../services/codeforcesService');
const { getAllProblems: getLCProblems, getDailyProblem: getLCDaily } = require('../services/leetcodeService');
const { getAllProblems: getGFGProblems } = require('../services/gfgService');
const { getFriendsStatus }              = require('../services/friendsService');
const { filterProblems }                = require('../utils/filterEngine');
const { pickRandom }                    = require('../utils/random');
const FP                                = require('../utils/friendPick');

/* ── Helper: load problem pool by platform ─────── */
async function loadProblems(platform) {
  if (platform === 'codeforces') return getCFProblems();
  if (platform === 'leetcode')   return getLCProblems();
  if (platform === 'gfg')        return getGFGProblems();
  return null;
}

/* ── POST /pick — random problem matching filters (+ friend modes) ──
   filterMode: none | catchup | solved | stuck   (legacy 'unsolved' = stuck)   — see utils/friendPick.js
   userHandle (optional): the user's own CF handle; needed by `catchup` to hide what they already solved. */
router.post('/pick', async (req, res, next) => {
  try {
    const {
      platform = 'codeforces',
      tags = [],
      tagMatch = 'any',
      acceptanceBand = 'any',
      acceptanceRange = null,
      questionIdRange = null,
      companies = [],
      minRating, maxRating, difficulty,
      filterMode = 'none',
      friendHandles = [],
      history = [],
      smartMode = false,
      lastRating,
      ignoreFilterMode = false,
      userHandle,
      // Codeforces user handle filtering (arrays of problem IDs)
      excludeUserSolved  = [],
      showOnlyUserSolved = [],
      // LeetCode user handle filtering (arrays of titleSlugs)
      excludeUserSolvedSlugs = [],
      showOnlyUserSolvedSlugs = [],
    } = req.body;

    const validRange = (range, min, max, integer) => range === null || (
      typeof range === 'object' && !Array.isArray(range) &&
      Object.keys(range).every(key => key === 'min' || key === 'max') &&
      ['min', 'max'].every(key => range[key] == null ||
        (typeof range[key] === 'number' && Number.isFinite(range[key]) &&
         (!integer || Number.isSafeInteger(range[key])) && range[key] >= min && range[key] <= max)) &&
      (range.min == null || range.max == null || range.min <= range.max));
    if (platform === 'leetcode' && (!['any', 'all'].includes(tagMatch) ||
        !['any', 'under40', '40to60', '60plus'].includes(acceptanceBand) ||
        !validRange(acceptanceRange, 0, 100, false) ||
        !validRange(questionIdRange, 1, Number.MAX_SAFE_INTEGER, true))) {
      return res.status(400).json({ error: 'Invalid LeetCode filter.' });
    }
    const problems = await loadProblems(platform);
    if (!problems) return res.status(400).json({ error: `Unknown platform: ${platform}` });

    const mode = ignoreFilterMode ? 'none' : FP.normalizeMode(filterMode);
    const wantsFriends = platform === 'codeforces' && mode !== 'none' && friendHandles.length > 0;

    /* friend data: one entry per friend (solved / attempted), so "stuck" is judged per friend */
    let index = null, mine = null, failed = [], needsHandle = false;
    if (wantsFriends) {
      const fs = await getFriendsStatus(friendHandles);
      failed = fs.failed;
      if (!fs.friends.length) {
        return res.status(502).json({
          friendsUnavailable: true,
          failed,
          error: "Couldn't read your friends' Codeforces activity right now. Try again in a minute, or pick without the friend filter.",
        });
      }
      index = FP.buildIndex(fs.friends);
      if (mode === 'catchup') {
        mine = new Set(excludeUserSolved);                       // already sent by the client when "exclude solved" is on
        if (userHandle) {
          const me = await getFriendsStatus([userHandle]);
          if (me.friends[0]) me.friends[0].solved.forEach((id) => mine.add(id));
        }
        if (mine.size === 0) needsHandle = true;                // can't tell what I solved → behaves like "friends solved"
      }
    }

    /* smart mode bump */
    let effectiveMin = minRating, effectiveMax = maxRating;
    if (platform === 'codeforces') {
      if (smartMode && lastRating) {
        effectiveMin = lastRating + 100;
        effectiveMax = lastRating + 400;
      }
    } else {
      effectiveMin = undefined;
      effectiveMax = undefined;
    }

    const historySet = new Set(history);
    const excludeSet = new Set(excludeUserSolved);
    const showOnlySet = new Set(showOnlyUserSolved);
    const excludeSlugsSet  = new Set(excludeUserSolvedSlugs);
    const showOnlySlugsSet = new Set(showOnlyUserSolvedSlugs);
    const pad = (v, d) => (typeof v === 'number' ? v + d : v);

    /* one query = the user's filters, optionally loosened; friend rule applied afterwards (filterEngine stays untouched) */
    const run = (q) => {
      const base = filterProblems({
        problems,
        tags: q.dropTags ? [] : tags,
        tagMatch: platform === 'leetcode' ? tagMatch : 'any',
        acceptanceBand: platform === 'leetcode' ? acceptanceBand : 'any',
        acceptanceRange: platform === 'leetcode' ? acceptanceRange : null,
        questionIdRange: platform === 'leetcode' ? questionIdRange : null,
        companies,
        minRating: pad(effectiveMin, -(q.ratingPad || 0)),
        maxRating: pad(effectiveMax, q.ratingPad || 0),
        difficulty,
        filterSet: new Set(),
        friendFilterMode: 'none',
        history: q.ignoreHistory ? new Set() : historySet,
        excludeUserSolved: excludeSet,
        showOnlyUserSolved: showOnlySet,
        excludeUserSolvedSlugs: excludeSlugsSet,
        showOnlyUserSolvedSlugs: showOnlySlugsSet,
      });
      return wantsFriends ? FP.applyMode(base, mode, index, mine) : base.map((problem) => ({ problem, count: 0 }));
    };

    let matches = run({}), applied = [];
    if (matches.length === 0) {
      const steps = FP.relaxSteps({
        hasHistory: historySet.size > 0,
        isCF: wantsFriends && platform === 'codeforces',
        hasTags: wantsFriends && tags.length > 0,
      });
      let q = {};
      for (let i = 0; i < steps.length && matches.length === 0; i++) {
        q = steps[i].apply(q);
        matches = run(q);
        if (matches.length) applied = steps.slice(0, i + 1);
      }
    }

    if (matches.length === 0) {
      if (wantsFriends) {
        return res.status(404).json({
          noFriendMatch: true,
          filterMode: mode,
          failed,
          error: `No problems match your filters AND the "${mode}" friend filter, even after loosening them.`,
        });
      }
      return res.status(404).json({
        error: 'No problems found matching your filters.',
        suggestions: ['Broaden the rating range', 'Remove some tag filters', 'Change the filter mode'],
      });
    }

    const chosen = wantsFriends ? FP.weightedPick(matches) : { problem: pickRandom(matches.map((m) => m.problem)) };
    const problem = chosen.problem;
    res.json({
      problem: {
        ...problem,
        friendsSolvedCount: index ? (index.solvedBy.get(problem.id) || 0) : 0,
        friendsStuckCount:  index ? (index.stuckBy.get(problem.id) || 0) : 0,
        friendsSolvedBy:    index ? (index.solvers.get(problem.id) || []).slice(0, 5) : [],
      },
      meta: {
        totalMatched: matches.length,
        platform,
        retriedWithoutHistory: applied.some((s) => s.key === 'history'),
        friend: wantsFriends ? {
          mode,
          relaxed: applied.map((s) => s.note),
          message: FP.describeRelax(applied),
          failed,
          needsHandle,
        } : undefined,
      },
    });
  } catch (err) { next(err); }
});

/* Suggestions are drawn from the same catalog as exact problem lookup. */
router.get('/suggest', async (req, res, next) => {
  try {
    const { platform, q } = req.query;
    if (!['leetcode', 'gfg'].includes(platform) || typeof q !== 'string' || q.trim().length < 2 || q.length > 80) {
      return res.status(400).json({ error: 'Enter at least two characters for LeetCode or GFG.' });
    }
    const result = await require('../services/searchCatalog').catalogs[platform].suggest(q);
    res.json({ ...result, problems: result.problems.map(problem => ({ ...problem, platform })) });
  } catch (err) { next(err); }
});

/* ── POST /reattempt — fetch a specific problem by ID ── */
router.post('/reattempt', async (req, res, next) => {
  try {
    const { platform = 'codeforces', problemId } = req.body;

    if (typeof problemId !== 'string' || !problemId.trim() || problemId.length > 160) {
      return res.status(400).json({ error: 'Enter a valid problem ID or slug.' });
    }

    if (platform === 'gfg' || platform === 'leetcode') {
      const found = await require('../services/searchCatalog').catalogs[platform].find(problemId);
      if (!found) {
        return res.status(404).json({
          error: `Problem "${problemId}" not found on ${platform}.`,
          notFound: true,
        });
      }
      return res.json({
        problem: { ...found, platform },
        meta: { isReattempt: true, platform },
      });
    }

    const problems = await loadProblems(platform);
    if (!problems) {
      return res.status(400).json({ error: `Unknown platform: ${platform}` });
    }

    const found = require('../services/problemLookup').findProblem(problems, platform, problemId);

    if (!found) {
      return res.status(404).json({
        error: `Problem "${problemId}" not found on ${platform}.`,
        notFound: true,
      });
    }

    res.json({
      problem: { ...found, platform },
      meta: { isReattempt: true, platform },
    });
  } catch (err) { next(err); }
});

/* ── POST /daily — official daily challenge where available ── */
router.post('/daily', async (req, res, next) => {
  try {
    const { platform = 'codeforces', tags = [], minRating = 1000, maxRating = 1800, difficulty } = req.body;
    if (platform === 'gfg') {
      const gfg = require('../services/gfgService');
      const d = await gfg.getDailyProblem();
      return res.json({ problem: d.problem, date: d.date, meta: { platform, fallback: d.fallback, expiresAt: d.expiresAt } });
    }
    if (platform === 'leetcode') {
      const { problem, date, expiresAt } = await getLCDaily();
      return res.json({ problem, date, meta: { platform, official: true, expiresAt } });
    }
    const problems = await loadProblems(platform);
    if (!problems) return res.status(400).json({ error: `Unknown platform: ${platform}` });

    const filtered = filterProblems({
      problems,
      tags,
      minRating: platform === 'codeforces' ? minRating : undefined,
      maxRating: platform === 'codeforces' ? maxRating : undefined,
      difficulty: platform !== 'codeforces' ? difficulty : undefined,
    });

    if (!filtered.length) return res.status(404).json({ error: 'No daily problem found.' });

    const today = new Date().toISOString().slice(0, 10);
    const seed  = today.split('-').reduce((a, n) => a + parseInt(n, 10), 0);
    res.json({ problem: filtered[seed % filtered.length], date: today, meta: { totalMatched: filtered.length } });
  } catch (err) { next(err); }
});

/* ── GET /tags ── */
router.get('/tags', async (req, res, next) => {
  try {
    const { platform = 'codeforces' } = req.query;
    const svc = {
      codeforces: require('../services/codeforcesService'),
      leetcode: require('../services/leetcodeService'),
      gfg: require('../services/gfgService'),
    }[platform];
    if (!svc) return res.status(400).json({ error: 'Unknown platform' });
    res.json({ platform, tags: await svc.getAllTags() });
  } catch (err) { next(err); }
});

module.exports = router;
