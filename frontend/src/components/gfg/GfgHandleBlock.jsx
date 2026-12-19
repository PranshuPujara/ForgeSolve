import { useState } from 'react';
import { Link2, Unlink, RefreshCw, Loader2, AlertTriangle, Check } from 'lucide-react';
import { Btn, Note, Label, GFG } from './ui';

/**
 * Connect / disconnect a GFG handle + "exclude solved" / "only solved" toggles. Drop inside HandlePanel's GFG section.
 * Props come straight from useGfgHandle(); `filters` = { excludeSolved, onlySolved } with `onFilters(next)`.
 */
export function GfgHandleBlock({ gfg, filters = {}, onFilters }) {
  const [draft, setDraft] = useState('');
  const busy = gfg.status === 'loading';
  const submit = (e) => { e.preventDefault(); if (draft.trim() && !busy) gfg.connect(draft).then((ok) => ok && setDraft('')); };
  const set = (patch) => onFilters && onFilters({ ...filters, ...patch });

  if (gfg.isConnected || (busy && gfg.handle)) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontFamily: 'var(--mono)', fontSize: 13, fontWeight: 700, color: 'var(--t1)' }}>
            {busy ? <Loader2 size={14} className="anim-spin" color={GFG} /> : <Check size={14} color={GFG} />}{gfg.handle}
          </span>
          {!busy && <span style={{ fontSize: 12, color: 'var(--t3)', fontFamily: 'var(--mono)' }}>{gfg.solvedCount} solved visible</span>}
          <span style={{ flex: 1 }} />
          <button type="button" onClick={gfg.refresh} disabled={busy} aria-label="Re-read my solves" title="Re-read my solves" style={{ background: 'none', border: 0, color: 'var(--t3)', cursor: 'pointer', display: 'flex', padding: 6 }}><RefreshCw size={14} /></button>
          <button type="button" onClick={gfg.disconnect} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, background: 'none', border: 0, color: 'var(--t3)', cursor: 'pointer', fontSize: 12, padding: 6 }}><Unlink size={13} />Disconnect</button>
        </div>
        {gfg.listComplete === false && <Note icon={AlertTriangle} tone="var(--orange)">GFG shows only part of your solved list, so “exclude solved” may still offer a few you’ve done.</Note>}
        <Toggle label="Hide problems I’ve solved" checked={!!filters.excludeSolved} onChange={(v) => set({ excludeSolved: v, onlySolved: v ? false : filters.onlySolved })} />
        <Toggle label="Only problems I’ve solved (revisit)" checked={!!filters.onlySolved} onChange={(v) => set({ onlySolved: v, excludeSolved: v ? false : filters.excludeSolved })} />
      </div>
    );
  }

  return (
    <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <Label>GeeksforGeeks handle</Label>
      <div style={{ display: 'flex', gap: 8 }}>
        <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="your-gfg-username" autoCapitalize="off" autoCorrect="off" spellCheck={false} aria-label="GeeksforGeeks handle" aria-invalid={gfg.status === 'error'}
          style={{ flex: 1, minWidth: 0, height: 40, padding: '0 12px', borderRadius: 10, border: `1px solid ${gfg.status === 'error' ? 'var(--red)' : 'var(--b2)'}`, background: 'var(--bg-el)', color: 'var(--t1)', fontFamily: 'var(--mono)', fontSize: 13 }} />
        <Btn variant="primary" type="submit" icon={busy ? Loader2 : Link2} disabled={!draft.trim() || busy}>{busy ? 'Checking' : 'Connect'}</Btn>
      </div>
      {gfg.status === 'error' && <span role="alert" style={{ fontSize: 12, color: 'var(--red)' }}>{gfg.error}</span>}
      <span style={{ fontSize: 11, color: 'var(--t3)', lineHeight: 1.5 }}>Read-only: we look at your public GFG profile to hide solved problems, watch for accepted solutions and show your streak. Your profile must be public.</span>
    </form>
  );
}

function Toggle({ label, checked, onChange }) {
  return (
    <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', fontSize: 13, color: 'var(--t1)' }}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} style={{ position: 'absolute', opacity: 0, width: 0, height: 0 }} />
      <span aria-hidden style={{ width: 34, height: 20, borderRadius: 10, background: checked ? GFG : 'var(--b2)', position: 'relative', transition: 'background .15s', flexShrink: 0 }}>
        <span style={{ position: 'absolute', top: 2, left: checked ? 16 : 2, width: 16, height: 16, borderRadius: 8, background: '#fff', transition: 'left .15s' }} />
      </span>{label}
    </label>
  );
}
