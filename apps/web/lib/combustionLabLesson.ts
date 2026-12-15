/**
 * Lesson state for the Combustion and Flame lab ("The Mystery of the Dancing Flame").
 * Pure reducer: the scene module and viewer only read this state and dispatch actions.
 * Scientific wording follows docs/superpowers/specs/2026-12-02-combustion-and-flame-brief.md.
 */
export const COMBUSTION_SCENES = ['intro', 'triangle', 'zones', 'types', 'uses', 'safety', 'quiz'] as const;
export type CombustionSceneId = (typeof COMBUSTION_SCENES)[number];

export type IntroTarget = 'wax' | 'air' | 'flame';
export type Token = 'fuel' | 'oxygen' | 'heat';
export type Zone = 'inner' | 'middle' | 'outer';
export type Display = 'blue' | 'yellow';
export type Use = 'cooking' | 'transport' | 'heating' | 'electricity';

export const TOKENS: readonly Token[] = ['fuel', 'oxygen', 'heat'];
export const ZONES: readonly Zone[] = ['inner', 'middle', 'outer'];
export const USES: readonly Use[] = ['cooking', 'transport', 'heating', 'electricity'];
const INTRO_ORDER: readonly IntroTarget[] = ['wax', 'air', 'flame'];

export type CombustionAction =
  | { type: 'continue' } | { type: 'back' } | { type: 'reset-scene' }
  | { type: 'select-intro'; target: IntroTarget }
  | { type: 'remove-token'; token: Token } | { type: 'restore-tokens' }
  | { type: 'inspect-zone'; zone: Zone } | { type: 'answer-zone'; question: 'hottest' | 'luminous'; zone: Zone }
  | { type: 'choose-complete'; display: Display } | { type: 'reveal-products' }
  | { type: 'select-use'; use: Use } | { type: 'match-use'; use: Use; purpose: Use }
  | { type: 'safety-choice'; scenario: number; option: number }
  | { type: 'answer'; option: number };

export const SAFETY_SCENARIOS = [
  { prompt: 'You see smoke coming from a dustbin in your classroom.',
    options: ['Try to put it out yourself', 'Move away and tell an adult', 'Keep working and ignore it'], correct: 1,
    hint: 'Do not fight a fire yourself. Move away and tell an adult straight away.' },
  { prompt: 'The fire alarm is ringing.',
    options: ['Go back for your school bag', 'Hide under your desk', 'Walk calmly to the exit with your class'], correct: 2,
    hint: 'Leave your things. Follow your teacher and the exit signs.' },
  // Scenario index 1 is "the alarm scenario" (alarm loop and beacon).
  { prompt: 'A fire is growing and there is no adult nearby.',
    options: ['Get to a safe place and call emergency services', 'Throw water on it', 'Open the windows wide'], correct: 0,
    hint: 'Your safety comes first. Get away from the fire, then call for help.' },
] as const;
export const ALARM_SCENARIO = 1;

export const QUIZ = [
  { question: 'What are the three parts of the fire triangle?',
    options: ['Fuel, oxygen and heat', 'Wood, water and smoke', 'Light, heat and ash'], correct: 0,
    hint: 'Think of the three tokens you removed.' },
  { question: 'Which candle flame zone is generally the hottest?',
    options: ['Inner dark zone', 'Middle luminous zone', 'Outer non-luminous zone'], correct: 2,
    hint: 'The outer zone gets the most oxygen.' },
  { question: 'Which zone appears bright yellow and luminous?',
    options: ['Inner zone', 'Middle zone', 'Outer zone'], correct: 1,
    hint: 'Glowing soot particles make it bright.' },
  { question: 'What can incomplete combustion produce that is dangerous?',
    options: ['Carbon monoxide', 'Oxygen', 'Pure water'], correct: 0,
    hint: 'It is poisonous and cannot be seen or smelled.' },
  { question: 'What should you do when you see an uncontrolled fire?',
    options: ['Fight it with an extinguisher', 'Move away and alert an adult', 'Take a photo first'], correct: 1,
    hint: 'Fire fighting is for trained adults.' },
] as const;

export const USE_PURPOSES: Record<Use, string> = {
  cooking: 'Cook food',
  transport: 'Move vehicles',
  heating: 'Keep rooms warm',
  electricity: 'Make electricity',
};

