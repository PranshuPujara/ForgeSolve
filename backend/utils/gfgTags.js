/**
 * GeeksforGeeks tag curation.
 *
 * GFG's topic list (118 names, read live 2026-12-04) mixes real topics with language / tutorial noise
 * ("CPP", "python", "Java-Strings", "python-operators", "Practice-Problems"…) and slug-style names
 * ("two-pointer-algorithm", "sliding-window", "union-find"). This turns it into a clean, lowercase tag set
 * that matches ForgeSolve's other platforms (filterEngine compares tags case-insensitively).
 */
'use strict';

/** exact (lowercase) names that are languages, libraries or meta-tags, not problem-solving topics */
const DROP = new Set([
  'cpp', 'java', 'python', 'c#', 'csharp', 'javascript', 'c', 'stl',
  'java-collections', 'java-biginteger', 'java-strings', 'java-class and object', 'java-operators',
  'programming-language', 'operators', 'functions', 'class', 'pointers', 'data type', 'date-time', 'oop',
  'design-pattern', 'quantifiers', 'practice-problems', 'tutorial-problems', 'misc', 'algorithms', 'data structures',
  'machine learning',
]);
/** language-prefixed families: python-loops, cpp-operator, c-operator, Java-…, CPP-Control-Flow … */
const LANG_PREFIX = /^(java|python|cpp|c|csharp|c#|javascript)-/i;

/** readable names for slug-style / duplicate tags (keys lowercase) */
const ALIASES = {
  'two-pointer-algorithm': 'two pointers',
  'sliding-window': 'sliding window',
  'union-find': 'disjoint set',
  'segment-tree': 'segment tree',
  'logical-thinking': 'logical thinking',
  'pattern-printing': 'pattern printing',
  'constructive algo': 'constructive algorithms',
  'inclusion-exclusion': 'inclusion exclusion',
  'hash': 'hashing',
  'mathematics': 'math',
  'bit magic': 'bit manipulation',
};

const MIN_PICKER_COUNT = 3;   // tags with fewer problems are kept on problems but hidden from the tag picker

function isNoise(raw) {
  const k = String(raw || '').trim().toLowerCase();
  if (!k) return true;
  return DROP.has(k) || LANG_PREFIX.test(k);
}

function canon(raw) {
  const k = String(raw || '').trim().toLowerCase();
  if (Object.prototype.hasOwnProperty.call(ALIASES, k)) return ALIASES[k];
  return k.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/** @param {string[]} rawTags @returns {string[]} unique, lowercase, noise-free */
function curateTags(rawTags) {
  if (!Array.isArray(rawTags)) return [];
  const out = new Set();
  for (const t of rawTags) { if (typeof t !== 'string' || isNoise(t)) continue; const c = canon(t); if (c) out.add(c); }
  return [...out];
}

module.exports = { curateTags, isNoise, canon, DROP, ALIASES, MIN_PICKER_COUNT };
