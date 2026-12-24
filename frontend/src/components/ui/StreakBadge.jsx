import { useEffect, useState } from 'react';
import { Flame } from 'lucide-react';
import { getStreak } from '../../utils/localStorage';
export const StreakBadge = ({ problem }) => {
  const [s, setS] = useState({ count:0, lastDate:null });
  useEffect(() => setS(getStreak()), [problem]);
  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  if (!s.count || (s.lastDate !== today && s.lastDate !== yesterday)) return null;
  const active = s.lastDate === today;
  const description = `${s.count}-day problem discovery streak${active ? '' : ' · find a problem today to keep it going'}`;
  return (
    <div className={`header-streak${active ? ' is-active' : ''}`} title={description} aria-label={description}>
      <Flame size={15} strokeWidth={1.8} aria-hidden="true" />
      <span><strong>{s.count}</strong> <span className="header-streak-label">day{s.count === 1 ? '' : 's'}</span></span>
    </div>
  );
};
