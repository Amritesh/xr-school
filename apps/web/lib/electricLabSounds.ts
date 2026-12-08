import { stationCircuit, type ElectricState, type Exhibit } from './electricLabLesson';

/**
 * Quiet synthesised cues from the brief's sound cue sheet. There are no arcing, sparking or shock sounds:
 * a short circuit and an unsafe choice both get the same calm alert.
 */
export const SOUND_IDS = [
  'select', 'snap', 'switch', 'bulb-on', 'bulb-off', 'tick', 'correct', 'try-again',
  'whoosh', 'chime', 'hum', 'ding', 'safety-alert', 'stage',
] as const;
export type ElectricSound = (typeof SOUND_IDS)[number];

/** No cue is louder than this (linear gain, about −12 dBFS). */
export const MAX_GAIN = 0.25;

interface Tone { from: number; to: number; seconds: number; type: OscillatorType; volume: number }
export const TONES: Record<ElectricSound, readonly Tone[]> = {
  select: [{ from: 520, to: 660, seconds: 0.09, type: 'triangle', volume: 0.05 }],
  snap: [{ from: 1800, to: 900, seconds: 0.04, type: 'square', volume: 0.03 }],
  switch: [{ from: 900, to: 500, seconds: 0.05, type: 'square', volume: 0.04 }],
  'bulb-on': [
    { from: 660, to: 660, seconds: 0.1, type: 'sine', volume: 0.05 },
    { from: 990, to: 990, seconds: 0.22, type: 'sine', volume: 0.05 },
  ],
  'bulb-off': [{ from: 440, to: 260, seconds: 0.3, type: 'sine', volume: 0.04 }],
  tick: [{ from: 1200, to: 1100, seconds: 0.04, type: 'triangle', volume: 0.04 }],
  correct: [
    { from: 523, to: 523, seconds: 0.12, type: 'triangle', volume: 0.06 },
    { from: 659, to: 659, seconds: 0.12, type: 'triangle', volume: 0.06 },
    { from: 784, to: 784, seconds: 0.25, type: 'triangle', volume: 0.07 },
  ],
  'try-again': [{ from: 300, to: 240, seconds: 0.22, type: 'sine', volume: 0.06 }],
  whoosh: [{ from: 340, to: 120, seconds: 0.45, type: 'triangle', volume: 0.04 }],
  chime: [
    { from: 880, to: 880, seconds: 0.12, type: 'sine', volume: 0.05 },
    { from: 1175, to: 1175, seconds: 0.3, type: 'sine', volume: 0.05 },
  ],
  hum: [{ from: 120, to: 118, seconds: 0.7, type: 'sine', volume: 0.06 }],
  ding: [{ from: 1320, to: 1310, seconds: 0.6, type: 'sine', volume: 0.06 }],
  // Calm, two soft falling tones: a short circuit and an unsafe choice. Nothing in this table is louder.
  'safety-alert': [
    { from: 440, to: 440, seconds: 0.16, type: 'sine', volume: 0.08 },
    { from: 370, to: 370, seconds: 0.26, type: 'sine', volume: 0.08 },
  ],
  stage: [{ from: 440, to: 620, seconds: 0.2, type: 'sine', volume: 0.05 }],
};

const EXHIBIT_SOUND: Record<Exhibit, ElectricSound> = { lamp: 'chime', fan: 'whoosh', kettle: 'hum', magnet: 'ding' };

/** Which short cues a lesson state change should play. */
export function soundsFor(before: ElectricState, after: ElectricState): ElectricSound[] {
  if (before === after) return [];
  if (after.scene !== before.scene) return ['stage'];
  const wrong = after.wrongTries > before.wrongTries;

  switch (after.scene) {
    case 'current': {
      if (after.current.on !== before.current.on) return ['switch', after.current.on ? 'bulb-on' : 'bulb-off'];
      if (after.current.answered && !before.current.answered) return ['correct'];
      if (after.current.traced > before.current.traced) return after.current.traced === 3 ? ['correct'] : ['select'];
      return wrong ? ['try-again'] : [];
    }
    case 'build': {
      const was = stationCircuit(before);
      const now = stationCircuit(after);
      const out: ElectricSound[] = [];
      if (after.build.switchClosed !== before.build.switchClosed) out.push('switch');
      else if (after.build.placed.length > before.build.placed.length) out.push('snap');
      else if (JSON.stringify(after.build.wires) !== JSON.stringify(before.build.wires)) {
        const attached = after.build.wires.some((link, i) => link.ends.some((end, e) => end !== null && end !== before.build.wires[i]!.ends[e]));
        out.push(attached ? 'snap' : 'select');
      }
      if (now.status === 'short' && was.status !== 'short') out.push('safety-alert');
      else if (now.bulbLit && !was.bulbLit) out.push('bulb-on');
      else if (!now.bulbLit && was.bulbLit) out.push('bulb-off');
      else if (wrong) out.push('try-again');
      return out;
    }
    case 'materials': {
      if (after.materials.sorted.length > before.materials.sorted.length) return ['correct'];
      if (wrong) return ['try-again'];
      return after.materials.inSlot !== before.materials.inSlot ? ['tick'] : [];
    }
    case 'torch': {
      const was = before.torch.phase;
      const now = after.torch.phase;
      if (now === 'lit' && was !== 'lit') return ['switch', 'bulb-on', 'correct'];
      if (now === 'find' && was === 'press') return ['switch'];
      if (now === 'fix' && was === 'find') return ['select'];
      if (now === 'retest' && was === 'fix') return ['snap'];
      if (after.torch.round !== before.torch.round) return ['tick'];
      return wrong ? ['try-again'] : [];
    }
    case 'uses': {
      if (after.uses.matched.length > before.uses.matched.length) return ['correct'];
      const switchedOn = after.uses.on.find(exhibit => !before.uses.on.includes(exhibit));
      if (switchedOn) return [EXHIBIT_SOUND[switchedOn]];
      if (after.uses.on.length < before.uses.on.length) return ['select'];
      return wrong ? ['try-again'] : [];
    }
    case 'safety': {
      if (after.safety.answered.filter(Boolean).length > before.safety.answered.filter(Boolean).length) return ['correct'];
      if (wrong) return ['safety-alert'];
      return after.safety.open !== before.safety.open ? ['select'] : [];
    }
    case 'quiz': {
      if (after.quiz.current > before.quiz.current || (after.quiz.complete && !before.quiz.complete)) return ['correct'];
      return wrong ? ['try-again'] : [];
    }
  }
}

/** Generated sounds, so the lesson stays offline and adds no audio files. */
export function createElectricAudio() {
  let context: AudioContext | null = null;

  function ensureContext() {
    if (typeof window === 'undefined' || !window.AudioContext) return null;
    context ??= new window.AudioContext();
    void context.resume();
    return context;
  }

  return {
    play(sound: ElectricSound) {
      const audio = ensureContext();
      if (!audio) return;
      let start = audio.currentTime;
      for (const tone of TONES[sound]) {
        const oscillator = audio.createOscillator();
        const gain = audio.createGain();
        oscillator.type = tone.type;
        oscillator.frequency.setValueAtTime(tone.from, start);
        oscillator.frequency.exponentialRampToValueAtTime(tone.to, start + tone.seconds);
        gain.gain.setValueAtTime(Math.min(MAX_GAIN, tone.volume), start);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + tone.seconds);
        oscillator.connect(gain).connect(audio.destination);
        oscillator.start(start);
        oscillator.stop(start + tone.seconds);
        start += tone.seconds;
      }
    },
    dispose() {
      void context?.close();
      context = null;
    },
  };
}
