import test from 'node:test';
import assert from 'node:assert/strict';
import { clock, mmss, humanLeft, compact, pct1, titleCase } from './gfgFormat.js';

test('clock', () => { assert.equal(clock(19394), '05:23:14'); assert.equal(clock(0), '00:00:00'); assert.equal(clock(-5), '00:00:00'); assert.equal(clock(360000), '100:00:00'); });
test('mmss', () => { assert.equal(mmss(4500), '75:00'); assert.equal(mmss(61), '01:01'); assert.equal(mmss(undefined), '00:00'); });
test('humanLeft', () => { assert.equal(humanLeft(7260), '2h 1m'); assert.equal(humanLeft(540), '9m'); assert.equal(humanLeft(30), '<1m'); });
test('compact', () => { assert.equal(compact(1952932), '1.95M'); assert.equal(compact(12400), '12.4K'); assert.equal(compact(940), '940'); assert.equal(compact(null), '—'); assert.equal(compact(12000), '12K'); });
test('pct1/titleCase', () => { assert.equal(pct1(41.3), '41.3%'); assert.equal(pct1(40), '40%'); assert.equal(pct1(null), '—'); assert.equal(titleCase('dynamic programming'), 'Dynamic Programming'); });
