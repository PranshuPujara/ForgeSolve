import { useState } from 'react';
import { ChartNoAxesColumn, Tags } from 'lucide-react';
import { ProfileSection } from './ProfileSection';

const monthLabel = new Intl.DateTimeFormat('en', { month: 'short', year: 'numeric', timeZone: 'UTC' });

function Activity({ months, unit }) {
  const [selected, setSelected] = useState(null);
  const peak = Math.max(0, ...months.map(m => m.count));
  if (!peak) return <p>No monthly activity reported.</p>;
  const current = months.find(m => m.month === selected) || months[months.length - 1];
  const label = m => monthLabel.format(new Date(m.month + '-01T00:00Z'));
  return (
    <figure className="profile-activity">
      <figcaption>
        <strong>Monthly {unit}</strong>
        <span aria-live="polite">{label(current)} · {current.count.toLocaleString()}</span>
      </figcaption>
      <div>
        {months.map(m => (
          <button key={m.month} type="button" aria-pressed={m === current}
            aria-label={label(m) + ': ' + m.count + ' ' + unit}
            onClick={() => setSelected(m.month)} onFocus={() => setSelected(m.month)}>
            <span><i style={{ height: (m.count / peak * 100) + '%' }} /></span>
            {label(m)[0]}
          </button>
        ))}
      </div>
    </figure>
  );
}

function Breakdown({ title, icon, rows }) {
  if (!rows.length) return null;
  const peak = rows.reduce((best, row) => row.count > best.count ? row : best);
  const preview = peak.count ? `${peak.tag} · ${peak.count.toLocaleString()}` : 'No solves yet';
  return (
    <ProfileSection title={title} icon={icon} preview={preview}>
      <div className="profile-breakdown">
        {rows.map(({ tag, count }) => (
          <div key={tag}>
            <span>{tag}</span>
            <span><i style={{ width: (count / Math.max(1, peak.count) * 100) + '%' }} /></span>
            {count.toLocaleString()}
          </div>
        ))}
      </div>
    </ProfileSection>
  );
}

export function ProfileStats({ stats, loading, platform }) {
  if (loading) return <p role="status">Loading profile stats...</p>;
  if (!stats) return <p role="status">Stats are unavailable. Refresh stats to try again.</p>;
  const lc = platform === 'leetcode';
  const metadata = [
    stats.rank, !lc && stats.rating && 'Rating ' + stats.rating,
    !lc && stats.maxRating && 'Peak ' + stats.maxRating,
    stats.country, stats.registeredAt && 'Since ' + stats.registeredAt,
  ].filter(Boolean);
  const metrics = [
    ['Solved', stats.solvedCount],
    ['Acceptance', stats.acRate, '%'],
    ['Streak', stats.currentStreak, 'd'],
    [lc ? 'Active days' : 'Best streak', stats.maxStreak, lc ? '' : 'd'],
  ];
  return (
    <>
      {metadata.length > 0 && <p>{metadata.join(' · ')}</p>}
      <dl className="profile-metrics">
        {metrics.map(([name, value, suffix]) => (
          <div key={name}><dt>{name}</dt><dd>{value == null ? '-' : value.toLocaleString()}{value != null && suffix}</dd></div>
        ))}
      </dl>
      <p>{stats.totalSubmissions?.toLocaleString()} submissions
        {!lc && stats.attemptedCount != null && ' · ' + stats.attemptedCount.toLocaleString() + ' attempted'}
      </p>
      <Activity months={stats.monthlyActivity || []} unit={lc ? 'submissions' : 'solves'} />
      <div className="profile-sections">
        <Breakdown icon={ChartNoAxesColumn} title={lc ? 'Difficulty' : 'Rating ranges'} rows={lc
          ? ['Easy', 'Medium', 'Hard'].map(tag => ({ tag, count: stats[tag.toLowerCase() + 'Solved'] || 0 }))
          : (stats.ratingDist || []).map(({ rating, count }) => ({ tag: rating + '-' + (rating + 199), count }))} />
        <Breakdown icon={Tags} title={lc ? 'Recent topics' : 'Top topics'} rows={stats.topTags || []} />
      </div>
    </>
  );
}
