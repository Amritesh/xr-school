/**
 * The one lesson layout every chapter shares: what to do on the left, your turn on the right, and a clear middle.
 * A chapter supplies only this data. The page (LessonGlass) and the headset (lessonBoards) both draw from it.
 */
export type Tone = 'good' | 'bad' | 'info';

export interface LessonChoice {
  readonly id: string;
  readonly label: string;
  /** Printed on small arrow-pad buttons, where the heading already says what is turned. */
  readonly short?: string;
  /** What happened when it was used; it stays inside the button. */
  readonly note?: string;
  /** `held` is for a thing in the hand now, or a tap that is open. */
  readonly state?: 'picked' | 'good' | 'bad' | 'done' | 'held';
  /** From 0 to 1: how full it is, drawn along the foot of the button. */
  readonly fill?: number;
  readonly disabled?: boolean;
}
export interface LessonNote {
  readonly label: string;
  /** One value for each column; none yet when it is still to be found. */
  readonly values: readonly string[];
  readonly detail?: string;
}
export interface LessonNotes {
  /** Names of the value columns, for numbers to compare. Colours match what is drawn in the scene. */
  readonly columns?: readonly { readonly name: string; readonly colour: string }[];
  readonly rows: readonly LessonNote[];
}
/** One number that stays in view all through the chapter, folded or not. */
export interface LessonMeter {
  readonly label: string;
  readonly value: string;
  /** Shares of the whole bar, from 0 to 1, side by side. */
  readonly parts: readonly { readonly share: number; readonly colour: string; readonly name?: string }[];
  /** One short line below the bar, where there is room. */
  readonly detail?: string;
}
export interface LessonMarker { readonly shape: 'arrow' | 'ring' | 'ray'; readonly colour: string; readonly label: string }
export interface LessonStop { readonly title: string; readonly found: readonly string[]; readonly done: boolean }

export interface LessonLayout {
  readonly chapter: string;
  readonly tint: 'outdoors' | 'classroom' | 'space';
  readonly stops: readonly LessonStop[];
  readonly stop: number;
  /** What this chapter calls its stops, such as Step or Station. */
  readonly unit?: string;
  readonly question: string;
  /** The parts of a stop, up to five; empty for a chapter without them. */
  readonly phases: readonly string[];
  /** The part in hand; the number of parts when the stop is finished. */
  readonly phase: number;
  /** Changes with every new step. */
  readonly step: string;
  /** `do` is hands-on, so the cards fold themselves. */
  readonly kind: 'choice' | 'do' | 'watch' | 'done' | 'end';
  readonly instruction: string;
  /** For the bar, which has no room for the notes or the heading beside the words. */
  readonly barInstruction?: string;
  /** Set while the child is asked to compare My notes: the question, short. The bar has no room for the table, so it says the notes and then asks this. */
  readonly compare?: string;
  /** The short pop-up over the calm top of the scene. It is always there: what to do now, and how, or how to go on. */
  readonly guide: { readonly now: string; readonly how?: string };
  /** What the host says. `said` is false for quiet encouragement, which the bar leaves out. */
  readonly host: { readonly words: string; readonly tone: Tone; readonly said: boolean };
  readonly turn: string;
  readonly meter?: LessonMeter;
  /** Up to six at a time. */
  readonly choices: readonly LessonChoice[];
  /** In a headset, hands-on steps show no buttons, since the things are there to take. Set this when the buttons are the activity. */
  readonly pressInVr?: boolean;
  /** Two by two, for left, right, up and down. */
  readonly pad?: boolean;
  readonly beat?: { readonly now: number; readonly of: number };
  readonly settled: boolean;
  /** An explanation that goes on by itself: then no button asks to be pressed. */
  readonly plays?: boolean;
  /**
   * Opt in to the two rules "one side, one glow": the left card holds the whole task and the right one only things to look
   * back at, and at any moment one thing leads, with the only bright border. Left out, a chapter looks as it always did.
   */
  readonly guided?: boolean;
  /** For `guided`: what a hands-on step is to find out, as a question. The card asks this, and the pop-up alone says what to do. */
  readonly aim?: string;
  readonly notes: LessonNotes | null;
  readonly markers: readonly LessonMarker[];
  readonly back: boolean;
  /** Left out when there is nowhere further to go. `help` offers to do the step for the child. */
  readonly next?: { readonly label: string; readonly on: boolean; readonly help?: boolean };
}

