import {
  clearLessonCaption,
  effectiveLessonVolume,
  isAutomatedBrowser,
  showLessonCaption,
  subscribeLessonAudio,
} from "@/lib/lessonAudioSettings";

let narrationAudio: HTMLAudioElement | null = null;
let narrationGain: GainNode | null = null;
let followingSettings = false;
let narrationContext: AudioContext | null = null;
let narrationSource: AudioBufferSourceNode | null = null;
let playSequence = 0;
const NARRATION_ASSET_VERSION = "20260725-neerja-storyteller";

export function narrationKey(text: string) {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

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

function speechFallback(text: string) {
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
  const voices = speech.getVoices();
  utterance.voice = voices.find((voice) => voice.lang.startsWith("en-IN")) ?? voices.find((voice) => voice.lang.startsWith("en")) ?? null;
  speech.speak(utterance);
}

export function playNarration(text: string) {
  const sequence = ++playSequence;
  showLessonCaption(text);
  if (isAutomatedBrowser()) return;
  followSettings();
  const context = audioContext();
  if (context) {
    narrationSource?.stop();
    narrationSource = null;
    void context.resume().then(async () => {
      const response = await fetch(narrationUrl(text));
      if (!response.ok) throw new Error(`Narration audio ${response.status}`);
      const buffer = await context.decodeAudioData(await response.arrayBuffer());
      if (sequence !== playSequence) return;
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(narrationGain ?? context.destination);
      source.start();
      narrationSource = source;
    }).catch(() => playHtmlNarration(text, sequence));
    return;
  }
  playHtmlNarration(text, sequence);
}

function playHtmlNarration(text: string, sequence: number) {
  if (sequence !== playSequence) return;
  const audio = audioElement();
  if (!audio) return;
  audio.pause();
  audio.currentTime = 0;
  audio.volume = effectiveLessonVolume();
  audio.muted = false;
  audio.src = narrationUrl(text);
  audio.load();
  const fallback = () => speechFallback(text);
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
