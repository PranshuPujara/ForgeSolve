/**
 * Thin HTTP client for the self-hosted gfg-api (https://github.com/<you>/gfg-api).
 * Handles what a free-tier host needs: long first-request timeout (cold start), one retry on transient errors,
 * CATALOG_WARMING back-off, and turns gfg-api's error envelope into errors ForgeSolve's routes understand.
 */
'use strict';
const axios = require('axios');

const base = () => (process.env.GFG_API_BASE_URL || '').trim().replace(/\/+$/, '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class GfgApiError extends Error {
  /** @param {string} message @param {number} status HTTP status ForgeSolve should answer with @param {string} code gfg-api code or GFG_API_* */
  constructor(message, status, code) { super(message); this.name = 'GfgApiError'; this.status = status; this.code = code; }
}

function fromEnvelope(err) {
  const r = err.response;
  if (!r) return new GfgApiError(err.code === 'ECONNABORTED' ? 'GFG service timed out (it may be waking up).' : 'Could not reach the GFG service.', 503, err.code === 'ECONNABORTED' ? 'GFG_API_TIMEOUT' : 'GFG_API_UNREACHABLE');
  const e = r.data && r.data.error;
  const code = (e && e.code) || `HTTP_${r.status}`;
  if (code === 'USER_NOT_FOUND') return new GfgApiError('User not found on GeeksforGeeks.', 404, code);
  if (code === 'PROBLEM_NOT_FOUND') return new GfgApiError('Problem not found on GeeksforGeeks.', 404, code);
  if (code === 'INVALID_PARAMETER') return new GfgApiError((e && e.message) || 'Invalid request.', 400, code);
  if (code === 'RATE_LIMITED') return new GfgApiError('GFG service is busy — try again in a moment.', 429, code);
  return new GfgApiError('GeeksforGeeks data is temporarily unavailable.', 503, code);
}

const transient = (e) => e instanceof GfgApiError && ['GFG_API_TIMEOUT', 'GFG_API_UNREACHABLE', 'UPSTREAM_ERROR', 'UPSTREAM_TIMEOUT', 'UPSTREAM_RATE_LIMITED', 'CATALOG_WARMING', 'HTTP_502', 'HTTP_503', 'HTTP_504'].includes(e.code);

/**
 * GET `${GFG_API_BASE_URL}${path}` → the `data` field of gfg-api's envelope.
 * @param {string} path e.g. '/users/gfg/solved'
 * @param {{params?:object, timeout?:number, retries?:number}} [opts]
 */
async function get(path, { params, timeout, retries = 1 } = {}) {
  const root = base();
  if (!root) throw new GfgApiError('GFG_API_BASE_URL is not configured.', 503, 'GFG_API_NOT_CONFIGURED');
  const ms = timeout || parseInt(process.env.GFG_API_TIMEOUT_MS, 10) || 40000;
  let last;
  for (let i = 0; i <= retries; i++) {
    try {
      const res = await axios.get(root + path, { params, timeout: ms, maxContentLength: 25 * 1024 * 1024, headers: { Accept: 'application/json' } });
      if (!res.data || typeof res.data !== 'object' || !('data' in res.data)) throw new GfgApiError('Unexpected response from the GFG service.', 502, 'GFG_API_BAD_RESPONSE');
      return res.data.data;
    } catch (err) {
      last = err instanceof GfgApiError ? err : fromEnvelope(err);
      if (i < retries && transient(last)) {
        const ra = Number(err.response && err.response.headers && err.response.headers['retry-after']);
        await sleep(Math.min(Number.isFinite(ra) && ra > 0 ? ra * 1000 : 1500, 10000));
        continue;
      }
      throw last;
    }
  }
  throw last;
}

module.exports = { get, GfgApiError, configured: () => !!base() };
