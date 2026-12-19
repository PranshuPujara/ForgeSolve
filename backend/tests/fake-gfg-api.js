/** Minimal stand-in for the deployed gfg-api (same envelope + field names as gfg-api v0.2), with programmable failures. */
'use strict';
const http = require('node:http');
const zlib = require('node:zlib');

const COMPANIES = ['Amazon', 'Google', 'Microsoft', 'Flipkart'];
const TOPICS = ['Arrays', 'Strings', 'Sorting', 'Graph', 'Dynamic Programming', 'Tree'];
const NOISE = ['CPP', 'python-loops', 'Java-Strings', 'Practice-Problems'];
const LEVELS = ['Basic', 'Easy', 'Medium', 'Hard'];

/** n deterministic problems; raw topics deliberately include GFG's noise tags */
function makeCatalog(n = 300) {
  return Array.from({ length: n }, (_, i) => ({
    id: 1000 + i, title: `Problem ${i}`, slug: `problem-${i}`, url: `https://www.geeksforgeeks.org/problems/problem-${i}/1`,
    difficulty: LEVELS[i % 4], difficultyLevel: (i % 4) - 1, accuracy: 20 + (i % 60), submissions: 100000 - i * 100, marks: [1, 2, 4, 8][i % 4],
    topics: [TOPICS[i % 6], ...(i % 5 === 0 ? [NOISE[i % 4]] : []), ...(i % 7 === 0 ? ['two-pointer-algorithm'] : [])],
    companies: [COMPANIES[Math.floor(i / 4) % 4], ...(i % 3 === 0 ? [COMPANIES[(Math.floor(i / 4) + 1) % 4]] : [])], type: 'Function',   // independent of difficulty (i % 4)
  }));
}
const istString = (epochSec) => new Date((epochSec + 330 * 60) * 1000).toISOString().replace('T', ' ').slice(0, 19);

async function startFakeGfgApi({ catalog = makeCatalog() } = {}) {
  const log = []; const h = { override: null, solved: {}, partial: false, dailyDown: false };
  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x'); log.push({ method: req.method, path: u.pathname, query: Object.fromEntries(u.searchParams), headers: req.headers });
    const send = (code, body, extra = {}) => { res.writeHead(code, { 'content-type': 'application/json', ...extra }); res.end(JSON.stringify(body)); };
    const err = (status, code, message) => send(status, { error: { code, message, status, requestId: 't' } });
    if (h.override && (await h.override(req, res, { u, send, err }))) return;
    const p = u.pathname;
    if (p === '/catalog/problems') {
      const body = Buffer.from(JSON.stringify({ data: { partial: h.partial, builtAt: '2026-12-04T00:00:00.000Z', count: catalog.length, problems: catalog } }));
      if (/gzip/.test(req.headers['accept-encoding'] || '')) { res.writeHead(200, { 'content-type': 'application/json', 'content-encoding': 'gzip' }); return res.end(zlib.gzipSync(body)); }
      res.writeHead(200, { 'content-type': 'application/json' }); return res.end(body);
    }
    if (p === '/daily') {
      if (h.dailyDown) return err(502, 'UPSTREAM_ERROR', 'down');
      return send(200, { data: { date: '2026-12-04', endsAtLocal: '2026-12-04 23:59:59', expiresAt: new Date(Date.now() + (h.remaining ?? 7200) * 1000).toISOString(), remainingSeconds: h.remaining ?? 7200, problem: { id: 1003, title: 'Problem 3', slug: 'problem-3', url: 'x', difficulty: 'Hard', difficultyLevel: 2, accuracy: 25, submissions: 99700, marks: 8, topics: ['Graph'], companies: ['Amazon'], type: null }, timeMachineRewardActive: true } });
    }
    let m = p.match(/^\/problems\/([^/]+)$/);
    if (m) return m[1] === 'problem-3'
      ? send(200, { data: { id: 1003, title: 'Problem 3', slug: 'problem-3', url: 'x', difficulty: 'Hard', accuracy: 25, submissions: 99700, marks: 8, topics: ['Graph', 'CPP'], companies: ['Amazon'], descriptionText: 'Given a graph… 1 ≤ n ≤ 10^5', constraints: '1 ≤ n ≤ 10^5', languages: ['cpp', 'java'], hasHints: true, hasEditorial: true, hasSolutions: false, isPotdToday: true, publishedAt: '2016-06-25 00:12:02' } })
      : err(404, 'PROBLEM_NOT_FOUND', 'nope');
    m = p.match(/^\/users\/([^/]+)(?:\/(solved))?$/);
    if (m) {
      const handle = m[1];
      if (handle === 'nobody') return err(404, 'USER_NOT_FOUND', 'no such user');
      if (m[2] === 'solved') { const items = h.solved[handle] || []; return send(200, { data: { handle, total: items.length, byDifficulty: {}, problems: items }, meta: { experimental: true } }); }
      const items = h.solved[handle] || [];
      return send(200, { data: { handle, name: 'Tester', avatarUrl: 'https://x/y.svg', joinedAt: '2026-03-26 12:00:19', institute: null, score: 20 + items.length, monthlyScore: 3, totalSolved: items.length, instituteRank: null, streak: { current: 2, longest: 5, globalLongest: 1949, currentInclTimeMachine: 2 }, potdCorrectSubmissions: 1, articlesPublished: 0 } });
    }
    err(404, 'ROUTE_NOT_FOUND', 'nope');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { origin: `http://127.0.0.1:${server.address().port}`, log, h, catalog, close: () => new Promise((r) => { server.closeAllConnections && server.closeAllConnections(); server.close(r); }) };
}

module.exports = { startFakeGfgApi, makeCatalog, istString };
