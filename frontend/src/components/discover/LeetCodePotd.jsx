import { useCallback, useEffect, useRef, useState } from 'react';
import { getDailyProblem } from '../../services/api';
import { PotdHub } from '../gfg/PotdHub';

export function LeetCodePotd({ handle, solvedSlugs, onForge }) {
  const [daily, setDaily] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(null);
  const pending = useRef(null);

  const reload = useCallback(async () => {
    pending.current?.abort();
    const controller = new AbortController();
    const { signal } = controller;
    pending.current = controller;
    setLoading(true);
    setError('');
    setDaily(null);
    setSecondsLeft(null);
    try {
      const next = await getDailyProblem({ platform: 'leetcode' }, { signal });
      const expires = Date.parse(next.meta?.expiresAt);
      if (!next.problem || next.meta?.official !== true || !Number.isFinite(expires) || expires <= Date.now()) {
        throw new Error('Today’s challenge is not available yet.');
      }
      if (!signal.aborted) {
        setSecondsLeft(Math.ceil((expires - Date.now()) / 1000));
        setDaily(next);
      }
    } catch (err) {
      if (!signal.aborted) setError(err.message);
    } finally {
      if (pending.current === controller) pending.current = null;
      if (!signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload();
    return () => pending.current?.abort();
  }, [reload]);

  useEffect(() => {
    if (!daily) return undefined;
    const expires = Date.parse(daily.meta.expiresAt);
    const tick = () => {
      const remaining = expires - Date.now();
      if (remaining <= 0) {
        clearInterval(interval);
        reload();
      } else {
        setSecondsLeft(Math.ceil(remaining / 1000));
      }
    };
    const interval = setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [daily, reload]);

  const data = daily && {
    problem: daily.problem,
    date: daily.date,
    solved: Boolean(handle && solvedSlugs?.has(daily.problem.titleSlug)),
  };
  return <PotdHub platform="leetcode" potd={{ data, loading, error, secondsLeft, reload }} handle={handle} onForge={onForge} />;
}
