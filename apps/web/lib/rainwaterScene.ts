import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { isAssemblySolved, nextStackSocket } from '@xr-school/simulation-runtime';
import {
  RAINWATER_GOAL_LITRES,
  RAINWATER_STAGES,
  SUMMER_NEEDS,
  savedLitres,
  spillingSockets,
  storedLitres,
  waterIsClear,
  type AssemblyStageId,
  type RainwaterStageId,
  type RainwaterState,
} from './rainwaterLesson';
import { DRY_FIELD_ID, FLUSH_VALVE_ID, RAINDROP_ID } from './rainwaterGuide';
import { STORM, stormResult, type StormState, type StormTarget } from './rainwaterStorm';
import { createGuideArrow } from './world-builder/guideArrow';
import { createPixi, type PixiFace } from './pixi/pixi';
import { disposeObjectTree, type GlbAssetLoader } from './world-builder/glbAssets';
import { createStylizedLighting, type StylizedMood } from './world-builder/stylizedKit';
import {
  createDropletPool,
  createFillVolume,
  createFlowRibbon,
} from './world-builder/waterEffects';

const MODELS = '/models/rainwater';
const EAVE_Y = 2.6;
const EAVE_Z = 2.46;
const TANK = new THREE.Vector3(3.05, 0.41, EAVE_Z);
const TANK_TOP_Y = 1.41;
const PIPE_OUTLET_Y = 1.98;
const HOUSE_FILL_SECONDS = 8;
const SCHOOL_FILL_SECONDS = 4;
const CLEARING_SECONDS = 2.5;
const DRAIN_SECONDS = 2;
const DIRTY_CLARITY = 0.15;
/** How full the first, dirty rain makes the house tank: enough to see it is brown. */
const DIRTY_FILL = 0.45;
const RAIN_PER_SECOND = 130;
const STORM_RAIN_PER_SECOND = 320;
const SPILL_INTERVAL_SECONDS = 0.05;
const LOST_COUNT_SECONDS = 6;
const CHEER_SECONDS = 2.2;
const SETTLE_SECONDS = 3;
const VALVE_POSITION = new THREE.Vector3(2.42, 1.72, 2.56);
const SCHOOL = new THREE.Vector3(-10, 0, -0.5);
const SCHOOL_GUTTER = new THREE.Vector3(-10, 3.26, 2.13);
const SCHOOL_PIPE = new THREE.Vector3(-5.3, 2.15, 2.13);
const SUMP = new THREE.Vector3(-4.4, 0, 2.13);
const CUTAWAY = new THREE.Vector3(8.5, 0, 2.5);
const POND = new THREE.Vector3(-5.5, 0, 7.5);
const FIELD = new THREE.Vector3(5.4, 0, 1.2);
const STATION = new THREE.Vector3(0, 0, 7.2);
/** Where the roadside drain takes lost water underground. */
const DRAIN_GRATE = new THREE.Vector3(4.2, 0, 5.45);
/** Where the Guardian badge floats at the finale. */
const BADGE_SPOT = new THREE.Vector3(0.25, 1.55, 4.4);
const BADGE_SCALE = 1.8;
const TABLE_TOP_Y = 0.8;
/** Pixi is modelled at about 38 cm; the village is seen from metres away, so Pixi is shown larger. */
const PIXI_SCALE = 2.4;
/** Where Pixi floats on each stage: the left third of that stage's view, clear of the work. */
const PIXI_SPOTS: Record<RainwaterStageId, [number, number, number]> = {
  'rainy-day': [-2.7, 1.25, 4.7],
  drought: [-1.7, 1.25, 4.9],
  rooftop: [-3.5, 1.3, 5.0],
  filter: [-1.9, 1.7, 5.2],
  school: [-12.4, 2.6, 6.2],
  recharge: [5.0, 1.6, 5.8],
  storm: [3.6, 1.6, 8.6],
  summer: [-2.0, 2.8, 6.0],
  finale: [-1.2, 1.25, 4.8],
};

const TABLES: Partial<Record<RainwaterStageId, THREE.Vector3>> = {
  rooftop: new THREE.Vector3(-0.3, 0, 3.9),
  filter: new THREE.Vector3(0.9, 0, 3.9),
  school: new THREE.Vector3(-7.4, 0, 4.4),
  recharge: new THREE.Vector3(6.2, 0, 3.6),
};

interface Focus {
  position: THREE.Vector3;
  target: THREE.Vector3;
}
const focus = (p: [number, number, number], t: [number, number, number]): Focus => ({
  position: new THREE.Vector3(...p),
  target: new THREE.Vector3(...t),
});
const WIDE_FOCUS = focus([0.1, 2.1, 8.9], [1.15, 1.5, 1.2]);
// Where the camera stands at first. On the page it then zooms out, slides and steps back until the
// work of the step (rainwaterPlaces.ts) is in the part no panel covers.
/** Step 1 once the raindrop is followed: roof, road and drain all in view. */
const RUNOFF_FOCUS = focus([1.3, 3.5, 10.6], [1.3, 0.9, 3.4]);
const FOCI: Partial<Record<RainwaterStageId, Focus>> = {
  // The dry pond on the left and the dry field on the right.
  drought: focus([0, 6.4, 14], [0, 0.6, 3.4]),
  rooftop: focus([-0.2, 3.6, 9.6], [-0.2, 1.25, 2.9]),
  filter: focus([0.9, 3.7, 8.3], [0.6, 1.05, 3.1]),
  school: focus([-9.4, 4.9, 12.8], [-8.3, 1.5, 2.0]),
  recharge: focus([6.6, 2.7, 8.7], [7.6, 1.0, 2.7]),
  storm: focus([1.0, 8.6, 16.2], [1.0, -0.4, 5.2]),
  summer: focus([-1.0, 4.4, 11.6], [-0.2, 0.7, 3.3]),
  finale: focus([0.8, 2.4, 9.2], [1.1, 1.4, 2.4]),
};

/** A tall window has room above and below, so the storm is seen from higher up and fills it. */
const TALL_STORM_FOCUS = focus([1, 15, 14.5], [1, 0, 4.6]);
const TALL_LABELS = 1.5;
/** How steeply that camera looks down: the valves and the arrow lean back as much, to face it. */
const TALL_LEAN = -1.05;
export type SeenFrom = 'wide' | 'tall' | 'headset';

/** Where the child stands in VR for each stage. The rig faces -Z, towards the work. */
const VR_SPOTS: Record<RainwaterStageId, THREE.Vector3> = {
  'rainy-day': new THREE.Vector3(0.6, 0, 9),
  drought: new THREE.Vector3(3, 0, 8.5),
  rooftop: new THREE.Vector3(-0.3, 0, 7),
  filter: new THREE.Vector3(1.4, 0, 7.2),
  school: new THREE.Vector3(-6, 0, 8.2),
  recharge: new THREE.Vector3(7.5, 0, 7.2),
  // Far enough back to have the pond, both tanks and the pit in view between the boards.
  storm: new THREE.Vector3(-2, 0, 12.4),
  summer: new THREE.Vector3(0, 0, 10.5),
  finale: new THREE.Vector3(1, 0, 8),
};

/** How far from the eye a carried piece floats, so long parts stay in view at their stage's scale. */
const CARRY_DISTANCE: Partial<Record<RainwaterStageId, number>> = { school: 8, recharge: 5 };
/** Big parts are shown smaller on the table and in the hand, and full size once fitted. */
const REST_SCALE: Record<string, number> = { 'school-tank': 0.6, 'large-stones': 0.3, 'small-stones': 0.3, 'pit-sand': 0.3 };
const CARRY_SCALE: Record<string, number> = {
  'school-gutter': 0.5,
  'school-pipe': 0.7,
  'school-tank': 0.6,
  'large-stones': 0.5,
  'small-stones': 0.5,
  'pit-sand': 0.5,
};
/** An opened valve spins one full turn and stops with its lever upright. */
const VALVE_OPEN_ANGLE = Math.PI * 2.5;
const VALVE_TURN_SECONDS = 0.6;

