// node utils/gauntletState.test.mjs   (needs "type":"module" in package.json — the Vite default)
import assert from 'node:assert/strict';
import { practiceLoop, retryLoop, reduce, initialState, scorecard, pendingSlugs, remainingSeconds, restore, serialize } from './gauntletState.js';

let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok', name); };
const loop = { company: 'Amazon', totalLimitMin: 75, relaxed: [], ladder: [
  { slot: 1, level: 'easy', limitMin: 15, problem: { name: 'E', titleSlug: 'e' } },
  { slot: 2, level: 'medium', limitMin: 25, problem: { name: 'M', titleSlug: 'm' } },
  { slot: 3, level: 'hard', limitMin: 35, problem: { name: 'H', titleSlug: 'h' } }] };
const T0 = 1_000_000_000_000, MIN = 60_000;
const started = () => reduce(initialState(), { type: 'START', loop, now: T0 });

t('START builds three pending slots and a deadline', () => {
  const s = started(); assert.equal(s.phase, 'running'); assert.equal(s.slots.length, 3); assert.ok(s.slots.every((x) => x.status === 'pending')); assert.equal(s.deadline, T0 + 75 * MIN);
  assert.deepEqual(pendingSlugs(s), ['e', 'm', 'h']); assert.equal(remainingSeconds(s, T0 + 15 * MIN), 60 * 60);
  assert.equal(reduce(initialState(), { type: 'START', loop: { ladder: [] }, now: T0 }).phase, 'idle'); assert.equal(reduce(initialState(), { type: 'START', now: T0 }).phase, 'idle');
});
t('SOLVED marks one slot, keeps running, shrinks the pending list', () => {
  const s = reduce(started(), { type: 'SOLVED', slug: 'e', at: T0 + 9 * MIN, now: T0 + 10 * MIN });
  assert.equal(s.phase, 'running'); assert.equal(s.slots[0].status, 'solved'); assert.equal(s.slots[0].solvedAt, T0 + 9 * MIN); assert.deepEqual(pendingSlugs(s), ['m', 'h']);
});
t('solving all three finishes with "completed" and Offer extended', () => {
  let s = started();
  s = reduce(s, { type: 'SOLVED', slug: 'e', at: T0 + 5 * MIN, now: T0 + 5 * MIN });
  s = reduce(s, { type: 'SOLVED', slug: 'm', at: T0 + 20 * MIN, now: T0 + 21 * MIN });
  s = reduce(s, { type: 'SOLVED', slug: 'h', at: T0 + 50 * MIN, now: T0 + 50 * MIN, manual: true });
  assert.equal(s.phase, 'finished'); assert.equal(s.reason, 'completed'); assert.equal(s.result.verdict, 'Offer extended'); assert.deepEqual([s.result.solvedCount, s.result.points, s.result.maxPoints], [3, 6, 6]);
  assert.equal(s.result.usedSeconds, 50 * 60); assert.deepEqual(s.result.perSlot.map((x) => x.seconds), [300, 1200, 3000]); assert.equal(s.result.perSlot[2].manual, true);
});
t('duplicate / unknown / out-of-phase SOLVED are ignored; "at" is clamped into [start, now]', () => {
  const s = reduce(started(), { type: 'SOLVED', slug: 'e', at: T0 - 5 * MIN, now: T0 + MIN });
  assert.equal(s.slots[0].solvedAt, T0, 'a timestamp before the start is clamped to the start');
  assert.equal(reduce(s, { type: 'SOLVED', slug: 'e', at: T0 + 2 * MIN, now: T0 + 2 * MIN }), s, 'already solved → same object');
  assert.equal(reduce(s, { type: 'SOLVED', slug: 'zzz', now: T0 + MIN }), s);
  const idle = initialState(); assert.equal(reduce(idle, { type: 'SOLVED', slug: 'e', now: T0 }), idle);
  const fut = reduce(started(), { type: 'SOLVED', slug: 'e', at: T0 + 99 * MIN, now: T0 + MIN }); assert.equal(fut.slots[0].solvedAt, T0 + MIN);
});
t('TICK before the deadline is a no-op; at/after it → timeup, ended exactly at the deadline', () => {
  const s = started(); assert.equal(reduce(s, { type: 'TICK', now: T0 + 74 * MIN }), s);
  const f = reduce(reduce(s, { type: 'SOLVED', slug: 'e', at: T0 + MIN, now: T0 + MIN }), { type: 'TICK', now: T0 + 80 * MIN });
  assert.equal(f.phase, 'finished'); assert.equal(f.reason, 'timeup'); assert.equal(f.endedAt, T0 + 75 * MIN); assert.equal(f.result.usedSeconds, 75 * 60); assert.equal(f.result.verdict, 'Phone-screen level'); assert.equal(f.result.solvedCount, 1);
  assert.equal(remainingSeconds(f, T0), 0);
});
t('verdicts', () => {
  const mkS = (k) => ({ startedAt: T0, endedAt: T0 + MIN, slots: loop.ladder.map((l, i) => ({ ...l, status: i < k ? 'solved' : 'pending', solvedAt: T0 })) });
  assert.equal(scorecard(mkS(3)).verdict, 'Offer extended'); assert.equal(scorecard(mkS(2)).verdict, 'Strong onsite — one round short'); assert.equal(scorecard(mkS(1)).verdict, 'Phone-screen level'); assert.equal(scorecard(mkS(0)).verdict, 'Back to the forge');
});
t('ABANDON finishes with the current progress; RESET returns to idle', () => {
  const a = reduce(started(), { type: 'ABANDON', now: T0 + 3 * MIN }); assert.equal(a.reason, 'abandoned'); assert.equal(a.result.usedSeconds, 180); assert.equal(reduce(a, { type: 'RESET' }).phase, 'idle');
  assert.equal(reduce(initialState(), { type: 'ABANDON', now: T0 }).phase, 'idle'); assert.equal(reduce(a, { type: 'ABANDON', now: T0 + 9 * MIN }), a);
});
t('persistence: running restores, expired running becomes timeup, junk becomes idle, idle is not stored', () => {
  const s = started();
  assert.deepEqual(restore(JSON.parse(JSON.stringify(serialize(s))), T0 + MIN), s);
  const exp = restore(JSON.parse(JSON.stringify(s)), T0 + 200 * MIN); assert.equal(exp.phase, 'finished'); assert.equal(exp.reason, 'timeup');
  for (const junk of [null, undefined, 5, 'x', {}, { phase: 'running' }, { phase: 'running', slots: [], startedAt: 'no' }]) assert.equal(restore(junk, T0).phase, 'idle');
  assert.equal(serialize(initialState()), null);
});
t('sprint selects the medium round or falls back without changing the mock', () => {
  const sprint = practiceLoop(loop, 'sprint');
  assert.equal(sprint.totalLimitMin, 25);
  assert.deepEqual(sprint.ladder.map(x => x.problem.titleSlug), ['m']);
  assert.equal(sprint.ladder[0].slot, 1);
  assert.equal(loop.ladder[1].slot, 2);
  const short = practiceLoop({ ...loop, ladder: [loop.ladder[2]] }, 'sprint');
  assert.equal(short.ladder[0].limitMin, 25);
  assert.equal(short.ladder[0].level, 'hard');
});

