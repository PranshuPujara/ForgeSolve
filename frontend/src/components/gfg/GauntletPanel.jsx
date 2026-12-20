import { useRef, useState } from 'react';
import { ArrowRight, Check, Search, X, ExternalLink, RotateCcw, Timer } from 'lucide-react';
import { mmss } from '../../utils/gfgFormat';
import { scorecard } from '../../utils/gauntletState';
import './gauntlet.css';

const advice = {
  'No approach': 'Work through a tiny example by hand. Name the repeated work before choosing a data structure.',
  'Too slow': 'Write the brute-force complexity first. Find one repeated lookup or overlapping subproblem to remove.',
  'Implementation': 'Write the invariant and pseudocode first. Trace one iteration before you code.',
  'Edge cases': 'Test the smallest valid input, a boundary value and a repeated value before submitting.',
  'Ran out of time': 'Spend the first five minutes on the approach. Reserve the last three for testing.',
};

export function GauntletPanel({ g, companies = [], handle, defaultCompany, onForge }) {
  const { phase, loop } = g.state;
  return (
    <section className="gauntlet">
      <header>
        <h1>Company <em>Gauntlet</em></h1>
        <p>{phase === 'idle' ? 'Practice company-tagged GFG questions. Missed problems become your next drill.'
          : loop.company + ' · ' + (loop.mode === 'retry' ? 'Retry' : loop.mode === 'sprint' ? 'Sprint' : 'Mock interview')}</p>
      </header>
      {g.error && <p role="alert">{g.error}</p>}
      {phase === 'running' ? <Running g={g} handle={handle} onForge={onForge} />
        : phase === 'finished' ? <Finished g={g} onForge={onForge} />
        : <Idle g={g} companies={companies} handle={handle} defaultCompany={defaultCompany} />}
      {phase !== 'running' && !!g.state.reviews?.length && <ReviewQueue g={g} />}
    </section>
  );
}

