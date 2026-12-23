import {
  FIT_AWAY, FIT_SCREEN, IN_LINE, missionLight, offMirror, pictureCm, SHADOW, shadowCm, STAR, TARGETS, throughCards, type Holes, type MissionSet,
} from './light-lab/setups';

/** The owner's reference PDF for Classes 7 and 8: its eleven activities, then the final mission. One chapter for both classes. */
export const LIGHT_STAGES = ['travel', 'sheets', 'shadow', 'pinhole', 'reflect', 'law', 'surfaces', 'many', 'colours', 'eye', 'care', 'mission'] as const;
export type LightStage = (typeof LIGHT_STAGES)[number];

/** The five parts of an activity, in the order the child meets them. */
export const PHASES = [
  { id: 'question', label: 'Question' }, { id: 'try', label: 'Try' }, { id: 'compare', label: 'Compare' },
  { id: 'why', label: 'Why' }, { id: 'use', label: 'Use it' },
] as const;
export type Phase = (typeof PHASES)[number]['id'];
export const phasesOf = (stage: LightStage) => PHASES.filter(({ id }) => LIGHT_STEPS[stage].some(({ phase }) => phase === id));

export interface ChoiceStep {
  readonly kind: 'choice';
  readonly phase: Phase;
  readonly id: string;
  readonly ask: string;
  readonly options: readonly { readonly id: string; readonly label: string; readonly reply: string }[];
  /** Left out for a guess: every guess is welcome. */
  readonly correct?: string;
  readonly evidence?: string;
}

/** Something to try while exploring: light is read there, and nothing is right or wrong. */
export interface Place { readonly id: string; readonly label: string; readonly from: number; readonly to: number }

export interface HandleStep {
  readonly kind: 'handle';
  readonly phase: Phase;
  /** An exploring step: it is finished when every place has been tried. */
  readonly visit?: readonly Place[];
  /** Following the light: finished at the far end, and stopping on the way is not a mistake. */
  readonly follow?: true;
  readonly id: string;
  readonly ask: string;
  readonly start: number;
  readonly range: readonly [number, number];
  /** One press of a button or an arrow key. */
  readonly nudge: number;
  readonly right: number;
  /** Null when light does what the step asks; otherwise what went wrong and what to try. */
  readonly miss: (value: number) => string | null;
  readonly done: string;
  readonly evidence: string;
  /** Labels for moving up and down the range. */
  readonly buttons: readonly [string, string];
}

/** Picking real things up and putting them somewhere. */
export interface CarryStep {
  readonly kind: 'carry';
  readonly phase: Phase;
  readonly id: string;
  readonly ask: string;
  readonly items: readonly {
    readonly id: string; readonly label: string;
    /** The one place it belongs. Left out while exploring: everything is worth trying. */
    readonly belongs?: string;
    /** Said when it lands where it should, and when it does not. */
    readonly reply: string; readonly wrong?: string;
  }[];
  readonly spots: readonly { readonly id: string; readonly label: string }[];
  /** Said over the buttons when there is one place for everything. */
  readonly heading?: string;
  /** More places than buttons: the places are filled in order, and the buttons ask what goes in the next one. */
  readonly fill?: true;
  readonly done: string;
  readonly evidence: string;
}
export type LightStep = ChoiceStep | HandleStep | CarryStep;

const either = (value: number, high: string, low: string) => (value > 0 ? high : low);
const follow = (id: string, ask: string, done: string, evidence: string): HandleStep => ({
  kind: 'handle', phase: 'why', follow: true, id, ask, done, evidence, start: 0, range: [0, 100], nudge: 20, right: 100,
  miss: value => (value >= 97 ? null : 'Keep going to the end of the light.'), buttons: ['Follow the light', 'Go back'],
});
/** Bringing one card into line; light gets one card further each time. */
const line = (card: 1 | 2 | 3, start: number, ask: string, done: string): HandleStep => ({
  kind: 'handle', phase: 'use', id: `card-${card}`, ask, done, evidence: `card-${card}-lined`, start, range: [-0.08, 0.08], nudge: 0.02, right: 0,
  miss: value => {
    const holes: Holes = [card === 1 ? value : 0, card === 2 ? value : 0, card === 3 ? value : 0];
    return throughCards(holes).end === 'screen' && Math.abs(value) <= IN_LINE ? null
      : either(value, 'The light hits the card. The hole is too far back. Pull the card towards you.', 'The light hits the card. The hole is too near you. Push the card away.');
  },
  buttons: ['Push card away', 'Pull card nearer'],
});
const target = (n: 1 | 2 | 3, start: number, ask: string, done: string): HandleStep => ({
  kind: 'handle', phase: 'use', id: `target-${n}`, ask, done, evidence: `target-${n}-lit`, start, range: [-30, 10], nudge: 2.5, right: TARGETS[n - 1]!.turn,
  miss: value => (offMirror(value).end === `target-${n}` ? null
    : either(value - TARGETS[n - 1]!.turn, 'The light goes past the far side of the target. Turn the mirror towards the torch.', 'The light comes too near you. Turn the mirror away from the torch.')),
  buttons: ['Turn from the torch', 'Turn to the torch'],
});

const [YES_REPLY, SET] = ['The light is on now. Test it!', 'Check the numbers on the protractor.'];
/** Swinging the light box until light comes in at one angle. */
const incoming = (id: string, right: number, start: number, ask: string, done: string, evidence: string, target = false): HandleStep => ({
  kind: 'handle', phase: 'use', id, ask, done, evidence, start, range: [10, 70], nudge: 5, right,
  miss: value => (Math.abs(value - right) <= 2 ? null : target
    ? either(value - right, 'Light goes under the target. Swing the box up, closer to the dashed line.', 'Light goes over the target. Swing the box down, away from the dashed line.')
    : `Light comes in at ${Math.round(value)} degrees. ${either(value - right, 'Swing the box closer to the dashed line.', 'Swing the box away from the dashed line.')} ${SET}`),
  buttons: ['Swing away', 'Swing closer'],
});
/** One part of the mission. Everything the child set earlier stays as it was. */
const READY: MissionSet = { hole: 0, first: 0, second: 0, prism: 15 };

