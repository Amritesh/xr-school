import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createHands } from '../../apps/web/lib/hands/handTools';
import { POLLEN_STEPS, RULES, type PollenState } from '../../apps/web/lib/pollen/pollenLesson';
import { beside, SPOTS, spotYaw, SUN, type SpotId } from '../../apps/web/lib/pollen/pollenPlaces';
import { BOARDS_BESIDE, createPollenScene, EYE_HEIGHT, spotIdFor } from '../../apps/web/lib/pollen/pollenScene';
import { lighter } from '../../apps/web/lib/pollen/stops/kinds';
import type { GlbAssetLoader } from '../../apps/web/lib/world-builder/glbAssets';

/** Every model fails to load, as on a lost connection. */
const offline: GlbAssetLoader = {
  load: () => Promise.reject(new Error('offline')),
  loadOrFallback: async (url, fallback, onDiagnostic) => { onDiagnostic?.(url); return fallback(); },
  dispose: () => undefined,
};

describe('where the child stands', () => {
  it('never faces the sun, and has room for the two boards', () => {
    for (const id of Object.keys(SPOTS) as SpotId[]) {
      const yaw = spotYaw(SPOTS[id]);
      expect(THREE.MathUtils.radToDeg(new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)).angleTo(new THREE.Vector3(SUN[0], 0, SUN[2]))), id).toBeGreaterThan(75);
      const { left, right, far } = BOARDS_BESIDE[id];
      expect(Math.min(left, right), id).toBeGreaterThanOrEqual(50);
      expect(Math.max(left, right), id).toBeLessThanOrEqual(65);
      expect(far, id).toBeLessThanOrEqual(1.4);
    }
  });
});

describe('pollination scene', () => {
  it.each([true, false])('plays every stop even when no model loads, and cleans up (reduced motion: %s)', async reducedMotion => {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera();
    const hands = createHands({ camera, controllers: [], reducedMotion });
    const problems: string[] = [];
    let state: PollenState = RULES.create();
    const world = await createPollenScene(scene, offline, {
      reducedMotion, hands, onDiagnostic: message => problems.push(message), onNeedHelp: () => undefined, onDoing: () => undefined,
      onHint: hint => { state = RULES.reduce(state, { type: 'hint', hint }); },
      onReach: (step, goal) => { state = RULES.reduce(state, { type: 'reach', step, goal }); },
    });
    expect(problems.some(text => text.endsWith('.glb'))).toBe(true);
    expect(problems.filter(text => text.includes('missing node')), 'every named model has a stand-in').toEqual([]);
    world.apply(state, false);
    const seen = new Set<SpotId>();
    let spot: SpotId | null = null;
    const tick = (count: number) => {
      for (let i = 0; i < count; i += 1) {
        world.apply(state, true);
        const now = spotIdFor(state, true);
        camera.position.set(...beside(now, [0, EYE_HEIGHT, 0]) as [number, number, number]);
        camera.rotation.set(0, spotYaw(SPOTS[now]), 0);
        camera.updateMatrixWorld(true);
        if (now !== spot) { spot = now; seen.add(now); world.arrive(camera.position as never, false); }
        hands.update(0.05, false);
        world.update(0.05, camera);
      }
    };
    for (let guard = 0; guard < 160 && !RULES.complete(state); guard += 1) {
      tick(2);
      const step = RULES.current(state)!;
      if (state.settled || step.kind === 'watch') state = RULES.reduce(state, { type: 'next-beat' });
      else if (step.kind === 'choice') state = RULES.reduce(state, { type: 'choose', option: step.correct });
      else {
        expect(world.tools().length, `${step.id} has something to hold`).toBeGreaterThan(0);
        // With the page's own buttons, as a child on a keyboard does it.
        for (let round = 0; round < 20 && !state.settled; round += 1) for (const { id } of step.buttons) { if (!state.settled) { world.press(id); tick(reducedMotion ? 60 : 110); } }
        expect(state.settled, `${step.id} is really done by its buttons`).toBe(true);
      }
    }
    expect(RULES.complete(state)).toBe(true);
    expect([...seen].sort()).toEqual((Object.keys(SPOTS) as SpotId[]).filter(id => id !== 'opening').sort());
    world.dispose();
    expect(scene.children).toHaveLength(0);
  }, 20_000);

  it('has a place for every step', () => {
    for (const stage of Object.keys(POLLEN_STEPS) as (keyof typeof POLLEN_STEPS)[]) for (let i = 0; i <= POLLEN_STEPS[stage].length; i += 1) {
      const blank = RULES.create();
      expect(SPOTS[spotIdFor({ ...blank, stage, progress: { ...blank.progress, [stage]: i } }, true)]).toBeDefined();
    }
  });
});

describe('the small flowers', () => {
  it('have far fewer corners than the giant one, and the same size', () => {
    const full = new THREE.SphereGeometry(1, 80, 60);
    const light = lighter(full, 20);
    expect(light.index!.count).toBeLessThan(full.index!.count / 2);
    expect(light.index!.count).toBeGreaterThan(300);
    light.computeBoundingBox();
    expect(light.boundingBox!.getSize(new THREE.Vector3()).x).toBeCloseTo(2, 1);
  });
});