const STORM_TARGETS: { id: StormTarget; label: string; colour: number; channelEnd: THREE.Vector3; labelAt: THREE.Vector3 }[] = [
  { id: 'houseTank', label: '1 House', colour: 0x3fb6e8, channelEnd: new THREE.Vector3(3.05, 0.1, 3.2), labelAt: new THREE.Vector3(3.05, 2.75, 2.46) },
  { id: 'schoolTank', label: '2 School', colour: 0xf2c230, channelEnd: new THREE.Vector3(-4.4, 0.1, 3.2), labelAt: new THREE.Vector3(-4.4, 2, 2.13) },
  { id: 'rechargePit', label: '3 Pit', colour: 0x67c845, channelEnd: new THREE.Vector3(8.5, 0.1, 3.6), labelAt: new THREE.Vector3(8.5, 2.75, 2.5) },
  { id: 'pond', label: '4 Pond', colour: 0xe4476b, channelEnd: new THREE.Vector3(-4.2, 0.1, 7.4), labelAt: new THREE.Vector3(-5.5, 1.3, 7.5) },
];

const ignoreRaycast: THREE.Mesh['raycast'] = () => undefined;

/** A carried piece sits under the pointer, so it must not catch the next click. */
function setClickable(object: THREE.Object3D, clickable: boolean) {
  object.traverse(child => {
    const mesh = child as THREE.Mesh;
    if (mesh.isMesh) mesh.raycast = clickable ? THREE.Mesh.prototype.raycast : ignoreRaycast;
  });
}

function moodFor(stage: RainwaterStageId): StylizedMood {
  if (stage === 'drought') return 'drought';
  if (stage === 'summer' || stage === 'finale') return 'restored';
  return 'monsoon';
}

const raining = (stage: RainwaterStageId) => moodFor(stage) === 'monsoon';
const reached = (stage: RainwaterStageId, goal: RainwaterStageId) =>
  RAINWATER_STAGES.indexOf(stage) >= RAINWATER_STAGES.indexOf(goal);

function flatMesh(geometry: THREE.BufferGeometry, colour: number) {
  return new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ color: colour, roughness: 0.9 }),
  );
}

function group(...meshes: THREE.Object3D[]) {
  const result = new THREE.Group();
  result.add(...meshes);
  return result;
}

function fallbackHouse() {
  const walls = flatMesh(new THREE.BoxGeometry(4.8, 2.3, 3.6), 0xf3e7c9);
  walls.position.y = 1.3;
  const roof = flatMesh(new THREE.ConeGeometry(3.6, 1.1, 4), 0xb9573a);
  roof.position.y = 3.1;
  roof.rotation.y = Math.PI / 4;
  roof.scale.z = 0.72;
  return group(walls, roof);
}

function fallbackGround() {
  const ground = flatMesh(new THREE.CircleGeometry(60, 24), 0x8c8a55);
  ground.rotation.x = -Math.PI / 2;
  return group(ground);
}

function fallbackBox(x: number, y: number, z: number, colour: number) {
  return () => group(flatMesh(new THREE.BoxGeometry(x, y, z), colour));
}

function fallbackDisc(radius: number, height: number, colour: number) {
  return () => group(flatMesh(new THREE.CylinderGeometry(radius, radius, height, 12), colour));
}

function fallbackValve() {
  return group(flatMesh(new THREE.TorusGeometry(0.13, 0.024, 6, 14), 0xe4476b));
}

/** A work table: a thin top on four legs, merged into one draw call. */
function benchGeometry() {
  const parts = [new THREE.BoxGeometry(1.3, 0.05, 1.4).translate(0, 0.72, 0)];
  for (const x of [-0.58, 0.58]) {
    for (const z of [-0.62, 0.62]) {
      parts.push(new THREE.BoxGeometry(0.07, 0.7, 0.07).translate(x, 0.35, z));
    }
  }
  return mergeGeometries(parts)!;
}

/** A square drain mouth with bars, merged into one draw call. */
function grateGeometry() {
  const parts = [new THREE.BoxGeometry(0.7, 0.04, 0.5).translate(0, 0.02, 0)];
  for (const x of [-0.26, -0.13, 0, 0.13, 0.26]) parts.push(new THREE.BoxGeometry(0.05, 0.07, 0.5).translate(x, 0.06, 0));
  return mergeGeometries(parts)!;
}

/** The names of the four valves on one board, drawn in one go; each stands over its valve. */
function makeLabelStrip(targets: readonly { label: string; colour: number }[]): THREE.Mesh | null {
  const context = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  if (!context) return null;
  const { canvas } = context;
  [canvas.width, canvas.height] = [1024, 104];
  targets.forEach(({ label, colour }, i) => {
    context.fillStyle = 'rgb(8,47,73)';
    context.fillRect(i * 256 + 5, 0, 246, 104);
    context.fillStyle = `#${colour.toString(16).padStart(6, '0')}`;
    context.fillRect(i * 256 + 5, 90, 246, 14);
    context.fillStyle = '#ffffff';
    context.font = '900 56px sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(label, i * 256 + 128, 48, 234);
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const names = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 0.284), new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthTest: false }));
  // The floating names of the stores behind must not cover these.
  names.renderOrder = 21;
  return names;
}

function makeLabel(text: string, colour: number): THREE.Object3D {
  if (typeof document === 'undefined') return new THREE.Object3D();
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 72;
  const context = canvas.getContext('2d');
  if (!context) return new THREE.Object3D();
  context.fillStyle = 'rgba(8,47,73,0.88)';
  context.fillRect(0, 0, 256, 72);
  context.fillStyle = `#${colour.toString(16).padStart(6, '0')}`;
  context.fillRect(0, 0, 14, 72);
  context.fillStyle = '#ffffff';
  context.font = 'bold 40px sans-serif';
  context.textBaseline = 'middle';
  context.fillText(text, 28, 38);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, depthTest: false, transparent: true, fog: false }),
  );
  sprite.scale.set(2.3, 0.65, 1);
  sprite.renderOrder = 20;
  return sprite;
}

/** The lettering on the school's signboard, which is blank in the model. */
function makeSchoolSign() {
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(2.3, 0.26),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }),
  );
  sign.name = 'school-sign';
  if (typeof document === 'undefined') return sign;
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 116;
  const context = canvas.getContext('2d');
  if (!context) return sign;
  context.fillStyle = '#0f3f86';
  context.fillRect(0, 0, 1024, 116);
  context.fillStyle = '#ffffff';
  context.font = 'bold 84px sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText('SUNDARGRAM SCHOOL', 512, 62);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  sign.material.map = texture;
  return sign;
}

