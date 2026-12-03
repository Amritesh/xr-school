import { describe, expect, it } from 'vitest';
import {
  COMBUSTION_SCENES,
  QUIZ,
  SAFETY_SCENARIOS,
  combustionCanContinue,
  combustionPrompt,
  createCombustionState,
  flameBurning,
  reduceCombustion,
  showMeScript,
  type CombustionAction,
  type CombustionSceneId,
  type CombustionState,
} from '../../apps/web/lib/combustionLabLesson';

const apply = (state: CombustionState, ...actions: CombustionAction[]) => actions.reduce(reduceCombustion, state);
const go: CombustionAction = { type: 'continue' };
/** Reaches a scene by completing every earlier one with its show-me script. */
function at(scene: CombustionSceneId): CombustionState {
  let state = createCombustionState();
  while (state.scene !== scene) {
    state = apply(state, ...showMeScript(state), go);
  }
  return state;
}
const zonesDone = (s: CombustionState) =>
  apply(s, { type: 'inspect-zone', zone: 'inner' }, { type: 'inspect-zone', zone: 'middle' },
    { type: 'inspect-zone', zone: 'outer' }, { type: 'answer-zone', question: 'hottest', zone: 'outer' },
    { type: 'answer-zone', question: 'luminous', zone: 'middle' });