export interface Area { readonly left: number; readonly right: number; readonly top: number; readonly bottom: number }
export interface Frame {
  readonly kind: 'cards' | 'bar' | 'phone' | 'low';
  /** Width of a card, or height of the bar. */
  readonly size: number;
  readonly margin: number;
  /** The tallest a card may grow. */
  readonly tall: number;
  /** The widest the pop-up may be. */
  readonly pop: number;
  /** The right card, which is smaller when the left one holds the whole task. */
  readonly right: { readonly size: number; readonly tall: number };
  /** Where the middle of the pop-up is. */
  readonly middle: number;
  /** What the panels never cover. */
  readonly clear: Area;
}
/** Panels never cover more of the lesson than this. */
export const MOST_COVERED = 0.3;
/** Room for the pop-up at the top: its widest and its tallest, in pixels. It counts towards what is covered. */
export const POP = { cards: [420, 68], bar: [400, 64], phone: [350, 54], low: [330, 32] } as const;
const between = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** The pop-up of a guided lesson says what to do on its own, so its words are larger. */
export const GUIDED_POP = [460, 78] as const;

/** Which layout a lesson of this size gets, and what stays clear. Fixed for a size, so nothing jumps as words change. */
export function frameFor(width: number, height: number, guided = false): Frame {
  const kind = width >= 1100 && width / height > 1.4 ? 'cards' : height <= 480 ? 'low' : width < 700 ? 'phone' : 'bar';
  const pop = Math.min(POP[kind][0], width - 24);
  /** What is left for the cards or the bar, a little under the limit. */
  const room = width * height * (MOST_COVERED - 0.004) - pop * POP[kind][1];
  if (kind === 'cards' && guided) {
    const [size, side, margin] = [Math.round(between(width * 0.18, 232, 300)), Math.round(between(width * 0.125, 176, 210)), 12];
    const [widest, highest] = GUIDED_POP;
    const left = width * height * (MOST_COVERED - 0.004) - widest * highest;
    const tall = Math.floor(Math.min(height - margin * 2, (left * 0.76) / size));
    const clear = { left: size + margin * 2, right: width - side - margin * 2, top: margin + highest + 10, bottom: height - margin };
    return { kind, size, margin, pop: widest, tall, right: { size: side, tall: Math.floor(Math.min(height - margin * 2, (left - tall * size) / side)) }, middle: (clear.left + clear.right) / 2, clear };
  }
  if (kind === 'cards') {
    const [size, margin] = [Math.round(between(width * 0.142, 184, 236)), 12];
    const tall = Math.floor(Math.min(height - margin * 2, room / (size * 2)));
    return {
      kind, size, margin, pop, tall, right: { size, tall }, middle: width / 2,
      clear: { left: size + margin * 2, right: width - size - margin * 2, top: margin + POP.cards[1] + 10, bottom: height - margin },
    };
  }
  const [most, margin] = ({ low: [116, 6], phone: [246, 8], bar: [160, 8] } as const)[kind];
  const size = Math.floor(Math.min(most, room / (width - margin * 2)));
  return { kind, size, margin, pop, tall: size, right: { size, tall: size }, middle: width / 2, clear: { left: margin, right: width - margin, top: margin * 2 + POP[kind][1], bottom: height - size - margin * 2 } };
}

