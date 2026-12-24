/**
 * LeetCode service.
 * Supports self-hosted alfa-leetcode-api upstream, with a direct LeetCode GraphQL
 * fallback and a bundled full-dataset snapshot for maximum resilience.
 *
 * Upstream note:
 * LeetCode upstream GraphQL recentAcSubmissionList caps limit at 100;
 * alfa-leetcode-api honors up to limit=100.
 */

const axios = require('axios');
const fs = require('fs');
const path = require('path');
const cache = require('../utils/cache');
const leetcodeGraphql = require('./leetcodeGraphql');

const PROBLEMS_CACHE_KEY = 'leetcode_problemset';
const USER_CACHE_PREFIX = 'lc:user:';
const STATS_CACHE_PREFIX = 'lc:stats:';
const DAILY_CACHE_KEY = 'lc:daily';
const inFlightDaily = new Map();
const DAILY_QUERY = `
  query questionOfToday {
    activeDailyCodingChallengeQuestion {
      date
      question {
        questionFrontendId title titleSlug difficulty isPaidOnly acRate
        topicTags { name }
      }
    }
  }
`;

// How long to serve the offline snapshot before retrying live sources. Longer than
// the old 30s because requests should not block on a dead upstream every half minute.
const STATIC_FALLBACK_TTL = parseInt(process.env.LEETCODE_FALLBACK_TTL_SECONDS, 10) || 300;
const MIN_COMPLETE_DATASET_SIZE = 500; // safety threshold to ensure complete problemset

// Bundled snapshot of the full problemset (committed to the repo). Used whenever
// every live source is unreachable so discovery never degrades to a tiny list.
const BUNDLED_DATASET_PATH = path.join(__dirname, '..', 'data', 'leetcode-problems.json');
// Last successfully fetched dataset, persisted so a Render restart doesn't have to
// wait on (or fail because of) a cold upstream.
const LAST_GOOD_DATASET_PATH = path.join(__dirname, '..', 'data', 'leetcode-problems.last-good.json');

let inFlightFetchPromise = null;
let catalogSource = 'unknown';
// SingleFlight maps for per-user requests — prevents duplicate upstream calls when
// React strict-mode double-mounts, retries, or multiple tabs request the same user.
// (Solved and stats are kept separate because they hit different upstream endpoints.)
const inFlightUserSolved = new Map(); // username → Promise<Set>
const inFlightUserStats = new Map(); // username → Promise<stats>

// Official 73 LeetCode tags, ordered descending by official question count
// (nonexistent tags, typo duplicates like 'heap (1)', and non-LeetCode categories are removed)
const OFFICIAL_LEETCODE_TAGS = [
  'array',
  'string',
  'hash table',
  'math',
  'dynamic programming',
  'sorting',
  'greedy',
  'binary search',
  'depth-first search',
  'database',
  'bit manipulation',
  'matrix',
  'prefix sum',
  'tree',
  'two pointers',
  'breadth-first search',
  'heap (priority queue)',
  'simulation',
  'counting',
  'graph theory',
  'stack',
  'binary tree',
  'sliding window',
  'enumeration',
  'design',
  'backtracking',
  'number theory',
  'union-find',
  'segment tree',
  'linked list',
  'ordered set',
  'monotonic stack',
  'divide and conquer',
  'combinatorics',
  'trie',
  'queue',
  'bitmask',
  'binary indexed tree',
  'recursion',
  'hash function',
  'geometry',
  'memoization',
  'shortest path',
  'binary search tree',
  'topological sort',
  'string matching',
  'rolling hash',
  'game theory',
  'monotonic queue',
  'interactive',
  'data stream',
  'brainteaser',
  'merge sort',
  'minimax',
  'doubly-linked list',
  'randomized',
  'counting sort',
  'iterator',
  'concurrency',
  'suffix array',
  'quickselect',
  'sweep line',
  'probability and statistics',
  'minimum spanning tree',
  'bucket sort',
  'shell',
  'meet in the middle',
  'reservoir sampling',
  'eulerian circuit',
  'radix sort',
  'strongly connected component',
  'rejection sampling',
  'biconnected component',
];

const TAG_ALIASES = {
  'depth-first search': 'dfs',
  'dfs': 'depth-first search',
  'breadth-first search': 'bfs',
  'bfs': 'breadth-first search',
  'union-find': 'union find',
  'union find': 'union-find',
  'heap (priority queue)': 'heap',
  'heap': 'heap (priority queue)',
  'doubly-linked list': 'doubly linked list',
  'doubly linked list': 'doubly-linked list',
};

// Upstream alfa-leetcode-api base URL.
// Only local dev/test should hit localhost. A deployed instance with NODE_ENV
// unset must still reach the hosted alfa instance instead of trying localhost,
// which was the default that caused every production LeetCode call to fail.
const IS_LOCAL_ENV = process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test';
const DEFAULT_LEETCODE_API_BASE_URL = IS_LOCAL_ENV
  ? 'http://localhost:3001'
  : 'https://alfa-leetcode-api-yrq5.onrender.com';

const getBaseUrl = () =>
  (process.env.LEETCODE_API_BASE_URL || DEFAULT_LEETCODE_API_BASE_URL).replace(/\/+$/, '');
