/**
 * What the Light chapter asks, says and accepts. Pure rules: the scene tells it what light really did, and it decides
 * what comes next. Letting go of something is never a mistake; only an answer can be wrong.
 */
export const LIGHT_STAGES = ['flower', 'lake', 'bend', 'ambulance', 'cooker', 'dewdrop', 'rainbow', 'mission'] as const;
export type LightStage = (typeof LIGHT_STAGES)[number];

/** The five parts of every stop, in the order the child meets them. */
export const PHASES = [
  { id: 'question', label: 'Question' }, { id: 'try', label: 'Try' }, { id: 'compare', label: 'Compare' },
  { id: 'why', label: 'Why' }, { id: 'use', label: 'Use it' },
] as const;
export type Phase = (typeof PHASES)[number]['id'];

interface StepBase { readonly id: string; readonly phase: Phase; readonly ask: string; readonly evidence?: string }
export interface ChoiceStep extends StepBase {
  readonly kind: 'choice';
  readonly options: readonly { readonly id: string; readonly label: string; readonly reply: string }[];
  readonly correct: string;
}
/** Something to do by hand. Each goal is reached when the light really does it for a moment. */
export interface DoStep extends StepBase {
  readonly kind: 'do';
  readonly goals: readonly { readonly id: string; readonly label: string; readonly reply?: string }[];
  /** For a screen or keyboard. Buttons called left, right, up and down also answer to the arrow keys. */
  /** `short` is what the button shows when the words above it say the rest. Screen readers hear the label. */
  readonly buttons: readonly { readonly id: string; readonly label: string; readonly short?: string }[];
  /** What to say about what the light is doing now. */
  readonly hints: Readonly<Record<string, string>>;
  readonly done: string;
}
/** The reason, shown in the world one part at a time, at the child's own pace. */
export interface WatchStep extends StepBase { readonly kind: 'watch'; readonly beats: readonly string[] }
export type LightStep = ChoiceStep | DoStep | WatchStep;

const turns = (left: string, right: string) => [{ id: 'left', label: left }, { id: 'right', label: right }] as const;
const tips = (up: string, down: string) => [{ id: 'up', label: up }, { id: 'down', label: down }] as const;

