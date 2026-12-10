import { describe, expect, it } from 'vitest';
import {
  ELECTRIC_SCENES,
  QUIZ,
  SAFETY_SCENARIOS,
  createElectricState,
  reduceElectric,
  showMeScript,
  stageComplete,
  stationCircuit,
  torchFault,
  torchOn,
  type ElectricAction,
  type ElectricSceneId,
  type ElectricState,
} from '../../apps/web/lib/electricLabLesson';

const run = (state: ElectricState, actions: readonly ElectricAction[]) => actions.reduce(reduceElectric, state);

/** The minimal valid actions for each stage, in the order a child would do them. */
const WALK: Record<ElectricSceneId, readonly ElectricAction[]> = {
  current: [
    { type: 'toggle-big-cell' },
    { type: 'trace', target: 'cell' }, { type: 'trace', target: 'lamp' }, { type: 'trace', target: 'return' },
    { type: 'answer-complete-path', option: 0 },
  ],
  build: [
    { type: 'place', part: 'battery' }, { type: 'place', part: 'switch' }, { type: 'place', part: 'bulb' },
    { type: 'connect', wire: 'A', end: 0, terminal: 'battery+' }, { type: 'connect', wire: 'A', end: 1, terminal: 'switchA' },
    { type: 'connect', wire: 'B', end: 0, terminal: 'switchB' }, { type: 'connect', wire: 'B', end: 1, terminal: 'bulbA' },
    { type: 'connect', wire: 'C', end: 0, terminal: 'bulbB' }, { type: 'connect', wire: 'C', end: 1, terminal: 'battery-' },
    { type: 'toggle-switch' }, { type: 'toggle-switch' },
  ],
  materials: [
    { type: 'test-sample', sample: null }, { type: 'test-sample', sample: 'copper' },
    { type: 'test-sample', sample: 'rubber' }, { type: 'test-sample', sample: 'steel' }, { type: 'test-sample', sample: 'glass' },
    ...(['copper', 'aluminium', 'steel'] as const).map(sample => ({ type: 'sort-sample', sample, tray: 'conductor' }) as const),
    ...(['plastic', 'rubber', 'wood', 'glass'] as const).map(sample => ({ type: 'sort-sample', sample, tray: 'insulator' }) as const),
  ],
  torch: [
    { type: 'press-torch' }, { type: 'inspect-part', part: 'cells' }, { type: 'fix-torch' }, { type: 'press-torch' }, { type: 'next-torch' },
    { type: 'press-torch' }, { type: 'inspect-part', part: 'strip' }, { type: 'fix-torch' }, { type: 'press-torch' }, { type: 'next-torch' },
    { type: 'press-torch' }, { type: 'inspect-part', part: 'bulb' }, { type: 'fix-torch' }, { type: 'press-torch' },
  ],
  uses: [
    ...(['lamp', 'fan', 'kettle', 'magnet'] as const).map(exhibit => ({ type: 'toggle-exhibit', exhibit }) as const),
    { type: 'match-effect', exhibit: 'lamp', effect: 'light' }, { type: 'match-effect', exhibit: 'fan', effect: 'movement' },
    { type: 'match-effect', exhibit: 'kettle', effect: 'heat' }, { type: 'match-effect', exhibit: 'magnet', effect: 'magnetic' },
  ],
  safety: SAFETY_SCENARIOS.map((s, i) => ({ type: 'safety-choice', scenario: i as 0 | 1 | 2 | 3, option: s.correct }) as const),
  quiz: QUIZ.map(q => ({ type: 'answer', option: q.correct }) as const),
};

