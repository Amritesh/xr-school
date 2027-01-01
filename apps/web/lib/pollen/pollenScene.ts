import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Hands, Tool } from '../hands/handTools';
import { actOf, type Live, type View } from '../light-stops/parts';
import { calm, createCloseUps, type LookLevel } from '../lesson/closeUps';
import type { Vec3 } from '../optics/rays';
import { createPixi, type PixiFace } from '../pixi/pixi';
import type { BoardPlace } from '../vr/lessonBoards';
import { disposeObjectTree, type GlbAssetLoader } from '../world-builder/glbAssets';
import { createGuideArrow } from '../world-builder/guideArrow';
import type { PollenTools, Stop } from './parts';
import { RULES, type PollenState } from './pollenLesson';
import { beside, GROUND, PLACES, SUN, type SpotId } from './pollenPlaces';
import type { Doing } from './pollenView';
import { createActivityStop } from './stops/activity';
import { createCarriersStop } from './stops/carriers';
import { createFlowerStop } from './stops/flower';
import { createGrowStop } from './stops/grow';
import { createInsideStop } from './stops/inside';
import { createFoliage, createSprays, foliageMaterial } from './foliage';
import { createKindsStop } from './stops/kinds';
import { createNotesStop } from './stops/notes';
import { createVineStop } from './stops/vine';

export const GARDEN_URL = '/models/plant-pollination/pollination-garden.glb';
const MODELS = '/models/plant-pollination';
/** The finer copies for what the child looks at closely. They come after the garden is on show. */
const CLOSE_UPS = { models: `${MODELS}/close-ups.glb`, picture: `${MODELS}/close-ups.webp`, smallPicture: `${MODELS}/close-ups-small.webp`, bumps: `${MODELS}/close-ups-bumps.webp` };
const FINE: Readonly<Record<string, string>> = { Big_Petals: 'Big_Petals', Big_Anthers: 'Big_Anthers', Big_Stigma: 'Big_Stigma', Cut_Petals: 'Cut_Petals', Cut_Stigma: 'Cut_Stigma', FemaleFlower: 'FemaleFlower', Leaf: 'Leaf', Pumpkin: 'Pumpkin', YoungPumpkin: 'YoungPumpkin', NetFlowers: 'Close_NetFlowers' };
/** Standing eye height the pictures were made for. */
export const EYE_HEIGHT = 1.5;
/** Every named model the stops ask for, with the size and colour of the plain ball that stands in for it offline. */
export const PIECES: Readonly<Record<string, readonly [size: number, colour: number]>> = {
  Big_Petals: [0.2, 0xd81f33], Big_Anthers: [0.06, 0xffb81f], Big_Stigma: [0.03, 0xb80f22], Big_Ovary: [0.05, 0xe9f0c0], Big_Stand: [0.1, 0xb07a42],
  Cut_Petals: [0.1, 0xf5a21f], Cut_Stigma: [0.04, 0xf08a1c], Cut_Ovary: [0.07, 0xe6ee9a], Cut_Ovules: [0.05, 0xffffff], Cut_Green: [0.03, 0x4f9a3a],
  Leaf: [0.12, 0x3c8a34], Pumpkin: [0.2, 0xf28a1c], YoungPumpkin: [0.07, 0xe0b040], FemaleFlower: [0.05, 0xffc21a], DryFlower: [0.017, 0xb07a22], NetFlowers: [0.05, 0xffc21a],
  Brush: [0.012, 0x1f5fd0], Brush_Pollen: [0.008, 0xffc21a], DayWheel: [0.13, 0x1f5fd0], RedStem: [0.08, 0xd81f33], YellowStem: [0.08, 0xffd21f],
  Bee_Body: [0.007, 0xc98a1e], Bee_Pollen: [0.004, 0xffd21f], Bee_WingLeft: [0.004, 0xffffff], Bee_WingRight: [0.004, 0xffffff],
  Butterfly_Body: [0.006, 0x222222], Butterfly_WingLeft: [0.015, 0xf07a1c], Butterfly_WingRight: [0.015, 0xf07a1c], Sunbird: [0.04, 0x3a2a8a], Sunbird_Pollen: [0.01, 0xffd21f],
};
/** Where those that are not made about their own middle stand. */
const SET: Readonly<Record<string, Vec3>> = {
  Big_Petals: PLACES.big_petal, Big_Anthers: PLACES.big_anther, Big_Stigma: PLACES.big_stigma, Big_Ovary: PLACES.big_ovary, Big_Stand: [PLACES.big[0], 0.2, PLACES.big[2]],
  Cut_Petals: PLACES.cut_stigma, Cut_Stigma: PLACES.cut_stigma, Cut_Ovary: PLACES.cut_ovary, Cut_Ovules: PLACES.cut_ovary, Cut_Green: [PLACES.cut_ovary[0], 0.95, PLACES.cut_ovary[2]], NetFlowers: PLACES.dab2,
};
/** Simple shapes that stand in when the model does not load, so every stop can still be played. */
function plainGarden(): THREE.Group {
  const group = new THREE.Group();
  const add = (name: string, geometry: THREE.BufferGeometry, colour: number) => {
    const tint = new THREE.Color(colour).toArray();
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: geometry.getAttribute('position').count }, () => tint).flat(), 3));
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
    mesh.name = name;
    group.add(mesh);
  };
  add('Ground', new THREE.BoxGeometry(60, 0.2, 60).translate(0, -0.1, -5), 0x5fa83a);
  add('Garden_Middle', new THREE.BoxGeometry(1.4, 0.82, 0.6).translate(PLACES.table[0] + 0.12, 0.41, PLACES.table[2]), 0xb07a42);
  for (const [name, [size, colour]] of Object.entries(PIECES)) add(name, new THREE.SphereGeometry(size, 10, 8).translate(...(SET[name] ?? [0, 0, 0])), colour);
  return group;
}