function Idle({ g, companies, handle, defaultCompany }) {
  const [picked, setPicked] = useState(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const inputRef = useRef(null);
  const [mode, setMode] = useState('mock');
  const company = picked ?? defaultCompany ?? companies[0]?.name ?? '';
  const matches = companies.filter(c => c.name.toLowerCase().includes(company.trim().toLowerCase())).slice(0, 30);
  const choose = name => { setPicked(name); setOpen(false); setActive(-1); inputRef.current?.focus(); };
  const mock = mode === 'mock';
  const stages = mock ? [['Easy', 15], ['Medium', 25], ['Hard', 35]] : [['One problem', 25]];
  return (
    <form className="gt-panel" onSubmit={event => {
      event.preventDefault();
      if (company.trim() && !g.building) g.start(company.trim(), mode);
    }}>
      <div className="gt-company">
        <label htmlFor="gt-company-input">Target company</label>
        <div className="gt-search">
          <Search size={18} aria-hidden="true" />
          <input ref={inputRef} id="gt-company-input" type="text" role="combobox"
            aria-expanded={open} aria-controls="gt-company-options"
            aria-autocomplete="list" aria-activedescendant={open && active >= 0 ? 'gt-option-' + active : undefined}
            placeholder="Search or enter a company" maxLength={60} autoComplete="off"
            value={company} onChange={e => { setPicked(e.target.value); setOpen(true); setActive(-1); }}
            onFocus={() => setOpen(true)}
            onBlur={() => setOpen(false)}
            onKeyDown={e => {
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault(); setOpen(true);
                setActive(i => e.key === 'ArrowDown' ? Math.min(i + 1, matches.length - 1) : Math.max(i - 1, 0));
              } else if (e.key === 'Enter' && open && active >= 0 && matches[active]) {
                e.preventDefault(); choose(matches[active].name);
              } else if (e.key === 'Escape') { setOpen(false); setActive(-1); }
            }}
            disabled={g.building} />
          {company && <button type="button" className="gt-clear" aria-label="Clear company"
            onMouseDown={e => e.preventDefault()} onClick={() => { setPicked(''); setActive(-1); setOpen(true); inputRef.current?.focus(); }}
            disabled={g.building}><X size={16} /></button>}
        </div>
        {open && <div className="gt-dropdown" id="gt-company-options" role="listbox" aria-label="Company suggestions">
          {matches.length ? matches.map((c, i) => (
            <div key={c.name} id={'gt-option-' + i} role="option" aria-selected={i === active}
              onMouseDown={e => e.preventDefault()} onClick={() => choose(c.name)}>
              <span>{c.name}</span><small>{c.count} problems</small>
            </div>
          )) : <p>No matching companies. You can still enter a company name.</p>}
        </div>}
      </div>
      <fieldset disabled={g.building}>
        <legend>Session</legend>
        <div className="gt-options">
          {['mock', 'sprint'].map(id => (
            <label key={id}>
              <input type="radio" name="gauntlet-mode" checked={mode === id} onChange={() => setMode(id)} />
              <span>{id === 'mock' ? 'Mock interview' : 'Sprint'}
                <small>{id === 'mock' ? '75 min · 3 problems' : '25 min · 1 problem'}</small>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="gt-plan">
        {stages.map(([title, minutes]) => (
          <div key={title} style={{ flex: minutes }}>{title}<small>{minutes} min</small></div>
        ))}
      </div>
      <p>{mock ? 'Difficulty and length may vary with the company pool.' : 'A medium round when available. Explain your approach before coding.'}</p>
      <button className="gt-primary" disabled={!company.trim() || g.building}>
        {g.building ? 'Preparing problems...' : mock ? 'Start mock interview' : 'Start sprint'} <ArrowRight size={17} />
      </button>
      <small>{handle ? 'Checking GFG submissions for @' + handle : 'Solve on GFG, then mark each problem solved here.'}</small>
    </form>
  );
}

function Running({ g, handle, onForge }) {
  const { slots, loop } = g.state;
  const pending = slots.filter(x => x.status === 'pending');
  const retry = loop.mode === 'retry' && g.state.reviews?.find(item => item.problem.titleSlug === slots[0].problem.titleSlug);
  const left = g.remaining;
  const buffer = left - pending.reduce((sum, x) => sum + x.limitMin * 60, 0);
  const budget = Math.floor(left / Math.max(1, pending.length));
  return (
    <div className="gt-panel">
      <div className="gt-line">
        <strong>{slots.length - pending.length} of {slots.length} solved</strong>
        <span className="gt-clock" role="timer" aria-label="Time remaining"><Timer size={21} />{mmss(left)}</span>
      </div>
      <progress aria-label="Time elapsed" max={loop.totalLimitMin * 60} value={loop.totalLimitMin * 60 - left} />
      <p>{retry?.blocker ? advice[retry.blocker] : pending.length === 1 ? 'Before submitting, test boundary inputs and explain your time and space complexity.'
        : buffer < -300 ? 'Pace check: ' + mmss(budget) + ' per remaining problem if split evenly. Skip ahead if stuck.'
        : 'Aim to finish the first pending problem with ' + mmss(pending.slice(1).reduce((sum, x) => sum + x.limitMin * 60, 0)) + ' left.'}</p>
      {loop.relaxed?.length > 0 && <p>{loop.relaxed.join(' ')}</p>}
      <ol>
        {slots.map(({ slot, problem: p, level, limitMin, status, manual, alreadySolved }) => (
          <li key={slot}>
            <small>{String(slot).padStart(2, '0')} / {p.difficulty || level} · {limitMin} min</small>
            <h3>{p.name}</h3>
            {status === 'solved' ? <small><Check size={14} /> {manual ? 'Marked solved' : 'Accepted'}</small> : <>
              {alreadySolved && <p>Previously solved. Mark it manually after another attempt.</p>}
              <div className="gt-actions">
                <a href={p.url} target="_blank" rel="noopener noreferrer">Solve on GFG <ExternalLink size={14} /></a>
                {onForge && <button onClick={() => onForge(p)}>Forge</button>}
                <button aria-label={'Mark ' + p.name + ' solved'} onClick={() => g.markSolved(p.titleSlug)}><Check size={15} /> Solved</button>
              </div>
            </>}
          </li>
        ))}
      </ol>
      <div className="gt-line">
        <small>{handle ? g.watch.msg || 'Checking GFG for accepted solutions' : 'Manual tracking'}</small>
        <button onClick={() => { if (window.confirm('End now and save unfinished problems for review?')) g.abandon(); }}>End session</button>
      </div>
    </div>
  );
}

function Finished({ g, onForge }) {
  const { state: s } = g;
  const result = s.result || scorecard(s);
  const cleared = result.solvedCount === result.total;
  return (
    <div className="gt-panel">
      <div className="gt-line">
        <h2>{result.solvedCount}/{result.total} solved</h2>
        <small>{s.reason === 'timeup' ? 'Time up' : 'Finished'} · {mmss(result.usedSeconds)} used</small>
      </div>
      <p>{cleared ? 'Can you explain your last solution in 60 seconds, including its complexity and one edge case?'
        : 'Review the missed problems below. Pick a blocker for a targeted retry.'}</p>
      <ol>
        {s.slots.map((x, i) => (
          <li key={x.slot} className="gt-line">
            {onForge ? <button onClick={() => onForge(x.problem)}>{x.problem.name}</button> : x.problem.name}
            <small>{result.perSlot[i].solved ? 'Solved at ' + mmss(result.perSlot[i].seconds) : 'Not solved'}</small>
          </li>
        ))}
      </ol>
      <div className="gt-actions">
        <button className="gt-primary" disabled={g.building} onClick={g.reset}>New session</button>
        {s.loop.mode !== 'retry' && <button disabled={g.building} onClick={() => g.start(s.loop.company, s.loop.mode)}>
          <RotateCcw size={15} /> {g.building ? 'Preparing...' : 'Same format'}
        </button>}
      </div>
    </div>
  );
}

function ReviewQueue({ g }) {
  const [expanded, setExpanded] = useState(false);
  const { reviews } = g.state;
  return (
    <section className="gt-review">
      <div className="gt-line"><h2>Retry queue · {reviews.length}</h2><small>Saved on this device</small></div>
      <ol>
        {reviews.slice(0, expanded ? reviews.length : 3).map(item => {
          const { problem, company, blocker, limitMin } = item;
          return (
            <li key={problem.titleSlug}>
              <small>{company} · {problem.tags?.slice(0, 2).join(' / ') || item.level}</small>
              <h3>{problem.name}</h3>
              <div className="gt-actions">
                <select aria-label={'What blocked you on ' + problem.name + '?'} value={blocker}
                  onChange={e => g.reflect(problem.titleSlug, e.target.value)}>
                  <option value="">What blocked you?</option>
                  {Object.keys(advice).map(key => <option key={key}>{key}</option>)}
                </select>
                <button disabled={g.building} onClick={() => g.retry(item)}>Retry · {limitMin} min</button>
                <button onClick={() => g.dismiss(problem.titleSlug)}>Remove</button>
              </div>
              {blocker && <p role="status">{advice[blocker]}</p>}
            </li>
          );
        })}
      </ol>
      {reviews.length > 3 && <button aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        {expanded ? 'Show fewer' : 'Show all ' + reviews.length}
      </button>}
    </section>
  );
}
