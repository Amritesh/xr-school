import * as THREE from 'three';
import {
  ITEMS,
  SHEETS,
  createTransparencyState,
  type ItemId,
  type SheetId,
  type TransparencyAction,
  type TransparencyStage,
  type TransparencyState,
} from './transparencyLesson';
import { beamBehind, meterReading, type OpticalProperty } from './transparencyOptics';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { disposeObjectTree, type GlbAssetLoader } from './world-builder/glbAssets';

/**
 * The Transparency Lab classroom, built from the Blender scene (transparency-scene-claude).
 * Blender is Z-up metres; glTF arrives Y-up, so Blender (x, y, z) is Three.js (x, z, -y).
 * The child starts where the Blender reference camera stood and looks along -Z at three sheets,
 * each with the same red toy car behind it.
 *
 * Light through each sheet comes from transparencyOptics, not from the renderer: the torch's own
 * spot light reaches only the front of the sheet, and a second light behind the sheet carries
 * whatever gets through (all of it for clear, scattered for frosted, nothing for opaque).
 */

const MODELS = '/models/transparency-lab';
const TABLE_TOP = 0.78;
const MAX_STEP_SECONDS = 0.1;
const TORCH_HALF_ANGLE_DEG = 14;
const TORCH_MOVE_SECONDS = 0.8;
const TORCH_HEAD_HEIGHT = 0.165;
/**
 * Where the torch stands to shine through a sheet: well to the left and in front, so from the child's
 * view the torch never hides its own beam. It aims through the sheet at the car behind it.
 */
const STATION_OFFSET = new THREE.Vector3(-0.26, 0, 0.16);
/** Room light (and the view through the window) during the torch test, as a share of normal. */
const ROOM_DIM_IN_TORCH_STAGE = 0.22;
const MARKER_COLOUR = 0xffd23f;
const DROP_RADIUS = 0.13;

const b = (x: number, y: number, z: number) => new THREE.Vector3(x, z, -y);

export interface Focus {
  position: THREE.Vector3;
  target: THREE.Vector3;
}
const focus = (position: THREE.Vector3, target: THREE.Vector3): Focus => ({ position, target });

export type Pick =
  | { kind: 'sheet'; id: SheetId }
  | { kind: 'torch' }
  | { kind: 'item'; id: ItemId }
  | null;

const ITEM_NODE: Record<ItemId, string> = {
  'water-glass': 'SM_WaterGlass',
  'frosted-mug': 'SM_FrostedMug',
  'blue-cube': 'SM_CubeBlue',
  'wooden-cube': 'SM_CubeWood',
  'acrylic-sheet': 'SM_AcrylicSheet',
};
const SHEET_NODE: Record<SheetId, string> = { clear: 'SM_SheetClear', frosted: 'SM_SheetFrosted', red: 'SM_SheetRed' };
const CAR_NODE: Record<SheetId, string> = {
  clear: 'SM_ToyCar_BehindClear',
  frosted: 'SM_ToyCar_BehindFrosted',
  red: 'SM_ToyCar_BehindRed',
};
const PROPERTY: Record<SheetId, OpticalProperty> = Object.fromEntries(
  SHEETS.map(sheet => [sheet.id, sheet.property]),
) as Record<SheetId, OpticalProperty>;
const TRAY_ORDER: OpticalProperty[] = ['transparent', 'translucent', 'opaque'];

// ------------------------------------------------------------------ materials
/** Clear acrylic and glass: see-through with soft reflections. Cheap on Quest (no extra render pass). */
const clearMaterial = () => new THREE.MeshStandardMaterial({
  name: 'clear', color: 0xffffff, transparent: true, opacity: 0.14, roughness: 0.04, metalness: 0,
  depthWrite: false, envMapIntensity: 1.4, side: THREE.DoubleSide,
});
const waterMaterial = () => new THREE.MeshStandardMaterial({
  name: 'water', color: 0xd6ecff, transparent: true, opacity: 0.32, roughness: 0.02, depthWrite: false, envMapIntensity: 1.2,
});
/**
 * Frosted acrylic: light passes but is scattered, so what is behind looks hazy and washed out.
 * A milky see-through surface, not Three.js transmission: transmission re-draws the whole scene into a
 * full-resolution, multisampled, mipmapped target every frame (once per eye on Quest), which is a
 * full-screen extra pass the Quest budget does not allow.
 */
const frostedMaterial = () => new THREE.MeshStandardMaterial({
  name: 'frosted', color: 0xf3f5f7, transparent: true, opacity: 0.62, roughness: 0.9, metalness: 0,
  depthWrite: false, side: THREE.DoubleSide, emissive: new THREE.Color(0xffd9a0), emissiveIntensity: 0,
});

/** A disc that is bright in the middle and fades to nothing at the rim (additive, no texture). */
function glowDisc(radius: number, colour: number) {
  const geometry = new THREE.CircleGeometry(radius, 40);
  const colours = new Float32Array(geometry.attributes.position!.count * 3);
  const c = new THREE.Color(colour);
  for (let i = 0; i < geometry.attributes.position!.count; i += 1) {
    const r = Math.hypot(geometry.attributes.position!.getX(i), geometry.attributes.position!.getY(i)) / radius;
    const k = Math.pow(Math.max(0, 1 - r), 1.6);
    colours.set([c.r * k, c.g * k, c.b * k], i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  }));
  mesh.renderOrder = 5;
  return mesh;
}

