"use client";

import { useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import {
  getDefaultLessonAudioSettings,
  getLessonAudioSettings,
  getLessonCaption,
  setLessonAudioSettings,
  subscribeLessonAudio,
} from "@/lib/lessonAudioSettings";

/**
 * Captions and sound controls for any lesson that speaks through
 * `narrationAudio.ts`: the guide's line on screen as it is said, and one mute,
 * volume and captions setting that every lesson shares and remembers.
 * Brand tokens from the design language (sections 3.1 and 9.2).
 */

const NIGHT = "#160A33";
const NIGHT_RAISED = "#241452";
const PURPLE = "#7A2CFF";
const YELLOW = "#FFC300";
const PAPER = "#F6F1FF";
const MUTED_TEXT = "#D9CFFF";

const noCaption = () => null;

export function useLessonAudioSettings() {
  return useSyncExternalStore(
    subscribeLessonAudio,
    getLessonAudioSettings,
    getDefaultLessonAudioSettings,
  );
}

export function useLessonCaption() {
  return useSyncExternalStore(subscribeLessonAudio, getLessonCaption, noCaption);
}

interface CaptionBarProps {
  /** The guide's name, shown above the line, e.g. "Droppy". */
  speaker: string;
  /** The guide's face in the yellow circle. */
  avatar: ReactNode;
  style?: CSSProperties;
}

/** Bottom-centre caption bar: the guide's current line, while captions are on. */
export function LessonCaptionBar({ speaker, avatar, style }: CaptionBarProps) {
  const { captions } = useLessonAudioSettings();
  const caption = useLessonCaption();
  if (!captions || !caption) return null;
  return (
    <div
      data-testid="lesson-caption"
      role="region"
      aria-label={`${speaker} says`}
      style={{
        display: "flex",
        alignItems: "flex-start",
        gap: 12,
        boxSizing: "border-box",
        padding: "10px 16px 11px 10px",
        borderRadius: 22,
        border: `3px solid ${YELLOW}`,
        background: NIGHT,
        color: PAPER,
        boxShadow: "0 6px 0 rgba(22,10,51,0.45)",
        ...style,
      }}
    >
      <span
        aria-hidden
        style={{
          flex: "0 0 auto",
          display: "grid",
          placeItems: "center",
          width: 40,
          height: 40,
          borderRadius: "50%",
          background: YELLOW,
          fontSize: 22,
        }}
      >
        {avatar}
      </span>
      <div style={{ minWidth: 0 }}>
        <div
          style={{
            color: YELLOW,
            fontSize: "0.72rem",
            fontWeight: 900,
            letterSpacing: "0.1em",
            textTransform: "uppercase",
          }}
        >
          {speaker}
        </div>
        <p
          key={caption.sequence}
          aria-live="polite"
          style={{ margin: "2px 0 0", fontSize: "1rem", fontWeight: 700, lineHeight: 1.4 }}
        >
          {caption.text}
        </p>
      </div>
    </div>
  );
}

interface SoundControlsProps {
  onReplay: () => void;
  /** Left out by lessons whose words are always on screen. */
  captionsButton?: boolean;
  style?: CSSProperties;
}

/** Replay, mute, volume and captions: one row of real buttons, 44 px tall. */
export function LessonSoundControls({ onReplay, captionsButton = true, style }: SoundControlsProps) {
  const { volume, muted, captions } = useLessonAudioSettings();
  const silent = muted || volume === 0;
  return (
    <div
      role="group"
      aria-label="Sound and captions"
      style={{
        display: "flex",
        alignItems: "center",
        gap: 6,
        padding: 5,
        borderRadius: 999,
        border: `3px solid ${PURPLE}`,
        background: NIGHT,
        ...style,
      }}
    >
      <button type="button" onClick={onReplay} style={controlButton} aria-label="Replay narration">
        <span aria-hidden>⟲</span> Replay
      </button>
      <button
        type="button"
        aria-pressed={silent}
        aria-label={silent ? "Sound off. Turn sound on" : "Sound on. Mute"}
        onClick={() =>
          setLessonAudioSettings(
            silent ? { muted: false, volume: volume === 0 ? 0.8 : volume } : { muted: true },
          )
        }
        style={{ ...controlButton, minWidth: 92, background: silent ? NIGHT_RAISED : controlButton.background }}
      >
        <span aria-hidden>{silent ? "🔇" : "🔊"}</span> {silent ? "Muted" : "Sound"}
      </button>
      <input
        type="range"
        min={0}
        max={100}
        step={5}
        value={Math.round((muted ? 0 : volume) * 100)}
        aria-label="Volume"
        aria-valuetext={`${Math.round((muted ? 0 : volume) * 100)} percent`}
        onChange={(event) => {
          const next = Number(event.target.value) / 100;
          setLessonAudioSettings({ volume: next, muted: next === 0 });
        }}
        style={{ width: 92, accentColor: YELLOW, cursor: "pointer" }}
      />
      {captionsButton && (
        <button
          type="button"
          aria-pressed={captions}
          aria-label={captions ? "Captions on. Hide captions" : "Captions off. Show captions"}
          onClick={() => setLessonAudioSettings({ captions: !captions })}
          style={{
            ...controlButton,
            color: captions ? NIGHT : MUTED_TEXT,
            background: captions ? YELLOW : NIGHT_RAISED,
          }}
        >
          CC
        </button>
      )}
    </div>
  );
}

const controlButton: CSSProperties = {
  minHeight: 44,
  padding: "0 14px",
  borderRadius: 999,
  border: 0,
  background: PURPLE,
  color: PAPER,
  fontWeight: 800,
  fontSize: "0.85rem",
  cursor: "pointer",
  whiteSpace: "nowrap",
};
