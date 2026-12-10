import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import {
  ELECTRIC_SCENES,
  createElectricState,
  reduceElectric,
  showMeScript,
  type ElectricAction,
  type ElectricSceneId,
  type ElectricState,
} from '../../apps/web/lib/electricLabLesson';
import {
  MODELS,
  SNAP_RADIUS,
  STATIONS,
  createElectricLabScene,
  targetsFor,
  vrYawFor,
  type ElectricTargetId,
} from '../../apps/web/lib/electricLabScene';
import { PIXI_MODEL_URL } from '../../apps/web/lib/pixi/pixi';
import { loadOrFallback, type GlbAssetLoader } from '../../apps/web/lib/world-builder/glbAssets';

const requested: string[] = [];
const fallbackOnly: GlbAssetLoader = {
  load: () => Promise.reject(new Error('offline')),
  loadOrFallback: (url, fallback) => {
    requested.push(url);
    return Promise.resolve(fallback());
  },
  dispose: () => undefined,
};

const apply = (state: ElectricState, ...actions: ElectricAction[]) => actions.reduce(reduceElectric, state);
function at(scene: ElectricSceneId) {
  let state = createElectricState();
  while (state.scene !== scene) state = apply(state, ...showMeScript(state), { type: 'continue' });
  return state;
}
const WIRED: ElectricAction[] = [
  { type: 'place', part: 'battery' }, { type: 'place', part: 'switch' }, { type: 'place', part: 'bulb' },
  { type: 'connect', wire: 'A', end: 0, terminal: 'battery+' }, { type: 'connect', wire: 'A', end: 1, terminal: 'switchA' },
  { type: 'connect', wire: 'B', end: 0, terminal: 'switchB' }, { type: 'connect', wire: 'B', end: 1, terminal: 'bulbA' },
  { type: 'connect', wire: 'C', end: 0, terminal: 'bulbB' }, { type: 'connect', wire: 'C', end: 1, terminal: 'battery-' },
];

async function setup(assets: GlbAssetLoader = fallbackOnly, onDiagnostic?: (m: string) => void, reducedMotion = false) {
  const scene = new THREE.Scene();
  const lab = await createElectricLabScene(scene, assets, { reducedMotion, onEvent: () => undefined, onDiagnostic });
  const viewer = new THREE.Vector3(0, 1.6, 1.8);
  const run = (seconds: number) => {
    for (let t = 0; t < seconds - 1e-9; t += 1 / 30) lab.update(1 / 30, viewer);
  };
  const named = (name: string) => {
    const object = scene.getObjectByName(name);
    if (!object) throw new Error(`missing ${name}`);
    return object;
  };
  return { scene, lab, run, named };
}

const worldOf = (object: THREE.Object3D) => object.getWorldPosition(new THREE.Vector3());
const flatDistance = (a: THREE.Vector3, b: THREE.Vector3) => Math.hypot(a.x - b.x, a.z - b.z);

