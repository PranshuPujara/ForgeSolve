import { useState, useEffect, useCallback, useRef, memo, useMemo } from 'react';
import { Menu, X, Compass, User, History, AlertCircle, ChevronDown, Swords, SlidersHorizontal } from 'lucide-react';
import { storage, getLastRating } from './utils/localStorage';
import { useProblemPicker } from './hooks/useProblemPicker';
import { useUserHandle } from './hooks/useUserHandle';

import { PlatformSelector } from './components/filters/PlatformSelector';
import { DifficultySelector } from './components/filters/DifficultySelector';
import { TagSelector } from './components/filters/TagSelector';
import { parseRange } from './components/filters/leetcodeRanges';
import { FilterModeSelector, filterModeLabel } from './components/filters/FilterModeSelector';
import { FriendMatchNote } from './components/filters/FriendMatchNote';
import { FriendsPanel } from './components/friends/FriendsPanel';
import { HandlePanel, ProfileNav, profileAccounts } from './components/handle/HandlePanel';
import { ProblemCard } from './components/problem/ProblemCard';
import { HistoryPanel } from './components/history/HistoryPanel';

import { StreakBadge } from './components/ui/StreakBadge';
import { SmartModeToggle } from './components/ui/SmartModeToggle';
import { ErrorMessage } from './components/ui/ErrorMessage';
import { ForgeConsole, QuickRecipes } from './components/discover/ForgeConsole';
import { ForgeStagePanel } from './components/discover/ForgeStagePanel';
import { useForgeSession } from './hooks/useForgeSession';
import { useArmory } from './hooks/useArmory';
import { useGfgHandle } from './hooks/useGfgHandle';
import { useGfgPotd } from './hooks/useGfgPotd';
import { LeetCodePotd } from './components/discover/LeetCodePotd';
import { useGfgInsights } from './hooks/useGfgInsights';
import { mmss } from './utils/gfgFormat';
import { useGauntlet } from './hooks/useGauntlet';
import { gfgApi } from './services/gfgApi';
import { PotdHub, CompanyPicker, GfgInsightsPanel, GauntletPanel } from './components/gfg';

/* ── Saved defaults ─────────────────────────────── */
const saved = storage.get('filters', {});
const D = {
  platform: saved.platform || 'codeforces',
  tags: saved.tags || [],
  minRating: saved.minRating || 1000,
  maxRating: saved.maxRating || 1600,
  difficulty: saved.difficulty || null,
  filterMode: saved.filterMode || 'none',
  smartMode: saved.smartMode || false,
};

const SIDEBAR_MIN_WIDTH = 304;
const SIDEBAR_MAX_WIDTH = 520;

const useReady = (platform, minRating, maxRating, difficulty) => {
  const hasPlatform = !!platform;
  const hasDifficulty = platform === 'codeforces'
    ? (!!minRating && !!maxRating && maxRating >= minRating)
    : true;
  return { ready: hasPlatform && hasDifficulty, hasPlatform, hasDifficulty };
};

/* ── Logo — clean geometric mark ───────────────── */
const Logo = ({ size = 28 }) => (
  <img
    src="/forgesolve-brand.png"
    alt="SolveForge logo"
    width={size}
    height={size}
    style={{ display: 'block', flexShrink: 0, borderRadius: Math.max(8, Math.floor(size * 0.22)), objectFit: 'cover' }}
  />
);

const GithubMark = ({ size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.1.79-.25.79-.56v-1.96c-3.2.7-3.87-1.54-3.87-1.54-.52-1.32-1.27-1.67-1.27-1.67-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.02 1.76 2.69 1.25 3.34.96.1-.74.4-1.25.72-1.54-2.55-.29-5.24-1.28-5.24-5.7 0-1.26.45-2.29 1.18-3.1-.12-.29-.51-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11 11 0 0 1 5.79 0c2.21-1.49 3.18-1.18 3.18-1.18.62 1.59.23 2.76.11 3.05.74.81 1.18 1.84 1.18 3.1 0 4.43-2.7 5.41-5.27 5.69.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z"/>
  </svg>
);
const LinkedinMark = ({ size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M20.45 20.45h-3.55v-5.57c0-1.33-.03-3.04-1.85-3.04-1.86 0-2.14 1.45-2.14 2.95v5.66H9.36V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.45v6.29zM5.34 7.43a2.06 2.06 0 1 1 0-4.13 2.06 2.06 0 0 1 0 4.13zM7.12 20.45H3.56V9h3.56v11.45zM22.22 0H1.77C.79 0 0 .77 0 1.72v20.56C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.72V1.72C24 .77 23.2 0 22.22 0z"/>
  </svg>
);

/* ── Collapsible sidebar section ─────────────────── */
const Section = memo(({ title, children, badge, icon: Icon, defaultOpen = true }) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div style={{ borderBottom: '1px solid var(--b0)', transition: 'all 0.2s ease' }}>
      <button type="button" onClick={() => setOpen(v => !v)} style={{
        width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '12px 0 11px', cursor: 'pointer', background: 'none', border: 'none',
        transition: 'all 0.15s ease',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {Icon && <Icon size={14} strokeWidth={2} color="var(--t2)" style={{ opacity: 0.85, flexShrink: 0 }} />}
          <span style={{
            fontSize: 12.5,
            fontWeight: 700,
            letterSpacing: '-0.01em',
            color: 'var(--t1)',
          }}>{title}</span>
          {badge != null && (
            <span style={{
              fontSize: 10, fontFamily: 'var(--mono)', padding: '2px 8px', borderRadius: 6,
              background: 'var(--primary-bg)', color: 'var(--primary)',
              border: '1px solid var(--primary)', fontWeight: 700
            }}>
              {badge}
            </span>
          )}
        </div>
        <ChevronDown size={12} strokeWidth={2} color="var(--t3)" style={{
          transition: 'transform 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
          transform: open ? 'rotate(180deg)' : 'rotate(0)',
        }} />
      </button>
      {open && <div style={{ paddingBottom: 15, animation: 'slideDown 0.25s ease both' }}>{children}</div>}
    </div>
  );
});

/* ── Loading skeleton ────────────────────────────── */
const Skeleton = () => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: 24, paddingTop: 8, animation: 'fadeUp 0.35s ease both' }}>
    <div style={{ display: 'flex', justifyContent: 'center', paddingTop: 12 }}>
      <div style={{ width: 40, height: 40, borderRadius: '50%', border: '3px solid var(--b1)', borderTopColor: 'var(--primary)', animation: 'spin 0.8s linear infinite' }} />
    </div>
    <div style={{ borderRadius: 14, overflow: 'hidden', background: 'var(--bg-card)', border: '1.5px solid var(--b1)' }}>
      <div className="skel" style={{ height: 3, borderRadius: 0, background: 'var(--primary-bg)' }} />
      <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: 15 }}>
        <div style={{ display: 'flex', gap: 8 }}>
          <div className="skel" style={{ height: 20, width: 92 }} />
          <div className="skel" style={{ height: 20, width: 68 }} />
        </div>
        <div className="skel" style={{ height: 28, width: '75%', borderRadius: 7 }} />
        <div className="skel" style={{ height: 14, width: '48%', borderRadius: 5 }} />
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {[68, 88, 58, 82, 64].map(w => <div key={w} className="skel" style={{ height: 20, width: w, borderRadius: 6 }} />)}
        </div>
        <div className="skel" style={{ height: 48, width: '100%', borderRadius: 10, marginTop: 6 }} />
      </div>
    </div>
  </div>
);

