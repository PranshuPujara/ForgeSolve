const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { createSearchCatalog, catalogs } = require('../services/searchCatalog');

test('suggestions and exact lookup share the same refreshed catalog over HTTP', async t => {
  const item = { id: 'lc-1', questionId: '1', name: 'Two Sum', titleSlug: 'two-sum', url: 'https://leetcode.com/problems/two-sum/', difficulty: 'easy' };
  const original = catalogs.leetcode;
  const originalGfg = catalogs.gfg;
  const catalog = createSearchCatalog({ platform: 'leetcode', schedule: false,
    loadSeed: () => ({ problems: [item], source: 'snapshot', partial: false }),
    loadLatest: async () => { throw new Error('offline'); } });
  catalogs.leetcode = catalog;
  const gfgItem = { id: 'gfg-two-sum', gfgId: 42, name: 'Two Sum', titleSlug: 'two-sum', url: 'https://www.geeksforgeeks.org/problems/two-sum/1', difficulty: 'easy' };
  const gfgCatalog = createSearchCatalog({ platform: 'gfg', schedule: false,
    loadSeed: () => ({ problems: [gfgItem], source: 'snapshot', partial: false }),
    loadLatest: async () => { throw new Error('offline'); } });
  catalogs.gfg = gfgCatalog;
  const app = express();
  app.use(express.json());
  app.use('/api/problems', require('../routes/problems'));
  app.use((err, req, res, next) => res.status(err.status || 500).json({ error: err.message }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => { server.close(); catalog.close(); gfgCatalog.close(); catalogs.leetcode = original; catalogs.gfg = originalGfg; });
  const base = `http://127.0.0.1:${server.address().port}/api/problems`;
  const suggestions = await (await fetch(`${base}/suggest?platform=leetcode&q=two`)).json();
  assert.equal(suggestions.problems[0].id, item.id);
  const response = await fetch(`${base}/reattempt`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ platform: 'leetcode', problemId: suggestions.problems[0].titleSlug }) });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).problem.id, item.id);
  const gfgSuggestions = await (await fetch(`${base}/suggest?platform=gfg&q=two`)).json();
  assert.equal(gfgSuggestions.problems[0].id, gfgItem.id);
  const gfgResponse = await fetch(`${base}/reattempt`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ platform: 'gfg', problemId: '42' }) });
  assert.equal(gfgResponse.status, 200);
  assert.equal((await gfgResponse.json()).problem.id, gfgItem.id);
  assert.equal((await fetch(`${base}/suggest?platform=codeforces&q=two`)).status, 400);
});
