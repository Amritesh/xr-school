import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  ITEMS,
  createTransparencyState,
  reduceTransparency,
  type SheetId,
  type TransparencyAction,
  type TransparencyState,
} from '../../apps/web/lib/transparencyLesson';
import { createTransparencyLabScene } from '../../apps/web/lib/transparencyLabScene';
import type { GlbAssetLoader } from '../../apps/web/lib/world-builder/glbAssets';

const fallbackOnly: GlbAssetLoader = {
  load: () => Promise.reject(new Error('offline')),
  loadOrFallback: (_url, fallback) => Promise.resolve(fallback()),
  dispose: () => undefined,
};

const at = (stage: TransparencyState['stage'], patch: Partial<TransparencyState> = {}): TransparencyState => ({
  ...createTransparencyState(),
  stage,
  ...patch,
});
const torchState = (on: boolean, sheet: SheetId) => {
  const base = at('torch');
  return { ...base, torch: { ...base.torch, on, at: sheet } };
};

async function setup() {
  const events: TransparencyAction[] = [];
  const scene = new THREE.Scene();
  const world = await createTransparencyLabScene(scene, fallbackOnly, {
    reducedMotion: true,
    onEvent: event => events.push(event),
  });
  const settle = () => { for (let i = 0; i < 10; i += 1) world.update(0.05); };
  return { scene, world, events, settle };
}

describe('transparency lab scene', () => {
  describe('torch', () => {
    it('starts at its place from the setup and goes to the sheet chosen in the torch stage', async () => {
      const { world, settle } = await setup();
      expect(world.torchAt()).toBe('home');
      world.apply(torchState(false, 'frosted'));
      settle();
      expect(world.torchAt()).toBe('frosted');
      expect(world.torch.position.distanceTo(world.stationFor('frosted').position)).toBeLessThan(1e-6);
      world.apply(at('name'));
      settle();
      expect(world.torchAt()).toBe('home');
    });

    it('gives no light at all while it is off', async () => {
      const { world, settle } = await setup();
      world.apply(torchState(false, 'clear'));
      settle();
      expect(world.lights.torchSpot.intensity).toBe(0);
      expect(world.lights.behindSpot.intensity).toBe(0);
      expect(world.beams.beamIn.visible).toBe(false);
      expect(world.meterLevel('clear')).toBe(0);
    });

    it('sends almost all its light straight through the clear sheet', async () => {
      const { world, settle } = await setup();
      world.apply(torchState(true, 'clear'));
      settle();
      expect(world.beams.beamIn.visible).toBe(true);
      expect(world.beams.beamOut.visible).toBe(true);
      expect(world.lights.behindSpot.intensity).toBeCloseTo(1.6 * 0.9);
      expect(THREE.MathUtils.radToDeg(world.lights.behindSpot.angle)).toBeCloseTo(14);
      expect(world.beams.sheetGlow.visible).toBe(false);
      expect(world.meterLevel('clear')).toBeCloseTo(0.9);
    });

    it('scatters a dimmer, wider glow through the frosted sheet and makes the sheet glow', async () => {
      const { world, settle } = await setup();
      world.apply(torchState(true, 'frosted'));
      settle();
      expect(world.lights.behindSpot.intensity).toBeCloseTo(1.6 * 0.45);
      expect(THREE.MathUtils.radToDeg(world.lights.behindSpot.angle)).toBeGreaterThan(40);
      expect(world.beams.sheetGlow.visible).toBe(true);
      expect(world.materials.frosted.emissiveIntensity).toBeGreaterThan(0);
      expect(world.meterLevel('frosted')).toBeCloseTo(0.45);
      expect(world.meterLevel('clear')).toBe(0);
    });

    it('stops at the opaque red sheet: a bright spot on its front and darkness behind', async () => {
      const { world, settle } = await setup();
      world.apply(torchState(true, 'red'));
      settle();
      expect(world.beams.beamIn.visible).toBe(true);
      expect(world.beams.spotFront.visible).toBe(true);
      expect(world.beams.beamOut.visible).toBe(false);
      expect(world.lights.behindSpot.intensity).toBe(0);
      expect(world.meterLevel('red')).toBe(0);
    });

    it("keeps the torch's own light from reaching past the sheet it shines at", async () => {
      const { world, settle } = await setup();
      world.apply(torchState(true, 'red'));
      settle();
      const spot = world.lights.torchSpot;
      const car = world.cars.red.getWorldPosition(new THREE.Vector3());
      expect(spot.distance).toBeGreaterThan(0);
      expect(spot.position.distanceTo(car)).toBeGreaterThan(spot.distance);
    });

    it('goes dark again when switched off', async () => {
      const { world, settle } = await setup();
      world.apply(torchState(true, 'clear'));
      settle();
      world.apply(torchState(false, 'clear'));
      settle();
      expect(world.lights.behindSpot.intensity).toBe(0);
      expect(world.beams.beamOut.visible).toBe(false);
      expect(world.meterLevel('clear')).toBe(0);
    });
  });

  it('dims the room lights for the torch test and brings them back afterwards', async () => {
    const { world, settle } = await setup();
    expect(world.roomLevel()).toBe(1);
    world.apply(torchState(false, 'clear'));
    settle();
    expect(world.roomLevel()).toBeLessThan(0.5);
    world.apply(at('name'));
    settle();
    expect(world.roomLevel()).toBe(1);
  });

  it('turns a selection into the lesson action for the stage', async () => {
    const { world, events } = await setup();
    world.apply(at('look'));
    world.select({ kind: 'sheet', id: 'frosted' });
    world.apply(torchState(false, 'clear'));
    world.select({ kind: 'torch' });
    world.select({ kind: 'sheet', id: 'red' });
    expect(events).toEqual([
      { type: 'look', sheet: 'frosted' },
      { type: 'torch-switch', on: true },
      { type: 'torch-move', sheet: 'red' },
    ]);
  });

  it('picks the sheet a ray points at', async () => {
    const { world } = await setup();
    const centre = new THREE.Box3().setFromObject(world.sheets.clear).getCenter(new THREE.Vector3());
    const ray = new THREE.Raycaster(new THREE.Vector3(centre.x, centre.y, 1), new THREE.Vector3(0, 0, -1));
    expect(world.pick(ray)).toEqual({ kind: 'sheet', id: 'clear' });
  });

  describe('sorting', () => {
    it('reports a drop on a tray and returns the item home when dropped elsewhere', async () => {
      const { world, events } = await setup();
      world.apply(at('sort'));
      expect(world.trays.transparent.visible).toBe(true);
      const home = world.items['blue-cube'].position.clone();
      expect(world.startDrag('blue-cube')).toBe(true);
      world.dragTo(new THREE.Vector3(1.5, 0.8, 0.5));
      world.drop();
      expect(events).toEqual([]);
      expect(world.items['blue-cube'].position.distanceTo(home)).toBeLessThan(1e-6);

      world.startDrag('blue-cube');
      world.dragTo(world.trays.opaque.position.clone());
      world.drop();
      expect(events).toEqual([{ type: 'sort', item: 'blue-cube', tray: 'opaque' }]);
    });

    it('puts sorted items in their tray', async () => {
      const { world } = await setup();
      let state = at('sort');
      for (const item of ITEMS) state = reduceTransparency(state, { type: 'sort', item: item.id, tray: item.property });
      world.apply(state);
      const tray = world.trays.translucent.position;
      const mug = world.items['frosted-mug'].position;
      expect(Math.hypot(mug.x - tray.x, mug.z - tray.z)).toBeLessThan(0.12);
    });
  });

  it('removes everything on dispose', async () => {
    const { scene, world } = await setup();
    world.dispose();
    expect(scene.children).toHaveLength(0);
  });
});