export async function createRainwaterScene(
  scene: THREE.Scene,
  assets: GlbAssetLoader,
  { reducedMotion, onDiagnostic }: { reducedMotion: boolean; onDiagnostic?: (message: string) => void },
) {
  const root = new THREE.Group();
  root.name = 'sundargram';
  scene.add(root);
  const lighting = createStylizedLighting(scene, root);

  const load = (name: string, fallback: () => THREE.Group) =>
    assets.loadOrFallback(`${MODELS}/${name}.glb`, fallback, onDiagnostic);
  const models = Object.fromEntries(
    await Promise.all(
      (
        [
          ['house', 'sundargram-house', fallbackHouse],
          ['ground', 'courtyard-ground', fallbackGround],
          ['backdrop', 'village-backdrop', () => new THREE.Group()],
          ['downpipe', 'downpipe', fallbackDisc(0.05, 0.6, 0xa7bac6)],
          ['gutter', 'gutter-piece', fallbackBox(1.08, 0.08, 0.15, 0xa7bac6)],
          ['frame', 'filter-unit', fallbackDisc(0.37, 0.035, 0x6f8591)],
          ['valve', 'flush-valve', fallbackValve],
          ['stones', 'filter-stones', fallbackDisc(0.31, 0.1, 0x7a7367)],
          ['sand', 'filter-sand', fallbackDisc(0.31, 0.1, 0xdcc18c)],
          ['charcoal', 'filter-charcoal', fallbackDisc(0.31, 0.1, 0x2b2b2e)],
          ['school', 'school', fallbackBox(8.2, 3.2, 4, 0xf3e7c9)],
          ['schoolGutter', 'school-gutter', fallbackBox(8, 0.1, 0.18, 0xa7bac6)],
          ['schoolPipe', 'school-pipe', fallbackBox(0.14, 2.2, 0.14, 0xa7bac6)],
          ['schoolCover', 'school-tank-cover', fallbackDisc(1, 0.1, 0x7a7367)],
          ['cutaway', 'recharge-cutaway', fallbackBox(3.2, 0.44, 1.8, 0x8c6541)],
          ['largeStones', 'pit-large-stones', fallbackBox(1.32, 0.32, 1.1, 0x7a7367)],
          ['smallStones', 'pit-small-stones', fallbackBox(1.32, 0.32, 1.1, 0x9c9486)],
          ['pitSand', 'pit-sand', fallbackBox(1.32, 0.32, 1.1, 0xdcc18c)],
          ['pond', 'pond', fallbackDisc(1.65, 0.02, 0x8c6541)],
          ['crops', 'crops', fallbackBox(2.4, 0.5, 3.2, 0x4f8a4a)],
          ['station', 'control-station', fallbackBox(3.2, 1.2, 0.3, 0x7a5233)],
          ['leaves', 'leaf-pile', fallbackDisc(0.3, 0.15, 0x4f8a4a)],
          ['badge', 'guardian-badge', fallbackDisc(0.26, 0.04, 0xf2c230)],
          ['summerProps', 'summer-props', () => new THREE.Group()],
          ['goat', 'goat', fallbackBox(0.7, 0.5, 0.25, 0xf3e7c9)],
        ] as [string, string, () => THREE.Group][]
      ).map(async ([key, name, fallback]) => [key, await load(name, fallback)] as const),
    ),
  ) as Record<string, THREE.Group>;

  const m = models;
  m.ground!.traverse(child => {
    child.receiveShadow = true;
  });
  for (const caster of [m.house!, m.school!]) {
    caster.traverse(child => {
      child.castShadow = true;
    });
  }
  m.downpipe!.position.set(2.25, EAVE_Y, EAVE_Z);
  m.frame!.position.set(TANK.x, TANK_TOP_Y, TANK.z);
  m.valve!.position.copy(VALVE_POSITION);
  m.valve!.name = 'first-flush-valve';
  m.school!.position.copy(SCHOOL);
  const schoolSign = makeSchoolSign();
  schoolSign.position.set(SCHOOL.x, 2.82, SCHOOL.z + 2.07);
  root.add(schoolSign);
  m.cutaway!.position.copy(CUTAWAY);
  m.pond!.position.copy(POND);
  m.crops!.position.copy(FIELD);
  m.station!.position.copy(STATION);
  m.badge!.position.copy(BADGE_SPOT);
  m.badge!.scale.setScalar(BADGE_SCALE);
  const goats = [m.goat!, m.goat!.clone()];
  goats[0]!.position.set(-3.3, 0, 3.15);
  goats[1]!.position.set(-2.2, 0, 4.0);
  goats[1]!.rotation.y = 1.9;
  root.add(
    m.ground!, m.backdrop!, m.house!, m.downpipe!, m.frame!, m.valve!, m.school!, m.cutaway!,
    m.pond!, m.crops!, m.station!, m.badge!,
  );

  const summer = group(m.summerProps!, ...goats);
  root.add(summer);

  // House tank: a see-through shell so the child can watch their water rise.
  const shellMaterial = new THREE.MeshStandardMaterial({
    color: 0xdfeaf0,
    roughness: 0.4,
    transparent: true,
    opacity: 0.32,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const tankShell = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 1, 16, 1, true), shellMaterial);
  tankShell.position.copy(TANK).setY(TANK.y + 0.5);
  const tankWater = createFillVolume({ radius: 0.49, height: 0.97, color: 0x46a7dd });
  tankWater.object.position.copy(TANK).setY(TANK.y + 0.01);
  // Draw the water after the pale shell, so dirty water reads brown, not grey.
  tankWater.object.renderOrder = 2;
  tankWater.material.roughness = 0.6;
  const sumpShell = new THREE.Mesh(new THREE.CylinderGeometry(0.97, 0.97, 1, 18, 1, true), shellMaterial);
  sumpShell.position.copy(SUMP).setY(0.5);
  const sumpWater = createFillVolume({ radius: 0.93, height: 0.96, color: 0x46a7dd });
  sumpWater.object.position.copy(SUMP).setY(0.02);
  sumpWater.setClarity(1);
  const pondWater = createFillVolume({ radius: 1.62, height: 0.2, color: 0x3a9bc9 });
  pondWater.object.position.copy(POND).setY(0.03);
  pondWater.setClarity(1);
  const groundwater = createFillVolume({ box: { x: 3.18, z: 0.05 }, height: 0.44, color: 0x3a9bc9 });
  groundwater.object.position.set(CUTAWAY.x, 0.01, CUTAWAY.z + 0.93);
  groundwater.setClarity(1);
  const flood = createFillVolume({ box: { x: 20, z: 2.6 }, height: 0.24, color: 0x5f93a8 });
  flood.object.position.set(0, 0.02, 5.1);
  flood.setClarity(0.45);
  const trough = createFillVolume({ box: { x: 1.4, z: 0.52 }, height: 0.3, color: 0x46a7dd });
  trough.object.position.set(-3.3, 0.07, 3.9);
  trough.setClarity(1);
  const bucketShell = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.18, 0.34, 10, 1, true), flatMaterial());
  bucketShell.position.set(2.15, 0.17, 4.0);
  const bucket = createFillVolume({ radius: 0.18, height: 0.3, color: 0x46a7dd });
  bucket.object.position.set(2.15, 0.02, 4.0);
  bucket.setClarity(1);
  summer.add(trough.object, bucketShell, bucket.object);
  root.add(tankWater.object, tankShell, sumpWater.object, sumpShell, pondWater.object, groundwater.object, flood.object);

  // Pixi, the XR School host, is the only character and narrates every stage.
  const pixiHolder = new THREE.Group();
  pixiHolder.name = 'pixi-holder';
  pixiHolder.scale.setScalar(PIXI_SCALE);
  root.add(pixiHolder);
  const pixi = await createPixi(pixiHolder, assets, { reducedMotion, onDiagnostic });
  const pixiSpots = new Map<RainwaterStageId, THREE.Object3D>();
  for (const [stageId, at] of Object.entries(PIXI_SPOTS) as [RainwaterStageId, [number, number, number]][]) {
    const spot = new THREE.Object3D();
    spot.name = `PixiSpot_${stageId}`;
    spot.position.set(...at);
    root.add(spot);
    pixiSpots.set(stageId, spot);
  }
  let pixiStage: RainwaterStageId | null = null;
  let pixiSpeakingFor = 0;
  let shownFace: PixiFace = 'happy';

  // Pieces the child carries, and the glowing places they go.
  const work = new THREE.Group();
  work.name = 'work-area';
  root.add(work);
  const bench = flatMesh(benchGeometry(), 0x7a5233);
  work.add(bench);

  const pieceTargets = new Map<string, THREE.Object3D>();
  const socketTargets = new Map<string, THREE.Object3D>();
  const restPositions = new Map<string, THREE.Vector3>();
  const socketPositions = new Map<string, THREE.Vector3>();
  const ribbons = new Map<string, ReturnType<typeof createFlowRibbon>>();
  // Where a piece goes: the brand marker colour (design language 6), so the yellow
  // arrow and the purple slot read as "this one, there".
  const socketMaterial = new THREE.MeshBasicMaterial({
    color: 0x7a2cff,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  const socketGeometries: THREE.BufferGeometry[] = [];
  const geometry = <T extends THREE.BufferGeometry>(made: T): T => {
    socketGeometries.push(made);
    return made;
  };
  const addSocket = (id: string, shape: THREE.BufferGeometry, position: THREE.Vector3) => {
    const socket = new THREE.Mesh(shape, socketMaterial);
    socket.name = id;
    socket.position.copy(position);
    work.add(socket);
    socketTargets.set(id, socket);
    socketPositions.set(id, position.clone());
  };
  const addPiece = (id: string, model: THREE.Object3D, rest: THREE.Vector3) => {
    model.name = id;
    model.traverse(child => {
      child.castShadow = true;
    });
    model.position.copy(rest);
    work.add(model);
    pieceTargets.set(id, model);
    restPositions.set(id, rest.clone());
  };
  const addRibbon = (socketId: string, curve: THREE.Curve<THREE.Vector3>, width: number) => {
    const ribbon = createFlowRibbon(curve, { width, color: 0x8fd2f2, reducedMotion });
    work.add(ribbon.object);
    ribbons.set(socketId, ribbon);
  };

  // Rooftop.
  const gutterShape = geometry(new THREE.BoxGeometry(1.06, 0.2, 0.22));
  [-1.65, -0.55, 0.55, 1.65].forEach((x, index) => {
    const number = index + 1;
    const authored = m.house!.getObjectByName(`Socket_Gutter_${number}`);
    const position = new THREE.Vector3(x, EAVE_Y, EAVE_Z);
    if (authored) authored.getWorldPosition(position);
    const socketId = `gutter-socket-${number}`;
    addSocket(socketId, gutterShape, position);
    addPiece(
      `gutter-${number}`,
      m.gutter!.clone(),
      new THREE.Vector3(TABLES.rooftop!.x, TABLE_TOP_Y, 3.55 + index * 0.3),
    );
    addRibbon(
      socketId,
      new THREE.LineCurve3(
        new THREE.Vector3(x - 0.54, position.y - 0.035, position.z),
        new THREE.Vector3(x + 0.54, position.y - 0.035, position.z),
      ),
      0.09,
    );
  });

  // Filter.
  const layerShape = geometry(new THREE.CylinderGeometry(0.33, 0.33, 0.125, 12));
  (
    [
      ['stones', m.stones!, 'filter-top', 1.81],
      ['sand', m.sand!, 'filter-middle', 1.67],
      ['charcoal', m.charcoal!, 'filter-bottom', 1.53],
    ] as const
  ).forEach(([pieceId, model, socketId, y], index) => {
    addSocket(socketId, layerShape, new THREE.Vector3(TANK.x, y, TANK.z));
    addPiece(
      pieceId,
      model,
      new THREE.Vector3(TABLES.filter!.x, TABLE_TOP_Y + 0.05, TABLES.filter!.z - 0.45 + index * 0.45),
    );
  });

  // School: a long gutter, a pipe and the tank cover.
  addSocket('school-gutter-socket', geometry(new THREE.BoxGeometry(8.1, 0.26, 0.28)), SCHOOL_GUTTER);
  addSocket('school-pipe-socket', geometry(new THREE.BoxGeometry(0.34, 2.6, 0.34)), SCHOOL_PIPE);
  addSocket('school-tank-socket', geometry(new THREE.CylinderGeometry(1.03, 1.03, 0.2, 16)), new THREE.Vector3(SUMP.x, 1.03, SUMP.z));
  // The long gutter lies on the grass by the wall and the pipe stands beside the table, both clear of it.
  addPiece('school-gutter', m.schoolGutter!, new THREE.Vector3(-10, 0.62, 2.9));
  // Two blocks hold the long gutter up, clear of the uneven grass.
  const gutterStands = new THREE.Mesh(
    geometry(mergeGeometries([-12.6, -8.4].map(x => new THREE.BoxGeometry(0.3, 0.9, 0.4).translate(x, 0.1, 2.9)))),
    new THREE.MeshStandardMaterial({ color: 0x8a4a2a, flatShading: true }),
  );
  gutterStands.visible = false;
  root.add(gutterStands);
  addPiece('school-pipe', m.schoolPipe!, new THREE.Vector3(-6.3, 1.1, 4.4));
  addPiece('school-tank', m.schoolCover!, TABLES.school!.clone().setY(TABLE_TOP_Y));
  addRibbon(
    'school-gutter-socket',
    new THREE.LineCurve3(
      new THREE.Vector3(-14, SCHOOL_GUTTER.y - 0.04, SCHOOL_GUTTER.z),
      new THREE.Vector3(-6, SCHOOL_GUTTER.y - 0.04, SCHOOL_GUTTER.z),
    ),
    0.11,
  );

  // Recharge pit: built up inside the cut-open mound.
  const pitShape = geometry(new THREE.BoxGeometry(1.36, 0.34, 1.12));
  (
    [
      ['large-stones', m.largeStones!, 'pit-bottom', 0.62, 0.43],
      ['small-stones', m.smallStones!, 'pit-middle', 1.0, 0],
      ['pit-sand', m.pitSand!, 'pit-top', 1.38, -0.43],
    ] as const
  ).forEach(([pieceId, model, socketId, y, restX]) => {
    addSocket(socketId, pitShape, new THREE.Vector3(CUTAWAY.x, y, CUTAWAY.z + 0.35));
    addPiece(pieceId, model, new THREE.Vector3(TABLES.recharge!.x + restX, TABLE_TOP_Y + 0.05, TABLES.recharge!.z + 0.2));
  });

  const tankStream = createFlowRibbon(
    new THREE.LineCurve3(
      new THREE.Vector3(TANK.x, PIPE_OUTLET_Y, TANK.z),
      new THREE.Vector3(TANK.x, TANK.y + 0.3, TANK.z),
    ),
    { width: 0.07, color: 0x8fd2f2, reducedMotion },
  );
  root.add(tankStream.object);

  // First flush: dirty water leaves the chamber and runs to the road drain.
  const flushStream = createFlowRibbon(
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(VALVE_POSITION.x, 1.02, 2.58),
      new THREE.Vector3(VALVE_POSITION.x, 0.05, 2.72),
      new THREE.Vector3(2.5, 0.04, 3.9),
      new THREE.Vector3(2.2, 0.04, 5.45),
    ]),
    { width: 0.1, color: 0x8fd2f2, reducedMotion },
  );
  flushStream.setClarity(0);
  root.add(flushStream.object);

  const schoolStream = createFlowRibbon(
    new THREE.LineCurve3(new THREE.Vector3(SUMP.x, 1.15, SUMP.z), new THREE.Vector3(SUMP.x, 0.3, SUMP.z)),
    { width: 0.1, color: 0x8fd2f2, reducedMotion },
  );
  root.add(schoolStream.object);
  const pitTrickle = createFlowRibbon(
    new THREE.LineCurve3(
      new THREE.Vector3(CUTAWAY.x, 1.6, CUTAWAY.z + 0.93),
      new THREE.Vector3(CUTAWAY.x, 0.4, CUTAWAY.z + 0.93),
    ),
    { width: 0.09, color: 0x8fd2f2, reducedMotion },
  );
  root.add(pitTrickle.object);

  // The lost rain: off the roof edge, across the yard (left of the door and its rangoli),
  // then along the roadside drain and down the grate, with one big raindrop to follow.
  const lostCurve = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(-1.45, 2.62, 2.6),
      new THREE.Vector3(-1.45, 0.3, 3.0),
      new THREE.Vector3(-1.45, 0.07, 3.3),
      new THREE.Vector3(-1.4, 0.07, 4.9),
      new THREE.Vector3(-1.0, 0.08, 5.42),
      new THREE.Vector3(1.5, 0.08, 5.45),
      new THREE.Vector3(DRAIN_GRATE.x, 0.08, DRAIN_GRATE.z),
    ],
    false,
    'centripetal',
  );
  const lostStream = createFlowRibbon(lostCurve, { width: 0.2, color: 0x3fb6ff, reducedMotion, segments: 80 });
  root.add(lostStream.object);
  const grate = flatMesh(grateGeometry(), 0x15181c);
  grate.name = 'drain-grate';
  grate.position.copy(DRAIN_GRATE);
  root.add(grate);
  const raindrop = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.2, 1).scale(1, 1.4, 1),
    new THREE.MeshStandardMaterial({ color: 0x6fc9f2, roughness: 0.15, emissive: 0x124a66 }),
  );
  raindrop.visible = false;
  raindrop.name = RAINDROP_ID;
  root.add(raindrop);

  const pondMud = new THREE.Mesh(
    geometry(new THREE.CylinderGeometry(1.45, 1.6, 0.16, 14).translate(0, 0.08, 0)),
    new THREE.MeshStandardMaterial({ color: 0x6b4426, flatShading: true, roughness: 1 }),
  );
  pondMud.position.copy(POND);
  pondMud.visible = false;
  root.add(pondMud);

  // Storm controls and channels.
  const stormTargets = new Map<string, THREE.Object3D>();
  const stormParts = new THREE.Group();
  root.add(stormParts);
  /** The four valves and their names, as one board. Seen from above, it is larger, lies over the roof of the stand and leans back. */
  const valveBoard = new THREE.Group();
  const boardPlace = new THREE.Vector3(STATION.x, 1.15, STATION.z + 0.1);
  valveBoard.position.copy(boardPlace);
  const boardBack = new THREE.Mesh(geometry(new THREE.BoxGeometry(3.1, 1.3, 0.06).translate(0, 0.14, -0.06)), new THREE.MeshStandardMaterial({ color: 0x5b3420, flatShading: true }));
  boardBack.visible = false;
  valveBoard.add(boardBack);
  stormParts.add(valveBoard);
  const channels = new Map<StormTarget, ReturnType<typeof createFlowRibbon>>();
  const valves = new Map<StormTarget, THREE.Object3D>();
  const discGeometry = geometry(new THREE.CircleGeometry(0.07, 12));
  const leverGeometry = geometry(new THREE.BoxGeometry(0.2, 0.045, 0.02).translate(0.1, 0, 0));
  const rimGeometry = geometry(new THREE.TorusGeometry(0.17, 0.03, 6, 20));
  /** One mesh for all the painted parts of a valve, so that a headset draws them in one go. */
  const painted = (parts: readonly (readonly [THREE.BufferGeometry, THREE.ColorRepresentation, number])[]) => geometry(mergeGeometries(parts.map(([shape, colour, z]) => {
    const part = shape.clone().translate(0, 0, z);
    const { r, g, b } = new THREE.Color(colour);
    part.setAttribute('color', new THREE.BufferAttribute(new Float32Array(Array.from({ length: part.getAttribute('position').count }, () => [r, g, b]).flat()), 3));
    return part;
  })));
  const paint = new THREE.MeshBasicMaterial({ vertexColors: true });
  const marks = new Map<StormTarget, { mesh: THREE.Mesh; open: THREE.BufferGeometry; shut: THREE.BufferGeometry }>();
  const labelObjects: THREE.Object3D[] = [];
  STORM_TARGETS.forEach(({ id, label, colour, channelEnd, labelAt }, index) => {
    const wheel = m.valve!.clone();
    wheel.position.set(0, 0, 0.02);
    // The lever and lit rim show which valve is open: a bare wheel looks the same after a turn.
    const face = [[discGeometry, colour, 0.06], [leverGeometry, 0xffffff, 0.09]] as const;
    const [open, shut] = [painted([...face, [rimGeometry, colour, 0.02]]), painted(face)];
    const mesh = new THREE.Mesh(shut, paint);
    marks.set(id, { mesh, open, shut });
    const control = group(wheel, mesh);
    control.name = `valve-${id}`;
    control.position.x = -1.05 + index * 0.7;
    control.scale.setScalar(2);
    valveBoard.add(control);
    stormTargets.set(`valve-${id}`, control);
    valves.set(id, control);
    const channel = createFlowRibbon(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(STATION.x - 1.05 + index * 0.7, 0.06, STATION.z - 0.5),
        new THREE.Vector3(STATION.x - 1.05 + index * 0.7, 0.06, 5.9),
        channelEnd.clone().setY(0.08),
      ]),
      { width: 0.16, color: colour, reducedMotion },
    );
    channel.setClarity(1);
    stormParts.add(channel.object);
    channels.set(id, channel);
    const sign = makeLabel(label, colour);
    sign.position.copy(labelAt);
    stormParts.add(sign);
    labelObjects.push(sign);
  });
  // Over the valves, the store each one fills.
  const names = makeLabelStrip(STORM_TARGETS);
  if (names) {
    names.position.set(0, 0.63, 0.2);
    valveBoard.add(names);
  }
  // Added after the storm wheels are cloned, so the clones do not get a second lever.
  const flushLever = new THREE.Mesh(leverGeometry, new THREE.MeshBasicMaterial({ color: 0xffffff }));
  flushLever.position.z = 0.09;
  m.valve!.add(flushLever);
  // In front of the valves, where nothing hides them.
  m.leaves!.position.set(STATION.x, 0.1, STATION.z + 1.7);
  m.leaves!.scale.setScalar(2.6);
  m.leaves!.name = 'leaf-block';
  stormParts.add(m.leaves!);
  stormTargets.set('leaf-block', m.leaves!);
  stormParts.visible = false;
  for (const target of stormTargets.values()) target.visible = false;

  const rain = createDropletPool({ max: 200, reducedMotion });
  root.add(rain.mesh);

  const targets = new Map<string, THREE.Object3D>([...pieceTargets, ...socketTargets]);

  // The yellow "do this next" arrow, as in the Combustion and Electric Current labs.
  const guide = createGuideArrow({ reducedMotion, size: 5, lift: 0.08 });
  root.add(guide.object);
  // A dark edge, so that the arrow stands out on orange earth and yellow leaves too. The headset does without it.
  const arrowEdge = new THREE.Mesh(
    geometry(mergeGeometries([
      new THREE.ConeGeometry(0.05, 0.1, 16).rotateX(Math.PI).translate(0, 0.038, 0),
      new THREE.CylinderGeometry(0.021, 0.021, 0.085, 8).translate(0, 0.108, 0),
    ].map(shape => shape.toNonIndexed()))),
    new THREE.MeshBasicMaterial({ color: 0x2a1505, depthTest: false, transparent: true }),
  );
  arrowEdge.renderOrder = 998;
  arrowEdge.raycast = ignoreRaycast;
  guide.object.add(arrowEdge);
  const guideObjects = new Map<string, THREE.Object3D>([...targets, ...stormTargets, [FLUSH_VALVE_ID, m.valve!], [RAINDROP_ID, raindrop], [DRY_FIELD_ID, m.crops!]]);
  let guideId: string | null = null;
  let seen: SeenFrom = 'wide';
  function pointAt(id: string | null) {
    guideId = id;
    guide.point(id ? guideObjects.get(id) ?? null : null);
  }
  const ASSEMBLY_STAGES: AssemblyStageId[] = ['rooftop', 'filter', 'school', 'recharge'];
  const DROUGHT_TINT = new THREE.Color(0xe6c88e);
  const WET_TINT = new THREE.Color(0xf0f4ee);
  const GREEN_TINT = new THREE.Color(0xffffff);

  const tintable: THREE.MeshStandardMaterial[] = [];
  for (const model of [m.ground!, m.backdrop!]) {
    model.traverse(child => {
      const mesh = child as THREE.Mesh;
      if (mesh.isMesh) tintable.push(mesh.material as THREE.MeshStandardMaterial);
    });
  }
  const cropMaterials: THREE.MeshStandardMaterial[] = [];
  m.crops!.traverse(child => {
    const mesh = child as THREE.Mesh;
    if (mesh.isMesh) cropMaterials.push(mesh.material as THREE.MeshStandardMaterial);
  });

  let state: RainwaterState | null = null;
  let storm: StormState | null = null;
  let previousSaved = 0;
  let tankLevel = 0;
  let schoolLevel = 0;
  let groundLevel = 0.25;
  let pond = 0.55;
  let crops = 0.7;
  let troughLevel = 0;
  let bucketLevel = 0;
  let clarity = DIRTY_CLARITY;
  let lostClock = 0;
  let dropClock = 0;
  let rainDebt = 0;
  let spillClock = 0;
  let cheerUntil = -1;
  let time = 0;
  let nextThunder = 6;
  let flash = 0;
  const emitPoint = new THREE.Vector3();
  const emitVelocity = new THREE.Vector3();
  tankWater.setClarity(clarity);
  tankStream.setClarity(clarity);
  const approach = (value: number, goal: number, rate: number) =>
    reducedMotion ? goal : value + THREE.MathUtils.clamp(goal - value, -rate, rate);

  /** Back to the very start: empty tanks, dry ground, the lost-rain count at zero. */
  function reset() {
    storm = null;
    previousSaved = 0;
    tankLevel = 0;
    schoolLevel = 0;
    groundLevel = 0.25;
    pond = 0.55;
    crops = 0.7;
    troughLevel = 0;
    bucketLevel = 0;
    clarity = DIRTY_CLARITY;
    lostClock = 0;
    cheerUntil = -1;
    flash = 0;
    tankWater.setClarity(clarity);
    tankStream.setClarity(clarity);
  }

  /** The dirty water has been let out, and the tank stays empty until the filter has all its layers. */
  function tankEmptied() {
    if (!state || !flushFlowing()) return false;
    const { placed, sockets } = state.assemblies.filter;
    return Object.keys(placed).length < sockets.length;
  }

  function flushFlowing() {
    return state !== null && state.stage === 'filter' && state.firstFlushOpen && !waterIsClear(state);
  }

  function apply(next: RainwaterState) {
    state = next;
    const { stage, assemblies } = next;
    const mood = moodFor(stage);
    lighting.setMood(mood);
    const tint = mood === 'drought' ? DROUGHT_TINT : mood === 'restored' ? GREEN_TINT : WET_TINT;
    for (const material of tintable) material.color.copy(tint);
    const rainingNow = raining(stage);
    const table = TABLES[stage];
    bench.visible = table !== undefined;
    if (table) bench.position.copy(table);
    m.frame!.visible = reached(stage, 'filter');
    m.valve!.visible = reached(stage, 'filter');
    // The house pipe and tank arrive with the Rooftop step, the school tank with the School step.
    const houseTankHere = reached(stage, 'rooftop');
    m.downpipe!.visible = tankShell.visible = tankWater.object.visible = houseTankHere;
    sumpShell.visible = sumpWater.object.visible = reached(stage, 'school');
    grate.visible = stage === 'rainy-day';
    if (stage === 'rainy-day' && !next.observedRunoff) {
      raindrop.position.copy(lostCurve.getPointAt(0));
      raindrop.visible = true;
    }
    if (!rainingNow) rain.clear();
    m.station!.visible = stage === 'storm';
    m.badge!.visible = stage === 'finale';
    gutterStands.visible = stage === 'school' && Object.keys(assemblies.school.placed).every(id => id !== 'school-gutter-socket');
    summer.visible = stage === 'summer' || stage === 'finale';

    for (const activeStage of ASSEMBLY_STAGES) {
      const assembly = assemblies[activeStage];
      const placedPieces = new Set(Object.values(assembly.placed));
      // A stack shows only the slot it takes next, so a click cannot land on a higher one.
      const nextLayer = nextStackSocket(assembly);
      for (const { id: socketId } of assembly.sockets) {
        const pieceId = assembly.placed[socketId];
        socketTargets.get(socketId)!.visible =
          stage === activeStage
          && pieceId === undefined
          && (!assembly.stackOrder || socketId === nextLayer);
        if (pieceId) {
          const piece = pieceTargets.get(pieceId)!;
          piece.position.copy(socketPositions.get(socketId)!);
          piece.scale.setScalar(1);
          piece.visible = true;
        }
        ribbons.get(socketId)?.setFlow(pieceId !== undefined && rainingNow ? 1 : 0);
      }
      for (const pieceId of Object.keys(assembly.pieces)) {
        setClickable(pieceTargets.get(pieceId)!, assembly.picked !== pieceId);
        if (placedPieces.has(pieceId)) continue;
        const piece = pieceTargets.get(pieceId)!;
        piece.visible = stage === activeStage;
        const carried = assembly.picked === pieceId;
        piece.scale.setScalar((carried ? CARRY_SCALE : REST_SCALE)[pieceId] ?? 1);
        if (!carried) piece.position.copy(restPositions.get(pieceId)!);
      }
    }
    flushStream.setFlow(flushFlowing() ? 1 : 0);
    setPours();
    lostStream.setFlow(stage === 'rainy-day' && next.observedRunoff ? 1 : 0);
    if (stage !== 'storm') applyStorm(null);
    if (pixiStage !== stage) {
      pixiStage = stage;
      pixi.placeAt(pixiSpots.get(stage)!);
    }

    const saved = savedLitres(next);
    if (saved > previousSaved) cheerUntil = time + CHEER_SECONDS;
    previousSaved = saved;
  }

  function applyStorm(next: StormState | null) {
    storm = next;
    stormParts.visible = next !== null;
    // The filter's own lever has nothing to do in the storm.
    flushLever.visible = next === null;
    for (const [id, target] of stormTargets) {
      target.visible = next !== null && (id !== 'leaf-block' || next.blocked);
    }
    if (next) {
      for (const { id } of STORM_TARGETS) {
        channels.get(id)!.setFlow(flowingChannel() === id ? 1 : 0);
        const active = next.active === id;
        valves.get(id)!.scale.setScalar(active ? 2.5 : 2);
        const { mesh, open, shut } = marks.get(id)!;
        mesh.geometry = active ? open : shut;
      }
    }
    setPours();
  }

  /** The pipes that pour into each store, keyed as the storm names the stores. */
  const pourStreams = { houseTank: tankStream, schoolTank: schoolStream, rechargePit: pitTrickle } as const;
  type PourTarget = keyof typeof pourStreams;
  const pourBuilt: Record<PourTarget, AssemblyStageId> = { houseTank: 'rooftop', schoolTank: 'school', rechargePit: 'recharge' };
  const pouring = new Set<PourTarget>();

  /**
   * Water pours into a store only while it really arrives. Outside the storm that is whenever it rains on a
   * built system; in the storm only the store whose valve is open, while it has room and nothing blocks it.
   */
  function setPours() {
    pouring.clear();
    if (state) {
      const inStorm = state.stage === 'storm';
      const routed = inStorm ? flowingChannel() : null;
      for (const id of Object.keys(pourStreams) as PourTarget[]) {
        const built = isAssemblySolved(state.assemblies[pourBuilt[id]]);
        const flowing = built && !(id === 'houseTank' && tankEmptied()) && (inStorm ? routed === id : raining(state.stage));
        if (flowing) pouring.add(id);
      }
    }
    for (const id of Object.keys(pourStreams) as PourTarget[]) pourStreams[id].setFlow(pouring.has(id) ? 1 : 0);
  }

  function flowingChannel(): StormTarget | null {
    if (!storm || stormResult(storm).finished || storm.paused) return null;
    if (storm.blocked && storm.blockedFor >= STORM.blockGraceSeconds) return null;
    return storm.levels[storm.active] < STORM.capacities[storm.active] ? storm.active : null;
  }

  function floodLevel() {
    return storm ? THREE.MathUtils.clamp(storm.flooded / (STORM.totalLitres * 0.6), 0, 1) : 0;
  }

  function stormShare(target: StormTarget) {
    return storm ? storm.levels[target] / STORM.capacities[target] : 0;
  }

  function spillCount() {
    return state?.stage === 'rooftop' ? spillingSockets(state).length : 0;
  }

  function lostLitres() {
    return Math.round(RAINWATER_GOAL_LITRES * Math.min(1, lostClock / LOST_COUNT_SECONDS));
  }

  function pixiFace(): PixiFace {
    if (time < cheerUntil || state?.stage === 'finale') return 'happy';
    if (!state) return 'happy';
    if (state.stage === 'drought' || (state.stage === 'rainy-day' && state.observedRunoff)) return 'careful';
    if (storm?.blocked) return 'careful';
    return 'curious';
  }

  /** Keep Pixi's face pulsing while a narration line plays. */
  function pixiSpeak(seconds: number) {
    pixiSpeakingFor = Math.max(0, seconds);
  }

  function update(dt: number, viewer?: THREE.Vector3) {
    time += dt;
    guide.update(dt);
    // The storm is seen from above on every flat screen, so there the arrow leans back to face the camera.
    const above = state?.stage === 'storm' && seen !== 'headset';
    guide.object.scale.setScalar(seen === 'tall' && (above || state?.stage === 'drought') ? 8 : above ? 6.5 : 5);
    guide.object.rotation.x = above ? (seen === 'tall' ? TALL_LEAN : -0.68) : 0;
    const turn = (VALVE_OPEN_ANGLE * dt) / VALVE_TURN_SECONDS;
    m.valve!.rotation.z = approach(m.valve!.rotation.z, state?.firstFlushOpen ? VALVE_OPEN_ANGLE : 0, turn);
    for (const [id, valve] of valves) {
      valve.rotation.z = approach(valve.rotation.z, storm?.active === id ? VALVE_OPEN_ANGLE : 0, turn);
    }
    pixiSpeakingFor = Math.max(0, pixiSpeakingFor - dt);
    pixi.setSpeaking(pixiSpeakingFor > 0);
    const face = pixiFace();
    if (face !== shownFace) {
      shownFace = face;
      pixi.setFace(face);
    }
    if (viewer) {
      // Pixi works in its holder's space; the holder is scaled, so give it the viewer's world position.
      pixi.update(dt, viewer);
    }
    for (const ribbon of ribbons.values()) ribbon.update(dt);
    for (const channel of channels.values()) channel.update(dt);
    for (const stream of [tankStream, flushStream, schoolStream, pitTrickle, lostStream]) {
      stream.update(dt);
    }

    if (state) {
      const { assemblies, stage } = state;
      const settle = dt / SETTLE_SECONDS;

      // Tanks rise as systems come online, then the storm tops them up.
      const clear = waterIsClear(state);
      if (isAssemblySolved(assemblies.rooftop)) {
        if (tankEmptied()) {
          tankLevel = approach(tankLevel, 0, dt / DRAIN_SECONDS);
        } else if (clear && clarity < 1) {
          // Filtering cannot clean what is already in the tank: empty it first.
          tankLevel = approach(tankLevel, 0, dt / DRAIN_SECONDS);
          if (tankLevel <= 0) clarity = 1;
        } else if (!clear) {
          clarity = approach(clarity, DIRTY_CLARITY, dt / CLEARING_SECONDS);
        }
        if (!tankEmptied() && (!clear || clarity >= 1)) {
          const goal = Math.min(1, (clear ? 0.5 : DIRTY_FILL) + stormShare('houseTank') * 0.5);
          tankLevel = approach(tankLevel, Math.max(goal, tankLevel), dt / HOUSE_FILL_SECONDS);
        }
        tankWater.setClarity(clarity);
        tankStream.setClarity(clear ? 1 : DIRTY_CLARITY);
      } else tankLevel = 0;
      tankWater.setFill(tankLevel);
      if (isAssemblySolved(assemblies.school)) {
        const goal = Math.min(1, 0.5 + stormShare('schoolTank') * 0.5);
        schoolLevel = approach(schoolLevel, Math.max(goal, schoolLevel), dt / SCHOOL_FILL_SECONDS);
      } else schoolLevel = 0;
      sumpWater.setFill(schoolLevel);

      const groundGoal = isAssemblySolved(assemblies.recharge)
        ? 0.7 + stormShare('rechargePit') * 0.3
        : 0.25;
      groundLevel = approach(groundLevel, groundGoal, settle);
      groundwater.setFill(groundLevel);

      const stored = THREE.MathUtils.clamp(storedLitres(state) / 8500, 0, 1);
      const pondGoal =
        stage === 'rainy-day'
          ? 0.55
          : stage === 'drought'
            ? 0.08
            : reached(stage, 'summer')
              ? 0.35 + stored * 0.65
              : 0.5 + stormShare('pond') * 0.5;
      pond = approach(pond, pondGoal, settle);
      pondWater.setFill(pond);
      // As it dries, bare mud comes up and only a brown puddle is left in the middle.
      const dried = 1 - THREE.MathUtils.smoothstep(pond, 0.1, 0.34);
      pondMud.visible = dried > 0;
      pondMud.scale.y = Math.max(dried, 0.001);
      pondWater.object.position.y = 0.03 + dried * 0.13;
      pondWater.object.scale.x = pondWater.object.scale.z = 1 - dried * 0.62;
      pondWater.setClarity(1 - dried * 0.75);

      const garden = state.allocated.garden / SUMMER_NEEDS.garden;
      const cropGoal =
        stage === 'drought'
          ? 0.15
          : reached(stage, 'summer')
            ? 0.3 + garden * 0.7
            : isAssemblySolved(assemblies.recharge)
              ? 0.85
              : 0.7;
      crops = approach(crops, cropGoal, settle);
      m.crops!.scale.y = 0.35 + crops * 0.65;
      // In the drought the green turns to straw.
      const parched = THREE.MathUtils.clamp((0.45 - crops) / 0.3, 0, 1);
      for (const material of cropMaterials) material.color.setRGB(1 + parched * 0.75, 0.72 + crops * 0.28, 0.45 + crops * 0.55 - parched * 0.1);

      troughLevel = approach(troughLevel, state.allocated.animals / SUMMER_NEEDS.animals, settle);
      trough.setFill(troughLevel);
      bucketLevel = approach(bucketLevel, state.allocated.cleaning / SUMMER_NEEDS.cleaning, settle);
      bucket.setFill(bucketLevel);

      if (stage === 'rainy-day' && state.observedRunoff) {
        lostClock = reducedMotion ? LOST_COUNT_SECONDS : Math.min(LOST_COUNT_SECONDS, lostClock + dt);
        // The drop keeps making the trip, so a child who looked away can still follow one.
        dropClock += dt;
        raindrop.visible = !reducedMotion;
        if (raindrop.visible) {
          raindrop.position.copy(lostCurve.getPointAt((dropClock / LOST_COUNT_SECONDS) % 1));
          raindrop.position.y += 0.12;
        }
      } else {
        // Until it is followed, the drop waits on the roof edge.
        dropClock = 0;
        raindrop.visible = stage === 'rainy-day';
        raindrop.position.copy(lostCurve.getPointAt(0));
      }
    }

    flood.setFill(floodLevel());

    const intensity = storm ? storm.elapsed / STORM.durationSeconds : 0;
    if (state && raining(state.stage)) {
      const rate = storm
        ? RAIN_PER_SECOND + (STORM_RAIN_PER_SECOND - RAIN_PER_SECOND) * intensity
        : RAIN_PER_SECOND;
      rainDebt += rate * Math.min(dt, 0.1);
      while (rainDebt >= 1) {
        rainDebt -= 1;
        emitPoint.set((Math.random() - 0.5) * 24, 7 + Math.random() * 2, (Math.random() - 0.5) * 14 + 3);
        rain.emit(emitPoint, emitVelocity.set(0, -9 - intensity * 4, 0));
      }
    }
    if (spillCount() > 0) {
      spillClock += dt;
      if (spillClock >= SPILL_INTERVAL_SECONDS) {
        spillClock = 0;
        for (const socketId of spillingSockets(state!)) {
          emitPoint.copy(socketPositions.get(socketId)!);
          emitPoint.x += (Math.random() - 0.5) * 1;
          rain.emit(emitPoint, emitVelocity.set(0, -1.2, 0.5));
        }
      }
    }
    rain.update(Math.min(dt, 0.1));

    // Thunder gets more frequent as the storm builds. Never flashes with reduced motion.
    if (storm && !storm.paused && !reducedMotion) {
      nextThunder -= dt;
      if (nextThunder <= 0) {
        flash = 1;
        nextThunder = 9 - intensity * 5 + Math.random() * 3;
      }
    }
    flash = Math.max(0, flash - dt * 4);
    lighting.setFlash(flash);

    // The badge faces the child and only sways, so it is never seen edge-on.
    if (m.badge!.visible) {
      const facing = viewer ? Math.atan2(viewer.x - BADGE_SPOT.x, viewer.z - BADGE_SPOT.z) : 0;
      m.badge!.rotation.y = facing + (reducedMotion ? 0 : Math.sin(time * 1.2) * 0.3);
    }
  }

  return {
    apply,
    applyStorm,
    reset,
    pointAt,
    pixiSpeak,
    pixi: pixi.root,
    /** A tall window sees the village from further away, and the storm from above: names, valves and arrow are made to suit. */
    seenFrom(from: SeenFrom) {
      const tall = from === 'tall';
      const size = tall ? TALL_LABELS : 1;
      for (const name of labelObjects) name.scale.set(2.3 * size, 0.65 * size, 1);
      // From the child's place in the headset this name would hang behind the valves.
      labelObjects[0]?.position.copy(STORM_TARGETS[0]!.labelAt).setY(STORM_TARGETS[0]!.labelAt.y + (from === 'headset' ? 1.3 : 0));
      valveBoard.position.copy(boardPlace);
      if (tall) valveBoard.position.add(new THREE.Vector3(0, 0.95, 0.35));
      valveBoard.rotation.x = tall ? TALL_LEAN : 0;
      valveBoard.scale.setScalar(tall ? 1.55 : 1);
      boardBack.visible = tall;
      arrowEdge.visible = from !== 'headset';
      seen = from;
    },
    /** Pixi is left out on a small screen where there is no clear room. */
    showPixi(on: boolean) { pixiHolder.visible = on; },
    pixiSpot: (stage: RainwaterStageId) => pixiSpots.get(stage)!,
    guideArrow: () => ({ id: guideId, ...guide.state() }),
    update,
    targets,
    pieceTargets,
    socketTargets,
    stormTargets,
    valve: m.valve!,
    badge: m.badge!,
    tankFill: () => tankWater.fill(),
    tankClarity: () => clarity,
    schoolTankFill: () => sumpWater.fill(),
    groundwaterLevel: () => groundLevel,
    pondLevel: () => pond,
    cropHealth: () => crops,
    troughFill: () => troughLevel,
    bucketFill: () => bucketLevel,
    lostLitres,
    flowingChannel,
    pouringInto: () => [...pouring],
    floodLevel,
    pixiFace,
    flushFlowing,
    spillCount,
    raindrop,
    houseTankVisible: () => tankShell.visible && m.downpipe!.visible,
    rainDrops: () => rain.liveCount(),
    valveAngle: (id: StormTarget) => valves.get(id)!.rotation.z,
    carryDistance: () => (state && CARRY_DISTANCE[state.stage]) ?? 4,
    /** `tall` is for a window with room above and below. */
    focusFor: (stage: RainwaterStageId, observedRunoff = false, tall = false) =>
      stage === 'storm' && tall ? TALL_STORM_FOCUS : stage === 'rainy-day' && observedRunoff ? RUNOFF_FOCUS : FOCI[stage] ?? WIDE_FOCUS,
    vrSpotFor: (stage: RainwaterStageId) => VR_SPOTS[stage],
    dispose() {
      for (const ribbon of ribbons.values()) ribbon.dispose();
      for (const channel of channels.values()) channel.dispose();
      for (const stream of [tankStream, flushStream, schoolStream, pitTrickle, lostStream]) {
        stream.dispose();
      }
      for (const volume of [tankWater, sumpWater, pondWater, groundwater, flood, trough, bucket]) {
        volume.dispose();
      }
      rain.dispose();
      guide.dispose();
      pixi.dispose();
      lighting.dispose();
      disposeObjectTree(root);
      for (const shape of socketGeometries) shape.dispose();
      socketMaterial.dispose();
      shellMaterial.dispose();
      schoolSign.material.map?.dispose();
      if (names) {
        const material = names.material as THREE.MeshBasicMaterial;
        material.map?.dispose();
        material.dispose();
        names.geometry.dispose();
      }
      for (const label of labelObjects) {
        const sprite = label as THREE.Sprite;
        sprite.material?.map?.dispose();
        sprite.material?.dispose();
      }
      scene.remove(root);
    },
  };
}

function flatMaterial() {
  return new THREE.MeshStandardMaterial({ color: 0x8f9ba3, roughness: 0.6, side: THREE.DoubleSide });
}

export type RainwaterScene = Awaited<ReturnType<typeof createRainwaterScene>>;
