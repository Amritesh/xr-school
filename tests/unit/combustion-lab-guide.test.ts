import { describe, expect, it } from 'vitest';
import {
  COMBUSTION_SCENES,
  QUIZ,
  createCombustionState,
  reduceCombustion,
  showMeScript,
  type CombustionAction,
  type CombustionSceneId,
  type CombustionState,
} from '../../apps/web/lib/combustionLabLesson';
import { guideFor, STATION_NAMES } from '../../apps/web/lib/combustionLabGuide';
import { trayButtonsFor } from '../../apps/web/lib/combustionLabInput';
import { targetsFor } from '../../apps/web/lib/combustionLabScene';

const apply = (state: CombustionState, ...actions: CombustionAction[]) => actions.reduce(reduceCombustion, state);
/** Show me for the stations, and the right answers for the quiz (which has no Show me). */
const solve = (state: CombustionState): CombustionAction[] =>
  state.scene === 'quiz' ? QUIZ.map(q => ({ type: 'answer', option: q.correct })) : showMeScript(state);
function at(scene: CombustionSceneId) {
  let state = createCombustionState();
  while (state.scene !== scene) state = apply(state, ...showMeScript(state), { type: 'continue' });
  return state;
}

describe('combustion lab guide', () => {
  it('starts at station 1 of 7 with a first step and an arrow on the candle', () => {
    const guide = guideFor(createCombustionState());
    expect(guide.stations.map(s => s.status)).toEqual(['current', ...Array(6).fill('upcoming')]);
    expect(guide.stations).toHaveLength(7);
    expect(guide.stepIndex).toBe(0);
    expect(guide.steps.length).toBe(3);
    expect(guide.steps.every(step => !step.done)).toBe(true);
    expect(guide.next.kind).toBe('act');
    expect(guide.next.label).toMatch(/fuel/i);
    // The arrow points at the whole candle, never at the one right answer.
    expect(guide.arrow).toEqual(targetsFor('intro'));
  });

  it('ticks steps off and moves the step counter as the learner works', () => {
    const state = apply(createCombustionState(), { type: 'select-intro', target: 'wax' });
    const guide = guideFor(state);
    expect(guide.steps[0]!.done).toBe(true);
    expect(guide.stepIndex).toBe(1);
    expect(guide.next.label).toMatch(/oxygen/i);
  });

  it('points the arrow and the tray pulse at the same next target', () => {
    const guide = guideFor(at('triangle'));
    expect(guide.arrow).toEqual(['token-fuel']);
    expect(guide.trayLabel).toBe('Remove the fuel token');
    expect(trayButtonsFor(at('triangle')).map(b => b.label)).toContain(guide.trayLabel);
    const out = guideFor(apply(at('triangle'), { type: 'remove-token', token: 'fuel' }));
    expect(out.arrow).toEqual(['triangle-reset']);
    expect(out.trayLabel).toBe('Put the tokens back');
    expect(out.next.label).toMatch(/put the tokens back/i);
  });

  it('asks for an on-screen answer when a choice is pending', () => {
    const zones = apply(at('zones'), ...(['inner', 'middle', 'outer'] as const).map(zone => ({ type: 'inspect-zone', zone }) as CombustionAction));
    expect(guideFor(zones).next.kind).toBe('choose');
    expect(guideFor(at('safety')).next.kind).toBe('choose');
    expect(guideFor(at('safety')).arrow).toBeNull();
    expect(guideFor(at('quiz')).next.kind).toBe('choose');
  });

  it('every station names the next one when it is done', () => {
    for (const [index, scene] of COMBUSTION_SCENES.slice(0, -1).entries()) {
      const done = apply(at(scene), ...showMeScript(at(scene)));
      const guide = guideFor(done);
      expect(guide.next.kind, scene).toBe('continue');
      expect(guide.next.label).toContain(`station ${index + 2}`);
      expect(guide.next.label).toContain(STATION_NAMES[COMBUSTION_SCENES[index + 1]!]);
      expect(guide.steps.every(step => step.done), scene).toBe(true);
      expect(guide.arrow).toBeNull();
    }
  });

  it('marks earlier stations done and offers to finish after the quiz', () => {
    const quiz = at('quiz');
    expect(guideFor(quiz).stations.map(s => s.status)).toEqual([...Array(6).fill('done'), 'current']);
    const finished = apply(quiz, ...solve(quiz));
    expect(finished.quiz.complete).toBe(true);
    const guide = guideFor(finished);
    expect(guide.next.kind).toBe('finish');
    expect(guide.stations.every(s => s.status === 'done')).toBe(true);
  });

  it('every step of every station can be reached by playing the stations in order', () => {
    let state = createCombustionState();
    for (const scene of COMBUSTION_SCENES) {
      expect(state.scene).toBe(scene);
      for (const action of solve(state)) {
        const before = guideFor(state);
        state = apply(state, action);
        expect(guideFor(state).stepIndex, scene).toBeGreaterThanOrEqual(before.stepIndex);
      }
      if (scene !== 'quiz') state = apply(state, { type: 'continue' });
    }
    expect(guideFor(state).next.kind).toBe('finish');
  });
});
