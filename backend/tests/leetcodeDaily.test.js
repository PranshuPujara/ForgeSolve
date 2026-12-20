const { test, before, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const express = require('express');
const axios = require('axios');
const graphql = require('../services/leetcodeGraphql');
const cache = require('../utils/cache');

let server;
let base;
before(async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/problems', require('../routes/problems'));
  app.use((err, req, res, next) => res.status(err.status || 500).json({ error: err.message }));
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = 'http://127.0.0.1:' + server.address().port;
});
after(async () => {
  if (server?.listening) await new Promise(resolve => server.close(resolve));
});
afterEach(() => cache.del('lc:daily'));

const utcDate = (offset = 0) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const daily = (date = utcDate()) => ({
  date,
  question: {
    questionFrontendId: '42',
    title: 'Trapping Rain Water',
    titleSlug: 'trapping-rain-water',
    difficulty: 'Hard',
    isPaidOnly: false,
    acRate: 61.5,
    topicTags: [{ name: 'Two Pointers' }],
  },
});
const request = (filters = {}) => fetch(base + '/api/problems/daily', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ platform: 'leetcode', ...filters }),
});

test('official daily ignores picker filters and shares an upstream request and UTC-day cache', async t => {
  const upstream = t.mock.method(graphql, 'postQuery', async query => {
    assert.match(query, /activeDailyCodingChallengeQuestion/);
    await new Promise(resolve => setTimeout(resolve, 30));
    return { activeDailyCodingChallengeQuestion: daily() };
  });

  const [a, b] = await Promise.all([request({ difficulty: 'easy', tags: ['string'] }), request()]);
  assert.equal(a.status, 200);
  assert.equal(b.status, 200);
  const data = await a.json();
  assert.deepEqual(await b.json(), data);
  assert.equal(data.date, utcDate());
  assert.deepEqual(data.meta, { platform: 'leetcode', official: true, expiresAt: utcDate(1) + 'T00:00:00.000Z' });
  assert.equal(data.problem.id, 'lc-42');
  assert.equal(data.problem.difficulty, 'hard');
  assert.deepEqual(data.problem.tags, ['two pointers']);
  assert.equal(data.problem.accuracy, 61.5);
  assert.equal(new URL(data.problem.url).searchParams.get('envId'), data.date);
  assert.equal((await request()).status, 200);
  assert.equal(upstream.mock.callCount(), 1);
});

test('falls back to the official daily returned by the configured proxy if the first source is stale', async t => {
  t.mock.method(graphql, 'postQuery', async () => ({ activeDailyCodingChallengeQuestion: daily(-1) }));
  const fallback = t.mock.method(axios, 'get', async url => {
    assert.match(url, /\/daily\/raw$/);
    return { data: { data: { activeDailyCodingChallengeQuestion: daily() } } };
  });
  const response = await request();
  assert.equal(response.status, 200);
  assert.equal((await response.json()).problem.id, 'lc-42');
  assert.equal(fallback.mock.callCount(), 1);
});

test('returns unavailable rather than passing off yesterday’s challenge or a pool pick as official', async t => {
  t.mock.method(graphql, 'postQuery', async () => { throw new Error('offline'); });
  t.mock.method(axios, 'get', async () => ({ data: daily(-1) }));
  const response = await request();
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /official daily challenge/);
});
