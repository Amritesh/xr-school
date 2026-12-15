import { ALARM_SCENARIO, flameBurning, type CombustionState } from './combustionLabLesson';

export type CombustionSound = 'select' | 'token' | 'flame-off' | 'flame-on' | 'magnify' | 'reveal' | 'correct' | 'hint' | 'stage';
export type CombustionLoop = 'room' | 'candle' | 'burner' | 'kitchen' | 'engine' | 'power' | 'alarm';

/** Alarm limits: moderate volume (about -12 dBFS) and a slow two-tone, never faster than 1 Hz. */
export const ALARM_GAIN = 0.25;
export const ALARM_TONE_SECONDS = 1;

function progressed(before: CombustionState, after: CombustionState) {
  return (
    (after.zones.hottest && !before.zones.hottest) ||
    (after.zones.luminous && !before.zones.luminous) ||
    (after.types.chosen && !before.types.chosen) ||
    after.uses.matched.length > before.uses.matched.length ||
    after.safety.answered.filter(Boolean).length > before.safety.answered.filter(Boolean).length ||
    after.quiz.current > before.quiz.current ||
    (after.quiz.complete && !before.quiz.complete)
  );
}

/** Which short cues a lesson state change should play. */
export function soundsFor(before: CombustionState, after: CombustionState): CombustionSound[] {
  if (before === after) return [];
  if (after.scene !== before.scene) return ['stage'];
  const wasBurning = flameBurning(before);
  const isBurning = flameBurning(after);
  if (after.triangle.removed.length > before.triangle.removed.length) return wasBurning ? ['token', 'flame-off'] : ['token'];
  if (after.triangle.removed.length < before.triangle.removed.length) return isBurning ? ['token', 'flame-on'] : ['token'];
  if (progressed(before, after)) return ['correct'];
  if (after.types.revealed && !before.types.revealed) return ['reveal'];
  if (after.zones.lastZone !== before.zones.lastZone || after.zones.inspected.length > before.zones.inspected.length) return ['magnify'];
  if (after.intro.found.length > before.intro.found.length || after.uses.last !== before.uses.last) return ['select'];
  if (after.feedback && after.feedback !== before.feedback) return ['hint'];
  return [];
}

/** Quiet background loops for the current state; exhibit sounds only for the exhibit the learner picked. */
export function loopsFor(state: CombustionState): CombustionLoop[] {
  switch (state.scene) {
    case 'intro':
    case 'zones':
      return ['room', 'candle'];
    case 'types':
      return ['room', 'burner'];
    case 'uses': {
      const byUse = { cooking: 'kitchen', transport: 'engine', heating: 'burner', electricity: 'power' } as const;
      return state.uses.last ? ['room', byUse[state.uses.last]] : ['room'];
    }
    case 'safety':
      return !state.safety.answered[ALARM_SCENARIO] && state.safety.current === ALARM_SCENARIO ? ['room', 'alarm'] : ['room'];
    default:
      return ['room'];
  }
}

const TONES: Record<CombustionSound, { from: number; to: number; seconds: number; type: OscillatorType; volume: number }[]> = {
  select: [{ from: 520, to: 660, seconds: 0.09, type: 'triangle', volume: 0.05 }],
  token: [{ from: 260, to: 160, seconds: 0.07, type: 'square', volume: 0.04 }],
  'flame-off': [{ from: 420, to: 140, seconds: 0.45, type: 'sine', volume: 0.05 }],
  'flame-on': [{ from: 160, to: 420, seconds: 0.4, type: 'sine', volume: 0.05 }],
  magnify: [{ from: 700, to: 980, seconds: 0.18, type: 'sine', volume: 0.04 }],
  reveal: [{ from: 440, to: 660, seconds: 0.22, type: 'triangle', volume: 0.05 }],
  hint: [{ from: 240, to: 190, seconds: 0.22, type: 'sine', volume: 0.06 }],
  stage: [{ from: 440, to: 620, seconds: 0.2, type: 'sine', volume: 0.05 }],
  correct: [
    { from: 523, to: 523, seconds: 0.12, type: 'triangle', volume: 0.06 },
    { from: 659, to: 659, seconds: 0.12, type: 'triangle', volume: 0.06 },
    { from: 784, to: 784, seconds: 0.25, type: 'triangle', volume: 0.07 },
  ],
};

