const { test } = require('node:test');
const assert = require('node:assert/strict');
const { filterProblems } = require('../utils/filterEngine');
const { normalizeQuestion } = require('../services/leetcodeService');

const problems = [
  { id: 'a', tags: ['array', 'hash table'], accuracy: 39.9 },
  { id: 'b', tags: ['array'], accuracy: 40 },
  { id: 'c', tags: ['hash table'], accuracy: 60 },
  { id: 'd', tags: ['array', 'hash table'] },
];
const ids = result => result.map(problem => problem.id);

test('topic matching defaults to any and can require all topics', () => {
  assert.deepEqual(ids(filterProblems({ problems, tags: ['ARRAY', 'hash table'] })), ['a', 'b', 'c', 'd']);
  assert.deepEqual(ids(filterProblems({ problems, tags: ['ARRAY', 'hash table'], tagMatch: 'all' })), ['a', 'd']);
});

test('acceptance ranges have explicit boundaries and omit unknown rates', () => {
  assert.deepEqual(ids(filterProblems({ problems, acceptanceBand: 'under40' })), ['a']);
  assert.deepEqual(ids(filterProblems({ problems, acceptanceBand: '40to60' })), ['b']);
  assert.deepEqual(ids(filterProblems({ problems, acceptanceBand: '60plus' })), ['c']);
  assert.deepEqual(ids(filterProblems({ problems, acceptanceBand: 'any' })), ['a', 'b', 'c', 'd']);
  assert.deepEqual(ids(filterProblems({ problems, tags: ['array', 'hash table'], tagMatch: 'all', acceptanceBand: 'under40' })), ['a']);
});

test('normalization preserves only valid acceptance percentages', () => {
  const base = { questionFrontendId: '1', titleSlug: 'two-sum', difficulty: 'Easy' };
  assert.equal(normalizeQuestion({ ...base, acRate: 42.7 }).accuracy, 42.7);
  assert.equal(normalizeQuestion({ ...base, acceptanceRate: '60.5%' }).accuracy, 60.5);
  assert.equal(normalizeQuestion({ ...base, acRate: 0 }).accuracy, 0);
  for (const value of [null, '', 'unknown', -1, 101]) {
    assert.equal(normalizeQuestion({ ...base, acRate: value }).accuracy, undefined);
  }
});

test('custom acceptance and numeric question ranges are inclusive and reject missing data', () => {
  const pool = [
    { id: 'a', questionId: '1', accuracy: 0 },
    { id: 'b', questionId: '20', accuracy: 70 },
    { id: 'c', questionId: '21', accuracy: 70.1 },
    { id: 'd', questionId: 'LCP 01', accuracy: 45 },
    { id: 'e', questionId: '15' },
  ];
  assert.deepEqual(ids(filterProblems({ problems: pool, acceptanceRange: { min: 0, max: 70 }, questionIdRange: { min: 1, max: 20 } })), ['a', 'b']);
  assert.deepEqual(ids(filterProblems({ problems: pool, questionIdRange: { min: 15, max: null } })), ['b', 'c', 'e']);
  assert.deepEqual(ids(filterProblems({ problems: pool, acceptanceRange: { min: null, max: 0 } })), ['a']);
});