export const LIGHT_STEPS: Record<LightStage, readonly LightStep[]> = {
  travel: [
    {
      kind: 'choice', phase: 'question', id: 'guess-travel', ask: 'The torch is off. The hole in the middle card is out of line. Will light reach the screen?',
      options: [
        { id: 'bends', label: 'Yes, it will bend', reply: 'You guessed it will bend. The torch is on now. Test it!' },
        { id: 'stops', label: 'No, it will stop', reply: 'You guessed it will stop. The torch is on now. Test it!' },
      ],
    },
    {
      kind: 'handle', phase: 'try', id: 'slide-card', ask: 'Drag the yellow knob to slide the middle card. Try its hole further back, in line, and nearer you.',
      start: 0.08, range: [-0.08, 0.08], nudge: 0.04, right: 0, miss: () => null,
      visit: [
        { id: 'back', label: 'Hole further back', from: 0.04, to: 0.08 }, { id: 'line', label: 'Hole in line', from: -IN_LINE, to: IN_LINE },
        { id: 'near', label: 'Hole nearer you', from: -0.08, to: -0.04 },
      ],
      done: 'You tried all three. Look at the results board.', evidence: 'cards-tried', buttons: ['Push card away', 'Pull card nearer'],
    },
    {
      kind: 'choice', phase: 'compare', id: 'notice-line', ask: 'Read the results. When did light reach the screen?', correct: 'line', evidence: 'line-found',
      options: [
        { id: 'always', label: 'Every time', reply: 'Look at the board. Two rows say the light stopped at the card.' },
        { id: 'line', label: 'Only in line', reply: 'Yes! Light got through only when all the holes were in one line.' },
        { id: 'back', label: 'Only further back', reply: 'Look at the row "Hole further back". Where did the light stop?' },
      ],
    },
    follow('follow-travel', 'Why? Follow the light from the torch to the screen. Does it ever turn?', 'It never turned. Light travels in a straight line.', 'straight-traced'),
    line(1, 0.08, 'New puzzle: all three cards are out of line, and the torch must stay still. Slide the first card.', 'Light is through the first card! Now it stops at the second.'),
    line(2, -0.08, 'Now slide the second card until light gets through.', 'Light is through two cards! Only the third is in the way.'),
    line(3, 0.08, 'Last one! Slide the third card until light reaches the screen.', 'Light reaches the screen! All three holes are in one straight line.'),
    {
      kind: 'carry', phase: 'use', id: 'sort-light', ask: 'Some things make their own light. Pick up each thing and put it in the right tray.',
      items: [
        { id: 'lamp', label: 'lamp', belongs: 'gives', reply: 'Yes! The lamp makes its own light. We call it luminous.', wrong: 'The lamp is switched on. Look at its bulb. Is it making light?' },
        { id: 'book', label: 'book', belongs: 'none', reply: 'Yes! A book makes no light. It is non-luminous.', wrong: 'Would you see the book in a dark room? It makes no light of its own.' },
        { id: 'horse', label: 'toy horse', belongs: 'none', reply: 'Yes! You see the toy only because light from other things falls on it.', wrong: 'Would the toy shine in a dark room? It makes no light of its own.' },
      ],
      spots: [{ id: 'gives', label: 'Makes light' }, { id: 'none', label: 'Makes no light' }],
      done: 'All sorted! The lamp is luminous. The book and the toy are non-luminous.', evidence: 'light-sorted',
    },
  ],
  sheets: [
    {
      kind: 'choice', phase: 'question', id: 'guess-sheets', ask: 'A toy stands behind the holder. Which sheet will make the toy look blurred?',
      options: [
        { id: 'clear', label: 'Clear sheet', reply: 'You guessed the clear sheet. The torch is on now. Test all three!' },
        { id: 'frosted', label: 'Frosted sheet', reply: 'You guessed the frosted sheet. The torch is on now. Test all three!' },
        { id: 'wood', label: 'Wooden sheet', reply: 'You guessed the wooden sheet. The torch is on now. Test all three!' },
      ],
    },
    {
      kind: 'carry', phase: 'try', id: 'try-sheets', ask: 'Pick up a sheet and put it in the holder. Look at the toy behind it. Try all three.',
      items: [
        { id: 'clear', label: 'Clear sheet', reply: 'You can see the toy clearly.' },
        { id: 'frosted', label: 'Frosted sheet', reply: 'The toy looks blurred.' },
        { id: 'wood', label: 'Wooden sheet', reply: 'You cannot see the toy at all.' },
      ],
      spots: [{ id: 'holder', label: 'Holder' }], done: 'You tried all three. Look at the results board.', evidence: 'sheets-tried',
    },
    {
      kind: 'choice', phase: 'compare', id: 'notice-sheets', ask: 'Read the results. Which sheet lets light through but spreads it out?', correct: 'frosted', evidence: 'translucent-found',
      options: [
        { id: 'clear', label: 'Clear sheet', reply: 'The clear sheet lets light straight through. Look for "Spreads out".' },
        { id: 'frosted', label: 'Frosted sheet', reply: 'Yes! It is translucent. The clear sheet is transparent. The wooden sheet is opaque.' },
        { id: 'wood', label: 'Wooden sheet', reply: 'The wooden sheet blocks light. Look for "Spreads out".' },
      ],
    },
    follow('follow-sheets', 'Why does the toy look blurred? Follow the light into the frosted sheet.', 'The frosted sheet sends light many ways, so the toy looks blurred.', 'scatter-traced'),
    {
      kind: 'carry', phase: 'use', id: 'sort-sheets', ask: 'New puzzle: read the names on the trays. Put each sheet where it belongs.',
      items: [
        { id: 'clear', label: 'clear sheet', belongs: 'transparent', reply: 'Yes! You see clearly through it, so it is transparent.', wrong: 'You can see clearly through this sheet. Look for "Transparent".' },
        { id: 'frosted', label: 'frosted sheet', belongs: 'translucent', reply: 'Yes! Some light gets through but things look blurred, so it is translucent.', wrong: 'Things look blurred through this sheet. Look for "Translucent".' },
        { id: 'wood', label: 'wooden sheet', belongs: 'opaque', reply: 'Yes! It blocks light, so it is opaque.', wrong: 'No light gets through wood. Look for "Opaque".' },
        { id: 'card', label: 'cardboard sheet', belongs: 'opaque', reply: 'Yes! Cardboard blocks light too, so it is opaque.', wrong: 'You cannot see through cardboard. Look for "Opaque".' },
      ],
      spots: [{ id: 'transparent', label: 'Transparent' }, { id: 'translucent', label: 'Translucent' }, { id: 'opaque', label: 'Opaque' }],
      done: 'All sorted! One transparent, one translucent and two opaque.', evidence: 'sheets-sorted',
    },
  ],
  shadow: [
    {
      kind: 'choice', phase: 'question', id: 'guess-shadow', ask: 'The torch is off. When it shines on the toy horse, where will the shadow be?',
      options: [
        { id: 'screen', label: 'On the screen', reply: 'You guessed the screen. The torch is on now. Look!' },
        { id: 'torch', label: 'Next to the torch', reply: 'You guessed next to the torch. The torch is on now. Look!' },
        { id: 'none', label: 'Nowhere', reply: 'You guessed nowhere. The torch is on now. Look!' },
      ],
    },
    {
      kind: 'handle', phase: 'try', id: 'move-torch', ask: 'The shadow is on the side away from the torch. Drag the knob: move the torch close, half way and far.',
      start: SHADOW.torch, range: [SHADOW.near, SHADOW.far], nudge: 0.1, right: SHADOW.torch, miss: () => null,
      visit: [
        { id: 'near', label: 'Torch close', from: 0.26, to: 0.33 }, { id: 'middle', label: 'Half way', from: 0.4, to: 0.5 }, { id: 'far', label: 'Torch far', from: 0.55, to: 0.65 },
      ],
      done: 'You tried all three. Look at the results board.', evidence: 'torch-moved', buttons: ['Move torch away', 'Move torch closer'],
    },
    {
      kind: 'choice', phase: 'compare', id: 'notice-shadow', ask: 'Read the results. What happens to the shadow when the torch moves closer to the toy?', correct: 'bigger', evidence: 'closer-bigger',
      options: [
        { id: 'smaller', label: 'It gets smaller', reply: 'Compare the rows "Torch close" and "Torch far". Which shadow is taller?' },
        { id: 'same', label: 'It stays the same', reply: 'Look at the numbers on the board. Are they all the same?' },
        { id: 'bigger', label: 'It gets bigger', reply: 'Yes! The closer the torch, the bigger the shadow.' },
      ],
    },
    follow('follow-shadow', 'Why? Follow the light that just misses the top and the feet of the toy.',
      'The toy is opaque, so it blocks the light between these two lines. That dark part is the shadow.', 'shadow-traced'),
    {
      kind: 'handle', phase: 'use', id: 'big-shadow', ask: 'New puzzle: make the biggest shadow you can. Move the torch.', start: 0.6, range: [SHADOW.near, SHADOW.far], nudge: 0.08, right: SHADOW.near,
      miss: value => (value <= 0.29 ? null : `The shadow is ${shadowCm(value)} cm tall. It can be bigger. Move the torch closer.`),
      done: `The biggest shadow: ${shadowCm(SHADOW.near)} cm tall!`, evidence: 'big-shadow-made', buttons: ['Move torch away', 'Move torch closer'],
    },
    {
      kind: 'handle', phase: 'use', id: 'small-shadow', ask: 'Now make the smallest shadow you can. Move the torch.', start: SHADOW.near, range: [SHADOW.near, SHADOW.far], nudge: 0.1, right: SHADOW.far,
      miss: value => (value >= 0.61 ? null : `The shadow is ${shadowCm(value)} cm tall. It can be smaller. Move the torch away.`),
      done: `The smallest shadow: ${shadowCm(SHADOW.far)} cm tall.`, evidence: 'small-shadow-made', buttons: ['Move torch away', 'Move torch closer'],
    },
    {
      kind: 'handle', phase: 'use', id: 'fit-shadow', ask: 'The torch stays still now. Move the screen until the shadow just fits between the yellow lines.', start: 0.16, range: [0.16, 0.5], nudge: 0.06, right: FIT_SCREEN,
      miss: value => (Math.abs(value - FIT_SCREEN) <= 0.022 ? null
        : either(value - FIT_SCREEN, 'The shadow is too tall. Move the screen closer to the toy.', 'The shadow is too short. Move the screen away from the toy.')),
      done: 'A perfect fit! Moving the screen changed the shadow too.', evidence: 'shadow-fitted', buttons: ['Move screen away', 'Move screen closer'],
    },
    {
      kind: 'choice', phase: 'use', id: 'explain-shadow', ask: 'You want a bigger shadow. Which two moves both work?', correct: 'right', evidence: 'shadow-explained',
      options: [
        { id: 'far', label: 'Torch away, screen closer', reply: 'Those two moves both made the shadow smaller. Think of the opposite.' },
        { id: 'right', label: 'Torch closer, screen away', reply: 'Yes! Both moves let the shadow spread out more.' },
        { id: 'toy', label: 'Only a bigger toy', reply: 'The toy never changed, but its shadow did. What did you move?' },
      ],
    },
  ],
  pinhole: [
    {
      kind: 'choice', phase: 'question', id: 'guess-pinhole', ask: 'This box will be a camera with one tiny hole. How will the bright tree look inside it?',
      options: [
        { id: 'up', label: 'The right way up', reply: 'You guessed the right way up. Build the camera and see!' },
        { id: 'down', label: 'Upside down', reply: 'You guessed upside down. Build the camera and see!' },
        { id: 'none', label: 'No picture', reply: 'You guessed no picture. Build the camera and see!' },
      ],
    },
    {
      kind: 'carry', phase: 'try', id: 'build-camera', ask: 'Build the camera. The card with the tiny hole goes in front. The paper screen goes inside.',
      items: [
        { id: 'plate', label: 'card with a tiny hole', belongs: 'front', reply: 'The hole is in place. Light can get in only there. Now add the paper screen.', wrong: 'Light must come in through the tiny hole first. It goes in front.' },
        { id: 'paper', label: 'paper screen', belongs: 'inside', reply: 'The paper screen is in. It catches the light.', wrong: 'The paper screen catches the light inside the box.' },
      ],
      spots: [{ id: 'front', label: 'In front' }, { id: 'inside', label: 'Inside' }], done: 'The camera works! Look at the paper screen inside it.', evidence: 'camera-built',
    },
    {
      kind: 'choice', phase: 'compare', id: 'notice-upside', ask: 'Compare the tree with its picture inside the box. What is different?', correct: 'down', evidence: 'upside-down-seen',
      options: [
        { id: 'nothing', label: 'Nothing', reply: 'Look for the trunk of the tree. Where is it in the picture?' },
        { id: 'down', label: 'It is upside down', reply: 'Yes! The top of the tree is at the bottom of the picture.' },
        { id: 'colour', label: 'The colours', reply: 'The colours are the same. Look for the trunk of the tree.' },
      ],
    },
    follow('follow-pinhole', 'Why? Follow the light from the top of the tree and from its foot. Watch them at the tiny hole.',
      'The two lines cross at the hole. Light from the top lands at the bottom, so the picture is upside down.', 'pinhole-traced'),
    {
      kind: 'handle', phase: 'use', id: 'move-tree', ask: 'What if the tree moves? Drag the knob: put the tree close, half way and far.', start: 0.48, range: [0.3, 0.64], nudge: 0.1, right: 0.48, miss: () => null,
      visit: [
        { id: 'near', label: 'Tree close', from: 0.3, to: 0.38 }, { id: 'middle', label: 'Half way', from: 0.43, to: 0.53 }, { id: 'far', label: 'Tree far', from: 0.57, to: 0.64 },
      ],
      done: 'The closer the tree, the bigger its picture.', evidence: 'tree-moved', buttons: ['Move tree away', 'Move tree closer'],
    },
    {
      kind: 'handle', phase: 'use', id: 'fit-picture', ask: 'New puzzle: move the tree until its picture just fits between the yellow lines.', start: 0.62, range: [0.3, 0.64], nudge: 0.055, right: FIT_AWAY,
      miss: value => (Math.abs(value - FIT_AWAY) <= 0.022 ? null : either(value - FIT_AWAY, 'The picture is too small. Move the tree closer.', 'The picture is too big. Move the tree away.')),
      done: `A perfect fit! The picture is ${pictureCm(FIT_AWAY)} cm tall.`, evidence: 'picture-fitted', buttons: ['Move tree away', 'Move tree closer'],
    },
  ],
  reflect: [
    {
      kind: 'choice', phase: 'question', id: 'guess-reflect', ask: 'The torch points at a flat mirror. Where will the light go?',
      options: [
        { id: 'through', label: 'Through the mirror', reply: 'You guessed through the mirror. The torch is on now. Look!' },
        { id: 'stays', label: 'It stops there', reply: 'You guessed it stops. The torch is on now. Look!' },
        { id: 'bounce', label: 'It bounces off', reply: 'You guessed it bounces off. The torch is on now. Look!' },
      ],
    },
    {
      kind: 'handle', phase: 'try', id: 'turn-mirror', ask: 'Light bounces off! Drag the knob to turn the mirror: away from the torch, half way, and towards the torch.',
      start: 10, range: [-30, 10], nudge: 10, right: 0, miss: () => null,
      visit: [
        { id: 'away', label: 'Turned away', from: 5, to: 10 }, { id: 'middle', label: 'Half way', from: -13, to: 1 }, { id: 'torch', label: 'Turned to the torch', from: -30, to: -19 },
      ],
      done: 'You tried all three. Look at the results board.', evidence: 'mirror-turned', buttons: ['Turn from the torch', 'Turn to the torch'],
    },
    {
      kind: 'choice', phase: 'compare', id: 'notice-turn', ask: 'Read the results. What happens to the light when the mirror turns?', correct: 'turns', evidence: 'light-turns',
      options: [
        { id: 'same', label: 'It stays the same', reply: 'Read the board from top to bottom. Does the light always go the same way?' },
        { id: 'turns', label: 'It turns too', reply: 'Yes! When you turn the mirror, the light goes a new way.' },
        { id: 'stops', label: 'It stops', reply: 'Light bounced off the mirror every time. Read where it went.' },
      ],
    },
    follow('follow-bounce', 'Why? Follow the light to the mirror and away again. When does it change direction?',
      'It goes straight, bounces once off the shiny mirror, then goes straight again. This is reflection.', 'bounce-traced'),
    target(1, 10, 'New puzzle: light up three targets! Turn the mirror until light hits the first one, on the far right.', 'First target lit!'),
    target(2, 0, 'Now turn the mirror until light hits the second target.', 'Second target lit!'),
    target(3, -12.5, 'One more! Turn the mirror until light hits the target nearest you.', 'All three targets lit! You can send light where you want it.'),
    {
      kind: 'handle', phase: 'use', id: 'slide-toy', ask: 'Now look at a toy in the mirror. Drag the knob: put the toy close to the mirror, then far from it.', start: 0.19, range: [0.08, 0.3], nudge: 0.055, right: 0.19, miss: () => null,
      visit: [{ id: 'near', label: 'Close to the mirror', from: 0.08, to: 0.14 }, { id: 'far', label: 'Far from the mirror', from: 0.24, to: 0.3 }],
      done: 'The toy in the mirror moved too. Think about where it seems to be.', evidence: 'toy-moved', buttons: ['Move toy away', 'Move toy closer'],
    },
    {
      kind: 'choice', phase: 'use', id: 'notice-behind', ask: 'Look at the toy in the mirror. Where does it seem to be?', correct: 'behind', evidence: 'image-behind',
      options: [
        { id: 'on', label: 'On the glass', reply: 'When the real toy moved back, the toy in the mirror moved back too. It is not on the glass.' },
        { id: 'behind', label: 'Behind the mirror', reply: 'Yes! It seems to be behind the mirror, just as far away as the real toy is in front.' },
        { id: 'front', label: 'In front of the mirror', reply: 'The real toy is in front. Look at the other one.' },
      ],
    },
  ],
  law: [
    {
      kind: 'choice', phase: 'question', id: 'guess-law', ask: 'The dashed line stands straight up from the mirror. We call it the normal. Light will come in at 20 degrees from it. How will it leave?',
      options: [
        { id: 'same', label: 'At 20 degrees', reply: `You guessed 20 degrees. ${YES_REPLY}` }, { id: 'wide', label: 'At a wider angle', reply: `You guessed a wider angle. ${YES_REPLY}` },
        { id: 'up', label: 'Straight up', reply: `You guessed straight up. ${YES_REPLY}` },
      ],
    },
    {
      kind: 'handle', phase: 'try', id: 'swing-box', ask: 'Drag the knob to swing the light box. Try a small, a middle and a wide angle. Read both numbers.', start: 20, range: [10, 70], nudge: 10, right: 40, miss: () => null,
      visit: [{ id: 'small', label: 'Small angle', from: 16, to: 24 }, { id: 'middle', label: 'Middle angle', from: 36, to: 44 }, { id: 'wide', label: 'Wide angle', from: 56, to: 64 }],
      done: 'Three trials done. Look at the results board.', evidence: 'angles-tried', buttons: ['Swing away', 'Swing closer'],
    },
    {
      kind: 'choice', phase: 'compare', id: 'notice-law', ask: 'Read the results. Compare the light coming in with the light going out.', correct: 'equal', evidence: 'angles-equal',
      options: [
        { id: 'in', label: 'In is always bigger', reply: 'Read one row across. Is the first number bigger than the second?' }, { id: 'out', label: 'Out is always bigger', reply: 'Read one row across. Is the second number bigger than the first?' },
        { id: 'equal', label: 'They are equal', reply: 'Yes! The angle of incidence is equal to the angle of reflection.' },
      ],
    },
    follow('follow-law', 'Follow the light in and out. Watch the angle on each side of the normal.',
      'In is the angle of incidence. Out is the angle of reflection. Always measure both from the normal.', 'law-traced'),
    incoming('set-30', 30, 60, 'New puzzle: read the protractor. Make the angle of incidence 30 degrees.', '30 degrees in, and 30 degrees out!', 'law-30'),
    {
      kind: 'choice', phase: 'use', id: 'predict-45', ask: 'The light is off. It will come in at 45 degrees. At what angle will it leave?', correct: '45', evidence: 'law-predicted',
      options: [
        { id: '30', label: '30 degrees', reply: 'That was the last trial. Now light comes in at 45. What did the results board show?' }, { id: '45', label: '45 degrees', reply: 'Yes! The two angles are always equal.' },
        { id: '90', label: '90 degrees', reply: '90 degrees would run along the mirror. What did the results board show?' },
      ],
    },
    incoming('set-45', 45, 20, 'Check your answer. Make the angle of incidence 45 degrees.', '45 degrees in, and 45 degrees out. You were right!', 'law-45'),
    incoming('hit-star', STAR, 25, 'Last one: swing the box until light hits the target.', `Hit! ${STAR} degrees in sends light out at ${STAR} degrees.`, 'law-target', true),
  ],
  surfaces: [
    {
      kind: 'choice', phase: 'question', id: 'guess-surface', ask: 'Three rays go down side by side. Which surface will send them many ways?',
      options: [
        { id: 'mirror', label: 'Shiny mirror', reply: 'You guessed the mirror. The light is on now. Test all three!' }, { id: 'rough', label: 'Rough panel', reply: 'You guessed the rough panel. The light is on now. Test all three!' },
        { id: 'both', label: 'Both of them', reply: 'You guessed both. The light is on now. Test all three!' },
      ],
    },
    {
      kind: 'carry', phase: 'try', id: 'try-surfaces', ask: 'Put a surface on the stand, under the light. Watch the three rays leave. Try all three.', heading: 'Put on the stand',
      items: [
        { id: 'mirror', label: 'Mirror', reply: 'The three rays leave side by side.' }, { id: 'card', label: 'White card', reply: 'The rays leave in many directions.' }, { id: 'rough', label: 'Rough panel', reply: 'The rays leave in many directions.' },
      ],
      spots: [{ id: 'stand', label: 'Stand' }], done: 'You tried all three. Look at the results board.', evidence: 'surfaces-tried',
    },
    {
      kind: 'choice', phase: 'compare', id: 'notice-surface', ask: 'Read the results. Which surface keeps the rays side by side?', correct: 'mirror', evidence: 'regular-found',
      options: [
        { id: 'mirror', label: 'Mirror', reply: 'Yes! A smooth surface gives regular reflection. That is why a mirror shows a clear picture.' }, { id: 'card', label: 'White card', reply: 'The card looks flat, but read its row. How do the rays leave?' },
        { id: 'rough', label: 'Rough panel', reply: 'Read the row for the rough panel. How do the rays leave?' },
      ],
    },
    follow('follow-rough', 'Why do the rays leave many ways? Follow them onto the rough panel.', 'Each tiny bump faces its own way. Every ray obeys the law, but they all leave in different directions. This is diffused reflection.', 'bumps-traced'),
    {
      kind: 'carry', phase: 'use', id: 'sort-surfaces', ask: 'New puzzle: read the names on the trays. Put each surface where it belongs.',
      items: [
        { id: 'metal', label: 'polished metal', belongs: 'regular', reply: 'Yes! Polished metal is smooth, like a mirror.', wrong: 'Polished metal is smooth. Will its rays leave side by side, or many ways?' },
        { id: 'card', label: 'white card', belongs: 'diffused', reply: 'Yes! The card has tiny bumps, too small to see.', wrong: 'You tested the card. Its rays left many ways.' },
        { id: 'mirror', label: 'mirror', belongs: 'regular', reply: 'Yes! The mirror keeps rays side by side.', wrong: 'You tested the mirror. Its rays left side by side.' },
        { id: 'rough', label: 'rough panel', belongs: 'diffused', reply: 'Yes! Its bumps send rays many ways.', wrong: 'You tested the rough panel. Its rays left many ways.' },
      ],
      spots: [{ id: 'regular', label: 'Regular' }, { id: 'diffused', label: 'Diffused' }], done: 'All sorted! Smooth is regular. Rough is diffused.', evidence: 'surfaces-sorted',
    },
    {
      kind: 'choice', phase: 'use', id: 'explain-diffused', ask: 'You cannot see your face in white card. Does the card reflect light?', correct: 'many', evidence: 'diffused-explained',
      options: [
        { id: 'no', label: 'No, it does not', reply: 'Then the card would look black. You saw rays leave it.' }, { id: 'many', label: 'Yes, in many ways', reply: 'Yes! Diffused reflection is still reflection. It lets you see the card from every side.' },
        { id: 'one', label: 'Yes, in one way', reply: 'Then the card would show a clear picture, like a mirror. How did its rays leave?' },
      ],
    },
  ],
  many: [
    {
      kind: 'choice', phase: 'question', id: 'guess-many', ask: 'One toy stands between two mirrors. What will you see when the mirrors close in?',
      options: [
        { id: 'fewer', label: 'Fewer toys', reply: 'You guessed fewer. Close the mirrors and count!' }, { id: 'same', label: 'The same', reply: 'You guessed the same. Close the mirrors and count!' }, { id: 'more', label: 'More toys', reply: 'You guessed more. Close the mirrors and count!' },
      ],
    },
    {
      kind: 'handle', phase: 'try', id: 'close-mirrors', ask: 'Drag the knob to open and close the mirrors. Count the toys inside them at 120, 90 and 60 degrees.', start: 120, range: [60, 120], nudge: 15, right: 60, miss: () => null,
      visit: [{ id: 'wide', label: '120 degrees', from: 106, to: 120 }, { id: 'square', label: '90 degrees', from: 82, to: 104 }, { id: 'narrow', label: '60 degrees', from: 60, to: 65 }],
      done: 'You tried all three. Look at the results board.', evidence: 'mirrors-closed', buttons: ['Open mirrors', 'Close mirrors'],
    },
    {
      kind: 'choice', phase: 'compare', id: 'notice-many', ask: 'Read the results. When do you see the most pictures of the toy?', correct: 'narrow', evidence: 'closer-more',
      options: [
        { id: 'wide', label: 'Mirrors open wide', reply: 'Read the row for 120 degrees. Is that the biggest number?' }, { id: 'narrow', label: 'Mirrors closed in', reply: 'Yes! The smaller the angle, the more pictures you see.' },
        { id: 'any', label: 'Always the same', reply: 'Read the numbers from top to bottom. Do they change?' },
      ],
    },
    follow('follow-many', 'Why are there so many? Follow one ray from the toy.', 'It bounced off one mirror, then off the other. Each extra bounce can make an extra picture.', 'two-bounces'),
    {
      kind: 'handle', phase: 'use', id: 'turn-tube', ask: 'This is a kaleidoscope: mirrors and sealed beads in a tube. Turn it slowly and make three patterns.', start: 0, range: [0, 300], nudge: 50, right: 150, miss: () => null,
      visit: [{ id: 'first', label: 'First pattern', from: 0, to: 80 }, { id: 'second', label: 'Second pattern', from: 100, to: 200 }, { id: 'third', label: 'Third pattern', from: 220, to: 300 }],
      done: 'Three patterns from the same few beads!', evidence: 'patterns-made', buttons: ['Turn the tube', 'Turn it back'],
    },
    {
      kind: 'choice', phase: 'use', id: 'explain-tube', ask: 'There are only a few beads in the tube. What repeats them all the way round?', correct: 'mirrors', evidence: 'tube-explained',
      options: [
        { id: 'beads', label: 'More beads', reply: 'The beads are sealed in, and there are only a few. What else is in the tube?' }, { id: 'mirrors', label: 'The mirrors', reply: 'Yes! Light bounces between the mirrors, and each bounce repeats the beads.' },
        { id: 'paint', label: 'A painted picture', reply: 'A painted picture would not change when you turn it. What else is in the tube?' },
      ],
    },
  ],
  colours: [
    {
      kind: 'choice', phase: 'question', id: 'guess-colours', ask: 'White light will go into this glass prism. What will come out?',
      options: [
        { id: 'white', label: 'White light', reply: 'You guessed white light. The light is on now. Turn the prism and see!' }, { id: 'one', label: 'One colour', reply: 'You guessed one colour. The light is on now. Turn the prism and see!' },
        { id: 'many', label: 'Many colours', reply: 'You guessed many colours. The light is on now. Turn the prism and see!' },
      ],
    },
    {
      kind: 'handle', phase: 'try', id: 'turn-prism', ask: 'Drag the knob to turn the prism: to the right, upright, and to the left. Watch the screen.', start: -30, range: [-30, 30], nudge: 10, right: 0, miss: () => null,
      visit: [{ id: 'right', label: 'Turned right', from: -30, to: -20 }, { id: 'upright', label: 'Upright', from: -7, to: 7 }, { id: 'left', label: 'Turned left', from: 25, to: 30 }],
      done: 'You tried all three. Look at the results board.', evidence: 'prism-turned', buttons: ['Turn left', 'Turn right'],
    },
    {
      kind: 'choice', phase: 'compare', id: 'notice-colours', ask: 'Look at the screen now. Which colour is at the other end from red?', correct: 'violet', evidence: 'ends-found',
      options: [
        { id: 'green', label: 'Green', reply: 'Green is near the middle. Look at the very bottom of the colours.' }, { id: 'yellow', label: 'Yellow', reply: 'Yellow is close to red. Look at the very bottom of the colours.' },
        { id: 'violet', label: 'Violet', reply: 'Yes! Red is at one end and violet is at the other. These colours are called a spectrum.' },
      ],
    },
    follow('follow-colours', 'Why do the colours come apart? Follow the white light into the prism and out again.',
      'The glass bends each colour by a different amount. We spread them extra wide here, so you can see all seven.', 'colours-traced'),
    {
      kind: 'carry', phase: 'use', id: 'arrange-colours', fill: true, ask: 'Put the seven colours in order on the rack. Red goes first, on the left.',
      items: ([
        ['blue', 'Blue', 'Blue comes after green.'], ['red', 'Red', 'Red comes first.'], ['green', 'Green', 'Green is in the middle, after yellow.'], ['violet', 'Violet', 'Violet comes last.'],
        ['yellow', 'Yellow', 'Yellow comes after orange.'], ['indigo', 'Indigo', 'Indigo is between blue and violet.'], ['orange', 'Orange', 'Orange is between red and yellow.'],
      ] as const).map(([id, label, wrong]) => ({ id, label, belongs: `${id}-place`, reply: `Yes, ${label.toLowerCase()}!`, wrong })),
      spots: ['red', 'orange', 'yellow', 'green', 'blue', 'indigo', 'violet'].map((id, i) => ({ id: `${id}-place`, label: `Which colour goes in place ${i + 1}?` })),
      done: 'Red, orange, yellow, green, blue, indigo, violet. All seven in order!', evidence: 'colours-arranged',
    },
    {
      kind: 'choice', phase: 'use', id: 'explain-colours', ask: 'Where did the seven colours come from?', correct: 'white', evidence: 'white-explained',
      options: [
        { id: 'glass', label: 'Paint in the glass', reply: 'The glass is clear. The colours came out only when light went in.' }, { id: 'white', label: 'The white light', reply: 'Yes! White light is made of many colours. The prism only spreads them out.' },
        { id: 'screen', label: 'The screen', reply: 'The screen is white. It only shows the light that lands on it.' },
      ],
    },
  ],
  eye: [
    {
      kind: 'choice', phase: 'question', id: 'guess-eye', ask: 'Look at a friend\'s eye. What is the black dot in the middle?',
      options: [
        { id: 'hole', label: 'An opening', reply: 'You guessed an opening. Build the eye and find out!' }, { id: 'spot', label: 'A black spot', reply: 'You guessed a black spot. Build the eye and find out!' }, { id: 'mirror', label: 'A tiny mirror', reply: 'You guessed a mirror. Build the eye and find out!' },
      ],
    },
    {
      kind: 'carry', phase: 'try', id: 'build-eye', fill: true, ask: 'Build this big model of an eye. Put each part in its place.',
      items: [
        { id: 'lens', label: 'Lens', belongs: 'behind', reply: 'The lens helps bring light together on the retina.', wrong: 'The lens is behind the iris. It brings light together.' },
        { id: 'nerve', label: 'Optic nerve', belongs: 'cord', reply: 'The optic nerve carries messages to the brain.', wrong: 'The optic nerve goes out at the back, to the brain.' },
        { id: 'cornea', label: 'Cornea', belongs: 'window', reply: 'The cornea is the clear window. Light comes in here.', wrong: 'The cornea is the clear window at the very front.' },
        { id: 'retina', label: 'Retina', belongs: 'lining', reply: 'The retina lines the back of the eye. Light lands here.', wrong: 'The retina lines the back, on the inside.' },
        { id: 'iris', label: 'Iris', belongs: 'ring', reply: 'The iris is the coloured ring. The opening in its middle is the pupil.', wrong: 'The iris is the coloured ring, just behind the clear window.' },
      ],
      spots: [
        { id: 'lining', label: 'What lines the back of the eye and catches light?' }, { id: 'behind', label: 'What brings light together?' }, { id: 'ring', label: 'What is the coloured ring at the front?' },
        { id: 'window', label: 'What clear window covers the front?' }, { id: 'cord', label: 'What carries messages to the brain?' },
      ],
      done: 'The eye is built! The black dot is an opening, the pupil. Light goes in there.', evidence: 'eye-built',
    },
    {
      kind: 'handle', phase: 'try', id: 'change-light', ask: 'The eye looks at a tree. Drag the knob: dim light, room light, bright light. Watch the pupil.', start: 50, range: [0, 100], nudge: 25, right: 50, miss: () => null,
      visit: [{ id: 'dim', label: 'Dim light', from: 0, to: 20 }, { id: 'room', label: 'Room light', from: 38, to: 62 }, { id: 'bright', label: 'Bright light', from: 80, to: 100 }],
      done: 'You tried all three. Look at the results board.', evidence: 'light-changed', buttons: ['Brighter', 'Dimmer'],
    },
    {
      kind: 'choice', phase: 'compare', id: 'notice-pupil', ask: 'Read the results. What does the iris do in bright light?', correct: 'small', evidence: 'pupil-found',
      options: [
        { id: 'big', label: 'Makes the pupil big', reply: 'Read the row for bright light. Is that the biggest pupil?' }, { id: 'small', label: 'Makes the pupil small', reply: 'Yes! In bright light a small pupil lets less light in. In dim light it opens wide.' },
        { id: 'none', label: 'Nothing', reply: 'Read the numbers from top to bottom. Does the pupil change?' },
      ],
    },
    follow('follow-eye', 'Why can we see the tree? Follow its light into the eye.', 'Light goes through the cornea, the pupil and the lens. They bring it together on the retina.', 'eye-traced'),
    {
      kind: 'handle', phase: 'use', id: 'dark-room', ask: 'New puzzle: the lights go out, and the tree is hard to see. Change the pupil to let the most light in.', start: 90, range: [0, 100], nudge: 22, right: 0,
      miss: value => (value <= 8 ? null : 'More light could get in. Make the pupil bigger.'), done: 'Wide open! That is what your own pupils do in the dark.', evidence: 'pupil-opened', buttons: ['Smaller pupil', 'Bigger pupil'],
    },
    {
      kind: 'choice', phase: 'use', id: 'explain-retina', ask: 'What does the retina do?', correct: 'catch', evidence: 'retina-explained',
      options: [
        { id: 'size', label: 'Changes the pupil', reply: 'The iris does that. Think about where the light landed.' }, { id: 'catch', label: 'Catches the light', reply: 'Yes! The retina catches the light, and the optic nerve carries the message to the brain.' },
        { id: 'cover', label: 'Covers the front', reply: 'The cornea does that. The retina is at the back.' },
      ],
    },
  ],
  care: [
    {
      kind: 'choice', phase: 'question', id: 'guess-care', ask: 'Which of these is never safe for your eyes, not even for a moment?',
      options: [
        { id: 'book', label: 'Reading a book', reply: 'You guessed a book. Sort the cards and find out!' }, { id: 'sun', label: 'Looking at the Sun', reply: 'You guessed the Sun. Sort the cards and find out!' }, { id: 'rest', label: 'Resting your eyes', reply: 'You guessed resting. Sort the cards and find out!' },
      ],
    },
    {
      kind: 'carry', phase: 'try', id: 'sort-habits', ask: 'Look at the picture on each card. Is it good for your eyes? Put it in the right tray.',
      items: [
        { id: 'lamp', label: 'card with a book and a lamp', belongs: 'good', reply: 'Yes! Read where there is enough light.', wrong: 'There is plenty of light on this book. That helps your eyes.' },
        { id: 'close', label: 'card with a face close to a screen', belongs: 'bad', reply: 'Right. Sit further back from a screen.', wrong: 'This face is very close to the screen. That tires your eyes.' },
        { id: 'sun', label: 'card with an eye looking at the Sun', belongs: 'bad', reply: 'Right. Never look straight at the Sun. It can harm your eyes for ever.', wrong: 'The Sun is far too bright. Looking at it can harm your eyes for ever.' },
        { id: 'rest', label: 'card with a screen turned off', belongs: 'good', reply: 'Yes! Take breaks from the screen.', wrong: 'The screen is off for a break. That rests your eyes.' },
      ],
      spots: [{ id: 'good', label: 'Good for eyes' }, { id: 'bad', label: 'Bad for eyes' }], done: 'All sorted! Good light and breaks help your eyes.', evidence: 'habits-sorted',
    },
    {
      kind: 'choice', phase: 'compare', id: 'notice-habit', ask: 'You have used a tablet for a long time and your eyes feel tired. What is best?', correct: 'break', evidence: 'habit-chosen',
      options: [
        { id: 'closer', label: 'Hold it closer', reply: 'Closer makes your eyes work harder. Look at the good tray.' }, { id: 'dark', label: 'Turn off the lights', reply: 'A bright screen in a dark room tires your eyes. Look at the good tray.' },
        { id: 'break', label: 'Take a break', reply: 'Yes! Look at something far away, or go out and play.' },
      ],
    },
    {
      ...follow('feel-dots', 'Some people cannot see. How can they read? Slide the finger over the raised dots.', 'You found bumps! This is Braille. People read it by feeling patterns of raised dots.', 'dots-felt'),
      miss: value => (value >= 97 ? null : 'There are more dots. Keep sliding to the end.'), buttons: ['Slide along', 'Slide back'],
    },
    {
      kind: 'carry', phase: 'use', id: 'match-braille', fill: true, ask: 'New puzzle: the chalk chart shows five Braille letters. Put each letter in front of its dots.',
      items: ['A', 'B', 'C', 'D', 'E'].map(id => ({ id, label: `Letter ${id}`, belongs: `${id}-dots`, reply: `Yes, that is the letter ${id}.`, wrong: `Find the letter ${id} on the chalk chart. Count its dots, and look where they are.` })),
      spots: ['D', 'B', 'E', 'A', 'C'].map((id, i) => ({ id: `${id}-dots`, label: `Which letter is pattern ${i + 1}?` })),
      done: 'Five letters matched!', evidence: 'letters-matched',
    },
    {
      kind: 'choice', phase: 'use', id: 'read-word', ask: 'Now read a whole word. Use the chalk chart. What do the dots say?', correct: 'BED', evidence: 'word-read',
      options: [
        { id: 'BAD', label: 'BAD', reply: 'The first and last letters are right. Look at the middle pattern again. Is it the letter A?' }, { id: 'BED', label: 'BED', reply: 'Yes! You read a word in Braille.' }, { id: 'CAB', label: 'CAB', reply: 'Look at the first pattern. Its dots are one above the other. Which letter is that?' },
      ],
    },
  ],
  mission: [
    {
      kind: 'choice', phase: 'question', id: 'mission-light', ask: 'Your mission: bring light to the screen and split it into colours. Which light is safe to use?', correct: 'led',
      options: [
        { id: 'sun', label: 'Sunlight in a mirror', reply: 'Sunlight in a mirror can harm eyes. Choose a gentler light.' }, { id: 'laser', label: 'A laser pointer', reply: 'A laser can harm eyes. Choose a gentler light.' },
        { id: 'led', label: 'The small torch', reply: 'Yes! The torch is on. Its light stops at the card.' },
      ],
    },
    {
      kind: 'handle', phase: 'use', id: 'mission-hole', ask: 'Get the light through the opening. Slide the card.', start: 0.08, range: [-0.08, 0.08], nudge: 0.02, right: 0,
      miss: value => (missionLight({ ...READY, hole: value, first: 12, second: -20, prism: -20 }).end !== 'card' ? null : either(value, 'The opening is too far back. Pull the card towards you.', 'The opening is too near you. Push the card away.')),
      done: 'Light is through! It reaches the first mirror.', evidence: 'mission-hole', buttons: ['Push card away', 'Pull card nearer'],
    },
    {
      kind: 'handle', phase: 'use', id: 'mission-first', ask: 'Turn the first mirror until light hits the second mirror.', start: 12, range: [-12, 12], nudge: 4, right: 0,
      miss: value => (missionLight({ ...READY, first: value, second: -20, prism: -20 }).end !== 'first' ? null : either(value, 'Light goes to the right of the second mirror. Turn the first mirror to the right.', 'Light goes to the left of the second mirror. Turn the first mirror to the left.')),
      done: 'Light hits the second mirror!', evidence: 'mission-first', buttons: ['Turn left', 'Turn right'],
    },
    {
      kind: 'handle', phase: 'use', id: 'mission-second', ask: 'Now turn the second mirror until light goes into the prism.', start: -20, range: [-20, 16], nudge: 5, right: 0,
      miss: value => (missionLight({ ...READY, second: value }).glass && Math.abs(value) <= 6 ? null : either(value, 'Light goes behind the prism. Turn the mirror back a little.', 'Light goes in front of the prism. Turn the mirror a little more.')),
      done: 'Light goes into the prism! Now for the colours.', evidence: 'mission-second', buttons: ['Turn left', 'Turn right'],
    },
    {
      kind: 'handle', phase: 'use', id: 'mission-prism', ask: 'Turn the prism until all seven colours land on the screen.', start: -20, range: [-20, 28], nudge: 7, right: READY.prism,
      miss: value => (missionLight({ ...READY, prism: value }).end === 'screen' ? null : either(value - READY.prism, 'The colours miss the screen. Turn the prism back to the right.', 'The colours miss the screen. Keep turning the prism to the left.')),
      done: 'All seven colours are on the screen!', evidence: 'mission-prism', buttons: ['Turn left', 'Turn right'],
    },
    {
      kind: 'choice', phase: 'use', id: 'mission-colour', ask: 'Name the spectrum. Which colour comes between yellow and blue?', correct: 'green', evidence: 'mission-colour',
      options: [
        { id: 'green', label: 'Green', reply: 'Yes. Red, orange, yellow, green, blue, indigo, violet.' }, { id: 'red', label: 'Red', reply: 'Red is at one end. Look between yellow and blue.' }, { id: 'violet', label: 'Violet', reply: 'Violet is at one end. Look between yellow and blue.' },
      ],
    },
    {
      kind: 'choice', phase: 'use', id: 'quiz-law', ask: 'Light hits a mirror at 40 degrees from the normal. At what angle does it leave?', correct: '40',
      options: [
        { id: '20', label: '20 degrees', reply: 'Remember the protractor. The two angles were always equal.' }, { id: '40', label: '40 degrees', reply: 'Yes. The angle of reflection is equal to the angle of incidence.' }, { id: '80', label: '80 degrees', reply: 'Remember the protractor. The two angles were always equal.' },
      ],
    },
    {
      kind: 'choice', phase: 'use', id: 'quiz-sheets', ask: 'Light gets through a sheet, but things behind it look blurred. What is the sheet?', correct: 'translucent',
      options: [
        { id: 'transparent', label: 'Transparent', reply: 'You see clearly through a transparent sheet. This one makes things look blurred.' }, { id: 'translucent', label: 'Translucent', reply: 'Yes. A translucent sheet lets light through but spreads it out.' },
        { id: 'opaque', label: 'Opaque', reply: 'An opaque sheet blocks all the light. This one lets some through.' },
      ],
    },
    {
      kind: 'choice', phase: 'use', id: 'quiz-shadow', ask: 'What makes a shadow?', correct: 'block',
      options: [
        { id: 'block', label: 'A thing blocks light', reply: 'Yes. An opaque thing blocks light, and the dark part behind it is its shadow.' }, { id: 'dark', label: 'A dark torch', reply: 'With the torch off there was no shadow at all.' },
        { id: 'clear', label: 'Light goes through', reply: 'Where light goes through, the screen is bright. A shadow is the dark part.' },
      ],
    },
    {
      kind: 'choice', phase: 'use', id: 'quiz-eye', ask: 'Which part of the eye catches the light?', correct: 'retina', evidence: 'mission-complete',
      options: [
        { id: 'iris', label: 'The iris', reply: 'The iris changes the size of the pupil. Light goes on to the back of the eye.' }, { id: 'nerve', label: 'The optic nerve', reply: 'The optic nerve carries the message to the brain. Something else catches the light first.' },
        { id: 'retina', label: 'The retina', reply: 'Yes. The retina, at the back of the eye, catches the light.' },
      ],
    },
  ],
};

