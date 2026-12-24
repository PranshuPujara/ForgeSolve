import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recipeMatches } from './recipeMatch.js';

test('matches the level and exact topics regardless of selection order', () => {
  const recipe = { vals: { difficulty: 'medium' }, tags: ['array', 'hash table'] };
  const filters = { platform: 'leetcode', difficulty: 'medium', tags: ['hash table', 'array'] };
  assert.equal(recipeMatches(recipe, filters), true);
  assert.equal(recipeMatches(recipe, { ...filters, tags: ['array'] }), false);
  assert.equal(recipeMatches(recipe, { ...filters, difficulty: 'easy' }), false);
});

test('smart mode prevents a Codeforces recipe from being represented as active', () => {
  const recipe = { vals: { minRating: 800, maxRating: 1000 }, tags: [] };
  const filters = { platform: 'codeforces', minRating: 800, maxRating: 1000, tags: [], smartMode: false };
  assert.equal(recipeMatches(recipe, filters), true);
  assert.equal(recipeMatches(recipe, { ...filters, smartMode: true }), false);
  assert.equal(recipeMatches(recipe, { ...filters, maxRating: 1100 }), false);
});