const EVIDENCE: Record<ElectricSceneId, readonly string[]> = {
  current: ['current-observed', 'path-traced', 'complete-path-identified'],
  build: ['components-placed', 'circuit-closed-lit', 'circuit-opened-stopped'],
  materials: ['copper-tested', 'insulator-tested', 'two-more-tested', 'all-sorted-correctly'],
  torch: ['torch-cell-fixed', 'torch-contact-fixed', 'torch-bulb-fixed'],
  uses: ['all-exhibits-on', 'effects-matched'],
  safety: ['safety-choice-1', 'safety-choice-2', 'safety-choice-3', 'safety-choice-4'],
  quiz: ['quiz-complete'],
};

/** A fresh state standing at the start of `scene`, earlier stages done. */
function at(scene: ElectricSceneId): ElectricState {
  let state = createElectricState();
  for (const id of ELECTRIC_SCENES) {
    if (id === scene) return state;
    state = reduceElectric(run(state, WALK[id]), { type: 'continue' });
  }
  throw new Error(scene);
}

describe('electric lab lesson', () => {
  it('each stage advances only after its declared evidence', () => {
    let state = createElectricState();
    for (const scene of ELECTRIC_SCENES) {
      expect(state.scene).toBe(scene);
      const actions = WALK[scene];
      state = run(state, actions.slice(0, -1));
      expect(stageComplete(state), scene).toBe(false);
      expect(reduceElectric(state, { type: 'continue' }).scene, scene).toBe(scene);
      state = reduceElectric(state, actions[actions.length - 1]!);
      expect(stageComplete(state), scene).toBe(true);
      for (const id of EVIDENCE[scene]) expect(state.evidence, scene).toContain(id);
      if (scene !== 'quiz') state = reduceElectric(state, { type: 'continue' });
    }
    expect(state.evidence).toHaveLength(Object.values(EVIDENCE).flat().length);
  });

  it('continue before evidence is rejected and feedback is set', () => {
    const state = reduceElectric(createElectricState(), { type: 'continue' });
    expect(state.scene).toBe('current');
    expect(state.feedback).toBeTruthy();
  });

  it('unknown action type leaves state unchanged', () => {
    const state = at('build');
    expect(reduceElectric(state, { type: 'dance' } as unknown as ElectricAction)).toBe(state);
  });

  it('toggle-switch with an incomplete loop records no evidence', () => {
    let state = run(at('build'), WALK.build.slice(0, 5));
    state = run(state, [{ type: 'toggle-switch' }, { type: 'toggle-switch' }, { type: 'toggle-switch' }]);
    expect(state.evidence).not.toContain('circuit-closed-lit');
    expect(state.evidence).not.toContain('circuit-opened-stopped');
    expect(stationCircuit(state).status).toBe('open');
    expect(state.feedback).toBeTruthy();
  });

  it('two wrong tries set offerShowMe', () => {
    const wrongSort: ElectricAction = { type: 'sort-sample', sample: 'copper', tray: 'insulator' };
    const once = reduceElectric(at('materials'), wrongSort);
    expect(once.offerShowMe).toBe(false);
    expect(reduceElectric(once, wrongSort).offerShowMe).toBe(true);

    const wrongSafety: ElectricAction = { type: 'safety-choice', scenario: 0, option: ((SAFETY_SCENARIOS[0]!.correct + 1) % 3) as 0 | 1 | 2 };
    expect(run(at('safety'), [wrongSafety, wrongSafety]).offerShowMe).toBe(true);
    // A right move clears the offer.
    const right = reduceElectric(run(at('safety'), [wrongSafety, wrongSafety]), WALK.safety[0]!);
    expect(right.offerShowMe).toBe(false);
    expect(right.wrongTries).toBe(0);
  });

  it('showMeScript completes the current stage when replayed', () => {
    for (const scene of ELECTRIC_SCENES.filter(id => id !== 'quiz')) {
      const fresh = at(scene);
      expect(stageComplete(run(fresh, showMeScript(fresh))), scene).toBe(true);
      // Also from a half-done station.
      const half = run(fresh, WALK[scene].slice(0, Math.floor(WALK[scene].length / 2)));
      expect(stageComplete(run(half, showMeScript(half))), `${scene} half`).toBe(true);
    }
    // Build with the switch already closed and a wire on the wrong post.
    const messy = run(at('build'), [
      { type: 'place', part: 'battery' }, { type: 'place', part: 'switch' }, { type: 'toggle-switch' },
      { type: 'connect', wire: 'A', end: 0, terminal: 'battery+' }, { type: 'connect', wire: 'A', end: 1, terminal: 'battery-' },
    ]);
    expect(stageComplete(run(messy, showMeScript(messy)))).toBe(true);
  });

  it("reset-scene restores the station's start state and keeps earlier stages' evidence", () => {
    const state = reduceElectric(run(at('build'), WALK.build.slice(0, 4)), { type: 'reset-scene' });
    expect(state.build).toEqual(createElectricState().build);
    expect(state.evidence).toEqual(EVIDENCE.current);
    expect(state.scene).toBe('build');
  });

  it('a sample sorted into the wrong tray is not recorded', () => {
    const state = reduceElectric(at('materials'), { type: 'sort-sample', sample: 'glass', tray: 'conductor' });
    expect(state.materials.sorted).not.toContain('glass');
    expect(state.feedback).toBeTruthy();
  });

  it('sorting the sample that is in the tester empties the tester', () => {
    const state = run(at('materials'), [{ type: 'test-sample', sample: 'glass' }, { type: 'sort-sample', sample: 'glass', tray: 'insulator' }]);
    expect(state.materials.inSlot).toBeNull();
    expect(state.materials.sorted).toContain('glass');
  });

  it('a safety card can be opened in any order and its choices answer it', () => {
    let state = reduceElectric(at('safety'), { type: 'open-card', scenario: 2 });
    expect(state.safety.open).toBe(2);
    state = reduceElectric(state, WALK.safety[2]!);
    expect(state.evidence).toContain('safety-choice-3');
    expect(state.safety.open).toBe(0);
    expect(reduceElectric(state, { type: 'open-card', scenario: 7 as 0 }).safety.open).toBe(0);
  });

  it('finishing the quiz sets finished and freeExplore, and goto then works for any scene', () => {
    let state = run(at('quiz'), WALK.quiz);
    expect(state.finished).toBe(true);
    expect(state.freeExplore).toBe(true);
    for (const scene of ELECTRIC_SCENES) {
      state = reduceElectric(state, { type: 'goto', scene });
      expect(state.scene).toBe(scene);
    }
  });

  it('goto is rejected before finished', () => {
    const state = at('build');
    expect(reduceElectric(state, { type: 'goto', scene: 'safety' }).scene).toBe('build');
  });

  it('the build circuit follows the bench: closed and lit, then stopped', () => {
    const lit = run(at('build'), WALK.build.slice(0, -1));
    expect(stationCircuit(lit)).toMatchObject({ status: 'closed', bulbLit: true, level: 2 });
    expect(stationCircuit(reduceElectric(lit, { type: 'toggle-switch' }))).toMatchObject({ status: 'open', level: 0 });
  });
});

