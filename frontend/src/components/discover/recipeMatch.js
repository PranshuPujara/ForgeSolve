export function recipeMatches(recipe, filters) {
  const sameLevel = filters.platform === 'codeforces'
    ? filters.minRating === recipe.vals.minRating && filters.maxRating === recipe.vals.maxRating && !filters.smartMode
    : filters.difficulty === recipe.vals.difficulty;
  return sameLevel && filters.tags.length === recipe.tags.length
    && recipe.tags.every(tag => filters.tags.includes(tag));
}
