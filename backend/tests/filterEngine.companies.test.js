/** Run AFTER applying patches/filterEngine.companies.patch:   node --test tests/filterEngine.companies.test.js */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { filterProblems } = require('../utils/filterEngine');

const P = [
  { id: 'gfg-a', titleSlug: 'a', difficulty: 'easy', tags: ['arrays'], companies: ['Amazon'] },
  { id: 'gfg-b', titleSlug: 'b', difficulty: 'easy', tags: ['arrays'], companies: ['Google', 'Amazon'] },
  { id: 'gfg-c', titleSlug: 'c', difficulty: 'hard', tags: ['graph'], companies: [] },
  { id: 'gfg-d', titleSlug: 'd', difficulty: 'easy', tags: ['graph'] },                 // no companies field at all
  { id: 'lc-1', titleSlug: 'e', difficulty: 'easy', tags: ['array'] },                  // other platforms are unaffected
];
const ids = (r) => r.map((p) => p.id).sort();

test('companies: OR logic, case-insensitive', () => {
  assert.deepEqual(ids(filterProblems({ problems: P, companies: ['amazon'] })), ['gfg-a', 'gfg-b']);
  assert.deepEqual(ids(filterProblems({ problems: P, companies: ['GOOGLE', 'Nope'] })), ['gfg-b']);
});
test('companies: empty/omitted = no filtering; problems without the field never match', () => {
  assert.equal(filterProblems({ problems: P }).length, 5); assert.equal(filterProblems({ problems: P, companies: [] }).length, 5);
  assert.ok(!ids(filterProblems({ problems: P, companies: ['Amazon'] })).includes('gfg-d'));
});
test('companies combines with the other filters (AND across filters)', () => {
  assert.deepEqual(ids(filterProblems({ problems: P, companies: ['Amazon'], difficulty: 'easy', tags: ['arrays'] })), ['gfg-a', 'gfg-b']);
  assert.deepEqual(ids(filterProblems({ problems: P, companies: ['Amazon'], excludeUserSolvedSlugs: new Set(['a']) })), ['gfg-b']);
  assert.deepEqual(ids(filterProblems({ problems: P, companies: ['Amazon'], showOnlyUserSolvedSlugs: new Set(['a']) })), ['gfg-a']);
});
