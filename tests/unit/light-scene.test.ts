import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createHands } from '../../apps/web/lib/hands/handTools';
import { turnBetween, wheelAngleAt, wheelAngleFromRay } from '../../apps/web/lib/lightHandles';
import { createLightState, currentStep, LIGHT_STAGES, reduceLight, type LightState } from '../../apps/web/lib/lightLesson';
import { beside, SPOTS, spotYaw, SUN, type SpotId } from '../../apps/web/lib/lightPlaces';
import { BOARDS_BESIDE, createLightScene, EYE_HEIGHT, spotIdFor } from '../../apps/web/lib/lightScene';
import { createLakeReflection } from '../../apps/web/lib/optics/mirrorEffects';
import type { Vec3 } from '../../apps/web/lib/optics/rays';
import { standAt, turnOnSpot } from '../../apps/web/lib/vr/standBeside';
import type { GlbAssetLoader } from '../../apps/web/lib/world-builder/glbAssets';

const WHEEL = beside('bend', [0.02, 0.98, 0.52]);
/** Every model fails to load, as on a lost connection. */
const offline: GlbAssetLoader = {
  load: () => Promise.reject(new Error('offline')),
  loadOrFallback: async (url, fallback, onDiagnostic) => { onDiagnostic?.(url); return fallback(); },
  dispose: () => undefined,
};

describe('the wheel', () => {
  it('turns with a hand on its rim', () => {
    expect(wheelAngleAt({ x: WHEEL[0] + 0.17, y: WHEEL[1], z: WHEEL[2] }, WHEEL)).toBeCloseTo(Math.PI / 2);
    expect(wheelAngleAt({ x: WHEEL[0], y: WHEEL[1], z: WHEEL[2] }, WHEEL), 'the hub means nothing').toBeNull();
    expect(turnBetween(3, -3)).toBeCloseTo(Math.PI * 2 - 6);
  });

  it('turns once for one round of pointing, the same way from any height', () => {
    for (const height of [-0.4, -0.1, 0.3, 0.8]) {
      const hand = new THREE.Vector3(WHEEL[0], WHEEL[1] + height, WHEEL[2] + 0.5);
      const ahead = new THREE.Vector3(...WHEEL).sub(hand);
      const right = new THREE.Vector3().crossVectors(ahead, new THREE.Vector3(0, 1, 0)).normalize();
      const up = new THREE.Vector3().crossVectors(right, ahead).normalize();
      const at = (a: number) => wheelAngleFromRay(new THREE.Ray(hand, ahead.clone().addScaledVector(right, Math.sin(a) * 0.17).addScaledVector(up, -Math.cos(a) * 0.17).normalize()), WHEEL)!;
      let turned = 0;
      for (let i = 0; i < 40; i += 1) turned += turnBetween(at((i / 40) * Math.PI * 2), at(((i + 1) / 40) * Math.PI * 2));
      expect(turned, `${height}`).toBeCloseTo(Math.PI * 2, 4);
    }
    expect(wheelAngleFromRay(new THREE.Ray(new THREE.Vector3(WHEEL[0], WHEEL[1], WHEEL[2] + 0.5), new THREE.Vector3(0, 0, 1)), WHEEL), 'pointing away').toBeNull();
  });
});

