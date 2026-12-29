import { describe, expect, it } from 'vitest';
import { createLightState, currentStep, LIGHT_STEPS, reduceLight, type LightAction, type LightState } from '../../apps/web/lib/lightLesson';
import { FLAG, lakeMiss, PIXI_EYE, PIXI_LOW } from '../../apps/web/lib/lightPlaces';
import { lakeReadings, PLACES } from '../../apps/web/lib/light-stops/lakeView';
import { bouncePoint } from '../../apps/web/lib/optics/rays';

const run = (state: LightState, ...actions: LightAction[]) => actions.reduce(reduceLight, state);
const reach = (step: string, goal: string, reading: number): LightAction => ({ type: 'reach', step, goal, reading });
const go = { type: 'next-beat' } as const;
// Every answer and every finished step waits for the child to go on.
const begun = (): LightState => ({ ...createLightState(), stage: 'lake' });
const tried = () => run(begun(), ...Object.entries(PLACES).map(([goal, share]) => reach('explore-float', goal, share)));

describe('the lake results board', () => {
  it('fills only with places the child has tried, always with equal angles', () => {
    expect(lakeReadings(createLightState())).toEqual([]);
    expect(lakeReadings(run(begun(), reach('explore-float', 'middle', 0.5))).map(({ angleIn }) => angleIn !== undefined)).toEqual([false, true, false]);
    const rows = lakeReadings(tried());
    expect(rows.every(({ angleIn, angleOut }) => angleIn !== undefined && angleIn === angleOut)).toBe(true);
    expect(new Set(rows.map(({ angleIn }) => angleIn)).size, 'three different angles to compare').toBe(3);
    expect(rows.map(({ result }) => result)).toEqual(['Goes over Pixi', 'Goes over Pixi', 'Goes below Pixi']);
  });

  it('then compares a high and a low Pixi', () => {
    const seeking = run(tried(), go, { type: 'choose', option: 'same' }, go, ...LIGHT_STEPS.lake.flatMap(step => (step.kind === 'watch' ? step.beats.map(() => go) : [])));
    expect(currentStep(seeking)?.id).toBe('reach-pixi');
    expect(lakeReadings(seeking).every(({ result }) => result === undefined)).toBe(true);
    const done = run(seeking, reach('reach-pixi', 'reached', bouncePoint(FLAG, PIXI_EYE)), go, reach('reach-low-pixi', 'reached', bouncePoint(FLAG, PIXI_LOW)));
    expect(lakeReadings(done).map(({ result }) => result)).toEqual(['Reaches Pixi', 'Reaches Pixi']);
  });

  it('never shows the low Pixi before the child has tried it', () => {
    const start = run({ ...createLightState(), stage: 'lake' }, ...Object.entries(PLACES).map(([goal, share]) => reach('explore-float', goal, share)), go, { type: 'choose', option: 'same' }, go);
    const reachedPixi = run(start, ...LIGHT_STEPS.lake.flatMap(step => (step.kind === 'watch' ? step.beats.map(() => go) : [])), reach('reach-pixi', 'reached', bouncePoint(FLAG, PIXI_EYE)));
    expect(lakeReadings(reachedPixi).map(({ angleIn }) => angleIn !== undefined)).toEqual([true, false]);
    // The true place is between the two rings, a little nearer to halfway.
    expect(bouncePoint(FLAG, PIXI_EYE)).toBeGreaterThan(PLACES.middle);
    expect(bouncePoint(FLAG, PIXI_EYE)).toBeLessThan(PLACES.far);
  });

  it('really sends light over or below Pixi, as the hints say', () => {
    const right = bouncePoint(FLAG, PIXI_EYE);
    expect(lakeMiss(right)).toBeCloseTo(0, 9);
    expect(lakeMiss(0.42), 'the ray followed in the reason passes over').toBeGreaterThan(0.2);
    expect(lakeMiss(right + 0.1)).toBeLessThan(-0.2);
    expect(bouncePoint(FLAG, PIXI_LOW), 'a lower eye, a nearer bounce').toBeGreaterThan(right + 0.05);
    expect(lakeMiss(right, PIXI_LOW)).toBeGreaterThan(0.2);
  });
});
