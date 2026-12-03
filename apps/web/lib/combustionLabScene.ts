import * as THREE from 'three';
import { createFlameField, type FlameHandle, type FlameVariant } from './combustionFlame';
import {
  ALARM_SCENARIO,
  flameBurning,
  type CombustionAction,
  type CombustionSceneId,
  type CombustionState,
  type Display,
  type IntroTarget,
  type Token,
  type Use,
  type Zone,
} from './combustionLabLesson';
import { createParticleSystem } from './combustionParticles';
import { disposeObjectTree, type GlbAssetLoader } from './world-builder/glbAssets';

/**
 * The Combustion lab: one room, six stations, all visible at once (the learner turns between them).
 * Models come from scripts/blender/export_combustion_kit.py; flames and particles are runtime effects.
 * Three.js coordinates: Blender (x, y, z) -> (x, z, -y). The learner starts at (0, 0, 1.8) facing -Z.
 */

const MODELS = '/models/combustion-lab';
const STATIONS = ['lab-room', 's1-bench', 's2-triangle', 's3-zones', 's4-types', 's5-uses', 's6-safety'] as const;
type Station = (typeof STATIONS)[number];

export type CombustionTargetId =
  | `intro-${IntroTarget}` | `token-${Token}` | 'triangle-reset' | `zone-${Zone}`
  | `display-${Display}` | 'products' | `use-${Use}`;

const TARGETS_BY_SCENE: Record<CombustionSceneId, CombustionTargetId[]> = {
  intro: ['intro-wax', 'intro-air', 'intro-flame'],
  triangle: ['token-fuel', 'token-oxygen', 'token-heat', 'triangle-reset'],
  zones: ['zone-inner', 'zone-middle', 'zone-outer'],
  types: ['display-blue', 'display-yellow', 'products'],
  uses: ['use-cooking', 'use-transport', 'use-heating', 'use-electricity'],
  // The wall panels in the safety corner are signs; scenario answers go through the choice buttons / HUD.
  safety: [],
  quiz: [],
};
export const targetsFor = (scene: CombustionSceneId) => TARGETS_BY_SCENE[scene];
/** Targets the learner may take in hand; everything else is selected with the ray. */
export const GRAB_TARGETS: readonly CombustionTargetId[] = ['token-fuel', 'token-oxygen', 'token-heat'];
/** Farther than this from its slot, a held token counts as removed. */
export const REMOVE_DISTANCE = 0.25;

