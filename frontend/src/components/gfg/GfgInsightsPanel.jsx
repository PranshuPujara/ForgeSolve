import { ProfileSection } from '../handle/ProfileSection';
import { Layers, Building2, ListPlus, ArrowRight, RefreshCw, ExternalLink, Hammer } from 'lucide-react';
import { Btn, DiffBadge } from './ui';
import { MasteryMap, MasteryLegend } from './MasteryMap';
import { CompanyReadiness } from './CompanyReadiness';
import './report.css';

export function GfgInsightsPanel({ insights, targets = [], onToggleTarget, onStartGauntlet, onForge }) {
  const { data, loading, error, reload } = insights;
  const suggestions = data?.suggestions || [];
  const focus = suggestions.find(group => group.problems?.length);
  const problem = focus?.problems[0];
  const topic = data?.mastery?.find(item => item.tag === focus?.tag);
  const more = suggestions.map(group => ({
    ...group, problems: group.problems.filter(p => p.titleSlug !== problem?.titleSlug),
  })).filter(group => group.problems.length);

  return (
    <section className="gfg-report" aria-label="GFG forge report" aria-busy={loading}>
      <div className="report-heading">
        <h3>{problem ? 'Next practice' : 'Forge report'}</h3>
        <button type="button" onClick={reload} disabled={loading} aria-label="Refresh report" title="Refresh report">
          <RefreshCw size={15} className={loading ? 'anim-spin' : undefined} />
        </button>
      </div>
      {!data && <p role={error ? 'alert' : 'status'}>{error || 'Loading your report...'}</p>}
      {data && <>
        {problem ? (
          <div className="report-pick">
            <div>
              <a href={problem.url} target="_blank" rel="noopener noreferrer">
                {problem.name} <ExternalLink size={13} />
              </a>
              <p>{focus.tag} · {problem.difficulty}{topic && ` · ${topic.solved}/${topic.total} solved`}</p>
            </div>
            {onForge && <button type="button" onClick={() => onForge(problem)}>
              Practice <ArrowRight size={16} />
            </button>}
          </div>
        ) : <p>No new recommendations right now.</p>}
        {data.listComplete === false && (
          <p className="report-limit">GFG shows {data.solvedCount} of {data.profileSolved} solves. Suggestions may repeat.</p>
        )}
        <div className="profile-sections">
          <ProfileSection group="gfg-report" title="Topic mastery" icon={Layers}
            preview={data.mastery?.length ? `${data.mastery.filter(m => m.solved > 0).length}/${data.mastery.length} started` : 'No data yet'}>
            <MasteryMap mastery={data.mastery} />
            <MasteryLegend />
          </ProfileSection>
          <ProfileSection group="gfg-report" title="Company readiness" icon={Building2}
            preview={targets.length ? `${targets.length} pinned` : data.readiness?.length ? `${data.readiness.length} tracked` : 'No data yet'}>
            <CompanyReadiness readiness={data.readiness} targets={targets} onToggleTarget={onToggleTarget} onStartGauntlet={onStartGauntlet} />
            <p>Difficulty-weighted practice coverage, not a prediction of interview results.</p>
          </ProfileSection>
          {more.length > 0 && <ProfileSection group="gfg-report" title="More problems" icon={ListPlus}
            preview={`${more.reduce((total, group) => total + group.problems.length, 0)} suggested`}>
            <NextUp suggestions={more} onForge={onForge} />
          </ProfileSection>}
        </div>
      </>}
    </section>
  );
}

function NextUp({ suggestions = [], onForge }) {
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