describe('where the child stands', () => {
  it('is on the spot and facing the work, wherever they are in their room', () => {
    for (const [x, z, look] of [[0, 0, 0], [0.7, -0.4, 130], [-1, 0.5, -80]] as const) {
      const [rig, camera] = [new THREE.Group(), new THREE.PerspectiveCamera()];
      rig.add(camera);
      camera.position.set(x, 1.4, z);
      camera.rotation.set(-0.2, (look * Math.PI) / 180, 0, 'YXZ');
      const floor = new THREE.Vector3(3, 1.2, -5);
      standAt(rig, camera, floor, 0.6);
      const eye = camera.getWorldPosition(new THREE.Vector3());
      const way = () => { const ahead = camera.getWorldDirection(new THREE.Vector3()); return Math.atan2(-ahead.x, -ahead.z); };
      expect(eye.toArray().map(n => Number(n.toFixed(6)))).toEqual([3, 2.6, -5]);
      expect(way()).toBeCloseTo(0.6, 6);
      turnOnSpot(rig, camera, 0.5);
      expect(camera.getWorldPosition(new THREE.Vector3()).distanceTo(eye)).toBeLessThan(1e-9);
      expect(way()).toBeCloseTo(1.1, 6);
    }
  });

  it('never has them work facing the sun', () => {
    for (const id of Object.keys(SPOTS) as SpotId[]) {
      const yaw = spotYaw(SPOTS[id]);
      const ahead = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
      expect(ahead.angleTo(new THREE.Vector3(SUN[0], 0, SUN[2])) * (180 / Math.PI), id).toBeGreaterThan(id === 'word' ? 15 : 75);
      // The headset boards leave the middle to the work, and stay near enough to read.
      const { left, right, far } = BOARDS_BESIDE[id];
      expect(Math.min(left, right), id).toBeGreaterThanOrEqual(50);
      expect(Math.max(left, right), id).toBeLessThanOrEqual(65);
      expect(far, id).toBeLessThanOrEqual(1.4);
    }
  });
});

describe('light scene', () => {
  it('flips the shore in the water', () => {
    const post = new THREE.Object3D();
    post.position.set(2, 3, -5);
    const { object } = createLakeReflection([post]);
    object.updateMatrixWorld(true);
    expect(object.children[0]!.getWorldPosition(new THREE.Vector3()).toArray()).toEqual([2, -3, -5]);
  });

  it('plays every stop by real light even when no model loads, and cleans up', async () => {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera();
    const hands = createHands({ camera, controllers: [], reducedMotion: true });
    const problems: string[] = [];
    let state: LightState = createLightState();
    const world = await createLightScene(scene, offline, {
      reducedMotion: true, hands, turn: () => undefined, onDiagnostic: message => problems.push(message), onNeedHelp: () => undefined, onDoing: () => undefined,
      onHint: hint => { state = reduceLight(state, { type: 'hint', hint }); },
      onReach: (step, goal, reading) => { state = reduceLight(state, { type: 'reach', step, goal, reading }); },
    });
    expect(problems.length).toBeGreaterThan(0);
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
        if (now !== spot) { spot = now; seen.add(now); world.arrive(camera.position as unknown as THREE.Vector3 & Vec3, false); }
        world.update(0.05, camera);
      }
    };
    for (let guard = 0; guard < 140; guard += 1) {
      tick(2);
      const step = currentStep(state);
      if (!step) {
        if (state.stage === 'mission') break;
        state = reduceLight(state, { type: 'continue' });
      } else if (state.settled) state = reduceLight(state, { type: 'next-beat' });
      else if (step.kind === 'choice') state = reduceLight(state, { type: 'choose', option: step.correct ?? step.options[0]!.id });
      else if (step.kind === 'watch') state = reduceLight(state, { type: 'next-beat' });
      else {
        expect(world.tools().length, `${step.id} has something to hold`).toBeGreaterThan(0);
        // Things that need the child's own hands on them are played in the browser tests.
        if (['spray-side', 'paint-bow', 'cast-shadows', 'explore-float', 'use-flat', 'use-curved', 'both-sides'].includes(step.id)) {
          for (const { id } of step.goals) state = reduceLight(state, { type: 'reach', step: step.id, goal: id });
          continue;
        }
        world.solve();
        tick(120);
        expect(state.settled || currentStep(state)?.id !== step.id, `${step.id} is solved by the light itself`).toBe(true);
      }
    }
    expect(state.stage).toBe('mission');
    expect(currentStep(state)).toBeNull();
    expect(seen.size).toBe(LIGHT_STAGES.length + 2);
    world.dispose();
    expect(scene.children).toHaveLength(0);
  });
});