export const LIGHT_TITLES: Record<LightStage, string> = {
  travel: 'How light travels', sheets: 'Which sheets let light through', shadow: 'The shadow detective', pinhole: 'Build a pinhole camera',
  reflect: 'Discover reflection', law: 'The law of reflection', surfaces: 'Smooth and rough surfaces', many: 'Mirrors and a kaleidoscope', colours: 'The colours of white light',
  eye: 'Explore the human eye', care: 'Eye care and Braille', mission: 'The Light Explorer mission',
};

/** What each activity asks, what the child found out, and why the next one follows. */
export const LIGHT_GUIDES: Record<LightStage, { readonly question: string; readonly found: string; readonly next: string }> = {
  travel: { question: 'How does light travel?', found: 'You found the rule: light travels in straight lines.', next: 'Never shine a torch into anyone\'s eyes. Next: what can light get through?' },
  sheets: { question: 'What can light get through?', found: 'You found the rule: transparent, translucent and opaque things treat light differently.', next: 'Next: what happens behind an opaque thing?' },
  shadow: { question: 'What makes a shadow big or small?', found: 'You found the rule: a shadow forms where an opaque thing blocks light.', next: 'Next: can straight light make a picture?' },
  pinhole: { question: 'How does a tiny hole make a picture?', found: 'You found the rule: light crosses at the hole, so the picture is upside down.', next: 'Next: can we send light a new way?' },
  reflect: { question: 'What does a mirror do to light?', found: 'You found the rule: light bounces off a mirror. This is reflection.', next: 'Next: does light follow a rule when it bounces?' },
  law: { question: 'Is there a rule for bouncing light?', found: 'You found the law: the angle of incidence equals the angle of reflection.', next: 'Next: does light bounce off rough things too?' },
  surfaces: { question: 'How do rough things reflect light?', found: 'You found the rule: smooth is regular, rough is diffused. Both reflect light.', next: 'Next: what happens with two mirrors?' },
  many: { question: 'What do two mirrors do together?', found: 'You found the rule: the smaller the angle, the more pictures.', next: 'Next: what is white light made of?' },
  colours: { question: 'What is white light made of?', found: 'You found the rule: white light is made of many colours.', next: 'Next: how do your eyes catch light?' },
  eye: { question: 'How does an eye see?', found: 'You found out: light goes through the pupil and lands on the retina.', next: 'Next: how can we care for our eyes?' },
  care: { question: 'How do we care for eyes, and read without them?', found: 'You found out: good habits protect eyes, and fingers can read Braille.', next: 'Last: use it all in the Light Explorer mission!' },
  mission: { question: 'The Light Explorer mission', found: 'Mission complete. You are a Light Explorer!', next: '' },
};

