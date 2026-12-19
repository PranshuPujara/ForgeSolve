import { useState } from 'react';
import { RefreshCw, AlertTriangle, ExternalLink, Hammer } from 'lucide-react';
import { Card, Label, Note, Btn, SkeletonBlock, DiffBadge } from './ui';
import { MasteryMap, MasteryLegend } from './MasteryMap';
import { CompanyReadiness } from './CompanyReadiness';

const TABS = [['mastery', 'Mastery'], ['companies', 'Companies'], ['next', 'Next up']];

/** Profile-page panel. Pass useGfgInsights() output as `insights`; `targets`/`onToggleTarget` are the user's pinned companies. */
export function GfgInsightsPanel({ insights, targets = [], onToggleTarget, onStartGauntlet, onForge, style }) {
  const [tab, setTab] = useState('mastery');
  const { data, loading, error, reload } = insights;

  return (
    <Card style={style}>
      <div style={{ padding: '14px 16px 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <Label>GFG forge report</Label>
        <button type="button" onClick={reload} disabled={loading} aria-label="Refresh report" style={{ background: 'none', border: 0, color: 'var(--t3)', cursor: 'pointer', display: 'flex', padding: 6 }}>
          <RefreshCw size={14} className={loading ? "anim-spin" : undefined} />
        </button>
      </div>

      <div role="tablist" aria-label="Report sections" style={{ display: 'flex', gap: 4, padding: '10px 12px 0', borderBottom: '1px solid var(--b1)' }}>
        {TABS.map(([id, label]) => (
          <button key={id} role="tab" type="button" aria-selected={tab === id} onClick={() => setTab(id)}
            style={{ padding: '9px 14px', background: 'none', border: 0, borderBottom: `2px solid ${tab === id ? 'var(--green)' : 'transparent'}`, color: tab === id ? 'var(--t1)' : 'var(--t3)', fontSize: 13, fontWeight: 700, cursor: 'pointer', marginBottom: -1 }}>{label}</button>
        ))}
      </div>

      <div style={{ padding: 16 }} role="tabpanel">
        {loading && !data && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(148px,1fr))', gap: 10 }} aria-busy="true">{Array.from({ length: 6 }, (_, i) => <SkeletonBlock key={i} h={74} style={{ borderRadius: 11 }} />)}</div>}
        {error && !data && <Note icon={AlertTriangle} tone="var(--orange)">{error}</Note>}
        {data && (
          <>
            {data.listComplete === false && (
              <Note icon={AlertTriangle} tone="var(--orange)" style={{ marginBottom: 14 }}>
                GFG exposes {data.solvedCount} of your {data.profileSolved} solved problems, so mastery and readiness can read low. Problems you’ve solved but we can’t see will still show as “next up”.
              </Note>
            )}
            {tab === 'mastery' && <><MasteryMap mastery={data.mastery} /><MasteryLegend /></>}
            {tab === 'companies' && <CompanyReadiness readiness={data.readiness} targets={targets} onToggleTarget={onToggleTarget} onStartGauntlet={onStartGauntlet} />}
            {tab === 'next' && <NextUp suggestions={data.suggestions} onForge={onForge} />}
            {tab === 'companies' && <p style={{ fontSize: 11, color: 'var(--t3)', marginTop: 14, lineHeight: 1.5 }}>Readiness is how much of GFG’s company-tagged problems you’ve covered, weighted by difficulty. It is practice coverage, not a prediction of interview results.</p>}
          </>
        )}
      </div>
    </Card>
  );
}

function NextUp({ suggestions = [], onForge }) {
  if (!suggestions.length) return <p style={{ fontSize: 13, color: 'var(--t2)' }}>Nothing to suggest yet — solve a few problems and check back.</p>;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {suggestions.map((s) => (
        <div key={s.tag} style={{ background: 'var(--bg-el)', border: '1px solid var(--b1)', borderRadius: 12, padding: 14 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ fontSize: 14, fontWeight: 800, color: 'var(--t1)' }}>{s.tag}</span><DiffBadge level={s.level} />
          </div>
          <p style={{ fontSize: 12, color: 'var(--t2)', margin: '6px 0 10px', lineHeight: 1.45 }}>{s.reason}</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {s.problems.map((p) => (
              <div key={p.titleSlug} style={{ display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'space-between', flexWrap: 'wrap', minWidth: 0 }}>
                <span style={{ display: 'flex', gap: 8, alignItems: 'center', minWidth: 0, flex: '1 1 200px' }}><DiffBadge level={p.difficulty} /><span style={{ fontSize: 13, color: 'var(--t1)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>{p.name}</span></span>
                <span style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                  {onForge && <Btn icon={Hammer} onClick={() => onForge(p)} style={{ minHeight: 32, padding: '5px 10px', fontSize: 12 }}>Forge</Btn>}
                  <a href={p.url} target="_blank" rel="noopener noreferrer" aria-label={`Open ${p.name} on GFG`} style={{ display: 'flex', alignItems: 'center', color: 'var(--t3)', padding: 6 }}><ExternalLink size={14} /></a>
                </span>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
