import { Component, Suspense, lazy, useCallback, useState } from 'react';
import { ForgeSceneSvg } from './ForgeSceneSvg';

/*
  ForgeScene — public entry. Renders the real-time 3D Tetsuji when WebGL2 is available and falls back to the
  SVG scene otherwise (no WebGL, context lost, runtime error, or sustained low frame rate).
  Same props either way. `renderer`: 'auto' (default) | '3d' | 'svg'. Persisted override: localStorage fs_forge_gfx = 'svg' | '3d'.
  The 3D chunk (three.js) is loaded lazily — it never touches the initial bundle.
*/
const Scene3D = lazy(() => import('./ForgeScene3D'));

function webgl2() {
  try {
    if (typeof document === 'undefined') return false;
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2'); if (!gl) return false;
    gl.getExtension('WEBGL_lose_context') && gl.getExtension('WEBGL_lose_context').loseContext(); return true;
  } catch { return false; }
}
function pref() { try { return localStorage.getItem('fs_forge_gfx'); } catch { return null; } }

class Boundary extends Component {
  constructor(p) { super(p); this.state = { bad: false }; }
  static getDerivedStateFromError() { return { bad: true }; }
  componentDidCatch(e) { console.error('[ForgeScene] 3D renderer crashed — falling back to the SVG scene.', e); this.props.onError && this.props.onError(e); }
  render() { return this.state.bad ? null : this.props.children; }
}

export function ForgeScene({ renderer = 'auto', ...props }) {
  const [use3d, setUse3d] = useState(() => (renderer === 'svg' ? false : renderer === '3d' ? true : pref() === 'svg' ? false : webgl2()));
  const bail = useCallback(() => setUse3d(false), []);
  if (!use3d) return <ForgeSceneSvg {...props} />;
  return (
    <Boundary onError={bail}>
      <Suspense fallback={<ForgeSceneSvg {...props} />}>
        <Scene3D {...props} onFallback={bail} />
      </Suspense>
    </Boundary>
  );
}
