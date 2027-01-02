import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Hands, Tool } from '../hands/handTools';
import { actOf, approach, at, inRelaxedHand, loose, nameTags, onSheet, type Act } from '../light-stops/parts';
import type { Vec3 } from '../optics/rays';
import { createPixi, type PixiFace } from '../pixi/pixi';
import type { BoardPlace } from '../vr/lessonBoards';
import { disposeObjectTree, type GlbAssetLoader } from '../world-builder/glbAssets';
import { createGuideArrow } from '../world-builder/guideArrow';
import { isTested, RULES, spotIdFor, type FloatState } from './floatLesson';
import { BALANCE, beside, BLOCK, CLAY_AT, LOG, overTank, POND, SUN, TABLE, TANK, WAITING, type SpotId } from './floatPlaces';
import { body, calmed, floats, move, type Body, type Stuff } from './floatPhysics';
import { BOAT, BOWL, createBalance, createBangle, createBits, createBowl, createClay, createKey, createMaterials, createNail, createPencil, createPot, createPush, kitThing, type Pictures } from './floatThings';
import type { Doing } from './floatView';
import { createFar, createPond, createShared, createTank, MODELS, sandTexture } from './floatWorld';

export const POND_URL = `${MODELS}/pond.glb`;
/** Standing eye height the pictures were made for. */
export const EYE_HEIGHT = 1.5;
/** Pixi beside the child in a headset: metres to the right, from eye level, and ahead. */
const PIXI_BESIDE: Record<SpotId, Vec3> = { opening: [-0.95, 0.12, 1.5], tank: [-0.98, 0.05, 1.35], table: [-0.98, 0.05, 1.35], pond: [-0.9, 0, 1.7], balance: [0.82, 0.05, 1.3] };
/** Where the two lesson boards stand in a headset: outside everything the child looks at or handles at that place. */
export const BOARDS_BESIDE: Record<SpotId, BoardPlace> = {
  opening: { left: 62, right: 62, far: 1.25 }, tank: { left: 64, right: 64, far: 1.25 }, table: { left: 64, right: 68, far: 1.25 }, pond: { left: 54, right: 56, far: 1.25 }, balance: { left: 56, right: 58, far: 1.25 },
};
/** Help is offered to a child who has been trying for this long. */
export const HELP_AFTER = 25;
/** How far the balance leans when one side is heavier, in degrees. */
const LEAN = 13;

type Name = 'marigold' | 'nail' | 'wood' | 'iron' | 'bowl' | 'melon' | 'bangle' | 'pencil' | 'brick' | 'clay' | 'ball' | 'key';
const turn = (x: number, y: number, z: number) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YZX'));
const [X, Z, TOP, BED] = [TANK.x, TANK.z, TANK.surface, TANK.floor];
/** `low`: from its middle down to its lowest point. `slot`: where it comes to rest in the tank. `home`: where it waits. */
interface Kind { readonly stuff: Stuff; readonly low: number; readonly size: number; readonly slot: Vec3; readonly lies: THREE.Quaternion; readonly home: Vec3; readonly waits: THREE.Quaternion; readonly splash: number }
const MELON = turn(THREE.MathUtils.degToRad(70), 0.5, THREE.MathUtils.degToRad(-12));
const KINDS: Readonly<Record<Name, Kind>> = {
  marigold: { stuff: 'marigold', low: 0.012, size: 0.05, slot: [X - 0.26, TOP + 0.006, Z + 0.08], lies: turn(0, 0, 0), home: [0.86, TABLE + 0.02, -1.5], waits: turn(0, 0, 0), splash: 0.25 },
  nail: { stuff: 'nail', low: 0.01, size: 0.06, slot: [X + 0.16, BED + 0.008, Z + 0.1], lies: turn(0, 0.31, 0), home: [0.86, TABLE + 0.008, -1.44], waits: turn(0, 0.31, 0), splash: 0.3 },
  wood: { stuff: 'wood', low: BLOCK / 2, size: 0.09, slot: [X - 0.3, TOP - BLOCK * 0.1, Z], lies: turn(0, 0.12, 0), home: [0.8, TABLE + BLOCK / 2, Z], waits: turn(0, 0, 0), splash: 0.8 },
  iron: { stuff: 'iron', low: BLOCK / 2, size: 0.09, slot: [X + 0.28, BED + BLOCK / 2, Z], lies: turn(0, -0.12, 0), home: [1, TABLE + BLOCK / 2, Z], waits: turn(0, 0, 0), splash: 1 },
  bowl: { stuff: 'bowl', low: 0.02, size: 0.12, slot: [X - 0.08, TOP - 0.03, Z + 0.02], lies: turn(0, 0, 0), home: [0.9, TABLE, Z], waits: turn(0, 0, 0), splash: 0.5 },
  melon: { stuff: 'melon', low: 0.11, size: 0.115, slot: [X - 0.36, TOP - 0.64 * 0.105, Z - 0.02], lies: MELON, home: WAITING.melon, waits: MELON, splash: 1 },
  bangle: { stuff: 'bangle', low: 0.008, size: 0.055, slot: [X - 0.1, BED + 0.006, Z + 0.1], lies: turn(0, 0, 0), home: WAITING.bangle, waits: turn(0, 0, 0), splash: 0.35 },
  pencil: { stuff: 'pencil', low: 0.007, size: 0.07, slot: [X + 0.1, TOP - 0.001, Z + 0.06], lies: turn(0, 0.28, 0), home: WAITING.pencil, waits: turn(0, 0.35, 0), splash: 0.25 },
  brick: { stuff: 'brick', low: 0.038, size: 0.1, slot: [X + 0.36, BED + 0.038, Z - 0.02], lies: turn(0, 0.22, 0), home: WAITING.brick, waits: turn(0, 0.18, 0), splash: 1 },
  clay: { stuff: 'clayBoat', low: 0.054, size: 0.09, slot: [X + 0.42, TOP + 0.008, Z - 0.06], lies: turn(0, 0, 0), home: CLAY_AT, waits: turn(0, 0, 0), splash: 0.5 },
  ball: { stuff: 'clayBall', low: 0.054, size: 0.07, slot: [X + 0.13, BED + 0.054, Z - 0.02], lies: turn(0, 0, 0), home: WAITING.clay, waits: turn(0, 0, 0), splash: 0.7 },
  key: { stuff: 'key', low: 0.007, size: 0.06, slot: [X - 0.3, BED + 0.006, Z + 0.13], lies: turn(0, -0.3, 0), home: WAITING.key, waits: turn(0, 0.2, 0), splash: 0.35 },
};
const NAMES = Object.keys(KINDS) as Name[];
interface Carry { readonly path: THREE.Curve<THREE.Vector3>; readonly to: 'tank' | 'home'; readonly from: THREE.Quaternion; readonly until: THREE.Quaternion; t: number; readonly seconds: number }
interface One { readonly name: Name; readonly object: THREE.Group; readonly kind: Kind; body: Body | null; carry: Carry | null }

