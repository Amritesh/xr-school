import { readFileSync, statSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createHands } from '../../apps/web/lib/hands/handTools';
import { focusOf, keepOut, reachOf } from '../../apps/web/lib/float/floatFocus';
import { FLOAT_STEPS, RULES, spotIdFor, type FloatState } from '../../apps/web/lib/float/floatLesson';
import { beside, overTank, SPOTS, spotYaw, TABLE, TANK, WAITING, type SpotId } from '../../apps/web/lib/float/floatPlaces';
import { BOARDS_BESIDE, createFloatScene, EYE_HEIGHT } from '../../apps/web/lib/float/floatScene';
import type { GlbAssetLoader } from '../../apps/web/lib/world-builder/glbAssets';

const offline: GlbAssetLoader = { load: () => Promise.reject(new Error('offline')), loadOrFallback: async (url, fallback, onDiagnostic) => { onDiagnostic?.(url); return fallback(); }, dispose: () => undefined };
const far = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);

describe('the village pond', () => {
  it('keeps what waits on the table, beside the tank and within reach', () => {
    for (const [name, [x, y, z]] of Object.entries(WAITING)) {
      expect(overTank(x, z), name).toBe(false);
      expect(y, name).toBeGreaterThan(TABLE);
      const [ex, , ez] = beside('table', [0, 0, 0]);
      expect(Math.hypot(x - ex, z - ez), `${name} is a step away at most`).toBeLessThan(1.3);
    }
  });
  it('has a view, a reach and boards for every place, and a place for every moment', () => {
    for (const id of Object.keys(SPOTS) as SpotId[]) {
      const { near, far: most } = reachOf(id);
      expect(near).toBeLessThan(most);
      if (id !== 'opening') expect(focusOf(id).length).toBeGreaterThanOrEqual(4);
      const { left, right, far: metres } = BOARDS_BESIDE[id];
      expect(Math.min(left, right)).toBeGreaterThanOrEqual(50);
      expect(metres).toBeLessThanOrEqual(1.4);
    }
    for (const stage of Object.keys(FLOAT_STEPS) as (keyof typeof FLOAT_STEPS)[]) FLOAT_STEPS[stage].forEach((step, i) => {
      const blank = RULES.create();
      for (let beat = 0; beat < (step.kind === 'watch' ? step.beats.length : 1); beat += 1) expect(SPOTS[spotIdFor({ ...blank, stage, beat, progress: { ...blank.progress, [stage]: i } }, true)]).toBeDefined();
    });
  });
  it('never lets the camera into the tank, the table or the ground', () => {
    for (const [x, y, z] of [[TANK.x, TABLE + 0.2, TANK.z], [0.9, TABLE - 0.1, TANK.z], [2, -1, 1], [4, -2, -9]] as const) {
      const at = { x, y, z };
      keepOut(at);
      expect(at.y).toBeGreaterThan(z < -5 ? -0.2 : 0.3);
      if (x === TANK.x) expect(at.y).toBeGreaterThan(TANK.rim);
      if (x === 0.9) expect(at.y).toBeGreaterThan(TABLE);
    }
  });
  it('stays light, and says where its pictures come from', () => {
    const folder = 'apps/web/public/models/float-or-sink';
    const sources = JSON.parse(readFileSync(`${folder}/SOURCES.json`, 'utf8')) as { file: string; license: string }[];
    let total = 0;
    for (const name of ['pond.glb', 'near.webp', 'ground.webp', 'far.webp', 'things.webp', 'things-bumps.webp']) { total += statSync(`${folder}/${name}`).size; expect(sources.find(({ file }) => file === name)?.license, name).toBeTruthy(); }
    expect(total).toBeLessThan(3_000_000);
  });
});

describe('the scene', () => {
  const play = async (reducedMotion: boolean) => {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera();
    const hands = createHands({ camera, controllers: [], reducedMotion });
    const box: { state: FloatState } = { state: RULES.create() };
    const world = await createFloatScene(scene, offline, {
      reducedMotion, hands, pictures: false, onNeedHelp: () => undefined, onDoing: () => undefined,
      onHint: hint => { box.state = RULES.reduce(box.state, { type: 'hint', hint }); },
      onReach: (step, goal) => { box.state = RULES.reduce(box.state, { type: 'reach', step, goal }); },
    });
    const seen = new Set<SpotId>();
    let spot: SpotId | null = null;
    const tick = (count: number) => {
      for (let i = 0; i < count; i += 1) {
        world.apply(box.state, true);
        const now = spotIdFor(box.state, true);
        camera.position.set(...beside(now, [0, EYE_HEIGHT, 0]) as [number, number, number]);
        camera.rotation.set(0, spotYaw(SPOTS[now]), 0);
        camera.updateMatrixWorld(true);
        if (now !== spot) { spot = now; seen.add(now); world.arrive(camera.position, false); }
        world.update(0.05, camera);
        hands.update(0.05, false);
      }
    };
    return { scene, world, box, seen, tick, hands, camera };
  };
  it.each([true, false])('plays every step with the page buttons, and cleans up (reduced motion: %s)', async reducedMotion => {
    const { scene, world, box, seen, tick } = await play(reducedMotion);
    world.apply(box.state, false);
    for (let guard = 0; guard < 200 && !RULES.complete(box.state); guard += 1) {
      tick(2);
      const step = RULES.current(box.state)!;
      if (box.state.settled || step.kind === 'watch') box.state = RULES.reduce(box.state, { type: 'next-beat' });
      else if (step.kind === 'choice') box.state = RULES.reduce(box.state, { type: 'choose', option: step.correct });
      else {
        expect(world.tools(), `${step.id}: nothing to hold before the guess`).toHaveLength(step.id === 'clay' ? world.tools().length : 0);
        if (step.id === 'clay') { tick(30); for (let i = 0; i < 3; i += 1) { world.press('press'); tick(14); } } else world.press('sink');
        tick(4);
        expect(box.state.reached).toHaveLength(1);
        expect(world.tools().map(({ id }) => id), 'then that one thing').toEqual([step.id]);
        world.press('drop');
        tick(130);
        expect(box.state.settled).toBe(true);
      }
    }
    expect(RULES.complete(box.state)).toBe(true);
    expect([...seen].sort()).toEqual((Object.keys(SPOTS) as SpotId[]).sort());
    world.dispose();
    expect(scene.children).toHaveLength(0);
  }, 20_000);

  it('drops what is let go over the water, and brings back what is let go elsewhere', async () => {
    const { world, box, tick, hands } = await play(true);
    box.state = { ...RULES.create(), stage: 'activity', progress: { intro: 4, explain: 4, activity: 1, notes: 0 }, reached: ['guess'] };
    tick(4);
    const melon = world.tools()[0]!;
    const held = Object.getOwnPropertyDescriptor(hands, 'held')!;
    const letGo = (x: number, y: number, z: number) => {
      Object.defineProperty(hands, 'held', { get: () => melon, configurable: true });
      tick(1);
      expect(world.ringShown(), 'the place to let go is marked').toBe(true);
      melon.object.position.set(x, y, z);
      Object.defineProperty(hands, 'held', held);
      tick(1);
    };
    letGo(1.3, 1.2, -1.5);
    tick(20);
    expect(box.state.notice?.tone).toBe('info');
    expect(far(melon.object.position.toArray(), WAITING.melon)).toBeLessThan(0.01);
    letGo(TANK.x + 0.1, 1.5, TANK.z);
    tick(120);
    expect([box.state.settled, world.where().melon!.calm]).toEqual([true, true]);
    world.dispose();
  });
});
