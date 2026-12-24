function findProblem(problems, platform, rawId) {
  const id = rawId.trim().toLowerCase();
  if (platform === 'codeforces') {
    const match = id.match(/^(\d+)[-\s]*([a-z]\d*)$/i);
    if (!match) return null;
    const canonical = `${match[1]}-${match[2]}`;
    return problems.find(p => String(p.id).toLowerCase() === canonical) || null;
  }
  if (platform === 'leetcode') {
    const bareId = id.replace(/^lc-/, '');
    return problems.find(p => String(p.id).toLowerCase() === id ||
      String(p.questionId).toLowerCase() === bareId || p.titleSlug?.toLowerCase() === id) || null;
  }
  if (platform === 'gfg') {
    const slug = id.replace(/^gfg-/, '');
    return problems.find(p => String(p.id).toLowerCase() === id ||
      p.titleSlug?.toLowerCase() === slug || (p.gfgId != null && String(p.gfgId) === id)) || null;
  }
  return null;
}

const normalize = value => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function editDistance(a, b) {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(current[j - 1] + 1, previous[j] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    previous = current;
  }
  return previous[b.length];
}

function buildSearchIndex(problems) {
  return problems.map(problem => ({
    problem,
    title: normalize(problem.name || problem.titleSlug),
    slug: normalize(problem.titleSlug),
    id: String(problem.questionId || problem.gfgId || ''),
  }));
}

function searchIndex(index, query, limit = 6) {
  const term = normalize(query);
  if (term.length < 2 || term.length > 80) return [];
  const words = term.split(' ');
  return index.map(({ problem, title, slug, id }) => {
    let score = Infinity;
    if (title === term || slug === term || id === term) score = 0;
    else if (title.startsWith(term) || (slug && slug.startsWith(term))) score = 1;
    else if (title.includes(term) || (slug && slug.includes(term)) || (id && id.startsWith(term))) score = 2;
    else {
      const titleWords = title.split(' ');
      let penalty = 0;
      for (const word of words) {
        if (titleWords.some(candidate => candidate.startsWith(word))) continue;
        if (word.length < 4 || !titleWords.some(candidate => {
          const length = Math.min(candidate.length, word.length);
          const distance = Math.min(editDistance(word, candidate.slice(0, length)), editDistance(word, candidate));
          return distance <= (word.length >= 7 ? 2 : 1);
        })) { penalty = Infinity; break; }
        penalty++;
      }
      if (Number.isFinite(penalty)) score = 3 + penalty;
    }
    return { problem, score };
  }).filter(item => Number.isFinite(item.score))
    .sort((a, b) => a.score - b.score ||
      (a.problem.name || '').length - (b.problem.name || '').length ||
      (a.problem.name || '').localeCompare(b.problem.name || ''))
    .slice(0, limit).map(item => item.problem);
}

function suggestProblems(problems, query, limit = 6) {
  return searchIndex(buildSearchIndex(problems), query, limit);
}

module.exports = { findProblem, suggestProblems, buildSearchIndex, searchIndex };
