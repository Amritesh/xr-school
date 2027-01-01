/** The soft hum of a flying bee, made in code. It follows the lesson's sound settings and sinks away under the guide's voice. */
import { effectiveLessonVolume, isAutomatedBrowser, subscribeLessonAudio } from '../lessonAudioSettings';

/** Much quieter than the voice, and hardly there while somebody speaks. */
export const HUM = { alone: 0.05, underVoice: 0.012 } as const;
export const humLevel = (flying: boolean, talking: boolean) => (flying ? (talking ? HUM.underVoice : HUM.alone) : 0);

export function createBeeHum() {
  let context: AudioContext | null = null;
  let [master, hum]: (GainNode | null)[] = [null, null];
  let now = 0;
  const stopFollowing = subscribeLessonAudio(() => { if (master) master.gain.value = effectiveLessonVolume(); });

  function start() {
    // Never a sound under automation, and no sound engine at all while muted.
    if (typeof window === 'undefined' || !window.AudioContext || isAutomatedBrowser() || effectiveLessonVolume() === 0) return null;
    if (context) return context;
    context = new window.AudioContext();
    master = context.createGain();
    master.gain.value = effectiveLessonVolume();
    hum = context.createGain();
    hum.gain.value = 0;
    const soft = context.createBiquadFilter();
    soft.type = 'lowpass';
    soft.frequency.value = 850;
    // Two wings a little out of step, and a slow rise and fall.
    for (const pitch of [205, 211]) { const wing = context.createOscillator(); wing.type = 'sawtooth'; wing.frequency.value = pitch; wing.connect(soft); wing.start(); }
    const [sway, depth] = [context.createOscillator(), context.createGain()];
    sway.frequency.value = 0.9;
    depth.gain.value = 160;
    sway.connect(depth).connect(soft.frequency);
    sway.start();
    soft.connect(hum).connect(master).connect(context.destination);
    return context;
  }
  return {
    /** Called every frame. */
    set(flying: boolean, talking: boolean) {
      const level = humLevel(flying, talking);
      if (level === now && (level === 0 || context)) return;
      const audio = level > 0 ? start() : context;
      if (!audio) return;
      now = level;
      if (level > 0 && audio.state === 'suspended') void audio.resume();
      hum!.gain.setTargetAtTime(level, audio.currentTime, 0.18);
    },
    dispose() { stopFollowing(); void context?.close(); context = null; },
  };
}
