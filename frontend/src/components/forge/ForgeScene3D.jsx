import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Volume2, VolumeX } from 'lucide-react';
import { WEAPONS, lerp, ss, easeOut, clamp } from './geometry';
import { createRope, stepRope, springStep, approach } from './physics';
import { useForgeShell } from './useForgeShell';
import { createSmith } from './three/character';
import { createWorld, LAYOUT } from './three/world';
import { createBlade, KPX } from './three/blade3d';
import { swing, strokeProfile, TOP, U_IMP } from './three/swing';
import { createDirector, stepDirector } from './three/director';
import { heatRGB } from './three/heat';
import { cssColor, glowTexture, streakTexture, smokeTexture, raysTexture, ringTexture } from './three/util';
import './scene.css';

/*
  ForgeScene3D — "Tetsuji", real-time 3D.
  Same props/phases as the SVG scene: phase = cold | heating | strike | ready | forging | accepted.
  Procedural character + room (no model files), forge-driven dynamic lighting, soft shadows, HDR bloom on hot steel,
  IK arms/legs, hit-stop, camera shake, squash/stretch, verlet headband, spark/steam/petal particles.
  One rAF loop; React only renders the DOM overlay. Self-governing quality: drops bloom → pixel ratio → shadows,
  and finally asks the selector to swap to the SVG scene (`onFallback`).
*/

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const BASE = { x: 0.18, z: -0.12 };
/* at the furnace: the steel enters the mouth along FORGE_D (yaw about +y, blade axis = local +x); the tip rests in the coals */
const FORGE_TIP = V(-1.15, 0.57, -0.66), FORGE_YAW = 120 * (Math.PI / 180), FORGE_BODY_YAW = -100 * (Math.PI / 180);
const FORGE_HOLD = 0.5, FORGE_HAND_Y = 1.05;              // tongs hand sits this far behind the jaw / this high, so the body stays well clear of the brick
/* the furnace block (world.js: group at (-1.05, 0, -0.92), 1.5 × 1.0); a body circle is never allowed inside it plus this margin */
const FURN = { x0: -1.8, x1: -0.3, z0: -1.42, z1: -0.42, margin: 0.3 };
const BILLET = V(0.74, 0.962, -0.02);
const IMPACT = V(LAYOUT.anvil.x, 0.985, LAYOUT.anvil.z);
const QUENCH_X = 1.98;
/* where he stands to quench: side-on to the camera, facing along the trough so the tongs arm reaches FORWARD past his chest (not behind his back) */
const QUENCH_STAND = { x: 1.26, z: 0.24, yaw: 80 };
const CAM = { x: 0.85, y: 1.5, z: 4.5, ty: 1.1 };
const N_SPARK = 44, N_STEAM = 20, N_PETAL = 26;
const DEG = Math.PI / 180;
const BASE_YAW = 52 * DEG;
const SPARK_COL = [0xffd24a, 0xff8a2a, 0xfff3d6, 0xff4a2a];