type V3 = [number, number, number];
/** Node positions as exported (bounds centres); used to build offline fallbacks with the same layout. */
const NODES: Record<Station, Record<string, { at: V3; size?: V3; empty?: boolean }>> = {
  'lab-room': {},
  's1-bench': {
    S1_Wax: { at: [-0.35, 1.026, -1.55], size: [0.1, 0.12, 0.1] },
    S1_AirVents: { at: [-0.35, 1.364, -1.55], size: [0.1, 0.01, 0.17] },
    S1_FlameAnchor: { at: [-0.348, 1.092, -1.55], empty: true },
    S1_TubeFlameAnchor0: { at: [0.43, 1.016, -1.75], empty: true },
    S1_TubeFlameAnchor1: { at: [0.55, 1.016, -1.75], empty: true },
    S1_TubeFlameAnchor2: { at: [0.67, 1.016, -1.75], empty: true },
    S1_SpiritFlameAnchor: { at: [1.3, 1.072, -1.5], empty: true },
  },
  's2-triangle': {
    S2_Token_Heat: { at: [-2.683, 1.482, 0.224], size: [0.45, 0.4, 0.07] },
    S2_Token_Oxygen: { at: [-2.884, 1.049, 0.374], size: [0.45, 0.4, 0.07] },
    S2_Token_Fuel: { at: [-2.466, 1.049, 0.099], size: [0.45, 0.4, 0.07] },
    S2_TokenTray: { at: [-2.58, 0.79, 0.372], size: [1.1, 0.03, 0.16] },
    S2_ResetButton: { at: [-2.287, 0.79, 0.057], size: [0.1, 0.02, 0.1] },
    S2_CentreFlameAnchor: { at: [-2.683, 0.944, 0.225], empty: true },
  },
  's3-zones': {
    S3_Zone_Outer: { at: [2.798, 1.33, 0.083], size: [0.33, 0.6, 0.05] },
    S3_Zone_Luminous: { at: [2.786, 1.34, 0.099], size: [0.26, 0.52, 0.05] },
    S3_Zone_InnerDark: { at: [2.765, 1.16, 0.129], size: [0.12, 0.2, 0.05] },
    S3_Label0: { at: [3.175, 1.739, 0.301], size: [0.5, 0.17, 0.02] },
    S3_Label1: { at: [3.174, 1.524, 0.3], size: [0.5, 0.17, 0.02] },
    S3_Label2: { at: [3.156, 1.304, 0.287], size: [0.5, 0.17, 0.02] },
  },
  's4-types': {
    S4_Display0: { at: [-5.4, 1.18, 1.75], size: [0.34, 0.52, 0.34] },
    S4_Display1: { at: [-5.4, 1.18, 3.05], size: [0.34, 0.52, 0.34] },
    S4_Card0: { at: [-5.05, 0.926, 1.75], size: [0.22, 0.01, 0.32] },
    S4_Card1: { at: [-5.05, 0.926, 3.05], size: [0.22, 0.01, 0.32] },
    S4_COWarning: { at: [-5.744, 2.149, 2.4], size: [0.02, 0.2, 0.2] },
    S4_FlameAnchor0: { at: [-5.4, 1.17, 1.75], empty: true },
    S4_FlameAnchor1: { at: [-5.4, 1.17, 3.05], empty: true },
    S4_SootBounds: { at: [-5.4, 1.36, 3.05], size: [0.11, 0.06, 0.11], empty: true },
  },
  's5-uses': {
    S5_Cooking: { at: [5.388, 1.064, 1.1], size: [0.32, 0.1, 0.5] },
    S5_Transport: { at: [5.424, 1.125, 1.96], size: [0.2, 0.25, 0.38] },
    S5_Heating: { at: [5.42, 1.205, 2.807], size: [0.3, 0.45, 0.5] },
    S5_Electricity: { at: [5.4, 1.13, 3.65], size: [0.36, 0.3, 0.5] },
    S5_Arrow_Cooking: { at: [5.4, 1.45, 1.1], size: [0.05, 0.22, 0.05] },
    S5_Arrow_Transport: { at: [5.4, 1.45, 1.95], size: [0.05, 0.22, 0.05] },
    S5_Arrow_Heating: { at: [5.4, 1.45, 2.8], size: [0.05, 0.22, 0.05] },
    S5_Arrow_Electricity: { at: [5.4, 1.45, 3.65], size: [0.05, 0.22, 0.05] },
    S5_StoveFlameAnchor: { at: [5.42, 1.085, 0.98], empty: true },
    S5_BoilerFlameAnchor: { at: [5.4, 1.17, 2.7], empty: true },
    S5_SteamAnchor0: { at: [5.48, 1.18, 3.77], empty: true },
    S5_SteamAnchor1: { at: [5.34, 1.18, 3.81], empty: true },
  },
  's6-safety': {
    S6_Choice0: { at: [-2.3, 1.45, 4.466], size: [0.9, 0.22, 0.04] },
    S6_Choice1: { at: [-2.3, 1.18, 4.466], size: [0.9, 0.22, 0.04] },
    S6_Choice2: { at: [-2.3, 0.91, 4.466], size: [0.9, 0.22, 0.04] },
    S6_AlarmBeacon: { at: [3.75, 1.72, 4.49], size: [0.12, 0.12, 0.07] },
    S6_ExitSign: { at: [2.9, 2.5, 4.457], size: [0.5, 0.2, 0.06] },
    S6_TrainingFlameAnchor: { at: [-0.4, 0.84, 3.83], empty: true },
  },
};