describe('electric lab scene', () => {
  it('loads all seven station files and pixi', async () => {
    requested.length = 0;
    await setup();
    expect(STATIONS).toHaveLength(7);
    for (const station of STATIONS) expect(requested).toContain(`${MODELS}/${station}.glb`);
    expect(requested).toContain(PIXI_MODEL_URL);
  });

  it('a missing station file falls back and reports a diagnostic without throwing', async () => {
    const messages: string[] = [];
    const flaky: GlbAssetLoader = {
      load: () => Promise.reject(new Error('404')),
      loadOrFallback: (url, fallback, onDiagnostic) => loadOrFallback(() => Promise.reject(new Error('404')), url, fallback, onDiagnostic),
      dispose: () => undefined,
    };
    const { lab } = await setup(flaky, message => messages.push(message));
    expect(messages.some(message => message.includes('s3-conductors.glb'))).toBe(true);
    expect(lab.target('tester')).toBeDefined();
  });

  it('every target the lesson can ask for exists', async () => {
    const { lab } = await setup();
    for (const scene of ELECTRIC_SCENES) {
      for (const id of targetsFor(scene)) expect(lab.target(id), id).toBeDefined();
    }
    expect(Number.isFinite(vrYawFor('build'))).toBe(true);
  });

  it('apply on a closed build lights Bulb_Glow and sets the build loop to level 2', async () => {
    const { lab, named } = await setup();
    const lit = apply(at('build'), ...WIRED, { type: 'toggle-switch' });
    lab.apply(lit);
    expect(named('Bulb_Glow').visible).toBe(true);
    for (const wire of ['A', 'B', 'C']) expect(lab.flowLevel(`build-${wire}`)).toBe(2);
  });

  it('apply on open stops every loop', async () => {
    const { lab, named } = await setup();
    const lit = apply(at('build'), ...WIRED, { type: 'toggle-switch' });
    lab.apply(lit);
    lab.apply(apply(lit, { type: 'toggle-switch' }));
    expect(named('Bulb_Glow').visible).toBe(false);
    for (const wire of ['A', 'B', 'C']) expect(lab.flowLevel(`build-${wire}`)).toBe(0);
    lab.apply(createElectricState());
    expect(lab.flowLevel('s1')).toBe(0);
  });

  it('a short runs only the shorting wire, fast, and tints the battery', async () => {
    const { lab } = await setup();
    const short = apply(at('build'), { type: 'place', part: 'battery' }, { type: 'place', part: 'switch' }, { type: 'place', part: 'bulb' },
      { type: 'connect', wire: 'A', end: 0, terminal: 'battery+' }, { type: 'connect', wire: 'A', end: 1, terminal: 'battery-' });
    lab.apply(short);
    expect(lab.flowLevel('build-A')).toBe(3);
    expect(lab.flowLevel('build-B')).toBe(0);
    expect(lab.batteryTinted()).toBe(true);
  });

  it('reset during short clears the tint and releases held ends', async () => {
    const { lab } = await setup();
    const short = apply(at('build'), { type: 'place', part: 'battery' },
      { type: 'connect', wire: 'A', end: 0, terminal: 'battery+' }, { type: 'connect', wire: 'A', end: 1, terminal: 'battery-' });
    lab.apply(short);
    const handle = lab.wireEndObject('B', 0);
    const rest = worldOf(handle);
    handle.position.add(new THREE.Vector3(0.3, 0.2, 0)); // the learner is holding it somewhere else
    lab.apply(reduceElectric(short, { type: 'reset-scene' }));
    expect(lab.batteryTinted()).toBe(false);
    expect(worldOf(handle).distanceTo(rest)).toBeLessThan(1e-6);
    expect(lab.flowLevel('build-A')).toBe(0);
  });

  it('a connected wire end sits on its terminal', async () => {
    const { lab } = await setup();
    lab.apply(apply(at('build'), ...WIRED));
    const end = worldOf(lab.wireEndObject('A', 0));
    expect(end.distanceTo(worldOf(lab.target('terminal-battery+')!))).toBeLessThan(1e-6);
  });

  it('parts wait in the tray until placed, then sit in their slot', async () => {
    const { lab } = await setup();
    const fresh = at('build');
    lab.apply(fresh);
    const slot = worldOf(lab.target('slot-battery')!);
    expect(worldOf(lab.target('part-battery')!).distanceTo(slot)).toBeGreaterThan(0.15);
    lab.apply(apply(fresh, { type: 'place', part: 'battery' }));
    expect(worldOf(lab.target('part-battery')!).distanceTo(slot)).toBeLessThan(1e-6);
  });

  it('nearestSnap returns the slot within SNAP_RADIUS.part and null beyond it', async () => {
    const { lab } = await setup();
    lab.apply(at('build'));
    const slot = worldOf(lab.target('slot-switch')!);
    const near = lab.nearestSnap('part', slot.clone().add(new THREE.Vector3(SNAP_RADIUS.part * 0.5, 0, 0)));
    expect(near?.id).toBe('slot-switch');
    expect(near!.distance).toBeCloseTo(SNAP_RADIUS.part * 0.5, 6);
    expect(lab.nearestSnap('part', slot.clone().add(new THREE.Vector3(0, SNAP_RADIUS.part * 1.5, 0)))).toBeNull();
  });

  it('nearestSnap for a wire end only offers terminals of placed parts', async () => {
    const { lab } = await setup();
    const fresh = at('build');
    lab.apply(fresh);
    const post = worldOf(lab.target('terminal-battery+')!);
    expect(lab.nearestSnap('wireEnd', post)).toBeNull();
    lab.apply(apply(fresh, { type: 'place', part: 'battery' }));
    const placedPost = worldOf(lab.target('terminal-battery+')!);
    expect(lab.nearestSnap('wireEnd', placedPost.clone().add(new THREE.Vector3(0, 0.02, 0)))?.id).toBe('terminal-battery+');
    expect(lab.nearestSnap('wireEnd', placedPost.clone().add(new THREE.Vector3(0, SNAP_RADIUS.wireEnd + 0.02, 0)))).toBeNull();
  });

  it('magnet clips swap with the exhibit state', async () => {
    const { lab, named } = await setup();
    const uses = at('uses');
    lab.apply(uses);
    expect(named('S5_Electromagnet_ClipsLoose').visible).toBe(true);
    expect(named('S5_Electromagnet_ClipsHeld').visible).toBe(false);
    lab.apply(apply(uses, { type: 'toggle-exhibit', exhibit: 'magnet' }));
    expect(named('S5_Electromagnet_ClipsLoose').visible).toBe(false);
    expect(named('S5_Electromagnet_ClipsHeld').visible).toBe(true);
    expect(lab.flowLevel('s5-magnet')).toBe(2);
  });

  it('the fan spins only while it is on', async () => {
    const { lab, run, named } = await setup();
    const uses = at('uses');
    lab.apply(uses);
    const blades = named('S5_Fan_Blades');
    const still = blades.quaternion.clone();
    run(0.5);
    expect(blades.quaternion.angleTo(still)).toBeLessThan(1e-9);
    lab.apply(apply(uses, { type: 'toggle-exhibit', exhibit: 'fan' }));
    run(0.5);
    expect(blades.quaternion.angleTo(still)).toBeGreaterThan(0.1);
  });

  it('a sample in the tester lights the tester bulb', async () => {
    const { lab, named } = await setup();
    const materials = at('materials');
    lab.apply(materials);
    expect(named('S3_Bulb_Glow').visible).toBe(true);
    lab.apply(apply(materials, { type: 'test-sample', sample: 'rubber' }));
    expect(named('S3_Bulb_Glow').visible).toBe(false);
    expect(lab.flowLevel('s3')).toBe(0);
    expect(worldOf(lab.target('sample-rubber')!).distanceTo(worldOf(lab.target('tester')!))).toBeLessThan(0.02);
  });

  it('socket and damaged cable are never registered as targets', async () => {
    const { lab } = await setup();
    const all = ELECTRIC_SCENES.flatMap(scene => targetsFor(scene));
    for (const id of all) {
      const object = lab.target(id)!;
      if (object.name.startsWith('S6_Card_')) continue;
      expect(object.name, id).not.toMatch(/socket|cable|frayed/i);
    }
    expect(targetsFor('safety')).toEqual(['safety-card-0', 'safety-card-1', 'safety-card-2', 'safety-card-3']);
  });

  describe('station 4 torch', () => {
    const PRESS: ElectricAction = { type: 'press-torch' };
    const FIX: ElectricAction[] = [{ type: 'fix-torch' }, { type: 'press-torch' }];
    /** The torch in round `round` (0-based), with its button pressed: the child is looking for the fault. */
    const pressed = (round: 0 | 1 | 2) => {
      let state = at('torch');
      const faultPart = ['cells', 'strip', 'bulb'] as const;
      for (let r = 0; r < round; r += 1) {
        state = apply(state, PRESS, { type: 'inspect-part', part: faultPart[r]! }, ...FIX, { type: 'next-torch' });
      }
      return apply(state, PRESS);
    };
    const FAULT_PART = ['cells', 'strip', 'bulb'] as const;
    /** The same round after the child tapped the right part: the fault is found and waits to be fixed. */
    const found = (round: 0 | 1 | 2) => apply(pressed(round), { type: 'inspect-part', part: FAULT_PART[round] });
    const loops = (lab: Awaited<ReturnType<typeof setup>>['lab']) => [1, 2, 3].map(k => lab.flowVisible(`s4-${k}`));
    const endOf = (named: (n: string) => THREE.Object3D, path: string) => {
      const points = named(path).userData.path as number[];
      return new THREE.Vector3(...points.slice(-3));
    };

    it('round 1 pressed: dark, no beads, marker hidden until the flat cell is found', async () => {
      const { lab, named } = await setup();
      lab.apply(pressed(0));
      expect(named('S4_Torch_Glow').visible).toBe(false);
      expect(named('S4_Torch_Beam').visible).toBe(false);
      expect(loops(lab)).toEqual([false, false, false]);
      expect(named('S4_Marker').visible).toBe(false);
      lab.apply(apply(pressed(0), { type: 'inspect-part', part: 'bulb' }));
      expect(named('S4_Marker').visible).toBe(false);
      lab.apply(found(0));
      expect(named('S4_Marker').visible).toBe(true);
      expect(worldOf(named('S4_Marker')).distanceTo(worldOf(named('S4_Cell_Flat')))).toBeLessThan(0.02);
    });

    it('round 2 pressed: beads on paths 1 and 2, strip bent, marker at the gap once found', async () => {
      const { lab, named } = await setup();
      lab.apply(pressed(1));
      expect(loops(lab)).toEqual([true, true, false]);
      for (const k of [1, 2]) expect(lab.flowLevel(`s4-${k}`)).toBe(0);
      expect(named('S4_Strip_Bent').visible).toBe(true);
      expect(named('S4_Strip_Fixed').visible).toBe(false);
      expect(named('S4_Marker').visible).toBe(false);
      lab.apply(found(1));
      expect(named('S4_Marker').visible).toBe(true);
      expect(worldOf(named('S4_Marker')).distanceTo(endOf(named, 'S4_Torch_Path2_Path'))).toBeLessThan(0.02);
    });

    it('round 3 pressed: beads on path 1, broken bulb in the torch, marker at the bulb once found', async () => {
      const { lab, named } = await setup();
      const before = worldOf(named('S4_Bulb_Broken'));
      lab.apply(pressed(2));
      expect(loops(lab)).toEqual([true, false, false]);
      expect(named('S4_Strip_Bent').visible).toBe(false);
      expect(worldOf(named('S4_Bulb_Broken')).distanceTo(before)).toBeLessThan(1e-6);
      expect(named('S4_Marker').visible).toBe(false);
      lab.apply(found(2));
      expect(named('S4_Marker').visible).toBe(true);
      expect(worldOf(named('S4_Marker')).distanceTo(endOf(named, 'S4_Torch_Path1_Path'))).toBeLessThan(0.02);
    });

    it('lit: glow and beam on, all three loops moving, no marker', async () => {
      const { lab, named } = await setup();
      lab.apply(apply(pressed(0), { type: 'inspect-part', part: 'cells' }, ...FIX));
      expect(named('S4_Torch_Glow').visible).toBe(true);
      expect(named('S4_Torch_Beam').visible).toBe(true);
      expect(loops(lab)).toEqual([true, true, true]);
      for (const k of [1, 2, 3]) expect(lab.flowLevel(`s4-${k}`)).toBe(3);
      expect(named('S4_Marker').visible).toBe(false);
    });

    it('the beam is short: it ends within 20 cm of the bulb, clear of Pixi', async () => {
      const { lab, named } = await setup();
      lab.apply(apply(pressed(0), { type: 'inspect-part', part: 'cells' }, ...FIX));
      const beam = named('S4_Torch_Beam');
      beam.updateWorldMatrix(true, true);
      const box = new THREE.Box3().setFromObject(beam);
      const glow = worldOf(named('S4_Torch_Glow'));
      const corners = [box.min, box.max].flatMap(a => [box.min, box.max].flatMap(b => [box.min, box.max].map(c => new THREE.Vector3(a.x, b.y, c.z))));
      expect(Math.max(...corners.map(corner => corner.distanceTo(glow)))).toBeLessThan(0.2);
    });

    it('the spares tray never shows a broken bulb before one has broken', async () => {
      const { lab, named } = await setup();
      for (const round of [0, 1] as const) {
        lab.apply(pressed(round));
        expect(named('S4_Bulb_Broken').visible, `round ${round}`).toBe(false);
        expect(named('S4_Bulb_New').visible, `round ${round}`).toBe(true);
      }
      lab.apply(pressed(2));
      expect(named('S4_Bulb_Broken').visible).toBe(true);
    });

    it('fixed parts stay fixed in later rounds', async () => {
      const { lab, named } = await setup();
      const slot = worldOf(named('S4_Cell_Flat'));
      const spare = worldOf(named('S4_Cell_Fresh'));
      lab.apply(pressed(2));
      expect(worldOf(named('S4_Cell_Fresh')).distanceTo(slot)).toBeLessThan(1e-6);
      expect(worldOf(named('S4_Cell_Flat')).distanceTo(spare)).toBeLessThan(1e-6);
      expect(named('S4_Strip_Fixed').visible).toBe(true);
    });

    it('reset puts the flat cell back', async () => {
      const { lab, named } = await setup();
      const slot = worldOf(named('S4_Cell_Flat'));
      const later = pressed(1);
      lab.apply(later);
      lab.apply(reduceElectric(later, { type: 'reset-scene' }));
      expect(worldOf(named('S4_Cell_Flat')).distanceTo(slot)).toBeLessThan(1e-6);
      expect(named('S4_Strip_Bent').visible).toBe(false);
      expect(loops(lab)).toEqual([false, false, false]);
    });

    it('returning to the station redraws its phase', async () => {
      const { lab } = await setup();
      const round2 = pressed(1);
      lab.apply(round2);
      lab.apply(at('uses'));
      lab.apply(round2);
      expect(loops(lab)).toEqual([true, true, false]);
    });

    it('the button slides in when pressed, eased', async () => {
      const { lab, run, named } = await setup();
      const off = worldOf(named('S4_Button'));
      lab.apply(pressed(0));
      expect(worldOf(named('S4_Button')).distanceTo(off)).toBeLessThan(0.029);
      run(0.3);
      expect(worldOf(named('S4_Button')).distanceTo(off)).toBeCloseTo(0.03, 4);
    });

    it('reduced motion: button snaps and lit beads still show', async () => {
      const { lab, named } = await setup(fallbackOnly, undefined, true);
      const off = worldOf(named('S4_Button'));
      lab.apply(apply(pressed(0), { type: 'inspect-part', part: 'cells' }, ...FIX));
      expect(worldOf(named('S4_Button')).distanceTo(off)).toBeCloseTo(0.03, 4);
      expect(loops(lab)).toEqual([true, true, true]);
      expect(named('S4_Torch_Glow').visible).toBe(true);
    });

    it('the four torch parts have picks and name tags', async () => {
      const { lab, named } = await setup();
      const find = pressed(0);
      lab.apply(find);
      for (const part of ['cells', 'strip', 'button', 'bulb'] as const) {
        const pick = lab.target(`torch-${part}`)!;
        expect(pick, part).toBeDefined();
        const tag = named(`label-torch-${part}`);
        expect(tag.visible).toBe(true);
        expect(flatDistance(worldOf(tag), worldOf(pick))).toBeLessThan(0.05);
      }
      expect(named('label-torch-cells').userData.text).toBe('Cells');
      lab.apply(apply(find, { type: 'inspect-part', part: 'cells' }));
      expect(named('label-torch-cells').userData.text).toBe('Flat cell');
      lab.apply(at('uses'));
      expect(named('label-torch-cells').visible).toBe(false);
    });
  });

  describe('station 2 labels a child can follow', () => {
    const PLACED: ElectricAction[] = [{ type: 'place', part: 'battery' }, { type: 'place', part: 'switch' }, { type: 'place', part: 'bulb' }];
    const flat = (a: THREE.Vector3, b: THREE.Vector3) => Math.hypot(a.x - b.x, a.z - b.z);

    it('the three wires are red, blue and black', async () => {
      const { named } = await setup();
      const colour = (wire: string) => ((named(`wire-${wire}-tube`) as THREE.Mesh).material as THREE.MeshStandardMaterial).color.getHex();
      expect(colour('A')).toBe(0xd92b37);
      expect(colour('B')).toBe(0x2563eb);
      expect(colour('C')).toBe(0x26242e);
    });

    it('each wire end carries its number tag in the build station only', async () => {
      const { lab, named } = await setup();
      lab.apply(at('build'));
      for (const id of ['wire-A-0', 'wire-A-1', 'wire-B-0', 'wire-B-1', 'wire-C-0', 'wire-C-1']) {
        const label = named(`label-${id}`);
        expect(label.visible, id).toBe(true);
        expect(worldOf(label).distanceTo(worldOf(named(id))), id).toBeLessThan(0.08);
      }
      lab.apply(at('materials'));
      expect(named('label-wire-A-0').visible).toBe(false);
    });

    it('post tags show once their part is on the board', async () => {
      const { lab, named } = await setup();
      lab.apply(at('build'));
      expect(named('label-terminal-battery+').visible).toBe(false);
      lab.apply(apply(at('build'), ...PLACED));
      for (const t of ['battery+', 'battery-', 'switchA', 'switchB', 'bulbA', 'bulbB']) {
        expect(named(`label-terminal-${t}`).visible, t).toBe(true);
      }
    });

    it('a ring marks the wire end being held', async () => {
      const { lab, named } = await setup();
      lab.apply(apply(at('build'), ...PLACED));
      lab.setHeld({ wire: 'B', end: 1 });
      const ring = named('held-ring');
      expect(ring.visible).toBe(true);
      expect(worldOf(ring).distanceTo(worldOf(named('wire-B-1')))).toBeLessThan(0.02);
      lab.setHeld(null);
      expect(ring.visible).toBe(false);
    });

    it('the arrow points at the first target only, not between two', async () => {
      const { lab, named } = await setup();
      const placed = apply(at('build'), ...PLACED);
      lab.apply(placed, ['wire-A-0', 'terminal-battery+'] as ElectricTargetId[]);
      expect(flat(lab.guideArrow().position, worldOf(named('wire-A-0')))).toBeLessThan(0.01);
      lab.apply(placed, ['terminal-battery+', 'wire-A-0'] as ElectricTargetId[]);
      expect(flat(lab.guideArrow().position, worldOf(lab.target('terminal-battery+')!))).toBeLessThan(0.01);
    });
  });

  describe('station 3 samples a child can name and see bridge the gap', () => {
    const SAMPLES = ['copper', 'aluminium', 'steel', 'plastic', 'rubber', 'wood', 'glass'] as const;
    /** The sample's long side, as a world direction flattened onto the table. */
    const longSide = (object: THREE.Object3D) => {
      const bare = object.clone();
      bare.position.set(0, 0, 0);
      bare.quaternion.identity();
      bare.scale.copy(object.scale);
      bare.updateMatrixWorld(true);
      const size = new THREE.Box3().setFromObject(bare).getSize(new THREE.Vector3());
      const longest = Math.max(size.x, size.y, size.z);
      const axis = longest === size.x ? new THREE.Vector3(1, 0, 0) : longest === size.y ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 0, 1);
      return axis.applyQuaternion(object.getWorldQuaternion(new THREE.Quaternion())).setY(0).normalize();
    };
    /** How upright the long side is (0 = lying flat). */
    const upright = (object: THREE.Object3D) => {
      const bare = object.clone();
      bare.position.set(0, 0, 0);
      bare.quaternion.identity();
      bare.updateMatrixWorld(true);
      const size = new THREE.Box3().setFromObject(bare).getSize(new THREE.Vector3());
      const longest = Math.max(size.x, size.y, size.z);
      const axis = longest === size.x ? new THREE.Vector3(1, 0, 0) : longest === size.y ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 0, 1);
      return Math.abs(axis.applyQuaternion(object.getWorldQuaternion(new THREE.Quaternion())).y);
    };
    const parallel = (a: THREE.Vector3, b: THREE.Vector3) => Math.abs(a.dot(b));

    it('every sample wears its name in the materials station only', async () => {
      const { lab, named } = await setup();
      lab.apply(at('materials'));
      for (const sample of SAMPLES) {
        const label = named(`label-sample-${sample}`);
        expect(label.visible, sample).toBe(true);
        const centre = new THREE.Box3().setFromObject(lab.target(`sample-${sample}`)!).getCenter(new THREE.Vector3());
        expect(worldOf(label).distanceTo(centre), sample).toBeLessThan(0.09);
      }
      lab.apply(at('build'));
      expect(named('label-sample-copper').visible).toBe(false);
    });

    it('a sample in the tester turns to reach from clip to clip, and turns back on the rack', async () => {
      const { lab, named } = await setup();
      const clips = worldOf(named('S3_ClipRight')).sub(worldOf(named('S3_ClipLeft'))).setY(0).normalize();
      const materials = at('materials');
      for (const sample of ['steel', 'plastic', 'rubber', 'glass'] as const) {
        const object = lab.target(`sample-${sample}`)!;
        lab.apply(materials);
        const rest = longSide(object);
        const lying = upright(object);
        lab.apply(apply(materials, { type: 'test-sample', sample }));
        expect(parallel(longSide(object), clips), sample).toBeGreaterThan(0.99);
        // Turned flat on the table, never stood on end.
        expect(upright(object), sample).toBeCloseTo(lying, 5);
        const centre = new THREE.Box3().setFromObject(object).getCenter(new THREE.Vector3());
        expect(flatDistance(centre, worldOf(lab.target('tester')!)), sample).toBeLessThan(0.01);
        lab.apply(materials);
        expect(parallel(longSide(object), rest), sample).toBeGreaterThan(0.99);
      }
    });

    it('a sample whose model is tilted (long side on its own y, like a nail) still lies flat in the tester', async () => {
      const tilted: GlbAssetLoader = {
        ...fallbackOnly,
        loadOrFallback: (url, fallback) => {
          const group = fallback() as THREE.Object3D;
          const nail = group.getObjectByName('S3_Sample_SteelNail') as THREE.Mesh | undefined;
          if (nail?.isMesh) {
            nail.geometry = nail.geometry.clone().rotateZ(Math.PI / 2);
            nail.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 2);
          }
          return Promise.resolve(group as never);
        },
      };
      const { lab } = await setup(tilted);
      const nail = lab.target('sample-steel')!;
      const materials = at('materials');
      lab.apply(materials);
      expect(upright(nail)).toBeLessThan(0.01);
      lab.apply(apply(materials, { type: 'test-sample', sample: 'steel' }));
      expect(upright(nail)).toBeLessThan(0.01);
    });

    it('copper out of the tester lies on the rack like its neighbours', async () => {
      const { lab } = await setup();
      const materials = at('materials');
      lab.apply(apply(materials, { type: 'test-sample', sample: 'aluminium' }));
      lab.apply(apply(materials, { type: 'test-sample', sample: null }));
      const copper = longSide(lab.target('sample-copper')!);
      const aluminium = longSide(lab.target('sample-aluminium')!);
      expect(parallel(copper, aluminium)).toBeGreaterThan(0.99);
    });
  });

  describe('station 5 exhibits and station 6 cards', () => {
    const TOP = 0.9;
    /** The exported kit: one merged mesh for everything on the pedestals, and fan blades flattened by node scale. */
    const exported: GlbAssetLoader = {
      ...fallbackOnly,
      loadOrFallback: (url, fallback) => {
        const group = fallback() as THREE.Object3D;
        if (url.endsWith('s5-appliances.glb')) {
          const blades = group.getObjectByName('S5_Fan_Blades') as THREE.Mesh;
          blades.geometry = new THREE.BoxGeometry(1.5, 0.65, 2);
          blades.scale.set(0.175, 0.417, 0.025);
          blades.quaternion.set(0.098, -0.649, -0.113, 0.746).normalize();
          const kettle = worldOf(group.getObjectByName('S5_Kettle_HeatHalo')!);
          const body = new THREE.BoxGeometry(0.2, 0.3, 0.2).translate(kettle.x, TOP + 0.15, kettle.z);
          const slab = new THREE.BoxGeometry(0.42, 0.02, 0.42).translate(kettle.x, TOP - 0.01, kettle.z);
          const merged = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(
            [...body.getAttribute('position').array, ...slab.getAttribute('position').array], 3)), new THREE.MeshStandardMaterial());
          merged.name = 's5-appliances_static';
          group.add(merged);
        }
        return Promise.resolve(group as never);
      },
    };

    it('fan blades spin about their own thin axis, like a real fan', async () => {
      const { lab, run, named } = await setup(exported);
      const uses = at('uses');
      lab.apply(apply(uses, { type: 'toggle-exhibit', exhibit: 'fan' }));
      const blades = named('S5_Fan_Blades');
      const axis = () => new THREE.Vector3(0, 0, 1).applyQuaternion(blades.getWorldQuaternion(new THREE.Quaternion()));
      const before = axis();
      const still = blades.quaternion.clone();
      run(0.5);
      expect(blades.quaternion.angleTo(still)).toBeGreaterThan(0.1);
      expect(axis().angleTo(before)).toBeLessThan(1e-6);
    });

    it('an exhibit highlight wraps the exhibit and never dips below the pedestal top', async () => {
      const { lab } = await setup(exported);
      lab.apply(at('uses'));
      const box = new THREE.Box3().setFromObject(lab.target('exhibit-kettle')!);
      const kettle = worldOf(lab.target('exhibit-kettle')!);
      expect(box.min.y).toBeGreaterThanOrEqual(TOP - 0.005);
      expect(box.max.y).toBeGreaterThanOrEqual(TOP + 0.3);
      expect(box.max.y).toBeLessThan(TOP + 0.4);
      expect(box.max.x - box.min.x).toBeLessThan(0.3);
      expect(Math.abs(kettle.y - (TOP + 0.15))).toBeLessThan(0.03);
    });

    it('no exhibit highlight dips below the pedestal top', async () => {
      const { lab } = await setup();
      lab.apply(at('uses'));
      for (const exhibit of ['lamp', 'fan', 'kettle', 'magnet'] as const) {
        const box = new THREE.Box3().setFromObject(lab.target(`exhibit-${exhibit}`)!);
        expect(box.min.y, exhibit).toBeGreaterThanOrEqual(TOP - 0.005);
      }
    });

    it('each safety card wears its number in the safety station only', async () => {
      const { lab, named } = await setup();
      lab.apply(at('safety'));
      for (const i of [0, 1, 2, 3]) {
        const tag = named(`label-safety-card-${i}`);
        expect(tag.visible, String(i)).toBe(true);
        expect(flatDistance(worldOf(tag), worldOf(lab.target(`safety-card-${i}` as ElectricTargetId)!))).toBeLessThan(0.05);
      }
      lab.apply(at('quiz'));
      expect(named('label-safety-card-0').visible).toBe(false);
    });
  });

  it('pixi moves to the spot of each station', async () => {
    const { lab, run, named } = await setup();
    lab.apply(at('safety'));
    run(1);
    expect(worldOf(lab.pixi.root).distanceTo(worldOf(named('PixiSpot_S6')))).toBeLessThan(0.02);
  });

  it('initialisation failure rolls back what was created', async () => {
    const broken: GlbAssetLoader = {
      load: () => Promise.reject(new Error('offline')),
      // The circuit kit "loads" but holds none of the nodes the lab needs.
      loadOrFallback: (url, fallback) => Promise.resolve(url.endsWith('s2-circuit-kit.glb') ? new THREE.Group() : fallback()),
      dispose: () => undefined,
    };
    const scene = new THREE.Scene();
    await expect(createElectricLabScene(scene, broken, { reducedMotion: false, onEvent: () => undefined })).rejects.toThrow(/Battery/);
    expect(scene.children).toHaveLength(0);
  });

  it('dispose leaves the scene empty and disposes all geometries and materials', async () => {
    const { scene, lab, run } = await setup();
    lab.apply(apply(at('build'), ...WIRED, { type: 'toggle-switch' }), ['wire-A-0', 'terminal-battery+'] as ElectricTargetId[]);
    run(0.2);
    const spies: ReturnType<typeof vi.spyOn>[] = [];
    const seen = new Set<object>();
    scene.traverse(object => {
      const mesh = object as THREE.Mesh;
      for (const item of [mesh.geometry, ...(Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [])]) {
        if (!item || seen.has(item)) continue;
        seen.add(item);
        spies.push(vi.spyOn(item as THREE.Material, 'dispose'));
      }
    });
    lab.dispose();
    expect(scene.children).toHaveLength(0);
    for (const spy of spies) expect(spy).toHaveBeenCalled();
  });
});
