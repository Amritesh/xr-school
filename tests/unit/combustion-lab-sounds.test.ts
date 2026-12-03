import { describe, expect, it } from 'vitest';
import {
  QUIZ,
  createCombustionState,
  reduceCombustion,
  showMeScript,
  type CombustionAction,
  type CombustionSceneId,
  type CombustionState,
} from '../../apps/web/lib/combustionLabLesson';
import { ALARM_GAIN, ALARM_TONE_SECONDS, loopsFor, soundsFor } from '../../apps/web/lib/combustionLabSounds';

const apply = (state: CombustionState, ...actions: CombustionAction[]) => actions.reduce(reduceCombustion, state);
function at(scene: CombustionSceneId) {
  let state = createCombustionState();
  while (state.scene !== scene) state = apply(state, ...showMeScript(state), { type: 'continue' });
  return state;
}
const cue = (before: CombustionState, action: CombustionAction) => soundsFor(before, reduceCombustion(before, action));

describe('combustion lab sounds', () => {
  it('maps lesson changes to short cues', () => {
    const triangle = at('triangle');
    expect(cue(triangle, { type: 'remove-token', token: 'fuel' })).toEqual(['token', 'flame-off']);
    const out = apply(triangle, { type: 'remove-token', token: 'fuel' });
    expect(cue(out, { type: 'restore-tokens' })).toEqual(['token', 'flame-on']);
    const zones = at('zones');
    expect(cue(zones, { type: 'inspect-zone', zone: 'outer' })).toEqual(['magnify']);
    expect(cue(zones, { type: 'answer-zone', question: 'hottest', zone: 'outer' })).toEqual(['correct']);
    expect(cue(zones, { type: 'answer-zone', question: 'hottest', zone: 'inner' })).toEqual(['hint']);
    expect(cue(createCombustionState(), { type: 'select-intro', target: 'wax' })).toEqual(['select']);
    const types = apply(at('types'), { type: 'choose-complete', display: 'blue' });
    expect(cue(types, { type: 'reveal-products' })).toEqual(['reveal']);
    expect(cue(at('quiz'), { type: 'answer', option: QUIZ[0].correct })).toEqual(['correct']);
    const intro = apply(createCombustionState(), ...showMeScript(createCombustionState()));
    expect(cue(intro, { type: 'continue' })).toEqual(['stage']);
    expect(soundsFor(intro, intro)).toEqual([]);
  });

  it('chooses quiet loops per scene; the alarm only in its safety scenario', () => {
    expect(loopsFor(createCombustionState())).toEqual(['room', 'candle']);
    expect(loopsFor(at('triangle'))).toEqual(['room']);
    expect(loopsFor(at('zones'))).toEqual(['room', 'candle']);
    expect(loopsFor(at('types'))).toEqual(['room', 'burner']);
    expect(loopsFor(at('uses'))).toEqual(['room']);
    expect(loopsFor(apply(at('uses'), { type: 'select-use', use: 'cooking' }))).toEqual(['room', 'kitchen']);
    expect(loopsFor(apply(at('uses'), { type: 'select-use', use: 'transport' }))).toEqual(['room', 'engine']);
    expect(loopsFor(apply(at('uses'), { type: 'select-use', use: 'electricity' }))).toEqual(['room', 'power']);
    expect(loopsFor(apply(at('uses'), { type: 'select-use', use: 'heating' }))).toEqual(['room', 'burner']);
    const safety = at('safety');
    expect(loopsFor(safety)).toEqual(['room']);
    const alarm = apply(safety, { type: 'safety-choice', scenario: 0, option: 1 });
    expect(alarm.safety.current).toBe(1);
    expect(loopsFor(alarm)).toEqual(['room', 'alarm']);
    expect(loopsFor(apply(alarm, { type: 'safety-choice', scenario: 1, option: 2 }))).toEqual(['room']);
    expect(loopsFor(at('quiz'))).toEqual(['room']);
  });

  it('keeps the alarm moderate and slow', () => {
    expect(ALARM_GAIN).toBeLessThanOrEqual(0.25);
    expect(ALARM_TONE_SECONDS).toBeGreaterThanOrEqual(1);
  });
});
