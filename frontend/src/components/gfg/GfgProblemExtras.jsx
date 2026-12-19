import { useState } from 'react';
import { ChevronDown, ChevronUp, Loader2, Lightbulb, BookOpen, Code2, AlertTriangle } from 'lucide-react';
import { Chip } from './ui';
import { gfgApi, gfgErrorMessage } from '../../services/gfgApi';
import { compact, pct1 } from '../../utils/gfgFormat';

/**
 * Extra context under a GFG ProblemCard: acceptance stats, "asked at" companies and a lazy statement preview.
 * `problem` is the card's problem object (uses accuracy, submissions, companies, titleSlug/slug — all optional).
 */
export function GfgProblemExtras({ problem }) {
  const slug = problem.titleSlug || problem.slug;
  const [open, setOpen] = useState(false);
  const [state, setState] = useState({ status: 'idle', data: null, error: '' });

  const toggle = async () => {
    const next = !open; setOpen(next);
    if (next && state.status === 'idle' && slug) {
      setState({ status: 'loading', data: null, error: '' });
      try { setState({ status: 'ok', data: await gfgApi.preview(slug), error: '' }); }
      catch (e) { setState({ status: 'error', data: null, error: gfgErrorMessage(e, 'Preview unavailable.') }); }
    }
  };

  const stats = [problem.accuracy != null && `${pct1(problem.accuracy)} accepted`, problem.submissions != null && `${compact(problem.submissions)} submissions`, problem.marks != null && `${problem.marks} pts`].filter(Boolean);
  const companies = problem.companies || [];
  if (!stats.length && !companies.length && !slug) return null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 4 }}>
      {(stats.length > 0 || companies.length > 0) && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
          {stats.length > 0 && <span style={{ fontSize: 11, color: 'var(--t3)', fontFamily: 'var(--mono)', marginRight: 4 }}>{stats.join(' · ')}</span>}
          {companies.slice(0, 6).map((c) => <Chip key={c} color="var(--blue)" title="Asked at">{c}</Chip>)}
          {companies.length > 6 && <span style={{ fontSize: 11, color: 'var(--t3)' }}>+{companies.length - 6}</span>}
        </div>
      )}
      {slug && (
        <>
          <button type="button" onClick={toggle} aria-expanded={open} style={{ alignSelf: 'flex-start', display: 'inline-flex', alignItems: 'center', gap: 6, background: 'none', border: 0, padding: '4px 0', color: 'var(--t2)', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
            {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}Preview statement
          </button>
          {open && (
            <div style={{ background: 'var(--bg-el)', border: '1px solid var(--b1)', borderRadius: 10, padding: 14, fontSize: 13, color: 'var(--t2)', lineHeight: 1.6 }}>
              {state.status === 'loading' && <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}><Loader2 size={14} className="anim-spin" />Loading…</span>}
              {state.status === 'error' && <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center', color: 'var(--orange)' }}><AlertTriangle size={14} />{state.error}</span>}
              {state.status === 'ok' && (
                <>
                  {state.data.descriptionText
                    ? <p style={{ whiteSpace: 'pre-wrap', margin: 0, overflowWrap: 'anywhere' }}>{state.data.descriptionText}</p>
                    : <p style={{ margin: 0 }}>GeeksforGeeks doesn’t provide the statement text for this problem — open it on GFG.</p>}
                  {state.data.constraints && <p style={{ whiteSpace: 'pre-wrap', margin: '10px 0 0', fontFamily: 'var(--mono)', fontSize: 12, color: 'var(--t3)' }}>{state.data.constraints}</p>}
                  <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 12, fontSize: 11, color: 'var(--t3)' }}>
                    {state.data.hasHints && <span style={{ display: 'inline-flex', gap: 5, alignItems: 'center' }}><Lightbulb size={12} />Hints on GFG</span>}
                    {state.data.hasEditorial && <span style={{ display: 'inline-flex', gap: 5, alignItems: 'center' }}><BookOpen size={12} />Editorial</span>}
                    {state.data.hasSolutions && <span style={{ display: 'inline-flex', gap: 5, alignItems: 'center' }}><Code2 size={12} />Solutions</span>}
                  </div>
                </>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
