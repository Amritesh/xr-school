/** Lets Pixi's explanation play by itself: the next part comes once this one has been heard, or read when the sound is off. */
export interface Playing {
  /** Changes with every part. */
  readonly key: string;
  readonly words: string;
  /** The shortest time this part needs, so its moving picture is seen to the end. In seconds. */
  readonly hold: number;
  readonly talking: boolean;
  readonly silent: boolean;
}
/** A breath between two parts, in seconds. A recorded clip ends with about one quiet second of its own, which comes on top. */
const BREATH = 0.9;
/** Time to read a line slowly, in seconds: about 110 words a minute. */
export const readingSeconds = (words: string) => words.split(/\s+/).filter(Boolean).length * 0.55 + 1;
/** A voice that never says it has finished must not stop the lesson. */
const longest = (words: string) => readingSeconds(words) * 1.25 + 2;

export function createAutoplay(breath = BREATH) {
  let [key, waited, quiet] = ['', 0, 0];
  return {
    /** Call every frame. True once, when it is time for the next part. `null` while the child is in charge. */
    update(dt: number, now: Playing | null): boolean {
      if (!now) { key = ''; return false; }
      if (now.key !== key) [key, waited, quiet] = [now.key, 0, 0];
      waited += dt;
      quiet = now.talking ? 0 : quiet + dt;
      const heard = now.silent ? waited >= readingSeconds(now.words) : (quiet >= breath && waited >= 1.5) || waited >= longest(now.words);
      if (!heard || waited < now.hold) return false;
      key = '';
      return true;
    },
  };
}