const getCacheTtl = () => parseInt(process.env.LEETCODE_CACHE_TTL_SECONDS, 10) || 3600;
const getUserCacheTtl = () => parseInt(process.env.LEETCODE_USER_CACHE_TTL_SECONDS, 10) || 600;
// Render's free tier spins the upstream down when idle; a cold start can take 15-50s.
// 10s was too aggressive and turned every first request after idle into a 503.
const UPSTREAM_USER_TIMEOUT = parseInt(process.env.LEETCODE_USER_TIMEOUT_MS, 10) || 30000;

function createHttpError(message, status) {
  const err = new Error(message);
  err.status = status;
  return err;
}

// ── Curated static dataset (normalized to canonical shape) ────────
const STATIC_PROBLEMS = [
  // Easy
  { id: 'lc-1', questionId: '1', titleSlug: 'two-sum', name: 'Two Sum', difficulty: 'easy', tags: ['array', 'hash table'], url: 'https://leetcode.com/problems/two-sum/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-3', questionId: '3', titleSlug: 'longest-substring-without-repeating-characters', name: 'Longest Substring Without Repeating Characters', difficulty: 'medium', tags: ['hash table', 'string', 'sliding window'], url: 'https://leetcode.com/problems/longest-substring-without-repeating-characters/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-4', questionId: '4', titleSlug: 'median-of-two-sorted-arrays', name: 'Median of Two Sorted Arrays', difficulty: 'hard', tags: ['array', 'binary search', 'divide and conquer'], url: 'https://leetcode.com/problems/median-of-two-sorted-arrays/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-10', questionId: '10', titleSlug: 'regular-expression-matching', name: 'Regular Expression Matching', difficulty: 'hard', tags: ['string', 'dynamic programming', 'recursion'], url: 'https://leetcode.com/problems/regular-expression-matching/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-11', questionId: '11', titleSlug: 'container-with-most-water', name: 'Container With Most Water', difficulty: 'medium', tags: ['array', 'two pointers', 'greedy'], url: 'https://leetcode.com/problems/container-with-most-water/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-15', questionId: '15', titleSlug: '3sum', name: '3Sum', difficulty: 'medium', tags: ['array', 'two pointers', 'sorting'], url: 'https://leetcode.com/problems/3sum/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-20', questionId: '20', titleSlug: 'valid-parentheses', name: 'Valid Parentheses', difficulty: 'easy', tags: ['string', 'stack'], url: 'https://leetcode.com/problems/valid-parentheses/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-21', questionId: '21', titleSlug: 'merge-two-sorted-lists', name: 'Merge Two Sorted Lists', difficulty: 'easy', tags: ['linked list', 'recursion'], url: 'https://leetcode.com/problems/merge-two-sorted-lists/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-23', questionId: '23', titleSlug: 'merge-k-sorted-lists', name: 'Merge K Sorted Lists', difficulty: 'hard', tags: ['linked list', 'divide and conquer', 'heap'], url: 'https://leetcode.com/problems/merge-k-sorted-lists/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-25', questionId: '25', titleSlug: 'reverse-nodes-in-k-group', name: 'Reverse Nodes in k-Group', difficulty: 'hard', tags: ['linked list', 'recursion'], url: 'https://leetcode.com/problems/reverse-nodes-in-k-group/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-33', questionId: '33', titleSlug: 'search-in-rotated-sorted-array', name: 'Search in Rotated Sorted Array', difficulty: 'medium', tags: ['array', 'binary search'], url: 'https://leetcode.com/problems/search-in-rotated-sorted-array/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-39', questionId: '39', titleSlug: 'combination-sum', name: 'Combination Sum', difficulty: 'medium', tags: ['array', 'backtracking'], url: 'https://leetcode.com/problems/combination-sum/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-42', questionId: '42', titleSlug: 'trapping-rain-water', name: 'Trapping Rain Water', difficulty: 'hard', tags: ['array', 'two pointers', 'dynamic programming', 'stack', 'monotonic stack'], url: 'https://leetcode.com/problems/trapping-rain-water/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-46', questionId: '46', titleSlug: 'permutations', name: 'Permutations', difficulty: 'medium', tags: ['array', 'backtracking'], url: 'https://leetcode.com/problems/permutations/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-49', questionId: '49', titleSlug: 'group-anagrams', name: 'Group Anagrams', difficulty: 'medium', tags: ['array', 'hash table', 'string', 'sorting'], url: 'https://leetcode.com/problems/group-anagrams/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-51', questionId: '51', titleSlug: 'n-queens', name: 'N-Queens', difficulty: 'hard', tags: ['array', 'backtracking'], url: 'https://leetcode.com/problems/n-queens/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-55', questionId: '55', titleSlug: 'jump-game', name: 'Jump Game', difficulty: 'medium', tags: ['array', 'dynamic programming', 'greedy'], url: 'https://leetcode.com/problems/jump-game/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-76', questionId: '76', titleSlug: 'minimum-window-substring', name: 'Minimum Window Substring', difficulty: 'hard', tags: ['hash table', 'string', 'sliding window'], url: 'https://leetcode.com/problems/minimum-window-substring/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-79', questionId: '79', titleSlug: 'word-search', name: 'Word Search', difficulty: 'medium', tags: ['array', 'backtracking', 'matrix', 'dfs'], url: 'https://leetcode.com/problems/word-search/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-84', questionId: '84', titleSlug: 'largest-rectangle-in-histogram', name: 'Largest Rectangle in Histogram', difficulty: 'hard', tags: ['array', 'stack', 'monotonic stack'], url: 'https://leetcode.com/problems/largest-rectangle-in-histogram/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-98', questionId: '98', titleSlug: 'validate-binary-search-tree', name: 'Validate Binary Search Tree', difficulty: 'medium', tags: ['tree', 'dfs', 'binary search tree'], url: 'https://leetcode.com/problems/validate-binary-search-tree/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-102', questionId: '102', titleSlug: 'binary-tree-level-order-traversal', name: 'Binary Tree Level Order Traversal', difficulty: 'medium', tags: ['tree', 'bfs', 'binary tree'], url: 'https://leetcode.com/problems/binary-tree-level-order-traversal/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-104', questionId: '104', titleSlug: 'maximum-depth-of-binary-tree', name: 'Maximum Depth of Binary Tree', difficulty: 'easy', tags: ['tree', 'dfs', 'bfs', 'binary tree'], url: 'https://leetcode.com/problems/maximum-depth-of-binary-tree/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-121', questionId: '121', titleSlug: 'best-time-to-buy-and-sell-stock', name: 'Best Time to Buy and Sell Stock', difficulty: 'easy', tags: ['array', 'dynamic programming', 'greedy'], url: 'https://leetcode.com/problems/best-time-to-buy-and-sell-stock/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-124', questionId: '124', titleSlug: 'binary-tree-maximum-path-sum', name: 'Binary Tree Maximum Path Sum', difficulty: 'hard', tags: ['dynamic programming', 'tree', 'dfs', 'binary tree'], url: 'https://leetcode.com/problems/binary-tree-maximum-path-sum/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-125', questionId: '125', titleSlug: 'valid-palindrome', name: 'Valid Palindrome', difficulty: 'easy', tags: ['two pointers', 'string'], url: 'https://leetcode.com/problems/valid-palindrome/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-127', questionId: '127', titleSlug: 'word-ladder', name: 'Word Ladder', difficulty: 'hard', tags: ['hash table', 'string', 'bfs'], url: 'https://leetcode.com/problems/word-ladder/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-128', questionId: '128', titleSlug: 'longest-consecutive-sequence', name: 'Longest Consecutive Sequence', difficulty: 'medium', tags: ['array', 'hash table', 'union find'], url: 'https://leetcode.com/problems/longest-consecutive-sequence/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-132', questionId: '132', titleSlug: 'palindrome-partitioning-ii', name: 'Palindrome Partitioning II', difficulty: 'hard', tags: ['string', 'dynamic programming'], url: 'https://leetcode.com/problems/palindrome-partitioning-ii/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-133', questionId: '133', titleSlug: 'clone-graph', name: 'Clone Graph', difficulty: 'medium', tags: ['hash table', 'dfs', 'bfs', 'graphs'], url: 'https://leetcode.com/problems/clone-graph/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-153', questionId: '153', titleSlug: 'find-minimum-in-rotated-sorted-array', name: 'Find Minimum in Rotated Sorted Array', difficulty: 'medium', tags: ['array', 'binary search'], url: 'https://leetcode.com/problems/find-minimum-in-rotated-sorted-array/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-167', questionId: '167', titleSlug: 'two-sum-ii-input-array-is-sorted', name: 'Two Sum II', difficulty: 'medium', tags: ['array', 'two pointers', 'binary search'], url: 'https://leetcode.com/problems/two-sum-ii-input-array-is-sorted/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-198', questionId: '198', titleSlug: 'house-robber', name: 'House Robber', difficulty: 'medium', tags: ['array', 'dynamic programming'], url: 'https://leetcode.com/problems/house-robber/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-200', questionId: '200', titleSlug: 'number-of-islands', name: 'Number of Islands', difficulty: 'medium', tags: ['array', 'dfs', 'bfs', 'union find', 'matrix', 'graphs'], url: 'https://leetcode.com/problems/number-of-islands/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-206', questionId: '206', titleSlug: 'reverse-linked-list', name: 'Reverse Linked List', difficulty: 'easy', tags: ['linked list', 'recursion'], url: 'https://leetcode.com/problems/reverse-linked-list/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-207', questionId: '207', titleSlug: 'course-schedule', name: 'Course Schedule', difficulty: 'medium', tags: ['dfs', 'bfs', 'graphs', 'topological sort'], url: 'https://leetcode.com/problems/course-schedule/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-208', questionId: '208', titleSlug: 'implement-trie-prefix-tree', name: 'Implement Trie', difficulty: 'medium', tags: ['hash table', 'string', 'design', 'trie'], url: 'https://leetcode.com/problems/implement-trie-prefix-tree/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-212', questionId: '212', titleSlug: 'word-search-ii', name: 'Word Search II', difficulty: 'hard', tags: ['array', 'backtracking', 'trie', 'matrix'], url: 'https://leetcode.com/problems/word-search-ii/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-213', questionId: '213', titleSlug: 'house-robber-ii', name: 'House Robber II', difficulty: 'medium', tags: ['array', 'dynamic programming'], url: 'https://leetcode.com/problems/house-robber-ii/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-217', questionId: '217', titleSlug: 'contains-duplicate', name: 'Contains Duplicate', difficulty: 'easy', tags: ['array', 'hash table', 'sorting'], url: 'https://leetcode.com/problems/contains-duplicate/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-226', questionId: '226', titleSlug: 'invert-binary-tree', name: 'Invert Binary Tree', difficulty: 'easy', tags: ['tree', 'dfs', 'bfs', 'binary tree'], url: 'https://leetcode.com/problems/invert-binary-tree/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-230', questionId: '230', titleSlug: 'kth-smallest-element-in-a-bst', name: 'Kth Smallest Element in a BST', difficulty: 'medium', tags: ['tree', 'dfs', 'binary search tree'], url: 'https://leetcode.com/problems/kth-smallest-element-in-a-bst/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-235', questionId: '235', titleSlug: 'lowest-common-ancestor-of-a-binary-search-tree', name: 'Lowest Common Ancestor of a BST', difficulty: 'medium', tags: ['tree', 'dfs', 'binary search tree'], url: 'https://leetcode.com/problems/lowest-common-ancestor-of-a-binary-search-tree/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-242', questionId: '242', titleSlug: 'valid-anagram', name: 'Valid Anagram', difficulty: 'easy', tags: ['hash table', 'string', 'sorting'], url: 'https://leetcode.com/problems/valid-anagram/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-295', questionId: '295', titleSlug: 'find-median-from-data-stream', name: 'Find Median from Data Stream', difficulty: 'hard', tags: ['two pointers', 'design', 'sorting', 'heap', 'data stream'], url: 'https://leetcode.com/problems/find-median-from-data-stream/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-297', questionId: '297', titleSlug: 'serialize-and-deserialize-binary-tree', name: 'Serialize and Deserialize Binary Tree', difficulty: 'hard', tags: ['string', 'tree', 'dfs', 'bfs', 'design', 'binary tree'], url: 'https://leetcode.com/problems/serialize-and-deserialize-binary-tree/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-300', questionId: '300', titleSlug: 'longest-increasing-subsequence', name: 'Longest Increasing Subsequence', difficulty: 'medium', tags: ['array', 'binary search', 'dynamic programming'], url: 'https://leetcode.com/problems/longest-increasing-subsequence/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-322', questionId: '322', titleSlug: 'coin-change', name: 'Coin Change', difficulty: 'medium', tags: ['array', 'dynamic programming', 'breadth-first search'], url: 'https://leetcode.com/problems/coin-change/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-417', questionId: '417', titleSlug: 'pacific-atlantic-water-flow', name: 'Pacific Atlantic Water Flow', difficulty: 'medium', tags: ['array', 'dfs', 'bfs', 'matrix', 'graphs'], url: 'https://leetcode.com/problems/pacific-atlantic-water-flow/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-424', questionId: '424', titleSlug: 'longest-repeating-character-replacement', name: 'Longest Repeating Character Replacement', difficulty: 'medium', tags: ['hash table', 'string', 'sliding window'], url: 'https://leetcode.com/problems/longest-repeating-character-replacement/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-572', questionId: '572', titleSlug: 'subtree-of-another-tree', name: 'Subtree of Another Tree', difficulty: 'easy', tags: ['tree', 'dfs', 'binary tree'], url: 'https://leetcode.com/problems/subtree-of-another-tree/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-647', questionId: '647', titleSlug: 'palindromic-substrings', name: 'Palindromic Substrings', difficulty: 'medium', tags: ['string', 'dynamic programming'], url: 'https://leetcode.com/problems/palindromic-substrings/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
  { id: 'lc-704', questionId: '704', titleSlug: 'binary-search', name: 'Binary Search', difficulty: 'easy', tags: ['array', 'binary search'], url: 'https://leetcode.com/problems/binary-search/', platform: 'leetcode', rating: null, solvedCount: 0, isPaidOnly: false },
];

/**
 * Retry helper for page requests.
 */
async function fetchPageWithRetry(baseUrl, skip, limit, retries = 2, signal) {
  const maxRetries = process.env.NODE_ENV === 'test' ? 0 : retries;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await axios.get(`${baseUrl}/problems`, {
        params: { limit, skip },
        timeout: process.env.NODE_ENV === 'test' ? 2000 : 25000,
        signal,
      });
      return res.data || {};
    } catch (err) {
      const aborted = err.name === 'CanceledError' || err.code === 'ERR_CANCELED';
      if (aborted || attempt >= maxRetries) {
        throw new Error(`Failed to fetch page (skip=${skip}, limit=${limit}): ${err.message}`);
      }
      await new Promise(r => setTimeout(r, 1000 * (attempt + 1)));
    }
  }
}