function skyDome(): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(400, 24, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      vertexShader: 'varying vec3 vAt; void main() { vAt = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      // The sky of the approved pictures: pale at the edge, deep blue overhead.
      fragmentShader: `
        varying vec3 vAt;
        void main() {
          float h = max(0.0, normalize(vAt).y);
          vec3 low = vec3(0.521, 0.791, 0.930), mid = vec3(0.072, 0.347, 0.745), high = vec3(0.007, 0.100, 0.479);
          gl_FragColor = vec4(h < 0.24 ? mix(low, mid, h / 0.24) : mix(mid, high, min(1.0, (h - 0.24) / 0.51)), 1.0);
          #include <colorspace_fragment>
        }`,
    }),
  );
  mesh.name = 'sky';
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  mesh.raycast = () => undefined;
  return mesh;
}

/** The net as fine lines. Opened, the front lifts and hangs rolled up under the ridge. */
function createNet() {
  const [wide, deep, high, cell] = [2.86, 2.16, 1.05, 0.055];
  const [x0, , z0] = PLACES.net;
  const arch = (v: number): [number, number] => [0.06 + high * Math.sin(Math.PI * v) ** 0.62, z0 + (Math.cos(Math.PI * v) * deep) / 2];
  const [across, along] = [Math.round(wide / cell), Math.round((deep + 2 * high) / cell)];
  const build = (open: boolean) => {
    const at: number[] = [];
    const line = (a: Vec3, b: Vec3) => {
      const [x, z] = [(a[0] + b[0]) / 2 - x0, (a[2] + b[2]) / 2 - z0];
      if (!open || z < 0.1 || Math.abs(x) > 0.95) at.push(...a, ...b);
    };
    const point = (i: number, k: number): Vec3 => [x0 + (i / across - 0.5) * wide, ...arch(k / along)];
    for (let i = 0; i <= across; i += 1) for (let k = 0; k < along; k += 1) line(point(i, k), point(i, k + 1));
    for (let k = 1; k < along; k += 1) for (let i = 0; i < across; i += 1) line(point(i, k), point(i + 1, k));
    for (const side of [0, across]) {
      const rows = Math.round(high / cell);
      for (let k = 1; k < along; k += 1) { const [x, y, z] = point(side, k); at.push(x, 0.06, z, x, y, z); }
      for (let r = 1; r < rows; r += 1) for (let k = 0; k < along; k += 1) {
        const [a, b] = [point(side, k), point(side, k + 1)];
        const y = 0.06 + r * cell;
        if (Math.min(a[1], b[1]) > y) at.push(a[0], y, a[2], b[0], y, b[2]);
      }
    }
    return new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3)), threads);
  };
  const threads = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.62, depthWrite: false });
  const [shut, open] = [build(false), build(true)];
  const white = new THREE.MeshLambertMaterial({ color: 0xf4f6fa });
  const hoops = Array.from({ length: 4 }, (_, i) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 15 }, (_x, k) => { const [y, z] = arch(k / 14); return new THREE.Vector3(x0 + (i / 3 - 0.5) * wide, y, z); })), 40, 0.011, 7));
  const ridge = new THREE.CylinderGeometry(0.009, 0.009, wide, 7).rotateZ(Math.PI / 2).translate(x0, 0.06 + high, z0);
  const frame = new THREE.Mesh(mergeGeometries([...hoops, ridge])!, white);
  const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 1.9, 14).rotateZ(Math.PI / 2).translate(x0, high + 0.02, z0 + 0.16), white);
  const object = new THREE.Group();
  object.add(shut, open, frame, roll);
  object.traverse(node => { node.raycast = () => undefined; });
  const setOpen = (on: boolean) => { shut.visible = !on; open.visible = roll.visible = on; };
  setOpen(false);
  return { object, setOpen };
}

