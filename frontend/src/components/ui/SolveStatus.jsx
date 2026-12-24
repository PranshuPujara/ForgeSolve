import { Check } from 'lucide-react';

const NAMES = { codeforces: 'Codeforces', leetcode: 'LeetCode', gfg: 'GFG' };

export function SolveStatus({ platform, streak }) {
  const name = NAMES[platform] || 'your account';
  return (
    <span className="solve-status">
      <Check size={14} strokeWidth={2.5} aria-hidden="true" />
      <span>Solved on {name}{streak > 0 && <> · {streak}-day streak</>}</span>
    </span>
  );
}