const ZONE_FACTS: Record<Zone, string> = {
  inner: 'The inner dark zone contains unburnt wax vapour. It is the coolest zone.',
  middle: 'The middle zone is luminous yellow. Glowing soot particles make it bright.',
  outer: 'The outer zone is non-luminous. It gets more oxygen and is generally the hottest.',
};

export interface CombustionState {
  readonly scene: CombustionSceneId;
  readonly intro: { readonly found: readonly IntroTarget[] };
  readonly triangle: { readonly removed: readonly Token[]; readonly everRemoved: readonly Token[]; readonly restoredAfterLast: boolean };
  readonly zones: { readonly inspected: readonly Zone[]; readonly hottest: boolean; readonly luminous: boolean; readonly lastZone: Zone | null };
  readonly types: { readonly chosen: boolean; readonly revealed: boolean };
  readonly uses: { readonly selected: readonly Use[]; readonly matched: readonly Use[]; readonly last: Use | null };
  readonly safety: { readonly current: number; readonly answered: readonly boolean[] };
  readonly quiz: { readonly current: number; readonly complete: boolean };
  readonly feedback: string | null;
}

const INITIAL: Omit<CombustionState, 'scene' | 'feedback'> = {
  intro: { found: [] },
  triangle: { removed: [], everRemoved: [], restoredAfterLast: false },
  zones: { inspected: [], hottest: false, luminous: false, lastZone: null },
  types: { chosen: false, revealed: false },
  uses: { selected: [], matched: [], last: null },
  safety: { current: 0, answered: [false, false, false] },
  quiz: { current: 0, complete: false },
};

export function createCombustionState(): CombustionState {
  return { scene: 'intro', ...INITIAL, feedback: null };
}

const add = <T>(list: readonly T[], item: T): readonly T[] => (list.includes(item) ? list : [...list, item]);

export function flameBurning(state: CombustionState): boolean {
  return state.triangle.removed.length === 0;
}

export function combustionCanContinue(state: CombustionState): boolean {
  switch (state.scene) {
    case 'intro':
      return INTRO_ORDER.every(t => state.intro.found.includes(t));
    case 'triangle':
      return TOKENS.every(t => state.triangle.everRemoved.includes(t)) && state.triangle.restoredAfterLast;
    case 'zones':
      return ZONES.every(z => state.zones.inspected.includes(z)) && state.zones.hottest && state.zones.luminous;
    case 'types':
      return state.types.chosen && state.types.revealed;
    case 'uses':
      return USES.every(u => state.uses.matched.includes(u));
    case 'safety':
      return state.safety.answered.every(Boolean);
    case 'quiz':
      return false;
  }
}

export function combustionPrompt(state: CombustionState): string {
  switch (state.scene) {
    case 'intro': {
      const found = state.intro.found;
      if (!found.includes('wax')) return 'Find the fuel: what is burning in the candle?';
      if (!found.includes('air')) return 'Now find where the oxygen comes from.';
      if (!found.includes('flame')) return 'Now point to the heat.';
      return 'Fuel, oxygen and heat: together they keep combustion going.';
    }
    case 'triangle': {
      const t = state.triangle;
      if (t.removed.length > 0) return 'The flame went out. Put the tokens back to relight it.';
      const left = TOKENS.filter(token => !t.everRemoved.includes(token));
      if (left.length > 0) return `Remove one token at a time. Try ${left[0]}.`;
      return 'Without fuel, oxygen or heat, the fire cannot keep burning.';
    }
    case 'zones': {
      const z = state.zones;
      if (z.lastZone) {
        if (!ZONES.every(zone => z.inspected.includes(zone))) return ZONE_FACTS[z.lastZone];
      } else return 'Select each zone of the magnified flame.';
      if (!z.hottest) return 'Which zone is generally the hottest?';
      if (!z.luminous) return 'Which zone is bright yellow and luminous?';
      return 'You found the three zones of a candle flame.';
    }
    case 'types':
      if (!state.types.chosen) return 'Which display shows more complete combustion?';
      if (!state.types.revealed) return 'Reveal what each flame produces.';
      return 'Carbon monoxide is poisonous and cannot be seen or smelled.';
    case 'uses': {
      const remaining = USES.filter(u => !state.uses.matched.includes(u));
      if (state.uses.last && !state.uses.matched.includes(state.uses.last)) return `What is ${state.uses.last} combustion used for?`;
      if (remaining.length > 0) return 'Select an exhibit to see where fuel burns.';
      return 'Combustion is useful, but it must be controlled safely.';
    }
    case 'safety': {
      if (state.safety.answered.every(Boolean)) return 'Fire fighting is a job for trained adults. Your job is to stay safe.';
      return SAFETY_SCENARIOS[state.safety.current]!.prompt;
    }
    case 'quiz':
      return state.quiz.complete ? 'Well done!' : QUIZ[state.quiz.current]!.question;
  }
}

