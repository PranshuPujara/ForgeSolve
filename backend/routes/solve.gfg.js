/**
 * Auto-detect for GeeksforGeeks — plugs into the existing routes/solve.js (the "accepted → Tetsuji quenches the blade" check).
 *
 *   const { checkGfg } = require('./solve.gfg');
 *   ...
 *   if (platform === 'gfg') { if (!slug) return res.status(400).json({ error: 'slug is required' }); return res.json(await checkGfg({ handle, since, slug })); }
 *
 * Returns { accepted, submittedAt? (unix s), alreadySolved? }.
 *  - accepted:true         the slug is in the user's solved list AND its solve time is >= `since`
 *  - alreadySolved:true    it was solved BEFORE the session started (UI: offer the manual "I solved it" button)
 * GFG's wall-clock is IST (verified: POTD end "23:59:59" ⇔ 18:29:59Z). We ASSUME the same for solve times; if your calibration
 * (see 00_RUNBOOK.md §4) says otherwise set GFG_SOLVED_TZ_OFFSET_MIN. Detection lags GFG by whatever GFG itself lags.
 */
'use strict';
const svc = require('../services/gfgService');

async function checkGfg({ handle, since, slug }) {
  const r = (await svc.checkSolvedBatch(handle, [slug], since))[slug];
  if (r.solved) return { accepted: true, submittedAt: r.submittedAt };
  return r.alreadySolved ? { accepted: false, alreadySolved: true } : { accepted: false };
}
module.exports = { checkGfg };
