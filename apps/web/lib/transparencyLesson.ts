import { OPTICS, meterReading, visibilityBehind, type OpticalProperty, type Visibility } from './transparencyOptics';

/**
 * Lesson state for Transparency, Translucency and Opacity (Grade 6).
 * Pure: the 3D scene, the HUD and the fallback buttons all dispatch these same actions.
 */

export const TRANSPARENCY_STAGES = ['predict', 'look', 'torch', 'learn', 'name', 'sort', 'quiz'] as const;
export type TransparencyStage = (typeof TRANSPARENCY_STAGES)[number];

export type SheetId = 'clear' | 'frosted' | 'red';
export const SHEETS: { id: SheetId; label: string; property: OpticalProperty }[] = [
  { id: 'clear', label: 'clear sheet', property: 'transparent' },
  { id: 'frosted', label: 'frosted sheet', property: 'translucent' },
  { id: 'red', label: 'red sheet', property: 'opaque' },
];
const SHEET = Object.fromEntries(SHEETS.map(sheet => [sheet.id, sheet])) as Record<SheetId, (typeof SHEETS)[number]>;

export type ItemId = 'water-glass' | 'frosted-mug' | 'blue-cube' | 'wooden-cube' | 'acrylic-sheet';
export const ITEMS: { id: ItemId; label: string; property: OpticalProperty }[] = [
  { id: 'water-glass', label: 'glass of water', property: 'transparent' },
  { id: 'frosted-mug', label: 'frosted mug', property: 'translucent' },
  { id: 'blue-cube', label: 'blue plastic block', property: 'opaque' },
  { id: 'wooden-cube', label: 'wooden block', property: 'opaque' },
  { id: 'acrylic-sheet', label: 'clear acrylic sheet', property: 'transparent' },
];
const ITEM = Object.fromEntries(ITEMS.map(item => [item.id, item])) as Record<ItemId, (typeof ITEMS)[number]>;

export const TERMS: Record<OpticalProperty, string> = {
  transparent: 'Transparent',
  translucent: 'Translucent',
  opaque: 'Opaque',
};
/** What each word means, tied to what the child saw and measured in this lab. */
export const MEANINGS: Record<OpticalProperty, string> = {
  transparent:
    'Transparent means almost all light passes straight through, so you see things behind it clearly. Like the clear sheet: the car looked sharp and the meter read 90%.',
  translucent:
    'Translucent means some light passes through, but it is scattered, so things behind it look hazy. Like the frosted sheet: the car looked hazy and the meter read 45%.',
  opaque:
    'Opaque means no light passes through, so you cannot see what is behind it. Like the red sheet: the car was hidden and the meter read 0%.',
};

export const VISIBILITY_WORDS: Record<Visibility, string> = {
  clear: 'clearly',
  hazy: 'hazy, with soft edges',
  hidden: 'not at all',
};

export const QUIZ = [
  {
    question: 'You can see the garden clearly through the classroom window. The window glass is…',
    options: ['Transparent', 'Translucent', 'Opaque'],
    correct: 0,
    hint: 'You can see through it clearly. Which word means almost all light passes straight through?',
  },
  {
    question: 'A frosted bathroom window lets light in, but you cannot see clearly through it. It is…',
    options: ['Transparent', 'Translucent', 'Opaque'],
    correct: 1,
    hint: 'Light gets through, but it is scattered, like the frosted sheet. Which word fits?',
  },
  {
    question: 'Which of these stops all the torch light?',
    options: ['A clear plastic sheet', 'A frosted sheet', 'A wooden block'],
    correct: 2,
    hint: 'Think of the red sheet: no light reached the meter. Which of these is opaque?',
  },
] as const;

const byId = <K extends string, V>(keys: readonly K[], value: V) =>
  Object.fromEntries(keys.map(key => [key, value])) as Record<K, V>;
const SHEET_IDS = SHEETS.map(sheet => sheet.id);
const ITEM_IDS = ITEMS.map(item => item.id);

export interface TransparencyState {
  stage: TransparencyStage;
  predictions: Record<SheetId, Visibility | null>;
  looked: Record<SheetId, boolean>;
  torch: { on: boolean; at: SheetId; readings: Record<SheetId, number | null>; everOn: boolean; everOff: boolean };
  learned: Record<OpticalProperty, boolean>;
  names: Record<SheetId, OpticalProperty | null>;
  sorted: Record<ItemId, OpticalProperty | null>;
  quiz: { current: number; complete: boolean };
  feedback: string | null;
}

