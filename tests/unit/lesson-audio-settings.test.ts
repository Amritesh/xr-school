import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  effectiveLessonVolume,
  getLessonAudioSettings,
  getLessonCaption,
  resetLessonAudioForTests,
  setLessonAudioSettings,
  subscribeLessonAudio,
} from '../../apps/web/lib/lessonAudioSettings';
import { playNarration, stopNarration } from '../../apps/web/components/simulations/narrationAudio';
import { createRainwaterAudio } from '../../apps/web/lib/rainwaterSounds';

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    values,
  };
}

function stubBrowser({ webdriver, context = true }: { webdriver: boolean; context?: boolean }) {
  const created: string[] = [];
  const spoken: { text: string; volume: number }[] = [];
  class StubAudio {
    preload = '';
    volume = 1;
    muted = false;
    currentTime = 0;
    src = '';
    onerror: (() => void) | null = null;
    constructor() {
      created.push('audio');
    }
    pause() {}
    load() {}
    setAttribute() {}
    play() {
      return Promise.reject(new Error('no clip'));
    }
  }
  class StubUtterance {
    rate = 1;
    volume = 1;
    voice = null;
    constructor(readonly text: string) {}
  }
  class StubAudioContext {
    constructor() {
      created.push('context');
    }
  }
  const speechSynthesis = {
    cancel: vi.fn(),
    resume: vi.fn(),
    getVoices: () => [],
    speak: (utterance: StubUtterance) => spoken.push({ text: utterance.text, volume: utterance.volume }),
  };
  vi.stubGlobal('navigator', { webdriver });
  vi.stubGlobal('localStorage', memoryStorage());
  vi.stubGlobal('Audio', StubAudio);
  vi.stubGlobal('SpeechSynthesisUtterance', StubUtterance);
  vi.stubGlobal('window', context ? { speechSynthesis, AudioContext: StubAudioContext } : { speechSynthesis });
  return { created, spoken, speechSynthesis };
}

const settle = async () => {
  for (let i = 0; i < 4; i += 1) await Promise.resolve();
};

beforeEach(() => resetLessonAudioForTests());
afterEach(() => {
  stopNarration();
  resetLessonAudioForTests();
  vi.unstubAllGlobals();
});

describe('lesson audio settings', () => {
  it('stays silent under browser automation but still shows the caption', async () => {
    const browser = stubBrowser({ webdriver: true });
    playNarration('Namaste, young explorers!');
    await settle();
    expect(browser.created).toEqual([]);
    expect(browser.spoken).toEqual([]);
    expect(getLessonCaption()?.text).toBe('Namaste, young explorers!');
    expect(effectiveLessonVolume()).toBe(0);

    const sounds = createRainwaterAudio();
    sounds.play('earn');
    sounds.setRain(0.8);
    expect(browser.created).toEqual([]);
    sounds.dispose();
  });

  it('speaks at the chosen volume and not at all when muted', async () => {
    // The HTML audio path, with its missing clip falling back to speech.
    const browser = stubBrowser({ webdriver: false, context: false });
    setLessonAudioSettings({ volume: 0.4 });
    playNarration('First line.');
    await settle();
    expect(browser.spoken).toEqual([{ text: 'First line.', volume: 0.4 }]);

    setLessonAudioSettings({ muted: true });
    expect(browser.speechSynthesis.cancel).toHaveBeenCalled();
    playNarration('Second line.');
    await settle();
    expect(browser.spoken).toHaveLength(1);
    expect(getLessonCaption()?.text).toBe('Second line.');
  });

  it('keeps the settings for the next visit and tells listeners', () => {
    const storage = memoryStorage();
    vi.stubGlobal('localStorage', storage);
    const heard = vi.fn();
    const stop = subscribeLessonAudio(heard);
    setLessonAudioSettings({ volume: 2, captions: false });
    expect(getLessonAudioSettings()).toEqual({ volume: 1, muted: false, captions: false });
    setLessonAudioSettings({ volume: 0.5 });
    expect(heard).toHaveBeenCalledTimes(2);
    stop();

    resetLessonAudioForTests();
    vi.stubGlobal('localStorage', storage);
    expect(getLessonAudioSettings()).toEqual({ volume: 0.5, muted: false, captions: false });
  });

  it('clears the caption when narration stops with the lesson', () => {
    stubBrowser({ webdriver: true });
    playNarration('A line.');
    stopNarration();
    expect(getLessonCaption()).toBeNull();
  });
});