/** A visible beam: an open cone with its tip at the origin, pointing along +Z, unit length and radius. */
function beamCone(colour: number) {
  const geometry = new THREE.ConeGeometry(1, 1, 36, 8, true);
  geometry.translate(0, -0.5, 0);
  geometry.rotateX(-Math.PI / 2);
  const c = new THREE.Color(colour);
  const colours = new Float32Array(geometry.attributes.position!.count * 3);
  for (let i = 0; i < geometry.attributes.position!.count; i += 1) {
    const along = geometry.attributes.position!.getZ(i);
    const k = 1 - 0.75 * along;
    colours.set([c.r * k, c.g * k, c.b * k], i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
  }));
  mesh.renderOrder = 6;
  return mesh;
}

/** Places a unit beam cone from `from`, pointing at `to`, with the given half-angle. */
function aimBeam(beam: THREE.Mesh, from: THREE.Vector3, to: THREE.Vector3, halfAngleDeg: number) {
  const length = from.distanceTo(to);
  const radius = Math.tan(THREE.MathUtils.degToRad(halfAngleDeg)) * length;
  beam.position.copy(from);
  beam.scale.set(radius, radius, length);
  beam.lookAt(to);
}

/** A dark rounded tag with white text and a coloured edge; a plain tag when there is no canvas (tests). */
function labelTexture(text: string, accent: string): THREE.Texture {
  const canvas = typeof document === 'undefined' ? null : document.createElement('canvas');
  const context = canvas?.getContext('2d');
  if (!canvas || !context) {
    const texture = new THREE.DataTexture(new Uint8Array([20, 24, 40, 230]), 1, 1);
    texture.needsUpdate = true;
    return texture;
  }
  canvas.width = 320;
  canvas.height = 80;
  context.fillStyle = 'rgba(15, 23, 42, 0.94)';
  context.strokeStyle = accent;
  context.lineWidth = 6;
  context.beginPath();
  context.roundRect(5, 5, 310, 70, 35);
  context.fill();
  context.stroke();
  context.fillStyle = '#ffffff';
  context.font = '800 40px system-ui, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(text, 160, 43, 284);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function label(text: string, accent: string, width: number) {
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: labelTexture(text, accent), transparent: true, depthWrite: false, toneMapped: false,
  }));
  sprite.scale.set(width, width / 4, 1);
  sprite.renderOrder = 20;
  sprite.userData.text = text;
  return sprite;
}

function setLabel(sprite: THREE.Sprite, text: string, accent: string) {
  if (sprite.userData.text === text) return;
  sprite.material.map?.dispose();
  sprite.material.map = labelTexture(text, accent);
  sprite.material.needsUpdate = true;
  sprite.userData.text = text;
}

// ------------------------------------------------------------------ fallbacks (tests and failed loads)
const flat = (geometry: THREE.BufferGeometry, colour: number) =>
  new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: colour, roughness: 0.7 }));
function propsFallback() {
  const root = new THREE.Group();
  const add = (name: string, mesh: THREE.Object3D, at: THREE.Vector3, extras: Record<string, unknown> = {}) => {
    mesh.name = name; mesh.position.copy(at); Object.assign(mesh.userData, extras); root.add(mesh);
  };
  const sheetX: Record<SheetId, number> = { clear: -0.27, frosted: 0.06, red: 0.4 };
  for (const sheet of SHEETS) {
    const x = sheetX[sheet.id];
    add(SHEET_NODE[sheet.id], flat(new THREE.BoxGeometry(0.28, 0.33, 0.012), 0xdddddd), b(x, 0.455, 0.97), { optical_property: sheet.property });
    add(`SM_Stand${sheet.id === 'clear' ? 'Clear' : sheet.id === 'frosted' ? 'Frosted' : 'Red'}`, flat(new THREE.BoxGeometry(0.31, 0.025, 0.15), 0xc8a06a), b(x, 0.5, 0.793));
    add(CAR_NODE[sheet.id], new THREE.Object3D(), b(x, 0.53, 0.805));
  }
  const items: [ItemId, THREE.BufferGeometry, THREE.Vector3][] = [
    ['water-glass', new THREE.CylinderGeometry(0.04, 0.035, 0.11, 20), b(-0.27, 0.02, 0.835)],
    ['frosted-mug', new THREE.CylinderGeometry(0.04, 0.04, 0.1, 20), b(-0.12, 0.03, 0.83)],
    ['blue-cube', new THREE.BoxGeometry(0.085, 0.085, 0.085), b(0.02, 0.05, 0.822)],
    ['wooden-cube', new THREE.BoxGeometry(0.085, 0.085, 0.085), b(0.155, 0.06, 0.822)],
    ['acrylic-sheet', new THREE.BoxGeometry(0.18, 0.006, 0.13), b(0.31, 0.08, 0.783)],
  ];
  for (const [id, geometry, at] of items) add(ITEM_NODE[id], flat(geometry, 0x9ab0c8), at);
  add('SM_Water', flat(new THREE.CylinderGeometry(0.034, 0.03, 0.06, 20), 0xbfe0ff), b(-0.27, 0.02, 0.81));
  add('TorchHome', new THREE.Object3D(), b(-0.47, 0.3, TABLE_TOP));
  return root;
}
const roomFallback = () => {
  const root = new THREE.Group();
  const table = flat(new THREE.BoxGeometry(4.6, 0.05, 1.9), 0xa0613a);
  table.position.copy(b(0, 0.35, TABLE_TOP - 0.025));
  const floor = flat(new THREE.PlaneGeometry(8, 8), 0xc9b49a);
  floor.rotation.x = -Math.PI / 2;
  root.add(table, floor);
  return root;
};
const carFallback = () => {
  const root = new THREE.Group();
  const body = flat(new THREE.BoxGeometry(0.24, 0.1, 0.115), 0xc0201a);
  body.position.y = 0.06;
  root.add(body);
  return root;
};
const torchFallback = () => {
  const root = new THREE.Group();
  const head = flat(new THREE.CylinderGeometry(0.05, 0.04, 0.14, 16), 0x222222);
  head.rotation.z = Math.PI / 2;
  head.position.set(0, TORCH_HEAD_HEIGHT, 0);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.048, 24), new THREE.MeshStandardMaterial({ name: 'MAT_TorchLens' }));
  lens.position.set(0.072, TORCH_HEAD_HEIGHT, 0);
  lens.rotation.y = Math.PI / 2;
  root.add(head, lens);
  return root;
};

