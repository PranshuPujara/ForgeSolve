import { useCallback, useEffect, useRef, useState } from 'react';
import { storage } from '../utils/localStorage';
import { gfgApi, gfgErrorMessage } from '../services/gfgApi';

const KEY = 'gfg_handle';
const HANDLE_RE = /^[A-Za-z0-9_.-]{1,60}$/;
const EMPTY = { slugs: new Set(), count: 0, complete: null };

/**
 * GeeksforGeeks handle: connect → verify against the backend → keep the user's solved slugs.
 * Standalone on purpose (does not touch useUserHandle). status: 'idle' | 'loading' | 'ok' | 'error'
 */
export function useGfgHandle() {
  const [handle, setHandle] = useState(() => storage.get(KEY, '') || '');
  const [status, setStatus] = useState(() => (storage.get(KEY, '') ? 'loading' : 'idle'));
  const [error, setError] = useState('');
  const [solved, setSolved] = useState(EMPTY);
  const req = useRef(0);                               // ignore responses of superseded requests

  const load = useCallback(async (h) => {
    const id = ++req.current;
    setStatus('loading'); setError('');
    try {
      const r = await gfgApi.solved(h);
      if (id !== req.current) return false;
      const slugs = new Set(r.solvedSlugs || []);
      setSolved({ slugs, count: r.solvedCount ?? slugs.size, complete: r.listComplete ?? null });
      setHandle(h); storage.set(KEY, h); setStatus('ok');
      return true;
    } catch (e) {
      if (id !== req.current) return false;
      setStatus('error'); setSolved(EMPTY);
      setError(e && e.response && e.response.status === 404 ? `No GeeksforGeeks user “${h}”.` : gfgErrorMessage(e));
      return false;
    }
  }, []);

  useEffect(() => { const h = storage.get(KEY, ''); if (h) load(h); }, [load]);   // re-verify the saved handle once per page load

  const connect = useCallback(async (raw) => {
    const h = String(raw || '').trim();
    if (!HANDLE_RE.test(h)) { setStatus('error'); setError('Handles use letters, numbers and . _ -'); return false; }
    return load(h);
  }, [load]);
  const disconnect = useCallback(() => { req.current++; storage.remove(KEY); setHandle(''); setSolved(EMPTY); setStatus('idle'); setError(''); }, []);
  const refresh = useCallback(() => (handle ? load(handle) : Promise.resolve(false)), [handle, load]);

  return {
    handle, status, error, isConnected: status === 'ok',
    solvedSlugs: solved.slugs, solvedCount: solved.count, listComplete: solved.complete,
    connect, disconnect, refresh,
  };
}