const EVIDENCE_WORDS: Record<string, string> = {
  'line-found': 'Light got through only when the holes were in line.', 'straight-traced': 'Light travels in straight lines.', 'card-3-lined': 'I lined up three cards.',
  'light-sorted': 'A lamp is luminous. A book is not.', 'translucent-found': 'A frosted sheet is translucent: it spreads light out.', 'sheets-sorted': 'I sorted transparent, translucent and opaque sheets.',
  'closer-bigger': 'A closer torch makes a bigger shadow.', 'shadow-traced': 'A shadow is where light is blocked.', 'shadow-explained': 'Moving the torch or the screen changes a shadow.',
  'camera-built': 'I built a pinhole camera.', 'upside-down-seen': 'A pinhole picture is upside down.', 'pinhole-traced': 'Light crosses at the tiny hole.', 'picture-fitted': 'A closer tree makes a bigger picture.',
  'light-turns': 'Turning a mirror turns the light.', 'bounce-traced': 'Light bouncing off a mirror is reflection.', 'target-3-lit': 'I lit three targets with one mirror.',
  'image-behind': 'A mirror picture seems to be behind the mirror.', 'angles-equal': 'The angle of incidence equals the angle of reflection.', 'law-45': 'I set light to 30 and 45 degrees.',
  'regular-found': 'A smooth surface gives regular reflection.', 'bumps-traced': 'A rough surface gives diffused reflection.', 'diffused-explained': 'Diffused reflection is still reflection.',
  'closer-more': 'Two mirrors make more pictures as they close.', 'patterns-made': 'I made three kaleidoscope patterns.', 'colours-arranged': 'I put seven colours in order.', 'white-explained': 'White light is made of many colours.',
  'eye-built': 'I built a model of the eye.', 'pupil-found': 'The pupil gets smaller in bright light.', 'retina-explained': 'The retina catches light.', 'habits-sorted': 'I know safe habits for my eyes.',
  'letters-matched': 'I matched five Braille letters.', 'word-read': 'I read a word in Braille.', 'mission-prism': 'I sent light through an opening, two mirrors and a prism.', 'mission-complete': 'I finished the Light Explorer mission.',
};

