import { useState } from 'react';
import { Swords, Timer, Check, Circle, ExternalLink, Hammer, RotateCcw, Loader2, AlertTriangle, Radio, Flag } from 'lucide-react';
import { Card, Label, Chip, DiffBadge, Btn, Note, GFG } from './ui';
import { mmss } from '../../utils/gfgFormat';
import { scorecard } from '../../utils/gauntletState';

/**
 * Company Gauntlet — a timed Easy→Medium→Hard "interview loop" for one company.
 * Pass useGauntlet() as `g`, the company list for the idle picker as `companies` ([{name,count}]),
 * `handle` (GFG handle or ''), and `onForge(problem)` to open a slot in the solver.
 */
export function GauntletPanel({ g, companies = [], handle, defaultCompany, onForge, style }) {
  const { state } = g;
  if (state.phase === 'running') return <Running g={g} handle={handle} onForge={onForge} style={style} />;
  if (state.phase === 'finished') return <Finished g={g} style={style} />;
  return <Idle g={g} companies={companies} handle={handle} defaultCompany={defaultCompany} style={style} />;
}

function Idle({ g, companies, handle, defaultCompany, style }) {
  const [picked, setCompany] = useState(defaultCompany || '');
  const company = picked || (companies[0] && companies[0].name) || '';       // companies usually arrive after first render
  const list = companies.slice(0, 12);
  return (
    <Card style={style}>
      <div style={{ height: 3, background: `linear-gradient(90deg, ${GFG}, transparent)` }} />
      <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}><Swords size={16} color={GFG} /><Label color={GFG}>Company gauntlet</Label></div>
        <div>
          <h2 style={{ fontSize: 22, fontWeight: 800, letterSpacing: '-.02em', color: 'var(--t1)' }}>Run an interview loop</h2>
          <p style={{ fontSize: 13, color: 'var(--t2)', marginTop: 6, lineHeight: 1.55, maxWidth: 560 }}>
            Three real GFG problems tagged for one company — Easy, Medium, Hard — against a 75-minute clock. Solve them on GeeksforGeeks; {handle ? 'we’ll notice accepted solutions automatically.' : 'tick each one off yourself (connect your handle to auto-detect).'}
          </p>
        </div>
        <div role="radiogroup" aria-label="Company" style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
          {list.map((c) => <Chip key={c.name} onClick={() => setCompany(c.name)} active={company === c.name} color="var(--blue)" role="radio" aria-checked={company === c.name}>{c.name}</Chip>)}
        </div>
        {g.error && <Note icon={AlertTriangle} tone="var(--orange)">{g.error}</Note>}
        <div><Btn variant="primary" icon={g.building ? Loader2 : Swords} disabled={!company || g.building} onClick={() => g.start(company)}>{g.building ? 'Building your loop…' : `Start ${company || ''} loop`}</Btn></div>
      </div>
    </Card>
  );
}

