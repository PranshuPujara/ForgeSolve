export function getFilterDefaults(saved = {}) {
  const hasSavedFilters = Object.keys(saved).length > 0;
  return {
    platform: saved.platform || 'leetcode',
    tags: Array.isArray(saved.tags) ? saved.tags : hasSavedFilters ? [] : ['array', 'math'],
    minRating: saved.minRating || 1000,
    maxRating: saved.maxRating || 1600,
    difficulty: hasSavedFilters ? (saved.difficulty || null) : 'medium',
    filterMode: saved.filterMode || 'none',
    smartMode: saved.smartMode || false,
  };
}
