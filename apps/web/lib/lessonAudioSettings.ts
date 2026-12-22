/**
 * The learner's sound settings, shared by every lesson: one volume and one mute
 * for the guide's voice and the lesson's sound effects, kept between visits,
 * plus the line the guide is saying now so a caption bar can show it.
 *
 * Under browser automation (`navigator.webdriver`) lessons never make a sound:
 * tests and screenshots run while the owner works, and Windows speech
 * synthesis ignores Chrome's `--mute-audio`.
 */

export interface LessonAudioSettings {
  /** 0 to 1. */
  readonly volume: number;
  readonly muted: boolean;
  readonly captions: boolean;
}

export interface LessonCaption {
  readonly text: string;
  /** Increases every time a line starts, so a replay of the same line still counts. */
  readonly sequence: number;
}

const STORAGE_KEY = 'xr-school:lesson-audio';
const DEFAULTS: LessonAudioSettings = { volume: 1, muted: false, captions: true };

let settings: LessonAudioSettings = DEFAULTS;
let loaded = false;
let caption: LessonCaption | null = null;
let captionSequence = 0;
const listeners = new Set<() => void>();

export function isAutomatedBrowser(): boolean {
  return typeof navigator !== 'undefined' && navigator.webdriver === true;
}

function load() {
  if (loaded) return;
  loaded = true;
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
    if (!raw) return;
    const stored = JSON.parse(raw) as Partial<LessonAudioSettings>;
    settings = {
      volume: typeof stored.volume === 'number' ? clampVolume(stored.volume) : DEFAULTS.volume,
      muted: typeof stored.muted === 'boolean' ? stored.muted : DEFAULTS.muted,
      captions: typeof stored.captions === 'boolean' ? stored.captions : DEFAULTS.captions,
    };
  } catch {
    settings = DEFAULTS;
  }
}

function clampVolume(value: number) {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : DEFAULTS.volume;
}

function notify() {
  for (const listener of listeners) listener();
}

export function getLessonAudioSettings(): LessonAudioSettings {
  load();
  return settings;
}

/** Server render: the defaults, so the first client render matches. */
export function getDefaultLessonAudioSettings(): LessonAudioSettings {
  return DEFAULTS;
}

export function setLessonAudioSettings(change: Partial<LessonAudioSettings>) {
  load();
  const next: LessonAudioSettings = {
    ...settings,
    ...change,
    volume: change.volume === undefined ? settings.volume : clampVolume(change.volume),
  };
  if (
    next.volume === settings.volume
    && next.muted === settings.muted
    && next.captions === settings.captions
  ) {
    return;
  }
  settings = next;
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Private browsing or a full store: the setting still holds for this visit.
  }
  notify();
}

/** The gain lessons should play at: 0 when muted or automated. */
export function effectiveLessonVolume(): number {
  if (isAutomatedBrowser()) return 0;
  const { volume, muted } = getLessonAudioSettings();
  return muted ? 0 : volume;
}

export function subscribeLessonAudio(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getLessonCaption(): LessonCaption | null {
  return caption;
}

export function showLessonCaption(text: string) {
  captionSequence += 1;
  caption = { text, sequence: captionSequence };
  notify();
}

export function clearLessonCaption() {
  if (caption === null) return;
  caption = null;
  notify();
}

/** Tests only: forget the stored settings and caption. */
export function resetLessonAudioForTests() {
  settings = DEFAULTS;
  loaded = false;
  caption = null;
  notify();
}