export type LightAction =
  | { type: 'choose'; option: string }
  | { type: 'move'; value: number }
  | { type: 'let-go' }
  | { type: 'put'; item: string; spot: string }
  | { type: 'show-me' }
  | { type: 'continue' }
  | { type: 'back' }
  | { type: 'restart' };

export interface LightState {
  readonly stage: LightStage;
  /** Steps finished at each stop; a stop stays finished when the child comes back to it. */
  readonly progress: Readonly<Record<LightStage, number>>;
  /** Every handle's setting, by step id. */
  readonly settings: Readonly<Record<string, number>>;
  /** Where the handle was at each place the child explored, by step id and place. */
  readonly seen: Readonly<Record<string, number>>;
  /** Where things were put, by step id and thing; while exploring, what is in each place, by step id and place. */
  readonly placed: Readonly<Record<string, string>>;
  /** The latest answer to each choice, by step id. */
  readonly answers: Readonly<Record<string, string>>;
  /** Set when the child first lets go of the handle in use, so its light is shown only after a try. */
  readonly tried: boolean;
  readonly misses: number;
  readonly performed: readonly string[];
  readonly evidence: readonly string[];
  /** Stops where "Show me" did a step: finished, but not mastered. */
  readonly helped: readonly LightStage[];
  readonly notice: { readonly text: string; readonly tone: 'error' | 'info' } | null;
}

