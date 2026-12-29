import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  createRainwaterState,
  reduceRainwater,
  type RainwaterAction,
  type RainwaterState,
} from '../../apps/web/lib/rainwaterLesson';
import { createRainwaterScene } from '../../apps/web/lib/rainwaterScene';
import { clearBlock, createStorm, routeStorm, stepStorm } from '../../apps/web/lib/rainwaterStorm';
import type { GlbAssetLoader } from '../../apps/web/lib/world-builder/glbAssets';

const fallbackOnly: GlbAssetLoader = {
  load: () => Promise.reject(new Error('offline')),
  loadOrFallback: (_url, fallback) => Promise.resolve(fallback()),
  dispose: () => undefined,
};
const go: RainwaterAction = { type: 'continue' };
const apply = (state: RainwaterState, ...actions: RainwaterAction[]) =>
  actions.reduce(reduceRainwater, state);
const put = (piece: string, socket: string): RainwaterAction[] => [
  { type: 'assembly', action: { kind: 'pick', pieceId: piece } },
  { type: 'assembly', action: { kind: 'place', socketId: socket } },
];

const atDrought = () => apply(createRainwaterState(), { type: 'observe' }, go);
const atRooftop = () => apply(atDrought(), { type: 'choose', option: 'collect' }, go);
const rooftopDone = () =>
  apply(
    atRooftop(),
    ...put('gutter-1', 'gutter-socket-1'),
    ...put('gutter-2', 'gutter-socket-2'),
    ...put('gutter-3', 'gutter-socket-3'),
    ...put('gutter-4', 'gutter-socket-4'),
  );
const filterDone = () =>
  apply(
    rooftopDone(),
    go,
    { type: 'open-first-flush' },
    ...put('charcoal', 'filter-bottom'),
    ...put('sand', 'filter-middle'),
    ...put('stones', 'filter-top'),
  );
const atSchool = () => apply(filterDone(), go);
const schoolDone = () =>
  apply(
    atSchool(),
    ...put('school-gutter', 'school-gutter-socket'),
    ...put('school-pipe', 'school-pipe-socket'),
    ...put('school-tank', 'school-tank-socket'),
  );
const atRecharge = () => apply(schoolDone(), go);
const rechargeDone = () =>
  apply(
    atRecharge(),
    ...put('large-stones', 'pit-bottom'),
    ...put('small-stones', 'pit-middle'),
    ...put('pit-sand', 'pit-top'),
  );
const atStorm = () => apply(rechargeDone(), go);
const atSummer = (routed = 3500) =>
  apply(atStorm(), { type: 'storm-finished', routedLitres: routed }, go);

async function setup(reducedMotion = false) {
  const scene = new THREE.Scene();
  const world = await createRainwaterScene(scene, fallbackOnly, { reducedMotion });
  return { scene, world };
}

