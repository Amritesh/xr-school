import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  COMBUSTION_SCENES,
  createCombustionState,
  reduceCombustion,
  showMeScript,
  type CombustionAction,
  type CombustionSceneId,
  type CombustionState,
} from '../../apps/web/lib/combustionLabLesson';
import { GRAB_TARGETS, createCombustionLabScene, targetsFor, vrYawFor } from '../../apps/web/lib/combustionLabScene';
import type { GlbAssetLoader } from '../../apps/web/lib/world-builder/glbAssets';

const fallbackOnly: GlbAssetLoader = {
  load: () => Promise.reject(new Error('offline')),
  loadOrFallback: (_url, fallback) => Promise.resolve(fallback()),
  dispose: () => undefined,
};

const apply = (state: CombustionState, ...actions: CombustionAction[]) => actions.reduce(reduceCombustion, state);
function at(scene: CombustionSceneId) {
  let state = createCombustionState();
  while (state.scene !== scene) state = apply(state, ...showMeScript(state), { type: 'continue' });
  return state;
}

async function setup(reducedMotion = false) {
  const scene = new THREE.Scene();
  const world = await createCombustionLabScene(scene, fallbackOnly, { reducedMotion, onEvent: () => undefined });
  const run = (seconds: number) => {
    for (let t = 0; t < seconds; t += 0.05) world.update(0.05);
  };
  return { scene, world, run };
}

const centre = (object: THREE.Object3D) => {
  object.updateWorldMatrix(true, true);
  return new THREE.Box3().setFromObject(object).getCenter(new THREE.Vector3());
};

describe('combustion lab scene', () => {
  it('removing any one token puts the triangle flame out, restoring relights it', async () => {
    const { world, run } = await setup();
    for (const token of ['fuel', 'oxygen', 'heat'] as const) {
      const out = apply(at('triangle'), { type: 'remove-token', token });
      world.apply(out);
      run(1);
      expect(world.flameIntensity('triangle')).toBe(0);
      expect(world.targets[`token-${token}`].position.distanceTo(world.tokenTray(token))).toBeLessThan(0.01);
      world.apply(apply(out, { type: 'restore-tokens' }));
      run(1);
      expect(world.flameIntensity('triangle')).toBe(1);
      expect(world.targets[`token-${token}`].position.distanceTo(world.tokenSlot(token))).toBeLessThan(0.01);
    }
  });

  it('labels appear only for inspected zones', async () => {
    const { world } = await setup();
    const zones = at('zones');
    world.apply(zones);
    expect(world.labelVisible('outer')).toBe(false);
    world.apply(apply(zones, { type: 'inspect-zone', zone: 'outer' }));
    expect(world.labelVisible('outer')).toBe(true);
    expect(world.labelVisible('middle')).toBe(false);
    expect(world.labelVisible('inner')).toBe(false);
  });

  it('soot never leaves the sealed display', async () => {
    const { world } = await setup();
    world.apply(at('types'));
    for (let t = 0; t < 10; t += 0.05) {
      world.update(0.05);
      for (const p of world.particlePositions()) expect(world.sootBounds().containsPoint(p)).toBe(true);
    }
    expect(world.particlePositions().length).toBeGreaterThan(0);
  });

  it('product cards hidden until revealed', async () => {
    const { world } = await setup();
    const chosen = apply(at('types'), { type: 'choose-complete', display: 'blue' });
    world.apply(chosen);
    expect(world.productsVisible()).toBe(false);
    world.apply(apply(chosen, { type: 'reveal-products' }));
    expect(world.productsVisible()).toBe(true);
  });

  it('leaving a scene stops its emitters and alarm', async () => {
    const { world, run } = await setup();
    world.apply(at('types'));
    expect(world.emitterActive('soot')).toBe(true);
    world.apply(apply(at('types'), ...showMeScript(at('types')), { type: 'continue' }));
    expect(world.emitterActive('soot')).toBe(false);
    const alarm = apply(at('safety'), { type: 'safety-choice', scenario: 0, option: 1 });
    world.apply(alarm);
    run(0.3);
    expect(world.beaconIntensity()).toBeGreaterThan(0);
    world.apply(apply(alarm, { type: 'back' }));
    run(0.3);
    expect(world.beaconIntensity()).toBe(0);
  });

  it('every target is within seated reach of its VR spot', async () => {
    const { world } = await setup();
    for (const scene of COMBUSTION_SCENES) {
      const spot = world.vrSpotFor(scene);
      for (const id of targetsFor(scene)) {
        const c = centre(world.targets[id]);
        expect(c.y, `${scene} ${id} height`).toBeGreaterThanOrEqual(0.7);
        expect(c.y, `${scene} ${id} height`).toBeLessThanOrEqual(1.5);
        const reach = GRAB_TARGETS.includes(id) ? 1.2 : 2.0;
        expect(Math.hypot(c.x - spot.x, c.z - spot.z), `${scene} ${id} reach`).toBeLessThanOrEqual(reach);
      }
    }
  });

  it('energy arrows show only for selected exhibits', async () => {
    const { world } = await setup();
    world.apply(apply(at('uses'), { type: 'select-use', use: 'cooking' }));
    expect(world.arrowVisible('cooking')).toBe(true);
    expect(world.arrowVisible('heating')).toBe(false);
  });

  it('whole lab stays inside the Quest budget', async () => {
    const { scene, world, run } = await setup();
    world.apply(at('types'));
    run(2);
    let triangles = 0;
    let drawables = 0;
    scene.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (!object.visible || !(mesh.isMesh || (object as THREE.Points).isPoints)) return;
      drawables += 1;
      const geometry = mesh.geometry;
      const index = geometry.index;
      const count = index ? index.count / 3 : (geometry.getAttribute('position')?.count ?? 0) / 3;
      triangles += count * ((object as THREE.InstancedMesh).isInstancedMesh ? (object as THREE.InstancedMesh).count : 1);
    });
    expect(triangles).toBeLessThanOrEqual(250_000);
    expect(drawables).toBeLessThanOrEqual(120);
  });

  it('disposes everything it added', async () => {
    const { scene, world } = await setup();
    world.dispose();
    expect(scene.children).toHaveLength(0);
  });

  it('faces the learner towards each station after a VR move', async () => {
    const { world } = await setup();
    for (const scene of COMBUSTION_SCENES) {
      const yaw = vrYawFor(scene);
      const forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
      const spot = world.vrSpotFor(scene);
      const ids = targetsFor(scene);
      const aim = ids.length
        ? ids.map(id => centre(world.targets[id])).reduce((a, b) => a.add(b), new THREE.Vector3()).divideScalar(ids.length)
        : world.focusFor(scene).target;
      const towards = aim.sub(spot).setY(0).normalize();
      expect(forward.dot(towards), scene).toBeGreaterThan(0.7);
    }
  });

  it('hovers a guide arrow above the next target, and hides it when there is none', async () => {
    const { world, run } = await setup();
    world.apply(at('triangle'));
    world.setGuideArrow(['token-fuel']);
    run(0.5);
    const arrow = world.guideArrow();
    expect(arrow.visible).toBe(true);
    const token = world.targets['token-fuel'];
    token.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(token);
    const c = box.getCenter(new THREE.Vector3());
    expect(Math.hypot(arrow.position.x - c.x, arrow.position.z - c.z)).toBeLessThan(0.01);
    expect(arrow.position.y).toBeGreaterThan(box.max.y);
    expect(arrow.position.y).toBeLessThan(box.max.y + 0.5);
    world.setGuideArrow(null);
    run(0.1);
    expect(world.guideArrow().visible).toBe(false);
  });
});
