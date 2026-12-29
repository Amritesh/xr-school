/** A chapter's spoken words as an SRT file: the script stays the same whichever voice or character says it. */
import { narrationKey } from './narrationKey';

/** Children are read to slowly. These times only give an order and a rough length: the lesson waits for the child. */
const WORDS_A_SECOND = 2.2;
const PAUSE = 0.6;

function clock(seconds: number): string {
  const ms = Math.round(seconds * 1000);
  const two = (value: number) => String(Math.floor(value)).padStart(2, '0');
  return `${two(ms / 3_600_000)}:${two((ms / 60_000) % 60)}:${two((ms / 1000) % 60)},${String(ms % 1000).padStart(3, '0')}`;
}

export function toSrt(lines: readonly string[]): string {
  let at = 0;
  return lines.map((line, index) => {
    const end = at + Math.max(1.5, line.split(/\s+/).length / WORDS_A_SECOND);
    const cue = `${index + 1}\n${clock(at)} --> ${clock(end)}\n${line}\n`;
    at = end + PAUSE;
    return cue;
  }).join('\n');
}

/** The lines of an SRT file, in order. Text over two rows is one line. */
export function fromSrt(srt: string): string[] {
  return srt.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trim().split(/\n{2,}/).map((cue, index) => {
    const [, time, ...text] = cue.split('\n');
    if (!time?.includes(' --> ') || text.length === 0) throw new Error(`Line ${index + 1} of the script is not a number, a time and words`);
    return text.join(' ').trim();
  });
}

/** The clip each line needs. The name comes from the words alone, so a new voice makes the same files again. */
export function clipsOf(lines: readonly string[]): Map<string, string> {
  const clips = new Map(lines.map(text => [narrationKey(text), text]));
  if (clips.size !== new Set(lines).size) throw new Error('Two lines share one key');
  return clips;
}