export function showMeScript(state: CombustionState): CombustionAction[] {
  switch (state.scene) {
    case 'intro':
      return INTRO_ORDER.map(target => ({ type: 'select-intro', target }));
    case 'triangle':
      return TOKENS.flatMap(token => [{ type: 'remove-token', token }, { type: 'restore-tokens' }] as CombustionAction[]);
    case 'zones':
      return [
        ...ZONES.map(zone => ({ type: 'inspect-zone', zone }) as CombustionAction),
        { type: 'answer-zone', question: 'hottest', zone: 'outer' },
        { type: 'answer-zone', question: 'luminous', zone: 'middle' },
      ];
    case 'types':
      return [{ type: 'choose-complete', display: 'blue' }, { type: 'reveal-products' }];
    case 'uses':
      return USES.flatMap(use => [{ type: 'select-use', use }, { type: 'match-use', use, purpose: use }] as CombustionAction[]);
    case 'safety':
      return SAFETY_SCENARIOS.map((s, scenario) => ({ type: 'safety-choice', scenario, option: s.correct }));
    case 'quiz':
      return [];
  }
}

export function reduceCombustion(state: CombustionState, action: CombustionAction): CombustionState {
  const base: CombustionState = { ...state, feedback: null };
  const index = COMBUSTION_SCENES.indexOf(state.scene);
  const at = (scene: CombustionSceneId) => state.scene === scene;

  switch (action.type) {
    case 'continue': {
      const next = COMBUSTION_SCENES[index + 1];
      if (!next) return base;
      if (!combustionCanContinue(state)) return { ...state, feedback: 'Try the activity first.' };
      return { ...base, scene: next };
    }
    case 'back':
      return { ...base, scene: COMBUSTION_SCENES[Math.max(0, index - 1)]! };
    case 'reset-scene': {
      const key = state.scene;
      return { ...base, [key]: INITIAL[key] } as CombustionState;
    }

    case 'select-intro':
      return at('intro') ? { ...base, intro: { found: add(state.intro.found, action.target) } } : state;

    case 'remove-token': {
      if (!at('triangle') || state.triangle.removed.includes(action.token)) return state;
      const t = state.triangle;
      return {
        ...base,
        triangle: { removed: [...t.removed, action.token], everRemoved: add(t.everRemoved, action.token), restoredAfterLast: false },
      };
    }
    case 'restore-tokens': {
      if (!at('triangle')) return state;
      const t = state.triangle;
      return { ...base, triangle: { ...t, removed: [], restoredAfterLast: t.everRemoved.length > 0 } };
    }

    case 'inspect-zone':
      if (!at('zones')) return state;
      return { ...base, zones: { ...state.zones, inspected: add(state.zones.inspected, action.zone), lastZone: action.zone } };
    case 'answer-zone': {
      if (!at('zones')) return state;
      const right = action.question === 'hottest' ? 'outer' : 'middle';
      if (action.zone !== right) {
        return {
          ...base,
          feedback: action.question === 'hottest'
            ? 'Not quite. The hottest zone is the one that gets the most oxygen.'
            : 'Not quite. Look for the zone where glowing soot makes the flame bright yellow.',
        };
      }
      return { ...base, zones: { ...state.zones, [action.question]: true } };
    }

    case 'choose-complete':
      if (!at('types')) return state;
      if (action.display === 'yellow') {
        return {
          ...base,
          feedback: 'Look at the air holes. This burner gets less oxygen, so its combustion is less complete and it makes soot.',
        };
      }
      return {
        ...base,
        types: { ...state.types, chosen: true },
        feedback: 'Yes. Its air holes are open, so the gas gets enough oxygen for more complete combustion.',
      };
    case 'reveal-products':
      if (!at('types') || !state.types.chosen) return state;
      return { ...base, types: { ...state.types, revealed: true } };

    case 'select-use':
      if (!at('uses')) return state;
      return { ...base, uses: { ...state.uses, selected: add(state.uses.selected, action.use), last: action.use } };
    case 'match-use': {
      if (!at('uses') || !state.uses.selected.includes(action.use)) return state;
      if (action.purpose !== action.use) {
        return { ...base, feedback: `Look again at what the ${action.use} exhibit does with the energy.` };
      }
      return { ...base, uses: { ...state.uses, matched: add(state.uses.matched, action.use) } };
    }

    case 'safety-choice': {
      if (!at('safety') || action.scenario !== state.safety.current) return state;
      const scenario = SAFETY_SCENARIOS[action.scenario];
      if (!scenario) return state;
      if (action.option !== scenario.correct) return { ...base, feedback: scenario.hint };
      const answered = state.safety.answered.map((done, i) => done || i === action.scenario);
      const next = answered.findIndex(done => !done);
      return {
        ...base,
        safety: { current: next === -1 ? state.safety.current : next, answered },
        feedback: 'That is the safe choice.',
      };
    }

    case 'answer': {
      if (!at('quiz') || state.quiz.complete) return state;
      const question = QUIZ[state.quiz.current]!;
      if (action.option !== question.correct) return { ...base, feedback: question.hint };
      const current = state.quiz.current + 1;
      return { ...base, quiz: { current: Math.min(current, QUIZ.length - 1), complete: current >= QUIZ.length } };
    }
  }
}