/* hammer geometry (see character.js): grip → head centre 0.40 m along the handle; the face is 0.10 m off the handle axis */
const TH_TOP = 105 * DEG, TH_HIT = -4 * DEG;
const STRIKE_DIR = V(Math.cos(TH_HIT), Math.sin(TH_HIT), -0.2).normalize();
const HEAD_C = V(IMPACT.x, 0.972 + 0.0997, IMPACT.z);
const GRIP_STRIKE = HEAD_C.clone().addScaledVector(STRIKE_DIR, -0.4);
const SLIDES = [0, 0.05, 0.1, 0.05];
const REST = { arm: 0.93, wrist: 0.97, sh: 0.6, chest: 0.55, hip: 0.45, pop: 0 };
const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export default function ForgeScene3D({
  phase = 'cold', heat = 0, progress = 0, weapon = 'katana', name = '', stage = null,
  result = null, trophies = [], accent = 'var(--primary)', flinch = 0,
  onReveal, onFallback, _t = null, _u = null, className = '',
}) {
  const rootRef = useRef(null), canvasRef = useRef(null);
  const P = useRef({}), S = useRef(null), ptr = useRef({ x: 0, y: 0 });
  const shell = useForgeShell({ phase, progress, name, stage, result, flinch, onReveal });
  S.current = shell;
  P.current = { phase, heat, progress, weapon, accent, flinch, grade: result?.grade, trophies, _t, _u, onFallback };

  useEffect(() => {
    const root = rootRef.current, canvas = canvasRef.current;
    const reduce = reducedMotion();
    const mobile = root.clientWidth < 480;
    let renderer;
    try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: false }); }
    catch (err) { console.error('[ForgeScene] could not create the WebGL renderer — falling back to the SVG scene.', err); P.current.onFallback && P.current.onFallback(); return undefined; }
    const Q = { dpr: Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 1.75), bloom: true, shadows: true, slow: 0, level: 0 };
    renderer.setPixelRatio(Q.dpr);
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.92;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.setClearColor(0x0b0e13, 1);

    const T = {
      red: cssColor(root, '--red', '#e5484d'), orange: cssColor(root, '--orange', '#f0883e'), yellow: cssColor(root, '--yellow', '#f5c542'),
      blue: cssColor(root, '--blue', '#3b82f6'), primary: cssColor(root, '--primary', '#22d3ee'),
    };
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b0e13); scene.fog = new THREE.Fog(0x0b0e13, 7, 16);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex; scene.environmentIntensity = 0.2;
    scene.add(new THREE.HemisphereLight(0x5c6f9a, 0x24160d, 0.26));

    const camera = new THREE.PerspectiveCamera(34, 560 / 300, 0.1, 40);
    if (window.__FORGE_DEBUG) window.__forgeScene = scene;
    const world = createWorld(T, root); scene.add(world.group);
    const smith = createSmith(T); scene.add(smith.world);

    /* steel light + glow */
    const steelLight = new THREE.PointLight(0xff9a40, 0, 3.4, 2); scene.add(steelLight);
    const glowTex = glowTexture();
    const bladeGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 })); scene.add(bladeGlow);

    /* weapon (rebuilt when the weapon type changes) */
    let wpnKey = null, blade = null;
    const weaponHolder = new THREE.Group(); weaponHolder.rotation.order = 'YZX'; scene.add(weaponHolder);      // roll about its own axis, then pitch, then yaw
    const buildBlade = (key) => {
      if (blade) { weaponHolder.remove(blade.group); blade.dispose(); }
      const wp = WEAPONS[key] || WEAPONS.katana;
      blade = createBlade(wp); weaponHolder.add(blade.group); wpnKey = key;
    };

    /* particles */
    const streak = streakTexture(), smokeTex = smokeTexture(), ringTex = ringTexture();
    const sparkSprites = Array.from({ length: N_SPARK }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: streak, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 })); s.visible = false; scene.add(s); return s; });
    const steamSprites = Array.from({ length: N_STEAM }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, depthWrite: false, transparent: true, opacity: 0, color: 0xc8d6e8 })); s.visible = false; scene.add(s); return s; });
    const petalTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.beginPath(); g.ellipse(16, 16, 13, 7, 0, 0, Math.PI * 2); g.fill(); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
    const petalSprites = Array.from({ length: N_PETAL }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: petalTex, depthWrite: false, transparent: true, opacity: 0 })); s.visible = false; scene.add(s); return s; });
    const rays = new THREE.Sprite(new THREE.SpriteMaterial({ map: raysTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 })); rays.renderOrder = 5; scene.add(rays);
    const rings = [0, 1].map(() => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: ringTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 })); s.renderOrder = 6; scene.add(s); return s; });
    const accCache = { key: null, color: new THREE.Color('#22d3ee') };
    const accentColor = (a) => { if (a !== accCache.key) { accCache.key = a; accCache.color = cssColor(root, a, '#22d3ee'); } return accCache.color; };

    /* pipeline */
    let composer = null, bloom = null;
    const buildComposer = (w, h) => {
      const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 });
      composer = new EffectComposer(renderer, rt); composer.setPixelRatio(Q.dpr); composer.setSize(w, h);
      composer.addPass(new RenderPass(scene, camera));
      bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.42, 0.55, 0.9); composer.addPass(bloom);
      composer.addPass(new OutputPass());
    };
    const resize = () => {
      const w = Math.max(2, root.clientWidth), h = Math.max(2, root.clientHeight);
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
      if (composer) { composer.setPixelRatio(Q.dpr); composer.setSize(w, h); } else if (Q.bloom) buildComposer(w, h);
    };
    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null; ro && ro.observe(root);

    /* simulation state */
    const st = {
      phase: null, t: 0, time: 0, u: 0, freeze: 0, shake: 0, squash: 0, flinchV: 0, lastFlinch: P.current.flinch || 0, revealed: false,
      heat: 0.95, reheat: 0, flare: 0, blink: 2.5, blinkT: 0, stride: 0, prevX: BASE.x, prevZ: BASE.z, impactPrev: false, acc: 0, visible: true, hissed: false,
      sm: {}, sp: Array.from({ length: N_SPARK }, () => ({ on: false })), stm: Array.from({ length: N_STEAM }, () => ({ on: false })),
      pt: Array.from({ length: N_PETAL }, () => ({ on: false })), smAcc: 0, ptAcc: 0, fountAcc: 0, bx: -1,
      ropes: [createRope(6, 0.028), createRope(6, 0.034)], ropeInit: false, lan: { x: 0, v: 0 }, par: { x: 0, y: 0 },
      sh: { R: V(0.05, 1.45, 0.2), L: V(0.5, 1.45, 0.0) }, look: { x: 0, y: 0 }, ripple: 0, ripT: 0,
      dir: createDirector(), fz: 0, insp: 0, bodyX: BASE.x, bodyZ: BASE.z, wdir: 1, wasPull: 0, wasAcc: false,
      wasHam: false, k: 0, stroke: { amp: 1, speed: 1, tap: false }, rec: { x: 0, v: 0 }, tk: { x: 0, v: 0 }, slideT: 0, slideCur: 0, look3: V(0.9, 1.1, 0.1), walkA: 0,
    };
    const sm = (k, v, rate, dt) => (st.sm[k] = approach(st.sm[k] === undefined ? v : st.sm[k], v, dt, rate));
    const spawnSpark = (x, y, z, vx, vy, vz, life, c, big) => {
      const s = st.sp.find(q => !q.on); if (!s) return;
      Object.assign(s, { on: true, x, y, z, vx, vy, vz, life, max: life, c, w: big ? 0.02 : 0.012 });
    };
    let io = null;
    if ('IntersectionObserver' in window) { io = new IntersectionObserver(([e]) => { st.visible = e.isIntersecting; }, { threshold: 0.01 }); io.observe(root); }
    const onPtr = e => { const b = root.getBoundingClientRect(); ptr.current = { x: ((e.clientX - b.left) / b.width - 0.5) * 2, y: ((e.clientY - b.top) / b.height - 0.5) * 2 }; };
    const onLeave = () => { ptr.current = { x: 0, y: 0 }; };
    root.addEventListener('pointermove', onPtr); root.addEventListener('pointerleave', onLeave);
    let lost = false;
    const onLost = (e) => { e.preventDefault(); lost = true; console.warn('[ForgeScene] WebGL context lost — falling back to the SVG scene.'); P.current.onFallback && P.current.onFallback(); };
    canvas.addEventListener('webglcontextlost', onLost);

    const tmpA = V(), tmpB = V(), tmpC = V(), handR = { pos: V(), dir: V(0, 1, 0), toward: V(0, 0, 1) }, handL = { pos: V(), dir: V(1, 0, 0), toward: V(0, 0, 1) };
    const heatCol = new THREE.Color(), tongDir = V();
    let raf, last = performance.now(), frames = 0, acc = 0;
    const camBase = V(), look = V();

    const frame = now => {
      raf = requestAnimationFrame(frame);
      if (lost) return;
      const rawDt = (now - last) / 1000; last = now;
      const dt = Math.min(0.1, rawDt);
      if (!st.visible || document.hidden) return;
      const p = P.current, ph = p.phase, Wp = WEAPONS[p.weapon] || WEAPONS.katana, shell = S.current, audio = shell.audio();
      if (wpnKey !== p.weapon) buildBlade(p.weapon);
      world.setTrophies(p.trophies || []);
      if (ph !== st.phase) {
        st.phase = ph; st.t = 0; st.revealed = false; st.u = 0; st.heat = 0.95; st.reheat = 0; st.hissed = false; st.ptAcc = 0; st.fountAcc = 0;
        if (reduce && ph === 'accepted') st.t = 5.3;
        else if (ph === 'accepted') st.t = -(st.fz * 0.95 + st.insp * 0.5);   // finish walking back from the fire first
      }
      st.t += dt; st.time += dt;
      if (p._t != null) st.t = p._t;
      const t = st.t, prog = clamp(p.progress || 0, 0, 1.6);

      /* wrong-answer flinch */
      if (p.flinch !== st.lastFlinch) {
        if (p.flinch > st.lastFlinch && !reduce) {
          st.flinchV = 1; st.shake = 2;
          for (let i = 0; i < 10; i++) spawnSpark(IMPACT.x + (Math.random() - 0.5) * 0.2, IMPACT.y, IMPACT.z, (Math.random() - 0.3) * 1.2, 0.8 + Math.random() * 1.4, (Math.random() - 0.2) * 0.8, 0.5 + Math.random() * 0.4, 3);
          audio && audio.buzz();
        }
        st.lastFlinch = p.flinch;
      }
      st.flinchV = Math.max(0, st.flinchV - dt * 2.2);
      const fl = st.flinchV * st.flinchV;

      /* what is he doing? (three/director.js) — at the anvil, at the fire, or looking at the steel */
      let dO;
      if (reduce) dO = { canHammer: false, fzT: ph === 'heating' ? 1 : 0, inspT: 0, roll: 0, pull: 0, soak: ph === 'heating' };
      else dO = stepDirector(st.dir, dt, { phase: ph, heat: st.heat, impact: st.impactPrev });
      st.impactPrev = false;
      const ov = window.__FORGE_DEBUG && window.__forgeDirOv;
      if (ov) dO = { ...dO, fzT: ov.fz != null ? ov.fz : dO.fzT, inspT: ov.insp != null ? ov.insp : dO.inspT, roll: ov.roll != null ? ov.roll : dO.roll, pull: ov.pull != null ? ov.pull : dO.pull, soak: ov.fz != null ? ov.fz > 0.5 : dO.soak, canHammer: ov.fz != null || ov.insp != null ? false : dO.canHammer };
      st.fz = reduce || (ov && ov.fz != null) ? dO.fzT : stepTo(st.fz, dO.fzT, dt / 0.95);
      st.insp = dO.inspT;                                                    // the director already eases it
      const fzS = ss(st.fz);

      /* hammer cycle (with hit-stop) — the curves live in three/swing.js */
      const hammering = !reduce && dO.canHammer && st.fz < 0.02 && (ph === 'strike' || ph === 'forging' || (ph === 'accepted' && t < 0.7 && t > -0.01));
      const hdt = st.freeze > 0 ? 0 : dt; st.freeze = Math.max(0, st.freeze - dt);
      let impact = false, hitAmp = 1;
      if (hammering) {
        if (!st.wasHam) { st.u = U_IMP; st.wasHam = true; }                 // start by lifting off the steel
        const per = (ph === 'strike' ? 0.66 : ph === 'forging' ? (prog > 1 ? 1.5 : lerp(1.3, 1.02, prog)) : 1.0) * st.stroke.speed;
        const prev = st.u;
        if (p._u != null) st.u = p._u;
        else {
          st.u += hdt / per;
          if (prev < U_IMP && st.u >= U_IMP) { impact = true; st.impactPrev = true; hitAmp = st.stroke.amp; st.k++; st.stroke = strokeProfile(st.k); st.slideT = st.stroke.tap ? st.slideT : SLIDES[st.k % 4]; }
          if (st.u >= 1) st.u -= 1;
        }
      } else st.wasHam = false;
      const hamW = sm('hamW', hammering ? 1 : 0, hammering ? 16 : 5, dt);
      const sw = swing(st.u, st.stroke.amp);
      const ch = CH; for (const k in REST) ch[k] = lerp(REST[k], sw[k], hamW);
      st.slideCur = approach(st.slideCur, hammering ? st.slideT : 0, dt, 6);
      springStep(st.rec, 0, Math.min(dt, 1 / 30), 220, 16); springStep(st.tk, 0, Math.min(dt, 1 / 30), 300, 13);

      /* cooling / reheating */
      const inFire = dO.soak && st.fz > 0.97;
      if (inFire && ph === 'forging') st.heat = Math.min(0.97, st.heat + dt * 0.36);
      else if (ph === 'forging') st.heat = Math.max(0.2, st.heat - dt * (dO.pull > 0 ? 0.03 : 0.012));
      st.flare = approach(st.flare, inFire ? 0.32 + 0.22 * Math.sin(st.time * 2.1) + (ph === 'forging' ? 0.25 : 0) : 0, dt, inFire ? 3 : 5);

      /* weapon state per phase */
      let wL = 52, ws = 0, wc = 0, wHeat = 0, wAng = 0, handleOp = 0, hamonOp = 0, tongsOp = 1, fin = 0, glint = -1, walk = 0, low = 0, rayK = 0, pullB = 0;
      let wx = BILLET.x - st.slideCur, wy = BILLET.y, wz = BILLET.z, wYaw = 0, wRoll = 0;
      const accepted = ph === 'accepted';
      if (ph === 'cold') { wHeat = p.heat * 0.12; tongsOp = 0; }
      else if (ph === 'heating') wHeat = 0.1 + p.heat * 0.85;
      else if (ph === 'strike') { wHeat = 0.95; wL = 60; }
      else if (ph === 'ready') { wHeat = 0.85; wL = 60; }
      else if (ph === 'forging') {
        wL = lerp(46, Wp.L * 0.92, easeOut(Math.min(prog / 0.75, 1)));
        ws = ss((prog - 0.25) / 0.6); wc = Wp.curve * 0.25 * ws; wHeat = st.heat;
      } else if (accepted) {
        wL = Wp.L; ws = 1;
        walk = ss((t - 0.7) / 1.1);
        low = ss((t - 1.8) / 0.7) - ss((t - 3.6) / 1.0);
        fin = ss((t - 3.6) / 1.1);
        wc = Wp.curve * (0.25 + 0.75 * ss((t - 2.0) / 1.2));
        wHeat = 0.85 * (1 - ss((t - 2.0) / 1.2));
        hamonOp = ss((t - 3.4) / 1.0); handleOp = ss((t - 3.6) / 0.8); tongsOp = 1 - fin; rayK = ss((t - 4.4) / 0.6);
        wx = lerp(BILLET.x, QUENCH_X, walk); wz = lerp(BILLET.z, 0.1, walk);
        // plunge: the butt drops from carrying height to just above the water, tip-first, blade a little nose-down (no deep squat)
        wy = lerp(BILLET.y, 1.12, walk) + 0.22 * Math.sin(Math.PI * walk) + (0.84 - 1.12) * low;
        wAng = -0.17 * low;
        // quench sweep: the blade is drawn back and forth through the water, edge down
        const sweep = ss((t - 2.5) / 0.3) * (1 - ss((t - 3.4) / 0.3));
        wx += 0.045 * Math.sin((t - 2.5) * 7.5) * sweep; wy += 0.012 * Math.sin((t - 2.5) * 15) * sweep;
        pullB = t > 2.0 && t < 2.9 ? Math.sin(Math.PI * (t - 2.0) / 0.9) : 0;                   // steam burst: he pulls his head back
        if (t > 4.2) glint = clamp((t - 4.2) / 1.0);
      }
      if (!accepted) { wx = sm('wx', wx, 12, dt); wy = sm('wy', wy, 12, dt); wL = sm('wL', wL, 9, dt); }
      else { st.sm.wx = wx; st.sm.wy = wy; st.sm.wL = wL; }
      wHeat = sm('wHeat', wHeat, 5, dt);
      const wLm0 = wL * KPX;

      /* the steel in the fire: tip in the coals, butt towards him. A colour check draws it out; feeding the fire shuffles it a little. */
      if (dO.pull > 0.5 && st.wasPull <= 0.5 && !reduce) for (let i = 0; i < 9; i++) spawnSpark(FORGE_TIP.x + (Math.random() - 0.5) * 0.4, 0.62, FORGE_TIP.z + 0.25 + Math.random() * 0.2, (Math.random() - 0.3) * 0.9, 0.7 + Math.random() * 1.1, (Math.random() - 0.2) * 0.7, 0.5 + Math.random() * 0.4, (Math.random() * 2) | 0);
      st.wasPull = dO.pull;
      const pull = dO.pull, rollK = Math.sin(st.time * 0.9) * 0.35 * (1 - pull);
      // the steel points down into the hearth: pitch chosen so the tongs hand ends up at FORGE_HAND_Y (shoulder-friendly), whatever the length
      const sinA = clamp((FORGE_HAND_Y - 0.10 - FORGE_TIP.y) / (wLm0 + FORGE_HOLD), 0.05, 0.55), cosA = Math.sqrt(1 - sinA * sinA);
      const dF = DF.set(cosA * Math.cos(FORGE_YAW), -sinA, -cosA * Math.sin(FORGE_YAW));
      const shuffle = reduce ? 0 : Math.sin(st.time * 1.7) * 0.018 * (1 - pull);
      const back = wLm0 - shuffle + 0.34 * pull;                                  // distance butt ← tip; a colour check draws the steel OUT (longer), never deeper
      const pF = V(FORGE_TIP.x - dF.x * back, FORGE_TIP.y - dF.y * back + 0.05 * pull, FORGE_TIP.z - dF.z * back);
      const syF = Math.sin(FORGE_BODY_YAW), cyF = Math.cos(FORGE_BODY_YAW);
      const hx = pF.x - dF.x * (FORGE_HOLD - 0.03), hz = pF.z - dF.z * (FORGE_HOLD - 0.03);                              // tongs hand at the forge
      const stand = { x: hx - syF * 0.38 - cyF * 0.12, z: hz - cyF * 0.38 + syF * 0.12 };                               // body derived from it (steps back with the steel)
      /* body placement */
      let bx = accepted && t >= 0 ? (t < 3.6 ? lerp(BASE.x, QUENCH_STAND.x, walk) : lerp(QUENCH_STAND.x, 1.0, ss((t - 3.6) / 1.2))) : lerp(BASE.x, stand.x, fzS);
      let bz = accepted && t >= 0 ? lerp(BASE.z, QUENCH_STAND.z, ss(walk * 2)) + (0.56 - QUENCH_STAND.z) * ss((t - 3.6) / 1.2) : lerp(BASE.z, stand.z, fzS);
      { // safety net: he can never stand inside (or brush) the furnace block, whatever the geometry above says
        const m = FURN.margin;
        if (bx > FURN.x0 - m && bx < FURN.x1 + m && bz < FURN.z1 + m) {
          const dz = FURN.z1 + m - bz, dxR = FURN.x1 + m - bx, dxL = bx - (FURN.x0 - m);
          if (dz <= dxR && dz <= dxL) bz += dz; else if (dxR < dxL) bx += dxR; else bx -= dxL;
        }
      }
      const mvx = bx - st.prevX, mvz = bz - st.prevZ, mv = Math.hypot(mvx, mvz);
      const walkV = mv / Math.max(dt, 1e-3); st.stride += mv * 5.2; st.prevX = bx; st.prevZ = bz;
      if (mv > 1e-4) st.wdir = approach(st.wdir, Math.sign(mvx) || st.wdir, dt, 12);
      const walking = walkV > 0.12, walkAmt = clamp(walkV / 0.5);
      const wA = sm('walkA', walking ? 1 : 0, 6, dt);
      const breathe = reduce ? 0 : Math.sin(st.time * 2);
      const yaw = lerp(lerp(lerp(BASE_YAW, QUENCH_STAND.yaw * DEG, walk), FORGE_BODY_YAW, fzS), 24 * DEG, fin) + wA * 0.45 * st.wdir - fl * 0.25;
      const sS = Math.sin(st.stride) * wA, cS = Math.cos(st.stride) * wA;
      const rec = reduce ? 0 : st.rec.x;
      const idleSway = reduce ? 0 : Math.sin(st.time * 0.7) * (1 - hamW) * (1 - wA);
      /* proximal → distal: hips and chest are already driving while the arm is still coming down */
      const lean = 0.03 + 0.15 * ch.chest + 0.04 * ch.hip + low * 0.2 - pullB * 0.14 - fl * 0.3 + wA * 0.05 - rec * 0.03 + fzS * 0.06 + ss(st.insp) * 0.04;
      const twist = -0.12 + 0.2 * ch.chest - sS * 0.09 * wA;
      const pelvisTwist = -0.08 + 0.14 * ch.hip + sS * 0.07;
      const crouch = low * 0.045 + 0.025 * ch.hip + 0.006 * rec;
      const shift = { x: 0.045 * ch.hip - 0.01 + cS * 0.022 + idleSway * 0.012, z: 0.07 * ch.hip };
      const heelR = 0.24 * clamp((ch.hip - 0.3) / 0.7);
      const bob = -0.025 * sS * sS;

      /* hands: hammer (right) — an arc about the shoulder, radius lagging the angle; tongs (left) */
      const sR = st.sh.R, sL = st.sh.L;
      const sy = Math.sin(yaw), cy = Math.cos(yaw);
      FWD.set(sy, 0, cy); RIGHT.set(-cy, 0, sy);
      const gT = tmpA.copy(sR).addScaledVector(RIGHT, 0.17).addScaledVector(FWD, 0.03); gT.y += 0.30;           // raised grip
      const dT = tmpB.subVectors(gT, sR), rT = dT.length(); dT.divideScalar(rT);
      const dS = tmpC.subVectors(GRIP_STRIKE, sR), rS = Math.min(dS.length(), 0.64); dS.normalize();
      const ang = Math.acos(clamp(dT.dot(dS), -1, 1)), axis = AXIS.crossVectors(dT, dS).normalize();
      const bA = ch.arm, goingDown = st.u >= TOP && st.u < U_IMP && hammering;
      const rb = Math.pow(clamp(bA, 0, 1), goingDown ? 1.5 : 0.6), a1 = bA * ang;
      DIRV.copy(dT).multiplyScalar(Math.cos(a1)).addScaledVector(tmpD.crossVectors(axis, dT), Math.sin(a1));
      handR.pos.copy(sR).addScaledVector(DIRV, lerp(rT, rS, rb));
      const th = lerp(TH_TOP, TH_HIT, clamp(ch.wrist, -0.4, 1.3));
      handR.dir.set(Math.cos(th), Math.sin(th), lerp(0.12, -0.2, clamp(ch.wrist, 0, 1))).normalize();
      // hammer hand: hangs at his side whenever the steel is away from the anvil (carrying the hammer down by the leg)
      const hangT = ph === 'cold' ? 1 : (fzS > 0.01 || st.insp > 0.01 || !dO.canHammer || (accepted && t >= 0.7)) ? 1 : 0;
      const hang = clamp(sm('hang', accepted && t >= 0 && t < 0.7 && fzS < 0.01 ? 0 : hangT, 8, dt));
      if (hang > 0.001) {
        const gH = tmpA.copy(sR).addScaledVector(RIGHT, 0.05).addScaledVector(FWD, 0.07 + 0.11 * sS); gH.y -= 0.58;
        handR.pos.lerp(gH, hang);
        const thH = -98 * DEG; handR.dir.lerp(tmpB.set(Math.cos(thH), Math.sin(thH), 0.06), hang).normalize();
      }

      /* the steel: anvil pose → (lifted to look at it) → furnace pose */
      const iS = ss(st.insp);
      if (iS > 0.001) {
        const pI = tmpA.copy(sL).addScaledVector(FWD, 0.66).addScaledVector(RIGHT, 0.04); pI.y -= 0.26;
        wx = lerp(wx, pI.x, iS); wy = lerp(wy, pI.y, iS); wz = lerp(wz, pI.z, iS); wYaw = lerp(wYaw, -0.34, iS); wAng = lerp(wAng, 0.14, iS); wRoll = dO.roll;
      }
      if (fzS > 0.001) {
        // two stages so the steel never sweeps through the brick: it is drawn straight out of (or pushed straight into) the mouth along its own axis
        // (ra), and only once it is clear does it swing round towards the anvil (rb).
        const ra = ss(clamp((1 - fzS) / 0.4)), rb = ss(clamp((0.6 - fzS) / 0.6)), R = wLm0 + 0.12, fw = 1 - rb;
        wx = lerp(wx, pF.x - dF.x * R * ra, fw); wy = lerp(wy, pF.y - dF.y * R * ra, fw) + 0.16 * Math.sin(Math.PI * rb) * fzS; wz = lerp(wz, pF.z - dF.z * R * ra, fw);
        wYaw = lerp(wYaw, FORGE_YAW, fw); wAng = lerp(wAng, -Math.asin(sinA), fw); wRoll = lerp(wRoll, rollK, fw * fzS);
      }
      weaponHolder.rotation.set(wRoll, wYaw, wAng);
      let wq = weaponHolder.quaternion;
      DV.set(1, 0, 0).applyQuaternion(wq); SV.set(0, 0, 1).applyQuaternion(wq);
      const jaw0 = tmpA.set(wx, wy, wz).addScaledVector(DV, 0.03); jaw0.y += 0.012;
      const tongHand = tmpB.copy(jaw0).addScaledVector(DV, -lerp(0.30, FORGE_HOLD, fzS)).addScaledVector(SV, 0.07); tongHand.y += 0.10 + st.tk.x * 0.012;
      const lHang = sm('lhang', ph === 'cold' ? 1 : 0, 7, dt);
      handL.pos.copy(tongHand); handL.dir.subVectors(jaw0, tongHand).normalize();
      if (lHang > 0.001) {
        handL.pos.lerp(tmpC.copy(sL).addScaledVector(FWD, 0.05).addScaledVector(RIGHT, -0.04).setY(sL.y - 0.58), lHang);
        handL.dir.lerp(tmpD.set(0.05, -1, 0.1), lHang).normalize();
      }
      // finale: the left hand takes the finished blade by its grip
      const finAng = 54 * DEG;
      if (fin > 0) {
        const fbase = tmpC.set(bx + 0.34, 1.16 + 0.02 * Math.sin(st.time * 1.5), bz + 0.2);
        wx = lerp(wx, fbase.x, fin); wy = lerp(wy, fbase.y, fin); wz = lerp(wz, fbase.z, fin); wAng = lerp(wAng, finAng, fin); wRoll = 0.3 * Math.sin(st.time * 1.2) * fin;
        const gx = wx - Math.cos(wAng) * 0.14, gy = wy - Math.sin(wAng) * 0.14;
        handL.pos.lerp(tmpA.set(gx, gy, wz + 0.01), fin); handL.dir.lerp(tmpB.set(Math.cos(wAng), Math.sin(wAng), 0), fin).normalize();
        weaponHolder.rotation.set(wRoll, wYaw, wAng); wq = weaponHolder.quaternion;
      }
      weaponHolder.position.set(wx, wy, wz);
      DV.set(1, 0, 0).applyQuaternion(wq); SV.set(0, 0, 1).applyQuaternion(wq); UPW.set(0, 1, 0).applyQuaternion(wq);
      JAW.set(wx, wy, wz).addScaledVector(DV, 0.03); JAW.y += 0.012;

      /* gaze: eyes on the work, whatever the body is doing */
      const lw = sm('lw', ph === 'cold' ? 0.4 : 0.95, 4, dt);
      if (ph === 'cold') LOOK.set(BASE.x + 0.45, 1.1, 0.6);
      else if (accepted && t > 3.6) LOOK.set(wx + Math.cos(wAng) * 0.3, wy + Math.sin(wAng) * 0.3, wz);
      else if (accepted && t > 1.6) LOOK.set(QUENCH_X + 0.3, 0.75, 0.1);
      else LOOK.set(IMPACT.x - 0.12, 0.99, IMPACT.z);
      if (fzS > 0.001 || iS > 0.001) {
        const mid = tmpA.set(wx, wy, wz).addScaledVector(DV, wLm0 * 0.5);
        const fire = tmpB.set(FORGE_TIP.x + 0.1, FORGE_TIP.y + 0.04, FORGE_TIP.z + 0.1);
        LOOK.lerp(fire, fzS * (1 - pull)).lerp(mid, Math.max(iS * 0.9, fzS * pull * 0.85));
      }
      if (pullB > 0) LOOK.lerp(tmpA.set(bx + 0.5, 1.55, 3.2), pullB * 0.75);                                             // steam: turns his face away
      st.look3.lerp(LOOK, 1 - Math.exp(-9 * dt));

      /* eyes / blink */
      st.blink -= dt; if (st.blink < 0) { st.blinkT = 0.13; st.blink = 2.4 + Math.random() * 3.2; }
      st.blinkT -= dt;
      const blinkV = st.blinkT > 0 || pullB > 0.35 ? 1 : 0;
      const lookTarget = ph === 'cold' ? 0.0 : 1;
      st.look.x = approach(st.look.x, lookTarget, dt, 6);

      /* verlet headband tails (fixed 60 Hz) */
      if (!st.ropeInit && st.ropeAnchor) { st.ropes.forEach((rp, k) => rp.p.forEach((q, i) => { q.x = q.px = st.ropeAnchor.x - i * 0.03; q.y = q.py = st.ropeAnchor.y - i * 0.01 - k * 0.01; q.z = q.pz = st.ropeAnchor.z - i * 0.01; })); st.ropeInit = true; }
      st.acc += dt;
      const wind = -0.5 + Math.sin(st.time * 1.3) * 0.3 - walkV * 0.6 - (impact ? 6 : 0);
      while (st.acc >= 1 / 60) {
        st.acc -= 1 / 60;
        if (!reduce && st.ropeAnchor) st.ropes.forEach((rp, k) => stepRope3(rp, st.ropeAnchor.x, st.ropeAnchor.y - k * 0.012, st.ropeAnchor.z + (k ? 0.012 : -0.012), 1 / 60, wind));
      }
      const ropeA = st.ropes[0].p, ropeB = st.ropes[1].p;
      const ra = ropeA.map(q => tmpV(q)), rb2 = ropeB.map(q => tmpV(q));

      /* solve the character */
      const out = smith.solve({
        x: bx, z: bz, yaw, lean, twist, pelvisTwist, crouch, bob, shift, breathe,
        nod: low * 0.4 - st.flinchV * 0.22 + 0.1 + rec * 0.05, lookAt: st.look3, lookW: lw, look: { x: st.look.x, y: 0 }, blink: blinkV, flinch: st.flinchV,
        flareR: clamp(1 - ch.arm) * (1 - hang), heelR, heelL: 0,
        handR, handL, stride: st.stride, walk: walking ? walkAmt : 0, ropeA: ra, ropeB: rb2,
      });
      sR.copy(out.shoulderR); sL.copy(out.shoulderL); st.ropeAnchor = out.hbKnot;

      /* hammer — held by the fist centre, not the wrist */
      smith.hammer.visible = true;
      smith.hammer.position.copy(out.gripR);
      { const y = tmpA.copy(handR.dir); const z = tmpB.set(0, 0, 1); const xv = tmpC.crossVectors(y, z); smith.hammer.quaternion.setFromRotationMatrix(MAT.makeBasis(xv, y, z)); }
      const tg = smith.tongs, tk = sm('tongsOp', tongsOp, 12, dt);
      for (const m of [tg.a, tg.b, tg.jawA, tg.jawB]) m.visible = tk > 0.05;
      if (tk > 0.05) {
        const j = JAW, g = out.gripL;
        const rein = tmpD.subVectors(g, j).normalize().multiplyScalar(0.1).add(g);      // reins stick out past the fist
        for (const [m, off] of [[tg.a, 0.012], [tg.b, -0.012]]) {      // the bars follow the steel's own axes, so they work in any pose
          const a0 = tmpB.copy(rein).addScaledVector(SV, off), c = tmpC.copy(j).addScaledVector(UPW, (off > 0 ? 0.007 : -0.007)).addScaledVector(SV, off * 0.3);
          m.position.copy(a0).add(c).multiplyScalar(0.5); const d = tmpV2.subVectors(c, a0); const l = d.length(); m.scale.set(1, l, 1); m.quaternion.setFromUnitVectors(UPV, d.divideScalar(l || 1));
        }
        for (const [m, uy, sz] of [[tg.jawA, 0.03, 0.006], [tg.jawB, -0.012, -0.006]]) { m.position.copy(j).addScaledVector(DV, 0.005).addScaledVector(UPW, uy).addScaledVector(SV, sz); m.quaternion.copy(wq); m.scale.setScalar(tk); }
      }

      /* weapon */
      const sqy = 1 - st.squash * 0.16; weaponHolder.scale.set(1 + st.squash * 0.04, sqy, 1 + st.squash * 0.04);
      heatRGB(wHeat, heatCol);
      blade.update({ L: wL, s: ws, curve: wc, h: Wp.h, heat: wHeat, hamon: hamonOp, fitting: handleOp, glowColor: heatCol });
      const wLm = wL * KPX;
      const cxw = wx + DV.x * wLm * 0.5, cyw = wy + DV.y * wLm * 0.5, czw = wz + DV.z * wLm * 0.5;
      steelLight.position.set(cxw, cyw + 0.12, czw + 0.25);
      steelLight.color.copy(heatCol);
      steelLight.intensity = Math.pow(clamp((wHeat - 0.12) / 0.88), 1.4) * 2.6 * (accepted ? 1 - fin : 1) * (0.9 + 0.1 * Math.sin(st.time * 23));
      bladeGlow.position.set(cxw, cyw, czw + 0.05); bladeGlow.material.color.copy(heatCol).multiplyScalar(1.4);
      bladeGlow.scale.set(wLm * 1.25 + 0.25, 0.3, 1); bladeGlow.material.opacity = wHeat > 0.2 ? Math.min(0.4, wHeat * 0.4) : 0;
      if (glint >= 0 && blade.group) { /* hamon glint = brief env flash on the polished steel */ blade.bodyMat.emissive.setRGB(0.5, 0.55, 0.65); blade.bodyMat.emissiveIntensity = glint < 1 ? 0.6 * Math.sin(Math.PI * glint) : 0; }

      /* impact */
      if (impact) {
        st.freeze = 0.045 * (0.5 + 0.5 * hitAmp); st.shake = 2.6 * hitAmp; st.squash = hitAmp; st.heat -= 0.045 * hitAmp; st.lan.v += 14 * hitAmp; st.rec.v += 7 * hitAmp; st.tk.v += 11 * hitAmp;
        const power = clamp((wHeat - 0.35) / 0.65, 0.15, 1) * (0.45 + 0.55 * hitAmp);
        audio && audio.clink(0.45 + power * 0.7);
        const n = 6 + Math.round(power * 12);
        for (let i = 0; i < n; i++) {
          const a = (Math.random() * 168 - 4) * DEG, v = 0.8 + Math.random() * 2.2 * (0.5 + power * 0.5), zz = (Math.random() - 0.35) * 1.4 * (0.5 + power * 0.5);
          spawnSpark(IMPACT.x + (Math.random() - 0.5) * 0.12, IMPACT.y, IMPACT.z + (Math.random() - 0.5) * 0.06, Math.cos(a) * v, Math.abs(Math.sin(a)) * v * 0.9 + 0.2, zz, 0.5 + Math.random() * 0.55, (Math.random() * 3) | 0);
        }
      }
      st.shake = Math.max(0, st.shake - dt * 13); st.squash = Math.max(0, st.squash - dt * 8);
      const shk = reduce ? 0 : st.shake;

      /* sparks (3D: gravity, drag, floor bounce) */
      st.sp.forEach((s, i) => {
        const el = sparkSprites[i];
        if (!s.on) { el.visible = false; return; }
        s.life -= dt; if (s.life <= 0) { s.on = false; el.visible = false; return; }
        s.vy -= 5.2 * dt; s.vx *= 1 - 1.1 * dt; s.vz *= 1 - 1.1 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
        if (s.y < 0.02 && s.vy < 0) { s.y = 0.02; s.vy *= -0.38; s.vx *= 0.7; s.vz *= 0.7; }
        const sp = Math.hypot(s.vx, s.vy), len = Math.min(0.28, 0.02 + sp * 0.045);
        el.visible = true; el.position.set(s.x - (s.vx / (sp || 1)) * len * 0.5, s.y - (s.vy / (sp || 1)) * len * 0.5, s.z);
        el.scale.set(len, s.w * (0.5 + 0.5 * (s.life / s.max)) * 1.7, 1);
        el.material.rotation = Math.atan2(s.vy, s.vx); el.material.color.setHex(SPARK_COL[s.c]).multiplyScalar(2.2); el.material.opacity = Math.min(1, s.life / 0.25);
      });

      /* quench steam + ripples + sound */
      if (accepted && t > 2.0 && !st.hissed) { st.hissed = true; st.ripT = 0; audio && audio.hiss(); }
      if (accepted && t > 2.0 && t < 3.9 && !reduce) {
        st.smAcc += dt * 40;
        while (st.smAcc >= 1) {
          st.smAcc -= 1; const s = st.stm.find(q => !q.on); if (!s) break;
          Object.assign(s, { on: true, x: QUENCH_X + 0.05 + Math.random() * (Wp.L * KPX - 0.1), y: LAYOUT.troughSurface + 0.04, z: 0.1 + (Math.random() - 0.5) * 0.25, vx: (Math.random() - 0.5) * 0.15, vy: 0.2 + Math.random() * 0.25, life: 1.3 + Math.random() * 0.8, max: 2.1, r: 0.09 + Math.random() * 0.07 });
        }
      }
      st.ripple = accepted && t > 2.0 && t < 3.9 ? 1 : 0;
      st.stm.forEach((s, i) => {
        const el = steamSprites[i];
        if (!s.on) { el.visible = false; return; }
        s.life -= dt; if (s.life <= 0) { s.on = false; el.visible = false; return; }
        s.x += s.vx * dt; s.y += s.vy * dt; s.r += dt * 0.2;
        el.visible = true; el.position.set(s.x, s.y, s.z); el.scale.setScalar(s.r * 2.2); el.material.opacity = 0.42 * (s.life / s.max);
      });

      /* finale: rays, rings, gold fountain, sakura petals */
      const grade = p.grade, accC = accentColor(p.accent);
      { const k = (camera.position.z + 1.1) / Math.max(0.1, camera.position.z - wz); rays.position.set(camera.position.x + (cxw - camera.position.x) * k, camera.position.y + (cyw - camera.position.y) * k, -1.1); }
      rays.material.color.copy(accC).multiplyScalar(1.05); rays.scale.setScalar(4.2 + 0.5 * rayK);
      rays.material.rotation = st.time * 0.12; rays.material.opacity = rayK * 0.28;
      const ringT = accepted ? (t - 4.55) : -1;
      [0, 1].forEach(k => {
        const x = (ringT - (k ? 0.18 : 0)) / 1.0, el = rings[k], on = x > 0 && x < 1 && (k === 0 || grade === 'masterwork');
        el.visible = on; if (on) { el.position.set(cxw, cyw, wz + 0.05); el.scale.setScalar(lerp(0.2, 3.4, easeOut(x))); el.material.opacity = (1 - x) * 0.85; el.material.color.copy(k ? T.yellow : accC).multiplyScalar(1.8); }
      });
      if (accepted && !reduce && t > 4.8 && t < 6.4 && grade === 'masterwork') {
        st.fountAcc += dt * 70;
        while (st.fountAcc >= 1) { st.fountAcc -= 1; const a = (60 + Math.random() * 60) * DEG, v = 1.5 + Math.random() * 1.8; spawnSpark(wx + Math.cos(wAng) * wLm, wy + Math.sin(wAng) * wLm, wz, Math.cos(a) * v * 0.7, Math.sin(a) * v, (Math.random() - 0.5) * 0.8, 0.8 + Math.random() * 0.6, Math.random() < 0.7 ? 0 : 2, true); }
      }
      if (accepted && !reduce && t > 4.7 && t < 9 && grade !== 'rough') {
        st.ptAcc += dt * (grade === 'masterwork' ? 12 : 7);
        while (st.ptAcc >= 1) {
          st.ptAcc -= 1; const s = st.pt.find(q => !q.on); if (!s) break;
          Object.assign(s, { on: true, x: -1.2 + Math.random() * 4.6, y: 2.6, z: -0.3 + Math.random() * 1.6, vy: 0.4 + Math.random() * 0.4, ph: Math.random() * 6, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 4, life: 8 });
        }
      }
      st.pt.forEach((s, i) => {
        const el = petalSprites[i];
        if (!s.on) { el.visible = false; return; }
        s.life -= dt; s.y -= s.vy * dt; s.x += Math.sin(st.time * 1.8 + s.ph) * 0.3 * dt - 0.1 * dt; s.rot += s.vr * dt;
        if (s.y < 0.1 || s.life <= 0) { s.on = false; el.visible = false; return; }
        el.visible = true; el.position.set(s.x, s.y, s.z); el.scale.set(0.07, 0.04 * (0.5 + 0.5 * Math.abs(Math.sin(s.rot * 1.3))), 1); el.material.rotation = s.rot;
        el.material.color.copy(accC).lerp(new THREE.Color(0xffd5e0), 0.55); el.material.opacity = 0.9;
      });
      if (accepted && t >= 5.0 && !st.revealed) { st.revealed = true; audio && audio.chime(grade); shell.reveal(); }

      /* lantern, firelight, camera */
      springStep(st.lan, reduce ? 0 : Math.sin(st.time * 1.1) * 2, Math.min(dt, 1 / 30), 18, 1.1);
      const fh0 = ['forging', 'strike', 'ready', 'accepted'].includes(ph) ? 1 : clamp(0.12 + p.heat * 0.88);
      const fh = clamp(sm('fh', fh0, 4, dt) + st.flare * 0.5 - fl * 0.45, 0, 1.4);
      const nz = reduce ? 0.5 : 0.5 + 0.25 * Math.sin(st.time * 11) + 0.15 * Math.sin(st.time * 17.3 + 1) + 0.1 * Math.sin(st.time * 5.1);
      world.update(st.time, dt, { fh, flare: st.flare, nz, lanSwing: st.lan.x * 0.012, ripple: st.ripple });

      const q = ptr.current;
      st.par.x = approach(st.par.x, reduce ? 0 : q.x, dt, 5); st.par.y = approach(st.par.y, reduce ? 0 : q.y, dt, 5);
      camBase.set(CAM.x + st.par.x * 0.22 + (reduce ? 0 : Math.sin(st.time * 0.3) * 0.03), CAM.y - st.par.y * 0.08, CAM.z);
      camera.position.set(camBase.x + Math.sin(st.time * 71) * shk * 0.004, camBase.y + Math.sin(st.time * 93) * shk * 0.007, camBase.z);
      look.set(CAM.x + (accepted ? 0.15 * ss((t - 3.4) / 1) : 0), CAM.ty, 0); camera.lookAt(look);
      camera.updateMatrixWorld();

      /* speech bubble anchor from the head's screen position */
      tmpA.copy(out.headWorld).project(camera);
      const bxPct = clamp((tmpA.x * 0.5 + 0.5) * 100 - 8, 26, 66);
      if (Math.abs(bxPct - st.bx) > 0.4) { st.bx = bxPct; root.style.setProperty('--bx', `${bxPct.toFixed(1)}%`); }

      if (window.__FORGE_DEBUG) { window.__forgeSmith = smith; window.__forgeState = st; const c = window.__forgeCam; if (c) { camera.position.set(c.p[0], c.p[1], c.p[2]); camera.fov = c.fov || 34; camera.updateProjectionMatrix(); camera.lookAt(c.t[0], c.t[1], c.t[2]); camera.updateMatrixWorld(); } }
      /* render + quality governor */
      if (window.__FORGE_DEBUG) { renderer.info.autoReset = false; renderer.info.reset(); }
      if (composer && Q.bloom) composer.render(); else renderer.render(scene, camera);
      if (window.__FORGE_DEBUG && frames === 1) root.dataset.info = `${renderer.info.render.calls} calls, ${renderer.info.render.triangles} tris, dpr ${Q.dpr}, bloom ${Q.bloom}`;
      frames++; acc += rawDt;
      if (frames >= 45) {
        const avg = acc / frames; frames = 0; acc = 0;
        if (avg > 0.042) { Q.slow++; } else Q.slow = Math.max(0, Q.slow - 1);
        if (Q.slow >= 2) {
          Q.slow = 0; Q.level++;
          if (Q.level === 1) { Q.bloom = false; }
          else if (Q.level === 2) { Q.dpr = 1; renderer.setPixelRatio(1); resize(); }
          else if (Q.level === 3) { renderer.shadowMap.enabled = false; scene.traverse(o => { if (o.material) o.material.needsUpdate = true; }); }
          else { P.current.onFallback && P.current.onFallback(); }
        }
      }
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf); io && io.disconnect(); ro && ro.disconnect();
      root.removeEventListener('pointermove', onPtr); root.removeEventListener('pointerleave', onLeave); canvas.removeEventListener('webglcontextlost', onLost);
      world.dispose(); smith.dispose(); blade && blade.dispose();
      scene.traverse(o => { if (o.material) { (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { m.map && m.map.dispose(); m.dispose(); }); } });
      envTex.dispose(); pmrem.dispose(); composer && composer.dispose(); renderer.dispose();
      /* React StrictMode (dev) mounts → unmounts → remounts the effect on the SAME canvas: killing the context here would hand the
         second mount a dead GL context ("Cannot read properties of null (reading 'precision')"). Only release it on a real unmount. */
      if (!canvas.isConnected && renderer.forceContextLoss) renderer.forceContextLoss();
    };
  }, []);

  return (
    <div ref={rootRef} className={`fs-scene fs-3d ${className}`} style={{ '--bx': '38%' }} role="group" aria-label="Forge scene: Tetsuji the swordsmith">
      <canvas ref={canvasRef} aria-hidden="true" style={{ display: 'block', width: '100%', height: '100%' }} />
      <div className="fs-name"><i />TETSUJI <span>· swordsmith</span></div>
      <button type="button" className="fs-sound" onClick={shell.toggleSound} aria-pressed={shell.sound} aria-label={shell.sound ? 'Mute forge sounds' : 'Enable forge sounds'} title={shell.sound ? 'Sound on' : 'Sound off'}>
        {shell.sound ? <Volume2 size={14} strokeWidth={2} /> : <VolumeX size={14} strokeWidth={2} />}
      </button>
      <div key={shell.line} className="fs-bubble">{shell.line}</div>
      <span className="fs-sr" aria-live="polite">{shell.line}</span>
    </div>
  );
}

