import { readFileSync, statSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createHands } from '../../apps/web/lib/hands/handTools';
import { STOPS } from '../../apps/web/lib/solar/launch';
import { focusOf, keepOut, reachOf } from '../../apps/web/lib/solar/solarFocus';
import { RULES, SOLAR_STEPS, spotIdFor, VISITS, type SolarState } from '../../apps/web/lib/solar/solarLesson';
import { BOARDS_BESIDE, createSolarScene, EYE_HEIGHT } from '../../apps/web/lib/solar/solarScene';
import { beside, BELT, PLANETS, placeOf, SPACE, SPOTS, spotYaw, SUN, sizeOf, WORLDS, worldAt, type SpotId } from '../../apps/web/lib/solar/solarSpace';
import { cubeNoise } from '../../apps/web/lib/solar/worlds/noise';
import type { GlbAssetLoader } from '../../apps/web/lib/world-builder/glbAssets';

const offline: GlbAssetLoader = { load: () => Promise.reject(new Error('offline')), loadOrFallback: async (url, fallback, onDiagnostic) => { onDiagnostic?.(url); return fallback(); }, dispose: () => undefined };
const sorted = (by: (id: (typeof PLANETS)[number]) => number) => [...PLANETS].sort((a, b) => by(a) - by(b));
const far = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);

describe('the model of the solar system', () => {
  it('has the planets in their real order of distance, size and year', () => {
    expect(sorted(id => SPACE[id].far)).toEqual([...PLANETS]);
    expect(sorted(id => SPACE[id].year)).toEqual([...PLANETS]);
    for (const key of ['size', 'shown'] as const) expect(sorted(id => SPACE[id][key]).slice(0, 4), key).toEqual(['mercury', 'mars', 'venus', 'earth']);
    expect(sorted(id => SPACE[id].size).slice(-2)).toEqual(['saturn', 'jupiter']);
    expect(Math.max(...PLANETS.map(id => SPACE[id].shown))).toBeLessThan(SUN.size);
    expect(BELT.from).toBeGreaterThan(SPACE.mars.far);
    expect(BELT.to).toBeLessThan(SPACE.jupiter.far);
  });
  it('spins them the right way: Venus and Uranus backwards, Uranus on its side', () => {
    expect(PLANETS.filter(id => SPACE[id].spin < 0)).toEqual(['venus', 'uranus']);
    expect(SPACE.uranus.tilt).toBeGreaterThan(90);
    expect([...PLANETS].sort((a, b) => Math.abs(SPACE[a].spin) - Math.abs(SPACE[b].spin))[0]).toBe('jupiter');
  });
  it('leaves room between the worlds even when they are shown large', () => {
    for (const a of PLANETS) for (const b of PLANETS) if (a !== b) expect(far(placeOf(a), placeOf(b)), `${a} ${b}`).toBeGreaterThan(SPACE[a].shown + SPACE[b].shown + 10);
  });
  it('stands the child outside every world, with what matters in front', () => {
    for (const id of Object.keys(SPOTS) as SpotId[]) {
      const eye = beside(id, [0, EYE_HEIGHT, 0]);
      for (const world of WORLDS) expect(far(eye, placeOf(world)), `${id} ${world}`).toBeGreaterThan(sizeOf(world) * 1.4);
      const world = worldAt(id);
      if (world) { const { near, far: most } = reachOf(id); const away = far(eye, placeOf(world)); expect(near).toBeLessThan(away); expect(most).toBeGreaterThan(away); }
      if (id !== 'opening') expect(focusOf(id).length).toBeGreaterThanOrEqual(4);
      const { left, right, far: metres } = BOARDS_BESIDE[id];
      expect(Math.min(left, right)).toBeGreaterThanOrEqual(50);
      expect(metres).toBeLessThanOrEqual(1.4);
    }
  });
  it('never lets the camera into a world', () => {
    for (const world of WORLDS) for (const off of [0, 0.5, 1]) { const [x, y, z] = placeOf(world); const at = { x: x + sizeOf(world) * off, y, z }; keepOut(at); expect(far([at.x, at.y, at.z], placeOf(world))).toBeGreaterThanOrEqual(sizeOf(world) * 1.19); }
  });
  it('makes its clouds from noise without a seam', () => {
    const [side, noise] = [32, cubeNoise(32, 4)];
    const at = (x: number, y: number, z: number) => noise[(z % side) * side * side + (y % side) * side + (x % side)]!;
    for (let i = 0; i < side; i += 3) expect(Math.abs(at(side - 1, i, 5) - at(side, i, 5))).toBeLessThan(45);
    expect(Math.max(...noise) - Math.min(...noise)).toBeGreaterThan(120);
  });
  it('keeps its pictures small, and says where they come from', () => {
    const folder = 'apps/web/public/models/solar-system';
    const sources = JSON.parse(readFileSync(`${folder}/SOURCES.json`, 'utf8')) as { file: string; license: string }[];
    let total = 0;
    for (const name of ['earth', 'earth-lights', 'masks', 'mercury', 'mars', 'sky']) { total += statSync(`${folder}/${name}.webp`).size; expect(sources.find(({ file }) => file === `${name}.webp`)?.license, name).toBeTruthy(); }
    expect(total).toBeLessThan(1_200_000);
  });
});