/**
 * Normalize an upstream LeetCode question object into ForgeSolve's canonical format.
 */
function normalizeQuestion(q, { allowPaid = false } = {}) {
  if (!q) return null;
  const isPaidOnly = Boolean(q.paidOnly || q.isPaidOnly);
  if (isPaidOnly && !allowPaid) return null;
  const qId = String(q.questionFrontendId || q.frontendQuestionId || q.questionId || '').trim();
  if (!qId || !q.titleSlug) return null;
  const rawRate = q.acRate ?? q.acceptanceRate;
  const acceptance = typeof rawRate === 'number' ? rawRate
    : typeof rawRate === 'string' && rawRate.trim() ? Number(rawRate.replace(/%$/, '').trim()) : NaN;

  const tagSet = new Set();
  (q.topicTags || []).forEach(t => {
    const raw = (typeof t === 'string' ? t : (t.name || t.slug || '')).trim().toLowerCase();
    if (!raw) return;
    tagSet.add(raw);
    if (TAG_ALIASES[raw]) {
      tagSet.add(TAG_ALIASES[raw]);
    }
  });

  return {
    id: `lc-${qId}`,
    questionId: qId,
    titleSlug: q.titleSlug,
    name: q.title || q.name || q.titleSlug,
    difficulty: (q.difficulty || 'medium').toLowerCase(),
    tags: Array.from(tagSet),
    url: `https://leetcode.com/problems/${q.titleSlug}/`,
    platform: 'leetcode',
    rating: null,
    solvedCount: 0,
    isPaidOnly,
    ...(Number.isFinite(acceptance) && acceptance >= 0 && acceptance <= 100 ? { accuracy: acceptance } : {}),
  };
}

