import { Notches, Label } from './ui';
import { TIER_META, titleCase } from '../../utils/gfgFormat';

/** One tile per topic: solved/total + a five-notch forge meter (Raw ore → Heated → Folded → Tempered → Masterwork). */
export function MasteryMap({ mastery = [] }) {
  if (!mastery.length) return <p style={{ fontSize: 13, color: 'var(--t2)' }}>No topic data yet.</p>;
  return (
    <div role="list" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(148px, 1fr))', gap: 10 }}>
      {mastery.map((m) => {
        const color = (TIER_META[m.tier] || TIER_META.ore).color;
        return (
          <div key={m.tag} role="listitem" style={{ background: 'var(--bg-el)', border: '1px solid var(--b1)', borderRadius: 11, padding: '11px 12px', display: 'flex', flexDirection: 'column', gap: 9 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--t1)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={m.tag}>{titleCase(m.tag)}</span>
              <span style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--t2)', flexShrink: 0 }}>{m.solved}/{m.total}</span>
            </div>
            <Notches value={m.tierIndex} color={color} label={`${m.tag}: ${m.tierLabel}`} />
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, fontSize: 10.5, fontFamily: 'var(--mono)' }}>
              <span style={{ color, fontWeight: 800, letterSpacing: '.04em', textTransform: 'uppercase' }}>{m.tierLabel}</span>
              <span style={{ color: 'var(--t3)' }}>{m.next ? `${m.next.need} to ${m.next.label}` : 'max'}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export const MasteryLegend = () => (
  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 14px', marginTop: 12 }}>
    {[['ore', 'Raw ore'], ['heated', 'Heated'], ['folded', 'Folded'], ['tempered', 'Tempered'], ['masterwork', 'Masterwork']].map(([k, l]) => (
      <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span style={{ width: 8, height: 8, borderRadius: 2, background: TIER_META[k].color }} /><Label style={{ fontSize: 9.5 }}>{l}</Label></span>
    ))}
  </div>
);