interface Focus { position: THREE.Vector3; target: THREE.Vector3 }
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** Desktop camera framings, converted from the Blender cameras CAM_Hero / CAM_S2…S6 / CAM_Learner. */
const FOCI: Record<CombustionSceneId, Focus> = {
  intro: { position: v(0.05, 1.58, -0.05), target: v(0.05, 1.2, -2.4) },
  triangle: { position: v(-1.55, 1.45, 1.95), target: v(-2.7, 1.3, 0.2) },
  zones: { position: v(1.65, 1.5, 1.6), target: v(2.75, 1.45, 0.15) },
  types: { position: v(-3.7, 1.62, 2.4), target: v(-5.4, 1.2, 2.4) },
  uses: { position: v(2.7, 1.75, 2.4), target: v(5.4, 1.0, 2.4) },
  safety: { position: v(0.7, 1.75, 0.4), target: v(0.7, 1.3, 4.5) },
  quiz: { position: v(0, 1.4, 1.8), target: v(0, 1.15, -1.6) },
};
/** Where the learner stands in VR for each station (floor level). */
const VR_SPOTS: Record<CombustionSceneId, THREE.Vector3> = {
  intro: v(0, 0, -0.6),
  triangle: v(-2, 0, 1),
  zones: v(2.2, 0, 0.85),
  types: v(-4.5, 0, 2.4),
  uses: v(4.4, 0, 2.4),
  safety: v(-1.8, 0, 3.5),
  quiz: v(0, 0, 1.8),
};

/**
 * Rig yaw for a station so the learner faces it after a VR move (same convention as spawnYawRadians in
 * @xr-school/simulation-web: yaw 0 faces -Z).
 */
export function vrYawFor(scene: CombustionSceneId): number {
  const spot = VR_SPOTS[scene];
  const target = FOCI[scene].target;
  return Math.atan2(-(target.x - spot.x), -(target.z - spot.z));
}

const ZONE_NODES: Record<Zone, string> = { inner: 'S3_Zone_InnerDark', middle: 'S3_Zone_Luminous', outer: 'S3_Zone_Outer' };
const LABEL_NODES: Record<Zone, string> = { outer: 'S3_Label0', middle: 'S3_Label1', inner: 'S3_Label2' };
const USE_NODES: Record<Use, string> = { cooking: 'Cooking', transport: 'Transport', heating: 'Heating', electricity: 'Electricity' };
const TOKEN_NODES: Record<Token, string> = { fuel: 'S2_Token_Fuel', oxygen: 'S2_Token_Oxygen', heat: 'S2_Token_Heat' };
/** Along the tray (station's local x, rotated 35 degrees), fuel / oxygen / heat sit left to right. */
const TRAY_AXIS = v(Math.cos(THREE.MathUtils.degToRad(35)), 0, -Math.sin(THREE.MathUtils.degToRad(35)));
const TRAY_OFFSET: Record<Token, number> = { oxygen: -0.36, fuel: 0, heat: 0.36 };
const TRAY_SCALE = 0.42;
const BEACON_HZ = 0.8;
const FLAME_FADE_SECONDS = 0.6;

function fallbackStation(station: Station): () => THREE.Group {
  return () => {
    const group = new THREE.Group();
    for (const [name, node] of Object.entries(NODES[station])) {
      const object = node.empty
        ? new THREE.Object3D()
        : new THREE.Mesh(new THREE.BoxGeometry(...(node.size ?? [0.1, 0.1, 0.1])),
          new THREE.MeshStandardMaterial({ color: 0xb8b0a4, roughness: 0.7 }));
      object.name = name;
      object.position.set(...node.at);
      if (node.empty && node.size) object.scale.set(...node.size);
      group.add(object);
    }
    if (station === 'lab-room') {
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(12, 9), new THREE.MeshStandardMaterial({ color: 0xd9c7a8 }));
      floor.rotation.x = -Math.PI / 2;
      floor.name = 'fallback-floor';
      group.add(floor);
    }
    return group;
  };
}

