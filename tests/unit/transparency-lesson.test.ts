import { describe, expect, it } from 'vitest';
import {
  ITEMS,
  QUIZ,
  SHEETS,
  TRANSPARENCY_STAGES,
  createTransparencyState,
  reduceTransparency,
  transparencyCanContinue,
  transparencyPrompt,
  type TransparencyAction,
  type TransparencyState,
} from '../../apps/web/lib/transparencyLesson';

const run = (state: TransparencyState, ...actions: TransparencyAction[]) =>
  actions.reduce(reduceTransparency, state);

const atStage = (stage: TransparencyState['stage']) => {
  let state = createTransparencyState();
  while (state.stage !== stage) state = finishStage(state);
  return state;
};

/** Completes the current stage with correct answers and moves on. */
function finishStage(state: TransparencyState): TransparencyState {
  switch (state.stage) {
    case 'predict':
      state = run(state, ...SHEETS.map(sheet => ({ type: 'predict', sheet: sheet.id, choice: 'clear' }) as const));
      break;
    case 'look':
      state = run(state, ...SHEETS.map(sheet => ({ type: 'look', sheet: sheet.id }) as const));
      break;
    case 'torch':
      state = run(state, { type: 'torch-switch', on: true },
        ...SHEETS.map(sheet => ({ type: 'torch-move', sheet: sheet.id }) as const));
      break;
    case 'name':
      state = run(state, ...SHEETS.map(sheet => ({ type: 'name', sheet: sheet.id, term: sheet.property }) as const));
      break;
    case 'sort':
      state = run(state, ...ITEMS.map(item => ({ type: 'sort', item: item.id, tray: item.property }) as const));
      break;
    case 'quiz':
      return state;
  }
  return run(state, { type: 'continue' });
}

describe('transparency lesson', () => {
  it('runs six stages in order', () => {
    expect(TRANSPARENCY_STAGES).toEqual(['predict', 'look', 'torch', 'name', 'sort', 'quiz']);
    expect(createTransparencyState().stage).toBe('predict');
  });

  it('never lets Continue skip a stage before its work is done', () => {
    for (const stage of TRANSPARENCY_STAGES.slice(0, -1)) {
      const state = atStage(stage);
      expect(transparencyCanContinue(state)).toBe(false);
      expect(reduceTransparency(state, { type: 'continue' })).toBe(state);
    }
  });

  it('records a prediction for each sheet in turn and accepts any honest guess', () => {
    let state = createTransparencyState();
    expect(transparencyPrompt(state)).toMatch(/clear sheet/i);
    state = run(state, { type: 'predict', sheet: 'clear', choice: 'hidden' });
    expect(state.predictions.clear).toBe('hidden');
    expect(transparencyPrompt(state)).toMatch(/frosted sheet/i);
    state = run(state, { type: 'predict', sheet: 'frosted', choice: 'hazy' }, { type: 'predict', sheet: 'red', choice: 'hidden' });
    expect(transparencyCanContinue(state)).toBe(true);
  });

  it('compares each look with the guess, honestly', () => {
    let state = run(createTransparencyState(),
      { type: 'predict', sheet: 'clear', choice: 'hidden' },
      { type: 'predict', sheet: 'frosted', choice: 'hazy' },
      { type: 'predict', sheet: 'red', choice: 'hidden' },
      { type: 'continue' });
    state = run(state, { type: 'look', sheet: 'clear' });
    expect(state.looked.clear).toBe(true);
    expect(state.feedback).toMatch(/clearly/i);
    expect(state.feedback).toMatch(/guessed/i);
    state = run(state, { type: 'look', sheet: 'frosted' });
    expect(state.feedback).toMatch(/hazy/i);
    expect(state.feedback).toMatch(/right/i);
  });

  describe('torch', () => {
    it('records nothing while the torch is off', () => {
      const state = run(atStage('torch'), { type: 'torch-move', sheet: 'frosted' });
      expect(state.torch.at).toBe('frosted');
      expect(state.torch.readings.frosted).toBeNull();
      expect(transparencyPrompt(state)).toMatch(/switch the torch on/i);
    });

    it('reads the meter behind whichever sheet the torch shines through', () => {
      let state = run(atStage('torch'), { type: 'torch-switch', on: true });
      expect(state.torch.on).toBe(true);
      expect(state.torch.readings[state.torch.at]).not.toBeNull();
      state = run(state, { type: 'torch-move', sheet: 'frosted' }, { type: 'torch-move', sheet: 'red' });
      expect(state.torch.readings).toEqual({ clear: 90, frosted: 45, red: 0 });
      expect(transparencyCanContinue(state)).toBe(true);
    });

    it('turns the light off again without losing what was measured', () => {
      const state = run(atStage('torch'), { type: 'torch-switch', on: true }, { type: 'torch-switch', on: false });
      expect(state.torch.on).toBe(false);
      expect(state.torch.readings.clear).toBe(90);
    });
  });

  it('keeps a wrong name with a hint and accepts the right one', () => {
    let state = run(atStage('name'), { type: 'name', sheet: 'frosted', term: 'transparent' });
    expect(state.names.frosted).toBeNull();
    expect(state.feedback).toMatch(/hint|try/i);
    state = run(state, { type: 'name', sheet: 'frosted', term: 'translucent' });
    expect(state.names.frosted).toBe('translucent');
  });

  it('sorts everyday objects into the right tray and returns a wrong one with a hint', () => {
    let state = run(atStage('sort'), { type: 'sort', item: 'frosted-mug', tray: 'opaque' });
    expect(state.sorted['frosted-mug']).toBeNull();
    expect(state.feedback).toMatch(/light/i);
    state = run(state, ...ITEMS.map(item => ({ type: 'sort', item: item.id, tray: item.property }) as const));
    expect(transparencyCanContinue(state)).toBe(true);
  });

  it('finishes only after every quiz answer is right, with a hint after a wrong one', () => {
    let state = atStage('quiz');
    const wrong = (QUIZ[0]!.correct + 1) % QUIZ[0]!.options.length;
    state = run(state, { type: 'answer', option: wrong });
    expect(state.quiz.current).toBe(0);
    expect(state.feedback).toBe(QUIZ[0]!.hint);
    for (const question of QUIZ) state = run(state, { type: 'answer', option: question.correct });
    expect(state.quiz.complete).toBe(true);
  });

  it('goes back a stage without forgetting earlier work', () => {
    const state = run(atStage('look'), { type: 'back' });
    expect(state.stage).toBe('predict');
    expect(state.predictions.clear).toBe('clear');
  });
});