describe('final review fixes', () => {
  it('sorting copper before testing it does not lock the station', () => {
    const early = reduceElectric(at('materials'), { type: 'sort-sample', sample: 'copper', tray: 'conductor' });
    expect(early.materials.sorted).not.toContain('copper');
    expect(early.materials.inSlot).toBe('copper');
    const tested = run(early, [{ type: 'test-sample', sample: null }, { type: 'test-sample', sample: 'copper' }]);
    expect(tested.evidence).toContain('copper-tested');
  });

  it('Show me finishes station 2 from a half-built board with a wire already on battery +', () => {
    const half = run(at('build'), [
      { type: 'place', part: 'battery' }, { type: 'place', part: 'switch' }, { type: 'place', part: 'bulb' },
      { type: 'connect', wire: 'A', end: 0, terminal: 'bulbA' }, { type: 'connect', wire: 'A', end: 1, terminal: 'battery+' },
    ]);
    expect(stageComplete(run(half, showMeScript(half)))).toBe(true);
  });

  it('turning a lit loop into a short does not count as opening the switch', () => {
    const lit = run(at('build'), WALK.build.slice(0, -1));
    const shorted = reduceElectric(lit, { type: 'connect', wire: 'C', end: 0, terminal: 'bulbA' });
    expect(stationCircuit(shorted).status).toBe('short');
    expect(shorted.evidence).not.toContain('circuit-opened-stopped');
  });
});

