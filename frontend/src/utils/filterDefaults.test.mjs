import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getFilterDefaults } from './filterDefaults.js';

test('new users start with LeetCode medium, array and math', () => {
  const filters = getFilterDefaults();
  assert.equal(filters.platform, 'leetcode');
  assert.equal(filters.difficulty, 'medium');
  assert.deepEqual(filters.tags, ['array', 'math']);
});

test('saved filters, including an empty tag list and any difficulty, are preserved', () => {
  const filters = getFilterDefaults({ platform: 'codeforces', tags: [], difficulty: null });
  assert.equal(filters.platform, 'codeforces');
  assert.equal(filters.difficulty, null);
  assert.deepEqual(filters.tags, []);
});

test('partial saved settings do not introduce new filters', () => {
  const filters = getFilterDefaults({ platform: 'gfg' });
  assert.equal(filters.platform, 'gfg');
  assert.equal(filters.difficulty, null);
  assert.deepEqual(filters.tags, []);
});