t('reviews survive reload, keep a blocker on repeat misses and retire on success', () => {
  let s = restore(started(), T0 + 80 * MIN);
  s = reduce(s, { type: 'REFLECT', slug: 'e', blocker: 'Edge cases' });
  s = restore(JSON.parse(JSON.stringify(serialize(reduce(s, { type: 'RESET' })))), T0);
  const retry = retryLoop(s.reviews[0]);
  assert.equal(retry.totalLimitMin, 15);
  s = reduce(s, { type: 'START', loop: retry, now: T0 });
  s = reduce(s, { type: 'ABANDON', now: T0 + MIN });
  assert.equal(s.reviews.length, 3);
  assert.equal(s.reviews[0].blocker, 'Edge cases');
  s = reduce(s, { type: 'START', loop: retry, now: T0 });
  s = reduce(s, { type: 'SOLVED', slug: 'e', now: T0 + MIN });
  assert.equal(s.reason, 'completed');
  assert.deepEqual(s.reviews.map(x => x.problem.titleSlug), ['m', 'h']);
  s = reduce(s, { type: 'DISMISS', slug: 'm' });
  assert.equal(s.reviews.length, 1);
});

t('a late manual solve cannot bypass the deadline before the next clock tick', () => {
  const s = reduce(started(), { type: 'SOLVED', slug: 'e', now: T0 + 76 * MIN });
  assert.equal(s.reason, 'timeup');
  assert.equal(s.result.solvedCount, 0);
  assert.equal(s.reviews.length, 3);
});

console.log(`\n${n} gauntlet-state tests passed`);