describe('station 4: fix the torch', () => {
  const ROUND = WALK.torch.slice(0, 5);
  const WRONG = 'This part looks fine. Look where the beads stop.';
  // Round 1 has no beads to look at: a flat cell stops all of them.
  const WRONG_CELL = 'This part looks fine. No beads move at all: which part gives the push?';

  it('a full play-through proves all three faults', () => {
    const state = run(at('torch'), WALK.torch);
    expect(stageComplete(state)).toBe(true);
    for (const id of ['torch-cell-fixed', 'torch-contact-fixed', 'torch-bulb-fixed']) expect(state.evidence).toContain(id);
    expect(state.torch).toMatchObject({ round: 2, phase: 'lit' });
    expect(stationCircuit(state)).toMatchObject({ bulbLit: true, beadPaths: 3 });
  });

  it('each round has its own fault, in order', () => {
    let state = reduceElectric(at('torch'), { type: 'press-torch' });
    expect(torchFault(state)).toBe('cell');
    state = run(state, [...WALK.torch.slice(1, 5), { type: 'press-torch' }]);
    expect(torchFault(state)).toBe('contact');
    expect(stationCircuit(state)).toMatchObject({ bulbLit: false, beadPaths: 2 });
    state = run(state, [...WALK.torch.slice(6, 10), { type: 'press-torch' }]);
    expect(torchFault(state)).toBe('bulb');
    expect(stationCircuit(state)).toMatchObject({ bulbLit: false, beadPaths: 1 });
  });

  it('press in round 1 leaves the torch dark with no beads', () => {
    const state = reduceElectric(at('torch'), { type: 'press-torch' });
    expect(state.torch.phase).toBe('find');
    expect(torchOn(state)).toBe(true);
    expect(state.feedback).toBe('It stays dark. Which part stopped the current? Tap it.');
    expect(stationCircuit(state)).toMatchObject({ bulbLit: false, beadPaths: 0 });
  });

  it('finding the fault says what is wrong; fixing it asks for another press', () => {
    let state = run(at('torch'), ROUND.slice(0, 2));
    expect(state.torch.phase).toBe('fix');
    expect(state.feedback).toBe("Found it: the cell's gauge is empty.");
    state = reduceElectric(state, { type: 'fix-torch' });
    expect(state.torch.phase).toBe('retest');
    expect(torchOn(state)).toBe(false);
    expect(torchFault(state)).toBeNull();
    expect(state.feedback).toBe('Fixed. Press the button again.');
    state = reduceElectric(state, { type: 'press-torch' });
    expect(state.torch.phase).toBe('lit');
    expect(state.feedback).toBe('The fresh cell pushes the charge round, so the bulb lights.');
    expect(state.evidence).toContain('torch-cell-fixed');
  });

  it('a wrong part says it looks fine and counts a miss', () => {
    let state = reduceElectric(at('torch'), { type: 'press-torch' });
    state = reduceElectric(state, { type: 'inspect-part', part: 'bulb' });
    expect(state.feedback).toBe(WRONG_CELL);
    expect(state.torch.misses).toBe(1);
    expect(state.offerShowMe).toBe(false);
    state = reduceElectric(state, { type: 'inspect-part', part: 'strip' });
    expect(state.torch.misses).toBe(2);
    expect(state.offerShowMe).toBe(true);
    expect(state.torch.phase).toBe('find');
  });

  it('tapping a part while fixing says to fix it, with no miss', () => {
    const found = run(at('torch'), [{ type: 'press-torch' }, { type: 'inspect-part', part: 'cells' }]);
    for (const part of ['cells', 'bulb'] as const) {
      const state = reduceElectric(found, { type: 'inspect-part', part });
      expect(state.feedback).toBe('You found the fault. Now fix it.');
      expect(state.torch).toMatchObject({ phase: 'fix', misses: 0 });
    }
  });

  it('the button during find is a wrong part', () => {
    const state = run(at('torch'), [{ type: 'press-torch' }, { type: 'inspect-part', part: 'button' }]);
    expect(state.feedback).toBe(WRONG_CELL);
    expect(state.torch).toMatchObject({ phase: 'find', misses: 1 });
  });

  it('in a round with beads, a wrong part points at where they stop', () => {
    const state = run(at('torch'), [...ROUND, { type: 'press-torch' }, { type: 'inspect-part', part: 'bulb' }]);
    expect(state.torch).toMatchObject({ round: 1, phase: 'find' });
    expect(state.feedback).toBe(WRONG);
  });

  it('misses reset for the next round', () => {
    const state = run(at('torch'), [{ type: 'press-torch' }, { type: 'inspect-part', part: 'bulb' }, ...ROUND.slice(1)]);
    expect(state.torch).toMatchObject({ round: 1, phase: 'press', misses: 0 });
  });

  it('taps outside find and fix change nothing', () => {
    const start = at('torch');
    expect(reduceElectric(start, { type: 'inspect-part', part: 'cells' })).toBe(start);
    expect(reduceElectric(start, { type: 'fix-torch' })).toBe(start);
    expect(reduceElectric(start, { type: 'next-torch' })).toBe(start);
    const finding = reduceElectric(start, { type: 'press-torch' });
    expect(reduceElectric(finding, { type: 'fix-torch' })).toBe(finding);
    expect(reduceElectric(finding, { type: 'press-torch' })).toBe(finding);
    const lastLit = run(start, WALK.torch);
    expect(reduceElectric(lastLit, { type: 'next-torch' })).toBe(lastLit);
    expect(reduceElectric(at('build'), { type: 'press-torch' }).torch).toEqual(at('build').torch);
  });

  it('reset in round 2 goes back to round 1', () => {
    const state = run(at('torch'), [...ROUND, { type: 'press-torch' }, { type: 'inspect-part', part: 'strip' }]);
    expect(state.torch).toMatchObject({ round: 1, phase: 'fix' });
    const reset = reduceElectric(state, { type: 'reset-scene' });
    expect(reset.torch).toEqual(createElectricState().torch);
    expect(reset.evidence.some(id => id.startsWith('torch-'))).toBe(false);
  });

  it('show me finishes from every phase', () => {
    const starts: ElectricAction[][] = [
      [], [{ type: 'press-torch' }, { type: 'inspect-part', part: 'bulb' }], ROUND.slice(0, 2), ROUND.slice(0, 3), ROUND.slice(0, 4),
      ROUND, [...ROUND, ...ROUND.slice(0, 4)],
    ];
    for (const prefix of starts) {
      const state = run(at('torch'), prefix);
      expect(stageComplete(run(state, showMeScript(state))), JSON.stringify(prefix)).toBe(true);
    }
  });

  it('back and return keep the round', () => {
    const state = run(at('torch'), [...ROUND, { type: 'press-torch' }]);
    const again = run(state, [{ type: 'back' }, { type: 'continue' }]);
    expect(again.scene).toBe('torch');
    expect(again.torch).toEqual(state.torch);
  });

  it('quiz question 4 is about the torch', () => {
    expect(QUIZ[3]).toMatchObject({
      question: 'A torch does not light. What could be wrong?',
      options: ['The cell is flat or a contact is loose', 'The torch is too heavy', 'The room is too bright'],
      correct: 0,
    });
  });
});
