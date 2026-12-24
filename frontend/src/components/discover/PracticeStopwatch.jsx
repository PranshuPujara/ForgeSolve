import { useEffect, useState } from 'react';
import { Pause, Play, RotateCcw, Timer } from 'lucide-react';
import { storage } from '../../utils/localStorage';
import { fmtTime } from '../forge/geometry';

const KEY = 'practice_stopwatch';
const elapsedAt = (clock, now) => clock.elapsed + (clock.running ? Math.max(0, now - clock.startedAt) : 0);

export function PracticeStopwatch({ problemId, sessionStart, status }) {
  const [clock, setClock] = useState(() => {
    const saved = storage.get(KEY, null);
    return saved?.problemId === problemId && saved.sessionStart === sessionStart && Number.isFinite(saved.elapsed) && Number.isFinite(saved.startedAt)
      ? saved : { problemId, sessionStart, elapsed: Math.max(0, Date.now() - sessionStart), startedAt: Date.now(), running: status === 'forging' };
  });
  const [now, setNow] = useState(Date.now);
  useEffect(() => { storage.set(KEY, clock); }, [clock]);
  useEffect(() => {
    if (!clock.running) return undefined;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [clock.running]);
  useEffect(() => {
    if (status === 'accepted') {
      const timestamp = Date.now();
      setNow(timestamp);
      setClock(current => current.running
        ? { ...current, elapsed: elapsedAt(current, timestamp), running: false }
        : current);
    }
  }, [status]);
  const toggle = () => {
    const timestamp = Date.now();
    setNow(timestamp);
    setClock(current => current.running
      ? { ...current, elapsed: elapsedAt(current, timestamp), running: false }
      : { ...current, startedAt: timestamp, running: true });
  };
  const restart = () => {
    const timestamp = Date.now();
    setNow(timestamp);
    setClock(current => ({ ...current, elapsed: 0, startedAt: timestamp }));
  };
  return (
    <section className="practice-clock" aria-label="Personal stopwatch">
      <div className="practice-clock-readout">
        <Timer size={18} aria-hidden="true" />
        <span><small>Personal stopwatch</small><strong>{fmtTime(elapsedAt(clock, now) / 1000)}</strong></span>
      </div>
      <div className="practice-clock-actions">
        <button type="button" onClick={toggle} disabled={status !== 'forging'}
          aria-label={clock.running ? 'Pause stopwatch' : 'Resume stopwatch'}>
          {clock.running ? <Pause size={16} /> : <Play size={16} />}
          <span>{clock.running ? 'Pause' : 'Resume'}</span>
        </button>
        <button type="button" onClick={restart} disabled={status !== 'forging'} aria-label="Restart stopwatch">
          <RotateCcw size={16} /> <span>Restart</span>
        </button>
      </div>
      <p>Forge grade uses session time.</p>
    </section>
  );
}