/** Loop recipes: filtered noise (room, candle, burner, kitchen, engine, power) or the two-tone alarm. */
const LOOPS: Record<Exclude<CombustionLoop, 'alarm'>, { filter: BiquadFilterType; frequency: number; q: number; gain: number }> = {
  room: { filter: 'lowpass', frequency: 300, q: 0.5, gain: 0.012 },
  candle: { filter: 'bandpass', frequency: 900, q: 0.8, gain: 0.01 },
  burner: { filter: 'lowpass', frequency: 180, q: 1.2, gain: 0.04 },
  kitchen: { filter: 'bandpass', frequency: 1200, q: 0.7, gain: 0.015 },
  engine: { filter: 'lowpass', frequency: 120, q: 4, gain: 0.04 },
  power: { filter: 'lowpass', frequency: 90, q: 1, gain: 0.03 },
};

/** Generated sounds, so the lesson stays offline and adds no audio files. */
export function createCombustionAudio() {
  let context: AudioContext | null = null;
  let noise: AudioBuffer | null = null;
  const running = new Map<CombustionLoop, { stop(): void }>();

  function ensureContext() {
    if (typeof window === 'undefined' || !window.AudioContext) return null;
    context ??= new window.AudioContext();
    void context.resume();
    return context;
  }

  function noiseBuffer(audio: AudioContext) {
    if (noise) return noise;
    noise = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    return noise;
  }

  function startLoop(audio: AudioContext, loop: CombustionLoop) {
    const gain = audio.createGain();
    gain.connect(audio.destination);
    if (loop === 'alarm') {
      const oscillator = audio.createOscillator();
      oscillator.type = 'triangle';
      const now = audio.currentTime;
      for (let i = 0; i < 600; i += 1) {
        oscillator.frequency.setValueAtTime(i % 2 === 0 ? 660 : 520, now + i * ALARM_TONE_SECONDS);
      }
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(ALARM_GAIN, now + 0.3);
      oscillator.connect(gain);
      oscillator.start();
      return { stop() { oscillator.stop(); gain.disconnect(); } };
    }
    const recipe = LOOPS[loop];
    const source = audio.createBufferSource();
    source.buffer = noiseBuffer(audio);
    source.loop = true;
    const filter = audio.createBiquadFilter();
    filter.type = recipe.filter;
    filter.frequency.value = recipe.frequency;
    filter.Q.value = recipe.q;
    gain.gain.setValueAtTime(0, audio.currentTime);
    gain.gain.linearRampToValueAtTime(recipe.gain, audio.currentTime + 0.6);
    source.connect(filter).connect(gain);
    source.start();
    return { stop() { source.stop(); gain.disconnect(); } };
  }

  return {
    play(sound: CombustionSound) {
      const audio = ensureContext();
      if (!audio) return;
      let start = audio.currentTime;
      for (const tone of TONES[sound]) {
        const oscillator = audio.createOscillator();
        const gain = audio.createGain();
        oscillator.type = tone.type;
        oscillator.frequency.setValueAtTime(tone.from, start);
        oscillator.frequency.exponentialRampToValueAtTime(tone.to, start + tone.seconds);
        gain.gain.setValueAtTime(tone.volume, start);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + tone.seconds);
        oscillator.connect(gain).connect(audio.destination);
        oscillator.start(start);
        oscillator.stop(start + tone.seconds);
        start += tone.seconds;
      }
    },
    setLoops(loops: CombustionLoop[]) {
      const audio = ensureContext();
      for (const [loop, handle] of running) {
        if (!loops.includes(loop)) { handle.stop(); running.delete(loop); }
      }
      if (!audio) return;
      for (const loop of loops) if (!running.has(loop)) running.set(loop, startLoop(audio, loop));
    },
    dispose() {
      for (const handle of running.values()) handle.stop();
      running.clear();
      void context?.close();
      context = null;
    },
  };
}
