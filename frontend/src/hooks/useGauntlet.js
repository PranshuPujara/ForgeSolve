import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { storage } from '../utils/localStorage';
import { gfgApi, gfgErrorMessage } from '../services/gfgApi';
import { reduce, practiceLoop, retryLoop, restore, serialize, pendingSlugs, remainingSeconds } from '../utils/gauntletState';

const KEY = 'gfg_gauntlet';

/**
 * Company Gauntlet session. Time is derived from stored timestamps (survives reloads and background tabs).
 * With a connected handle the backend is polled for the pending problems; without one the user ticks them off by hand.
 * @param {{ handle?: string, onSolved?: (problem, info:{seconds:number, manual:boolean}) => void }} opts
 */
export function useGauntlet({ handle, onSolved } = {}) {
  const [state, dispatch] = useReducer(reduce, null, () => restore(storage.get(KEY, null), Date.now()));
  const [now, setNow] = useState(() => Date.now());
  const [building, setBuilding] = useState(false);
  const [error, setError] = useState('');
  const [watch, setWatch] = useState({ state: 'off', lastCheck: null, msg: '' });
  const live = useRef({}); live.current = { state, handle, onSolved };

  useEffect(() => { const s = serialize(state); if (s) storage.set(KEY, s); else storage.remove(KEY); }, [state]);

  useEffect(() => {                                   // clock + time-up
    if (state.phase !== 'running') return undefined;
    const id = setInterval(() => { const t = Date.now(); setNow(t); dispatch({ type: 'TICK', now: t }); }, 1000);
    return () => clearInterval(id);
  }, [state.phase]);

  const solveSlot = useCallback((slug, at, manual) => {
    const { state: s, onSolved: cb } = live.current;
    const slot = s.phase === 'running' && s.slots.find((x) => x.problem.titleSlug === slug && x.status === 'pending');
    if (!slot) return;
    const t = Date.now();
    if (at != null && at < s.startedAt) return;
    if (Math.min(at ?? t, t) >= s.deadline) {
      dispatch({ type: 'TICK', now: t });
      return;
    }
    dispatch({ type: 'SOLVED', slug, at: at ?? t, now: t, manual });
    if (cb) cb(slot.problem, { seconds: Math.max(1, Math.round((Math.min(at ?? t, t) - s.startedAt) / 1000)), manual: !!manual });
  }, []);

  const launch = useCallback(loop => {
    const t = Date.now();
    setNow(t);
    setError('');
    dispatch({ type: 'START', loop, now: t });
  }, []);

  const start = useCallback(async (company, mode = 'mock') => {
    if (live.current.state.phase === 'running' || building) return;
    setBuilding(true);
    setError('');
    try {
      const loop = await gfgApi.gauntlet(company, live.current.handle || undefined);
      launch(practiceLoop(loop, mode));
    } catch (e) {
      setError(gfgErrorMessage(e, 'Could not build a loop.'));
    } finally {
      setBuilding(false);
    }
  }, [building, launch]);

  /* acceptance watcher */
  const running = state.phase === 'running';
  useEffect(() => {
    if (!running) { setWatch({ state: 'off', lastCheck: null, msg: '' }); return undefined; }
    if (!handle) { setWatch({ state: 'off', lastCheck: null, msg: 'Connect your GFG handle to auto-detect solves' }); return undefined; }
    let stop = false, timer, fails = 0, first = true;
    const tick = async () => {
      if (stop) return;
      if (document.hidden) { timer = setTimeout(tick, 4000); return; }
      const s = live.current.state; const slugs = pendingSlugs(s);
      if (!slugs.length) return;
      try {
        setWatch((w) => ({ ...w, state: 'watching', msg: '' }));
        const r = await gfgApi.gauntletCheck(handle, slugs, Math.ceil(s.startedAt / 1000));
        if (stop) return;
        fails = 0;
        for (const slug of slugs) { const x = r.results && r.results[slug]; if (x && x.solved) solveSlot(slug, x.submittedAt ? x.submittedAt * 1000 : undefined, false); }
        setWatch({ state: 'watching', lastCheck: Date.now(), msg: '' });
      } catch (e) {
        fails++;
        setWatch({ state: 'error', lastCheck: Date.now(), msg: e && e.response && e.response.status === 404 ? 'GFG handle not found' : 'Auto-detect paused — retrying' });
      }
      timer = setTimeout(tick, Math.min(60000, 20000 * (1 + fails)));
    };
    timer = setTimeout(tick, first ? 10000 : 20000); first = false;
    return () => { stop = true; clearTimeout(timer); };
  }, [running, handle, solveSlot]);

  return {
    state, now, building, error, watch, remaining: remainingSeconds(state, now),
    start,
    retry: item => launch(retryLoop(item)),
    reflect: (slug, blocker) => dispatch({ type: 'REFLECT', slug, blocker }),
    dismiss: slug => dispatch({ type: 'DISMISS', slug }),
    markSolved: (slug) => solveSlot(slug, undefined, true),
    abandon: () => dispatch({ type: 'ABANDON', now: Date.now() }), reset: () => { setError(''); dispatch({ type: 'RESET' }); },
  };
}
