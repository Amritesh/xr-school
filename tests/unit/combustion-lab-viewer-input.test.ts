import { describe, expect, it } from 'vitest';
import {
  QUIZ,
  SAFETY_SCENARIOS,
  USE_PURPOSES,
  combustionCanContinue,
  createCombustionState,
  reduceCombustion,
  showMeScript,
  type CombustionAction,
  type CombustionSceneId,
  type CombustionState,
} from '../../apps/web/lib/combustionLabLesson';
import { actionForTarget, choicesFor, endsGrab, hudChoicesFor, startsGrab, suggestedTarget, tokenReleaseResult, trayButtonsFor } from '../../apps/web/lib/combustionLabInput';
import { targetsFor } from '../../apps/web/lib/combustionLabScene';

const apply = (state: CombustionState, ...actions: CombustionAction[]) => actions.reduce(reduceCombustion, state);
function at(scene: CombustionSceneId) {
  let state = createCombustionState();
  while (state.scene !== scene) state = apply(state, ...showMeScript(state), { type: 'continue' });
  return state;
}

describe('combustion lab input', () => {
  it('drops a held token back into a valid place when the grab is cancelled', () => {
    expect(tokenReleaseResult(0.1, true)).toBe('slot');
    expect(tokenReleaseResult(0.1, false)).toBe('slot');
    expect(tokenReleaseResult(0.3, false)).toBe('tray');
    expect(tokenReleaseResult(0.3, true)).toBe('tray');
  });

  it('maps every scene target to the lesson action it stands for', () => {
    expect(actionForTarget('intro-wax', createCombustionState())).toEqual({ type: 'select-intro', target: 'wax' });
    const triangle = at('triangle');
    expect(actionForTarget('token-heat', triangle)).toEqual({ type: 'remove-token', token: 'heat' });
    expect(actionForTarget('triangle-reset', triangle)).toEqual({ type: 'restore-tokens' });
    expect(actionForTarget('zone-outer', at('zones'))).toEqual({ type: 'inspect-zone', zone: 'outer' });
    expect(actionForTarget('display-yellow', at('types'))).toEqual({ type: 'choose-complete', display: 'yellow' });
    expect(actionForTarget('products', at('types'))).toEqual({ type: 'reveal-products' });
    expect(actionForTarget('use-heating', at('uses'))).toEqual({ type: 'select-use', use: 'heating' });
    // Targets of other stations do nothing in the current scene.
    expect(actionForTarget('use-heating', triangle)).toBeNull();
  });

  it('only offers targets of the current scene and never the safety signs', () => {
    for (const scene of ['intro', 'triangle', 'zones', 'types', 'uses'] as const) {
      for (const id of targetsFor(scene)) expect(actionForTarget(id, at(scene)), `${scene} ${id}`).not.toBeNull();
    }
    expect(targetsFor('safety')).toEqual([]);
  });

  it('every scene can be finished with the action tray and the choices alone', () => {
    let state = createCombustionState();
    let tried = new Set<string>();
    for (let guard = 0; guard < 400 && !state.quiz.complete; guard += 1) {
      if (combustionCanContinue(state)) { state = apply(state, { type: 'continue' }); tried = new Set(); continue; }
      const choices = choicesFor(state);
      const buttons = trayButtonsFor(state).flatMap(b =>
        typeof b.action === 'string' || b.action.type === 'reset-scene' ? [] : [b.action]);
      // Prefer a choice that moves the lesson on without a hint.
      // Each action at most once per lesson state (a re-selected zone or exhibit is a change, not progress).
      const key = (action: CombustionAction) => `${JSON.stringify(action)}@${JSON.stringify({ ...state, feedback: null })}`;
      const candidates = [...choices.map(c => c.action), ...buttons].filter(action => !tried.has(key(action)));
      const changed = (s: CombustionState) => JSON.stringify({ ...s, feedback: null }) !== JSON.stringify({ ...state, feedback: null });
      const outcomes = candidates.map(action => ({ action, after: apply(state, action) }));
      const pick = outcomes.find(o => changed(o.after) && o.after.feedback === null) ?? outcomes.find(o => changed(o.after));
      expect(pick, `stuck in ${state.scene}`).toBeDefined();
      tried.add(key(pick!.action));
      state = pick!.after;
    }
    expect(state.quiz.complete).toBe(true);
  });

  it('choices follow the lesson: zone questions, display choice, purposes, safety options, quiz', () => {
    const zones = apply(at('zones'), { type: 'inspect-zone', zone: 'inner' }, { type: 'inspect-zone', zone: 'middle' },
      { type: 'inspect-zone', zone: 'outer' });
    expect(choicesFor(zones).map(c => c.action)).toContainEqual({ type: 'answer-zone', question: 'hottest', zone: 'outer' });
    expect(choicesFor(at('types')).map(c => c.label)).toEqual(['Blue flame display', 'Yellow flame display']);
    const picked = apply(at('uses'), { type: 'select-use', use: 'transport' });
    const purposes = choicesFor(picked);
    expect(purposes).toHaveLength(3);
    expect(purposes.map(c => c.label)).toContain(USE_PURPOSES.transport);
    expect(choicesFor(at('safety')).map(c => c.label)).toEqual([...SAFETY_SCENARIOS[0].options]);
    expect(choicesFor(at('quiz')).map(c => c.label)).toEqual([...QUIZ[0].options]);
    expect(choicesFor(at('quiz')).length).toBeLessThanOrEqual(3);
  });

  it('every scene but the quiz offers Reset and Show me', () => {
    for (const scene of ['intro', 'triangle', 'zones', 'types', 'uses', 'safety'] as const) {
      const labels = trayButtonsFor(at(scene)).map(b => b.label);
      expect(labels).toContain('Reset');
      expect(labels).toContain('Show me');
    }
    expect(trayButtonsFor(at('quiz')).map(b => b.label)).not.toContain('Show me');
  });

  it('VR HUD offers Show me and Reset when no answer is pending, and the answers when one is', () => {
    expect(hudChoicesFor(at('triangle')).map(c => c.label)).toEqual(['Show me', 'Reset']);
    expect(hudChoicesFor(at('safety')).map(c => c.label)).toEqual([...SAFETY_SCENARIOS[0].options]);
    expect(hudChoicesFor(at('types')).map(c => c.label)).toEqual(['Blue flame display', 'Yellow flame display', 'Show me']);
    const wrongSafety = apply(at('safety'), { type: 'safety-choice', scenario: 0, option: 0 });
    expect(hudChoicesFor(wrongSafety).map(c => c.label)).toEqual([...SAFETY_SCENARIOS[0].options.slice(0, 2), 'Show me']);
    const wrongQuiz = apply(at('quiz'), { type: 'answer', option: 1 });
    expect(hudChoicesFor(wrongQuiz).map(c => c.label)).toEqual([...QUIZ[0].options]);
    expect(hudChoicesFor(at('quiz')).map(c => c.label)).toEqual([...QUIZ[0].options]);
    const done = apply(at('triangle'), ...showMeScript(at('triangle')));
    expect(hudChoicesFor(done)).toEqual([]);
  });

  it('the suggested-target pulse never gives away an answer', () => {
    expect(suggestedTarget(at('types'))).toBeUndefined();
    expect(suggestedTarget(apply(at('types'), { type: 'choose-complete', display: 'blue' }))).toBe('products');
    expect(suggestedTarget(createCombustionState())).toBeUndefined();
    expect(suggestedTarget(at('zones'))).toBe('zone-inner');
    const triangleDone = apply(at('triangle'), ...showMeScript(at('triangle')));
    expect(suggestedTarget(triangleDone)).toBeUndefined();
    expect(suggestedTarget(apply(at('triangle'), { type: 'remove-token', token: 'fuel' }))).toBe('triangle-reset');
  });

  it('one hand at a time: a second squeeze is ignored and only the holding hand lets go', () => {
    const left = {};
    const right = {};
    expect(startsGrab(null)).toBe(true);
    expect(startsGrab(left)).toBe(false);
    expect(endsGrab(left, right)).toBe(false);
    expect(endsGrab(left, left)).toBe(true);
    expect(endsGrab(null, left)).toBe(false);
  });
});