/** A place seen by a camera: how far right and up, for each metre ahead. */
export type Seen = readonly [right: number, up: number];
export interface Shot {
  /** Pixels for each unit of `Seen`. */
  readonly scale: number;
  /** The pixel the camera points straight at. */
  readonly middle: readonly [x: number, y: number];
  /** False when the work does not fit even at the smallest scale. */
  readonly fits: boolean;
}
/** Zooms out and slides the picture until everything in `work` is inside the clear area. Never closer than `most`, never wider than `least`. */
export function fitWork(work: readonly Seen[], clear: Area, most: number, least: number): Shot {
  const side = (axis: 0 | 1) => { const all = work.map(place => place[axis]); return [Math.min(...all), Math.max(...all)] as const; };
  const [[left, right], [low, high]] = work.length > 0 ? [side(0), side(1)] : [[0, 0], [0, 0]] as const;
  const [wide, tall] = [clear.right - clear.left, clear.bottom - clear.top];
  const wanted = Math.min(most, wide / Math.max(right - left, 1e-6), tall / Math.max(high - low, 1e-6));
  const scale = Math.max(wanted, Math.min(least, most));
  // Straight ahead stays in the middle of the clear area unless that would push some of the work out of it.
  const place = (from: number, to: number, start: number, end: number) => {
    const [a, b] = [from - start * scale, to - end * scale];
    return a <= b ? between((from + to) / 2, a, b) : (a + b) / 2;
  };
  return { scale, middle: [place(clear.left, clear.right, left, right), place(clear.top, clear.bottom, -high, -low)], fits: scale <= wanted + 1e-6 };
}

/** The first sentence or two of what was said, short enough to read at a glance. */
export function shortly(words: string, most = 72): string {
  const sentences = words.match(/[^.!?]+[.!?]+/g)?.map(sentence => sentence.trim()) ?? [words];
  let text = sentences[0]!;
  for (const sentence of sentences.slice(1)) { if (text.length + sentence.length + 1 > most) break; text += ` ${sentence}`; }
  return text;
}
export const noteWords = ({ label, values, detail }: LessonNote, columns?: LessonNotes['columns']) =>
  `${label}: ${columns ? columns.map(({ name }, i) => `${name.toLowerCase()} ${values[i]}`).join(', ') : values.join(', ')}${detail ? `. ${detail}` : ''}`;

export const unitOf = ({ unit = 'Stop' }: Pick<LessonLayout, 'unit'>) => unit;

/** My notes in one line, for a bar that has no room for the table. "Leaf: dim and green. Umbrella: dark." */
export function notesSaid({ columns, rows }: LessonNotes): string {
  const small = (words: string) => (/^[A-Z][a-z]/.test(words) || /^A /.test(words) ? words[0]!.toLowerCase() + words.slice(1) : words);
  return rows.map(({ label, values }) => `${label}: ${values.length === 0 ? 'not yet' : values.map((value, i) => (columns?.[i] ? `${columns[i]!.name.toLowerCase()} ${value}` : small(value))).join(', ')}.`).join(' ');
}
/** What leads now in a guided lesson: the pop-up over the scene, the card (or bar) with the words, or the button that goes on. */
export type Lead = 'pop' | 'card' | 'next';
/** `read` once the child has had time to read the words of a reason. */
export function leadOf({ kind, settled, next, plays }: Pick<LessonLayout, 'kind' | 'settled' | 'next' | 'plays'>, read: boolean): Lead {
  if (!next || kind === 'end') return 'card';
  if (settled || kind === 'done') return 'next';
  if (kind === 'do') return 'pop';
  return kind === 'watch' && read && !plays ? 'next' : 'card';
}
/** How long a child needs to read this, in milliseconds. */
export const readingMs = (words: string) => Math.max(2500, words.split(/\s+/).length * 330);
/** The pop-up is there to say what to do by hand. Once that is done it stays, quietly, to send the child to Go on. */
export const popShown = ({ kind, guided }: Pick<LessonLayout, 'kind' | 'guided'>) => !guided || kind === 'do';
/** The right side of a guided lesson is there only once it has something to look back at. */
export const hasRecord = ({ notes, meter, markers }: Pick<LessonLayout, 'notes' | 'meter' | 'markers'>) => Boolean(meter) || markers.length > 0 || Boolean(notes?.rows.some(({ values }) => values.length > 0));
/** The glow: a soft beat of this many seconds, a few times, and again when nothing has been done for a while. */
export const GLOW = { beat: 1.5, beats: 3, idle: 8 } as const;

/** The words on the bar. */
export const barWords = ({ compare, notes, settled, barInstruction, instruction }: Pick<LessonLayout, 'compare' | 'notes' | 'settled' | 'barInstruction' | 'instruction'>): string =>
  (compare && notes && !settled ? `${notesSaid(notes)} ${compare}` : barInstruction ?? instruction);
