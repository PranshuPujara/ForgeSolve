import { useEffect, useMemo, useRef, useState } from 'react';
import { GRADES, STAGES, stageIndex } from './geometry';
import { createForgeAudio } from './forgeAudio';

/** Everything that is NOT drawing: the speech line, sound toggle (+ persisted choice), reveal + hurt state. Shared by the 3D and SVG scenes. */
export function useForgeShell({ phase, progress, name, stage, result, flinch, onReveal }) {
  const audioRef = useRef(null);
  const [revealed, setRevealed] = useState(false);
  const [tipIdx, setTipIdx] = useState(0);
  const [hurt, setHurt] = useState(false);
  const [sound, setSound] = useState(() => { try { return localStorage.getItem('fs_forge_sound') === '1'; } catch { return false; } });

  useEffect(() => {
    if (!sound) return undefined;
    const audio = audioRef.current || createForgeAudio();
    audioRef.current = audio;
    const unlock = () => { audio.enable(); };
    // Browsers require a user gesture before audio can start, including after reload.
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      audio.dispose();
      if (audioRef.current === audio) audioRef.current = null;
    };
  }, [sound]);
  useEffect(() => { if (phase !== 'accepted') setRevealed(false); }, [phase]);
  useEffect(() => { const id = setInterval(() => setTipIdx(i => i + 1), 6500); return () => clearInterval(id); }, []);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return undefined; }
    if (!flinch) return undefined;
    setHurt(true); const id = setTimeout(() => setHurt(false), 6000); return () => clearTimeout(id);
  }, [flinch]);

  const toggleSound = () => {
    const next = !sound; setSound(next);
    try { localStorage.setItem('fs_forge_sound', next ? '1' : '0'); } catch { /* private mode */ }
    if (next) {
      const audio = audioRef.current || createForgeAudio();
      audioRef.current = audio;
      audio.enable();
      audio.clink(0.65);
    } else {
      audioRef.current?.dispose();
      audioRef.current = null;
    }
  };

  const si = stage != null ? stage : stageIndex(progress);
  const line = useMemo(() => {
    if (phase === 'accepted') return revealed && result ? GRADES[result.grade]?.line : 'It’s done — into the water!';
    if (hurt && phase === 'forging') return 'Wrong answer — the steel resists. Re-check your samples.';
    if (phase === 'forging') return progress > 1 ? 'Taking long? Good steel is never rushed. I keep working.' : STAGES[si].hint;
    if (phase === 'ready') return name ? `Your steel: ${name}. Press “Solve this” and I start hammering.` : 'The steel is ready.';
    if (phase === 'strike') return 'Hold on — folding the steel now…';
    if (phase === 'heating') return ['The coals are catching. Add a tag?', 'Hotter steel, better blade.', 'Say the word and I’ll strike.'][tipIdx % 3];
    return ['The forge is cold. Choose a level.', 'Pick your steel — tags are the ore.'][tipIdx % 2];
  }, [phase, si, progress, name, revealed, result, tipIdx, hurt]);

  return {
    line, sound, toggleSound,
    audio: () => (sound ? audioRef.current : null),
    reveal: () => { setRevealed(true); onReveal && onReveal(); },
  };
}