async function getDailyProblem() {
  const date = new Date().toISOString().slice(0, 10);
  const expiresAt = new Date(Date.parse(date) + 86400000).toISOString();
  const cached = cache.get(DAILY_CACHE_KEY);
  if (cached?.date === date) return cached;
  if (inFlightDaily.has(date)) return inFlightDaily.get(date);

  const request = (async () => {
    const sources = [
      async () => {
        const data = await leetcodeGraphql.postQuery(DAILY_QUERY, {}, 6000);
        return data.activeDailyCodingChallengeQuestion;
      },
      async () => {
        const { data } = await axios.get(getBaseUrl() + '/daily/raw', { timeout: 20000 });
        return data?.data?.activeDailyCodingChallengeQuestion ?? data?.activeDailyCodingChallengeQuestion ?? data;
      },
    ];

    for (const source of sources) {
      try {
        const daily = await source();
        const q = daily?.question;
        if (daily?.date !== date || new Date().toISOString().slice(0, 10) !== date) continue;
        if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(q?.titleSlug ?? '')) continue;
        const problem = normalizeQuestion(q, { allowPaid: true });
        if (!problem) continue;
        problem.url += '?envType=daily-question&envId=' + date;
        if (Number.isFinite(q.acRate)) problem.accuracy = q.acRate;

        const result = { problem, date, expiresAt };
        cache.set(DAILY_CACHE_KEY, result, Math.max(1, Math.ceil((Date.parse(expiresAt) - Date.now()) / 1000)));
        return result;
      } catch {
        // Try the other official-daily source; never label a pool pick as official.
      }
    }
    throw createHttpError('LeetCode’s official daily challenge is temporarily unavailable.', 503);
  })();

  inFlightDaily.set(date, request);
  try {
    return await request;
  } finally {
    inFlightDaily.delete(date);
  }
}