export type TransparencyAction =
  | { type: 'continue' }
  | { type: 'back' }
  | { type: 'predict'; sheet: SheetId; choice: Visibility }
  | { type: 'look'; sheet: SheetId }
  | { type: 'torch-switch'; on: boolean }
  | { type: 'torch-move'; sheet: SheetId }
  | { type: 'learn'; term: OpticalProperty }
  | { type: 'name'; sheet: SheetId; term: OpticalProperty }
  | { type: 'sort'; item: ItemId; tray: OpticalProperty }
  | { type: 'answer'; option: number };

export function createTransparencyState(): TransparencyState {
  return {
    stage: 'predict',
    predictions: byId(SHEET_IDS, null),
    looked: byId(SHEET_IDS, false),
    torch: { on: false, at: 'clear', readings: byId(SHEET_IDS, null), everOn: false, everOff: false },
    learned: { transparent: false, translucent: false, opaque: false },
    names: byId(SHEET_IDS, null),
    sorted: byId(ITEM_IDS, null),
    quiz: { current: 0, complete: false },
    feedback: null,
  };
}

const all = <T>(record: Record<string, T>, test: (value: T) => boolean) => Object.values(record).every(test);
export const nextUnpredicted = (state: TransparencyState) => SHEETS.find(sheet => state.predictions[sheet.id] === null);
export const nextUnlooked = (state: TransparencyState) => SHEETS.find(sheet => !state.looked[sheet.id]);
export const nextUntested = (state: TransparencyState) => SHEETS.find(sheet => state.torch.readings[sheet.id] === null);
export const nextUnnamed = (state: TransparencyState) => SHEETS.find(sheet => state.names[sheet.id] === null);
export const nextUnsorted = (state: TransparencyState) => ITEMS.find(item => state.sorted[item.id] === null);

export function transparencyCanContinue(state: TransparencyState): boolean {
  switch (state.stage) {
    case 'predict': return all(state.predictions, value => value !== null);
    case 'look': return all(state.looked, value => value);
    case 'torch': return all(state.torch.readings, value => value !== null);
    case 'learn': return all(state.learned, value => value);
    case 'name': return all(state.names, value => value !== null);
    case 'sort': return all(state.sorted, value => value !== null);
    case 'quiz': return state.quiz.complete;
  }
}

function withReading(state: TransparencyState, torch: TransparencyState['torch']): TransparencyState['torch'] {
  if (!torch.on) return torch;
  return { ...torch, readings: { ...torch.readings, [torch.at]: meterReading(SHEET[torch.at].property, true) } };
}

const readingLine = (sheet: SheetId, reading: number) =>
  reading === 0
    ? `The meter behind the ${SHEET[sheet].label} reads 0%. No light gets through.`
    : `The meter behind the ${SHEET[sheet].label} reads ${reading}%. ${
      OPTICS[SHEET[sheet].property].scatterDeg > 0 ? 'Some light gets through, but it spreads out.' : 'Almost all the light gets through.'}`;