export const LIGHT_STEPS: Record<LightStage, readonly LightStep[]> = {
  flower: [
    {
      kind: 'do', phase: 'try', id: 'cast-shadows', ask: 'Pick up each one and hold it in the sunbeam. Watch the bright patch on the board.', evidence: 'shadows-compared',
      goals: [
        { id: 'clear', label: 'Clear sheet', reply: 'Nearly all the light passes. There is almost no shadow.' },
        { id: 'leaf', label: 'Leaf', reply: 'A little light passes. The shadow is dim and green.' },
        { id: 'umbrella', label: 'Umbrella', reply: 'No light passes. The shadow is dark.' },
      ],
      buttons: [{ id: 'clear', label: 'Hold the clear sheet', short: 'Clear sheet' }, { id: 'leaf', label: 'Hold the leaf', short: 'Leaf' }, { id: 'umbrella', label: 'Hold the umbrella', short: 'Umbrella' }],
      hints: { outside: 'Move it into the yellow ring, in the middle of the sunbeam.' },
      done: 'The umbrella made the darkest shadow. It let no light pass.',
    },
    {
      kind: 'choice', phase: 'compare', id: 'compare-shadows', ask: 'Compare your three notes. Which one let only a little light pass?', correct: 'leaf', evidence: 'leaf-between',
      options: [
        { id: 'clear', label: 'The clear sheet', reply: 'Nearly all the light passed there. Read your note: it made almost no shadow.' },
        { id: 'leaf', label: 'The leaf', reply: 'Yes. A little light passed, so its shadow was dim. The three shadows are different because different amounts of light pass.' },
        { id: 'umbrella', label: 'The umbrella', reply: 'Did any light pass there? Read your note: its shadow was dark.' },
      ],
    },
    {
      kind: 'watch', phase: 'why', id: 'why-shadow', ask: 'Why is there a shadow?', evidence: 'light-is-straight',
      beats: [
        'Light travels in straight lines. These rays come straight from the sun to the board.',
        'The umbrella stops these three rays. Light does not bend round it to fill the gap, so a dark place is left. That is the shadow.',
        'The clear sheet is transparent: light passes. The leaf is translucent: a little passes. The umbrella is opaque: no light passes.',
      ],
    },
    {
      kind: 'do', phase: 'use', id: 'light-flower', ask: 'The flower is in the shade. Hold the mirror in the sunbeam and send light to the flower.', evidence: 'flower-lit',
      goals: [{ id: 'lit', label: 'Light on the flower' }],
      buttons: [...turns('Turn mirror left', 'Turn mirror right'), ...tips('Tip mirror up', 'Tip mirror down')],
      hints: {
        outside: 'The mirror is not in the sunlight. Move it into the yellow beam.',
        away: 'The shiny side is facing away from the sun. Turn it round.',
        left: 'The light passes to the left of the flower. Turn the mirror a little to the right.',
        right: 'The light passes to the right of the flower. Turn the mirror a little to the left.',
        high: 'The light passes over the flower. Tip the mirror down a little.',
        low: 'The light lands in front of the flower. Tip the mirror up a little.',
      },
      done: 'The flower lights up! A mirror sends light a new way. We call this reflection. After it, light goes straight again.',
    },
  ],
  lake: [
    {
      kind: 'do', phase: 'try', id: 'explore-float', ask: 'Take the float to all three rings on the water. Watch the ray and its two angles.', evidence: 'angles-tried',
      goals: [{ id: 'near', label: 'Near the boat' }, { id: 'middle', label: 'Halfway' }, { id: 'far', label: 'Nearer Pixi' }],
      buttons: turns('Float nearer the boat', 'Float nearer Pixi'),
      hints: {},
      done: 'You tried all three places. Look at the two angles in each row of your notes.',
    },
    {
      kind: 'choice', phase: 'compare', id: 'notice-angles', ask: 'Compare the angle in with the angle out. What do you notice?', correct: 'same', evidence: 'angles-equal',
      options: [
        { id: 'in', label: 'In is always bigger', reply: 'Is the first number bigger? Read one row of your notes again.' },
        { id: 'out', label: 'Out is always bigger', reply: 'Is the second number bigger? Read one row of your notes again.' },
        { id: 'same', label: 'They are always equal', reply: 'Yes! Wherever light bounces, the angle in and the angle out are equal.' },
      ],
    },
    {
      kind: 'watch', phase: 'why', id: 'follow-light', ask: 'How does light from the flag reach the water, and then Pixi?', evidence: 'path-traced',
      beats: [
        'Sunlight bounces off the flag in every direction. We will follow just one ray.',
        'It goes straight to the water. The dotted line stands straight up from the water. It is called the normal. We measure both angles from it.',
        'Still water is like a flat mirror. The ray leaves at an equal angle, on the other side of the normal. That is the law of reflection.',
        'But this ray passes over Pixi, so Pixi cannot see it. Another place on the water will work better.',
      ],
    },
    {
      kind: 'do', phase: 'use', id: 'reach-pixi', ask: 'Move the float until the light reaches Pixi. Pixi\'s bubble shows what Pixi sees.', evidence: 'flag-seen',
      goals: [{ id: 'reached', label: 'Light reaches Pixi' }],
      buttons: turns('Float nearer the boat', 'Float nearer Pixi'),
      hints: { high: 'The light goes over Pixi. Move the float nearer Pixi.', low: 'The light goes below Pixi. Move the float nearer the boat.' },
      done: 'Pixi sees the flag in the water, upside down! Only one place makes equal angles that lead to Pixi.',
    },
    {
      kind: 'do', phase: 'use', id: 'reach-low-pixi', ask: 'Now Pixi floats low on a rubber ring. Find the new place for the bounce.', evidence: 'flag-seen-low',
      goals: [{ id: 'reached', label: 'Light reaches Pixi' }],
      buttons: turns('Float nearer the boat', 'Float nearer Pixi'),
      hints: { high: 'The light goes over Pixi. Move the float nearer Pixi.', low: 'The light goes below Pixi. Move the float nearer the boat.' },
      done: 'Pixi is lower, so the bounce moved nearer Pixi. The two angles are still equal.',
    },
  ],
  bend: [
    {
      kind: 'do', phase: 'try', id: 'use-flat', ask: 'Hang the flat mirror on the hook. It goes up on the pole. Then turn the wheel to find what is hiding round the bend.', evidence: 'flat-tried',
      goals: [{ id: 'hung', label: 'Flat mirror on the hook', reply: 'Your mirror is up on the pole. Now turn the orange wheel.' }, { id: 'seen', label: 'Find what is hiding' }],
      buttons: [{ id: 'hang', label: 'Hang the flat mirror' }, ...turns('Turn wheel left', 'Turn wheel right')],
      hints: { hang: 'Take the flat mirror to the orange hook on the stand.', search: 'The mirror shows only a small part. Keep turning the wheel slowly.', near: 'You can see a part of something orange. Turn a little more.', end: 'The wheel stops here. Turn it the other way.' },
      done: 'A bus is waiting round the bend! It looks big, but the flat mirror shows only a small part of the road.',
    },
    {
      kind: 'do', phase: 'compare', id: 'use-curved', ask: 'Now hang the bulging mirror on the hook. Look up at the pole again.', evidence: 'curved-tried',
      goals: [{ id: 'hung', label: 'Bulging mirror on the hook' }],
      buttons: [{ id: 'hang', label: 'Hang the bulging mirror' }],
      hints: { hang: 'Take the bulging mirror to the orange hook on the stand.' },
      done: 'Now you see the bus and a wide view of the road, all at once.',
    },
    {
      kind: 'choice', phase: 'compare', id: 'notice-size', ask: 'What changed when you used the bulging mirror?', correct: 'small-wide', evidence: 'convex-named',
      options: [
        { id: 'small-wide', label: 'Smaller, wider view', reply: 'Yes. A mirror that bulges out is a convex mirror. Things look smaller, so more of the road fits in.' },
        { id: 'big-wide', label: 'Bigger, wider view', reply: 'Does the bus look bigger now? Look at it in the mirror again.' },
        { id: 'small-narrow', label: 'Smaller, narrower view', reply: 'Do you see less of the road now? The bus does look smaller, yes.' },
      ],
    },
    {
      kind: 'watch', phase: 'why', id: 'why-wide', ask: 'Why does the convex mirror show more?', evidence: 'convex-why',
      beats: [
        'Here is the bend from above. The rock hides the bus, but light can bounce to you off the mirror. A flat mirror shows only the narrow yellow part of the road.',
        'A convex mirror bulges, so each spot faces a different way. The law is the same, but now light reaches you from the whole yellow road.',
      ],
    },
    {
      kind: 'choice', phase: 'use', id: 'cross-or-wait', ask: 'Pixi wants to cross the road. Look in the mirror. Is it safe now?', correct: 'wait', evidence: 'chose-wait',
      options: [
        { id: 'cross', label: 'Cross now', reply: 'Not yet! The mirror shows a bus. It looks small, but it is close.' },
        { id: 'wait', label: 'Wait for the bus', reply: 'Good choice. Here comes the bus! It was nearer than it looked in the mirror.' },
      ],
    },
  ],
  ambulance: [
    {
      kind: 'do', phase: 'question', id: 'touch-word', ask: 'This ambulance has a strange word on it. Touch the word to look closer.', evidence: 'word-seen',
      goals: [{ id: 'touched', label: 'Touch the word' }],
      buttons: [{ id: 'touch', label: 'Touch the word' }],
      hints: {},
      done: 'It says AMBULANCE, but painted backwards! Is it a mistake? Sit on the scooter and find out.',
    },
    {
      kind: 'do', phase: 'try', id: 'aim-scooter-mirror', ask: 'The ambulance is behind you now. Hold the scooter mirror and tilt it until you can read the whole word.', evidence: 'word-read',
      goals: [{ id: 'read', label: 'Read the whole word' }],
      buttons: [...turns('Turn mirror left', 'Turn mirror right'), ...tips('Tip mirror up', 'Tip mirror down')],
      hints: { left: 'Turn the mirror a little to the left.', right: 'Turn the mirror a little to the right.', up: 'Tip the mirror up a little.', down: 'Tip the mirror down a little.' },
      done: 'AMBULANCE! In the mirror the word reads the right way, so a driver ahead knows to give way.',
    },
    {
      kind: 'do', phase: 'compare', id: 'pick-board', ask: 'A school bus needs a front sign too. Hold each board up to the mirror. Which one reads SCHOOL in the mirror?', evidence: 'board-picked',
      goals: [{ id: 'right-board', label: 'The board that reads SCHOOL' }],
      buttons: [{ id: 'board-1', label: 'Hold up board 1', short: 'Board 1' }, { id: 'board-2', label: 'Hold up board 2', short: 'Board 2' }, { id: 'board-3', label: 'Hold up board 3', short: 'Board 3' }],
      hints: {
        show: 'Turn the painted side towards the mirror, and look at it in the mirror.',
        backwards: 'In the mirror this one reads backwards. Try another board.',
        tumbled: 'In the mirror this one is upside down. Turn it, or try another board.',
      },
      done: 'That is the one! Painted backwards, it reads SCHOOL in the mirror.',
    },
    {
      kind: 'watch', phase: 'why', id: 'why-swapped', ask: 'Why does a mirror turn the word round?', evidence: 'swap-explained',
      beats: [
        'Here you are from above: the mirror is in front of you and the ambulance is behind. Light leaves the red A and the blue E.',
        'Each ray bounces back on its own side: red on the left, blue on the right. The mirror does not cross them over.',
        'But when you turn round, your own left and right change sides. So a word looks reversed in a mirror. This word is painted reversed, so in the mirror it reads correctly.',
      ],
    },
    {
      kind: 'choice', phase: 'use', id: 'use-swap', ask: 'You lift your right hand in front of a mirror. What does the person in the mirror seem to lift?', correct: 'left', evidence: 'swap-used',
      options: [
        { id: 'left', label: 'The left hand', reply: 'Yes. Left and right look swapped, like the word. In a flat mirror you look your own size, and as far behind it as you stand in front.' },
        { id: 'right', label: 'The right hand', reply: 'Think of the word. What did the mirror do to left and right?' },
        { id: 'none', label: 'No hand', reply: 'The mirror shows you moving. Which hand would it be for a person facing you?' },
      ],
    },
  ],
  cooker: [
    {
      kind: 'do', phase: 'try', id: 'aim-dish', ask: 'Hold the orange handle and swing the dish until all the rays meet at one point. Never look at the real sun.', evidence: 'light-gathered',
      goals: [{ id: 'gathered', label: 'All rays meet' }],
      buttons: tips('Swing dish up', 'Swing dish down'),
      hints: { high: 'The dish faces too high, so the rays miss each other. Swing it down.', low: 'The dish faces too low, so the rays miss each other. Swing it up.' },
      done: 'All the rays meet at one point, because the dish faces the sun.',
    },
    {
      kind: 'do', phase: 'compare', id: 'find-focus', ask: 'Hold the card in the light in front of the dish. Move it until the bright spot is as small as it can be.', evidence: 'focus-found',
      goals: [{ id: 'smallest', label: 'The smallest, brightest spot' }],
      buttons: turns('Card nearer the dish', 'Card away from the dish'),
      hints: {
        outside: 'Hold the card in the light, in front of the dish.',
        near: 'The spot is wide here. Move the card away from the dish.', far: 'The spot is wide here. Move the card nearer the dish.',
      },
      done: 'The card smokes! The light is squeezed into one tiny, hot spot.',
    },
    {
      kind: 'watch', phase: 'why', id: 'why-focus', ask: 'Why do the rays meet there?', evidence: 'concave-named',
      beats: [
        'Rays from the sun arrive side by side. Each one follows the law of reflection where it lands.',
        'The dish curves in, so each spot faces a little towards the middle. All the rays are sent to one point. That point is the focus.',
        'A mirror that curves in is a concave mirror. It gathers light. The convex road mirror did the opposite: it spread light out.',
      ],
    },
    {
      kind: 'do', phase: 'use', id: 'boil-kettle', ask: 'Where would you put the kettle to boil it fastest? Put it there.', evidence: 'kettle-boiled',
      goals: [{ id: 'boiled', label: 'Kettle boiled' }],
      buttons: [{ id: 'dish', label: 'On the dish' }, { id: 'place', label: 'At the focus' }, { id: 'behind', label: 'Behind the dish' }],
      hints: { cold: 'The kettle stays cold here. Where do all the rays meet?', heating: 'It is getting hot. Keep it there.' },
      done: 'Tea is ready! At the focus, all the light heats one small place. Only grown-ups use a real solar cooker.',
    },
    {
      kind: 'do', phase: 'use', id: 'both-sides', ask: 'Pick up the shiny ladle. Pixi is behind you. Look for Pixi in both sides of it.', evidence: 'ladle-compared',
      goals: [
        { id: 'inside', label: 'The inside', reply: 'The inside is concave. Pixi is upside down in it!' },
        { id: 'outside', label: 'The outside', reply: 'The outside is convex. Pixi is small, and the right way up.' },
      ],
      buttons: [{ id: 'inside', label: 'Look at the inside' }, { id: 'outside', label: 'Look at the outside' }],
      hints: { show: 'Hold the round part in front of your face.', turn: 'Now twist your wrist, and the ladle turns round. Look at the other side.' },
      done: 'One ladle, two mirrors: far things look upside down in the concave side, and small and upright in the convex side.',
    },
  ],
  dewdrop: [
    {
      kind: 'do', phase: 'try', id: 'drop-near', ask: 'Hold the drop just above the ant and look through it.', evidence: 'drop-magnifies',
      goals: [{ id: 'big', label: 'The ant through the drop' }],
      buttons: [{ id: 'hold', label: 'Hold it over the ant' }],
      hints: { find: 'Hold the drop between your eye and the ant.', far: 'Bring the drop closer to the ant.' },
      done: 'The ant looks bigger, and the right way up. The drop works like a magnifying glass.',
    },
    {
      kind: 'do', phase: 'compare', id: 'drop-far', ask: 'Now lift the drop and look through it at Pixi, far away.', evidence: 'drop-flips',
      goals: [{ id: 'flipped', label: 'Pixi through the drop' }],
      buttons: [{ id: 'hold', label: 'Hold it up to Pixi' }],
      hints: { find: 'Hold the drop between your eye and Pixi.' },
      done: 'Pixi is upside down! The same drop makes near things big, and turns far things over.',
    },
    {
      kind: 'do', phase: 'compare', id: 'thin-lens', ask: 'Now pick up the glass that is thin in the middle. Look at Pixi through it.', evidence: 'thin-shrinks',
      goals: [{ id: 'small', label: 'Pixi through the thin glass' }],
      buttons: [{ id: 'hold', label: 'Hold it up to Pixi' }],
      hints: { find: 'Hold the glass between your eye and Pixi.' },
      done: 'Pixi is small and the right way up. This glass does the opposite of the drop!',
    },
    {
      kind: 'watch', phase: 'why', id: 'why-flip', ask: 'Why does the drop turn Pixi over?', evidence: 'lenses-named',
      beats: [
        'Look at the drop from the side. Light bends when it goes from air into water, and bends again when it comes out.',
        'Now look at Pixi through it. The red ray comes from the flag at the top, and the blue ray from the bottom.',
        'The drop bends both rays inwards. They cross, so red ends below and blue ends above. That is why far things look upside down.',
        'A clear thing that is thick in the middle is a convex lens. It bends side-by-side rays together. They meet at its focus.',
        'The other glass is thin in the middle. It is a concave lens. It bends rays apart, so things look smaller.',
      ],
    },
    {
      kind: 'choice', phase: 'use', id: 'choose-lens', ask: 'Grandfather wants to read tiny letters in a book. Which lens will help him?', correct: 'convex', evidence: 'lens-chosen',
      options: [
        { id: 'convex', label: 'Convex: thick in the middle', reply: 'Yes. Held close to the page, a convex lens makes the letters look bigger.' },
        { id: 'concave', label: 'Concave: thin in the middle', reply: 'Remember Pixi in the thin glass. Did things look bigger or smaller?' },
        { id: 'flat', label: 'A flat sheet of glass', reply: 'Light passes a flat sheet without gathering or spreading. The letters stay tiny.' },
      ],
    },
  ],
  rainbow: [
    {
      kind: 'do', phase: 'try', id: 'spray-side', ask: 'The sun is at your side now. Spray some water. Do you see any colours?', evidence: 'no-colour-at-side',
      goals: [{ id: 'mist', label: 'Spray some water' }],
      buttons: [{ id: 'spray', label: 'Spray' }],
      hints: { squeeze: 'Hold the bottle and squeeze the trigger.' },
      done: 'Only white mist here. No colours yet.',
    },
    {
      kind: 'do', phase: 'compare', id: 'paint-bow', ask: 'Turn until your shadow is straight in front of you. Then spray in a big arch above it.', evidence: 'bow-made',
      goals: [{ id: 'bow', label: 'Colours in the mist' }],
      buttons: [...turns('Turn left', 'Turn right'), { id: 'spray', label: 'Spray in an arch' }],
      hints: {
        turn: 'Keep turning until you see your own shadow ahead. Then the sun is behind you.',
        spray: 'Your shadow is ahead, so the sun is behind you. Now spray the air above it.',
        higher: 'White mist here. Spray higher.', lower: 'White mist here. Spray lower.',
        more: 'Colours! Keep spraying along the arch.',
      },
      done: 'You painted a rainbow! It needs the sun behind you and water drops in front.',
    },
    {
      kind: 'watch', phase: 'why', id: 'why-colours', ask: 'Where do the colours come from? Look inside one drop.', evidence: 'split-seen',
      beats: [
        'Sunlight looks white, but it is a mix of many colours. Here it goes into one drop.',
        'It bends as it enters. Each colour bends by a different amount, so the colours begin to spread.',
        'The colours bounce off the back of the drop, like a mirror.',
        'They bend again as they come out, and spread more. We drew them wider apart than they really are.',
        'Each drop sends only one of its colours to your eye. High drops send red, and lower drops send violet. Many drops make the whole bow.',
      ],
    },
    {
      kind: 'do', phase: 'use', id: 'mix-colours', ask: 'Can we put the colours back together? Hold the handle and spin the seven-colour wheel fast.', evidence: 'colours-mixed',
      goals: [{ id: 'mixed', label: 'Colours mixed' }],
      buttons: [{ id: 'spin', label: 'Spin the wheel' }],
      hints: { slow: 'Take the handle round and round, faster.' },
      done: 'The colours blur into a pale, nearly white disc. Many colours together look white, like sunlight.',
    },
  ],
  mission: [
    {
      kind: 'do', phase: 'use', id: 'lamp-far', ask: 'Lamp 1 is far from the sunbeam. Which tool can send the light to it? Hold it in the beam.', evidence: 'mission-reflect',
      goals: [{ id: 'lit', label: 'Far lamp lit' }],
      buttons: [{ id: 'flat', label: 'Use the flat mirror', short: 'Flat mirror' }, { id: 'dish', label: 'Use the concave mirror', short: 'Concave mirror' }, { id: 'drop', label: 'Use the water drop', short: 'Water drop' }],
      hints: {
        outside: 'Choose a tool and hold it in the sunbeam.', aim: 'Good, this one sends a straight beam. Now turn your wrist and aim at lamp 1.',
        dish: 'This one gathers light close by. It cannot reach a lamp far away.', drop: 'This one splits light into colours. It cannot send a bright beam far away.',
      },
      done: 'Lamp 1 is lit! A flat mirror reflects light in a new, straight line.',
    },
    {
      kind: 'do', phase: 'use', id: 'lamp-hot', ask: 'Lamp 2 is a candle. It needs heat to light. Which tool gathers light to one hot point?', evidence: 'mission-gather',
      goals: [{ id: 'lit', label: 'Candle lit' }],
      buttons: [{ id: 'flat', label: 'Use the flat mirror', short: 'Flat mirror' }, { id: 'dish', label: 'Use the concave mirror', short: 'Concave mirror' }, { id: 'drop', label: 'Use the water drop', short: 'Water drop' }],
      hints: {
        outside: 'Choose a tool and hold it in the sunbeam.', aim: 'Good, this one gathers light. Face it towards the sun, so the bright point meets the candle.',
        flat: 'This one only turns the light. It does not gather it to a hot point.', drop: 'This one splits light into colours. The candle stays cold.',
      },
      done: 'The candle is lit! A concave mirror gathers light at its focus.',
    },
    {
      kind: 'do', phase: 'use', id: 'lamp-colour', ask: 'Lamp 3 glows only when all the rainbow colours land on it. Which tool will you use?', evidence: 'mission-colours',
      goals: [{ id: 'lit', label: 'Rainbow lamp lit' }],
      buttons: [{ id: 'flat', label: 'Use the flat mirror', short: 'Flat mirror' }, { id: 'dish', label: 'Use the concave mirror', short: 'Concave mirror' }, { id: 'drop', label: 'Use the water drop', short: 'Water drop' }],
      hints: {
        outside: 'Choose a tool and hold it in the sunbeam.',
        aim: 'You split the light! Hold the drop in the middle of the beam, so the colours land on lamp 3.',
        flat: 'The light stays white. Which tool can split it?', dish: 'The light is gathered, but it stays white. Which tool can split it?',
      },
      done: 'The rainbow lamp glows! One drop splits a thin beam into all the colours of sunlight.',
    },
  ],
};