const settingsOf = (stage: LightStage) => Object.fromEntries(
  LIGHT_STEPS[stage].flatMap(step => (step.kind === 'handle' ? [[step.id, step.start]] : [])),
);

export function createLightState(): LightState {
  return {
    stage: 'travel',
    progress: Object.fromEntries(LIGHT_STAGES.map(stage => [stage, 0])) as Record<LightStage, number>,
    settings: Object.assign({}, ...LIGHT_STAGES.map(settingsOf)) as Record<string, number>,
    seen: {}, placed: {}, answers: {}, tried: false, misses: 0, performed: [], evidence: [], helped: [], notice: null,
  };
}

/** The step in hand, or null when this stop is finished. */
export const currentStep = (state: LightState): LightStep | null => LIGHT_STEPS[state.stage][state.progress[state.stage]] ?? null;
export const isDone = (state: LightState, stage: LightStage) => state.progress[stage] >= LIGHT_STEPS[stage].length;
export const stepDone = (state: LightState, id: string) => state.performed.includes(id);
export const lessonComplete = (state: LightState) => isDone(state, 'mission');
export const canContinue = (state: LightState) => state.stage !== 'mission' && isDone(state, state.stage);
export const canShowMe = (state: LightState) => state.misses >= 2 && currentStep(state) !== null;
export const isMastered = (state: LightState) => lessonComplete(state) && state.helped.length === 0;
export const evidenceWords = (state: LightState) => state.evidence.flatMap(id => EVIDENCE_WORDS[id] ?? []);

