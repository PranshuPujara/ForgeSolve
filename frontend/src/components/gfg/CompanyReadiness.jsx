import { Star, ExternalLink } from 'lucide-react';
import { Ring, Chip } from './ui';
import { LEVEL_META } from '../../utils/gfgFormat';

const LEVELS = ['basic', 'easy', 'medium', 'hard'];

/** Per-company coverage of GFG's tagged problems (difficulty-weighted). `targets` + `onToggleTarget` make rows pin-able. */
export function CompanyReadiness({ readiness = [], targets = [], onToggleTarget, onStartGauntlet }) {
  if (!readiness.length) return <p style={{ fontSize: 13, color: 'var(--t2)' }}>No company data yet.</p>;
  return (
    <div role="list" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {readiness.map((r) => {
        const pinned = targets.some((t) => t.toLowerCase() === String(r.company).toLowerCase());
        const color = r.pct >= 60 ? 'var(--green)' : r.pct >= 25 ? 'var(--primary)' : 'var(--orange)';
        const next = r.nextUp && r.nextUp[0];
        return (
          <div key={r.company} role="listitem" style={{ display: 'flex', gap: 14, alignItems: 'center', background: 'var(--bg-el)', border: `1px solid ${pinned ? 'var(--primary)' : 'var(--b1)'}`, borderRadius: 12, padding: '12px 14px', flexWrap: 'wrap' }}>
            <Ring pct={r.pct} color={color} size={50}>{r.found ? `${r.pct}%` : '—'}</Ring>
            <div style={{ flex: '1 1 190px', minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 15, fontWeight: 800, color: 'var(--t1)' }}>{r.company}</span>
                <span style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--t3)' }}>{r.found ? `${r.solved}/${r.total} solved` : 'no tagged problems'}</span>
              </div>
              {r.found && (
                <div style={{ display: 'flex', gap: 5, marginTop: 7, flexWrap: 'wrap' }}>
                  {LEVELS.filter((l) => r.byDifficulty[l].total > 0).map((l) => (
                    <Chip key={l} color={LEVEL_META[l].color} title={`${LEVEL_META[l].label}: ${r.byDifficulty[l].solved} of ${r.byDifficulty[l].total}`} style={{ fontSize: 10, padding: '2px 7px' }}>{LEVEL_META[l].label[0]} {r.byDifficulty[l].solved}/{r.byDifficulty[l].total}</Chip>
                  ))}
                </div>
              )}
              {next && (
                <a href={next.url} target="_blank" rel="noopener noreferrer" style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 8, fontSize: 12, color: 'var(--t2)', textDecoration: 'none', minWidth: 0 }}>
                  <span style={{ color: 'var(--t3)', whiteSpace: 'nowrap' }}>Next up:</span><span style={{ color: 'var(--t1)', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>{next.name}</span><ExternalLink size={11} style={{ flexShrink: 0 }} />
                </a>
              )}
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              {onStartGauntlet && r.found && <button type="button" onClick={() => onStartGauntlet(r.company)} style={{ fontSize: 12, fontWeight: 700, padding: '7px 12px', borderRadius: 9, border: '1px solid var(--b2)', background: 'var(--bg-card)', color: 'var(--t1)', cursor: 'pointer' }}>Run a loop</button>}
              {onToggleTarget && (
                <button type="button" onClick={() => onToggleTarget(r.company)} aria-pressed={pinned} aria-label={pinned ? `Remove ${r.company} from targets` : `Add ${r.company} to targets`} title={pinned ? 'Target company' : 'Make a target'}
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 34, height: 34, borderRadius: 9, border: `1px solid ${pinned ? 'var(--primary)' : 'var(--b2)'}`, background: pinned ? 'var(--primary-bg)' : 'var(--bg-card)', color: pinned ? 'var(--primary)' : 'var(--t3)', cursor: 'pointer' }}>
                  <Star size={15} strokeWidth={2} fill={pinned ? 'currentColor' : 'none'} />
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
