import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLessonAudioSettings } from '../../apps/web/lib/lessonAudioSettings';
import { createBeeHum, HUM, humLevel } from '../../apps/web/lib/pollen/beeHum';

/** A sound engine that only writes down what it is asked. */
function fakeEngine() {
  const made: { gains: { gain: { value: number; setTargetAtTime: ReturnType<typeof vi.fn> } }[]; closed: number } = { gains: [], closed: 0 };
  const node = () => ({ type: '', frequency: { value: 0 }, connect: (to: unknown) => to, start: () => undefined });
  class Engine {
    currentTime = 0;
    state = 'running';
    destination = {};
    constructor() { engines.push(made); }
    createGain() { const one = { ...node(), gain: { value: 1, setTargetAtTime: vi.fn() } }; made.gains.push(one); return one; }
    createBiquadFilter() { return node(); }
    createOscillator() { return node(); }
    resume() { return Promise.resolve(); }
    close() { made.closed += 1; return Promise.resolve(); }
  }
  return Engine;
}
let engines: { gains: { gain: { value: number; setTargetAtTime: ReturnType<typeof vi.fn> } }[]; closed: number }[] = [];
beforeEach(() => { engines = []; vi.stubGlobal('window', { AudioContext: fakeEngine() }); vi.stubGlobal('navigator', { webdriver: false }); setLessonAudioSettings({ muted: false, volume: 1 }); });
afterEach(() => vi.unstubAllGlobals());

describe('the hum of the bee', () => {
  it('is soft, softer still while somebody speaks, and silent without a bee', () => {
    expect(humLevel(false, false)).toBe(0);
    expect(humLevel(false, true)).toBe(0);
    expect(HUM.alone).toBeLessThanOrEqual(0.08);
    expect(humLevel(true, true)).toBeLessThan(humLevel(true, false) / 3);
  });

  it('starts with the bee, sinks under the voice, and stops after it', () => {
    const hum = createBeeHum();
    hum.set(false, false);
    expect(engines, 'nothing is made before a bee flies').toHaveLength(0);
    hum.set(true, false); hum.set(true, false); hum.set(true, true); hum.set(false, true);
    const level = engines[0]!.gains[1]!.gain.setTargetAtTime;
    expect(level.mock.calls.map(([to]) => to)).toEqual([HUM.alone, HUM.underVoice, 0]);
    hum.dispose();
    expect(engines[0]!.closed).toBe(1);
  });

  it('is silent when the lesson is muted, also in the middle', () => {
    const hum = createBeeHum();
    setLessonAudioSettings({ muted: true });
    hum.set(true, false);
    expect(engines).toHaveLength(0);
    setLessonAudioSettings({ muted: false });
    hum.set(true, false);
    setLessonAudioSettings({ muted: true });
    expect(engines[0]!.gains[0]!.gain.value).toBe(0);
    hum.dispose();
  });

  it('never makes a sound in an automated browser', () => {
    vi.stubGlobal('navigator', { webdriver: true });
    const hum = createBeeHum();
    hum.set(true, false);
    expect(engines).toHaveLength(0);
  });
});