/**
 * Deduplicate + deterministically sort normalized problems by questionId.
 */
function dedupeAndSort(problems) {
  const seenIds = new Set();
  const unique = [];
  for (const p of problems) {
    if (!p || seenIds.has(p.id)) continue;
    seenIds.add(p.id);
    unique.push(p);
  }
  unique.sort((a, b) => {
    const numA = parseInt(a.questionId, 10);
    const numB = parseInt(b.questionId, 10);
    if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
    return a.questionId.localeCompare(b.questionId);
  });
  return unique;
}

/**
 * Normalize a raw upstream question list into the canonical dataset.
 */
function normalizeAll(rawQuestions) {
  const normalized = [];
  for (const q of rawQuestions) {
    const n = normalizeQuestion(q);
    if (n) normalized.push(n);
  }
  return dedupeAndSort(normalized);
}

function readDatasetFile(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (!Array.isArray(parsed) || parsed.length < MIN_COMPLETE_DATASET_SIZE) return null;
    return parsed;
  } catch (err) {
    console.warn(`[LC] Failed to read dataset ${path.basename(filePath)}: ${err.message}`);
    return null;
  }
}

/**
 * Full-dataset fallback used when every live source fails: try the last good
 * runtime snapshot first, then the bundled snapshot, then the curated static list.
 */
function getFallbackDataset() {
  const lastGood = readDatasetFile(LAST_GOOD_DATASET_PATH);
  if (lastGood) return lastGood;
  const bundled = readDatasetFile(BUNDLED_DATASET_PATH);
  if (bundled) return bundled;
  return STATIC_PROBLEMS;
}

/**
 * Persist a successful fetch to disk for fast recovery after a restart.
 */
function persistLastGood(problems) {
  try {
    fs.mkdirSync(path.dirname(LAST_GOOD_DATASET_PATH), { recursive: true });
    fs.writeFileSync(LAST_GOOD_DATASET_PATH, JSON.stringify(problems));
  } catch (err) {
    console.warn(`[LC] Failed to persist last-good dataset: ${err.message}`);
  }
}

/**
 * Fetch the raw problemset from alfa-leetcode-api (primary upstream).
 */
