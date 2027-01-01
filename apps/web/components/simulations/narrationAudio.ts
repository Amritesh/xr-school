import {
  clearLessonCaption,
  effectiveLessonVolume,
  isAutomatedBrowser,
  showLessonCaption,
  subscribeLessonAudio,
} from "@/lib/lessonAudioSettings";
import { narrationKey } from "@/lib/narrationKey";

export { narrationKey };

let narrationAudio: HTMLAudioElement | null = null;
let narrationGain: GainNode | null = null;
let followingSettings = false;
let narrationContext: AudioContext | null = null;
let narrationSource: AudioBufferSourceNode | null = null;
let playSequence = 0;
const NARRATION_ASSET_VERSION = "20260725-neerja-storyteller";

function narrationUrl(text: string) {
  const key = narrationKey(text);
  return `/narration/${key}.mp3?v=${NARRATION_ASSET_VERSION}`;
}

function audioElement() {
  if (typeof window === "undefined") return null;
  if (!narrationAudio) {
    narrationAudio = new Audio();
    narrationAudio.preload = "auto";
    narrationAudio.volume = effectiveLessonVolume();
    narrationAudio.muted = false;
    narrationAudio.setAttribute("playsinline", "true");
  }
  return narrationAudio;
}

function audioContext() {
  if (typeof window === "undefined") return null;
  const AudioContextConstructor = window.AudioContext ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextConstructor) return null;
  if (!narrationContext) {
    narrationContext = new AudioContextConstructor();
    narrationGain = narrationContext.createGain();
    narrationGain.gain.value = effectiveLessonVolume();
    narrationGain.connect(narrationContext.destination);
  }
  return narrationContext;
}

/** Volume and mute apply at once, to the line already playing too. */
function followSettings() {
  if (followingSettings) return;
  followingSettings = true;
  subscribeLessonAudio(() => {
    const volume = effectiveLessonVolume();
    if (narrationGain) narrationGain.gain.value = volume;
    if (narrationAudio) narrationAudio.volume = volume;
    if (volume === 0 && typeof window !== "undefined") window.speechSynthesis?.cancel();
  });
}

export function unlockNarration() {
  if (isAutomatedBrowser()) return;
  const context = audioContext();
  if (context?.state === "suspended") void context.resume();
}

const FEMALE_VOICE = /neerja|heera|veena|isha|sangeeta|female|zira|aria|jenny|samantha|hazel|susan|sonia|libby/i;
const MALE_VOICE = /\bmale\b|ravi|prabhat|rishi|david|mark|george|guy|ryan|daniel|james/i;
/** The recorded guide is an Indian woman, so a line without a clip is said by the nearest voice the device has. */
export function chooseVoice<Voice extends { readonly name?: string; readonly lang: string }>(voices: readonly Voice[]): Voice | null {
  const score = ({ name = "", lang }: Voice) => (/^en[-_]IN/i.test(lang) ? 2 : 0) + (FEMALE_VOICE.test(name) ? 3 : MALE_VOICE.test(name) ? 0 : 1);
  return voices.filter(({ lang }) => /^en/i.test(lang)).reduce<Voice | null>((best, voice) => (best && score(best) >= score(voice) ? best : voice), null);
}

function speechFallback(text: string, onEnd?: () => void) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  // Windows speaks through the OS speech engine, which Chrome's --mute-audio cannot silence.
  if (isAutomatedBrowser()) return;
  const volume = effectiveLessonVolume();
  if (volume === 0) return;
  const speech = window.speechSynthesis;
  speech.cancel();
  speech.resume();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.rate = 0.88;
  utterance.volume = volume;
  utterance.voice = chooseVoice(speech.getVoices());
  // Voices can load late: the browser is still asked for an Indian accent.
  utterance.lang = utterance.voice?.lang ?? "en-IN";
  if (onEnd) utterance.onend = onEnd;
  speech.speak(utterance);
}

/** Lines fetched before they are needed, so that no line starts late on a slow connection. */
const ready = new Map<string, Promise<ArrayBuffer>>();
export function prepareNarration(lines: readonly string[]) {
  if (isAutomatedBrowser() || effectiveLessonVolume() === 0) return;
  for (const line of lines) {
    const url = narrationUrl(line);
    if (ready.has(url)) continue;
    const clip = fetch(url).then(response => { if (!response.ok) throw new Error(`Narration audio ${response.status}`); return response.arrayBuffer(); });
    clip.catch(() => ready.delete(url));
    ready.set(url, clip);
    if (ready.size > 6) ready.delete(ready.keys().next().value!);
  }
}

/** `onEnd` runs when the line has been said to its end, not when another line or a stop cuts it off. */
export function playNarration(text: string, onEnd?: () => void) {
  const sequence = ++playSequence;
  const ended = onEnd && (() => { if (sequence === playSequence) onEnd(); });
  showLessonCaption(text);
  if (isAutomatedBrowser()) return;
  followSettings();
  const context = audioContext();
  if (context) {
    narrationSource?.stop();
    narrationSource = null;
    void context.resume().then(async () => {
      prepareNarration([text]);
      const url = narrationUrl(text);
      const clip = ready.get(url);
      let sound: ArrayBuffer;
      if (clip) sound = (await clip).slice(0);
      else {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Narration audio ${response.status}`);
        sound = await response.arrayBuffer();
      }
      const buffer = await context.decodeAudioData(sound);
      if (sequence !== playSequence) return;
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(narrationGain ?? context.destination);
      if (ended) source.onended = ended;
      source.start();
      narrationSource = source;
    }).catch(() => playHtmlNarration(text, sequence, ended));
    return;
  }
  playHtmlNarration(text, sequence, ended);
}

/** Says several recorded lines one after another; any new line or a stop ends the rest. `onEnd` runs after the last. */
export function playNarrationLines(lines: readonly string[], onEnd?: () => void) {
  const [line, ...rest] = lines;
  if (line === undefined) return;
  playNarration(line, rest.length > 0 ? () => playNarrationLines(rest, onEnd) : onEnd);
}

function playHtmlNarration(text: string, sequence: number, onEnd?: () => void) {
  if (sequence !== playSequence) return;
  const audio = audioElement();
  if (!audio) return;
  audio.pause();
  audio.currentTime = 0;
  audio.volume = effectiveLessonVolume();
  audio.muted = false;
  audio.src = narrationUrl(text);
  audio.load();
  const fallback = () => speechFallback(text, onEnd);
  audio.onended = onEnd ?? null;
  audio.onerror = fallback;
  audio.play().catch(fallback);
}

export function stopNarration() {
  playSequence += 1;
  clearLessonCaption();
  narrationSource?.stop();
  narrationSource = null;
  if (narrationAudio) {
    narrationAudio.pause();
    narrationAudio.currentTime = 0;
  }
  if (typeof window !== "undefined") window.speechSynthesis?.cancel();
}
