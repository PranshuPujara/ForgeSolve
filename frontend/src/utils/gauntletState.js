/**
 * Company Gauntlet state machine (pure — no React, no clock). Unit-tested in gauntletState.test.mjs.
 *
 *   phase 'idle'      choosing a company
 *   phase 'running'   { loop, startedAt, deadline, slots:[{ slot, level, limitMin, problem, status:'pending'|'solved', solvedAt?, manual? }] }
 *   phase 'finished'  { …running fields, endedAt, reason:'completed'|'timeup'|'abandoned', result }
 *
 * Every transition takes `now` explicitly so time is testable; the hook feeds Date.now().
 */
export const WEIGHT = { easy: 1, medium: 2, hard: 3, basic: 1 };

export const initialState = () => ({ phase: 'idle' });

export function scorecard(s) {
  const solved = s.slots.filter((x) => x.status === 'solved');
  const points = solved.reduce((a, x) => a + (WEIGHT[x.level] || 1), 0);
  const maxPoints = s.slots.reduce((a, x) => a + (WEIGHT[x.level] || 1), 0);
  const end = s.endedAt ?? s.startedAt;
  const verdict = solved.length === s.slots.length ? 'Offer extended'
    : solved.length === s.slots.length - 1 && solved.length > 0 ? 'Strong onsite — one round short'
    : solved.length > 0 ? 'Phone-screen level' : 'Back to the forge';
  return {
    solvedCount: solved.length, total: s.slots.length, points, maxPoints, verdict,
    usedSeconds: Math.max(0, Math.round((end - s.startedAt) / 1000)),
    perSlot: s.slots.map((x) => ({ slot: x.slot, level: x.level, title: x.problem.name, solved: x.status === 'solved', seconds: x.status === 'solved' ? Math.max(0, Math.round((x.solvedAt - s.startedAt) / 1000)) : null, manual: !!x.manual })),
  };
}

export function practiceLoop(loop, mode) {
  if (mode !== 'sprint') return loop;
  const pick = loop.ladder.find(x => x.level === 'medium') || loop.ladder[0];
  if (!pick) throw new Error('No problems available.');
  return {
    company: loop.company, mode, totalLimitMin: 25, relaxed: [],
    ladder: [{ ...pick, slot: 1, level: pick.problem.difficulty || pick.level, limitMin: 25 }],
  };
}

export function retryLoop(item) {
  return {
    company: item.company, mode: 'retry', totalLimitMin: item.limitMin, relaxed: [],
    ladder: [{ slot: 1, level: item.level, problem: item.problem, limitMin: item.limitMin }],
  };
}

function finish(s, now, reason) {
  const previous = s.reviews || [];
  const missed = s.slots.filter(x => x.status !== 'solved').map(x => ({
    company: s.loop.company, problem: x.problem, level: x.level, limitMin: x.limitMin,
    blocker: previous.find(r => r.problem.titleSlug === x.problem.titleSlug)?.blocker || '',
  }));
  // A successful retry retires the problem; another miss keeps the user's reflection.
  const untouched = previous.filter(r => !s.slots.some(x => x.problem.titleSlug === r.problem.titleSlug));
  const f = { ...s, endedAt: now, reason, reviews: [...missed, ...untouched].slice(0, 50) };
  return { ...f, phase: 'finished', result: scorecard(f) };
}

export function reduce(state, action) {
  switch (action.type) {
    case 'START': {
      const { loop, now } = action;
      if (!loop || !Array.isArray(loop.ladder) || !loop.ladder.length) return state;
      return { phase: 'running', reviews: state.reviews || [], loop: { mode: loop.mode || 'mock', company: loop.company, totalLimitMin: loop.totalLimitMin, relaxed: loop.relaxed || [] }, startedAt: now, deadline: now + loop.totalLimitMin * 60000,
        slots: loop.ladder.map((l) => ({ slot: l.slot, level: l.level, limitMin: l.limitMin, problem: l.problem, alreadySolved: !!l.alreadySolved, status: 'pending' })) };
    }
    case 'SOLVED': {                                   // from auto-detect: `at` = ms epoch of the accepted submission
      if (state.phase !== 'running') return state;
      const at = Math.min(Math.max(action.at ?? action.now, state.startedAt), action.now);
      if (at >= state.deadline) return finish(state, state.deadline, 'timeup');
      let changed = false;
      const slots = state.slots.map((x) => (x.problem.titleSlug === action.slug && x.status === 'pending' ? (changed = true, { ...x, status: 'solved', solvedAt: at, manual: !!action.manual }) : x));
      if (!changed) return state;
      const next = { ...state, slots };
      return slots.every((x) => x.status === 'solved') ? finish(next, Math.min(action.now, state.deadline), 'completed') : next;
    }
    case 'TICK':
      return state.phase === 'running' && action.now >= state.deadline ? finish(state, state.deadline, 'timeup') : state;
    case 'ABANDON':
      if (state.phase !== 'running') return state;
      return action.now >= state.deadline ? finish(state, state.deadline, 'timeup') : finish(state, action.now, 'abandoned');
    case 'REFLECT':
      return { ...state, reviews: (state.reviews || []).map(item =>
        item.problem.titleSlug === action.slug ? { ...item, blocker: action.blocker } : item) };
    case 'DISMISS':
      return { ...state, reviews: (state.reviews || []).filter(item => item.problem.titleSlug !== action.slug) };
    case 'RESET':
      return { ...initialState(), reviews: state.reviews || [] };
    default:
      return state;
  }
}

/** slugs still waiting for a solve (what auto-detect should ask about) */
export const pendingSlugs = (s) => (s.phase === 'running' ? s.slots.filter((x) => x.status === 'pending').map((x) => x.problem.titleSlug) : []);
export const remainingSeconds = (s, now) => (s.phase === 'running' ? Math.max(0, Math.ceil((s.deadline - now) / 1000)) : 0);

/** Keep pending reviews even after returning to the company picker. */
export const serialize = (s) => (s.phase === 'running' || s.phase === 'finished' || s.reviews?.length ? s : null);
export function restore(saved, now) {
  if (saved?.phase === 'idle' && Array.isArray(saved.reviews)) return saved;
  if (!saved || typeof saved !== 'object' || !['running', 'finished'].includes(saved.phase) || !Array.isArray(saved.slots) || typeof saved.startedAt !== 'number') return initialState();
  if (saved.phase === 'running' && now >= saved.deadline) return finish(saved, saved.deadline, 'timeup');
  return saved;
}