async function fetchFromAlfaApi(signal) {
  const baseUrl = getBaseUrl();
  const limit = 100;
  const maxPages = 60; // Safely covers up to 6,000 problems

  const t0 = Date.now();
  console.log(`[LC] Starting problemset fetch from ${baseUrl}/problems (limit=${limit})`);

  // Step 1: Fetch initial page to discover total available questions
  const page0Data = await fetchPageWithRetry(baseUrl, 0, limit, 2, signal);
  const totalQuestions = parseInt(page0Data.totalQuestions, 10) || 0;
  const initialQuestions = page0Data.problemsetQuestionList || [];

  if (!initialQuestions.length && totalQuestions === 0) {
    throw new Error('Upstream LeetCode API returned empty problem list');
  }

  const allRawQuestions = [...initialQuestions];
  let batchesCount = 1;

  // Step 2: Determine remaining pages and fetch with concurrency
  if (totalQuestions > 0) {
    const totalPages = Math.min(Math.ceil(totalQuestions / limit), maxPages);
    const skips = [];
    for (let p = 1; p < totalPages; p++) {
      skips.push(p * limit);
    }

    const concurrency = 4;
    for (let i = 0; i < skips.length; i += concurrency) {
      const batch = skips.slice(i, i + concurrency);
      batchesCount += batch.length;
      const results = await Promise.all(
        batch.map(skip => fetchPageWithRetry(baseUrl, skip, limit, 2, signal))
      );
      for (const res of results) {
        const qList = res.problemsetQuestionList || [];
        if (qList.length > 0) {
          allRawQuestions.push(...qList);
        }
      }
    }
  } else {
    // Fallback if totalQuestions is not provided
    let page = 1;
    while (page < maxPages) {
      batchesCount++;
      const res = await fetchPageWithRetry(baseUrl, page * limit, limit, 2, signal);
      const qList = res.problemsetQuestionList || [];
      if (!qList.length) break;
      allRawQuestions.push(...qList);
      if (qList.length < limit) break;
      page++;
    }
  }

  const durationMs = Date.now() - t0;
  console.log(
    `[LC] alfa-leetcode-api fetch complete: ${allRawQuestions.length} raw questions in ` +
    `${batchesCount} batches in ${durationMs}ms`
  );

  return allRawQuestions;
}

/**
 * Fetch the complete problemset from the live sources, trying the primary
 * alfa-leetcode-api upstream first and falling back to LeetCode GraphQL.
 */
