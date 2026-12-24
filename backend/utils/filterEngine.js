/**
 * Core filter engine.
 *
 * friendFilterMode:
 *   'none'      - ignore filterSet
 *   'intersect' - problem MUST be in filterSet
 *
 * User handle filtering:
 *   excludeUserSolved - Set of IDs to exclude (Codeforces: keyed by problem.id)
 *   showOnlyUserSolved - Set of IDs to include (Codeforces: keyed by problem.id)
 *   excludeUserSolvedSlugs - Set of titleSlugs to exclude (LeetCode: keyed by problem.titleSlug)
 *   showOnlyUserSolvedSlugs - Set of titleSlugs to include (LeetCode: keyed by problem.titleSlug)
 *
 * Evaluation order:
 *   1. Tags
 *   2. Difficulty / Rating
 *   3. LeetCode user-solved (titleSlug) — if both provided, show-only wins
 *   4. History
 *   5. Friend filter
 *   6. Codeforces exclude user solved (id)
 *   7. Codeforces show only user solved (id)
 */
const filterProblems = ({
  problems = [],
  tags = [],
  tagMatch = 'any',
  acceptanceBand = 'any',
  acceptanceRange = null,
  questionIdRange = null,
  companies = [],
  minRating,
  maxRating,
  difficulty,
  filterSet = new Set(),
  friendFilterMode = 'none',
  history = new Set(),
  excludeUserSolved = new Set(),
  showOnlyUserSolved = new Set(),
  excludeUserSolvedSlugs = new Set(),
  showOnlyUserSolvedSlugs = new Set(),
}) => {
  let filtered = [...problems];

  // 1. Tag OR filter
  if (tags.length > 0) {
    const tagSet = new Set(tags.map(t => t.toLowerCase()));
    filtered = filtered.filter(p => {
      if (!Array.isArray(p.tags)) return false;
      const problemTags = new Set(p.tags.map(t => String(t).toLowerCase()));
      return tagMatch === 'all'
        ? [...tagSet].every(tag => problemTags.has(tag))
        : [...tagSet].some(tag => problemTags.has(tag));
    });
  }

  if (acceptanceBand !== 'any') {
    filtered = filtered.filter(p => {
      const rate = p.accuracy;
      if (typeof rate !== 'number' || !Number.isFinite(rate) || rate < 0 || rate > 100) return false;
      if (acceptanceBand === 'under40') return rate < 40;
      if (acceptanceBand === '40to60') return rate >= 40 && rate < 60;
      if (acceptanceBand === '60plus') return rate >= 60;
      return false;
    });
  }
  if (acceptanceRange && (acceptanceRange.min != null || acceptanceRange.max != null)) {
    filtered = filtered.filter(p => typeof p.accuracy === 'number' && Number.isFinite(p.accuracy) &&
      p.accuracy >= (acceptanceRange.min ?? 0) && p.accuracy <= (acceptanceRange.max ?? 100));
  }
  if (questionIdRange && (questionIdRange.min != null || questionIdRange.max != null)) {
    filtered = filtered.filter(p => {
      const id = String(p.questionId ?? '').trim();
      if (!/^\d+$/.test(id)) return false;
      const number = Number(id);
      return Number.isSafeInteger(number) && number >= (questionIdRange.min ?? 1) &&
        number <= (questionIdRange.max ?? Number.MAX_SAFE_INTEGER);
    });
  }

  // 1b. Company OR filter (GFG) — problem must be tagged with at least ONE selected company
  if (companies.length > 0) {
    const companySet = new Set(companies.map(c => String(c).toLowerCase()));
    filtered = filtered.filter(p =>
      Array.isArray(p.companies) && p.companies.some(c => companySet.has(String(c).toLowerCase()))
    );
  }

  // 2. Difficulty
  if (minRating !== undefined && maxRating !== undefined) {
    // Allow min === max (exact rating)
    filtered = filtered.filter(p =>
      p.rating !== undefined && p.rating >= minRating && p.rating <= maxRating
    );
  } else if (difficulty) {
    filtered = filtered.filter(p =>
      p.difficulty && p.difficulty.toLowerCase() === difficulty.toLowerCase()
    );
  }

  // 3. LeetCode user-solved filtering (keyed by titleSlug)
  // If both are provided, show-only wins
  if (showOnlyUserSolvedSlugs && showOnlyUserSolvedSlugs.size > 0) {
    filtered = filtered.filter(p => p.titleSlug && showOnlyUserSolvedSlugs.has(p.titleSlug));
  } else if (excludeUserSolvedSlugs && excludeUserSolvedSlugs.size > 0) {
    filtered = filtered.filter(p => !p.titleSlug || !excludeUserSolvedSlugs.has(p.titleSlug));
  }

  // 4. Exclude history
  if (history.size > 0) {
    filtered = filtered.filter(p => !history.has(p.id));
  }

  // 5. Friend filter
  if (friendFilterMode === 'intersect' && filterSet.size > 0) {
    filtered = filtered.filter(p => filterSet.has(p.id));
  }

  // 6. Codeforces: exclude user solved
  if (excludeUserSolved.size > 0) {
    filtered = filtered.filter(p => !excludeUserSolved.has(p.id));
  }

  // 7. Codeforces: show only user solved (review mode)
  if (showOnlyUserSolved.size > 0) {
    filtered = filtered.filter(p => showOnlyUserSolved.has(p.id));
  }

  return filtered;
};

module.exports = { filterProblems };
