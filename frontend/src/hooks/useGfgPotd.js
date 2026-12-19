import { useCallback, useEffect, useRef, useState } from 'react';
import { gfgApi, gfgErrorMessage } from '../services/gfgApi';

/**
 * Today's GFG Problem of the Day + a live countdown.
 *  - counts down locally from `expiresAt` (no polling)
 *  - reloads when the day rolls over, and when the tab becomes visible again (fresh=1: "did I just solve it on GFG?")
 */
export function useGfgPotd(handle) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(null);
  const last = useRef(0), seq = useRef(0), rolled = useRef(false), handleRef = useRef(handle);
  handleRef.current = handle;

  const load = useCallback(async ({ fresh = false, quiet = false } = {}) => {
    const id = ++seq.current;
    if (!quiet) setLoading(true);
    try {
      const r = await gfgApi.potd(handleRef.current || undefined, { fresh });
      if (id !== seq.current) return;
      setData(r); setError(''); last.current = Date.now(); rolled.current = false;
    } catch (e) {
      if (id !== seq.current) return;
      if (!quiet) { setError(gfgErrorMessage(e, 'Could not load today’s problem.')); setData(null); }
    } finally { if (id === seq.current) setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [handle, load]);

  useEffect(() => {
    const exp = data && data.expiresAt ? Date.parse(data.expiresAt) : null;
    if (!exp) { setSecondsLeft(null); return undefined; }
    const tick = () => {
      const s = Math.max(0, Math.round((exp - Date.now()) / 1000));
      setSecondsLeft(s);
      if (s === 0 && !rolled.current) { rolled.current = true; setTimeout(() => load({ quiet: true }), 4000); }   // a new POTD appears just after midnight
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [data, load]);

  useEffect(() => {
    const onVis = () => { if (document.visibilityState === 'visible' && Date.now() - last.current > 20000) load({ fresh: true, quiet: true }); };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [load]);

  return { data, loading, error, secondsLeft, reload: () => load({ fresh: true }) };
}