/* ── small helpers ── */
const UPV = new THREE.Vector3(0, 1, 0);
const FWD = new THREE.Vector3(), RIGHT = new THREE.Vector3(), AXIS = new THREE.Vector3(), DIRV = new THREE.Vector3(), LOOK = new THREE.Vector3(), MAT = new THREE.Matrix4();
const DF = new THREE.Vector3(), DV = new THREE.Vector3(), SV = new THREE.Vector3(), UPW = new THREE.Vector3(), JAW = new THREE.Vector3();
const stepTo = (a, b, d) => (a < b ? Math.min(b, a + d) : Math.max(b, a - d));
const CH = { arm: 0, wrist: 0, sh: 0, chest: 0, hip: 0, pop: 0 };
const tmpD = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();
const _pool = []; let _pi = 0;
function tmpV(q) { const v = _pool[_pi] || (_pool[_pi] = new THREE.Vector3()); _pi = (_pi + 1) % 64; return v.set(q.x, q.y, q.z); }

/** 3D verlet step for the headband tails (units: metres). Node 0 is pinned to the anchor. */
function stepRope3(rope, ax, ay, az, dt, wind) {
  const P = rope.p, damping = 0.985, gravity = 3.2;
  for (let i = 1; i < P.length; i++) {
    const p = P[i]; if (p.pz === undefined) { p.pz = p.z = az; }
    const vx = (p.x - p.px) * damping, vy = (p.y - p.py) * damping, vz = (p.z - p.pz) * damping;
    p.px = p.x; p.py = p.y; p.pz = p.z;
    p.x += vx + wind * dt * dt; p.y += vy - gravity * dt * dt; p.z += vz;
  }
  P[0].x = P[0].px = ax; P[0].y = P[0].py = ay; P[0].z = P[0].pz = az;
  for (let it = 0; it < 5; it++) for (let i = 1; i < P.length; i++) {
    const a = P[i - 1], b = P[i], dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.hypot(dx, dy, dz) || 1e-6, k = (d - rope.seg) / d;
    if (i === 1) { b.x -= dx * k; b.y -= dy * k; b.z -= dz * k; } else { a.x += dx * k * 0.5; a.y += dy * k * 0.5; a.z += dz * k * 0.5; b.x -= dx * k * 0.5; b.y -= dy * k * 0.5; b.z -= dz * k * 0.5; }
  }
}
