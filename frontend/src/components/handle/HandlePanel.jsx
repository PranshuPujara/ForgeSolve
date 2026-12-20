import { useState } from 'react';
import { BarChart2, Braces, Binary, ChevronRight, Check, RefreshCw } from 'lucide-react';
import { ProfileStats } from './ProfileStats';
import './profile.css';

export function profileAccounts(user, gfg) {
  return [
    {
      id: 'codeforces', name: 'Codeforces', Icon: BarChart2,
      handle: user.handle, status: user.status, error: user.errorMsg,
      count: user.solvedCount, stats: user.stats, loading: user.statsLoading,
      connect: user.fetchSolved, disconnect: user.clearHandle, refresh: user.refreshStats,
      description: 'Track your rating, strongest topics and monthly solves.',
    },
    {
      id: 'leetcode', name: 'LeetCode', Icon: Braces,
      handle: user.lcHandle, status: user.lcStatus, error: user.lcError,
      count: user.lcSolvedCount, stats: user.lcStats, loading: user.lcStatsLoading,
      connect: user.fetchLcSolved, disconnect: user.clearLcHandle, refresh: user.refreshLcStats,
      description: 'See solves by difficulty and revisit recent acceptances.',
    },
    {
      id: 'gfg', name: 'GeeksforGeeks', Icon: Binary,
      ...gfg, count: gfg.solvedCount,
      description: 'Follow your streak, set targets and start a gauntlet.',
    },
  ];
}

export function ProfileNav({ accounts, selected, onSelect }) {
  return (
    <nav className="profile-nav" aria-label="Choose account">
      <p className="lbl">Accounts</p>
      {accounts.map(({ id, Icon, name, status, handle }) => (
        <button type="button" key={id} aria-pressed={selected === id} onClick={() => onSelect(id)}>
          <Icon size={19} />
          <span>{name}<small>{status === 'ok' ? '@' + handle : status === 'loading' ? 'Checking...' : 'Not connected'}</small></span>
          <ChevronRight size={16} />
        </button>
      ))}
    </nav>
  );
}

function ConnectForm({ account }) {
  const { id, name, handle, status, connect, description, error } = account;
  const [draft, setDraft] = useState(handle || '');
  const busy = status === 'loading';
  const failed = status === 'error';
  return (
    <form onSubmit={event => {
      event.preventDefault();
      if (!busy && draft.trim()) connect(draft.trim());
    }}>
      <p>{description}</p>
      <div className="profile-form">
        <input id={'handle-' + id} aria-label={name + ' username'} placeholder="Public username"
          autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off"
          value={draft} onChange={event => setDraft(event.target.value)} disabled={busy}
          aria-invalid={failed} aria-describedby={failed ? id + '-error' : undefined} />
        <button className="profile-primary" disabled={busy || !draft.trim()}>
          {busy ? 'Checking...' : 'Connect'}
        </button>
      </div>
      {failed && <p role="alert" id={id + '-error'}>{error || 'Unable to connect. Please try again.'}</p>}
      {busy && error && <p role="status">{error}</p>}
    </form>
  );
}

function ConnectedAccount({ account, children }) {
  const { id, name, count, stats, loading, refresh, disconnect } = account;
  const [confirm, setConfirm] = useState(false);
  const busy = loading;
  return (
    <>
      {id === 'gfg'
        ? <><p>{count.toLocaleString()} visible solves</p>{children}</>
        : <ProfileStats stats={stats} loading={loading} platform={id} />}
      <div className="profile-actions">
        {confirm ? <>
          <span>Disconnect {name}?</span>
          <button type="button" onClick={() => setConfirm(false)}>Cancel</button>
          <button type="button" className="profile-danger" onClick={disconnect}>Yes, disconnect</button>
        </> : <>
          <button type="button" disabled={busy} onClick={refresh}>
            <RefreshCw size={14} /> {busy ? 'Updating...' : id === 'gfg' ? 'Refresh solves' : 'Refresh stats'}
          </button>
          <button type="button" disabled={busy} onClick={() => setConfirm(true)}>Disconnect</button>
        </>}
      </div>
    </>
  );
}

export function HandlePanel({ accounts, account, onSelect, children }) {
  const { id, name, handle, status, Icon } = account;
  const connected = accounts.filter(a => a.status === 'ok').length;
  return (
    <div className="profile-page">
      <header className="profile-intro">
        <h1>My <em>profile</em></h1>
        <span role="status">{connected} of {accounts.length} connected</span>
      </header>
      <nav className="profile-picker" aria-label="Choose account">
        {accounts.map(a => (
          <button type="button" key={a.id} aria-pressed={id === a.id}
            onClick={() => onSelect(a.id)}>
            {a.id === 'gfg' ? 'GFG' : a.name}
          </button>
        ))}
      </nav>
      <section key={id} className="profile-account" aria-label={name}>
        <header>
          <Icon size={22} />
          <h2>{name}</h2>
        </header>
        {status === 'ok' ? <>
          <div className="profile-identity">
            {account.stats?.avatar && <img alt="" src={account.stats.avatar} onError={e => { e.currentTarget.hidden = true; }} />}
            <strong>@{handle}</strong>
            <Check size={16} aria-label="Connected" />
          </div>
          <ConnectedAccount account={account}>{children}</ConnectedAccount>
        </> : <>
          <ConnectForm account={account} />
          <p>Use your public username. No password needed.</p>
        </>}
      </section>
    </div>
  );
}