export const LIGHT_TITLES: Record<LightStage, string> = {
  flower: 'Light and Shadow',
  lake: 'Bounce Light Off the Lake',
  bend: 'See Round the Bend',
  ambulance: 'Read the Backwards Word',
  cooker: 'Boil Tea with Sunlight',
  dewdrop: 'Look Through a Water Drop',
  rainbow: 'Make a Rainbow',
  mission: 'Light Pixi\'s Lamps',
};

/** What each stop is trying to find out, what was found, and why the next stop follows. */
export const LIGHT_GUIDES: Record<LightStage, { readonly question: string; readonly found: string; readonly next: string }> = {
  flower: { question: 'How does light travel, and what makes a shadow?', found: 'Light travels in straight lines. An opaque thing blocks it and makes a shadow. A mirror reflects it.', next: 'Next: does light bounce by a rule?' },
  lake: { question: 'Is there a rule for how light bounces?', found: 'The law of reflection: the angle in equals the angle out, measured from the normal.', next: 'Next: water is a flat mirror. What does a curved one do?' },
  bend: { question: 'Which mirror shows more of the road?', found: 'A convex mirror bulges out. It makes things look smaller and shows a wide view.', next: 'Next: why is the word on an ambulance painted backwards?' },
  ambulance: { question: 'What does a mirror do to words?', found: 'In a mirror, left and right look swapped.', next: 'Next: can a mirror make tea?' },
  cooker: { question: 'How can a mirror cook food?', found: 'A concave mirror curves in. It gathers light at a point called the focus.', next: 'Next: can water bend light?' },
  dewdrop: { question: 'What does a clear drop do to light?', found: 'A convex lens is thick in the middle and bends rays together. A concave lens is thin in the middle and bends rays apart.', next: 'Next: where do a rainbow\'s colours come from?' },
  rainbow: { question: 'How do sunlight and water make a rainbow?', found: 'White sunlight is a mix of colours. Water drops split it. You see the rainbow when the sun is behind you.', next: 'Next: use everything you found out.' },
  mission: { question: 'Can you choose the right tool for each lamp?', found: 'You lit all three lamps.', next: '' },
};

