import { useEffect, useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { Chip } from './ui';
import { gfgApi } from '../../services/gfgApi';
import { compact } from '../../utils/gfgFormat';

/**
 * Multi-select company chips (counts from GFG's company tags) for the Discover sidebar.
 * Controlled: `value` string[] / `onChange(string[])`. Selected companies are sent as `companies` in /problems/pick (OR logic).
 */
export function CompanyPicker({ value = [], onChange, max = 5, limit = 40 }) {
  const [list, setList] = useState(null);
  const [failed, setFailed] = useState(false);
  const [q, setQ] = useState('');

  useEffect(() => { let on = true; gfgApi.companies(limit).then((r) => on && setList(r.companies || [])).catch(() => on && setFailed(true)); return () => { on = false; }; }, [limit]);

  const shown = useMemo(() => {
    const base = list || [];
    const sel = base.filter((c) => value.includes(c.name));
    const rest = base.filter((c) => !value.includes(c.name) && c.name.toLowerCase().includes(q.trim().toLowerCase()));
    return [...sel, ...rest].slice(0, q ? 24 : 16);
  }, [list, q, value]);

  const toggle = (name) => {
    if (value.includes(name)) onChange(value.filter((v) => v !== name));
    else if (value.length < max) onChange([...value, name]);
  };

  if (failed) return <p style={{ fontSize: 12, color: 'var(--t3)' }}>Company filters are unavailable right now.</p>;
  if (!list) return <div className="skel" style={{ height: 60, borderRadius: 8 }} aria-busy="true" />;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <label style={{ position: 'relative', display: 'block' }}>
        <span className="sr-only" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>Search companies</span>
        <Search size={13} style={{ position: 'absolute', left: 10, top: 11, color: 'var(--t3)' }} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search companies" autoComplete="off"
          style={{ width: '100%', boxSizing: 'border-box', height: 34, padding: '0 30px 0 30px', borderRadius: 9, border: '1px solid var(--b2)', background: 'var(--bg-el)', color: 'var(--t1)', fontSize: 13 }} />
        {q && <button type="button" onClick={() => setQ('')} aria-label="Clear search" style={{ position: 'absolute', right: 6, top: 6, background: 'none', border: 0, color: 'var(--t3)', cursor: 'pointer', display: 'flex', padding: 4 }}><X size={13} /></button>}
      </label>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {shown.map((c) => {
          const on = value.includes(c.name);
          const locked = !on && value.length >= max;
          return (
            <Chip key={c.name} onClick={() => toggle(c.name)} active={on} color="var(--blue)" disabled={locked} style={{ opacity: locked ? 0.45 : 1 }} title={`${c.count} problems`}>
              {c.name}<span style={{ opacity: 0.6, fontWeight: 500 }}>{compact(c.count)}</span>
            </Chip>
          );
        })}
        {!shown.length && <span style={{ fontSize: 12, color: 'var(--t3)' }}>No company matches “{q}”.</span>}
      </div>
      {value.length >= max && <span style={{ fontSize: 11, color: 'var(--t3)' }}>Up to {max} companies at a time.</span>}
    </div>
  );
}