function findMaterial(root: THREE.Object3D, name: string): THREE.MeshStandardMaterial | null {
  let found: THREE.MeshStandardMaterial | null = null;
  root.traverse(object => {
    const mesh = object as THREE.Mesh;
    if (found || !mesh.isMesh) return;
    for (const material of ([] as THREE.Material[]).concat(mesh.material)) {
      if (material.name === name) found = material as THREE.MeshStandardMaterial;
    }
  });
  return found;
}

function setMaterial(object: THREE.Object3D, material: THREE.Material) {
  object.traverse(child => {
    const mesh = child as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.material = material;
      mesh.castShadow = false;
    }
  });
}

// ------------------------------------------------------------------ the scene
export async function createTransparencyLabScene(
  scene: THREE.Scene,
  assets: GlbAssetLoader,
  {
    reducedMotion,
    onEvent,
    onDiagnostic,
    loadTexture,
  }: {
    reducedMotion: boolean;
    onEvent: (event: TransparencyAction) => void;
    onDiagnostic?: (message: string) => void;
    /** Loads the window view; left out in unit tests. */
    loadTexture?: (url: string) => Promise<THREE.Texture>;
  },
) {
  const root = new THREE.Group();
  root.name = 'transparency-lab';
  scene.add(root);

  const load = (name: string, fallback: () => THREE.Group) =>
    assets.loadOrFallback(`${MODELS}/${name}.glb`, fallback, onDiagnostic);
  const [room, props, carModel, torch] = await Promise.all([
    load('room', roomFallback),
    load('props', propsFallback),
    load('toy-car', carFallback),
    load('torch', torchFallback),
  ]);
  root.add(room, props);
  // Everything receives shadows; only solid lesson objects cast them (see SHADOW_CASTERS), so the
  // shadow pass stays small. The room's 42,000 triangles never go through it.
  for (const model of [room, props, carModel, torch]) {
    model.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh) { mesh.castShadow = false; mesh.receiveShadow = true; }
    });
  }

  // ---------------------------------------------------------------- window view and reflections
  let windowView: THREE.Texture | null = null;
  if (loadTexture) {
    try {
      windowView = await loadTexture(`${MODELS}/window-view.jpg`);
      windowView.mapping = THREE.EquirectangularReflectionMapping;
      windowView.colorSpace = THREE.SRGBColorSpace;
      scene.background = windowView;
      scene.backgroundRotation.set(0, THREE.MathUtils.degToRad(-110), 0);
      scene.environment = windowView;
      scene.environmentRotation.set(0, THREE.MathUtils.degToRad(-110), 0);
      scene.environmentIntensity = 0.55;
    } catch (error) {
      onDiagnostic?.(`window view unavailable: ${String(error)}`);
      scene.background = new THREE.Color('#bfe0f2');
    }
  }

  // ---------------------------------------------------------------- room lighting (one key light, one shadow map)
  const hemisphere = new THREE.HemisphereLight(0xfff1dd, 0x8a6a4a, 1.25);
  const key = new THREE.DirectionalLight(0xffe2bd, 2.4);
  key.position.copy(b(-2.6, 2.2, 3.4));
  key.target.position.copy(b(0.05, 0.45, TABLE_TOP));
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -1.6, right: 1.6, top: 1.6, bottom: -1.6, near: 0.5, far: 9 });
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  root.add(hemisphere, key, key.target);
  const ROOM = { hemisphere: hemisphere.intensity, key: key.intensity, environment: scene.environmentIntensity };
  let roomLevel = 1;

  // ---------------------------------------------------------------- lesson objects
  const node = (name: string) => {
    const found = props.getObjectByName(name);
    if (!found) throw new Error(`props.glb is missing ${name}`);
    return found;
  };
  const sheets = {} as Record<SheetId, THREE.Object3D>;
  const sheetBox = {} as Record<SheetId, THREE.Box3>;
  const clear = clearMaterial();
  const frosted = frostedMaterial();
  for (const sheet of SHEETS) {
    sheets[sheet.id] = node(SHEET_NODE[sheet.id]);
    if (sheet.id === 'clear') setMaterial(sheets.clear, clear);
    if (sheet.id === 'frosted') setMaterial(sheets.frosted, frosted);
  }
  setMaterial(node('SM_AcrylicSheet'), clear);
  setMaterial(node('SM_WaterGlass'), clear);
  setMaterial(node('SM_Water'), waterMaterial());
  // Same look as the frosted sheet, but its own copy: only the sheet the torch shines through may glow.
  setMaterial(node('SM_FrostedMug'), frostedMaterial());
  props.updateMatrixWorld(true);
  for (const sheet of SHEETS) sheetBox[sheet.id] = new THREE.Box3().setFromObject(sheets[sheet.id]);
  const sheetCentre = (id: SheetId) => sheetBox[id].getCenter(new THREE.Vector3());

  // Cars: one model drawn three times as instances (one draw call per material, not per car),
  // at the three markers from Blender. Each car also gets an invisible box for picking.
  const cars = {} as Record<SheetId, THREE.Object3D>;
  carModel.updateMatrixWorld(true);
  const carBox = new THREE.Box3().setFromObject(carModel);
  const carMeshes: THREE.Mesh[] = [];
  carModel.traverse(object => { if ((object as THREE.Mesh).isMesh) carMeshes.push(object as THREE.Mesh); });
  const instanced = carMeshes.map(mesh => {
    const instances = new THREE.InstancedMesh(mesh.geometry, mesh.material, SHEETS.length);
    instances.name = `cars-${mesh.name}`;
    instances.castShadow = true;
    instances.receiveShadow = true;
    root.add(instances);
    return { instances, local: mesh.matrixWorld.clone() };
  });
  const pickMaterial = new THREE.MeshBasicMaterial({ visible: false });
  SHEETS.forEach((sheet, index) => {
    const marker = node(CAR_NODE[sheet.id]);
    const car = new THREE.Object3D();
    car.name = `car-${sheet.id}`;
    marker.getWorldPosition(car.position);
    marker.getWorldQuaternion(car.quaternion);
    car.updateMatrixWorld(true);
    for (const { instances, local } of instanced) {
      instances.setMatrixAt(index, car.matrixWorld.clone().multiply(local));
    }
    const proxy = new THREE.Mesh(new THREE.BoxGeometry(...carBox.getSize(new THREE.Vector3()).toArray()), pickMaterial);
    proxy.position.copy(carBox.getCenter(new THREE.Vector3()));
    car.add(proxy);
    root.add(car);
    cars[sheet.id] = car;
  });
  for (const { instances } of instanced) {
    instances.instanceMatrix.needsUpdate = true;
    instances.computeBoundingSphere();
  }

  // Items that can be sorted. The water rides with its glass.
  const items = {} as Record<ItemId, THREE.Object3D>;
  const itemHome = {} as Record<ItemId, THREE.Vector3>;
  for (const item of ITEMS) {
    items[item.id] = node(ITEM_NODE[item.id]);
    itemHome[item.id] = items[item.id].position.clone();
  }
  items['water-glass'].attach(node('SM_Water'));

  // Shadow casters: solid things only (clear and frosted objects would cast a solid black shadow).
  const SHADOW_CASTERS = ['SM_SheetRed', 'SM_StandClear', 'SM_StandFrosted', 'SM_StandRed', 'SM_CubeBlue', 'SM_CubeWood'];
  for (const name of SHADOW_CASTERS) {
    props.getObjectByName(name)?.traverse(object => { if ((object as THREE.Mesh).isMesh) object.castShadow = true; });
  }

  // ---------------------------------------------------------------- torch
  const torchHome = node('TorchHome');
  torch.name = 'torch';
  torchHome.getWorldPosition(torch.position);
  torchHome.getWorldQuaternion(torch.quaternion);
  torch.traverse(object => { if ((object as THREE.Mesh).isMesh) object.castShadow = true; });
  root.add(torch);
  const lens = findMaterial(torch, 'MAT_TorchLens');
  const lensOffset = new THREE.Vector3(0.072, TORCH_HEAD_HEIGHT, 0);
  const homePose = { position: torch.position.clone(), yaw: new THREE.Euler().setFromQuaternion(torch.quaternion, 'YXZ').y };

  const carAim = (id: SheetId) => cars[id].getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.06, 0));
  const stationFor = (id: SheetId) => {
    const centre = sheetCentre(id);
    const position = new THREE.Vector3(centre.x, TABLE_TOP, sheetBox[id].max.z).add(STATION_OFFSET);
    const aim = carAim(id);
    const toSheet = new THREE.Vector3(aim.x - position.x, 0, aim.z - position.z);
    // Local +X is the beam direction; rotation about Y by θ sends +X to (cos θ, 0, -sin θ).
    return { position, yaw: Math.atan2(-toSheet.z, toSheet.x) };
  };
  const torchMove = { from: { ...homePose, position: homePose.position.clone() }, to: { ...homePose, position: homePose.position.clone() }, t: 1 };
  let torchAt: SheetId | 'home' = 'home';
  let torchOn = false;
  const lensWorld = () => torch.localToWorld(lensOffset.clone());

  const torchSpot = new THREE.SpotLight(0xffd9a0, 0, 1, THREE.MathUtils.degToRad(TORCH_HALF_ANGLE_DEG), 0.35, 2);
  const behindSpot = new THREE.SpotLight(0xffd9a0, 0, 1.4, THREE.MathUtils.degToRad(TORCH_HALF_ANGLE_DEG), 0.5, 2);
  torchSpot.castShadow = false; behindSpot.castShadow = false;
  root.add(torchSpot, torchSpot.target, behindSpot, behindSpot.target);

  const beamIn = beamCone(0xffc977);
  const beamOut = beamCone(0xffc977);
  const spotFront = glowDisc(0.07, 0xffd59a);
  const spotBack = glowDisc(0.07, 0xffd59a);
  const sheetGlow = glowDisc(0.2, 0xffe2b8);
  const lensGlow = glowDisc(0.09, 0xffe7bf);
  root.add(beamIn, beamOut, spotFront, spotBack, sheetGlow, lensGlow);

  // ---------------------------------------------------------------- light meters (above each sheet, never hidden)
  // Each meter reads the light that gets through its sheet. It stands just behind the sheet and rises
  // above it, so from the child's view neither the sheet nor the car can hide it.
  const meters = {} as Record<SheetId, { group: THREE.Group; fill: THREE.Mesh; text: THREE.Sprite; value: number; target: number }>;
  const meterFrameMaterial = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 });
  const meterFillMaterial = new THREE.MeshBasicMaterial({ color: 0x4ade80, toneMapped: false });
  const meterTrackMaterial = new THREE.MeshBasicMaterial({ color: 0x334155, toneMapped: false });
  for (const sheet of SHEETS) {
    const group = new THREE.Group();
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.05, 0.012), meterFrameMaterial);
    const track = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.026, 0.004), meterTrackMaterial);
    track.position.z = 0.008;
    const fill = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.026, 0.004), meterFillMaterial);
    fill.geometry.translate(0.11, 0, 0);
    fill.position.set(-0.11, 0, 0.011);
    fill.scale.x = 0.001;
    const text = label('Light 0%', '#4ade80', 0.16);
    text.position.set(0, 0.055, 0.02);
    group.add(frame, track, fill, text);
    const centre = sheetCentre(sheet.id);
    group.position.set(centre.x, sheetBox[sheet.id].max.y + 0.06, sheetBox[sheet.id].min.z - 0.03);
    group.name = `meter-${sheet.id}`;
    root.add(group);
    meters[sheet.id] = { group, fill, text, value: 0, target: 0 };
  }

  // ---------------------------------------------------------------- "this one" marker
  const marker = new THREE.Mesh(
    new THREE.ConeGeometry(0.028, 0.06, 20).rotateX(Math.PI),
    new THREE.MeshBasicMaterial({ color: MARKER_COLOUR, toneMapped: false }),
  );
  marker.name = 'asked-sheet-marker';
  marker.visible = false;
  root.add(marker);
  let markedSheet: SheetId | null = null;
  function highlight(id: SheetId | null) {
    markedSheet = id;
    marker.visible = id !== null;
    if (id) {
      const centre = sheetCentre(id);
      marker.position.set(centre.x, sheetBox[id].max.y + 0.07, centre.z);
    }
  }

  // ---------------------------------------------------------------- sorting trays
  const trayMaterials: Record<OpticalProperty, THREE.Material> = { transparent: clear, translucent: frostedMaterial(), opaque: new THREE.MeshStandardMaterial({ color: 0xa51410, roughness: 0.45 }) };
  const trayColours: Record<OpticalProperty, number> = { transparent: 0x6fb7ff, translucent: 0xe9e9ef, opaque: 0x8a2b20 };
  const trays = {} as Record<OpticalProperty, THREE.Group>;
  const trayLabels = {} as Record<OpticalProperty, THREE.Sprite>;
  const trayAccents: Record<OpticalProperty, string> = { transparent: '#60a5fa', translucent: '#e2e8f0', opaque: '#f87171' };
  TRAY_ORDER.forEach((property, index) => {
    const tray = new THREE.Group();
    // Base and four rims merged into one mesh: one draw call per tray.
    const pieces = [new THREE.BoxGeometry(0.22, 0.01, 0.15).translate(0, 0.005, 0)];
    for (const [w, d, x, z] of [[0.22, 0.012, 0, 0.069], [0.22, 0.012, 0, -0.069], [0.012, 0.15, 0.104, 0], [0.012, 0.15, -0.104, 0]] as const) {
      pieces.push(new THREE.BoxGeometry(w, 0.03, d).translate(x, 0.015, z));
    }
    const body = new THREE.Mesh(mergeGeometries(pieces)!, new THREE.MeshStandardMaterial({ color: trayColours[property], roughness: 0.5 }));
    for (const piece of pieces) piece.dispose();
    tray.add(body);
    // A small sheet of the tray's own kind stands at the back as its sign.
    const sign = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.006), trayMaterials[property]);
    sign.position.set(0, 0.07, -0.072);
    tray.add(sign);
    const word = property[0]!.toUpperCase() + property.slice(1);
    const tag = label(word, trayAccents[property], 0.2);
    tag.position.set(0, 0.035, 0.11);
    tray.add(tag);
    trayLabels[property] = tag;
    tray.position.copy(b(-0.22 + index * 0.26, -0.16, TABLE_TOP));
    tray.name = `tray-${property}`;
    tray.traverse(object => { (object as THREE.Mesh).receiveShadow = true; });
    root.add(tray);
    trays[property] = tray;
  });

  // ---------------------------------------------------------------- views
  const START = focus(b(0, -1.0, 1.24), b(0.05, 1.0, 0.95));
  const FOCI: Record<TransparencyStage, Focus> = {
    predict: START,
    look: START,
    torch: focus(b(-0.05, -0.95, 1.52), b(0.06, 0.4, 0.86)),
    learn: START,
    name: START,
    // Back and above the front of the table, so the items and the trays both sit in the upper middle of the view,
    // clear of the lesson panel (bottom left) and the button tray (bottom right).
    sort: focus(b(0.06, -1.05, 1.45), b(0.06, -0.15, 0.7)),
    quiz: START,
  };
  const lookFocus = (id: SheetId): Focus => {
    const centre = sheetCentre(id);
    return focus(new THREE.Vector3(centre.x, 0.95, centre.z + 0.42), new THREE.Vector3(centre.x, 0.86, centre.z - 0.12));
  };
  const VR_SPOTS: Record<TransparencyStage, THREE.Vector3> = {
    predict: b(0, -0.75, 0), look: b(0, -0.6, 0), torch: b(0, -0.6, 0), learn: b(0, -0.75, 0), name: b(0, -0.75, 0), sort: b(0.05, -0.55, 0), quiz: b(0, -0.75, 0),
  };

  // ---------------------------------------------------------------- state from the lesson
  let stage: TransparencyStage = 'predict';
  let sortedTray: Record<ItemId, OpticalProperty | null> = Object.fromEntries(ITEMS.map(item => [item.id, null])) as Record<ItemId, OpticalProperty | null>;
  let dragging: ItemId | null = null;
  let time = 0;

  function moveTorchTo(target: SheetId | 'home', instant: boolean) {
    if (target === torchAt && torchMove.t >= 1) return;
    torchAt = target;
    const pose = target === 'home' ? homePose : stationFor(target);
    torchMove.from = { position: torch.position.clone(), yaw: new THREE.Euler().setFromQuaternion(torch.quaternion, 'YXZ').y };
    torchMove.to = { position: pose.position.clone(), yaw: pose.yaw };
    torchMove.t = instant || reducedMotion ? 1 : 0;
    if (torchMove.t >= 1) setTorchPose(1);
  }
  function setTorchPose(t: number) {
    const k = t * t * (3 - 2 * t);
    torch.position.lerpVectors(torchMove.from.position, torchMove.to.position, k);
    torch.position.y = TABLE_TOP + Math.sin(Math.PI * k) * (reducedMotion ? 0 : 0.05);
    let delta = torchMove.to.yaw - torchMove.from.yaw;
    delta = Math.atan2(Math.sin(delta), Math.cos(delta));
    torch.rotation.set(0, torchMove.from.yaw + delta * k, 0);
    torch.updateMatrixWorld(true);
  }
  const torchArrived = () => torchMove.t >= 1 && torchAt !== 'home';

  function apply(state: TransparencyState) {
    const stageChanged = state.stage !== stage;
    stage = state.stage;
    torchOn = state.stage === 'torch' && state.torch.on;
    moveTorchTo(state.stage === 'torch' ? state.torch.at : 'home', false);
    sortedTray = { ...state.sorted };
    for (const item of ITEMS) {
      if (dragging === item.id) continue;
      placeItem(item.id);
    }
    const showTrays = state.stage === 'sort' || state.stage === 'quiz';
    for (const tray of Object.values(trays)) tray.visible = showTrays;
    for (const meter of Object.values(meters)) meter.group.visible = state.stage === 'torch';
    if (stageChanged) dragging = null;
  }

  function placeItem(id: ItemId) {
    const tray = sortedTray[id];
    const object = items[id];
    if (!tray) {
      object.position.copy(itemHome[id]);
      return;
    }
    // Lay sorted items out inside their tray, side by side. A flat sheet lies on the tray floor and
    // anything else in that tray stands on it.
    const centre = trays[tray].position;
    const lift = itemHome[id].y - TABLE_TOP;
    if (id === 'acrylic-sheet') {
      object.position.set(centre.x, TABLE_TOP + 0.01 + lift, centre.z);
      return;
    }
    const standing = ITEMS.filter(item => sortedTray[item.id] === tray && item.id !== 'acrylic-sheet');
    const slot = standing.findIndex(item => item.id === id);
    const onSheet = sortedTray['acrylic-sheet'] === tray ? 0.006 : 0;
    const x = standing.length > 1 ? centre.x - 0.045 + slot * 0.09 : centre.x;
    object.position.set(x, TABLE_TOP + 0.01 + onSheet + lift, centre.z + 0.01);
  }

  // ---------------------------------------------------------------- light, every frame
  const scratch = { lens: new THREE.Vector3(), front: new THREE.Vector3(), back: new THREE.Vector3(), dir: new THREE.Vector3(), far: new THREE.Vector3() };
  function updateLight() {
    const shining = torchOn && torchArrived();
    if (lens) {
      lens.emissive = lens.emissive ?? new THREE.Color();
      lens.emissive.setHex(0xffd08a);
      lens.emissiveIntensity = torchOn ? 4 : 0;
    }
    lensGlow.visible = torchOn;
    if (torchOn) {
      scratch.lens.copy(lensWorld());
      lensGlow.position.copy(scratch.lens);
      lensGlow.quaternion.copy(torch.getWorldQuaternion(new THREE.Quaternion())).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2));
      lensGlow.position.addScaledVector(new THREE.Vector3(1, 0, 0).applyQuaternion(torch.quaternion), 0.004);
    }
    beamIn.visible = beamOut.visible = spotFront.visible = spotBack.visible = sheetGlow.visible = shining;
    torchSpot.intensity = 0;
    behindSpot.intensity = 0;
    frosted.emissiveIntensity = 0;
    for (const sheet of SHEETS) meters[sheet.id].target = 0;
    if (!shining || torchAt === 'home') return;

    const id = torchAt;
    const property = PROPERTY[id];
    const centre = sheetCentre(id);
    const box = sheetBox[id];
    scratch.lens.copy(lensWorld());
    // Aim through the sheet at the car behind it: what passes through is what reaches the car.
    scratch.dir.copy(carAim(id)).sub(scratch.lens).normalize();
    // Where the beam meets the front face and leaves the back face of the sheet.
    const tFront = (box.max.z - scratch.lens.z) / scratch.dir.z;
    const tBack = (box.min.z - scratch.lens.z) / scratch.dir.z;
    scratch.front.copy(scratch.lens).addScaledVector(scratch.dir, tFront);
    scratch.back.copy(scratch.lens).addScaledVector(scratch.dir, tBack);

    aimBeam(beamIn, scratch.lens, scratch.front, TORCH_HALF_ANGLE_DEG);
    torchSpot.position.copy(scratch.lens);
    torchSpot.target.position.copy(scratch.front);
    torchSpot.distance = tFront + 0.02; // stops at the sheet: the light behind it is behindSpot's job
    torchSpot.intensity = 1.6;
    spotFront.position.copy(scratch.front).add(new THREE.Vector3(0, 0, 0.002));
    spotFront.rotation.set(0, 0, 0);
    const frontRadius = Math.tan(THREE.MathUtils.degToRad(TORCH_HALF_ANGLE_DEG)) * tFront;
    spotFront.scale.setScalar(frontRadius / 0.07 * 1.3);

    const behind = beamBehind(property, TORCH_HALF_ANGLE_DEG);
    meters[id].target = meterReading(property, true) / 100;
    if (!behind) {
      // Opaque: the light stops at the front face. Bright spot in front, darkness behind.
      spotFront.scale.multiplyScalar(1.15);
      beamOut.visible = spotBack.visible = sheetGlow.visible = false;
      return;
    }
    scratch.far.copy(scratch.back).addScaledVector(scratch.dir, 0.42);
    aimBeam(beamOut, scratch.back, scratch.far, behind.halfAngleDeg);
    (beamOut.material as THREE.MeshBasicMaterial).opacity = 0.2 * behind.strength * (property === 'translucent' ? 0.55 : 1);
    behindSpot.position.copy(scratch.back);
    behindSpot.target.position.copy(scratch.far);
    behindSpot.angle = THREE.MathUtils.degToRad(Math.min(80, behind.halfAngleDeg));
    behindSpot.penumbra = property === 'translucent' ? 1 : 0.4;
    behindSpot.intensity = 1.6 * behind.strength;
    spotBack.position.copy(scratch.back).add(new THREE.Vector3(0, 0, -0.002));
    spotBack.rotation.set(0, Math.PI, 0);
    spotBack.scale.setScalar(frontRadius / 0.07 * (property === 'translucent' ? 2.4 : 0.8));
    sheetGlow.visible = property === 'translucent';
    if (property === 'translucent') {
      // Scattered light makes the whole frosted sheet glow softly.
      frosted.emissiveIntensity = 0.35;
      sheetGlow.position.copy(centre).setZ(box.min.z - 0.003);
      sheetGlow.rotation.set(0, Math.PI, 0);
    }
  }

  // ---------------------------------------------------------------- picking and dragging
  const pickables: { object: THREE.Object3D; pick: Exclude<Pick, null> }[] = [
    ...SHEETS.map(sheet => ({ object: sheets[sheet.id], pick: { kind: 'sheet', id: sheet.id } as const })),
    ...SHEETS.map(sheet => ({ object: cars[sheet.id], pick: { kind: 'sheet', id: sheet.id } as const })),
    { object: torch, pick: { kind: 'torch' } as const },
    ...ITEMS.map(item => ({ object: items[item.id], pick: { kind: 'item', id: item.id } as const })),
  ];
  function pick(raycaster: THREE.Raycaster): Pick {
    let best: { distance: number; pick: Exclude<Pick, null> } | null = null;
    for (const { object, pick: candidate } of pickables) {
      if (!object.visible) continue;
      const hit = raycaster.intersectObject(object, true)[0];
      if (hit && (!best || hit.distance < best.distance)) best = { distance: hit.distance, pick: candidate };
    }
    return best?.pick ?? null;
  }
  function select(choice: Pick) {
    if (!choice) return;
    if (stage === 'look' && choice.kind === 'sheet') onEvent({ type: 'look', sheet: choice.id });
    if (stage === 'torch' && choice.kind === 'torch') onEvent({ type: 'torch-switch', on: !torchOn });
    if (stage === 'torch' && choice.kind === 'sheet') onEvent({ type: 'torch-move', sheet: choice.id });
  }
  function startDrag(id: ItemId) {
    if (stage !== 'sort' || sortedTray[id]) return false;
    dragging = id;
    return true;
  }
  function dragTo(point: THREE.Vector3) {
    if (!dragging) return;
    const lift = itemHome[dragging].y - TABLE_TOP;
    items[dragging].position.set(point.x, TABLE_TOP + lift + 0.06, point.z);
  }
  function trayUnder(point: THREE.Vector3): OpticalProperty | null {
    for (const property of TRAY_ORDER) {
      const centre = trays[property].position;
      if (Math.hypot(point.x - centre.x, point.z - centre.z) < DROP_RADIUS) return property;
    }
    return null;
  }
  function drop() {
    const id = dragging;
    if (!id) return;
    dragging = null;
    const tray = trayUnder(items[id].position);
    placeItem(id);
    if (tray) onEvent({ type: 'sort', item: id, tray });
  }

  function update(frameSeconds: number) {
    if (!Number.isFinite(frameSeconds) || frameSeconds <= 0) return;
    const dt = Math.min(frameSeconds, MAX_STEP_SECONDS);
    time += dt;
    if (torchMove.t < 1) {
      torchMove.t = Math.min(1, torchMove.t + dt / TORCH_MOVE_SECONDS);
      setTorchPose(torchMove.t);
    }
    // The room dims for the torch test so the beam is easy to see, and brightens again after.
    const wantLevel = stage === 'torch' ? ROOM_DIM_IN_TORCH_STAGE : 1;
    roomLevel = reducedMotion ? wantLevel : THREE.MathUtils.damp(roomLevel, wantLevel, 3, dt);
    hemisphere.intensity = ROOM.hemisphere * roomLevel;
    key.intensity = ROOM.key * roomLevel;
    scene.environmentIntensity = ROOM.environment * (0.35 + 0.65 * roomLevel);
    scene.backgroundIntensity = roomLevel; // the garden behind the window dims too, or the room still looks lit
    updateLight();
    for (const meter of Object.values(meters)) {
      meter.value = reducedMotion ? meter.target : THREE.MathUtils.damp(meter.value, meter.target, 6, dt);
      meter.fill.scale.x = Math.max(0.001, meter.value);
      setLabel(meter.text, `Light ${Math.round(meter.target * 100)}%`, '#4ade80');
    }
    if (marker.visible && markedSheet) {
      marker.position.y = sheetBox[markedSheet].max.y + 0.07 + (reducedMotion ? 0 : Math.sin(time * 4) * 0.012);
    }
  }

  function dispose() {
    scene.remove(root);
    disposeObjectTree(root);
    for (const model of [carModel, torch]) disposeObjectTree(model);
    windowView?.dispose();
    if (scene.background === windowView) scene.background = null;
    if (scene.environment === windowView) scene.environment = null;
  }

  apply(createTransparencyState());
  update(1 / 60);

  return {
    root,
    sheets,
    cars,
    items,
    trays,
    trayLabels,
    marker,
    highlight,
    torch,
    meters,
    lights: { torchSpot, behindSpot, hemisphere, key },
    beams: { beamIn, beamOut, spotFront, spotBack, sheetGlow },
    materials: { clear, frosted },
    apply,
    update,
    pick,
    select,
    startDrag,
    dragTo,
    drop,
    trayUnder,
    torchAt: () => torchAt,
    torchArrived,
    roomLevel: () => roomLevel,
    meterLevel: (id: SheetId) => meters[id].value,
    focusFor: (forStage: TransparencyStage, looking?: SheetId | null): Focus =>
      forStage === 'look' && looking ? lookFocus(looking) : FOCI[forStage],
    vrSpotFor: (forStage: TransparencyStage) => VR_SPOTS[forStage].clone(),
    stationFor,
    time: () => time,
    dispose,
  };
}

export type TransparencyLabScene = Awaited<ReturnType<typeof createTransparencyLabScene>>;
