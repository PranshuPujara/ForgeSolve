import { useCallback, useEffect, useRef, useState } from 'react';
import { gfgApi, gfgErrorMessage } from '../services/gfgApi';

/** Mastery ("folds"), company readiness and suggestions for a connected handle. */
export function useGfgInsights(handle, companies = []) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const seq = useRef(0);
  const key = `${handle || ''}|${[...companies].sort().join(',')}`;

  const load = useCallback(async () => {
    if (!handle) { setData(null); setError(''); setLoading(false); return; }
    const id = ++seq.current;
    setLoading(true); setError('');
    try { const r = await gfgApi.insights(handle, companies); if (id === seq.current) setData(r); }
    catch (e) { if (id === seq.current) { setError(gfgErrorMessage(e)); setData(null); } }
    finally { if (id === seq.current) setLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => { load(); }, [load]);
  return { data, loading, error, reload: load };
}