/**
 * Narration, two lines per scene: the scene opening and its "done" line. The six scene openings are the
 * brief's text, word for word (docs/superpowers/specs/2026-12-02-combustion-and-flame-brief.md, section 3).
 */
export const COMBUSTION_NARRATIONS = [
  'Welcome to the combustion lab. This candle is burning because wax provides fuel, oxygen comes from the air, and heat helps the reaction continue. This process is called combustion.',
  'Fuel, oxygen and heat are all here. Together they keep the candle burning.',
  'A fire needs three things: fuel, oxygen and enough heat. These are the three parts of the fire triangle. Remove any one of them, and the fire cannot keep burning.',
  'Each time you took away fuel, oxygen or heat, the flame went out. Put all three back, and it burns again.',
  'A candle flame has different zones. The inner dark zone contains unburnt wax vapour. The bright middle zone contains glowing soot particles. The outer zone receives more oxygen and is generally the hottest.',
  'The inner zone is the coolest, the middle zone glows yellow with soot, and the outer zone is generally the hottest.',
  'When a fuel has enough oxygen, complete combustion can occur. When oxygen is limited, incomplete combustion may produce carbon monoxide or soot. Carbon monoxide is poisonous and cannot be seen or smelled.',
  'With enough oxygen, a fuel can burn more completely to carbon dioxide and water. With too little, it can make carbon monoxide and soot.',
  'Combustion is used in many places. It can cook food, power some engines, provide heat and help generate electricity. It is useful, but it must be controlled safely.',
  'Cooking, engines, heating and power stations all burn fuel. Each one must be controlled safely.',
  'If you see a fire, do not try to fight it. Move away, alert an adult and follow the emergency plan. Never play with matches, lighters or fire.',
  'Putting out fires and using extinguishers is a job for trained adults. Your job is to stay safe and get help.',
  "Let's check what you found out. Choose the best answer.",
  'Well done! You found the fire triangle, explored the zones of a flame, compared complete and incomplete combustion, and learned how to stay safe around fire. Remember, not every kind of combustion makes a visible flame.',
] as const;

/** The narration line for a state: the scene opening, or its done line once the scene is complete. */
export function narrationFor(state: CombustionState): string {
  const done = state.scene === 'quiz' ? state.quiz.complete : combustionCanContinue(state);
  return COMBUSTION_NARRATIONS[COMBUSTION_SCENES.indexOf(state.scene) * 2 + (done ? 1 : 0)]!;
}