describe('rainwater world stages', () => {
  it('empties the dirty tank before clean water fills it', async () => {
    const { world } = await setup();
    world.apply(rooftopDone());
    world.update(10);
    const dirtyLevel = world.tankFill();
    expect(dirtyLevel).toBeGreaterThan(0);
    world.apply(filterDone());
    world.update(0.05);
    // Still the same dirty water, draining: it never turns clear in the tank.
    expect(world.tankClarity()).toBeLessThan(0.3);
    expect(world.tankFill()).toBeLessThan(dirtyLevel);
    world.update(20);
    expect(world.tankClarity()).toBe(1);
    expect(world.tankFill()).toBeGreaterThan(0);
  });

  it('shows school pieces only on the school stage', async () => {
    const { world } = await setup();
    world.apply(filterDone());
    expect(world.pieceTargets.get('school-gutter')!.visible).toBe(false);
    world.apply(atSchool());
    expect(world.pieceTargets.get('school-gutter')!.visible).toBe(true);
    expect(world.socketTargets.get('school-tank-socket')!.visible).toBe(true);
  });

  it('fills the school tank at least twice as fast as the house tank', async () => {
    const { world } = await setup();
    world.apply(atRooftop());
    world.apply(rooftopDone());
    world.update(1);
    const houseRate = world.tankFill();
    world.apply(schoolDone());
    world.update(1);
    expect(houseRate).toBeGreaterThan(0);
    expect(world.schoolTankFill()).toBeGreaterThanOrEqual(houseRate * 2);
  });

  it('raises groundwater only when the pit order is right', async () => {
    const { world } = await setup();
    world.apply(
      apply(
        atRecharge(),
        ...put('pit-sand', 'pit-bottom'),
        ...put('small-stones', 'pit-middle'),
        ...put('large-stones', 'pit-top'),
      ),
    );
    world.update(10);
    const low = world.groundwaterLevel();
    world.apply(rechargeDone());
    world.update(10);
    expect(world.groundwaterLevel()).toBeGreaterThan(low);
  });

  it('frames each work stage with its own camera', async () => {
    const { world } = await setup();
    const school = world.focusFor('school');
    const recharge = world.focusFor('recharge');
    expect(school.target.x).toBeLessThan(0);
    expect(recharge.target.x).toBeGreaterThan(0);
    expect(world.focusFor('storm').position.y).toBeGreaterThan(school.position.y);
  });

  it('shows valves only while a storm is playing, and leaves only when blocked', async () => {
    const { world } = await setup();
    world.apply(atStorm());
    world.applyStorm(null);
    expect(world.stormTargets.get('valve-pond')!.visible).toBe(false);
    let storm = createStorm({ seed: 2 });
    world.applyStorm(storm);
    expect(world.stormTargets.get('valve-pond')!.visible).toBe(true);
    expect(world.stormTargets.get('leaf-block')!.visible).toBe(false);
    while (!storm.blocked) storm = stepStorm(storm, 0.05);
    world.applyStorm(storm);
    expect(world.stormTargets.get('leaf-block')!.visible).toBe(true);
  });

  it('runs water only down the routed channel', async () => {
    const { world } = await setup();
    world.apply(atStorm());
    const storm = routeStorm(createStorm({ seed: 2 }), 'pond');
    world.applyStorm(stepStorm(storm, 0.05));
    expect(world.flowingChannel()).toBe('pond');
  });

  it('pours into a store in the storm only while its valve is open and it has room', async () => {
    const { world } = await setup();
    world.apply(atStorm());
    expect(world.pouringInto()).toEqual([]);
    let storm = routeStorm(createStorm({ seed: 2 }), 'schoolTank');
    world.applyStorm(stepStorm(storm, 0.05));
    expect(world.pouringInto()).toEqual(['schoolTank']);
    world.applyStorm(stepStorm(routeStorm(storm, 'pond'), 0.05));
    expect(world.pouringInto()).toEqual([]);
    // A full house tank takes no more water, so nothing pours into it.
    storm = routeStorm(createStorm({ seed: 2 }), 'houseTank');
    for (let i = 0; i < 400 && storm.levels.houseTank < 800; i += 1) storm = clearBlock(stepStorm(storm, 0.1));
    world.applyStorm(storm);
    expect(world.pouringInto()).toEqual([]);
    // Away from the storm, every built system pours while it rains.
    world.apply(atRecharge());
    expect(world.pouringInto().sort()).toEqual(['houseTank', 'schoolTank']);
  });

  it('floods the road as water is lost', async () => {
    const { world } = await setup();
    world.apply(atStorm());
    let storm = createStorm({ seed: 2 });
    for (let i = 0; i < 700; i += 1) storm = stepStorm(storm, 0.1);
    world.applyStorm(storm);
    expect(storm.flooded).toBeGreaterThan(0);
    expect(world.floodLevel()).toBeGreaterThan(0);
  });

  it('counts the lost rain up to 10,000 after the raindrop is followed', async () => {
    const { world } = await setup();
    world.apply(createRainwaterState());
    world.update(1);
    expect(world.lostLitres()).toBe(0);
    world.apply(reduceRainwater(createRainwaterState(), { type: 'observe' }));
    world.update(100);
    expect(world.lostLitres()).toBe(10_000);
  });

  it('dries the village in the drought and restores it in summer', async () => {
    const { world } = await setup();
    world.apply(atDrought());
    world.update(100);
    const droughtPond = world.pondLevel();
    const droughtCrops = world.cropHealth();
    expect(droughtPond).toBeLessThan(0.2);
    expect(droughtCrops).toBeLessThan(0.4);
    world.apply(
      apply(
        atSummer(),
        { type: 'allocate', target: 'garden' },
        { type: 'allocate', target: 'garden' },
        { type: 'allocate', target: 'garden' },
        { type: 'allocate', target: 'garden' },
        { type: 'allocate', target: 'garden' },
      ),
    );
    world.update(100);
    expect(world.pondLevel()).toBeGreaterThan(droughtPond);
    expect(world.cropHealth()).toBeGreaterThan(0.9);
  });

  it('fills the trough and bucket from summer allocations', async () => {
    const { world } = await setup();
    world.apply(atSummer());
    world.update(100);
    expect(world.troughFill()).toBe(0);
    world.apply(apply(atSummer(), { type: 'allocate', target: 'animals' }));
    world.update(100);
    expect(world.troughFill()).toBeCloseTo(0.25, 2);
    world.apply(apply(atSummer(), { type: 'allocate', target: 'cleaning' }));
    world.update(100);
    expect(world.bucketFill()).toBeCloseTo(1 / 3, 2);
  });

  it('makes Pixi careful at the drought and happy when water is earned', async () => {
    const { world } = await setup();
    world.apply(atDrought());
    expect(world.pixiFace()).toBe('careful');
    world.apply(atRooftop());
    world.apply(rooftopDone());
    expect(world.pixiFace()).toBe('happy');
  });

  it('has Pixi as the only character: no Droppy in the village', async () => {
    const { scene } = await setup();
    expect(scene.getObjectByName('droppy')).toBeUndefined();
  });

  it('has Pixi host every stage, moving to that stage\'s spot', async () => {
    const { world } = await setup();
    const worldOf = (object: THREE.Object3D) => object.getWorldPosition(new THREE.Vector3());
    world.apply(createRainwaterState());
    expect(worldOf(world.pixi).distanceTo(worldOf(world.pixiSpot('rainy-day')))).toBeLessThan(1e-6);
    world.apply(atRooftop());
    world.update(5, new THREE.Vector3(0, 2, 10));
    expect(worldOf(world.pixi).distanceTo(worldOf(world.pixiSpot('rooftop')))).toBeLessThan(1e-6);
    expect(world.pixi.visible).toBe(true);
  });

  describe('second learner-test round', () => {
    const boxOf = (object: THREE.Object3D) => {
      object.updateWorldMatrix(true, true);
      return new THREE.Box3().setFromObject(object);
    };

    it('keeps the house tank out of sight until the rooftop step', async () => {
      const { scene, world } = await setup();
      const grate = () => scene.getObjectByName('drain-grate')!.visible;
      world.apply(createRainwaterState());
      expect(world.houseTankVisible()).toBe(false);
      expect(grate()).toBe(true);
      world.apply(atDrought());
      expect(world.houseTankVisible()).toBe(false);
      expect(grate()).toBe(false);
      world.apply(atRooftop());
      expect(world.houseTankVisible()).toBe(true);
    });

    it('takes the followed raindrop round the doormat and down the drain grate', async () => {
      const { scene, world } = await setup();
      const mat = new THREE.Vector2(0, 3.5);
      const grate = scene.getObjectByName('drain-grate')!.position;
      world.apply(reduceRainwater(createRainwaterState(), { type: 'observe' }));
      let nearestMat = Infinity;
      let nearestGrate = Infinity;
      for (let i = 0; i < 118; i += 1) {
        world.update(0.05);
        expect(world.raindrop.visible).toBe(true);
        const { x, z } = world.raindrop.position;
        nearestMat = Math.min(nearestMat, mat.distanceTo(new THREE.Vector2(x, z)));
        nearestGrate = Math.min(nearestGrate, Math.hypot(x - grate.x, z - grate.z));
      }
      expect(nearestMat).toBeGreaterThan(1);
      expect(nearestGrate).toBeLessThan(0.3);
      expect(world.focusFor('rainy-day', true)).not.toBe(world.focusFor('rainy-day'));
    });

    it('stops every raindrop the moment summer comes', async () => {
      const { world } = await setup();
      world.apply(createRainwaterState());
      world.update(0.1);
      expect(world.rainDrops()).toBeGreaterThan(0);
      world.apply(atDrought());
      expect(world.rainDrops()).toBe(0);
      world.update(0.1);
      expect(world.rainDrops()).toBe(0);
    });

    it('lays pit materials side by side on the table, small in the hand and full size in the pit', async () => {
      const { world } = await setup();
      world.apply(atRecharge());
      const ids = ['large-stones', 'small-stones', 'pit-sand'];
      const boxes = ids.map(id => boxOf(world.pieceTargets.get(id)!));
      for (const [i, box] of boxes.entries()) {
        for (const other of boxes.slice(i + 1)) expect(box.intersectsBox(other)).toBe(false);
        expect(box.max.z - box.min.z).toBeLessThan(1.4);
      }
      expect(Math.max(...boxes.map(b => b.max.x)) - Math.min(...boxes.map(b => b.min.x))).toBeLessThan(1.3);
      world.apply(apply(atRecharge(), { type: 'assembly', action: { kind: 'pick', pieceId: 'large-stones' } }));
      expect(world.pieceTargets.get('large-stones')!.scale.x).toBeLessThan(1);
      world.apply(rechargeDone());
      expect(world.pieceTargets.get('large-stones')!.scale.x).toBe(1);
    });

    it('keeps the school gutter and pipe clear of the table and each other', async () => {
      const { world } = await setup();
      world.apply(atSchool());
      const table = new THREE.Box3(new THREE.Vector3(-8.05, 0, 3.7), new THREE.Vector3(-6.75, 0.75, 5.1));
      const gutter = boxOf(world.pieceTargets.get('school-gutter')!);
      const pipe = boxOf(world.pieceTargets.get('school-pipe')!);
      expect(gutter.intersectsBox(table)).toBe(false);
      expect(pipe.intersectsBox(table)).toBe(false);
      expect(gutter.intersectsBox(pipe)).toBe(false);
    });

    it('spins the open storm valve and leaves its lever across the closed ones', async () => {
      const { world } = await setup();
      world.apply(atStorm());
      const storm = createStorm({ seed: 2 });
      world.applyStorm(routeStorm(storm, 'pond'));
      world.update(0.1);
      const turning = world.valveAngle('pond');
      expect(turning).toBeGreaterThan(0);
      world.update(1);
      expect(world.valveAngle('pond')).toBeCloseTo(Math.PI * 2.5);
      expect(world.valveAngle('houseTank')).toBe(0);
      world.applyStorm(routeStorm(storm, 'houseTank'));
      world.update(1);
      expect(world.valveAngle('pond')).toBe(0);
    });

    it('never turns the badge edge-on to the child', async () => {
      const { world } = await setup();
      world.badge.visible = true;
      const viewer = new THREE.Vector3(4, 2, 9);
      for (let i = 0; i < 200; i += 1) {
        world.update(0.05, viewer);
        const facing = new THREE.Vector3(0, 0, 1).applyQuaternion(world.badge.quaternion);
        const toViewer = viewer.clone().sub(world.badge.position).setY(0).normalize();
        expect(facing.dot(toViewer)).toBeGreaterThan(0.9);
      }
    });
  });

  it('shows the badge only in the finale', async () => {
    const { world } = await setup();
    world.apply(atSummer());
    expect(world.badge.visible).toBe(false);
    const finale = apply(
      atSummer(),
      ...Array.from({ length: 30 }, (_, i): RainwaterAction => ({
        type: 'allocate',
        target: (['garden', 'animals', 'cleaning'] as const)[i % 3]!,
      })),
      go,
    );
    world.apply(finale);
    expect(finale.stage).toBe('finale');
    expect(world.badge.visible).toBe(true);
  });

  it('applies results at once with reduced motion', async () => {
    const { world } = await setup(true);
    world.apply(reduceRainwater(createRainwaterState(), { type: 'observe' }));
    world.update(0.016);
    expect(world.lostLitres()).toBe(10_000);
    world.apply(atDrought());
    world.update(0.016);
    expect(world.cropHealth()).toBeLessThan(0.4);
  });
});