/** The lowest a thing may be held here: on the table, or over the edge of the tank. It can never be pushed through the glass. */
function least(x: number, z: number, low: number, wide: number): number {
  const out = Math.max(Math.abs(x - X) - TANK.wide / 2, Math.abs(z - Z) - TANK.deep / 2) - wide;
  return THREE.MathUtils.lerp(TANK.rim + low + 0.02, TABLE + low, THREE.MathUtils.smoothstep(out, 0, 0.12));
}

export interface FloatSceneOptions {
  readonly reducedMotion: boolean;
  readonly hands: Hands;
  /** Without it, as in the unit tests, nothing is drawn with pictures. */
  readonly renderer?: THREE.WebGLRenderer;
  /** A small device gets the half-size pictures. */
  readonly small?: boolean;
  readonly onDiagnostic?: (message: string) => void;
  onReach(step: string, goal: string): void;
  onHint(hint: string | null): void;
  onNeedHelp(): void;
  /** What the child is to do this very moment, for the short pop-up. */
  onDoing(doing: Doing | null): void;
}

export async function createFloatScene(scene: THREE.Scene, assets: GlbAssetLoader, { reducedMotion, hands, renderer, small = false, onDiagnostic, onReach, onHint, onNeedHelp, onDoing }: FloatSceneOptions) {
  const root = new THREE.Group();
  root.name = 'float-or-sink';
  scene.add(root);

  // ---------------------------------------------------------------- pictures and the model of the place
  const pictures = new THREE.TextureLoader();
  const picture = async (name: string, model: boolean, colour = true): Promise<THREE.Texture | null> => {
    if (!renderer) return null;
    try {
      const texture = await pictures.loadAsync(`${MODELS}/${name}.webp`);
      texture.flipY = !model;
      if (colour) texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 8;
      return texture;
    } catch { onDiagnostic?.(`${name}.webp failed to load`); return null; }
  };
  const [loaded, near, ground, far, paint, bumps] = await Promise.all([
    assets.loadOrFallback(POND_URL, () => new THREE.Group(), onDiagnostic), picture(small ? 'near-small' : 'near', true), picture('ground', true), picture(small ? 'far-small' : 'far', false),
    picture('things', true), picture('things-bumps', true, false),
  ]);
  const shared = createShared();
  shared.far.value = far;
  const backdrop = createFar(shared);
  const all: Pictures = { paint, bumps, env: null };
  let shine: THREE.WebGLRenderTarget | null = null;
  if (renderer && far) {
    // Steel and brass show the real pond, houses and sky.
    const maker = new THREE.PMREMGenerator(renderer);
    const place = new THREE.Scene().add(backdrop);
    shine = maker.fromScene(place, 0, 0.1, 60);
    maker.dispose();
    all.env = shine.texture;
  }
  const materials = createMaterials(all);
  const kit = new Map<string, THREE.BufferGeometry>();
  loaded.updateMatrixWorld(true);
  loaded.traverse(node => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    const name = ['Near', 'Ground', 'Green', 'WoodBlock', 'IronBlock', 'Brick', 'Melon', 'LogBark', 'LogEndA', 'LogEndB', 'ClayTile', 'Marigold'].find(one => mesh.name === one || mesh.parent?.name === one);
    if (!name) return;
    const geometry = mesh.geometry.clone();
    // Compressed numbers are made plain first, or they could not be moved.
    for (const key of Object.keys(geometry.attributes)) {
      const from = geometry.getAttribute(key);
      const plain = new Float32Array(from.count * from.itemSize);
      for (let i = 0; i < from.count; i += 1) for (let k = 0; k < from.itemSize; k += 1) plain[i * from.itemSize + k] = from.getComponent(i, k);
      geometry.setAttribute(key, new THREE.Float32BufferAttribute(plain, from.itemSize));
    }
    kit.set(name, geometry.applyMatrix4(mesh.matrixWorld));
  });
  const still = (name: string, material: THREE.Material, spare?: () => THREE.BufferGeometry) => {
    const geometry = kit.get(name) ?? spare?.();
    if (!geometry) return;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.raycast = () => undefined;
    root.add(mesh);
  };
  const tables = () => mergeGeometries([new THREE.BoxGeometry(2.9, 0.09, 0.84).translate(0.18, TABLE - 0.045, Z), new THREE.BoxGeometry(1.5, 0.09, 0.84).translate(BALANCE.x, TABLE - 0.045, BALANCE.z), new THREE.BoxGeometry(9.6, 0.1, 7).translate(0, -0.05, 1)])!;
  still('Ground', new THREE.MeshBasicMaterial({ map: ground, color: ground ? 0xffffff : 0x5fa83a, toneMapped: false }), () => new THREE.CircleGeometry(18.5, 48).rotateX(-Math.PI / 2).translate(0, -1, -2));
  still('Near', new THREE.MeshBasicMaterial({ map: near, color: near ? 0xffffff : 0xc4a982, toneMapped: false }), tables);
  still('Green', new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false }));

  const pond = createPond(shared);
  const sand = sandTexture();
  const tank = createTank(shared, sand);
  root.add(backdrop, pond, tank.group);

  // ---------------------------------------------------------------- light, for what the child can touch
  const sun = new THREE.DirectionalLight(0xffedcc, 2.7);
  sun.target.position.set(-0.7, TABLE, Z);
  sun.position.set(...SUN).normalize().multiplyScalar(6).add(sun.target.position);
  sun.castShadow = Boolean(renderer);
  sun.shadow.mapSize.set(small ? 1024 : 2048, 1024);
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.006;
  sun.shadow.radius = 3;
  Object.assign(sun.shadow.camera, { left: -3, right: 2.6, top: 1.5, bottom: -1.3, near: 1, far: 11 });
  if (renderer) { renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; }
  root.add(new THREE.HemisphereLight(0xdcecff, 0x9a8a66, all.env ? 0.7 : 1.7), sun, sun.target);
  for (const [x, z, wide] of [[0.18, Z, 2.88], [BALANCE.x, BALANCE.z, 1.48]] as const) {
    const catcher = new THREE.Mesh(new THREE.PlaneGeometry(wide, 0.82).rotateX(-Math.PI / 2).translate(x, TABLE + 0.0012, z), new THREE.ShadowMaterial({ color: 0x0c2a55, opacity: 0.58, depthWrite: false }));
    catcher.receiveShadow = true;
    catcher.raycast = () => undefined;
    root.add(catcher);
  }

  // ---------------------------------------------------------------- the things
  const clay = createClay(materials, kit.get('ClayTile') ?? null);
  const ball = createClay(materials, kit.get('ClayTile') ?? null);
  const bowl = createBowl(materials);
  const pot = createPot(materials);
  const block = () => new THREE.BoxGeometry(BLOCK, BLOCK, BLOCK);
  const marigold = kitThing('Marigold', kit.get('Marigold') ?? null, () => new THREE.SphereGeometry(0.03, 14, 10), materials.petals);
  marigold.children[0]!.scale.setScalar(1.5);
  const objects: Record<Name, THREE.Group> = {
    marigold, nail: createNail(materials), wood: kitThing('Wood', kit.get('WoodBlock') ?? null, block, materials.wood), iron: kitThing('Iron', kit.get('IronBlock') ?? null, block, materials.iron),
    bowl: bowl.object, melon: kitThing('Melon', kit.get('Melon') ?? null, () => new THREE.SphereGeometry(0.105, 32, 20), materials.melon), bangle: createBangle(materials), pencil: createPencil(materials),
    brick: kitThing('Brick', kit.get('Brick') ?? null, () => new THREE.BoxGeometry(0.23, 0.075, 0.11), materials.brick), clay: clay.object, ball: ball.object, key: createKey(materials),
  };
  const ones = Object.fromEntries(NAMES.map(name => [name, { name, object: objects[name], kind: KINDS[name], body: null, carry: null } satisfies One])) as unknown as Record<Name, One>;
  root.add(...NAMES.map(name => objects[name]), pot.object);
  const log = new THREE.Group();
  for (const part of ['LogBark', 'LogEndA', 'LogEndB']) {
    const geometry = kit.get(part);
    if (geometry) log.add(new THREE.Mesh(geometry, materials.bark));
  }
  if (log.children.length === 0) log.add(new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 2.38, 24).rotateZ(Math.PI / 2), materials.bark));
  log.traverse(node => { node.raycast = () => undefined; });
  log.rotation.y = LOG.yaw;
  const balance = createBalance(materials);
  const waterBlock = new THREE.Mesh(new THREE.BoxGeometry(BLOCK, BLOCK, BLOCK), materials.water);
  waterBlock.castShadow = true;
  waterBlock.renderOrder = 2;
  waterBlock.raycast = () => undefined;
  const pushes = {
    woodUp: [createPush(0.16, true), [X - 0.425, TOP - BLOCK * 0.1 - 0.08, Z + 0.11]], woodDown: [createPush(0.16, false), [X - 0.175, TOP - BLOCK * 0.1 + 0.08, Z + 0.11]],
    ironUp: [createPush(0.18, true), [X + 0.155, BED + 0.01, Z + 0.11]], ironDown: [createPush(0.36, false), [X + 0.405, BED + 0.38, Z + 0.11]],
  } as const satisfies Record<string, readonly [THREE.Group, Vec3]>;
  for (const [arrow, place] of Object.values(pushes)) { arrow.position.set(...place); root.add(arrow); }
  const bits = createBits();
  const tags = nameTags({ wood: 'Wood', iron: 'Iron', water: 'Water', nail: 'Iron nail', air: 'Air', up1: 'Push', up2: 'Push', float: 'Floats', sink: 'Sinks', pot: 'Water in', key: 'Iron key' });
  root.add(log, balance.group, waterBlock, bits.object, tags.object);

  const perch = new THREE.Group();
  root.add(perch);
  const pixi = await createPixi(perch, assets, { reducedMotion, onDiagnostic });
  const seat = new THREE.Object3D();
  root.add(seat);
  const arrow = createGuideArrow({ reducedMotion, size: 0.6, lift: 0.01 });
  root.add(arrow.object);
  const yellow = { color: 0xffc300, depthTest: false, transparent: true } as const;
  // Round the thing that can be taken.
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.055, 8, 44), new THREE.MeshBasicMaterial(yellow));
  // Where to let go of it: a dashed ring that lies on the water, so it is never taken for a thing.
  const target = new THREE.Mesh(mergeGeometries(Array.from({ length: 10 }, (_, i) => new THREE.TorusGeometry(1, 0.06, 6, 6, Math.PI / 8).rotateZ((i * Math.PI) / 5)))!.rotateX(Math.PI / 2), new THREE.MeshBasicMaterial(yellow));
  ring.renderOrder = 60;
  target.renderOrder = 61;
  for (const one of [ring, target]) { one.raycast = () => undefined; one.visible = false; }
  const mark = new THREE.Object3D();
  root.add(ring, target, mark);

  // ---------------------------------------------------------------- what is going on
  let state: FloatState | null = null;
  let [started, screen] = [false, true];
  let [entered, seated, beatKey] = ['', '', ''];
  let [time, inBeat, trying] = [0, 0, 0];
  let turnedBy = 0;
  let told: Doing | null = null;
  let holding: Tool | null = null;
  let usable: readonly Tool[] = [];
  /** The balance: how far the blocks have moved into the pans, its lean, and how fast it swings. */
  let scales = { lifted: 0, lean: 0, speed: 0 };
  let filled = 0;
  let pouring = 0;
  /** How far the clay is pressed now, and how far it is to go. */
  let pressed = { now: 0, goal: 0 };
  let told3 = '';
  let level = 0;
  const eye = new THREE.Vector3(0, EYE_HEIGHT, 1);
  const facing = new THREE.Vector3();

  const hide = (...names: readonly Name[]) => { for (const name of names) Object.assign(ones[name], { body: null, carry: null }).object.visible = false; };
  const wait = (name: Name) => {
    const one = ones[name];
    Object.assign(one, { body: null, carry: null });
    one.object.visible = true;
    one.object.position.set(...one.kind.home);
    one.object.quaternion.copy(one.kind.waits);
  };
  /** In the tank, as if it had been there for a while. */
  const rest = (name: Name) => {
    const one = ones[name];
    one.carry = null;
    one.body = Object.assign(body(one.kind.stuff, one.kind.slot[1], one.kind.slot[1]), { wet: true, since: 9 });
    one.object.visible = true;
    one.object.position.set(...one.kind.slot);
    one.object.quaternion.copy(one.kind.lies);
  };
  const fall = (name: Name) => {
    const one = ones[name];
    one.carry = null;
    one.body = body(one.kind.stuff, one.object.position.y, one.kind.slot[1]);
  };
  /** Carries a thing up and over the edge, as a hand would, and lets it go. Or back to where it waits. */
  const carry = (name: Name, to: 'tank' | 'home') => {
    const one = ones[name];
    if (one.carry?.to === to || (to === 'tank' && one.body)) return;
    const from = one.object.position.clone();
    const end = to === 'home' ? at(one.kind.home) : new THREE.Vector3(one.kind.slot[0], TANK.rim + one.kind.low + 0.06, one.kind.slot[2]);
    const high = Math.max(from.y, end.y, TANK.rim + one.kind.low + 0.06) + 0.05;
    one.body = null;
    one.object.visible = true;
    one.carry = { to, t: 0, seconds: 1.05, path: new THREE.CubicBezierCurve3(from, from.clone().setY(high + 0.06), end.clone().setY(high + 0.06), end), from: one.object.quaternion.clone(), until: to === 'home' ? one.kind.waits : one.kind.lies };
  };
  /** Puts it in the tank, unless it is there or on its way. */
  const want = (name: Name) => { const one = ones[name]; if (!one.body && one.carry?.to !== 'tank') carry(name, 'tank'); };

  const stepNow = () => (state ? RULES.current(state)?.id ?? '' : '');
  const TESTS: readonly Name[] = ['melon', 'bangle', 'pencil', 'brick'];

  /** Sets everything out for the step in hand. */
  function enter() {
    hands.drop();
    hide(...NAMES);
    bits.clear();
    tank.calm();
    pot.object.visible = false;
    scales = { lifted: 0, lean: 0, speed: 0 };
    [filled, pouring, trying] = [0, 0, 0];
    bowl.fill(0);
    waterBlock.visible = false;
    for (const [one] of Object.values(pushes)) one.visible = false;
    beatKey = '';
    told3 = '';
    const step = state && started ? stepNow() : 'opening';
    const was = pressed.now;
    pressed = { now: 0, goal: 0 };
    log.visible = ['opening', 'hello', 'two', 'heavy'].includes(step);
    if (!state || !started) { rest('marigold'); clay.press(0); return; }
    const stage = state.stage;
    if (step === 'hello' || step === 'heavy') { rest('marigold'); if (step === 'heavy') rest('nail'); }
    if (step === 'two') { wait('marigold'); wait('nail'); if (state.beat > 0) rest('marigold'); }
    if (step === 'wood' || step === 'iron') waterBlock.visible = ones[step].object.visible = true;
    if (step === 'push') { wait('wood'); wait('iron'); }
    if (step === 'air') wait('bowl');
    if (step === 'today') { for (const name of TESTS) wait(name); wait('ball'); }
    if (stage === 'activity' || stage === 'notes') {
      const over = (id: string) => stage === 'notes' || RULES.stepDone(state!, id);
      const now = (id: string) => step === id && state!.settled;
      for (const name of TESTS) if (over(name) || now(name)) rest(name); else wait(name);
      if (over('clay') || now('clay')) { pressed = { now: 3, goal: 3 }; rest('clay'); }
      else if (step === 'clay') {
        if (state.reached.includes('shape')) { pressed = { now: 3, goal: 3 }; wait('clay'); }
        else {
          // The same lump comes out of the water and onto the table.
          rest('ball');
          ones.clay.object.position.copy(ones.ball.object.position);
          hide('ball');
          carry('clay', 'home');
        }
      } else if (over('ball')) rest('ball'); else wait('ball');
      if (step === 'quiz-boat') rest('ball');
      if (step === 'quiz-key') { wait('key'); if (state.settled) rest('key'); }
    }
    clay.press(pressed.now === 0 && was !== 0 ? 0 : pressed.now);
  }

  // ---------------------------------------------------------------- what plays by itself
  function play(step: string, beat: number, dt: number) {
    const later = (seconds: number) => inBeat > seconds;
    if (step === 'two') {
      if (beat > 0 || later(0.5)) want('marigold');
      if (beat > 0 && later(0.5)) want('nail');
    } else if (step === 'push') {
      if (beat > 0 || later(0.1)) want('wood');
      if (beat > 0 || later(0.5)) want('iron');
      const lies = (name: Name) => Boolean(ones[name].body?.wet) && ones[name].body!.since > 1;
      const grow = (one: THREE.Group, on: boolean) => { const size = approach(one.visible ? one.scale.y : 0.01, on ? 1 : 0.01, dt * 2.6); one.visible = size > 0.02; one.scale.set(size, size, size); };
      grow(pushes.woodUp[0], lies('wood')); grow(pushes.ironUp[0], lies('iron'));
      grow(pushes.woodDown[0], beat > 0 && lies('wood')); grow(pushes.ironDown[0], beat > 0 && lies('iron') && later(beat > 0 ? 2 : 0));
    } else if (step === 'air') {
      want('bowl');
      const one = ones.bowl;
      const pours = beat === 2 && filled < 1 && Boolean(one.body);
      pouring = approach(pouring, pours ? 1 : 0, dt * 1.6);
      pot.object.visible = pouring > 0.01;
      if (pouring >= 1) filled = Math.min(1, filled + dt / 2.6);
      bowl.fill(filled);
      // It comes in from above, leans, and goes again.
      pot.object.position.set(one.object.position.x + 0.03 + (1 - pouring) * 0.3, TANK.rim + 0.16 + (1 - pouring) * 0.3, one.object.position.z);
      const lands = one.object.position.y + 0.004 + filled * BOWL.h * 0.9;
      pot.pour(THREE.MathUtils.smoothstep(pouring, 0.5, 1), pouring >= 1 ? pot.object.position.y - lands : 0);
      if (one.body && one.body.stuff === 'bowl') {
        // The more water, the deeper it lies, until the edge goes under.
        (one.body as { rest: number }).rest = one.kind.slot[1] - 0.044 * filled;
        if (filled >= 1) { one.body = Object.assign(body('fullBowl', one.object.position.y, BED + 0.016), { wet: true }); tank.splash(one.object.position, 0.5); }
      } else if (one.body && one.body.y > BED + 0.02 && Math.random() < dt * 34) bits.bubble(one.object.position.clone().setY(one.object.position.y + BOWL.h * 0.7), 0.12);
    } else if (step === 'ball') { if (later(0.3)) want('ball'); }
    else if (step === 'quiz-key' && state!.settled) want('key');
  }
  /** Blocks on the table, then in the pans; then the heavier side goes down. */
  function weigh(step: string, beat: number, dt: number) {
    const on = step === 'wood' || step === 'iron';
    if (beat > 0 && inBeat > (beat > 1 ? 0 : 0.5)) scales.lifted = Math.min(1, scales.lifted + dt / 1.5);
    const goal = on && scales.lifted >= 1 ? (step === 'wood' ? LEAN : -LEAN) : 0;
    if (reducedMotion) scales.lean = goal;
    else { scales.speed += ((goal - scales.lean) * 14 - scales.speed * 3.4) * dt; scales.lean += scales.speed * dt; }
    balance.lean(scales.lean);
    if (!on) return;
    const share = THREE.MathUtils.smoothstep(scales.lifted, 0, 1);
    for (const side of [0, 1] as const) {
      const from = new THREE.Vector3(BALANCE.x + (side ? 0.34 : -0.34), TABLE + BLOCK / 2, BALANCE.z + 0.2);
      const to = balance.inPan(side);
      const object = side ? waterBlock : ones[step].object;
      object.position.lerpVectors(from, to, share).y += Math.sin(share * Math.PI) * 0.12;
      object.rotation.set(0, 0, 0);
    }
    if (step === 'iron' && beat === 2) { const nail = objects.nail; nail.visible = true; nail.position.set(BALANCE.x + 0.3, TABLE + 0.008, BALANCE.z + 0.12); nail.quaternion.copy(KINDS.nail.lies); }
  }
  /** What the arrow points at while something is explained. */
  function shows(step: string, beat: number): THREE.Vector3 | null {
    const over = (name: Name, up: number) => objects[name].position.clone().add(new THREE.Vector3(0, up, 0));
    // Nothing is pointed at while it is still on its way.
    const there = (name: Name, up: number) => (ones[name].body ? over(name, up) : null);
    // What the guess is about.
    if (isTested(step) && !state!.settled && state!.reached.length === 0) return over(step, step === 'melon' ? 0.13 : step === 'brick' ? 0.06 : 0.03);
    if (step === 'two') return beat === 0 ? there('marigold', 0.05) : there('nail', 0.04);
    if (step === 'heavy') return beat === 1 ? log.position.clone().add(new THREE.Vector3(0, 0.34, 0)) : beat === 2 ? over('nail', 0.04) : null;
    if (step === 'iron' && beat === 2) return over('nail', 0.05);
    if (step === 'air') return beat === 0 ? there('bowl', BOWL.h + 0.03) : null;
    if (step === 'ball') return there('ball', 0.08);
    if (step === 'remember') return beat < 2 ? over('melon', 0.13) : beat === 2 ? over('brick', 0.06) : over('clay', 0.06);
    return null;
  }
  function tag(step: string, beat: number) {
    const show = (id: Parameters<typeof tags.show>[0], on: boolean, place: () => THREE.Vector3) => tags.show(id, on ? place() : null, eye);
    const over = (object: THREE.Object3D, up: number, right = 0) => () => object.position.clone().add(new THREE.Vector3(right, up, 0));
    const calm = (name: Name) => Boolean(ones[name].body) && ones[name].body!.since > 1.3;
    show('wood', step === 'wood', over(objects.wood, 0.115)); show('iron', step === 'iron', over(objects.iron, 0.115));
    show('water', step === 'wood' || step === 'iron', over(waterBlock, 0.115)); show('nail', step === 'iron' && beat === 2, over(objects.nail, 0.02, 0.2));
    show('float', step === 'two' && calm('marigold'), over(objects.marigold, 0.012, 0.15)); show('sink', step === 'two' && beat === 1 && calm('nail'), over(objects.nail, 0.06, 0.16));
    show('up1', pushes.woodUp[0].visible && step === 'push', over(pushes.woodUp[0], -0.035)); show('up2', pushes.ironUp[0].visible && step === 'push', over(pushes.ironUp[0], 0.08, -0.115));
    show('key', step === 'quiz-key' && !state!.settled, over(objects.key, 0.02, 0.17));
    show('air', step === 'air' && beat > 0 && filled < 0.15 && calm('bowl'), over(objects.bowl, 0.065)); show('pot', step === 'air' && pouring >= 1, over(pot.object, 0.08, 0.14));
  }

  // ---------------------------------------------------------------- what the child does
  const LOOSE: Partial<Record<Name, Tool>> = {};
  for (const name of ['melon', 'bangle', 'pencil', 'brick', 'clay'] as const) {
    const { home, waits, low, size } = KINDS[name];
    const wide = Math.min(size, 0.1);
    const hold = ({ position }: { position: THREE.Vector3 }) => { position.y = Math.max(position.y, least(position.x, position.z, low, wide)); };
    const inHand = inRelaxedHand();
    LOOSE[name] = loose({
      id: name, object: objects[name], home: { position: at(home), quaternion: waits.clone() }, size, grip: new THREE.Vector3(),
      inHand: { position: new THREE.Vector3(0, 0, -size * 0.8), quaternion: inHand.quaternion.clone().multiply(waits) }, adjust: hold,
      drag: ray => {
        const place = onSheet(ray, new THREE.Vector3(0, 0, Z + 0.04), new THREE.Vector3(0, 0, 1));
        if (!place) return;
        place.x = THREE.MathUtils.clamp(place.x, X - TANK.wide / 2 + 0.05, 1.5);
        place.y = Math.min(place.y, 1.75);
        hold({ position: place });
        objects[name].position.copy(place);
        objects[name].quaternion.copy(waits);
      },
    });
  }
  const press = () => {
    if (ones.clay.carry || pressed.goal >= 3 || pressed.goal - pressed.now > 0.6) return;
    pressed.goal += 1;
    onHint(pressed.goal < 3 ? 'more' : null);
  };
  const presser: Tool = { id: 'press', object: objects.clay, grip: new THREE.Vector3(), size: 0.07, fixed: { start: press, move: () => undefined } };
  /** The thing in hand in this step, once it may be handled. */
  const subject = (step: string): Name | null => (isTested(step) ? (state!.reached.includes('guess') ? step : null) : step === 'clay' && state!.reached.includes('shape') ? 'clay' : null);

  function seatPixi() {
    if (!state) return;
    const spot = spotIdFor(state, started);
    // On a flat screen the page carries Pixi along with the view.
    const key = screen ? 'screen' : `${spot},${turnedBy}`;
    if (key === seated) return;
    seated = key;
    const [right, up, ahead] = PIXI_BESIDE[spot];
    const a = THREE.MathUtils.degToRad(turnedBy);
    if (screen) seat.position.set(0, 0, 0);
    else seat.position.set(...beside(spot, [right * Math.cos(a) + ahead * Math.sin(a), EYE_HEIGHT + up, ahead * Math.cos(a) - right * Math.sin(a)]));
    const [aside, round, size] = [perch.position.clone(), perch.quaternion.clone(), perch.scale.clone()];
    perch.position.set(0, 0, 0); perch.quaternion.identity(); perch.scale.setScalar(1);
    pixi.placeAt(seat);
    perch.position.copy(aside); perch.quaternion.copy(round); perch.scale.copy(size);
  }

  function animate(one: One, dt: number) {
    const { object, kind } = one;
    if (one.carry) {
      const c = one.carry;
      c.t = Math.min(1, c.t + dt / c.seconds);
      const share = THREE.MathUtils.smoothstep(c.t, 0, 1);
      object.position.copy(c.path.getPoint(share));
      object.quaternion.slerpQuaternions(c.from, c.until, share);
      if (c.t >= 1) { one.carry = null; if (c.to === 'tank') fall(one.name); }
      return;
    }
    const b = one.body;
    if (!b) return;
    const news = move(b, dt, kind.low);
    if (news === 'splash') { tank.splash(object.position, kind.splash); bits.splash(object.position, kind.splash); }
    // A sinking thing takes a little air down with it.
    if (b.wet && b.since < 0.7 && !floats(b.stuff) && b.y > b.rest + 0.02 && Math.random() < dt * 26 * kind.splash) bits.bubble(object.position, kind.size * 0.7);
    const slide = b.wet ? 1 - Math.exp(-dt * 2.6) : 0;
    object.position.x += (kind.slot[0] - object.position.x) * slide;
    object.position.z += (kind.slot[2] - object.position.z) * slide;
    object.position.y = b.y;
    const lies = b.stuff === 'fullBowl' ? turn(-0.2, 0, 0.2) : kind.lies;
    // It turns over slowly on the way down, and rocks a little on the water.
    const rock = floats(b.stuff) && b.wet && !reducedMotion ? 0.022 + 0.13 * Math.exp(-b.since * 1.3) : 0;
    const swing = new THREE.Quaternion().setFromEuler(new THREE.Euler(rock * Math.sin(time * 2.1 + kind.slot[0] * 9), 0, rock * Math.sin(time * 1.6 + kind.slot[0] * 5)));
    object.quaternion.slerp(swing.multiply(lies), b.since > 9 ? 1 : 1 - Math.exp(-dt * (b.stuff === 'fullBowl' ? 1.6 : 5)));
    if (floats(b.stuff) && !reducedMotion) object.position.y += 0.0022 * Math.sin(time * 1.9 + kind.slot[0] * 7);
  }

  enter();
  return {
    root, pixi: pixi.root, perch,
    apply(next: FloatState, begun: boolean) {
      const before = state;
      state = next;
      started = begun;
      const step = stepNow();
      const back = before !== null && next.progress[next.stage] < before.progress[next.stage];
      seatPixi();
      const face: PixiFace = next.notice?.tone === 'error' ? 'careful' : next.notice?.tone === 'success' || !begun || !step ? 'happy' : 'curious';
      pixi.setFace(face);
      const key = `${begun},${next.stage},${step}`;
      // Coming back to a step that was done starts it afresh.
      const afresh = before !== null && key === entered && before.settled && !next.settled;
      if (back || afresh || key !== entered) { entered = key; enter(); }
    },
    arrive(where: THREE.Vector3, isScreen: boolean) { eye.copy(where); screen = isScreen; turnedBy = screen ? 0 : turnedBy; seated = ''; seatPixi(); },
    /** Pixi goes with the boards when the child turns round. */
    turnHost(degrees: number) { turnedBy = screen ? 0 : degrees; seatPixi(); },
    speak: (on: boolean) => pixi.setSpeaking(on),
    press(button: string) {
      if (!state || !started || state.settled) return;
      const step = stepNow();
      if ((button === 'float' || button === 'sink') && isTested(step) && state.reached.length === 0) onReach(step, 'guess');
      else if (button === 'press' && step === 'clay') press();
      else if (button === 'drop') { const name = subject(step); if (name) { onHint(null); hands.drop(); want(name); } }
    },
    /** Shows the child how: it is done for them, as slowly as they would do it. */
    solve() {
      const step = stepNow();
      if (step === 'clay') { pressed.goal = 3; ones.clay.carry = null; if (!ones.clay.body) { ones.clay.object.position.set(...CLAY_AT); want('clay'); } } else if (isTested(step)) want(step);
    },
    tools: () => usable,
    ring: () => target.position.toArray(),
    ringShown: () => target.visible,
    pointing: () => { const { visible, position } = arrow.state(); return visible ? position : null; },
    /** Where each thing is and whether it is in the water, for tests. */
    where: () => Object.fromEntries(NAMES.filter(name => objects[name].visible).map(name => [name, { at: objects[name].position.toArray(), wet: Boolean(ones[name].body?.wet), calm: Boolean(ones[name].body && calmed(ones[name].body!)) }])),
    leans: () => scales.lean,
    /** One step simpler, for a device that cannot keep up. */
    lighten() {
      level += 1;
      if (level === 1) { sun.castShadow = false; for (const one of [materials.wood, materials.iron, materials.brick, materials.melon, materials.bark, materials.clay]) { one.normalMap = null; one.needsUpdate = true; } }
      if (level === 2 && renderer && !renderer.xr.isPresenting) renderer.setPixelRatio(1);
    },
    update(dt: number, camera: THREE.Camera) {
      time += dt;
      shared.time.value = time;
      camera.getWorldPosition(eye);
      camera.getWorldDirection(facing);
      const heading = THREE.MathUtils.radToDeg(Math.atan2(facing.x, -facing.z));
      pixi.update(dt, screen ? perch.localToWorld(pixi.root.position.clone().setZ(pixi.root.position.z + 1)) : eye);
      log.position.set(LOG.x, POND.level - 0.045 + (reducedMotion ? 0 : 0.012 * Math.sin(time * 0.9)), LOG.z);
      log.rotation.x = reducedMotion ? 0 : 0.02 * Math.sin(time * 0.7);
      const step = state && started ? stepNow() : '';
      const beat = state?.beat ?? 0;
      const key = `${step} ${beat}`;
      inBeat = key === beatKey ? inBeat + dt : 0;
      beatKey = key;
      if (step) play(step, beat, dt);
      weigh(step, beat, dt);
      if (pressed.now !== pressed.goal) { pressed.now = approach(pressed.now, pressed.goal, dt * 2.4); clay.press(pressed.now); }

      // ---- a thing the child holds, and lets go
      const name = step && !state!.settled ? subject(step) : null;
      const held = hands.held;
      const free = name && !ones[name].body && !ones[name].carry;
      if (holding && !held && name && holding === LOOSE[name] && free) {
        const { x, z } = objects[name].position;
        if (overTank(x, z, 0.02)) { const p = objects[name].position; p.x = THREE.MathUtils.clamp(p.x, X - 0.48, X + 0.48); p.z = THREE.MathUtils.clamp(p.z, Z - 0.15, Z + 0.15); fall(name); onHint(null); }
        else { if (objects[name].position.distanceTo(holding.loose!.home.position) > 0.12) onHint('over'); hands.glide(holding, holding.loose!.home); }
      }
      if (held && held !== holding) onHint(null);
      holding = held;
      for (const one of Object.values(ones)) animate(one, dt);
      tank.keepOut(0, objects.bowl.visible && ones.bowl.body?.stuff === 'bowl' && ones.bowl.body.wet ? objects.bowl.position : null, BOWL.r * 0.93);
      tank.keepOut(1, objects.clay.visible && ones.clay.body?.wet && pressed.now >= 2.9 ? objects.clay.position : null, BOAT.r * BOAT.long * 0.95, BOAT.r * 0.92);
      bits.update(dt);
      tag(step, beat);

      // ---- what to do next
      usable = free && !ones[name].body && !ones[name].carry ? [LOOSE[name]!] : step === 'clay' && !state!.settled && !state!.reached.includes('shape') && pressed.goal < 3 && !ones.clay.carry ? [presser] : [];
      hands.setTools(usable);
      ring.visible = target.visible = false;
      const falling = Boolean(name && !free);
      const pressing = step === 'clay' && !state!.settled && !name;
      let goal: THREE.Vector3 | null = null;
      let thing: THREE.Object3D | null = null;
      if (name || pressing) {
        const [id, object] = [name ? 'drop' : 'press', name ? objects[name] : objects.clay];
        const act: Act = falling || (pressing && pressed.goal >= 3) ? 'aim' : actOf({ id, thing: object, to: name ? new THREE.Vector3(KINDS[name].slot[0], TOP, KINDS[name].slot[2]) : undefined }, held !== null && name !== null, screen);
        const place = act === 'bring' ? new THREE.Vector3(KINDS[name!].slot[0], TOP, KINDS[name!].slot[2]) : object.position;
        const turned = screen ? 0 : ((THREE.MathUtils.radToDeg(Math.atan2(place.x - eye.x, -(place.z - eye.z))) - heading + 900) % 360) - 180;
        const side = Math.abs(turned) > (told?.side ? 28 : 42) ? (turned < 0 ? 'left' as const : 'right' as const) : undefined;
        if (told?.step !== step || told.id !== id || told.act !== act || told.side !== side) onDoing(told = { step, id, act, side });
        if (act === 'take' && !ones.clay.carry && !hands.gliding()) thing = object;
        if (act === 'bring') {
          goal = place.clone().add(new THREE.Vector3(0, 0.15, 0));
          target.visible = true;
          target.position.copy(place).y += 0.006;
          target.scale.setScalar(0.11 * (reducedMotion ? 1 : 1 + 0.05 * Math.sin(time * 4)));
        }
      } else if (told) onDoing(told = null);
      if (thing) {
        const one = name ? KINDS[name] : { size: 0.08, low: 0.05 };
        goal = thing.position.clone().add(new THREE.Vector3(0, name === 'melon' ? 0.12 : name === 'bangle' || name === 'pencil' ? 0.02 : 0.06, 0));
        ring.visible = true;
        ring.position.copy(thing.position);
        ring.scale.setScalar(one.size * (name === 'melon' ? 1.15 : 1.3));
        ring.quaternion.copy(camera.getWorldQuaternion(new THREE.Quaternion()));
      }
      goal ??= step ? shows(step, beat) : null;
      // Nothing is pointed at while it is being carried.
      if (goal) mark.position.copy(goal);
      arrow.point(goal ? mark : null);
      arrow.update(dt);
      arrow.object.scale.setScalar(THREE.MathUtils.clamp((arrow.object.position.distanceTo(eye) + (screen ? 0.3 : 0)) * 0.5, 0.5, 5));

      // ---- what was reached
      if (!state || !started || state.settled || RULES.current(state)?.kind !== 'do') return;
      const once = (reached: string) => { if (told3 !== `${step} ${reached}`) { told3 = `${step} ${reached}`; trying = 0; hands.cheer(); onReach(step, reached); } };
      if (pressing && pressed.now >= 3) { once('shape'); return; }
      const fell = name ? ones[name].body : null;
      // It has been seen to stay up, or to lie on the bottom.
      if (fell?.wet && ((fell.since > 1.3 && calmed(fell)) || fell.since > 3)) { once('drop'); return; }
      const before = trying;
      trying += dt;
      if (trying >= HELP_AFTER && before < HELP_AFTER) onNeedHelp();
    },
    dispose() {
      arrow.dispose();
      pixi.dispose();
      tags.dispose();
      shine?.dispose();
      sand.dispose();
      shared.ripples.value.dispose();
      for (const one of [near, ground, far, paint, bumps]) one?.dispose();
      disposeObjectTree(root);
      root.removeFromParent();
    },
  };
}
export type FloatScene = Awaited<ReturnType<typeof createFloatScene>>;