const once = <T,>(list: readonly T[], item: T | undefined): readonly T[] => (item === undefined || list.includes(item) ? list : [...list, item]);
const clamp = (value: number, [low, high]: readonly [number, number]) => Math.min(high, Math.max(low, value));

function finish(state: LightState, step: LightStep, text: string, helped: boolean): LightState {
  return {
    ...state,
    progress: { ...state.progress, [state.stage]: state.progress[state.stage] + 1 },
    performed: once(state.performed, step.id),
    evidence: once(state.evidence, step.evidence),
    helped: helped ? once(state.helped, state.stage) : state.helped,
    tried: false, misses: 0, notice: { text, tone: 'info' },
  };
}

const goTo = (state: LightState, stage: LightStage): LightState => ({ ...state, stage, tried: false, misses: 0, notice: null });

export function reduceLight(state: LightState, action: LightAction): LightState {
  const step = currentStep(state);
  switch (action.type) {
    case 'restart':
      return createLightState();
    case 'continue':
      return canContinue(state) ? goTo(state, LIGHT_STAGES[LIGHT_STAGES.indexOf(state.stage) + 1]!) : state;
    case 'back': {
      const at = LIGHT_STAGES.indexOf(state.stage);
      return at > 0 ? goTo(state, LIGHT_STAGES[at - 1]!) : state;
    }
    case 'choose': {
      if (step?.kind !== 'choice') return state;
      const option = step.options.find(({ id }) => id === action.option);
      if (!option) return state;
      const answered = { ...state, answers: { ...state.answers, [step.id]: option.id } };
      if (!step.correct || step.correct === option.id) return finish(answered, step, option.reply, false);
      return { ...answered, misses: state.misses + 1, notice: { text: option.reply, tone: 'error' } };
    }
    case 'move':
      if (step?.kind !== 'handle' || !Number.isFinite(action.value)) return state;
      // Where the child starts counts as tried too: its light was there to see.
      return look({ ...look(state, step), settings: { ...state.settings, [step.id]: clamp(action.value, step.range) } }, step);
    case 'let-go': {
      if (step?.kind !== 'handle') return state;
      if (step.visit) {
        const left = step.visit.filter(({ id }) => seenAt(state, step.id, id) === undefined);
        if (left.length === 0) return finish(state, step, step.done, false);
        return { ...state, tried: true, notice: { text: `Good. Now try: ${left.map(({ label }) => label.toLowerCase()).join(', ')}.`, tone: 'info' } };
      }
      const miss = step.miss(state.settings[step.id]!);
      if (miss && step.follow) return { ...state, tried: true, notice: { text: miss, tone: 'info' } };
      if (miss) return { ...state, tried: true, misses: state.misses + 1, notice: { text: miss, tone: 'error' } };
      return finish(settle(state, step), step, step.done, false);
    }
    case 'put': {
      if (step?.kind !== 'carry') return state;
      const item = step.items.find(({ id }) => id === action.item);
      if (!item || !step.spots.some(({ id }) => id === action.spot)) return state;
      if (!item.belongs) {
        const tried = { ...state, tried: true, placed: { ...state.placed, [`${step.id}:${action.spot}`]: item.id }, seen: { ...state.seen, [`${step.id}:${item.id}`]: 1 } };
        const left = step.items.filter(({ id }) => seenAt(tried, step.id, id) === undefined);
        if (left.length === 0) return finish(tried, step, `${item.reply} ${step.done}`, false);
        return { ...tried, notice: { text: `${item.reply} Now try: ${left.map(({ label }) => label.toLowerCase()).join(', ')}.`, tone: 'info' } };
      }
      if (isPlaced(state, step, item.id)) return state;
      if (item.belongs !== action.spot) return { ...state, tried: true, misses: state.misses + 1, notice: { text: item.wrong!, tone: 'error' } };
      const put = { ...state, tried: true, misses: 0, placed: { ...state.placed, [`${step.id}:${item.id}`]: action.spot } };
      return nextItem(put, step) ? { ...put, notice: { text: item.reply, tone: 'info' } } : finish(put, step, step.done, false);
    }
    case 'show-me': {
      if (!canShowMe(state) || !step) return state;
      if (step.kind === 'handle') return finish(settle(state, step), step, step.done, true);
      if (step.kind === 'carry') {
        const right = Object.fromEntries(step.items.map(({ id, belongs }) => [`${step.id}:${id}`, belongs!]));
        return finish({ ...state, placed: { ...state.placed, ...right } }, step, step.done, true);
      }
      const option = step.options.find(({ id }) => id === step.correct)!;
      return finish({ ...state, answers: { ...state.answers, [step.id]: option.id } }, step, option.reply, true);
    }
  }
}