describe('combustion lab lesson', () => {
  it('runs seven scenes in the brief order, ending with the quiz', () => {
    expect(COMBUSTION_SCENES).toEqual(['intro', 'triangle', 'zones', 'types', 'uses', 'safety', 'quiz']);
    expect(createCombustionState().scene).toBe('intro');
  });

  it('intro completes once fuel, oxygen and heat are all found, in any order', () => {
    let s = createCombustionState();
    expect(combustionPrompt(s)).toMatch(/fuel/i);
    s = apply(s, { type: 'select-intro', target: 'flame' }, { type: 'select-intro', target: 'wax' });
    expect(combustionCanContinue(s)).toBe(false);
    expect(combustionPrompt(s)).toMatch(/oxygen/i);
    s = apply(s, { type: 'select-intro', target: 'air' });
    expect(combustionCanContinue(s)).toBe(true);
  });

  it('continue is refused until the scene is done, and back always works', () => {
    const s = apply(createCombustionState(), go);
    expect(s.scene).toBe('intro');
    expect(s.feedback).not.toBeNull();
    expect(apply(at('triangle'), { type: 'back' }).scene).toBe('intro');
  });

  it('removing any one token puts the flame out; restoring relights it', () => {
    for (const token of ['fuel', 'oxygen', 'heat'] as const) {
      const s = apply(at('triangle'), { type: 'remove-token', token });
      expect(flameBurning(s)).toBe(false);
      expect(flameBurning(apply(s, { type: 'restore-tokens' }))).toBe(true);
    }
    expect(flameBurning(at('triangle'))).toBe(true);
  });

  it('a second removal keeps the flame out; removing an absent token changes nothing', () => {
    const one = apply(at('triangle'), { type: 'remove-token', token: 'fuel' });
    const two = apply(one, { type: 'remove-token', token: 'heat' });
    expect(flameBurning(two)).toBe(false);
    expect(apply(one, { type: 'remove-token', token: 'fuel' }).triangle).toEqual(one.triangle);
  });

  it('triangle completes after each token has been removed once and the tokens are restored', () => {
    let s = at('triangle');
    for (const token of ['fuel', 'oxygen'] as const) s = apply(s, { type: 'remove-token', token }, { type: 'restore-tokens' });
    expect(combustionCanContinue(s)).toBe(false);
    s = apply(s, { type: 'remove-token', token: 'heat' });
    expect(combustionCanContinue(s)).toBe(false);
    s = apply(s, { type: 'restore-tokens' });
    expect(combustionCanContinue(s)).toBe(true);
  });

  it('zones need all three inspected, outer as hottest and middle as luminous', () => {
    const s = at('zones');
    const inspected = apply(s, { type: 'inspect-zone', zone: 'inner' }, { type: 'inspect-zone', zone: 'middle' },
      { type: 'inspect-zone', zone: 'outer' });
    expect(combustionCanContinue(inspected)).toBe(false);
    const wrong = apply(inspected, { type: 'answer-zone', question: 'hottest', zone: 'inner' });
    expect(wrong.feedback).toMatch(/oxygen/i);
    expect(combustionCanContinue(zonesDone(s))).toBe(true);
  });

  it('types: blue is the more complete display and products reveal only after that', () => {
    const s = at('types');
    expect(apply(s, { type: 'reveal-products' }).types).toEqual(s.types);
    const done = apply(s, { type: 'choose-complete', display: 'blue' }, { type: 'reveal-products' });
    expect(combustionCanContinue(done)).toBe(true);
  });

  it('types feedback never credits colour alone', () => {
    const s = apply(at('types'), { type: 'choose-complete', display: 'blue' });
    expect(s.feedback).not.toMatch(/because it is blue|blue means/i);
    expect(s.feedback).toMatch(/oxygen|air/i);
  });

  it('uses: every exhibit selected and matched to its own purpose', () => {
    let s = at('uses');
    for (const use of ['cooking', 'transport', 'heating'] as const) {
      s = apply(s, { type: 'select-use', use }, { type: 'match-use', use, purpose: use });
    }
    expect(combustionCanContinue(s)).toBe(false);
    expect(apply(s, { type: 'match-use', use: 'electricity', purpose: 'electricity' }).uses.matched).not.toContain('electricity');
    s = apply(s, { type: 'select-use', use: 'electricity' }, { type: 'match-use', use: 'electricity', purpose: 'electricity' });
    expect(s.uses.last).toBe('electricity');
    expect(combustionCanContinue(s)).toBe(true);
  });

  it('safety: three scenarios answered safely in turn; the safe options are never fire fighting', () => {
    let s = at('safety');
    expect(s.safety.current).toBe(0);
    SAFETY_SCENARIOS.forEach((scenario, index) => {
      expect(scenario.options[scenario.correct]).not.toMatch(/put it out|throw water|extinguisher/i);
      s = apply(s, { type: 'safety-choice', scenario: index, option: scenario.correct });
    });
    expect(s.safety.answered).toEqual([true, true, true]);
    expect(combustionCanContinue(s)).toBe(true);
  });

  it('quiz asks the five brief questions and finishes after all are right', () => {
    expect(QUIZ.map(q => q.question)).toEqual([
      'What are the three parts of the fire triangle?',
      'Which candle flame zone is generally the hottest?',
      'Which zone appears bright yellow and luminous?',
      'What can incomplete combustion produce that is dangerous?',
      'What should you do when you see an uncontrolled fire?',
    ]);
    let s = at('quiz');
    for (const q of QUIZ) s = apply(s, { type: 'answer', option: q.correct });
    expect(s.quiz.complete).toBe(true);
  });

  it('wrong answers never block completion', () => {
    const twiceWrongThenRight = (s: CombustionState, wrong: CombustionAction[], right: CombustionAction[]) =>
      apply(s, ...wrong, ...wrong, ...right);
    const zones = twiceWrongThenRight(at('zones'),
      [{ type: 'answer-zone', question: 'hottest', zone: 'inner' }, { type: 'answer-zone', question: 'luminous', zone: 'outer' }], []);
    expect(combustionCanContinue(zonesDone(zones))).toBe(true);
    const types = twiceWrongThenRight(at('types'), [{ type: 'choose-complete', display: 'yellow' }],
      [{ type: 'choose-complete', display: 'blue' }, { type: 'reveal-products' }]);
    expect(combustionCanContinue(types)).toBe(true);
    let uses = at('uses');
    for (const use of ['cooking', 'transport', 'heating', 'electricity'] as const) {
      const other = use === 'cooking' ? 'heating' : 'cooking';
      uses = twiceWrongThenRight(uses, [{ type: 'select-use', use }, { type: 'match-use', use, purpose: other }],
        [{ type: 'match-use', use, purpose: use }]);
    }
    expect(combustionCanContinue(uses)).toBe(true);
    let safety = at('safety');
    SAFETY_SCENARIOS.forEach((sc, index) => {
      const wrongOption = (sc.correct + 1) % sc.options.length;
      safety = twiceWrongThenRight(safety, [{ type: 'safety-choice', scenario: index, option: wrongOption }],
        [{ type: 'safety-choice', scenario: index, option: sc.correct }]);
    });
    expect(combustionCanContinue(safety)).toBe(true);
    let quiz = at('quiz');
    for (const q of QUIZ) {
      quiz = twiceWrongThenRight(quiz, [{ type: 'answer', option: (q.correct + 1) % q.options.length }],
        [{ type: 'answer', option: q.correct }]);
    }
    expect(quiz.quiz.complete).toBe(true);
  });

  it('a wrong answer shows the hint', () => {
    const s = apply(at('quiz'), { type: 'answer', option: 1 });
    expect(s.feedback).toBe(QUIZ[0].hint);
  });

  it('show me completes every scene before the quiz', () => {
    for (const scene of COMBUSTION_SCENES.filter(id => id !== 'quiz')) {
      const s = at(scene);
      expect(combustionCanContinue(apply(s, ...showMeScript(s))), scene).toBe(true);
    }
  });

  it('reset-scene clears only the current scene', () => {
    const triangleDone = apply(at('triangle'), ...showMeScript(at('triangle')));
    const zonesStarted = apply(triangleDone, go, { type: 'inspect-zone', zone: 'outer' });
    const reset = apply(zonesStarted, { type: 'reset-scene' });
    expect(reset.zones).toEqual(createCombustionState().zones);
    expect(reset.triangle).toEqual(zonesStarted.triangle);
  });
});
