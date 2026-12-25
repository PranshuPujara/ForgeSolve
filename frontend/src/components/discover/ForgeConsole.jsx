import { useMemo } from 'react';
import { Zap, CalendarDays, AlertCircle, Flame, Target, Rocket, Shuffle, Hammer, CornerDownLeft, SlidersHorizontal, ChevronRight } from 'lucide-react';
import { filterModeLabel } from '../filters/FilterModeSelector';
import { ForgeScene } from '../forge/ForgeScene';
import { ArmoryRack } from '../forge/ArmoryRack';
import { weaponFor } from '../forge/geometry';
import { recipeMatches } from './recipeMatch';
import './forge.css';

/* ── static config ─────────────────────────────── */
const PLATFORM_LABEL = { codeforces: 'Codeforces', leetcode: 'LeetCode', gfg: 'GFG' };

const RECIPES = {
  codeforces: [
    { id: 'warm', icon: Flame,  title: 'Warm-up',     sub: '800–1000',        vals: { minRating: 800,  maxRating: 1000 }, tags: [] },
    { id: 'push', icon: Target, title: 'Rating push', sub: '1400–1700',       vals: { minRating: 1400, maxRating: 1700 }, tags: [] },
    { id: 'deep', icon: Rocket, title: 'Deep end',    sub: '1900–2200',       vals: { minRating: 1900, maxRating: 2200 }, tags: [] },
    { id: 'dp',   icon: Hammer, title: 'DP grind',    sub: '1200–1600 · dp',  vals: { minRating: 1200, maxRating: 1600 }, tags: ['dp'] },
  ],
  leetcode: [
    { id: 'warm', icon: Flame,  title: 'Warm-up',        sub: 'easy · array',                 vals: { difficulty: 'easy' },   tags: ['array'] },
    { id: 'core', icon: Target, title: 'Interview core', sub: 'medium · array, hash table',   vals: { difficulty: 'medium' }, tags: ['array', 'hash table'] },
    { id: 'hard', icon: Rocket, title: 'Hard mode',      sub: 'hard · any topic',             vals: { difficulty: 'hard' },   tags: [] },
    { id: 'dp',   icon: Hammer, title: 'DP grind',       sub: 'medium · dynamic programming', vals: { difficulty: 'medium' }, tags: ['dynamic programming'] },
  ],
  gfg: [
    { id: 'basic', icon: Flame,   title: 'Basics',      sub: 'basic',        vals: { difficulty: 'basic' },  tags: [] },
    { id: 'warm',  icon: Flame,   title: 'Warm-up',     sub: 'easy',         vals: { difficulty: 'easy' },   tags: [] },
    { id: 'core',  icon: Target,  title: 'Core',        sub: 'medium',       vals: { difficulty: 'medium' }, tags: [] },
    { id: 'hard',  icon: Rocket,  title: 'Hard mode',   sub: 'hard',         vals: { difficulty: 'hard' },   tags: [] },
  ],
};

const cap = s => (s ? s[0].toUpperCase() + s.slice(1) : s);

export function QuickRecipes({ platform, minRating, maxRating, difficulty, tags, smartMode, mods = [], loading, onPreset, compact }) {
  const recipes = RECIPES[platform] || [];
  if (!recipes.length || !onPreset) return null;
  const matches = recipe => recipeMatches(recipe, { platform, minRating, maxRating, difficulty, tags, smartMode });
  const content = <>
    <p className="fg-recipes-note">
      {smartMode && platform === 'codeforces'
        ? 'Choosing a recipe turns off Smart Mode so its rating range applies. Other filters stay on.'
        : 'Sets level and topics. Your other filters stay on.'}
    </p>
    {mods.length > 0 && <p className="fg-recipes-note">Still active: {mods.filter(m => m !== 'smart').join(' · ') || 'none after selection'}</p>}
    <div className="fg-recipes">
      {recipes.map(r => (
        <button key={r.id} type="button" className="fg-recipe" aria-pressed={matches(r)}
          disabled={loading} onClick={() => onPreset({ vals: r.vals, tags: [...r.tags] })}>
          <span className="ico"><r.icon size={16} strokeWidth={1.8} /></span>
          <span style={{ minWidth: 0 }}><strong>{r.title}</strong><small>{r.sub}</small></span>
          {matches(r) && <span className="fg-recipe-active">Selected</span>}
        </button>
      ))}
    </div>
  </>;
  if (compact) return <details className="fg-recipe-details"><summary>Quick recipes</summary>{content}</details>;
  return <section aria-label="Quick recipes">
    <div className="lbl fg-recipes-title">Quick recipes <span /></div>
    {content}
  </section>;
}

