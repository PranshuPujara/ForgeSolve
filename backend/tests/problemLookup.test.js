const test = require('node:test');
const assert = require('node:assert/strict');
const { findProblem, suggestProblems } = require('../services/problemLookup');

test('finds Codeforces IDs with or without a separator', () => {
  const problem = { id: '1900-A1' };
  for (const id of ['1900A1', '1900-a1', ' 1900 A1 ']) {
    assert.equal(findProblem([problem], 'codeforces', id), problem);
  }
  assert.equal(findProblem([problem], 'codeforces', '1900'), null);
});

test('finds LeetCode numbers, internal IDs, and slugs', () => {
  const problem = { id: 'lc-1', questionId: '1', titleSlug: 'two-sum' };
  for (const id of ['1', 'lc-1', 'TWO-SUM']) {
    assert.equal(findProblem([problem], 'leetcode', id), problem);
  }
  assert.equal(findProblem([problem], 'leetcode', '2'), null);
});

test('finds GFG slugs and numeric IDs when available', () => {
  const problem = { id: 'gfg-two-sum', titleSlug: 'two-sum', gfgId: 42 };
  for (const id of ['gfg-two-sum', 'two-sum', '42']) {
    assert.equal(findProblem([problem], 'gfg', id), problem);
  }
  assert.equal(findProblem([{ id: 'gfg-other', titleSlug: 'other', gfgId: null }], 'gfg', 'null'), null);
});

test('suggests partial titles and tolerates typos without outranking exact matches', () => {
  const problems = [
    { name: 'Two Sum II', questionId: '167' },
    { name: 'Two Sum', questionId: '1' },
    { name: 'Longest Common Substring', titleSlug: 'longest-common-substring' },
    { name: 'Binary Search', questionId: '704' },
  ];
  assert.deepEqual(suggestProblems(problems, 'two sum').map(p => p.name), ['Two Sum', 'Two Sum II']);
  assert.deepEqual(suggestProblems(problems, 'two').slice(0, 2).map(p => p.name), ['Two Sum', 'Two Sum II']);
  assert.equal(suggestProblems(problems, 'longest comm')[0].name, 'Longest Common Substring');
  assert.equal(suggestProblems(problems, 'longest commmon')[0].name, 'Longest Common Substring');
  assert.equal(suggestProblems(problems, 'bnary serch')[0].name, 'Binary Search');
  assert.deepEqual(suggestProblems(problems, 'x'), []);
  assert.deepEqual(suggestProblems(problems, 'totally different'), []);
});

test('suggestions are capped and support question numbers', () => {
  const problems = Array.from({ length: 10 }, (_, i) => ({ name: `Example ${i}`, questionId: String(100 + i) }));
  assert.equal(suggestProblems(problems, 'example').length, 6);
  assert.equal(suggestProblems(problems, '105')[0].questionId, '105');
});

test('suggestions match GFG slugs whose numeric suffix is absent from the title', () => {
  const item = { name: 'Longest Common Substring', titleSlug: 'longest-common-substring1452' };
  assert.deepEqual(suggestProblems([item], 'longest-common-substring1452'), [item]);
});
