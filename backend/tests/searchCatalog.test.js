const test = require('node:test');
const assert = require('node:assert/strict');
const { createSearchCatalog } = require('../services/searchCatalog');

const problem = (id, name) => ({ id: `lc-${id}`, questionId: String(id), name, titleSlug: name.toLowerCase().replaceAll(' ', '-'), url: `https://leetcode.com/problems/${id}/` });
const deferred = () => {
  let resolve;
  const promise = new Promise(r => { resolve = r; });
  return { promise, resolve };
};

test('serves the seed immediately and switches suggestions and lookup together after refresh', async () => {
  const pending = deferred();
  const catalog = createSearchCatalog({ platform: 'leetcode', schedule: false,
    loadSeed: () => ({ problems: [problem(1, 'Two Sum')], source: 'snapshot', partial: false }),
    loadLatest: () => pending.promise });
  const initial = await catalog.suggest('two');
  assert.equal(initial.problems[0].name, 'Two Sum');
  assert.equal(initial.refreshing, true);
  assert.equal((await catalog.find('1')).name, 'Two Sum');
  pending.resolve({ problems: [problem(2, 'Add Two Numbers')], source: 'live', authoritative: true, partial: false });
  await catalog.refresh();
  assert.equal((await catalog.suggest('add')).problems[0].questionId, '2');
  assert.equal((await catalog.find('2')).name, 'Add Two Numbers');
  assert.equal((await catalog.find('1')).name, 'Two Sum', 'previous suggestions remain resolvable briefly');
  catalog.close();
});

test('retains a complete last-good catalog when refresh fails or returns partial data', async () => {
  let mode = 'error';
  const catalog = createSearchCatalog({ platform: 'leetcode', schedule: false,
    loadSeed: () => ({ problems: [problem(1, 'Two Sum')], source: 'snapshot', partial: false }),
    loadLatest: async () => {
      if (mode === 'error') throw new Error('offline');
      return { problems: [problem(2, 'Partial')], source: 'partial', authoritative: false, partial: true };
    } });
  await catalog.suggest('two');
  await catalog.refresh();
  mode = 'partial';
  await catalog.refresh();
  assert.equal((await catalog.find('1')).name, 'Two Sum');
  assert.deepEqual((await catalog.suggest('partial')).problems, []);
  catalog.close();
});

test('reports incomplete catalog rather than a false not-found, then resolves after refresh', async () => {
  const pending = deferred();
  const catalog = createSearchCatalog({ platform: 'leetcode', schedule: false,
    loadSeed: () => ({ problems: [problem(1, 'Two Sum')], source: 'static', partial: true }),
    loadLatest: () => pending.promise });
  const result = await catalog.suggest('two');
  assert.equal(result.partial, true);
  const lookup = catalog.find('2');
  pending.resolve({ problems: [problem(1, 'Two Sum'), problem(2, 'Add Two Numbers')], source: 'live', authoritative: true, partial: false });
  assert.equal((await lookup).questionId, '2');
  catalog.close();

  const unavailable = createSearchCatalog({ platform: 'leetcode', schedule: false,
    loadSeed: () => ({ problems: [problem(1, 'Two Sum')], source: 'static', partial: true }),
    loadLatest: async () => { throw new Error('offline'); } });
  await assert.rejects(unavailable.find('999'), { status: 503 });
  unavailable.close();
});