const EVIDENCE_WORDS: Record<string, string> = {
  'shadows-compared': 'A clear sheet, a leaf and an umbrella make different shadows.',
  'leaf-between': 'A leaf lets only a little light pass.',
  'light-is-straight': 'Light travels in straight lines, so opaque things make shadows.',
  'flower-lit': 'A mirror reflects light in a new direction.',
  'angles-tried': 'Both angles change when the bounce moves.',
  'angles-equal': 'The angle in and the angle out are equal.',
  'path-traced': 'Angles are measured from the normal.',
  'flag-seen': 'Only one place sends the flag\'s light to Pixi.',
  'flag-seen-low': 'When Pixi is lower, the bounce is nearer Pixi.',
  'flat-tried': 'A flat mirror shows a small part of the road.',
  'curved-tried': 'A bulging mirror shows a wide part of the road.',
  'convex-named': 'A mirror that bulges out is a convex mirror.',
  'convex-why': 'Each spot of a convex mirror faces a different way.',
  'chose-wait': 'Things are nearer than they look in a convex mirror.',
  'word-seen': 'The word on an ambulance is painted backwards.',
  'word-read': 'A backwards word reads correctly in a mirror.',
  'swap-explained': 'In a mirror, left and right look swapped.',
  'board-picked': 'A sign for mirrors is painted backwards.',
  'swap-used': 'Your right hand looks like a left hand in a mirror.',
  'light-gathered': 'The dish must face the sun.',
  'focus-found': 'The rays meet in one small, hot spot.',
  'concave-named': 'A concave mirror gathers light at its focus.',
  'kettle-boiled': 'The kettle boils at the focus.',
  'ladle-compared': 'A ladle is concave inside and convex outside.',
  'drop-magnifies': 'A drop makes near things look bigger.',
  'drop-flips': 'A drop turns far things upside down.',
  'thin-shrinks': 'A glass thin in the middle makes things look smaller.',
  'lenses-named': 'A convex lens bends rays together. A concave lens bends rays apart.',
  'lens-chosen': 'A convex lens helps to read tiny letters.',
  'no-colour-at-side': 'With the sun at the side, mist is white.',
  'bow-made': 'A rainbow needs the sun behind you.',
  'split-seen': 'Drops split sunlight into colours.',
  'colours-mixed': 'Many colours together look nearly white.',
  'mission-reflect': 'You sent light to a far lamp with a flat mirror.',
  'mission-gather': 'You lit a candle with a concave mirror.',
  'mission-colours': 'You split light with a water drop.',
};

