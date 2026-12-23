import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { alongTrackAt, alongTrackFromRay } from '../../apps/web/lib/lightHandles';
import { railOf } from '../../apps/web/lib/light-lab/lessonView';
import { BENCHES, standAt, type BenchId } from '../../apps/web/lib/light-lab/stations';
import { createLightState, currentStep, LIGHT_STAGES, LIGHT_STEPS, reduceLight, type LightState } from '../../apps/web/lib/lightLesson';
import { createLightScene, spotFor } from '../../apps/web/lib/lightScene';
import type { GlbAssetLoader } from '../../apps/web/lib/world-builder/glbAssets';

/** Every model fails to load, as on a lost connection. */
const offline: GlbAssetLoader = {
  load: () => Promise.reject(new Error('offline')),
  loadOrFallback: async (url, fallback, onDiagnostic) => { onDiagnostic?.(url); return fallback(); },
  dispose: () => undefined,
};
const ray = (from: readonly number[], to: readonly number[]) => {
  const origin = new THREE.Vector3(...(from as [number, number, number]));
  return new THREE.Ray(origin, new THREE.Vector3(...(to as [number, number, number])).sub(origin).normalize());
};

describe('light handles', () => {
  const line = { from: [-1, 1, -2], to: [1, 1, -2] } as const;
  it('follows an aim or a hand along the line, and ignores an aim that is behind or straight along it', () => {
    expect(alongTrackFromRay(ray([0.3, 1.6, 0], [0, 1, -2]), line)).toBeCloseTo(0.5, 6);
    expect(alongTrackAt({ x: 0.5, y: 3, z: 0 }, line)).toBeCloseTo(0.75, 9);
    expect(alongTrackFromRay(ray([0, 1, 0], [0, 1, 4]), line)).toBeNull();
    expect(alongTrackFromRay(ray([-3, 1, -2], [3, 1, -2]), line)).toBeNull();
  });
});

describe('light scene', () => {
  it('puts the child in front of every bench, with every knob on the desk and within reach', () => {
    for (const id of Object.keys(BENCHES).map(Number) as BenchId[]) {
      const [x, , z] = standAt(id);
      expect(Math.abs(x)).toBeLessThan(5.7);
      expect(Math.abs(z)).toBeLessThan(4.2);
    }
    for (const step of LIGHT_STAGES.flatMap(stage => LIGHT_STEPS[stage])) if (step.kind === 'handle') for (const [x, , z] of Object.values(railOf(step.id))) {
      expect(Math.abs(x!), step.id).toBeLessThan(0.82);
      expect(Math.abs(z!), step.id).toBeLessThan(0.4);
      expect(Math.hypot(x!, z! - 0.9), step.id).toBeLessThan(1.15);
    }
  });

  it('plays the whole lesson with no models: every step draws, and every knob sits on its line', async () => {
    const problems: string[] = [];
    const scene = new THREE.Scene();
    const world = await createLightScene(scene, offline, { reducedMotion: true, onDiagnostic: message => problems.push(message) });
    expect(problems.length).toBeGreaterThan(0);
    let state: LightState = createLightState();
    expect(spotFor(state, false)).toBe('opening');
    world.apply(state, false);
    expect(world.handle()).toBeNull();
    const act = (action: Parameters<typeof reduceLight>[1]) => { state = reduceLight(state, action); world.apply(state, true); world.update(0.016, new THREE.Vector3(0, 1.5, 0)); };
    for (const stage of LIGHT_STAGES) {
      for (const step of LIGHT_STEPS[stage]) {
        world.apply(state, true);
        expect(currentStep(state)).toBe(step);
        if (step.kind === 'carry') {
          expect(world.handle(), step.id).toBeNull();
          for (const { id, belongs } of step.items) {
            const { items, spots } = world.carry()!;
            expect(items.map(item => item.id), step.id).toContain(id);
            const spot = spots.find(place => place.id === (belongs ?? step.spots[0]!.id))!;
            world.hold(id, new THREE.Vector3(...spot.middle));
            act({ type: 'put', item: id, spot: spot.id });
          }
          continue;
        }
        expect(world.carry(), step.id).toBeNull();
        if (step.kind === 'choice') { expect(world.handle(), step.id).toBeNull(); act({ type: 'choose', option: step.correct ?? step.options[0]!.id }); continue; }
        const { grip, from, to } = world.handle()!;
        expect(grip.visible, step.id).toBe(true);
        for (const value of [step.range[0], step.range[1], step.start]) {
          act({ type: 'move', value });
          scene.updateMatrixWorld(true);
          const at = grip.getWorldPosition(new THREE.Vector3());
          const share = (value - step.range[0]) / (step.range[1] - step.range[0]);
          const wanted = new THREE.Vector3(...from).lerp(new THREE.Vector3(...to), share);
          expect(at.distanceTo(wanted), `${step.id} at ${value}`).toBeLessThan(0.03);
        }
        for (const { from: low, to: high } of step.visit ?? []) act({ type: 'move', value: (Math.max(low, step.range[0]) + Math.min(high, step.range[1])) / 2 });
        if (!step.visit) act({ type: 'move', value: step.right });
        act({ type: 'let-go' });
      }
      act({ type: 'continue' });
    }
    world.dispose();
    expect(scene.children).toHaveLength(0);
  });
});