const { stepDone } = RULES;
/** Which place each step belongs to. One place may have several views on a flat screen, but in a headset the child stands still there. */
const PLACE_OF: Readonly<Record<string, SpotId>> = { hello: 'vine', round: 'grow', plants: 'vine', today: 'vine', parts: 'flower', pollination: 'flower', bee: 'pair', others: 'others', kinds: 'kinds', inside: 'table', cycle: 'grow', remember: 'notes' };
/** Which place the child stands at. The opening view shows before the lesson starts. */
export function spotIdFor(state: PollenState, started: boolean): SpotId {
  if (!started) return 'opening';
  const step = RULES.current(state);
  return step ? PLACE_OF[step.id] ?? 'activity' : 'notes';
}

/** Buttons that move the same thing a little further. */
const NUDGES = new Set(['down']);
/** Pixi beside the child's view: metres to the right, from eye level, and ahead. */
const PIXI_BESIDE: Record<SpotId, Vec3> = {
  opening: [0.1, 0.1, 1.6], vine: [0.05, -0.62, 3.2], flower: [0.52, 0.02, 1.0], pair: [-0.2, -0.5, 1.9], others: [0.62, 0.1, 1.6],
  grow: [0.74, 0.02, 1.35], kinds: [0.8, 0.02, 1.35], table: [-0.62, 0.22, 1.25], activity: [-0.6, -0.1, 1.2], notes: [-0.98, -0.05, 1.5],
};
/** Where the two lesson boards stand in a headset: outside everything the child looks at or handles at that place. */
export const BOARDS_BESIDE: Record<SpotId, BoardPlace> = {
  opening: { left: 52, right: 52, far: 1.25 }, vine: { left: 58, right: 60, far: 1.3 }, flower: { left: 54, right: 58, far: 1.25, note: { up: 27, far: 0.6 } },
  pair: { left: 52, right: 56, far: 1.25 }, others: { left: 62, right: 62, far: 1.3, note: { up: 25, far: 0.6 } }, grow: { left: 56, right: 60, far: 1.25 }, kinds: { left: 58, right: 62, far: 1.25 }, table: { left: 56, right: 62, far: 1.3 },
  activity: { left: 54, right: 58, far: 1.25 }, notes: { left: 58, right: 62, far: 1.25 },
};
/** A goal must stay true this long, so passing through it by accident does not count. */
const HOLD = 0.5;
/** Advice is given only when it has been needed for a while. */
const HINT_AFTER = 0.9;
/** Once advice is on show it must keep up with quick presses of the buttons. */
const HINT_AGAIN = 0.5;
/** Help is offered to a child who has been trying for this long. */
export const HELP_AFTER = 25;

export interface PollenSceneOptions {
  readonly reducedMotion: boolean;
  readonly hands: Hands;
  /** Without it, as in the unit tests, only the simple garden is shown. */
  readonly renderer?: THREE.WebGLRenderer;
  readonly onDiagnostic?: (message: string) => void;
  onReach(step: string, goal: string): void;
  onHint(hint: string | null): void;
  onNeedHelp(): void;
  /** What the child is to do this very moment, for the short pop-up. */
  onDoing(doing: Doing | null): void;
}

