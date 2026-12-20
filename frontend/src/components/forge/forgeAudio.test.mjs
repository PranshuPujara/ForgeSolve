import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createForgeAudio } from './forgeAudio.js';

test('audio unlocks, plays action sounds and stops immediately on dispose', async () => {
  const sources = [];
  let context;
  const param = { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} };
  const node = () => ({ gain: { ...param }, frequency: { ...param }, Q: { value: 0 }, connect() {}, disconnect() { this.disconnected = true; }, start() {}, stop() {} });
  class FakeAudioContext {
    constructor() { context = this; this.state = 'suspended'; this.sampleRate = 100; this.currentTime = 0; this.destination = {}; }
    createGain() { return node(); }
    createBuffer() { return { getChannelData: () => new Float32Array(200) }; }
    createOscillator() { const n = node(); sources.push(n); return n; }
    createBufferSource() { const n = node(); sources.push(n); return n; }
    createBiquadFilter() { return node(); }
    resume() { this.state = 'running'; return Promise.resolve(); }
    close() { this.state = 'closed'; return Promise.resolve(); }
  }
  globalThis.window = { AudioContext: FakeAudioContext };
  try {
    const audio = createForgeAudio();
    assert.equal(audio.enable(), true);
    assert.equal(context.state, 'running');
    audio.clink(); audio.hiss(); audio.chime(); audio.buzz();
    assert(sources.length > 4);
    assert(sources.some(source => source.loop === true));
    audio.dispose();
    assert.equal(context.state, 'closed');
    const count = sources.length;
    audio.clink();
    assert.equal(sources.length, count);
  } finally {
    delete globalThis.window;
  }
});
