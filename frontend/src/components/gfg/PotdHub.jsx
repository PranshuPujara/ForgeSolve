import { Flame, ExternalLink, Hammer, Check, AlertTriangle, RefreshCw, Clock } from 'lucide-react';
import { Card, Label, Chip, DiffBadge, Btn, Note, SkeletonBlock, GFG } from './ui';
import { clock, humanLeft, compact, pct1 } from '../../utils/gfgFormat';

/**
 * Shared daily problem card. Only GFG supplies daily streak stats.
 */
export function PotdHub({ platform = 'gfg', potd, handle, onForge, style }) {
  const { data, loading, error, secondsLeft, reload } = potd;
  const isLC = platform === 'leetcode';
  const label = isLC ? 'LeetCode' : 'GFG';
  const accent = isLC ? 'var(--orange)' : GFG;

  if (loading && !data) {
    return (
      <Card style={{ padding: 20, ...style }} aria-busy="true" aria-label="Loading today’s problem">
        <SkeletonBlock h={11} w={150} /><SkeletonBlock h={24} w="62%" style={{ marginTop: 14 }} /><SkeletonBlock h={18} w="40%" style={{ marginTop: 12 }} /><SkeletonBlock h={38} w={150} style={{ marginTop: 18 }} />
      </Card>
    );
  }
  if (error || !data) {
    return (
      <Card style={{ padding: 18, ...style }}>
        <Note icon={AlertTriangle} tone="var(--orange)">Today’s {label} problem couldn’t be loaded. {!isLC && error}</Note>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 12 }}>
          <Btn icon={RefreshCw} onClick={reload}>Try again</Btn>
          {isLC && <Btn as="a" icon={ExternalLink} href="https://leetcode.com/problemset/" target="_blank" rel="noopener noreferrer">Open LeetCode</Btn>}
        </div>
      </Card>
    );
  }

  const p = data.problem;
  const left = secondsLeft;
  const urgent = left != null && left < 3600;
  const streak = data.streak;
  const solved = data.solved === true;
  const dateLabel = data.date ? new Date(`${data.date}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }) : '';

  return (
    <Card accent={solved ? 'var(--green)' : undefined} style={{ ...style }} className="anim-up">
      <div style={{ height: 3, background: `linear-gradient(90deg, ${accent}, transparent)` }} />
      <div style={{ padding: '18px 20px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Flame size={14} strokeWidth={2} color={accent} />
            <Label color={accent}>Today’s forge · {label} problem of the day</Label>
            {dateLabel && <span style={{ fontSize: 11, color: 'var(--t3)', fontFamily: 'var(--mono)' }}>{dateLabel}</span>}
          </div>
          {left != null && (
            <div title="Time left for today’s problem" style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontFamily: 'var(--mono)', fontWeight: 800, fontSize: 15, color: urgent ? 'var(--orange)' : 'var(--t1)' }}>
              <Clock size={14} strokeWidth={2.2} color={urgent ? 'var(--orange)' : 'var(--t3)'} />
              <time aria-label={`${humanLeft(left)} left`}>{clock(left)}</time>
              <span style={{ fontSize: 10, color: 'var(--t3)', fontWeight: 600, letterSpacing: '.08em' }}>LEFT</span>
            </div>
          )}
        </div>

        <div>
          <h2 style={{ fontSize: 22, fontWeight: 800, letterSpacing: '-.02em', lineHeight: 1.2, color: 'var(--t1)', wordBreak: 'break-word' }}>{p.name}</h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10, alignItems: 'center' }}>
            <DiffBadge level={p.difficulty} />
            {(p.tags || []).slice(0, 4).map((t) => <Chip key={t}>{t}</Chip>)}
            {(p.companies || []).slice(0, 3).map((c) => <Chip key={c} color="var(--blue)" title="Asked at">{c}</Chip>)}
            {p.accuracy != null && <span style={{ fontSize: 11, color: 'var(--t3)', fontFamily: 'var(--mono)', marginLeft: 4 }}>{pct1(p.accuracy)} accepted{p.submissions != null ? ` · ${compact(p.submissions)} submissions` : ''}</span>}
          </div>
        </div>

        {data.fallback && <Note icon={AlertTriangle} tone="var(--orange)">GeeksforGeeks’ live problem couldn’t be reached, so this is a stand-in pick — it may not match today’s official POTD.</Note>}

        {solved && <Note icon={Check} tone="var(--green)"><b>Solved.</b> {streak && streak.current > 0 ? `You’re on a ${streak.current}-day streak (best ${streak.longest}).` : 'Nice work.'}</Note>}
        {!handle && <Note tone="var(--t2)">Connect your {label} handle (Profile) to see whether you’ve solved today’s problem{!isLC && ' and your streak'}.</Note>}

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <Btn variant="primary" icon={Hammer} style={isLC ? { background: accent, borderColor: accent } : undefined} onClick={() => onForge?.(p)}>{solved ? 'Forge it again' : 'Forge it'}</Btn>
          <Btn as="a" icon={ExternalLink} href={p.url} target="_blank" rel="noopener noreferrer">Open on {label}</Btn>
          {handle && streak && streak.current > 0 && !solved && (
            <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center', fontSize: 12, color: 'var(--t2)', fontFamily: 'var(--mono)' }}><Flame size={13} color={GFG} />{streak.current}-day streak · best {streak.longest}</span>
          )}
        </div>
      </div>
    </Card>
  );
}