/* ── CTA row (shared by hero + compact) ────────── */
const CtaRow = ({ ready, dailyReady, loading, onPick, onDaily }) => (
  <div className="cta-row" style={{ display: 'flex', gap: 9 }}>
    <button type="button" onClick={onPick} disabled={!ready || loading} className={`fg-cta ${ready ? 'ready' : 'idle'}`}
      style={{ opacity: loading ? .75 : 1 }}>
      {loading
        ? <><span style={{ width: 17, height: 17, border: '3px solid currentColor', borderTopColor: 'transparent', borderRadius: '50%', animation: 'spin .7s linear infinite' }} />Striking…</>
        : <><Zap size={18} strokeWidth={2.5} />Get Problem{ready && <kbd aria-hidden="true">Enter <CornerDownLeft size={12} /></kbd>}</>}
    </button>
    <button type="button" onClick={onDaily} disabled={!dailyReady || loading} className="fg-sec cta-secondary">
      <CalendarDays size={16} strokeWidth={1.8} /> Daily
    </button>
  </div>
);

/* ── Main ──────────────────────────────────────── */
export function ForgeConsole({
  compact = false, platform, minRating, maxRating, difficulty, tags = [],
  filterMode = 'none', smartMode = false, excludeActive = false, onlyActive = false,
  lcTagMatch = 'any', lcAcceptance = null, lcIdRange = null,
  handleLabel = null, ready, hasPlatform = true, hintText = null, loading = false,
  onPick, onDaily, onPreset, onOpenFilters, filtersOpen = false, armory = [], dailyCard = null, problem = null, session, onReveal, problemShortcut,
}) {
  const accent = 'var(--primary)';
  const isCF = platform === 'codeforces';

  const level = isCF ? (minRating === maxRating ? `=${minRating}` : `${minRating}–${maxRating}`) : (difficulty || null);
  const mods = [
    filterMode !== 'none' && filterModeLabel(filterMode), smartMode && 'smart',
    excludeActive && 'skip solved', onlyActive && 'only solved',
    platform === 'leetcode' && tags.length > 1 && lcTagMatch === 'all' && 'all topics',
    platform === 'leetcode' && lcAcceptance && `acceptance ${lcAcceptance.min ?? 0}–${lcAcceptance.max ?? 100}%`,
    platform === 'leetcode' && lcIdRange && `ID ${lcIdRange.min ?? 'any'}–${lcIdRange.max ?? 'any'}`,
  ].filter(Boolean);

  const heat = useMemo(() => {
    if (!hasPlatform) return 0.04;
    if (!ready) return Math.min(0.28, 0.1 + tags.length * 0.04);
    return Math.min(1, 0.6 + Math.min(tags.length, 3) * 0.1 + (mods.length ? 0.1 : 0));
  }, [hasPlatform, ready, tags.length, mods.length]);

  const status = !ready ? 'cold' : heat >= 0.9 ? 'molten' : 'hot';
  const forged = armory.length;
  const hot = `color-mix(in srgb, ${accent} ${Math.max(Math.round(heat * 100), 12)}%, var(--t2))`;
  const recipeProps = { platform, minRating, maxRating, difficulty, tags, smartMode, mods, loading, onPreset };

  const sessionPhase = session?.status === 'forging' ? 'forging' : session?.status === 'accepted' ? 'accepted' : 'ready';
  const phase = loading ? 'strike' : problem && compact ? sessionPhase : ready ? 'heating' : 'cold';
  const weapon = problem && compact ? (session?.result?.weapon || weaponFor(problem)) : weaponFor(isCF ? { rating: maxRating } : { difficulty });
  const trophies = armory.slice(0, 3);
  return (
    <div className={`anim-up${compact ? '' : ' fg-mobile-first'}`} style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 14, ['--hot']: hot }}>
      {!compact && onOpenFilters && (
        <button type="button" className="fg-mobile-filter-entry" onClick={onOpenFilters}
          aria-controls="sidebar" aria-expanded={filtersOpen}>
          <span className="fg-mobile-filter-icon"><SlidersHorizontal size={18} aria-hidden="true" /></span>
          <span className="fg-mobile-filter-copy">
            <strong>Choose platform &amp; filters</strong>
            <small>{PLATFORM_LABEL[platform] || 'Choose a platform'} · {level || 'Any level'}{tags.length > 0 ? ` · ${tags.length} ${tags.length === 1 ? 'topic' : 'topics'}` : ''}</small>
          </span>
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      )}
      {compact ? <>
        <div className="fg-compact" style={{ '--hot': hot }}>
          <Flame size={14} strokeWidth={2} color={hot} />
          <span style={{ color: accent, fontWeight: 700 }}>{PLATFORM_LABEL[platform] || platform}</span>
          <span style={{ color: 'var(--b2)' }}>·</span>
          <span style={{ color: level ? 'var(--t2)' : 'var(--t3)', fontWeight: 600, textTransform: 'capitalize' }}>{level || 'any'}</span>
          {tags.length > 0 && <><span style={{ color: 'var(--b2)' }}>·</span><span style={{ color: 'var(--t2)', fontWeight: 600 }}>{tags.join(', ')}</span></>}
          {mods.map(m => <span key={m} className="fg-mod" style={{ color: 'var(--primary)', borderColor: 'var(--primary)' }}>{m}</span>)}
          {onOpenFilters && <button type="button" className="fg-mobile-filter-edit" onClick={onOpenFilters}
            aria-controls="sidebar" aria-expanded={filtersOpen}><SlidersHorizontal size={15} aria-hidden="true" /> Edit filters</button>}
        </div>
        <CtaRow ready={ready} dailyReady={ready || platform === 'leetcode'} loading={loading} onPick={onPick} onDaily={onDaily} />
        {hintText && !loading && (
          <p style={{ fontSize: 12, color: 'var(--primary)', fontFamily: 'var(--mono)', textAlign: 'center', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 5, fontWeight: 600 }}>
            <AlertCircle size={14} strokeWidth={2} />{hintText}
          </p>
        )}
        {problem && !loading && problemShortcut}
      </> : <header className="fg-heading">
        <div>
          <h1>Problem <em>forge</em></h1>
          <p>{handleLabel && <>{handleLabel} · </>}{forged} forged</p>
        </div>
        <div className="fg-heat">
          {loading ? 'striking' : status} · {Math.round(300 + heat * 1200).toLocaleString()}°C
          <div aria-hidden="true" className="fg-gauge">
            <span style={{ width: `${Math.round(heat * 20) * 5}%` }} />
          </div>
        </div>
      </header>}
      <ForgeScene phase={phase} heat={heat} weapon={weapon} accent={accent} trophies={trophies}
        name={problem?.name} progress={session?.progress} stage={session?.stage}
        result={session?.result} flinch={session?.attempts} onReveal={onReveal} className="fs-hero" />

      {!compact && <section className="fg-card fg-home-controls" aria-label="Problem picker">
        <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <CtaRow ready={ready} dailyReady={ready || platform === 'leetcode'} loading={loading} onPick={onPick} onDaily={onDaily} />
          <dl className="fg-specs">
            <div><dt>Platform</dt><dd>{PLATFORM_LABEL[platform] || 'Select platform'}</dd></div>
            <div><dt>Level</dt><dd>{level || (hasPlatform ? 'Any' : 'Choose platform')}</dd></div>
            <div><dt>Tags</dt><dd>{tags.length ? tags.join(' · ') : 'Any topic'}</dd></div>
          </dl>
          {mods.length > 0 && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: -6 }}>{mods.map(m => <span key={m} className="fg-mod">{m}</span>)}</div>}
          {!ready && hintText && <p style={{ fontSize: 12, color: 'var(--primary)', fontFamily: 'var(--mono)', textAlign: 'center', display: 'flex', justifyContent: 'center', gap: 5, alignItems: 'center', fontWeight: 600, marginTop: -6 }}><AlertCircle size={13} strokeWidth={2} />{hintText}</p>}
        </div>
      </section>}

      {!compact && dailyCard}

      {!compact && <QuickRecipes {...recipeProps} />}
      {!compact && <ArmoryRack items={armory} />}
    </div>
  );
}