export type LightAction =
  | { type: 'choose'; option: string }
  /** The light has really done this, for long enough. `reading` is kept for My notes. */
  | { type: 'reach'; step: string; goal: string; reading?: number }
  | { type: 'hint'; hint: string | null }
  | { type: 'next-beat' }
  /** The child has been trying for a while. */
  | { type: 'offer-help' }
  | { type: 'show-me' }
  | { type: 'continue' }
  | { type: 'back' }
  | { type: 'play-again' }
  | { type: 'restart' };

export interface LightState {
  readonly stage: LightStage;
  /** Steps finished at each stop; a stop stays finished when the child comes back to it. */
  readonly progress: Readonly<Record<LightStage, number>>;
  /** Goals reached in the step in hand, in order. */
  readonly reached: readonly string[];
  /** Kept for My notes, by step and goal. */
  readonly readings: Readonly<Record<string, number>>;
  readonly answers: Readonly<Record<string, string>>;
  /** Which part of a "why" is being shown. */
  readonly beat: number;
  /** The step in hand is done, and its result stays in view until the child goes on. */
  readonly settled: boolean;
  readonly helpOffered: boolean;
  readonly misses: number;
  readonly performed: readonly string[];
  readonly evidence: readonly string[];
  /** Stops where "Show me" did a step. */
  readonly helped: readonly LightStage[];
  readonly notice: { readonly text: string; readonly tone: 'error' | 'info' | 'success' } | null;
}

