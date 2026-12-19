/**
 * Frontend client for the ForgeSolve backend's /api/gfg/* routes (see backend/routes/gfg.js).
 * It reuses the axios instance that services/api.js already creates (same baseURL, interceptors, error handling).
 * If your api.js exports that instance under another name, change the one line marked  ← ADAPT.
 */
import http from './api';   // ← ADAPT if your api.js names the axios instance differently
if (!http || typeof http.get !== 'function') {
  throw new Error('gfgApi: could not find the axios instance exported by services/api.js — edit the line marked ADAPT in services/gfgApi.js');
}

/** works whether or not an interceptor already unwraps `.data` */
const unwrap = (r) => (r && typeof r === 'object' && 'data' in r && 'status' in r && 'headers' in r ? r.data : r);
const get = async (url, params) => unwrap(await http.get(url, { params }));
const post = async (url, body) => unwrap(await http.post(url, body));

/** `err.response.data.error` is the backend's message; fall back to something readable */
export const gfgErrorMessage = (err, fallback = 'Something went wrong talking to GeeksforGeeks.') =>
  (err && err.response && err.response.data && err.response.data.error) || (err && err.message) || fallback;

export const gfgApi = {
  tags: () => get('/gfg/tags'),
  companies: (limit = 60) => get('/gfg/companies', { limit }),
  potd: (handle, { fresh = false } = {}) => get('/gfg/potd', handle ? { handle, ...(fresh ? { fresh: 1 } : {}) } : undefined),
  preview: (slug) => get(`/gfg/problem/${encodeURIComponent(slug)}/preview`),
  solved: (handle) => get(`/gfg/user/${encodeURIComponent(handle)}/solved`),
  stats: (handle) => get(`/gfg/user/${encodeURIComponent(handle)}/stats`),
  insights: (handle, companies = []) => get(`/gfg/user/${encodeURIComponent(handle)}/insights`, companies.length ? { companies: companies.join(',') } : undefined),
  gauntlet: (company, handle) => post('/gfg/gauntlet', { company, ...(handle ? { handle } : {}) }),
  gauntletCheck: (handle, slugs, since) => post('/gfg/gauntlet/check', { handle, slugs, since }),
};