export async function createCombustionLabScene(
  scene: THREE.Scene,
  assets: GlbAssetLoader,
  { reducedMotion, onDiagnostic }: {
    reducedMotion: boolean;
    onEvent: (event: CombustionAction) => void;
    onDiagnostic?: (message: string) => void;
  },
) {
  const root = new THREE.Group();
  root.name = 'combustion-lab';
  scene.add(root);

  const hemisphere = new THREE.HemisphereLight(0xfff4e6, 0x9b8468, 1.6);
  const key = new THREE.DirectionalLight(0xffe2c0, 1.6);
  key.position.set(1.5, 6, 3);
  const glow = new THREE.PointLight(0xffa04a, 0.6, 2.5, 2);
  glow.position.set(-0.35, 1.25, -1.55);
  root.add(hemisphere, key, glow);

  const loaded = await Promise.all(
    STATIONS.map(name => assets.loadOrFallback(`${MODELS}/${name}.glb`, fallbackStation(name), onDiagnostic)),
  );
  const unlit = new Map<THREE.Material, THREE.Material>();
  for (const group of loaded) {
    root.add(group);
    group.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const swapped = materials.map(material => {
        if (material.name !== 'MAT_VC_Glow') return material;
        if (!unlit.has(material)) unlit.set(material, new THREE.MeshBasicMaterial({ vertexColors: true, name: 'MAT_VC_Glow' }));
        return unlit.get(material)!;
      });
      mesh.material = Array.isArray(mesh.material) ? swapped : swapped[0]!;
    });
  }
  root.updateMatrixWorld(true);

  const node = (name: string) => {
    const found = root.getObjectByName(name);
    if (!found) throw new Error(`combustion lab: missing node ${name}`);
    return found;
  };
  const at = (name: string) => node(name).getWorldPosition(new THREE.Vector3());

  // ---------------------------------------------------------------- pick proxies for targets with no mesh of their own
  const pickMaterial = new THREE.MeshBasicMaterial({ visible: false });
  const proxy = (name: string, geometry: THREE.BufferGeometry, position: THREE.Vector3) => {
    const mesh = new THREE.Mesh(geometry, pickMaterial);
    mesh.name = name;
    mesh.position.copy(position);
    root.add(mesh);
    return mesh;
  };
  const airProxy = proxy('pick-air', new THREE.BoxGeometry(0.44, 0.08, 0.36), at('S1_AirVents'));
  const flameProxy = proxy('pick-flame', new THREE.SphereGeometry(0.06, 12, 8), at('S1_FlameAnchor').add(v(0, 0.06, 0)));
  const cards = at('S4_Card0').add(at('S4_Card1')).multiplyScalar(0.5);
  const productsProxy = proxy('pick-products', new THREE.BoxGeometry(0.3, 0.12, 1.7), cards.add(v(0, 0.05, 0)));

  const targets = {
    'intro-wax': node('S1_Wax'),
    'intro-air': airProxy,
    'intro-flame': flameProxy,
    'token-fuel': node(TOKEN_NODES.fuel),
    'token-oxygen': node(TOKEN_NODES.oxygen),
    'token-heat': node(TOKEN_NODES.heat),
    'triangle-reset': node('S2_ResetButton'),
    'zone-inner': node(ZONE_NODES.inner),
    'zone-middle': node(ZONE_NODES.middle),
    'zone-outer': node(ZONE_NODES.outer),
    'display-blue': node('S4_Display0'),
    'display-yellow': node('S4_Display1'),
    products: productsProxy,
    'use-cooking': node('S5_Cooking'),
    'use-transport': node('S5_Transport'),
    'use-heating': node('S5_Heating'),
    'use-electricity': node('S5_Electricity'),
  } satisfies Record<CombustionTargetId, THREE.Object3D>;

  // ---------------------------------------------------------------- tokens: slots and tray places
  const slots = {} as Record<Token, THREE.Vector3>;
  const tokenScale = {} as Record<Token, THREE.Vector3>;
  const trayCentre = at('S2_TokenTray');
  const trays = {} as Record<Token, THREE.Vector3>;
  for (const token of ['fuel', 'oxygen', 'heat'] as const) {
    const object = targets[`token-${token}`];
    slots[token] = object.position.clone();
    tokenScale[token] = object.scale.clone();
    trays[token] = trayCentre.clone().addScaledVector(TRAY_AXIS, TRAY_OFFSET[token]).add(v(0, 0.11, 0));
  }

  // ---------------------------------------------------------------- flames
  const flames = createFlameField({ reducedMotion });
  root.add(flames.object);
  const flame = (variant: FlameVariant, anchor: string, scale: number, offset = v(0, 0, 0)) =>
    flames.add(variant, at(anchor).add(offset), scale);
  const introFlame = flame('candle', 'S1_FlameAnchor', 3.0);
  flame('gas', 'S1_TubeFlameAnchor0', 1.6);
  flame('yellow', 'S1_TubeFlameAnchor1', 1.6);
  flame('green', 'S1_TubeFlameAnchor2', 1.6);
  flame('candle', 'S1_SpiritFlameAnchor', 2.0);
  const triangleFlame = flame('candle', 'S2_CentreFlameAnchor', 3.2);
  const blueFlame = flame('gas', 'S4_FlameAnchor0', 2.4);
  const yellowFlame = flame('sooty', 'S4_FlameAnchor1', 1.5);
  for (let k = 0; k < 14; k += 1) {
    const a = (k / 14) * Math.PI * 2;
    flame('gas', 'S5_StoveFlameAnchor', 0.35, v(0.034 * Math.cos(a), 0, 0.034 * Math.sin(a)));
  }
  for (let k = 0; k < 6; k += 1) flame('gas', 'S5_BoilerFlameAnchor', 0.25, v(0, 0, -0.035 + k * 0.014));
  for (const [dx, dz, scale] of [[-0.06, 0.02, 0.8], [0, 0, 1], [0.06, 0.03, 0.75], [0.03, -0.01, 0.6]] as const) {
    flame('sooty', 'S6_TrainingFlameAnchor', scale, v(dx, 0, dz));
  }
  const flameHandles: Record<'triangle' | 'intro' | 'display-blue' | 'display-yellow', FlameHandle> = {
    triangle: triangleFlame, intro: introFlame, 'display-blue': blueFlame, 'display-yellow': yellowFlame,
  };

  // ---------------------------------------------------------------- particles
  const particles = createParticleSystem({ reducedMotion });
  root.add(particles.object);
  const bounds = node('S4_SootBounds');
  const sootBox = new THREE.Box3(at('S4_SootBounds').sub(bounds.scale), at('S4_SootBounds').add(bounds.scale));
  particles.addEmitter('air', { kind: 'air', origin: at('S1_AirVents').add(v(0, 0.12, 0)), rate: 6, direction: v(0, -1, 0) });
  particles.addEmitter('ember', { kind: 'ember', origin: at('S1_FlameAnchor').add(v(0, 0.1, 0)), rate: 0.4 });
  particles.addEmitter('soot', { kind: 'soot', origin: sootBox.getCenter(new THREE.Vector3()), rate: 10, bounds: sootBox });
  particles.addEmitter('steam0', { kind: 'steam', origin: at('S5_SteamAnchor0'), rate: 4 });
  particles.addEmitter('steam1', { kind: 'steam', origin: at('S5_SteamAnchor1'), rate: 4 });
  particles.addEmitter('wisp', { kind: 'wisp', origin: at('S2_CentreFlameAnchor').add(v(0, 0.1, 0)), rate: 0 });
  const EMITTERS_BY_SCENE: Partial<Record<CombustionSceneId, string[]>> = {
    intro: ['air', 'ember'],
    types: ['soot'],
    uses: ['steam0', 'steam1'],
  };
  const ALL_EMITTERS = ['air', 'ember', 'soot', 'steam0', 'steam1', 'wisp'];

  // ---------------------------------------------------------------- state-driven pieces
  const introMarker = new THREE.MeshBasicMaterial({ color: 0x3ddc84 });
  const markers = {} as Record<IntroTarget, THREE.Mesh>;
  for (const target of ['wax', 'air', 'flame'] as const) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.006, 6, 32), introMarker);
    ring.rotation.x = Math.PI / 2;
    ring.position.copy(new THREE.Box3().setFromObject(targets[`intro-${target}`]).getCenter(new THREE.Vector3()));
    ring.visible = false;
    ring.name = `intro-found-${target}`;
    root.add(ring);
    markers[target] = ring;
  }
  const zoneMaterials = {} as Record<Zone, THREE.MeshStandardMaterial[]>;
  for (const zone of ['inner', 'middle', 'outer'] as const) {
    zoneMaterials[zone] = [];
    targets[`zone-${zone}`].traverse(object => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      const own = (mesh.material as THREE.MeshStandardMaterial).clone();
      mesh.material = own;
      zoneMaterials[zone].push(own);
    });
  }
  const labels = (Object.keys(LABEL_NODES) as Zone[]).reduce(
    (out, zone) => ({ ...out, [zone]: node(LABEL_NODES[zone]) }), {} as Record<Zone, THREE.Object3D>);
  const products = [node('S4_Card0'), node('S4_Card1'), node('S4_COWarning')];
  const arrows = (Object.keys(USE_NODES) as Use[]).reduce(
    (out, use) => ({ ...out, [use]: node(`S5_Arrow_${USE_NODES[use]}`) }), {} as Record<Use, THREE.Object3D>);
  const arrowBase = (Object.keys(arrows) as Use[]).reduce(
    (out, use) => ({ ...out, [use]: arrows[use].position.y }), {} as Record<Use, number>);
  const beacon = node('S6_AlarmBeacon');
  const beaconMaterials: THREE.MeshStandardMaterial[] = [];
  beacon.traverse(object => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    const own = new THREE.MeshStandardMaterial({ color: 0xd8231f, emissive: 0xff2a1a, emissiveIntensity: 0 });
    mesh.material = own;
    beaconMaterials.push(own);
  });

  let current: CombustionState | null = null;
  let wasBurning = true;
  let alarmOn = false;
  let beaconLevel = 0;
  let time = 0;

  function apply(state: CombustionState) {
    current = state;
    for (const target of ['wax', 'air', 'flame'] as const) markers[target].visible = state.intro.found.includes(target);

    const burning = flameBurning(state);
    triangleFlame.setIntensity(burning ? 1 : 0, FLAME_FADE_SECONDS);
    if (wasBurning && !burning) particles.burst('wisp', 12);
    wasBurning = burning;
    for (const token of ['fuel', 'oxygen', 'heat'] as const) {
      const object = targets[`token-${token}`];
      const removed = state.triangle.removed.includes(token);
      object.position.copy(removed ? trays[token] : slots[token]);
      object.scale.copy(tokenScale[token]).multiplyScalar(removed ? TRAY_SCALE : 1);
    }

    for (const zone of ['inner', 'middle', 'outer'] as const) {
      const inspected = state.zones.inspected.includes(zone);
      labels[zone].visible = inspected;
      for (const material of zoneMaterials[zone]) material.emissiveIntensity = inspected ? 1.6 : 1;
    }

    for (const object of products) object.visible = state.types.revealed;
    for (const use of Object.keys(arrows) as Use[]) arrows[use].visible = state.uses.selected.includes(use);

    const active = new Set(EMITTERS_BY_SCENE[state.scene] ?? []);
    for (const id of ALL_EMITTERS) particles.setActive(id, active.has(id));

    alarmOn = state.scene === 'safety' && state.safety.current === ALARM_SCENARIO && !state.safety.answered[ALARM_SCENARIO];
  }

  // Guide arrow: a bright downward arrow that bobs above whatever the learner should click next.
  const guideMaterial = new THREE.MeshBasicMaterial({ color: 0xffd23f, depthTest: false, transparent: true });
  const guideHead = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.07, 16), guideMaterial);
  guideHead.rotation.x = Math.PI;
  guideHead.position.y = 0.035;
  const guideShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.07, 8), guideMaterial);
  guideShaft.position.y = 0.105;
  const guide = new THREE.Group();
  guide.name = 'guide-arrow';
  guide.add(guideHead, guideShaft);
  for (const part of [guideHead, guideShaft]) part.renderOrder = 999;
  guide.scale.setScalar(1.6);
  guide.visible = false;
  root.add(guide);
  let guideIds: CombustionTargetId[] | null = null;
  const guideBox = new THREE.Box3();
  const guideScratch = new THREE.Box3();

  function placeGuide() {
    if (!guideIds?.length) {
      guide.visible = false;
      return;
    }
    guideBox.makeEmpty();
    for (const id of guideIds) {
      const target = targets[id];
      target.updateWorldMatrix(true, true);
      guideBox.union(guideScratch.setFromObject(target));
    }
    if (guideBox.isEmpty()) {
      guide.visible = false;
      return;
    }
    const centre = guideBox.getCenter(new THREE.Vector3());
    const bob = reducedMotion ? 0 : 0.03 * (0.5 + 0.5 * Math.sin(time * 4));
    guide.position.set(centre.x, guideBox.max.y + 0.05 + bob, centre.z);
    guide.visible = true;
  }

  function update(dt: number) {
    time += dt;
    placeGuide();
    flames.update(dt);
    particles.update(dt);
    beaconLevel = alarmOn ? 0.6 + 1.4 * (0.5 + 0.5 * Math.sin(time * Math.PI * 2 * BEACON_HZ)) : 0;
    for (const material of beaconMaterials) material.emissiveIntensity = beaconLevel;
    if (current) {
      for (const use of Object.keys(arrows) as Use[]) {
        if (arrows[use].visible) arrows[use].position.y = arrowBase[use] + (reducedMotion ? 0 : 0.02 * Math.sin(time * 3));
      }
    }
  }

  return {
    apply,
    update,
    targets,
    tokenSlot: (token: Token) => slots[token].clone(),
    tokenTray: (token: Token) => trays[token].clone(),
    REMOVE_DISTANCE,
    focusFor: (scene: CombustionSceneId) => ({ position: FOCI[scene].position.clone(), target: FOCI[scene].target.clone() }),
    vrSpotFor: (scene: CombustionSceneId) => VR_SPOTS[scene].clone(),
    flameIntensity: (where: keyof typeof flameHandles) => flameHandles[where].intensity(),
    emitterActive: (id: string) => particles.isActive(id),
    beaconIntensity: () => beaconLevel,
    labelVisible: (zone: Zone) => labels[zone].visible,
    productsVisible: () => products.every(object => object.visible),
    arrowVisible: (use: Use) => arrows[use].visible,
    /** Points the guide arrow at these targets (their combined centre); null hides it. */
    setGuideArrow(ids: readonly CombustionTargetId[] | null) {
      guideIds = ids ? [...ids] : null;
      placeGuide();
    },
    guideArrow: () => ({ visible: guide.visible, position: guide.position.clone() }),
    sootBounds: () => sootBox.clone(),
    particlePositions(): THREE.Vector3[] {
      const position = particles.object.geometry.getAttribute('position');
      const alpha = particles.object.geometry.getAttribute('aAlpha');
      const out: THREE.Vector3[] = [];
      for (let i = 0; i < position.count; i += 1) {
        if (alpha.getX(i) > 0) out.push(v(position.getX(i), position.getY(i), position.getZ(i)));
      }
      return out;
    },
    dispose() {
      flames.dispose();
      particles.dispose();
      pickMaterial.dispose();
      introMarker.dispose();
      guideMaterial.dispose();
      for (const material of unlit.values()) material.dispose();
      disposeObjectTree(root);
      scene.remove(root);
    },
  };
}

export type CombustionLabScene = Awaited<ReturnType<typeof createCombustionLabScene>>;