export function createLightState(): LightState {
  return {
    stage: 'flower', progress: Object.fromEntries(LIGHT_STAGES.map(stage => [stage, 0])) as Record<LightStage, number>,
    reached: [], readings: {}, answers: {}, beat: 0, settled: false, helpOffered: false, misses: 0, performed: [], evidence: [], helped: [], notice: null,
  };
}

/** The step in hand, or null when this stop is finished. */
export const currentStep = (state: LightState): LightStep | null => LIGHT_STEPS[state.stage][state.progress[state.stage]] ?? null;
export const isDone = (state: LightState, stage: LightStage) => state.progress[stage] >= LIGHT_STEPS[stage].length;
export const stepDone = (state: LightState, id: string) => state.performed.includes(id);
export const lessonComplete = (state: LightState) => isDone(state, 'mission');
export const canContinue = (state: LightState) => state.stage !== 'mission' && isDone(state, state.stage);
export const canShowMe = (state: LightState) => {
  const step = currentStep(state);
  return step !== null && step.kind !== 'watch' && !state.settled && (state.helpOffered || state.misses >= 2);
};
export const isMastered = (state: LightState) => lessonComplete(state) && state.helped.length === 0;
export const evidenceWords = (state: LightState) => state.evidence.flatMap(id => EVIDENCE_WORDS[id] ?? []);