export async function createPollenScene(scene: THREE.Scene, assets: GlbAssetLoader, { reducedMotion, hands, renderer, onDiagnostic, onReach, onHint, onNeedHelp, onDoing }: PollenSceneOptions) {
  const root = new THREE.Group();
  root.name = 'plant-pollination';
  scene.add(root);

  const loaded = await assets.loadOrFallback(GARDEN_URL, plainGarden, onDiagnostic);
  // The garden's own light is in its colours.
  const baked = calm(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, name: 'MAT_VC_Baked' }));
  const grain = renderer ? new THREE.TextureLoader().load(`${MODELS}/ground-grain.webp`) : undefined;
  if (grain) { grain.wrapS = grain.wrapT = THREE.MirroredRepeatWrapping; grain.anisotropy = 4; }
  const lit = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, name: 'MAT_VC_Lit' });
  const pieces = new Map<string, THREE.Mesh>();
  const still = new THREE.Group();
  loaded.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  loaded.traverse(node => { if ((node as THREE.Mesh).isMesh) meshes.push(node as THREE.Mesh); });
  for (const mesh of meshes) {
    const name = mesh.name in PIECES || !mesh.parent?.name ? mesh.name : mesh.parent.name in PIECES ? mesh.parent.name : mesh.name;
    const own = mesh.material as THREE.MeshStandardMaterial;
    mesh.applyMatrix4(new THREE.Matrix4());
    mesh.matrixWorld.decompose(mesh.position, mesh.quaternion, mesh.scale);
    mesh.raycast = () => undefined;
    if (name in PIECES) { mesh.geometry.computeVertexNormals(); mesh.material = lit; pieces.set(name, mesh); }
    else { mesh.material = own.map ? calm(new THREE.MeshBasicMaterial({ map: own.map, side: THREE.DoubleSide, name: 'Ground' }), grain) : baked; if (own.map) own.map.anisotropy = 8; still.add(mesh); }
    own.dispose();
  }
  root.add(still);
  const leaves = renderer ? foliageMaterial() : null;
  if (leaves) root.add(createFoliage(leaves));
  const fill = new THREE.HemisphereLight(0xdcecff, 0x7f8f5a, 1.7);
  const sun = new THREE.DirectionalLight(0xffedcc, 2.5);
  // It looks at the two pumpkin beds, whose shadows are drawn once.
  sun.target.position.set(0, 0.3, PLACES.open[2]);
  sun.position.set(...SUN).normalize().multiplyScalar(8).add(sun.target.position);
  sun.castShadow = Boolean(renderer);
  sun.shadow.mapSize.set(2048, 1024);
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.01;
  Object.assign(sun.shadow.camera, { left: -3.5, right: 3.5, top: 2.2, bottom: -2.2, near: 1, far: 15 });
  if (renderer) { renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false; }
  const closeUps = renderer ? createCloseUps({ renderer, assets, files: CLOSE_UPS, sun, onDiagnostic }) : null;
  if (closeUps) root.add(closeUps.group);
  const copyOf = (name: string, plain: boolean) => {
    const group = new THREE.Group();
    const model = pieces.get(name);
    if (model) {
      const copy = model.clone();
      group.add(copy);
      if (name in FINE && !plain) closeUps?.swap(FINE[name]!, copy);
    } else onDiagnostic?.(`pollination-garden: missing node ${name}`);
    return group;
  };
  const piece = (name: string) => copyOf(name, false);
  const plainPiece = (name: string) => copyOf(name, true);
  const net = createNet();
  const netFlowers = piece('NetFlowers');
  root.add(skyDome(), fill, sun, sun.target, net.object, netFlowers);

  /** Moves Pixi aside on a flat screen, where a card would cover them. */
  const perch = new THREE.Group();
  root.add(perch);
  const step = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1, 0.5), new THREE.MeshLambertMaterial({ color: 0xb9793f }));
  step.name = 'WoodenStep';
  step.visible = false;
  root.add(step);
  const pixi = await createPixi(perch, assets, { reducedMotion, onDiagnostic });
  let humming = false;
  const tools: PollenTools = { hands, reducedMotion, piece, plainPiece, sprays: leaves ? places => createSprays(places, leaves) : undefined, hum: () => { humming = true; } };
  const carriers = createCarriersStop(tools);
  const stops: Record<Exclude<SpotId, 'opening'>, Stop> = {
    vine: createVineStop(tools), flower: createFlowerStop(tools), pair: carriers, others: carriers, table: createInsideStop(tools), grow: createGrowStop(tools), kinds: createKindsStop(tools), activity: createActivityStop(tools), notes: createNotesStop(tools),
  };
  const everyStop = [...new Set(Object.values(stops))];
  for (const stop of everyStop) root.add(stop.group);
  const stopOf = (now: PollenState): Stop => stops[spotIdFor(now, true) as keyof typeof stops];

  const seat = new THREE.Object3D();
  root.add(seat);
  const arrow = createGuideArrow({ reducedMotion, size: 0.6, lift: 0.01 });
  root.add(arrow.object);
  // Round the thing under the pointer or within reach, so the child knows it can be taken.
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.055, 8, 44), new THREE.MeshBasicMaterial({ color: 0xffc300, depthTest: false, transparent: true }));
  ring.renderOrder = 60;
  ring.raycast = () => undefined;
  ring.visible = false;
  // Where to bring what is in the hand: a dashed ring, so it is never taken for a thing.
  const target = new THREE.Mesh(
    mergeGeometries(Array.from({ length: 10 }, (_, i) => new THREE.TorusGeometry(1, 0.05, 6, 6, Math.PI / 8).rotateZ((i * Math.PI) / 5)))!,
    new THREE.MeshBasicMaterial({ color: 0xffc300, depthTest: false, transparent: true }),
  );
  target.renderOrder = 61;
  target.raycast = () => undefined;
  target.visible = false;
  /** What the arrow stands over when it points at a place and not at a thing. */
  const mark = new THREE.Object3D();
  root.add(ring, target, mark);

  let state: PollenState | null = null;
  let started = false;
  let seated = '';
  let entered = '';
  let time = 0;
  let trying = 0;
  /** Hints wait until the child has handled something in this step. */
  let handled = false;
  let advised = false;
  let steady = { goal: '', for: 0, hint: '', hinted: 0 };
  let usable: readonly Tool[] = [];
  let holding: Tool | null = null;
  let told: Doing | null = null;
  let heading = 0;
  let screen = true;
  const eye = new THREE.Vector3(0, GROUND + EYE_HEIGHT, 1);
  const facing = new THREE.Vector3();

  let lens: THREE.Camera | null = null;
  const inView = (place: THREE.Vector3) => {
    const { x, y, z } = place.clone().project(lens!);
    return Math.abs(x) < 1 && Math.abs(y) < 1 && z < 1;
  };
  const viewNow = (dt: number): View => {
    const now = state!;
    const step = RULES.current(now)?.id ?? '';
    return { step, reached: now.reached, beat: now.beat, settled: now.settled, answers: now.answers, done: id => stepDone(now, id), eye, heading, screen, inView, dt, time };
  };

  /** Pixi's place for a view of one activity on a flat screen; null for the usual place at the stop. */
  let hosted: THREE.Vector3 | null = null;
  function seatPixi(spot: SpotId) {
    const key = `${spot},${screen},${hosted?.toArray().join() ?? ''}`;
    if (key === seated) return;
    seated = key;
    const [right, up, ahead] = PIXI_BESIDE[spot];
    if (hosted) seat.position.copy(hosted);
    else seat.position.set(...beside(spot, [right, EYE_HEIGHT + up, ahead]));
    // The seat is where Pixi belongs before they float aside, so the shift must not count twice.
    const [aside, size] = [perch.position.clone(), perch.scale.x];
    perch.position.set(0, 0, 0);
    perch.scale.setScalar(1);
    pixi.placeAt(seat);
    perch.position.copy(aside);
    perch.scale.setScalar(size);
  }

  /** Goes to the step in hand, and sets its things out. */
  function enter() {
    if (!state || !started) return;
    const view = viewNow(0);
    const stop = stopOf(state);
    // A thing that is no longer needed must not stay in the light.
    if (hands.held && !stop.tools?.(view).includes(hands.held)) hands.drop();
    stop.enter(view);
    steady = { goal: '', for: 0, hint: '', hinted: 0 };
    trying = 0;
    handled = advised = false;
  }

  return {
    root,
    apply(next: PollenState, begun: boolean) {
      const before = state;
      state = next;
      const back = before !== null && next.progress[next.stage] < before.progress[next.stage];
      started = begun;
      const step = RULES.current(next)?.id ?? '';
      const spot = spotIdFor(next, begun);
      for (const stop of everyStop) stop.group.visible = begun && stop === stopOf(next);
      // Pixi opens the net for the child. Later the flowers are gone, and there is a pumpkin.
      net.setOpen(begun && stepDone(next, 'plan'));
      netFlowers.visible = !(begun && stepDone(next, 'tube'));
      seatPixi(spot);
      const face: PixiFace = next.notice?.tone === 'error' ? 'careful' : next.notice?.tone === 'success' || !begun || !step ? 'happy' : 'curious';
      pixi.setFace(face);
      const key = `${begun},${next.stage},${step}`;
      if (back || key !== entered) {
        entered = key;
        enter();
      }
    },
    /** Sets the stop out again for the child's own height, once they stand there. */
    arrive(at: THREE.Vector3, isScreen: boolean) {
      eye.copy(at);
      screen = isScreen;
      seated = '';
      if (state) seatPixi(spotIdFor(state, started));
      enter();
    },
    pixi: pixi.root, perch,
    /** Brings the finer copies of what is close. The lesson can go on meanwhile. */
    async refine(start: { level: LookLevel; small: boolean }, camera: THREE.Camera): Promise<boolean> {
      const bed = (name: string, fine: string, at: Vec3) => { const simple = still.getObjectByName(name); return simple ? [{ simple, fine, at: new THREE.Vector3(...at) }] : []; };
      return closeUps?.load([...bed('Garden_BedOpen', 'Close_Open', PLACES.open), ...bed('Garden_BedNet', 'Close_Net', PLACES.net)], start, scene, camera) ?? false;
    },
    /** One step simpler, for a device that cannot keep up. */
    lighten: () => closeUps?.lighten(),
    look: () => closeUps?.level ?? 2,
    setLook: (level: LookLevel) => closeUps?.setLevel(level),
    /** The wooden step a smaller child stands on, `high` metres off the ground; none at 0. */
    raise(floor: Vec3, high: number) {
      step.visible = high > 0;
      step.scale.y = Math.max(high, 0.01);
      step.position.set(floor[0], high / 2, floor[2] + 0.05);
    },
    host(place: THREE.Vector3 | null) { hosted = place; if (state) seatPixi(spotIdFor(state, started)); },
    speak: (on: boolean) => pixi.setSpeaking(on),
    press(button: string) {
      handled = true;
      if (!state || !started) return;
      stopOf(state).press?.(button, viewNow(0));
      // Another thing is on its way, so advice about the last one goes.
      if (!NUDGES.has(button)) { onHint(null); steady = { goal: '', for: 0, hint: '', hinted: 0 }; }
    },
    solve() { if (state && started) stopOf(state).solve?.(viewNow(0)); },
    tools: () => usable,
    /** Where the dashed ring is, for tests. */
    ring: () => target.position.toArray(),
    ringShown: () => target.visible,
    /** Whether a bee is flying now, for its soft sound. */
    humming: () => humming,
    /** The place the arrow points at, or null when it is hidden. */
    pointing: () => { const { visible, position } = arrow.state(); return visible ? position : null; },
    /** Moves everything on, then reports what light really did. */
    update(dt: number, camera: THREE.Camera) {
      time += dt;
      humming = false;
      lens = camera;
      camera.getWorldPosition(eye);
      closeUps?.update(eye);
      camera.getWorldDirection(facing);
      heading = THREE.MathUtils.radToDeg(Math.atan2(facing.x, -facing.z));
      pixi.update(dt, eye);
      ring.visible = false;
      if (!state || !started) { target.visible = false; if (told) onDoing(told = null); arrow.point(null); arrow.update(dt); hands.setTools([]); usable = []; return; }
      const view = viewNow(dt);
      const stop = stopOf(state);
      usable = stop.tools?.(view) ?? [];
      hands.setTools(usable);
      const live: Live = stop.frame(view);
      const held = hands.held;
      if (held) handled = true;
      if (held && held !== holding) { if (holding) onHint(null); holding = held; }
      const busy = hands.gliding() || Boolean(live.goal && !state.reached.includes(live.goal));
      const guide = state.settled || !view.step ? null : stop.guide?.(view) ?? null;
      const act = guide && actOf(guide, held !== null, screen, told?.step === view.step && told.id === guide.id ? told.act : undefined);
      // Something always points the way: first at the thing, then at where it goes, then at what to aim for.
      const goal = act === 'aim' ? guide!.aim : act === 'bring' ? guide!.to : act === 'take' && !guide!.thing ? guide!.from ?? guide!.to : undefined;
      // What waits beside the child is out of a headset's view, so the words say which way to look.
      const spotted = guide?.look ?? goal ?? (act === 'take' ? guide!.thing?.getWorldPosition(new THREE.Vector3()) : undefined);
      const turned = spotted && !screen ? ((THREE.MathUtils.radToDeg(Math.atan2(spotted.x - eye.x, -(spotted.z - eye.z))) - heading + 900) % 360) - 180 : 0;
      const side = Math.abs(turned) > (told?.side ? 28 : 42) ? (turned < 0 ? 'left' as const : 'right' as const) : undefined;
      // Words follow what the child does, but not every flicker of it.
      if (!guide) { if (told) onDoing(told = null); }
      else if (!busy && (told?.step !== view.step || told.id !== guide.id || told.act !== act || told.side !== side)) {
        // Advice about the part before would now say something else than the pop-up.
        if (told?.step === view.step && (told.id !== guide.id || told.act !== act)) { onHint(null); advised = false; steady = { ...steady, hint: '', hinted: 0 }; }
        onDoing(told = { step: view.step, id: guide.id, act: act!, side });
      }
      const size = act === 'aim' ? 0 : guide?.size ?? 0;
      if (goal) mark.position.copy(goal).y += act === 'aim' ? 0.16 : size;
      // While Pixi explains, the arrow shows what they talk about.
      const shownNow = view.step && !guide ? stop.show?.(view) ?? null : null;
      if (shownNow) mark.position.copy(shownNow);
      arrow.point(shownNow ? mark : !guide || busy ? null : goal ? mark : act === 'take' ? guide.thing : null);
      arrow.update(dt);
      // Larger when it is far away, so that it looks the same size everywhere.
      const away = arrow.object.position.distanceTo(eye) + (screen ? 0.8 : 0);
      arrow.object.scale.setScalar(THREE.MathUtils.clamp(away * 0.5, 0.65, 5));
      const towards = camera.getWorldQuaternion(new THREE.Quaternion());
      target.visible = !busy && size > 0 && Boolean(guide?.to) && act !== null && act !== 'aim';
      if (target.visible) {
        target.position.copy(guide!.to!);
        target.scale.setScalar(size * (reducedMotion ? 1 : 1 + 0.05 * Math.sin(time * 4)));
        target.quaternion.copy(towards);
      }
      // Round what can be taken: the thing under the pointer, or else the one the arrow points at.
      const over = busy || state.settled || (held && act !== 'take') ? null : hands.hovers()[0] ?? (act === 'take' && guide?.thing ? usable.find(({ object }) => object === guide.thing) ?? (usable.length === 1 ? usable[0] : undefined) : undefined);
      ring.visible = Boolean(over);
      if (over) {
        ring.position.copy(over.grip).applyQuaternion(over.object.quaternion).add(over.object.position);
        ring.scale.setScalar(over.mark ?? (over.loose ? Math.min(0.055, over.size) : over.size * 1.1));
        ring.quaternion.copy(towards);
      }
      const step = RULES.current(state);
      if (step?.kind !== 'do' || state.settled) return;
      if (live.goal && !state.reached.includes(live.goal)) {
        steady = steady.goal === live.goal ? { ...steady, for: steady.for + dt } : { goal: live.goal, for: 0, hint: '', hinted: 0 };
        if (steady.for >= (live.hold ?? HOLD)) {
          const { goal } = live;
          steady = { goal: '', for: 0, hint: '', hinted: 0 };
          // The next part has its own things to handle first.
          handled = advised = false;
          hands.cheer();
          onReach(step.id, goal);
          return;
        }
      } else if (live.hint && !hands.gliding()) {
        steady = steady.hint === live.hint ? { ...steady, goal: '', for: 0, hinted: steady.hinted + dt } : { goal: '', for: 0, hint: live.hint, hinted: 0 };
        const wait = advised ? HINT_AGAIN : HINT_AFTER;
        if (steady.hinted >= wait && steady.hinted - dt < wait && handled) { advised = true; onHint(live.hint); }
      } else if (!live.hint || live.goal) steady = { goal: '', for: 0, hint: '', hinted: 0 };
      const before = trying;
      trying += dt;
      if (trying >= HELP_AFTER && before < HELP_AFTER) onNeedHelp();
    },
    dispose() {
      closeUps?.dispose();
      grain?.dispose();
      arrow.dispose();
      pixi.dispose();
      for (const stop of everyStop) stop.dispose?.();
      for (const model of pieces.values()) model.geometry.dispose();
      lit.dispose();
      disposeObjectTree(root);
      root.removeFromParent();
    },
  };
}
export type PollenScene = Awaited<ReturnType<typeof createPollenScene>>;