function Running({ g, handle, onForge, style }) {
  const s = g.state;
  const left = g.remaining;
  const total = s.loop.totalLimitMin * 60;
  const urgent = left < 600;
  const done = s.slots.filter((x) => x.status === 'solved').length;
  return (
    <Card accent={urgent ? 'var(--orange)' : undefined} style={style}>
      <div style={{ height: 3, background: `linear-gradient(90deg, ${GFG} ${((total - left) / total) * 100}%, var(--b2) 0)` }} />
      <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><Swords size={15} color={GFG} /><Label color={GFG}>{s.loop.company} loop</Label><span style={{ fontSize: 11, color: 'var(--t3)', fontFamily: 'var(--mono)' }}>{done}/{s.slots.length} solved</span></div>
          <div role="timer" aria-label="Time remaining" style={{ display: 'inline-flex', gap: 8, alignItems: 'center', fontFamily: 'var(--mono)', fontSize: 28, fontWeight: 800, color: urgent ? 'var(--orange)' : 'var(--t1)', letterSpacing: '-.02em' }}>
            <Timer size={20} color={urgent ? 'var(--orange)' : 'var(--t3)'} />{mmss(left)}
          </div>
        </div>

        {s.loop.relaxed.length > 0 && <Note icon={AlertTriangle} tone="var(--orange)">{s.loop.relaxed.join(' ')}</Note>}

        <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {s.slots.map((x) => {
            const ok = x.status === 'solved';
            return (
              <li key={x.slot} style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', padding: '12px 14px', borderRadius: 12, background: 'var(--bg-el)', border: `1px solid ${ok ? 'var(--green)' : 'var(--b1)'}` }}>
                <span aria-hidden style={{ width: 24, height: 24, borderRadius: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', background: ok ? GFG : 'transparent', border: `1.5px solid ${ok ? GFG : 'var(--b3)'}`, color: '#06140e', flexShrink: 0 }}>{ok ? <Check size={14} strokeWidth={3} /> : <Circle size={0} />}</span>
                <div style={{ flex: '1 1 200px', minWidth: 0 }}>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <DiffBadge level={x.level} /><span style={{ fontSize: 14, fontWeight: 700, color: 'var(--t1)', textDecoration: ok ? 'line-through' : 'none', opacity: ok ? 0.7 : 1, overflowWrap: 'anywhere' }}>{x.problem.name}</span>
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--t3)', fontFamily: 'var(--mono)', marginTop: 4 }}>
                    suggested {x.limitMin} min{x.alreadySolved && !ok ? ' · you’ve solved this before — tick it off yourself' : ''}{ok ? ` · solved${x.manual ? ' (marked by you)' : ''}` : ''}
                  </div>
                </div>
                {!ok && (
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {onForge && <Btn icon={Hammer} onClick={() => onForge(x.problem)} style={{ minHeight: 34, padding: '6px 11px', fontSize: 12 }}>Forge</Btn>}
                    <a href={x.problem.url} target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'none' }}><Btn icon={ExternalLink} tabIndex={-1} style={{ minHeight: 34, padding: '6px 11px', fontSize: 12 }}>Open</Btn></a>
                    <Btn icon={Flag} onClick={() => g.markSolved(x.problem.titleSlug)} aria-label={`Mark ${x.problem.name} solved`} style={{ minHeight: 34, padding: '6px 11px', fontSize: 12 }}>I solved it</Btn>
                  </div>
                )}
              </li>
            );
          })}
        </ol>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <WatchStatus watch={g.watch} handle={handle} />
          <Btn onClick={() => { if (window.confirm('End this loop now?')) g.abandon(); }} style={{ minHeight: 34, fontSize: 12 }}>End loop</Btn>
        </div>
      </div>
    </Card>
  );
}

function WatchStatus({ watch, handle }) {
  if (!handle) return <span style={{ fontSize: 12, color: 'var(--t3)' }}>Manual mode — connect your GFG handle to auto-detect solves.</span>;
  const tone = watch.state === 'error' ? 'var(--orange)' : 'var(--green)';
  return (
    <span style={{ display: 'inline-flex', gap: 7, alignItems: 'center', fontSize: 12, color: tone }} aria-live="polite">
      <Radio size={13} />{watch.msg || (watch.lastCheck ? `Watching GFG · checked ${new Date(watch.lastCheck).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}` : 'Watching GFG for accepted solutions')}
    </span>
  );
}

function Finished({ g, style }) {
  const s = g.state;
  const r = s.result || scorecard(s);
  const win = r.solvedCount === r.total;
  const why = { completed: 'All rounds cleared', timeup: 'Time’s up', abandoned: 'Loop ended' }[s.reason];
  return (
    <Card accent={win ? 'var(--green)' : undefined} style={style}>
      <div style={{ height: 3, background: `linear-gradient(90deg, ${win ? GFG : 'var(--orange)'}, transparent)` }} />
      <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><Swords size={15} color={GFG} /><Label color={GFG}>{s.loop.company} loop · {why}</Label></div>
        <div>
          <h2 style={{ fontSize: 24, fontWeight: 800, letterSpacing: '-.02em', color: 'var(--t1)' }}>{r.verdict}</h2>
          <p style={{ fontSize: 13, color: 'var(--t2)', marginTop: 6, fontFamily: 'var(--mono)' }}>{r.solvedCount}/{r.total} solved · {r.points}/{r.maxPoints} pts · {mmss(r.usedSeconds)} used</p>
        </div>
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
          {r.perSlot.map((p) => (
            <li key={p.slot} style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 13, color: p.solved ? 'var(--t1)' : 'var(--t3)', flexWrap: 'wrap' }}>
              {p.solved ? <Check size={14} color={GFG} strokeWidth={3} /> : <Circle size={14} />}<DiffBadge level={p.level} />
              <span style={{ flex: '1 1 160px', minWidth: 0, overflowWrap: 'anywhere' }}>{p.title}</span>
              <span style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--t3)' }}>{p.solved ? `${mmss(p.seconds)}${p.manual ? ' · manual' : ''}` : 'unsolved'}</span>
            </li>
          ))}
        </ul>
        <p style={{ fontSize: 11, color: 'var(--t3)', lineHeight: 1.5 }}>This is practice, not a prediction — the verdict only reflects how many of these three you cleared in time.</p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Btn variant="primary" icon={RotateCcw} onClick={() => g.start(s.loop.company)} disabled={g.building}>Run it again</Btn>
          <Btn onClick={g.reset}>Pick another company</Btn>
        </div>
      </div>
    </Card>
  );
}