const once = <T,>(list: readonly T[], item: T | undefined): readonly T[] => (item === undefined || list.includes(item) ? list : [...list, item]);
const fresh = { reached: [], beat: 0, settled: false, helpOffered: false, misses: 0 } as const;

function finish(state: LightState, step: LightStep): LightState {
  return {
    ...state, ...fresh,
    progress: { ...state.progress, [state.stage]: state.progress[state.stage] + 1 },
    performed: once(state.performed, step.id),
    evidence: once(state.evidence, step.evidence),
    notice: null,
  };
}
/** A result stays in view until the child has looked. */
function settle(state: LightState, step: DoStep | ChoiceStep, text: string, helped: boolean): LightState {
  return {
    ...state, settled: true, helpOffered: false, misses: 0, reached: step.kind === 'do' ? step.goals.map(({ id }) => id) : [], evidence: once(state.evidence, step.evidence),
    helped: helped ? once(state.helped, state.stage) : state.helped, notice: { text, tone: 'success' },
  };
}
const goTo = (state: LightState, stage: LightStage): LightState => ({ ...state, ...fresh, stage, notice: null });
/** The stop from this step on, as if it had not been done yet. */
function again(state: LightState, from: number): LightState {
  const steps = LIGHT_STEPS[state.stage].slice(from);
  const ids = steps.map(({ id }) => id);
  return {
    ...goTo(state, state.stage),
    progress: { ...state.progress, [state.stage]: from },
    performed: state.performed.filter(id => !ids.includes(id)),
    answers: Object.fromEntries(Object.entries(state.answers).filter(([id]) => !ids.includes(id))),
    readings: Object.fromEntries(Object.entries(state.readings).filter(([key]) => !ids.includes(key.split(':')[0]!))),
    evidence: state.evidence.filter(id => !steps.some(({ evidence }) => evidence === id)),
  };
}

