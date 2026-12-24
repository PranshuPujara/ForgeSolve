import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRange } from './leetcodeRanges.js';

test('optional acceptance ranges validate boundaries and ordering', () => {
  const options = { lower: 0, upper: 100 };
  assert.deepEqual(parseRange('', '', options), { valid: true, value: null });
  assert.deepEqual(parseRange('0', '70.5', options).value, { min: 0, max: 70.5 });
  for (const pair of [['80', '70'], ['-1', ''], ['', '101'], ['no', '']]) {
    assert.equal(parseRange(...pair, options).valid, false);
  }
});

test('question IDs must be positive safe integers', () => {
  const options = { lower: 1, upper: Number.MAX_SAFE_INTEGER, integer: true };
  assert.equal(parseRange('1', '', options).valid, true);
  for (const value of ['0', '1.5', '9007199254740992']) assert.equal(parseRange(value, '', options).valid, false);
});