/* ═════════════════════════════════════════════════
   APP
   ═════════════════════════════════════════════════ */
export default function App() {
  const [platform, setPlatform] = useState(D.platform);
  const [tags, setTags] = useState(D.tags);
  const [lcTagMatch, setLcTagMatch] = useState(() => saved.lcTagMatch === 'all' ? 'all' : 'any');
  const [lcAcceptanceMin, setLcAcceptanceMin] = useState(() => saved.lcAcceptanceMin ?? '');
  const [lcAcceptanceMax, setLcAcceptanceMax] = useState(() => saved.lcAcceptanceMax ?? '');
  const [lcIdMin, setLcIdMin] = useState(() => saved.lcIdMin ?? '');
  const [lcIdMax, setLcIdMax] = useState(() => saved.lcIdMax ?? '');
  const lcAcceptance = parseRange(lcAcceptanceMin, lcAcceptanceMax, { lower: 0, upper: 100 });
  const lcId = parseRange(lcIdMin, lcIdMax, { lower: 1, upper: Number.MAX_SAFE_INTEGER, integer: true });
  const [minRating, setMinRating] = useState(D.minRating);
  const [maxRating, setMaxRating] = useState(D.maxRating);
  const [difficulty, setDifficulty] = useState(D.difficulty);
  const [filterMode, setFilterMode] = useState(D.filterMode);
  const [smartMode, setSmartMode] = useState(D.smartMode);
  const [friends, setFriends] = useState(() => storage.get('friends', []));
  const [histKey, setHistKey] = useState(0);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    const savedWidth = storage.get('sidebar_width', 380);
    return Number.isFinite(savedWidth)
      ? Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, savedWidth))
      : 380;
  });
  const [activePanel, setActivePanel] = useState('discover'); // 'discover' | 'profile' | 'history'
  const [reattemptId, setReattemptId] = useState(null); // tracks active re-attempt for banner
  const mainRef = useRef(null);

  const [excludeSolved, setExcludeSolved] = useState(() => storage.get('excludeSolved', false));
  const [showOnlySolved, setShowOnlySolved] = useState(() => storage.get('showOnlySolved', false));
  const [lcExcludeSolved, setLcExcludeSolved] = useState(() => storage.get('lcExcludeSolved', false));
  const [lcShowOnlySolved, setLcShowOnlySolved] = useState(() => storage.get('lcShowOnlySolved', false));
  const userHandle = useUserHandle();

  const { problem, loading, error, meta, noFriendMatch, pick, reattempt, fetchDaily, clear, loadProblem } = useProblemPicker();
  const { ready: baseReady, hasPlatform, hasDifficulty } = useReady(platform, minRating, maxRating, difficulty);
  const ready = baseReady && (platform !== 'leetcode' || (lcAcceptance.valid && lcId.valid));
  const armory = useArmory();

  const gfg = useGfgHandle();
  const accounts = profileAccounts(userHandle, gfg);
  const [profileId, setProfileId] = useState(null);
  const profile = accounts.find(a => a.id === profileId)
    || accounts.find(a => a.id === platform && a.status === 'ok')
    || accounts.find(a => a.status === 'ok')
    || accounts.find(a => a.id === platform)
    || accounts[0];
  function selectProfile(id) {
    setProfileId(id);
    if (mainRef.current) mainRef.current.scrollTop = 0;
  }
  const connectedCount = accounts.filter(account => account.status === 'ok').length;
  const [gfgFilters, setGfgFilters] = useState({ excludeSolved: false, onlySolved: false });
  const [gfgCompanies, setGfgCompanies] = useState([]);
  const [gfgTargets, setGfgTargets] = useState(() => storage.get('gfg_targets', []));
  const [gfgCompanyList, setGfgCompanyList] = useState([]);
  useEffect(() => { storage.set('gfg_targets', gfgTargets); }, [gfgTargets]);
  useEffect(() => {
    gfgApi.companies(200).then(d => setGfgCompanyList(d?.companies || [])).catch(() => {});
  }, []);
  const toggleTarget = useCallback((c) => {
    setGfgTargets(t => t.some(x => x.toLowerCase() === c.toLowerCase())
      ? t.filter(x => x.toLowerCase() !== c.toLowerCase())
      : [...t, c].slice(0, 6));
  }, []);

  const potd = useGfgPotd(gfg.isConnected ? gfg.handle : '');
  const insights = useGfgInsights(gfg.isConnected ? gfg.handle : '', gfgTargets);
  const gauntlet = useGauntlet({
    handle: gfg.isConnected ? gfg.handle : '',
    onSolved: (p, { seconds }) => {
      if (p?.id) {
        armory.add({
          id: p.id, name: p.name, platform: 'gfg', url: p.url,
          weapon: p.difficulty === 'basic' || p.difficulty === 'easy' ? 'tanto' : p.difficulty === 'hard' ? 'odachi' : 'katana',
          grade: 'fine', seconds,
        });
      }
    },
  });

  const rawHandle =
    platform === 'leetcode' ? (userHandle.lcStatus === 'ok' ? userHandle.lcHandle : null)
    : platform === 'codeforces' ? (userHandle.status === 'ok' ? userHandle.handle : null)
    : platform === 'gfg' ? (gfg.isConnected ? gfg.handle : null)
    : null;
  const forge = useForgeSession({
    problem,
    handle: rawHandle,
    platform,
    onAccepted: (r, p) => armory.add({
      id: p.id, name: p.name, platform: p.platform, url: p.url,
      weapon: r.weapon, grade: r.grade, seconds: r.seconds,
    }),
  });
  const [forgeRevealShown, setForgeRevealShown] = useState(false);
  useEffect(() => {
    if (forge.status !== 'accepted') setForgeRevealShown(false);
  }, [forge.status, problem?.id]);
  const openCurrentProblem = () => {
    if (!problem?.url) return;
    window.open(problem.url, '_blank', 'noopener,noreferrer');
    if (forge.status === 'idle') forge.start();
  };

  useEffect(() => {
    storage.set('filters', { platform, tags, minRating, maxRating, difficulty, filterMode, smartMode, lcTagMatch, lcAcceptanceMin, lcAcceptanceMax, lcIdMin, lcIdMax });
  }, [platform, tags, minRating, maxRating, difficulty, filterMode, smartMode, lcTagMatch, lcAcceptanceMin, lcAcceptanceMax, lcIdMin, lcIdMax]);
  useEffect(() => { storage.set('excludeSolved', excludeSolved); }, [excludeSolved]);
  useEffect(() => { storage.set('showOnlySolved', showOnlySolved); }, [showOnlySolved]);
  useEffect(() => { storage.set('lcExcludeSolved', lcExcludeSolved); }, [lcExcludeSolved]);
  useEffect(() => { storage.set('lcShowOnlySolved', lcShowOnlySolved); }, [lcShowOnlySolved]);
  useEffect(() => { storage.set('sidebar_width', sidebarWidth); }, [sidebarWidth]);

  const startSidebarResize = useCallback((event) => {
    if (window.innerWidth <= 768) return;

    event.preventDefault();
    const startX = event.clientX;
    const startWidth = sidebarWidth;
    document.body.classList.add('sidebar-resizing');

    const resize = (moveEvent) => {
      const nextWidth = startWidth + moveEvent.clientX - startX;
      setSidebarWidth(Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, nextWidth)));
    };
    const stopResize = () => {
      document.body.classList.remove('sidebar-resizing');
      window.removeEventListener('pointermove', resize);
      window.removeEventListener('pointerup', stopResize);
    };

    window.addEventListener('pointermove', resize);
    window.addEventListener('pointerup', stopResize, { once: true });
  }, [sidebarWidth]);

  const adjustSidebarWidth = useCallback((delta) => {
    setSidebarWidth(width => Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, width + delta)));
  }, []);

  const changePlatform = useCallback(p => {
    setPlatform(p); setTags([]); setDifficulty(null); setFilterMode('none'); clear();
    if (mainRef.current) mainRef.current.scrollTop = 0;
  }, [clear]);

  const changeDifficulty = useCallback(vals => {
    if (vals.minRating !== undefined) { setMinRating(vals.minRating); setMaxRating(vals.maxRating); }
    if ('difficulty' in vals) setDifficulty(vals.difficulty);
  }, []);

  const buildPayload = useCallback(() => ({
    platform, tags,
    ...(platform === 'leetcode' ? { tagMatch: lcTagMatch, acceptanceRange: lcAcceptance.value, questionIdRange: lcId.value } : {}),
    ...(platform === 'codeforces' ? { minRating, maxRating } : { difficulty }),
    filterMode: platform === 'codeforces' ? filterMode : 'none',
    friendHandles: platform === 'codeforces' ? friends : [],
    ...(platform === 'codeforces' && userHandle.status === 'ok' ? { userHandle: userHandle.handle } : {}),
    smartMode: smartMode && platform === 'codeforces',
    lastRating: getLastRating(),
    ...(platform === 'codeforces' && userHandle.status === 'ok' && userHandle.solvedIds.size > 0
      ? {
        ...(excludeSolved ? { excludeUserSolved: Array.from(userHandle.solvedIds) } : {}),
        ...(showOnlySolved ? { showOnlyUserSolved: Array.from(userHandle.solvedIds) } : {}),
      }
      : {}),
    ...(platform === 'leetcode' && userHandle.lcStatus === 'ok' && userHandle.lcSolvedSlugs.size > 0
      ? {
        ...(lcExcludeSolved ? { excludeUserSolvedSlugs: Array.from(userHandle.lcSolvedSlugs) } : {}),
        ...(lcShowOnlySolved ? { showOnlyUserSolvedSlugs: Array.from(userHandle.lcSolvedSlugs) } : {}),
      }
      : {}),
    ...(platform === 'gfg'
      ? {
        companies: gfgCompanies,
        ...(gfg.isConnected && gfg.solvedSlugs.size > 0
          ? {
            ...(gfgFilters.excludeSolved ? { excludeUserSolvedSlugs: Array.from(gfg.solvedSlugs) } : {}),
            ...(gfgFilters.onlySolved ? { showOnlyUserSolvedSlugs: Array.from(gfg.solvedSlugs) } : {}),
          }
          : {}),
      }
      : {}),
  }), [platform, tags, minRating, maxRating, difficulty, filterMode, friends, smartMode, userHandle, excludeSolved, showOnlySolved, lcExcludeSolved, lcShowOnlySolved, lcTagMatch, lcAcceptanceMin, lcAcceptanceMax, lcIdMin, lcIdMax, gfgCompanies, gfg.isConnected, gfg.solvedSlugs, gfgFilters]);

  const handlePick = useCallback(() => {
    if (ready) { setReattemptId(null); pick(buildPayload()); }
  }, [ready, pick, buildPayload]);
  const handleDaily = useCallback(() => {
    if (platform === 'leetcode') fetchDaily({ platform });
    else if (ready) fetchDaily(buildPayload());
  }, [platform, ready, fetchDaily, buildPayload]);
  const handleSuggestAnyway = useCallback(() => {
    if (ready) pick({ ...buildPayload(), ignoreFilterMode: true });
  }, [ready, pick, buildPayload]);

  useEffect(() => {
    const fn = e => {
      if (activePanel !== 'discover' || !ready || loading || e.defaultPrevented) return;
      if (e.key !== 'Enter' || e.repeat || e.isComposing) return;
      if (e.target.isContentEditable || e.target.closest('input, textarea, select, button, a, [role="button"]')) return;
      handlePick();
    };
    window.addEventListener('keydown', fn);
    return () => window.removeEventListener('keydown', fn);
  }, [activePanel, handlePick, ready, loading]);

  // Scroll main back to top when panel switches — stable reference via useCallback
  useEffect(() => {
    if (activePanel === 'gauntlet' && mainRef.current) mainRef.current.scrollTop = 0;
  }, [activePanel, gauntlet.state.phase]);

  const switchPanel = useCallback((p) => {
    setProfileId(p === 'profile' ? profile.id : null);
    setActivePanel(p);
    if (mainRef.current) mainRef.current.scrollTop = 0;
    // Keep sidebar open on mobile — let user close it manually with menu button
    // This allows smooth navigation between Discover, Profile, and History without sidebar closing
  }, [profile.id]);

  // ── Re-attempt: switch to Discover, show banner, fetch the specific problem ──
  const handleReattempt = useCallback((historyId) => {
    setReattemptId(historyId);
    switchPanel('discover');
    reattempt(historyId);
  }, [switchPanel, reattempt]);

  // Auto-dismiss re-attempt banner after problem loads
  useEffect(() => {
    if (reattemptId && problem && !loading) {
      const t = setTimeout(() => setReattemptId(null), 5000);
      return () => clearTimeout(t);
    }
  }, [reattemptId, problem, loading]);

  const hasFriends = friends.length > 0 && platform === 'codeforces';
  const diffBadge = platform === 'codeforces'
    ? (minRating === maxRating ? `=${minRating}` : `${minRating}–${maxRating}`)
    : difficulty || 'any';
  const hintText = !hasPlatform
    ? 'Select a platform to begin'
    : platform === 'leetcode' && (!lcAcceptance.valid || !lcId.valid)
      ? 'Check the LeetCode filter ranges'
    : !hasDifficulty
      ? 'Set a valid rating range'
      : null;
  const showHero = !problem && !error;
  const applyPreset = useCallback(({ vals, tags: presetTags }) => {
    changeDifficulty(vals);
    setTags(presetTags);
    if (platform === 'codeforces') setSmartMode(false);
  }, [changeDifficulty, platform]);
  const excludeActive = platform === 'leetcode'
    ? lcExcludeSolved && userHandle.lcStatus === 'ok'
    : platform === 'gfg'
      ? gfgFilters.excludeSolved && gfg.isConnected
      : excludeSolved && userHandle.status === 'ok';
  const onlyActive = platform === 'leetcode'
    ? lcShowOnlySolved && userHandle.lcStatus === 'ok'
    : platform === 'gfg'
      ? gfgFilters.onlySolved && gfg.isConnected
      : showOnlySolved && userHandle.status === 'ok';
  const activeHandle = platform === 'leetcode'
    ? (userHandle.lcStatus === 'ok' ? `@${userHandle.lcHandle}` : null)
    : platform === 'gfg'
      ? (gfg.isConnected ? `@${gfg.handle}` : null)
      : (userHandle.status === 'ok' ? `@${userHandle.handle}` : null);

  const solvedMode = onlyActive ? 'solved' : excludeActive ? 'unsolved' : 'all';

  function changeSolvedMode(mode) {
    const exclude = mode === 'unsolved';
    const only = mode === 'solved';
    if (platform === 'gfg') {
      setGfgFilters({ excludeSolved: exclude, onlySolved: only });
    } else if (platform === 'leetcode') {
      setLcExcludeSolved(exclude);
      setLcShowOnlySolved(only);
    } else {
      setExcludeSolved(exclude);
      setShowOnlySolved(only);
    }
  }

  const loadGfgProblem = useCallback((p) => {
    setPlatform('gfg');
    setActivePanel('discover');
    loadProblem({ ...p, platform: 'gfg' });
    if (mainRef.current) mainRef.current.scrollTop = 0;
  }, [loadProblem]);

  const startLoopFor = useCallback((company) => {
    setPlatform('gfg');
    setActivePanel('gauntlet');
    if (gauntlet.state.phase !== 'running') gauntlet.start(company);
    if (mainRef.current) mainRef.current.scrollTop = 0;
  }, [gauntlet]);

  /* ── Sidebar filter content — rendered as JSX, not as a component type ── */
  const filterContentJSX = (
    <div style={{ padding: '4px 18px 24px' }}>
      <Section title="Platform">
        <PlatformSelector value={platform} onChange={changePlatform} />
        {hasPlatform && activeHandle && (
          <>
            <fieldset className="solved-filter">
              <legend>Solve status</legend>
              <div>
                {['All', 'Unsolved', 'Solved'].map(label => {
                  const mode = label.toLowerCase();
                  return (
                    <label key={mode}>
                      <input type="radio" name="solve-status" value={mode}
                        checked={solvedMode === mode} onChange={() => changeSolvedMode(mode)} />
                      <span>{label}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
            {(onlyActive || excludeActive) && platform === 'leetcode' &&
              <small className="solved-note">Based on recent accepted submissions only.</small>}
            {(onlyActive || excludeActive) && platform === 'gfg' && gfg.listComplete === false &&
              <small className="solved-note">Only publicly visible solves are included.</small>}
          </>
        )}
      </Section>
      <Section title={platform === 'codeforces' ? 'Rating Range' : 'Difficulty'} badge={diffBadge}>
        <DifficultySelector
          platform={platform} minRating={minRating} maxRating={maxRating}
          difficulty={difficulty} onChange={changeDifficulty}
        />
        {!hasDifficulty && hasPlatform && platform === 'codeforces' && (
          <p style={{ marginTop: 8, fontSize: 11, color: 'var(--orange)', fontFamily: 'var(--mono)', display: 'flex', alignItems: 'center', gap: 5 }}>
            <AlertCircle size={13} strokeWidth={2} />
            Valid range required (max ≥ min, min ≥ 800)
          </p>
        )}
      </Section>
      <Section title="Topics & Tags" badge={tags.length || undefined}>
        <TagSelector platform={platform} selectedTags={tags} onChange={setTags} tagMatch={lcTagMatch} />
        {platform === 'leetcode' && tags.length > 1 && (
          <fieldset className="lc-topic-match">
            <legend>Match topics</legend>
            {['any', 'all'].map(mode => (
              <label key={mode}><input type="radio" name="lc-tag-match" value={mode}
                checked={lcTagMatch === mode} onChange={() => setLcTagMatch(mode)} />
                <span>{mode === 'any' ? 'Any topic' : 'All topics'}</span>
              </label>
            ))}
          </fieldset>
        )}
      </Section>
      {platform === 'leetcode' && (
        <Section title="Acceptance Rate" badge={lcAcceptance.value ? 'filtered' : undefined}>
          <div className="lc-range">
            <label>Minimum %<input type="number" inputMode="decimal" min="0" max="100" step="any"
              value={lcAcceptanceMin} onChange={event => setLcAcceptanceMin(event.target.value)} aria-invalid={!lcAcceptance.valid} placeholder="0" /></label>
            <span aria-hidden="true">–</span>
            <label>Maximum %<input type="number" inputMode="decimal" min="0" max="100" step="any"
              value={lcAcceptanceMax} onChange={event => setLcAcceptanceMax(event.target.value)} aria-invalid={!lcAcceptance.valid} placeholder="100" /></label>
          </div>
          <p className="lc-acceptance-note" role={!lcAcceptance.valid ? 'alert' : undefined}>{!lcAcceptance.valid ? 'Use 0–100, with minimum no greater than maximum.' :
            lcAcceptance.value ? 'Problems without a known rate are excluded.' : 'Optional. Leave blank for any rate.'}</p>
        </Section>
      )}
      {platform === 'leetcode' && (
        <Section title="Question ID" badge={lcId.value ? 'filtered' : undefined}>
          <div className="lc-range">
            <label>From<input type="number" inputMode="numeric" min="1" step="1" value={lcIdMin}
              onChange={event => setLcIdMin(event.target.value)} aria-invalid={!lcId.valid} placeholder="Any" /></label>
            <span aria-hidden="true">–</span>
            <label>To<input type="number" inputMode="numeric" min="1" step="1" value={lcIdMax}
              onChange={event => setLcIdMax(event.target.value)} aria-invalid={!lcId.valid} placeholder="Any" /></label>
          </div>
          <p className="lc-acceptance-note" role={!lcId.valid ? 'alert' : undefined}>{!lcId.valid ? 'Use positive whole numbers, from low to high.' : 'Optional. Matches numeric LeetCode question IDs.'}</p>
        </Section>
      )}
      {platform === 'gfg' && (
        <Section title="Companies" badge={gfgCompanies.length || undefined}>
          <CompanyPicker value={gfgCompanies} onChange={setGfgCompanies} />
        </Section>
      )}
      {platform === 'codeforces' && (
        <Section title="Friend Filter">
          <FilterModeSelector value={filterMode} onChange={setFilterMode} disabled={!hasFriends} hasHandle={userHandle.status === 'ok'} />
        </Section>
      )}
      {platform === 'codeforces' && (
        <Section title="Smart Mode">
          <SmartModeToggle enabled={smartMode} onChange={setSmartMode} />
        </Section>
      )}
      {platform === 'codeforces' && (
        <Section title="Friends" badge={friends.length || undefined}>
          <FriendsPanel handles={friends} onChange={setFriends} />
        </Section>
      )}
    </div>
  );

  /* ── Sidebar — rendered as stable JSX inline, never as a dynamic component type ── */
  const sidebarJSX = (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }} className="sidebar-anim">

      {/* Mobile-only drawer header — clear context when drawer is opened on phones */}
      <div className="drawer-mobile-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
          <SlidersHorizontal size={16} strokeWidth={2} color="var(--primary)" />
          <span style={{ fontSize: 14, fontWeight: 800, color: 'var(--t1)', letterSpacing: '-.01em' }}>Filters</span>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="Close filters"
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            width: 36, height: 36, borderRadius: 10,
            background: 'var(--bg-el)', border: '1px solid var(--b1)',
            color: 'var(--t2)', cursor: 'pointer', transition: 'all .15s ease',
          }}
        >
          <X size={16} strokeWidth={2} />
        </button>
      </div>

      {/* Nav — hidden on mobile (bottom tab bar handles primary nav) */}
      <nav className="sidebar-nav-block" style={{ padding: '4px 10px 8px', flexShrink: 0, borderBottom: '1px solid var(--b0)' }}>
        <div className="nav-divider">Menu</div>
        {[
          { id: 'discover', label: 'Discover', Icon: Compass },
          { id: 'gauntlet', label: 'Gauntlet', Icon: Swords, badge: gauntlet.state.phase === 'running' ? 'Live' : null },
          {
            id: 'profile', label: 'My Profile', Icon: User,
            badge: connectedCount ? `${connectedCount} connected` : null
          },
          {
            id: 'history', label: 'History', Icon: History,
            badge: (() => { const h = storage.get('history', []); return h.length > 0 ? h.length : null; })()
          },
        ].map(item => (
          <button
            key={item.id}
            type="button"
            onClick={() => switchPanel(item.id)}
            className={`nav-item ${activePanel === item.id ? 'active' : ''}`}
              aria-current={activePanel === item.id ? 'page' : undefined}
          >
            <item.Icon size={16} strokeWidth={1.8} />
            <span className="nav-item-label">{item.label}</span>
            {item.badge && <span className="nav-badge">{item.badge}</span>}
          </button>
        ))}
      </nav>

      {/* Scrollable section content — use visibility toggling so components stay mounted */}
      <div className="sidebar-scroll" style={{ flex: 1, overflowY: 'auto' }}>
        <div style={{ display: activePanel === 'discover' ? 'block' : 'none' }}>
          {filterContentJSX}
        </div>

        <div className="hide-on-mobile" style={{ display: activePanel === 'profile' ? 'block' : 'none', padding: '0 18px 24px' }}>
          <ProfileNav accounts={accounts} selected={profile.id} onSelect={selectProfile} />
        </div>

        <div className="hide-on-mobile" style={{ display: activePanel === 'history' ? 'block' : 'none', padding: '0 18px 24px' }}>
          <div style={{ paddingTop: 4, paddingBottom: '12px' }}>
            <HistoryPanel onClear={() => setHistKey(k => k + 1)} onReattempt={handleReattempt} />
          </div>
        </div>
      </div>
    </div>
  );

  /* ── Render ──────────────────────────────────── */
  return (
    <div style={{
      display: 'flex', flexDirection: 'column',
      height: '100%', width: '100%',
      background: 'var(--bg)', fontFamily: 'var(--font)',
      overflow: 'hidden',
    }}>

      {/* TOP BAR */}
      <header style={{
        flexShrink: 0, height: 56,
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '0 22px',
        background: 'var(--bg-card)',
        borderBottom: '1px solid var(--b1)',
        boxShadow: '0 2px 8px rgba(0, 0, 0, 0.2)',
        zIndex: 50,
      }}>
        <button
          type="button"
          onClick={() => {
            // From Profile/History → return to Discover and open the sidebar/drawer.
            // From Discover → just toggle the sidebar/drawer.
            if (activePanel !== 'discover') switchPanel('discover');
            setMobileOpen(true);
          }}
          title="Go to Discover"
          style={{
            display: 'flex', alignItems: 'center', gap: 11,
            background: 'transparent', border: 'none', padding: 0,
            cursor: 'pointer', minWidth: 0,
          }}
        >
          <Logo size={26} />
          <span style={{ fontSize: 16, fontWeight: 900, letterSpacing: '-.04em', color: 'var(--t1)' }}>ForgeSolve</span>
          <span className="hide-on-mobile" style={{
            fontSize: 10, fontFamily: 'var(--mono)', padding: '3px 8px', borderRadius: 4,
            background: 'rgba(74, 74, 78, 0.23)', color: 'rgba(150, 150, 150, 0.7)', 
            border: '1px solid rgba(120, 120, 120, 0.45)', fontWeight: 600, letterSpacing: '0.3px'
          }}>beta</span>
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {/* Active handle pill in topbar — hidden on mobile */}
          {platform === 'leetcode' && userHandle.lcStatus === 'ok' && (
            <button type="button"
              className="hide-on-mobile"
              onClick={() => { if (typeof switchPanel === 'function') switchPanel('profile'); else setActivePanel('profile'); }}
              style={{
                alignItems: 'center', gap: 10, padding: '7px 16px',
                borderRadius: 12, fontSize: 13, fontFamily: 'var(--mono)', cursor: 'pointer',
                background: activePanel === 'profile' ? 'var(--bg-el)' : 'var(--bg-el)',
                border: `1px solid ${activePanel === 'profile' ? 'var(--orange)' : 'var(--b1)'}`,
                color: activePanel === 'profile' ? 'var(--orange)' : 'var(--t1)',
                transition: 'all .2s cubic-bezier(0.16, 1, 0.3, 1)',
                fontWeight: 800,
                boxShadow: activePanel === 'profile' ? '0 4px 12px rgba(0, 0, 0, 0.15)' : '0 2px 5px rgba(0,0,0,0.2)',
              }}
              onMouseEnter={e => { if (activePanel !== 'profile') { e.currentTarget.style.borderColor = 'var(--orange)'; e.currentTarget.style.color = 'var(--orange)'; e.currentTarget.style.transform = 'translateY(-1px)'; } }}
              onMouseLeave={e => { if (activePanel !== 'profile') { e.currentTarget.style.borderColor = 'var(--b1)'; e.currentTarget.style.color = 'var(--t1)'; e.currentTarget.style.transform = ''; } }}
            >
              <div style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--orange)', flexShrink: 0, boxShadow: '0 0 8px var(--orange)' }} />
              <span>@{userHandle.lcHandle}</span>
              <span style={{ color: 'var(--b2)', margin: '0 -2px' }}>|</span>
              <span style={{ fontFamily: 'var(--mono)', fontWeight: 800, color: activePanel === 'profile' ? 'var(--orange)' : 'var(--t2)' }} title="LeetCode Solved">
                {userHandle.lcSolvedCount.toLocaleString()} AC
              </span>
            </button>
          )}
          {platform === 'codeforces' && userHandle.status === 'ok' && (
            <button type="button"
              className="hide-on-mobile"
              onClick={() => { if (typeof switchPanel === 'function') switchPanel('profile'); else setActivePanel('profile'); }}
              style={{
                alignItems: 'center', gap: 10, padding: '7px 16px',
                borderRadius: 12, fontSize: 13, fontFamily: 'var(--mono)', cursor: 'pointer',
                background: activePanel === 'profile' ? 'var(--primary-bg)' : 'var(--bg-el)',
                border: `1px solid ${activePanel === 'profile' ? 'var(--primary)' : 'var(--b1)'}`,
                color: activePanel === 'profile' ? 'var(--primary)' : 'var(--t1)',
                transition: 'all .2s cubic-bezier(0.16, 1, 0.3, 1)',
                fontWeight: 800,
                boxShadow: activePanel === 'profile' ? '0 4px 12px rgba(0, 0, 0, 0.15)' : '0 2px 5px rgba(0,0,0,0.2)',
              }}
              onMouseEnter={e => { if (activePanel !== 'profile') { e.currentTarget.style.borderColor = 'var(--primary)'; e.currentTarget.style.color = 'var(--primary)'; e.currentTarget.style.transform = 'translateY(-1px)'; e.currentTarget.style.boxShadow = '0 4px 12px rgba(0, 0, 0, 0.15)'; } }}
              onMouseLeave={e => { if (activePanel !== 'profile') { e.currentTarget.style.borderColor = 'var(--b1)'; e.currentTarget.style.color = 'var(--t1)'; e.currentTarget.style.transform = ''; e.currentTarget.style.boxShadow = '0 2px 5px rgba(0,0,0,0.2)'; } }}
              onMouseDown={e => { e.currentTarget.style.transform = 'scale(0.96)'; }}
              onMouseUp={e => { e.currentTarget.style.transform = activePanel !== 'profile' ? 'translateY(-1px)' : ''; }}
            >
              <div style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--success)', flexShrink: 0, boxShadow: '0 0 8px var(--success)' }} />
              <span>@{userHandle.handle}</span>
              <span style={{ color: 'var(--b2)', margin: '0 -2px' }}>|</span>
              <span style={{ fontFamily: 'var(--mono)', fontWeight: 800, color: activePanel === 'profile' ? 'var(--primary)' : 'var(--t2)' }} title="Problems Solved">
                {userHandle.solvedCount.toLocaleString()} AC
              </span>
            </button>
          )}
          <StreakBadge />
          {/* Mobile toggle — visible on Discover panel only (filters live there) */}
          <button
            type="button"
            id="mob-toggle"
            className={activePanel === 'discover' ? '' : 'hidden-mobile-toggle'}
            onClick={() => setMobileOpen(v => !v)}
            aria-label={mobileOpen ? 'Close filters' : 'Open filters'}
            style={{
              display: 'none', alignItems: 'center', gap: 6,
              minHeight: 40, minWidth: 44,
              padding: '8px 13px', borderRadius: 10, cursor: 'pointer',
              background: mobileOpen ? 'var(--primary-bg)' : 'var(--bg-el)',
              border: `1px solid ${mobileOpen ? 'var(--primary)' : 'var(--b1)'}`,
              color: mobileOpen ? 'var(--primary)' : 'var(--t2)',
              fontSize: 12, fontFamily: 'var(--mono)', fontWeight: 700,
              transition: 'all .15s',
            }}
          >{mobileOpen
            ? <><X size={17} strokeWidth={2} /> close</>
            : <><SlidersHorizontal size={16} strokeWidth={2} /> filters</>
          }</button>
        </div>
      </header>

      {/* BODY */}
      <div style={{ flex: 1, overflow: 'hidden', display: 'flex', position: 'relative' }}>

        {/* Mobile scrim — visual backdrop behind drawer */}
        <div
          className={`mob-scrim ${mobileOpen ? 'open' : ''}`}
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />

        {/* Sidebar */}
        <aside id="sidebar"
          onClick={e => e.stopPropagation()}
          onTouchStart={e => e.stopPropagation()}
          style={{
            width: sidebarWidth, flexShrink: 0,
            borderRight: '1px solid var(--b0)',
            background: 'var(--bg)',
            height: '100%', overflowY: 'auto',
            transition: 'transform .3s cubic-bezier(.16,1,.3,1)',
            WebkitTouchCallout: 'none',
            WebkitUserSelect: 'none',
          }}>
          {sidebarJSX}
        </aside>
        <div
          className="sidebar-resizer"
          role="separator"
          aria-label="Resize filters sidebar"
          aria-orientation="vertical"
          aria-valuemin={SIDEBAR_MIN_WIDTH}
          aria-valuemax={SIDEBAR_MAX_WIDTH}
          aria-valuenow={sidebarWidth}
          tabIndex={0}
          onPointerDown={startSidebarResize}
          onKeyDown={(event) => {
            if (event.key === 'ArrowLeft') { event.preventDefault(); adjustSidebarWidth(-16); }
            if (event.key === 'ArrowRight') { event.preventDefault(); adjustSidebarWidth(16); }
            if (event.key === 'Home') { event.preventDefault(); setSidebarWidth(SIDEBAR_MIN_WIDTH); }
            if (event.key === 'End') { event.preventDefault(); setSidebarWidth(SIDEBAR_MAX_WIDTH); }
          }}
        >
          <span />
        </div>

        {/* Main content */}
        <main ref={mainRef}
          className="main-pad-mobile"
          style={{
            flex: 1, height: '100%', overflowY: 'auto', overflowX: 'hidden',
            backgroundColor: 'var(--bg)',
            WebkitTapHighlightColor: 'transparent',
            WebkitUserSelect: 'none',
          }}
        >
          <div className={activePanel === 'discover' ? 'discover-content' : undefined} style={{
            maxWidth: 680, width: '100%', margin: '0 auto',
            padding: '32px 28px 56px',
            display: 'flex', flexDirection: 'column', gap: 20, minHeight: '100%',
          }}>

            {/* ── DISCOVER panel ── */}
            {activePanel === 'discover' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }} className="panel-in">

                {gauntlet.state.phase === 'running' && (
                  <button type="button" className="gt-return" onClick={() => switchPanel('gauntlet')}>
                    <Swords size={16} /> Return to Gauntlet <span>{mmss(gauntlet.remaining)} left</span>
                  </button>
                )}
                <ForgeConsole
                  compact={!showHero}
                  platform={platform}
                  minRating={minRating}
                  maxRating={maxRating}
                  difficulty={difficulty}
                  tags={tags}
                  filterMode={filterMode}
                  smartMode={smartMode && platform === 'codeforces'}
                  excludeActive={excludeActive}
                  onlyActive={onlyActive}
                  lcTagMatch={lcTagMatch}
                  lcAcceptance={lcAcceptance.value}
                  lcIdRange={lcId.value}
                  handleLabel={activeHandle}
                  ready={ready}
                  hasPlatform={hasPlatform}
                  hintText={hintText}
                  loading={loading}
                  onPick={handlePick}
                  onDaily={handleDaily}
                  onPreset={applyPreset}
                  armory={armory.items}
                  problem={!error ? problem : null}
                  session={forge}
                  onReveal={() => setForgeRevealShown(true)}
                  problemShortcut={problem && (
                    <div className="forge-problem-shortcut">
                      <span><small>Current problem</small><strong>{problem.name}</strong></span>
                      <button type="button" disabled={!problem.url} onClick={openCurrentProblem}>{forge.status === 'idle' ? 'Solve this' : 'Open again'}</button>
                    </div>
                  )}
                  dailyCard={platform === 'gfg' ? (
                    <PotdHub
                      potd={potd}
                      handle={gfg.isConnected ? gfg.handle : ''}
                      onForge={loadGfgProblem}
                    />
                  ) : platform === 'leetcode' ? (
                    <LeetCodePotd
                      handle={userHandle.lcStatus === 'ok' ? userHandle.lcHandle : ''}
                      solvedSlugs={userHandle.lcSolvedSlugs}
                      onForge={loadProblem}
                    />
                  ) : null}
                />

                {/* Re-attempt banner — shown when retrying a problem from history */}
                {reattemptId && (
                  <div style={{
                    display: 'flex', alignItems: 'center', gap: 10,
                    padding: '10px 14px', borderRadius: 10,
                    background: 'var(--primary-bg)',
                    border: '1px solid var(--primary)',
                    animation: 'fadeUp 0.3s ease both',
                  }}>
                    <Swords size={16} strokeWidth={2} color="var(--primary)" style={{ flexShrink: 0 }} />
                    <span style={{
                      flex: 1, fontSize: 12, fontFamily: 'var(--mono)', color: 'var(--primary)', fontWeight: 700,
                    }}>
                      Re-attempting{' '}
                      <span style={{ color: 'var(--t1)' }}>
                        {reattemptId.includes(':') ? reattemptId.split(':').slice(1).join(':') : reattemptId}
                      </span>
                    </span>
                    <button type="button" onClick={() => setReattemptId(null)} style={{
                      background: 'none', border: 'none', cursor: 'pointer',
                      color: 'var(--primary)', fontSize: 16, lineHeight: 1, padding: '2px 6px',
                      opacity: 0.6, borderRadius: 4,
                    }}
                      onMouseEnter={e => e.currentTarget.style.opacity = '1'}
                      onMouseLeave={e => e.currentTarget.style.opacity = '0.6'}
                    >×</button>
                  </div>
                )}

                {/* Result */}
                <div style={{ flex: 1 }}>
                  {loading && !showHero && <Skeleton />}
                  {!loading && error && (
                    <ErrorMessage message={error} onRetry={handlePick}
                      noFriendMatch={noFriendMatch}
                      onSuggestAnyway={noFriendMatch ? handleSuggestAnyway : undefined}
                      suggestions={noFriendMatch
                        ? ["Friends haven't attempted any problem matching these filters", "Try adding more friends or broadening your rating range"]
                        : platform === 'leetcode'
                          ? ['Widen the acceptance or question ID range', 'Remove a topic or choose “Any topic”', 'Some problems have no acceptance rate']
                          : ['Widen the rating range', 'Remove some tag filters', 'Clear your history']
                      }
                    />
                  )}
                  {!loading && !error && problem && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                      <ForgeStagePanel
                        problem={problem}
                        session={forge}
                        trophies={armory.items}
                        handleLabel={rawHandle ? `@${rawHandle}` : null}
                        onNext={handlePick}
                        shown={forgeRevealShown}
                      />
                      <FriendMatchNote meta={meta} />
                      <ProblemCard
                        key={`${problem.id}-${histKey}`}
                        problem={problem} meta={meta}
                        onPickAgain={handlePick}
                        onSolveStart={forge.start}
                        isOpened={forge.status !== 'idle'}
                        onOpenProblem={openCurrentProblem}
                        userSolvedIds={userHandle.status === 'ok' ? userHandle.solvedIds : null}
                        userHandle={userHandle.status === 'ok' ? userHandle.handle : null}
                        lcSolvedSlugs={userHandle.lcStatus === 'ok' ? userHandle.lcSolvedSlugs : null}
                        gfgSolvedSlugs={gfg.isConnected ? gfg.solvedSlugs : null}
                      />
                    </div>
                  )}
                </div>
                {!showHero && (
                  <QuickRecipes
                    compact platform={platform} minRating={minRating} maxRating={maxRating}
                    difficulty={difficulty} tags={tags} smartMode={smartMode && platform === 'codeforces'}
                    mods={[
                      platform === 'codeforces' && filterMode !== 'none' && filterModeLabel(filterMode),
                      smartMode && platform === 'codeforces' && 'smart',
                      excludeActive && 'skip solved', onlyActive && 'only solved',
                      platform === 'leetcode' && tags.length > 1 && lcTagMatch === 'all' && 'all topics',
                      platform === 'leetcode' && lcAcceptance.value && `acceptance ${lcAcceptance.value.min ?? 0}–${lcAcceptance.value.max ?? 100}%`,
                      platform === 'leetcode' && lcId.value && `ID ${lcId.value.min ?? 'any'}–${lcId.value.max ?? 'any'}`,
                    ].filter(Boolean)}
                    loading={loading} onPreset={applyPreset}
                  />
                )}
              </div>
            )}

            {/* ── GAUNTLET panel ── */}
            {activePanel === 'gauntlet' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }} className="panel-in">
                <GauntletPanel
                  g={gauntlet}
                  companies={gfgCompanyList}
                  handle={gfg.isConnected ? gfg.handle : ''}
                  defaultCompany={gfgTargets[0]}
                  onForge={loadGfgProblem}
                />
              </div>
            )}

            {/* ── PROFILE panel ── */}
            {activePanel === 'profile' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }} className="panel-in">
                <HandlePanel accounts={accounts} account={profile} onSelect={selectProfile}>
                  <GfgInsightsPanel
                    insights={insights}
                    targets={gfgTargets}
                    onToggleTarget={toggleTarget}
                    onStartGauntlet={startLoopFor}
                    onForge={loadGfgProblem}
                  />
                </HandlePanel>
              </div>
            )}

            {/* ── HISTORY panel ── */}
            {activePanel === 'history' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }} className="panel-in">
                <div>
                  <h2 style={{ fontSize: 24, fontWeight: 900, letterSpacing: '-.03em', color: 'var(--t1)', marginBottom: 6 }}>
                    History
                  </h2>
                  <p style={{ fontSize: 13, color: 'var(--t3)', lineHeight: 1.6 }}>
                    Find a problem you discovered and give it another try.
                  </p>
                </div>
                <HistoryPanel onClear={() => setHistKey(k => k + 1)} onReattempt={handleReattempt} forceOpen />
              </div>
            )}

          </div>

          <footer className="site-footer">
            <div className="site-footer-inner">
              <div className="site-footer-row">
                <div>
                  <button type="button" className="site-footer-brand" onClick={() => switchPanel('discover')} aria-label="ForgeSolve, go to Discover">
                    <Logo size={28} />
                    <span className="site-footer-wordmark">ForgeSolve</span>
                  </button>
                  <p className="site-footer-description">A little progress, every problem.</p>
                </div>
                <nav className="site-footer-links" aria-label="Creator profiles">
                <a
                  href="https://github.com/PranshuPujara"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="GitHub profile"
                >
                  <GithubMark size={14} /> GitHub
                </a>
                <a
                  href="https://www.linkedin.com/in/pranshu-pujara-2a0564376/"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="LinkedIn profile"
                >
                  <LinkedinMark size={14} /> LinkedIn
                </a>
                </nav>
              </div>
              <div className="site-footer-meta">
                <span>© 2026 Pranshu Pujara</span>
                <span>Built for problem solvers</span>
              </div>
            </div>
          </footer>
        </main>
      </div>

      {/* Mobile bottom tab bar — primary nav on phones (replaces sidebar nav) */}
      <nav className="mob-nav" aria-label="Primary">
        <div className="mob-nav-row">
          {[
            { id: 'discover', label: 'Discover', Icon: Compass },
            { id: 'gauntlet', label: 'Gauntlet', Icon: Swords },
            { id: 'profile',  label: 'Profile',  Icon: User },
            { id: 'history',  label: 'History',  Icon: History },
          ].map(item => {
            const active = activePanel === item.id;
            const histCount = item.id === 'history'
              ? (() => { const h = storage.get('history', []); return h.length; })()
              : 0;
            const showHandleDot = item.id === 'profile' && connectedCount > 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => { switchPanel(item.id); if (mobileOpen) setMobileOpen(false); }}
                className={`mob-nav-btn ${active ? 'active' : ''}`}
                aria-current={active ? 'page' : undefined}
                aria-label={item.label}
              >
                <span className="mob-nav-icon-wrap">
                  <item.Icon size={20} strokeWidth={1.9} />
                  {item.id === 'history' && histCount > 0 && (
                    <span className="mob-nav-badge">{histCount > 99 ? '99+' : histCount}</span>
                  )}
                  {showHandleDot && <span className="mob-nav-dot" />}
                </span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Mobile overlay */}
      <style>{`
        /* Remove blue tap highlight on mobile */
        * {
          -webkit-tap-highlight-color: transparent !important;
        }
        
        @media(max-width:768px){
          #mob-toggle{display:flex!important}
          /* Hide profile pill on mobile to prevent menu button from being squeezed */
          header div:last-child button:not(#mob-toggle){display:none!important}
          #sidebar{
            position:fixed!important;top:50px!important;left:0!important;bottom:0!important;
            z-index:45!important;width:340px!important;
            transform:${mobileOpen ? 'translateX(0)' : 'translateX(-100%)'}!important;
            transition:transform .25s cubic-bezier(.16,1,.3,1)!important;
            box-shadow:${mobileOpen ? '4px 0 40px #00000090' : 'none'}!important;
          }
        }
      `}
      </style>
    </div>
  );
}