describe('the scene', () => {
  const play = async (reducedMotion: boolean) => {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera();
    const hands = createHands({ camera, controllers: [], reducedMotion });
    const box: { state: SolarState } = { state: RULES.create() };
    const world = await createSolarScene(scene, offline, {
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
        expect(world.tools().length, `${step.id} has something to hold`).toBe(1);
        for (const { id } of step.buttons) { const before = box.state.reached.length; world.press(id); tick(230); expect(box.state.settled || box.state.reached.length === before + 1, id).toBe(true); }
        expect(box.state.settled).toBe(true);
      }
    }
    expect(RULES.complete(box.state)).toBe(true);
    expect([...seen].sort()).toEqual((Object.keys(SPOTS) as SpotId[]).sort());
    world.dispose();
    expect(scene.children).toHaveLength(0);
  }, 20_000);

  it('counts a push only for what Earth really did, in any order, and never for a tiny pull', async () => {
    const { world, box, tick, hands } = await play(true);
    box.state = { ...RULES.create(), stage: 'activity', progress: { intro: 3, explain: 6, activity: 1, notes: 0 } };
    tick(4);
    world.press('medium');
    tick(40);
    expect(box.state.reached, 'not before it has been all the way round').toEqual([]);
    expect(world.earth().sending).toBe('medium');
    tick(190);
    expect(box.state.reached).toEqual(['medium']);
    // By hand: the handle is taken by its place on the page, pulled and let go.
    const [handle] = world.tools();
    expect(handle!.id).toBe('handle');
    const pull = (metres: number) => {
      const hand = { position: handle!.object.position.clone(), quaternion: new THREE.Quaternion() };
      handle!.taken!('near');
      handle!.fixed!.start(hand, new THREE.Ray(), 'near');
      const held = Object.getOwnPropertyDescriptor(hands, 'held')!;
      Object.defineProperty(hands, 'held', { get: () => handle, configurable: true });
      hand.position.addScaledVector(new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), spotYaw(SPOTS.orbit)), metres);
      handle!.fixed!.move(hand, new THREE.Ray(), 'near');
      tick(2);
      Object.defineProperty(hands, 'held', held);
      tick(2);
    };
    pull(0.02);
    expect(box.state.notice?.tone).toBe('info');
    expect(world.earth().sending).toBeNull();
    pull(STOPS.slow - STOPS.rest);
    expect(world.earth().sending).toBe('slow');
    tick(120);
    expect(box.state.reached).toEqual(['medium', 'slow']);
    pull(STOPS.fast - STOPS.rest);
    tick(160);
    expect(box.state.settled).toBe(true);
    world.dispose();
  });

  it('has a place for every moment, and flies to every world after the end', () => {
    for (const stage of Object.keys(SOLAR_STEPS) as (keyof typeof SOLAR_STEPS)[]) SOLAR_STEPS[stage].forEach((step, i) => {
      const blank = RULES.create();
      for (let beat = 0; beat < (step.kind === 'watch' ? step.beats.length : 1); beat += 1) expect(SPOTS[spotIdFor({ ...blank, stage, beat, progress: { ...blank.progress, [stage]: i } }, true)]).toBeDefined();
    });
    const end = { ...RULES.create(), stage: 'notes' as const, progress: { intro: 3, explain: 6, activity: 6, notes: 1 } };
    expect(spotIdFor(end, true)).toBe('all');
    expect(VISITS.map((_, i) => spotIdFor(end, true, i + 1))).toEqual([...WORLDS]);
    expect(spotIdFor(end, false)).toBe('opening');
  });
});