export function reduceTransparency(state: TransparencyState, action: TransparencyAction): TransparencyState {
  const stageIndex = TRANSPARENCY_STAGES.indexOf(state.stage);
  switch (action.type) {
    case 'continue':
      if (!transparencyCanContinue(state) || stageIndex === TRANSPARENCY_STAGES.length - 1) return state;
      return { ...state, stage: TRANSPARENCY_STAGES[stageIndex + 1]!, feedback: null };
    case 'back':
      if (stageIndex === 0) return state;
      return { ...state, stage: TRANSPARENCY_STAGES[stageIndex - 1]!, feedback: null };

    case 'predict': {
      if (state.stage !== 'predict') return state;
      const predictions = { ...state.predictions, [action.sheet]: action.choice };
      const following = SHEETS.find(sheet => predictions[sheet.id] === null);
      return {
        ...state,
        predictions,
        feedback: `Your guess for the ${SHEET[action.sheet].label}: ${VISIBILITY_WORDS[action.choice]}.${following ? ` Now the ${following.label}.` : ' All three guesses saved.'}`,
      };
    }

    case 'look': {
      if (state.stage !== 'look') return state;
      const seen = visibilityBehind(SHEET[action.sheet].property);
      const guess = state.predictions[action.sheet];
      const verdict = guess === null ? ''
        : guess === seen ? ' You guessed right!'
          : ` You guessed "${VISIBILITY_WORDS[guess]}". Now you know.`;
      return {
        ...state,
        looked: { ...state.looked, [action.sheet]: true },
        feedback: `Through the ${SHEET[action.sheet].label} you see the car ${VISIBILITY_WORDS[seen]}.${verdict}`,
      };
    }

    case 'torch-switch': {
      if (state.stage !== 'torch' || state.torch.on === action.on) return state;
      const torch = withReading(state, {
        ...state.torch,
        on: action.on,
        everOn: state.torch.everOn || action.on,
        everOff: state.torch.everOff || !action.on,
      });
      return {
        ...state,
        torch,
        feedback: action.on ? readingLine(torch.at, torch.readings[torch.at]!) : 'Torch off. Without light, the meter reads 0% everywhere.',
      };
    }

    case 'torch-move': {
      if (state.stage !== 'torch') return state;
      const torch = withReading(state, { ...state.torch, at: action.sheet });
      return {
        ...state,
        torch,
        feedback: torch.on ? readingLine(action.sheet, torch.readings[action.sheet]!) : null,
      };
    }

    case 'learn':
      if (state.stage !== 'learn') return state;
      return { ...state, learned: { ...state.learned, [action.term]: true }, feedback: MEANINGS[action.term] };

    case 'name': {
      if (state.stage !== 'name' || state.names[action.sheet] !== null) return state;
      if (SHEET[action.sheet].property !== action.term) {
        return {
          ...state,
          feedback: `Not quite. Hint: think about how much light the meter showed behind the ${SHEET[action.sheet].label}, and how the car looked. Try again.`,
        };
      }
      return {
        ...state,
        names: { ...state.names, [action.sheet]: action.term },
        feedback: `Yes! The ${SHEET[action.sheet].label} is ${TERMS[action.term].toLowerCase()}.`,
      };
    }

    case 'sort': {
      if (state.stage !== 'sort' || state.sorted[action.item] !== null) return state;
      const item = ITEM[action.item];
      if (item.property !== action.tray) {
        return {
          ...state,
          feedback: `Not that tray. Hold the ${item.label} up and think: does light pass straight through, get scattered, or get stopped?`,
        };
      }
      return {
        ...state,
        sorted: { ...state.sorted, [action.item]: action.tray },
        feedback: `Right. The ${item.label} is ${TERMS[action.tray].toLowerCase()}.`,
      };
    }

    case 'answer': {
      if (state.stage !== 'quiz' || state.quiz.complete) return state;
      const question = QUIZ[state.quiz.current]!;
      if (action.option !== question.correct) return { ...state, feedback: question.hint };
      const next = state.quiz.current + 1;
      const complete = next >= QUIZ.length;
      return {
        ...state,
        quiz: { current: complete ? state.quiz.current : next, complete },
        feedback: complete ? 'All correct. Well done!' : 'Correct!',
      };
    }
  }
}

/**
 * The caption for the current moment: what to do next, in plain words.
 * `continueLabel` must be the label of the button the child sees (browser "Continue", VR panel "Next").
 */
export function transparencyPrompt(state: TransparencyState, { continueLabel = 'Continue' }: { continueLabel?: string } = {}): string {
  const go = `press ${continueLabel}`;
  switch (state.stage) {
    case 'predict': {
      const sheet = nextUnpredicted(state);
      return sheet
        ? `A toy car stands behind each sheet. Before you look: through the ${sheet.label}, will you see the car clearly, hazy, or not at all?`
        : `Guesses ready. Now ${go} to look for yourself.`;
    }
    case 'look': {
      const sheet = nextUnlooked(state);
      return sheet ? `Look through the ${sheet.label}. Lean in, or select it. What do you see behind it?` : `You looked through all three. Now ${go}.`;
    }
    case 'torch': {
      if (!state.torch.on) {
        return nextUntested(state)
          ? 'The room lights are dimmed. Switch the torch on, then move it from sheet to sheet.'
          : `Torch off. Every sheet is measured. Now ${go}.`;
      }
      const sheet = nextUntested(state);
      return sheet ? `Now move the torch to the ${sheet.label} and watch the light behind it.` : `Every sheet is measured. Switch the torch off, or ${go}.`;
    }
    case 'learn': {
      const left = (['transparent', 'translucent', 'opaque'] as const).filter(term => !state.learned[term]);
      return left.length
        ? `Three new words. Select each one to learn what it means: ${left.map(term => TERMS[term].toLowerCase()).join(', ')}.`
        : `You know all three words. Now ${go}.`;
    }
    case 'name': {
      const sheet = nextUnnamed(state);
      return sheet ? `Use the words you learned. Which word fits the ${sheet.label}?` : `All three named. Now ${go}.`;
    }
    case 'sort': {
      const item = nextUnsorted(state);
      return item ? `Put the ${item.label} in the right tray: transparent, translucent or opaque.` : `Everything is sorted. Now ${go}.`;
    }
    case 'quiz':
      return state.quiz.complete ? 'Lesson complete!' : QUIZ[state.quiz.current]!.question;
  }
}