describe('transparency lab scene glow', () => {
  it('makes only the frosted sheet glow, not the frosted mug', async () => {
    const scene = new THREE.Scene();
    const world = await createTransparencyLabScene(scene, fallbackOnly, { reducedMotion: true, onEvent: () => undefined });
    const base = { ...createTransparencyState(), stage: 'torch' as const };
    world.apply({ ...base, torch: { ...base.torch, on: true, at: 'frosted' } });
    for (let i = 0; i < 5; i += 1) world.update(0.05);
    const mug = world.items['frosted-mug'] as THREE.Mesh;
    const mugMaterial = (mug.isMesh ? mug.material : (mug.children[0] as THREE.Mesh).material) as THREE.MeshStandardMaterial;
    expect(world.materials.frosted.emissiveIntensity).toBeGreaterThan(0);
    expect(mugMaterial.emissiveIntensity).toBe(0);
  });
});

describe('transparency lab scene, tester feedback', () => {
  const settle = (world: Awaited<ReturnType<typeof createTransparencyLabScene>>) => {
    for (let i = 0; i < 10; i += 1) world.update(0.05);
  };
  const make = () => createTransparencyLabScene(new THREE.Scene(), fallbackOnly, { reducedMotion: true, onEvent: () => undefined });

  it('marks the sheet the child is being asked about', async () => {
    const world = await make();
    world.highlight('frosted');
    settle(world);
    const marker = world.marker;
    expect(marker.visible).toBe(true);
    const sheet = new THREE.Box3().setFromObject(world.sheets.frosted);
    expect(Math.abs(marker.position.x - sheet.getCenter(new THREE.Vector3()).x)).toBeLessThan(0.02);
    expect(marker.position.y).toBeGreaterThan(sheet.max.y);
    world.highlight(null);
    expect(marker.visible).toBe(false);
  });

  it('keeps the torch out of the line between the start view and every sheet, so its beam stays visible', async () => {
    const world = await make();
    const eye = world.focusFor('torch').position;
    for (const id of ['clear', 'frosted', 'red'] as const) {
      const centre = new THREE.Box3().setFromObject(world.sheets[id]).getCenter(new THREE.Vector3());
      const station = world.stationFor(id).position.clone().setY(centre.y);
      const line = new THREE.Line3(eye, centre);
      const nearest = line.closestPointToPoint(station, true, new THREE.Vector3());
      expect(nearest.distanceTo(station), id).toBeGreaterThan(0.12);
    }
  });

  it('dims the view through the window with the room for the torch test', async () => {
    const scene = new THREE.Scene();
    const world = await createTransparencyLabScene(scene, fallbackOnly, { reducedMotion: true, onEvent: () => undefined });
    const base = createTransparencyState();
    world.apply({ ...base, stage: 'torch' });
    settle(world);
    expect(scene.backgroundIntensity).toBeLessThan(0.4);
    world.apply({ ...base, stage: 'learn' });
    settle(world);
    expect(scene.backgroundIntensity).toBe(1);
  });

  it('raises each light meter above its sheet, where the car cannot hide it', async () => {
    const world = await make();
    for (const id of ['clear', 'frosted', 'red'] as const) {
      const sheetTop = new THREE.Box3().setFromObject(world.sheets[id]).max.y;
      const meter = new THREE.Box3().setFromObject(world.meters[id].group);
      expect(meter.min.y, id).toBeGreaterThan(sheetTop);
    }
  });

  it('labels each sorting tray with its word', async () => {
    const world = await make();
    for (const property of ['transparent', 'translucent', 'opaque'] as const) {
      expect(world.trayLabels[property].userData.text, property).toBe(property[0]!.toUpperCase() + property.slice(1));
    }
  });
});