async function fetchFromLiveApi() {
  const t0 = Date.now();
  // Bound each source so a cold/spinning-down upstream can't stall discovery.
  // If alfa takes longer than this, we abort it and try LeetCode GraphQL instead.
  const alfaTimeout = parseInt(process.env.LEETCODE_SOURCE_TIMEOUT_MS, 10) || 20000;
  const graphqlTimeout = parseInt(process.env.LEETCODE_GRAPHQL_SOURCE_TIMEOUT_MS, 10) || 35000;
  const sources = [
    {
      name: 'alfa-leetcode-api',
      timeout: alfaTimeout,
      fetch: (signal) => fetchFromAlfaApi(signal),
    },
    {
      name: 'leetcode-graphql',
      timeout: graphqlTimeout,
      fetch: (signal) => leetcodeGraphql.fetchAllProblems({ concurrency: 4, signal }),
    },
  ];

  const failures = [];
  for (const source of sources) {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, source.timeout);

    try {
      console.log(`[LC] Trying live source: ${source.name} (timeout=${source.timeout}ms)`);
      const rawQuestions = await source.fetch(controller.signal);
      const problems = normalizeAll(rawQuestions);
      if (problems.length >= MIN_COMPLETE_DATASET_SIZE) {
        console.log(
          `[LC] ${source.name} succeeded: ${problems.length} unique free problems in ${Date.now() - t0}ms`
        );
        return problems;
      }
      failures.push(`${source.name}: incomplete dataset (${problems.length})`);
      console.warn(`[LC] ${source.name} returned incomplete dataset (${problems.length})`);
    } catch (err) {
      if (timedOut) {
        failures.push(`${source.name}: timed out after ${source.timeout}ms`);
        console.warn(`[LC] ${source.name} timed out after ${source.timeout}ms`);
      } else {
        failures.push(`${source.name}: ${err.message}`);
        console.warn(`[LC] ${source.name} failed: ${err.message}`);
      }
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error(`All live LeetCode sources failed → ${failures.join(' | ')}`);
}

/**
 * Get all LeetCode problems with SingleFlight request deduplication,
 * safe fallback, and cache protection.
 */
const getAllProblems = async () => {
  const cached = cache.get(PROBLEMS_CACHE_KEY);
  if (cached && Array.isArray(cached) && cached.length >= MIN_COMPLETE_DATASET_SIZE) {
    return cached;
  }

  if (process.env.LEETCODE_USE_STATIC === 'true') {
    const staticDataset = getFallbackDataset();
    console.log(`[LC] LEETCODE_USE_STATIC is set to true; using static dataset (${staticDataset.length} problems)`);
    cache.set(PROBLEMS_CACHE_KEY, staticDataset, getCacheTtl());
    catalogSource = 'static';
    return staticDataset;
  }

  // SingleFlight: deduplicate concurrent in-flight fetches
  if (inFlightFetchPromise) {
    return inFlightFetchPromise;
  }

  inFlightFetchPromise = (async () => {
    try {
      const problems = await fetchFromLiveApi();
      if (!problems || problems.length < MIN_COMPLETE_DATASET_SIZE) {
        throw new Error(
          `Incomplete dataset from upstream: fetched ${problems ? problems.length : 0} problems (expected >= ${MIN_COMPLETE_DATASET_SIZE})`
        );
      }

      cache.set(PROBLEMS_CACHE_KEY, problems, getCacheTtl());
      catalogSource = 'live';
      persistLastGood(problems);
      console.log(`[LC] Cached ${problems.length} free problems for ${getCacheTtl()}s`);
      return problems;
    } catch (err) {
      console.warn(`[LC] Live API fetch failed: ${err.message}`);

      // If we already have a previous valid complete dataset, NEVER overwrite it with static
      const existing = cache.get(PROBLEMS_CACHE_KEY);
      if (existing && Array.isArray(existing) && existing.length >= MIN_COMPLETE_DATASET_SIZE) {
        console.log(`[LC] Preserving existing cached dataset (${existing.length} problems)`);
        return existing;
      }

      // No previous valid cache exists: use the last-good/bundled full snapshot.
      // Only fall back to the tiny curated list if no snapshot is available.
      const fallback = getFallbackDataset();
      catalogSource = 'fallback';
      console.log(
        `[LC] Falling back to ${fallback === STATIC_PROBLEMS ? 'curated static' : 'snapshot'} dataset ` +
        `(${fallback.length} problems, TTL=${STATIC_FALLBACK_TTL}s)`
      );
      cache.set(PROBLEMS_CACHE_KEY, fallback, STATIC_FALLBACK_TTL);
      return fallback;
    } finally {
      inFlightFetchPromise = null;
    }
  })();

  return inFlightFetchPromise;
};

/**
 * Force refresh the problems cache.
 */
const refreshProblems = async () => {
  cache.del(PROBLEMS_CACHE_KEY);
  return getAllProblems();
};

/**
 * Get all valid LeetCode tags, sorted descending by the number of matching questions in the pool.
 * Only includes official LeetCode tags with >= 1 problem, removing nonexistent or non-LeetCode tags.
 */
const getAllTags = async () => {
  const problems = await getAllProblems();
  const allowedTagSet = new Set(OFFICIAL_LEETCODE_TAGS);

  if (!problems || problems.length < 500) {
    // Return official tags in canonical LeetCode question-count order
    return [...OFFICIAL_LEETCODE_TAGS];
  }

  // Count occurrences of each valid tag across the problem pool
  const tagCounts = new Map();
  OFFICIAL_LEETCODE_TAGS.forEach(t => tagCounts.set(t, 0));

  problems.forEach(p => {
    (p.tags || []).forEach(t => {
      const lower = t.toLowerCase();
      if (allowedTagSet.has(lower)) {
        tagCounts.set(lower, (tagCounts.get(lower) || 0) + 1);
      }
    });
  });

  // Keep only official tags that actually have matching problems, sorted descending by question count
  return OFFICIAL_LEETCODE_TAGS
    .filter(tag => (tagCounts.get(tag) || 0) > 0)
    .sort((a, b) => {
      const diff = (tagCounts.get(b) || 0) - (tagCounts.get(a) || 0);
      if (diff !== 0) return diff;
      return a.localeCompare(b);
    });
};

/**
 * Get the set of accepted titleSlugs for a given LeetCode username.
 */
const getUserSolvedSlugs = async (username) => {
  if (!username || !/^[A-Za-z0-9_-]{1,40}$/.test(username)) {
    throw createHttpError('Invalid LeetCode username', 400);
  }

  if (process.env.LEETCODE_USE_STATIC === 'true') {
    throw createHttpError('LeetCode user features unavailable in static mode', 503);
  }

  const cacheKey = `${USER_CACHE_PREFIX}${username}`;
  const cached = cache.get(cacheKey);
  if (cached) return cached;

  // SingleFlight: deduplicate concurrent requests for the same user.
  if (inFlightUserSolved.has(username)) {
    return inFlightUserSolved.get(username);
  }

  const promise = (async () => {
    try {
      const res = await axios.get(`${getBaseUrl()}/${encodeURIComponent(username)}/acSubmission`, {
        params: { limit: 100 },
        timeout: UPSTREAM_USER_TIMEOUT,
      });

      if (res.data?.errors || res.data?.error) {
        throw createHttpError(`LeetCode user "${username}" not found`, 404);
      }

      const submissions = res.data?.submission || [];
      const solvedSet = new Set(submissions.map(s => s.titleSlug).filter(Boolean));

      cache.set(cacheKey, solvedSet, getUserCacheTtl());
      console.log(`[LC] Cached solved slugs for "${username}": ${solvedSet.size} problems`);
      return solvedSet;
    } catch (err) {
      if (err.status) throw err;
      if (err.response?.status === 404 || err.response?.data?.errors) {
        throw createHttpError(`LeetCode user "${username}" not found`, 404);
      }
      console.warn(`[LC] getUserSolvedSlugs failed for "${username}": ${err.message}`);
      throw createHttpError(`LeetCode upstream service unavailable: ${err.message}`, 503);
    } finally {
      inFlightUserSolved.delete(username);
    }
  })();

  inFlightUserSolved.set(username, promise);
  return promise;
};

/**
 * Get rich profile stats conforming to the Codeforces profile format.
 */
const getUserStats = async (username) => {
  if (!username || !/^[A-Za-z0-9_-]{1,40}$/.test(username)) {
    throw createHttpError('Invalid LeetCode username', 400);
  }

  if (process.env.LEETCODE_USE_STATIC === 'true') {
    throw createHttpError('LeetCode user features unavailable in static mode', 503);
  }

  const cacheKey = `${STATS_CACHE_PREFIX}${username}`;
  const cached = cache.get(cacheKey);
  if (cached) return cached;

  // SingleFlight: deduplicate concurrent requests for same user stats.
  if (inFlightUserStats.has(username)) {
    return inFlightUserStats.get(username);
  }

  const promise = (async () => {
    try {
      const url = getBaseUrl();
      const [profileRes, solvedRes, calRes, acRes, problems] = await Promise.all([
        axios.get(`${url}/${encodeURIComponent(username)}`, { timeout: UPSTREAM_USER_TIMEOUT }).catch(e => e),
        axios.get(`${url}/${encodeURIComponent(username)}/solved`, { timeout: UPSTREAM_USER_TIMEOUT }).catch(e => e),
        axios.get(`${url}/${encodeURIComponent(username)}/calendar`, { timeout: UPSTREAM_USER_TIMEOUT }).catch(e => e),
        axios.get(`${url}/${encodeURIComponent(username)}/acSubmission?limit=100`, { timeout: UPSTREAM_USER_TIMEOUT }).catch(e => e),
        getAllProblems(),
      ]);

      if (profileRes instanceof Error) {
        if (profileRes.response?.status === 404 || profileRes.response?.data?.errors) {
          throw createHttpError(`LeetCode user "${username}" not found`, 404);
        }
        throw createHttpError(`LeetCode upstream service unavailable: ${profileRes.message}`, 503);
      }

      const profileData = profileRes.data || {};
      if (profileData.errors || profileData.error) {
        throw createHttpError(`LeetCode user "${username}" not found`, 404);
      }

      const solvedData = !(solvedRes instanceof Error) ? (solvedRes.data || {}) : {};
      const calData = !(calRes instanceof Error) ? (calRes.data || {}) : {};
      const acData = !(acRes instanceof Error) ? (acRes.data || {}) : {};

      // Build problem map to compute topTags from recent ACs
      const problemMap = new Map();
      problems.forEach(p => { if (p.titleSlug) problemMap.set(p.titleSlug, p); });

      const tagCount = {};
      const recentSubmissions = acData.submission || [];
      recentSubmissions.forEach(s => {
        if (s.titleSlug && problemMap.has(s.titleSlug)) {
          const p = problemMap.get(s.titleSlug);
          (p.tags || []).forEach(t => {
            tagCount[t] = (tagCount[t] || 0) + 1;
          });
        }
      });

      const topTags = Object.entries(tagCount)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([tag, count]) => ({ tag, count }));

      // Parse calendar for monthly activity and streaks
      const monthlyCounts = {};
      if (calData.submissionCalendar) {
        try {
          const parsed = typeof calData.submissionCalendar === 'string'
            ? JSON.parse(calData.submissionCalendar)
            : calData.submissionCalendar;
          Object.entries(parsed).forEach(([epochSec, count]) => {
            const d = new Date(parseInt(epochSec, 10) * 1000);
            const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
            monthlyCounts[ym] = (monthlyCounts[ym] || 0) + (count || 0);
          });
        } catch {
          // ignore parse errors
        }
      }

      const now = new Date();
      const monthlyActivity = [];
      for (let i = 11; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        monthlyActivity.push({ month: k, count: monthlyCounts[k] || 0 });
      }

      const ranking = profileData.ranking ? parseInt(profileData.ranking, 10) : null;
      const solvedCount = solvedData.solvedProblem || profileData.solvedProblem || 0;
      const easySolved = solvedData.easySolved || 0;
      const mediumSolved = solvedData.mediumSolved || 0;
      const hardSolved = solvedData.hardSolved || 0;
      const totalSubmissions = profileData.totalSubmissions || (solvedCount > 0 ? solvedCount : 0);
      const acRate = profileData.acRate !== undefined
        ? Math.round(profileData.acRate)
        : (totalSubmissions > 0 ? Math.round((solvedCount / totalSubmissions) * 100) : 0);

      const currentStreak = calData.streak || 0;
      const maxStreak = calData.totalActiveDays || currentStreak || 0;

      const stats = {
        platform: 'leetcode',
        handle: username,
        rating: ranking || null,
        rank: ranking ? `Rank #${ranking}` : 'Unranked',
        avatar: profileData.avatar || null,
        country: profileData.country || null,
        solvedCount,
        easySolved,
        mediumSolved,
        hardSolved,
        attemptedCount: 0,
        totalSubmissions,
        acRate,
        currentStreak,
        maxStreak,
        topTags,
        monthlyActivity,
        ratingDist: [],
      };

      cache.set(cacheKey, stats, getUserCacheTtl());
      console.log(`[LC] Cached stats for "${username}"`);
      return stats;
    } finally {
      inFlightUserStats.delete(username);
    }
  })();

  inFlightUserStats.set(username, promise);
  return promise;
};

module.exports = {
  getAllProblems,
  getDailyProblem,
  refreshProblems,
  getAllTags,
  getUserSolvedSlugs,
  getUserStats,
  getBaseUrl,
  fetchFromLiveApi,
  normalizeQuestion,
  normalizeAll,
  dedupeAndSort,
  STATIC_PROBLEMS,
  OFFICIAL_LEETCODE_TAGS,
  BUNDLED_DATASET_PATH,
  getSearchSeed: getFallbackDataset,
  getCatalogSource: () => catalogSource,
};