export const isPlaced = (state: LightState, step: CarryStep, item: string) => state.placed[`${step.id}:${item}`] !== undefined;
/** The place to fill next, where places are filled in order. */
export const nextSpot = (state: LightState, step: CarryStep) => step.spots.find(({ id }) => !step.items.some(item => item.belongs === id && isPlaced(state, step, item.id))) ?? null;
/** The thing to place next when the child uses buttons: the first one still waiting, or the one for the next place. */
export const nextItem = (state: LightState, step: CarryStep) => {
  if (step.fill) return step.items.find(({ belongs }) => belongs === nextSpot(state, step)?.id) ?? null;
  return step.items.find(({ id, belongs }) => (belongs ? !isPlaced(state, step, id) : seenAt(state, step.id, id) === undefined)) ?? null;
};
/** At most three buttons that do the same as carrying: which place for the next thing, which thing for the only place, or which thing for the next place. */
export function carryButtons(state: LightState, step: CarryStep): readonly { readonly label: string; readonly item: string; readonly spot: string }[] {
  if (step.spots.length === 1) return step.items.map(({ id, label }) => ({ label, item: id, spot: step.spots[0]!.id }));
  const item = nextItem(state, step);
  if (!item) return [];
  if (!step.fill) return step.spots.map(({ id, label }) => ({ label, item: item.id, spot: id }));
  // The right thing and two others that are still waiting, in the order they stand on the desk.
  const waiting = step.items.filter(({ id }) => !isPlaced(state, step, id));
  const at = waiting.indexOf(item);
  const shown = [0, 1, 2].slice(0, waiting.length).map(k => (at + k) % waiting.length).sort((a, b) => a - b);
  return shown.map(k => ({ label: waiting[k]!.label, item: waiting[k]!.id, spot: item.belongs! }));
}
/** What those buttons are for. */
export function carryHeading(state: LightState, step: CarryStep): string {
  if (step.fill) return nextSpot(state, step)?.label ?? step.ask;
  const item = nextItem(state, step);
  return step.spots.length === 1 ? step.heading ?? 'Put in the holder' : `Where does the ${item?.label ?? 'last thing'} go?`;
}

export const seenAt = (state: LightState, step: string, place: string): number | undefined => state.seen[`${step}:${place}`];

/** Remembers the reading at a place being explored: the one nearest its middle. */
function look(state: LightState, step: HandleStep): LightState {
  const value = state.settings[step.id]!;
  const place = step.visit?.find(({ from, to }) => value >= from && value <= to);
  if (!place) return state;
  const middle = (Math.max(place.from, step.range[0]) + Math.min(place.to, step.range[1])) / 2;
  const before = seenAt(state, step.id, place.id);
  if (before !== undefined && Math.abs(before - middle) <= Math.abs(value - middle)) return state;
  return { ...state, seen: { ...state.seen, [`${step.id}:${place.id}`]: value } };
}

/** Close enough settles exactly on the right setting, so the picture that stays is the true one. */
function settle(state: LightState, step: HandleStep): LightState {
  return { ...state, settings: { ...state.settings, [step.id]: clamp(step.right, step.range) } };
}

/** `button` is the label on screen: "Continue" in the browser, "Next" on the VR panel. */
export function lightPrompt(state: LightState, button: 'Continue' | 'Next'): string {
  const step = currentStep(state);
  if (step) return step.ask;
  const guide = LIGHT_GUIDES[state.stage];
  return state.stage === 'mission' ? guide.found : `${guide.found} Press ${button} to go on.`;
}
