import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Search } from 'lucide-react';
import { reattemptProblem, suggestProblems } from '../../services/api';

const examples = {
  codeforces: { placeholder: 'e.g. 1900A', hint: 'Contest ID and problem letter' },
  leetcode: { placeholder: 'Name or number', hint: 'Search by title or question number' },
  gfg: { placeholder: 'Problem name or ID', hint: 'Search by title, slug or available ID' },
};

export function ProblemLookup({ platform, onFound }) {
  const [value, setValue] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const [catalogInfo, setCatalogInfo] = useState(null);
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState(-1);
  const active = useRef(true);
  const formRef = useRef(null);
  const listRef = useRef(null);
  const suggestionIds = useRef('');
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  const example = examples[platform];

  useEffect(() => {
    if (!open) return;
    const closeOutside = event => {
      if (!formRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [open]);

  useEffect(() => {
    if (selected >= 0) listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [selected]);

  useEffect(() => {
    const query = value.trim();
    setSuggestions([]);
    suggestionIds.current = '';
    setSelected(-1);
    setSearchError(false);
    setCatalogInfo(null);
    if (platform === 'codeforces' || query.length < 2 || query.length > 80) {
      setSearching(false);
      return;
    }
    const controller = new AbortController();
    setSearching(true);
    let timer;
    const search = async () => {
      try {
        const result = await suggestProblems(platform, query, controller.signal);
        if (!controller.signal.aborted) {
          const ids = result.problems.map(p => p.id).join('|');
          if (suggestionIds.current !== ids) setSelected(-1);
          suggestionIds.current = ids;
          setSuggestions(result.problems);
          setCatalogInfo({ partial: result.partial, refreshing: result.refreshing });
          if (result.refreshing) timer = setTimeout(search, 5000);
        }
      } catch {
        if (!controller.signal.aborted) setSearchError(true);
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    };
    timer = setTimeout(search, 350);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [platform, value]);

  function choose(problem) {
    setOpen(false);
    setError('');
    onFound(problem);
  }

  async function submit(event) {
    event.preventDefault();
    if (open && selected >= 0 && suggestions[selected]) {
      choose(suggestions[selected]);
      return;
    }
    const id = value.trim();
    if (!id || loading || !example) return;
    setLoading(true);
    setError('');
    try {
      const result = await reattemptProblem({ platform, problemId: id });
      if (active.current) {
        setOpen(false);
        setSelected(-1);
        onFound(result.problem);
      }
    } catch (err) {
      if (active.current) setError(err.message || 'Could not find that problem.');
    } finally {
      if (active.current) setLoading(false);
    }
  }

  if (!example) return null;
  return (
    <form ref={formRef} className="problem-lookup" onSubmit={submit}>
      <label htmlFor="problem-lookup-id">Find a specific problem</label>
      <div className="problem-lookup-control">
      <div className="problem-lookup-row">
        <Search size={16} aria-hidden="true" />
        <input id="problem-lookup-id" value={value} maxLength={160} placeholder={example.placeholder} disabled={loading}
          autoComplete="off" onChange={event => { setValue(event.target.value); setError(''); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onBlur={event => { if (event.relatedTarget && !formRef.current?.contains(event.relatedTarget)) setOpen(false); }}
          onKeyDown={event => {
            if (event.key === 'Escape') { setOpen(false); setSelected(-1); }
            if (event.key === 'ArrowDown' && suggestions.length) { event.preventDefault(); setOpen(true); setSelected(index => Math.min(index + 1, suggestions.length - 1)); }
            if (event.key === 'ArrowUp' && suggestions.length) { event.preventDefault(); setSelected(index => Math.max(index - 1, 0)); }
          }}
          role={platform === 'codeforces' ? undefined : 'combobox'}
          aria-autocomplete={platform === 'codeforces' ? undefined : 'list'}
          aria-expanded={platform === 'codeforces' ? undefined : open && suggestions.length > 0}
          aria-controls={platform === 'codeforces' ? undefined : 'problem-lookup-suggestions'}
          aria-activedescendant={open && selected >= 0 ? `problem-suggestion-${selected}` : undefined}
          aria-describedby="problem-lookup-help" />
        <button type="submit" disabled={!value.trim() || loading} aria-label="Find problem">
          {loading ? 'Finding' : <>Find <ArrowRight size={15} aria-hidden="true" /></>}
        </button>
      </div>
      {open && suggestions.length > 0 && (
        <div className="problem-lookup-results">
        <div className="problem-lookup-results-heading">Top matches <span>{suggestions.length}</span></div>
        <ul ref={listRef} id="problem-lookup-suggestions" role="listbox" aria-label="Matching problems" className="problem-lookup-suggestions">
          {suggestions.map((problem, index) => (
            <li id={`problem-suggestion-${index}`} role="option" aria-selected={selected === index}
              key={problem.id} onMouseDown={event => event.preventDefault()} onClick={() => choose(problem)}>
              <span>{problem.name}</span>
              <small>{problem.questionId ? `#${problem.questionId} · ` : ''}{problem.difficulty}{problem.isPaidOnly ? ' · Premium' : ''}</small>
            </li>
          ))}
        </ul>
        </div>
      )}
      </div>
      <small id="problem-lookup-help" role={error ? 'alert' : undefined} aria-live="polite">
        {error || (open && searching ? 'Searching…' : open && searchError ? 'Suggestions unavailable. Try an exact ID or slug.' : open && catalogInfo?.partial ? `Limited catalog${catalogInfo.refreshing ? ' · updating' : ''}. Some problems may be missing.` : open && suggestions.length ? `${suggestions.length} top ${suggestions.length === 1 ? 'match' : 'matches'} · select a problem.` : open && value.trim().length >= 2 && !suggestions.length && platform !== 'codeforces' ? 'No suggestions found. Try another name or ID.' : example.hint)}
      </small>
    </form>
  );
}