export function reduceLight(state: LightState, action: LightAction): LightState {
  const step = currentStep(state);
  switch (action.type) {
    case 'restart':
      return createLightState();
    case 'continue':
      return canContinue(state) ? goTo(state, LIGHT_STAGES[LIGHT_STAGES.indexOf(state.stage) + 1]!) : state;
    case 'back': {
      // Inside a stop: one step back, to do that step again. From its start or its end: the stop before.
      const [at, now] = [LIGHT_STAGES.indexOf(state.stage), state.progress[state.stage]];
      if (step && now > 0) return again(state, now - 1);
      return at > 0 ? goTo(state, LIGHT_STAGES[at - 1]!) : state;
    }
    case 'play-again': {
      return { ...again(state, 0), helped: state.helped.filter(stage => stage !== state.stage) };
    }
    case 'choose': {
      if (step?.kind !== 'choice' || state.settled) return state;
      const option = step.options.find(({ id }) => id === action.option);
      if (!option) return state;
      const answered = { ...state, answers: { ...state.answers, [step.id]: option.id } };
      if (step.correct === option.id) return settle(answered, step, option.reply, false);
      return { ...answered, misses: state.misses + 1, notice: { text: option.reply, tone: 'error' } };
    }
    case 'reach': {
      if (step?.kind !== 'do' || state.settled || step.id !== action.step || state.reached.includes(action.goal)) return state;
      const goal = step.goals.find(({ id }) => id === action.goal);
      if (!goal) return state;
      const reached = [...state.reached, goal.id];
      const readings = action.reading === undefined ? state.readings : { ...state.readings, [`${step.id}:${goal.id}`]: action.reading };
      const next = { ...state, reached, readings };
      if (step.goals.every(({ id }) => reached.includes(id))) return settle(next, step, step.done, false);
      const left = step.goals.filter(({ id }) => !reached.includes(id)).map(({ label }) => label);
      const text = goal.reply ?? `Good. Still to try: ${left.join(', ')}.`;
      return { ...next, notice: { text, tone: 'success' } };
    }
    case 'hint': {
      if (step?.kind !== 'do' || state.settled) return state;
      // Advice about a thing goes when the child takes another.
      if (action.hint === null) return state.notice?.tone === 'info' && Object.values(step.hints).includes(state.notice.text) ? { ...state, notice: null } : state;
      const text = step.hints[action.hint];
      if (!text || state.notice?.text === text) return state;
      return { ...state, notice: { text, tone: 'info' } };
    }
    case 'next-beat':
      if (step && state.settled) return finish(state, step);
      if (step?.kind !== 'watch') return state;
      return state.beat + 1 < step.beats.length ? { ...state, beat: state.beat + 1, notice: null } : finish(state, step);
    case 'offer-help':
      return step?.kind === 'do' && !state.settled && !state.helpOffered ? { ...state, helpOffered: true } : state;
    case 'show-me': {
      if (!canShowMe(state) || !step || step.kind === 'watch') return state;
      if (step.kind === 'do') return settle(state, step, step.done, true);
      const option = step.options.find(({ id }) => id === step.correct)!;
      return settle({ ...state, answers: { ...state.answers, [step.id]: option.id } }, step, option.reply, true);
    }
  }
}

/** The button that moves a result or a "why" on, or null when there is none. */
export function watchButton(state: LightState): string | null {
  const step = currentStep(state);
  if (step && state.settled) return 'Go on';
  if (step?.kind !== 'watch') return null;
  return state.beat + 1 < step.beats.length ? 'Next part' : 'Go on';
}

/** What to do or look at now. */
export function lightPrompt(state: LightState): string {
  const step = currentStep(state);
  if (step?.kind === 'watch') return step.beats[state.beat]!;
  if (step) return step.kind === 'do' && state.settled ? 'Have a good look. Then press Go on.' : step.ask;
  return LIGHT_GUIDES[state.stage].found;
}
