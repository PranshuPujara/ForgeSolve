'use strict';

const fs = require('fs/promises');
const path = require('path');
const { buildSearchIndex, findProblem, searchIndex } = require('./problemLookup');

const DEFAULT_REFRESH_MS = 60 * 60 * 1000;
const PREVIOUS_TTL_MS = 5 * 60 * 1000;

// Keep one immutable catalog for both suggestions and exact resolution.
function createSearchCatalog({ platform, loadSeed, loadLatest, refreshMs = DEFAULT_REFRESH_MS, now = Date.now, schedule = true, persist }) {
  let current = null;
  let previous = null;
  let seedPromise = null;
  let refreshPromise = null;
  let timer = null;
  let closed = false;

  function install(problems, source, partial) {
    if (!Array.isArray(problems) || !problems.length) return false;
    const usable = problems.filter(p => p && typeof p.id === 'string' && typeof p.name === 'string' && typeof p.url === 'string');
    if (!usable.length || usable.length !== problems.length) return false;
    if (current) previous = { ...current, expires: now() + PREVIOUS_TTL_MS };
    current = { problems: usable, index: buildSearchIndex(usable), source, partial: !!partial };
    return true;
  }

  async function refresh() {
    if (refreshPromise) return refreshPromise;
    refreshPromise = (async () => {
      let delay = Math.min(refreshMs, 120000);
      try {
        const latest = await loadLatest();
        if (latest?.authoritative && !latest.partial) delay = refreshMs;
        // An upstream fallback or partial response must not replace a complete catalog.
        if (!latest?.problems?.length || (current && !current.partial && (latest.partial || !latest.authoritative))) return;
        if (install(latest.problems, latest.source, latest.partial) && latest.authoritative && !latest.partial && persist) {
          try { await persist(latest.problems); } catch (err) { console.warn(`[search:${platform}] Could not persist catalog: ${err.message}`); }
        }
      } catch (err) {
        console.warn(`[search:${platform}] Refresh failed; retaining catalog: ${err.message}`);
      } finally {
        if (schedule && !closed) {
          clearTimeout(timer);
          timer = setTimeout(() => { void refresh(); }, delay);
          timer.unref?.();
        }
      }
    })().finally(() => { refreshPromise = null; });
    return refreshPromise;
  }

  async function ready() {
    if (!seedPromise) {
      seedPromise = (async () => {
        try {
          const seed = await loadSeed();
          if (seed) install(seed.problems, seed.source, seed.partial);
        } catch (err) {
          console.warn(`[search:${platform}] Local catalog unavailable: ${err.message}`);
        }
        void refresh();
      })();
    }
    await seedPromise;
    if (!current && refreshPromise) await refreshPromise;
    if (!current) throw Object.assign(new Error('The problem catalog is temporarily unavailable.'), { status: 503 });
    return current;
  }

  return {
    async suggest(query) {
      const catalog = await ready();
      return { problems: searchIndex(catalog.index, query), partial: catalog.partial, refreshing: !!refreshPromise };
    },
    async find(id) {
      let catalog = await ready();
      let problem = findProblem(catalog.problems, platform, id);
      if (!problem && previous && previous.expires > now()) problem = findProblem(previous.problems, platform, id);
      if (!problem && refreshPromise) {
        await refreshPromise;
        catalog = current;
        problem = findProblem(catalog.problems, platform, id);
      }
      if (!problem && catalog.partial) {
        throw Object.assign(new Error('The available problem catalog is incomplete. Please try again shortly.'), { status: 503 });
      }
      return problem || null;
    },
    refresh,
    close() { closed = true; if (timer) clearTimeout(timer); },
  };
}

const gfgSnapshot = path.join(__dirname, '..', 'data', 'gfg-search.last-good.json');
const leetcode = require('./leetcodeService');
const gfg = require('./gfgService');

const catalogs = {
  leetcode: createSearchCatalog({
    platform: 'leetcode',
    loadSeed: () => {
      const problems = leetcode.getSearchSeed();
      return { problems, source: 'snapshot', partial: problems.length < 500 };
    },
    loadLatest: async () => {
      const problems = await leetcode.getAllProblems();
      const source = leetcode.getCatalogSource();
      return { problems, source, authoritative: source === 'live' || source === 'static', partial: false };
    },
  }),
  gfg: createSearchCatalog({
    platform: 'gfg',
    loadSeed: async () => {
      try {
        const problems = JSON.parse(await fs.readFile(gfgSnapshot, 'utf8'));
        if (Array.isArray(problems) && problems.length >= 100) return { problems, source: 'snapshot', partial: false };
      } catch { /* Use the bundled fallback when no valid snapshot exists. */ }
      return { problems: await gfg.getSearchSeed(), source: 'static', partial: true };
    },
    loadLatest: async () => {
      const problems = await gfg.getAllProblems();
      const source = gfg.status().mode;
      return { problems, source, authoritative: source === 'live', partial: source !== 'live' };
    },
    persist: async problems => {
      await fs.mkdir(path.dirname(gfgSnapshot), { recursive: true });
      const temporary = `${gfgSnapshot}.${process.pid}.tmp`;
      await fs.writeFile(temporary, JSON.stringify(problems));
      await fs.rename(temporary, gfgSnapshot);
    },
  }),
};

module.exports = { createSearchCatalog, catalogs };
