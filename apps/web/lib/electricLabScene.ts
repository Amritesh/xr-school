import * as THREE from 'three';
import { createCurrentFlow, pathFromExtras } from './circuit/currentFlow';
import { SAMPLES, TORCH_PARTS, evaluateTorch, type CurrentLevel, type Part, type Sample, type Terminal, type TorchFault, type TorchPart, type WireId } from './circuit/circuitDomain';
import {
  EXHIBITS,
  stationCircuit,
  torchFault,
  torchOn,
  type ElectricAction,
  type ElectricSceneId,
  type ElectricState,
  type Exhibit,
} from './electricLabLesson';
import { createPixi } from './pixi/pixi';
import { disposeObjectTree, type GlbAssetLoader } from './world-builder/glbAssets';

/**
 * The Electric Current lab: one room, six stations, all visible at once (the learner turns between them).
 * Models come from scripts/blender/export_electric_current_kit.py (already in three.js Y-up coordinates).
 * Current is drawn at runtime by currentFlow; Pixi is moved between the room's PixiSpot_* empties.
 */

export const MODELS = '/models/electric-current-lab';
export const STATIONS = ['lab-room', 's1-current-flow', 's2-circuit-kit', 's3-conductors', 's4-torch', 's5-appliances', 's6-safety'] as const;
type Station = (typeof STATIONS)[number];
/** Snap distances in metres: a part to its slot, a wire end to a terminal post. */
export const SNAP_RADIUS = { part: 0.08, wireEnd: 0.06 } as const;

const TERMINALS: readonly Terminal[] = ['battery+', 'battery-', 'switchA', 'switchB', 'bulbA', 'bulbB'];
const PARTS: readonly Part[] = ['battery', 'switch', 'bulb'];
const WIRES: readonly WireId[] = ['A', 'B', 'C'];

export type ElectricTargetId =
  | 'big-cell' | 'big-lamp' | 'complete-a' | 'complete-b'
  | 'part-battery' | 'part-switch' | 'part-bulb' | 'slot-battery' | 'slot-switch' | 'slot-bulb'
  | `wire-${WireId}-${0 | 1}` | `terminal-${Terminal}` | 'switch-lever'
  | `sample-${Sample}` | 'tester' | 'tray-conductor' | 'tray-insulator'
  | `torch-${TorchPart}` | `exhibit-${Exhibit}` | `safety-card-${0 | 1 | 2 | 3}`;

const TARGETS_BY_SCENE: Record<ElectricSceneId, readonly ElectricTargetId[]> = {
  current: ['big-cell', 'big-lamp', 'complete-a', 'complete-b'],
  build: [
    ...PARTS.map(part => `part-${part}` as const), ...PARTS.map(part => `slot-${part}` as const),
    ...WIRES.flatMap(wire => [`wire-${wire}-0`, `wire-${wire}-1`] as const),
    ...TERMINALS.map(terminal => `terminal-${terminal}` as const), 'switch-lever',
  ],
  materials: [...SAMPLES.map(sample => `sample-${sample}` as const), 'tester', 'tray-conductor', 'tray-insulator'],
  torch: ['torch-button', 'torch-cells', 'torch-strip', 'torch-bulb'],
  uses: EXHIBITS.map(exhibit => `exhibit-${exhibit}` as const),
  // Only the scenario cards are interactive; the socket and the damaged cable are warning-only props.
  safety: ['safety-card-0', 'safety-card-1', 'safety-card-2', 'safety-card-3'],
  quiz: [],
};
export const targetsFor = (scene: ElectricSceneId): readonly ElectricTargetId[] => TARGETS_BY_SCENE[scene];

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
interface Focus { position: THREE.Vector3; target: THREE.Vector3 }
/** Desktop framings from the Blender cameras CAM_S1…S6 and CAM_Hero (converted to three.js). */
const FOCI: Record<ElectricSceneId, Focus> = {
  current: { position: v(0.1, 1.72, 0.3), target: v(-0.05, 1.0, -1.45) },
  build: { position: v(-1.83, 1.45, 0.73), target: v(-2.75, 0.95, 0.36) },
  materials: { position: v(1.78, 1.5, 0.86), target: v(2.7, 0.95, 0.35) },
  torch: { position: v(-3.79, 1.38, 2.68), target: v(-4.53, 0.98, 2.85) },
  uses: { position: v(2.78, 1.45, 2.29), target: v(4.6, 1.08, 2.62) },
  safety: { position: v(-1.0, 1.45, 2.08), target: v(-0.95, 1.25, 4.18) },
  quiz: { position: v(0.25, 1.62, 3.6), target: v(0.0, 1.05, -1.4) },
};
/** How far (metres, on the floor) the learner stands from each station's focus in VR: props within reach. */
const VR_REACH: Record<ElectricSceneId, number> = {
  current: 1.25, build: 0.65, materials: 0.7, torch: 0.7, uses: 1.0, safety: 0.9, quiz: 0,
};
function vrSpot(scene: ElectricSceneId): THREE.Vector3 {
  const { position, target } = FOCI[scene];
  if (VR_REACH[scene] === 0) return v(0, 0, 1.8);
  const out = v(position.x - target.x, 0, position.z - target.z).normalize().multiplyScalar(VR_REACH[scene]);
  return out.add(v(target.x, 0, target.z));
}
/** Rig yaw so the learner faces the station after a VR move (yaw 0 faces -Z). */
export function vrYawFor(scene: ElectricSceneId): number {
  const spot = vrSpot(scene);
  const target = FOCI[scene].target;
  return Math.atan2(-(target.x - spot.x), -(target.z - spot.z));
}

const PIXI_SPOT: Record<ElectricSceneId, string> = {
  current: 'PixiSpot_S1', build: 'PixiSpot_S2', materials: 'PixiSpot_S3', torch: 'PixiSpot_S4',
  uses: 'PixiSpot_S5', safety: 'PixiSpot_S6', quiz: 'PixiSpot_Hero',
};
const SAMPLE_NODES: Record<Sample, string> = {
  copper: 'S3_InTest_Copper', aluminium: 'S3_Sample_Aluminium', steel: 'S3_Sample_SteelNail',
  plastic: 'S3_Sample_PlasticRuler', rubber: 'S3_Sample_RubberBlock', wood: 'S3_Sample_DryWood', glass: 'S3_Sample_GlassRod',
};
const SAFETY_CARD_NODES = ['S6_Card_wet_hands', 'S6_Card_frayed', 'S6_Card_socket', 'S6_Card_water'] as const;
const TERMINAL_NODES: Record<Terminal, string> = {
  'battery+': 'Battery_PositiveTerminal_SnapPoint', 'battery-': 'Battery_NegativeTerminal_SnapPoint',
  switchA: 'Switch_TerminalA_SnapPoint', switchB: 'Switch_TerminalB_SnapPoint',
  bulbA: 'Bulb_TerminalA_SnapPoint', bulbB: 'Bulb_TerminalB_SnapPoint',
};
const TERMINAL_PART: Record<Terminal, Part> = {
  'battery+': 'battery', 'battery-': 'battery', switchA: 'switch', switchB: 'switch', bulbA: 'bulb', bulbB: 'bulb',
};
const OTHER_SIDE: Partial<Record<Terminal, Terminal>> = { switchA: 'switchB', switchB: 'switchA', bulbA: 'bulbB', bulbB: 'bulbA' };
/** Nodes that move with each part when it goes between the tray and its slot. */
const PART_NODES: Record<Part, readonly string[]> = {
  battery: ['Battery', TERMINAL_NODES['battery+'], TERMINAL_NODES['battery-']],
  switch: ['Switch', 'Switch_Lever', TERMINAL_NODES.switchA, TERMINAL_NODES.switchB],
  bulb: ['Bulb', 'Bulb_Glow', 'Bulb_Halo', TERMINAL_NODES.bulbA, TERMINAL_NODES.bulbB],
};
const HALO_ANCHORS = ['S1_Lamp_Halo', 'Bulb_Halo', 'S3_Bulb_Halo', 'S4_Torch_Halo', 'S5_Kettle_HeatHalo', 'S5_DeskLamp_LightPool'] as const;
/** The exported lever is closed (−24° about its Blender-local Y = glTF-local −Z); open is +24°. */
const LEVER_OPEN_RADIANS = THREE.MathUtils.degToRad(48);

/** How much of the exported torch beam is kept: it must stop short of Pixi (owner). */
const BEAM_SCALE = 0.3;
const PURPLE = 0x7a2cff;
const ENERGY = 0xffc300;
const HEAT = new THREE.Color(0xff6b00);
const WIRE_RED = 0xd92b37;
const WIRE_BLACK = 0x26242e;
const WIRE_BLUE = 0x2563eb;
const TUBE_RADIUS = 0.0042;
const FAN_RAD_PER_S = 12;
const CEILING_FAN_RAD_PER_S = 1.2;

type V3 = [number, number, number];
interface FallbackNode { at: V3; size?: V3; path?: [V3, V3]; face?: string }
/** Node positions as exported (bounds centres); offline fallbacks keep the same layout and names. */
const NODES: Record<Station, Record<string, FallbackNode>> = {
  'lab-room': {
    PixiSpot_Hero: { at: [-0.75, 1.32, 0.95], face: 'happy' },
    PixiSpot_S1: { at: [-0.645, 1.413, -0.866], face: 'curious' },
    PixiSpot_S2: { at: [-2.827, 1.118, 0.818], face: 'curious' },
    PixiSpot_S3: { at: [2.363, 1.164, -0.051], face: 'happy' },
    PixiSpot_S4: { at: [-4.448, 1.155, 3.293], face: 'curious' },
    PixiSpot_S5: { at: [3.882, 1.483, 1.942], face: 'happy' },
    PixiSpot_S6: { at: [-0.329, 1.395, 3.114], face: 'careful' },
    Room_CeilingFan_Blades: { at: [0, 3.008, -0.299], size: [1.47, 0.07, 1.47] },
  },
  's1-current-flow': {
    S1_BigCell: { at: [-0.838, 1.01, -1.457], size: [0.245, 0.181, 0.34] },
    S1_Lamp_Glow: { at: [0.84, 1.179, -1.45], size: [0.063, 0.069, 0.063] },
    S1_Lamp_Halo: { at: [0.84, 1.172, -1.45] },
    S1_Torch: { at: [0.259, 0.948, -1.141], size: [0.248, 0.055, 0.171] },
    S1_Marker: { at: [-0.86, 0.966, -1.45], size: [0.462, 0.022, 0.462] },
    S1_Back_Core_Path: { at: [-0.86, 1.025, -1.64], path: [[-0.86, 1.025, -1.64], [0.906, 1.046, -1.549]] },
    S1_Front_Core_Path: { at: [0.906, 1.046, -1.351], path: [[0.906, 1.046, -1.351], [-0.86, 1.025, -1.26]] },
  },
  's2-circuit-kit': {
    Battery: { at: [-2.886, 0.971, 0.522], size: [0.155, 0.051, 0.19] },
    Battery_PositiveTerminal_SnapPoint: { at: [-2.833, 0.971, 0.471] },
    Battery_NegativeTerminal_SnapPoint: { at: [-2.9, 0.971, 0.595] },
    Switch: { at: [-2.594, 0.968, 0.407], size: [0.118, 0.046, 0.139] },
    Switch_Lever: { at: [-2.601, 1.0, 0.406], size: [0.01, 0.05, 0.01] },
    Switch_TerminalA_SnapPoint: { at: [-2.596, 0.987, 0.457] },
    Switch_TerminalB_SnapPoint: { at: [-2.554, 0.987, 0.378] },
    Bulb: { at: [-2.67, 0.998, 0.082], size: [0.104, 0.105, 0.112] },
    Bulb_Glow: { at: [-2.67, 1.031, 0.082], size: [0.028, 0.023, 0.028] },
    Bulb_Halo: { at: [-2.67, 1.029, 0.082] },
    Bulb_TerminalA_SnapPoint: { at: [-2.666, 0.987, 0.122] },
    Bulb_TerminalB_SnapPoint: { at: [-2.635, 0.987, 0.064] },
    Wire_A: { at: [-2.714, 0.979, 0.464], size: [0.254, 0.027, 0.223] },
    Wire_B: { at: [-2.61, 0.99, 0.25], size: [0.293, 0.018, 0.274] },
    Wire_C: { at: [-2.861, 0.979, 0.262], size: [0.532, 0.027, 0.685] },
    Wire_C_Loose: { at: [-2.781, 0.969, 0.095], size: [0.356, 0.048, 0.38] },
    Wire_A_Path: { at: [-2.833, 0.971, 0.471], path: [[-2.833, 0.971, 0.471], [-2.596, 0.987, 0.457]] },
    Wire_B_Path: { at: [-2.554, 0.987, 0.378], path: [[-2.554, 0.987, 0.378], [-2.666, 0.987, 0.122]] },
    Wire_C_Path: { at: [-2.635, 0.987, 0.064], path: [[-2.635, 0.987, 0.064], [-2.9, 0.971, 0.595]] },
    Wire_C_Loose_Path: { at: [-2.635, 0.987, 0.064], path: [[-2.635, 0.987, 0.064], [-2.945, 0.951, 0.173]] },
    S2_SpareLead: { at: [-2.434, 0.926, -0.167], size: [0.409, 0.011, 0.302] },
    S2_Marker: { at: [-2.9, 0.955, 0.595], size: [0.116, 0.006, 0.116] },
  },
  's3-conductors': {
    S3_Bulb_Glow: { at: [2.775, 1.031, 0.173], size: [0.028, 0.023, 0.028] },
    S3_Bulb_Halo: { at: [2.775, 1.029, 0.173] },
    S3_ClipLeft: { at: [2.502, 0.965, -0.019], size: [0.048, 0.016, 0.071] },
    S3_ClipRight: { at: [2.614, 0.965, 0.19], size: [0.048, 0.016, 0.071] },
    S3_InTest_Copper: { at: [2.558, 0.965, 0.086], size: [0.099, 0.004, 0.153] },
    S3_Sample_Aluminium: { at: [2.844, 0.952, 0.364], size: [0.122, 0.004, 0.088] },
    S3_Sample_SteelNail: { at: [2.878, 0.955, 0.436], size: [0.119, 0.018, 0.075] },
    S3_Sample_PlasticRuler: { at: [2.919, 0.952, 0.505], size: [0.133, 0.005, 0.097] },
    S3_Sample_RubberBlock: { at: [2.962, 0.965, 0.584], size: [0.085, 0.03, 0.077] },
    S3_Sample_DryWood: { at: [3.0, 0.96, 0.654], size: [0.122, 0.02, 0.088] },
    S3_Sample_GlassRod: { at: [3.038, 0.958, 0.725], size: [0.113, 0.016, 0.071] },
    S3_Tray_Conductor: { at: [2.622, 0.955, 0.574], size: [0.329, 0.07, 0.366] },
    S3_Tray_Insulator: { at: [2.78, 0.955, 0.874], size: [0.334, 0.07, 0.369] },
    S3_Lead1_Path: { at: [2.603, 0.971, -0.063], path: [[2.603, 0.971, -0.063], [2.502, 0.965, -0.019]] },
    S3_Lead2_Path: { at: [2.627, 0.965, 0.213], path: [[2.627, 0.965, 0.213], [2.74, 0.987, 0.155]] },
    S3_Lead3_Path: { at: [2.772, 0.987, 0.213], path: [[2.772, 0.987, 0.213], [2.537, 0.971, -0.187]] },
    S3_Marker: { at: [2.844, 0.96, 0.364], size: [0.143, 0.006, 0.143] },
  },
  's4-torch': {
    S4_Bulb_Broken: { at: [-4.635, 1.005, 2.891], size: [0.068, 0.068, 0.108] },
    S4_Bulb_New: { at: [-4.449, 0.974, 2.568], size: [0.068, 0.068, 0.108] },
    S4_Button: { at: [-4.592, 1.063, 3.074], size: [0.025, 0.016, 0.032] },
    S4_Cell_Back: { at: [-4.579, 1.005, 3.133], size: [0.081, 0.061, 0.125] },
    S4_Cell_Flat: { at: [-4.605, 1.005, 3.011], size: [0.081, 0.061, 0.125] },
    S4_Cell_Fresh: { at: [-4.417, 0.968, 2.698], size: [0.081, 0.061, 0.125] },
    S4_Marker: { at: [-4.504, 0.926, 3.194], size: [0.106, 0.006, 0.106] },
    S4_Strip_Bent: { at: [-4.575, 1.051, 3.15], size: [0.043, 0.019, 0.145] },
    S4_Strip_Fixed: { at: [-4.575, 1.027, 3.153], size: [0.044, 0.035, 0.149] },
    S4_Torch_Beam: { at: [-4.738, 1.005, 2.559], size: [0.332, 0.34, 0.385] },
    S4_Torch_Body: { at: [-4.63, 1.005, 2.99], size: [0.244, 0.18, 0.541] },
    S4_Torch_Glow: { at: [-4.635, 1.005, 2.875], size: [0.036, 0.036, 0.036] },
    S4_Torch_Halo: { at: [-4.635, 1.005, 2.875] },
    S4_Torch_Path1_Path: { at: [-4.619, 1.005, 2.946], path: [[-4.619, 1.005, 2.946], [-4.635, 1.005, 2.875]] },
    S4_Torch_Path2_Path: { at: [-4.635, 1.005, 2.875], path: [[-4.635, 1.005, 2.875], [-4.565, 1.043, 3.197]] },
    S4_Torch_Path3_Path: { at: [-4.565, 1.043, 3.197], path: [[-4.565, 1.043, 3.197], [-4.619, 1.005, 2.946]] },
  },
  's5-appliances': {
    S5_DeskLamp_Glow: { at: [4.629, 1.331, 1.861], size: [0.05, 0.058, 0.047] },
    S5_DeskLamp_LightPool: { at: [4.695, 0.904, 1.792] },
    S5_Fan_Blades: { at: [4.562, 1.15, 2.337], size: [0.095, 0.335, 0.335] },
    S5_Kettle_Heat: { at: [4.502, 1.16, 2.875], size: [0.364, 0.484, 0.364] },
    S5_Kettle_HeatHalo: { at: [4.502, 0.92, 2.875] },
    S5_Electromagnet_ClipsHeld: { at: [4.425, 0.968, 3.541], size: [0.016, 0.076, 0.047] },
    S5_Electromagnet_ClipsLoose: { at: [4.336, 0.933, 3.529], size: [0.097, 0.002, 0.107] },
    S5_Electromagnet_LeadA_Path: { at: [4.462, 1.019, 3.314], path: [[4.462, 1.019, 3.314], [4.43, 1.0, 3.5]] },
    S5_Electromagnet_LeadB_Path: { at: [4.433, 1.019, 3.474], path: [[4.433, 1.019, 3.474], [4.47, 1.0, 3.3]] },
  },
  's6-safety': {
    S6_Card_wet_hands: { at: [-0.14, 0.963, 3.852], size: [0.2, 0.152, 0.074] },
    S6_Card_frayed: { at: [-0.38, 0.962, 3.852], size: [0.2, 0.151, 0.073] },
    S6_Card_socket: { at: [-0.62, 0.963, 3.851], size: [0.2, 0.152, 0.076] },
    S6_Card_water: { at: [-0.86, 0.962, 3.854], size: [0.2, 0.15, 0.069] },
    S6_Marker: { at: [-0.14, 0.89, 3.83], size: [0.252, 0.012, 0.252] },
  },
};

function fallbackStation(station: Station): () => THREE.Group {
  return () => {
    const group = new THREE.Group();
    for (const [name, node] of Object.entries(NODES[station])) {
      const glow = name.endsWith('_Glow') || name === 'S5_Kettle_Heat';
      const object = node.size
        ? new THREE.Mesh(new THREE.BoxGeometry(...node.size), glow
          ? new THREE.MeshBasicMaterial({ color: ENERGY, name: 'MAT_VC_Glow' })
          : new THREE.MeshStandardMaterial({ color: 0xb8b0a4, roughness: 0.7 }))
        : new THREE.Object3D();
      object.name = name;
      object.position.set(...node.at);
      if (node.path) object.userData.path = node.path.flat();
      if (node.face) object.userData.face = node.face;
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

/** A soft round glow, generated so it works without a canvas (tests, workers). */
function haloTexture(): THREE.DataTexture {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const r = Math.hypot(x - size / 2 + 0.5, y - size / 2 + 0.5) / (size / 2);
      const a = Math.max(0, 1 - r) ** 2;
      data.set([255, 255, 255, Math.round(a * 255)], (y * size + x) * 4);
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.needsUpdate = true;
  return texture;
}

/** 5×7 bitmaps for the few tags station 2 needs. */
const GLYPHS: Record<string, string[]> = {
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '+': ['00000', '00100', '00100', '11111', '00100', '00100', '00000'],
  '−': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
};

/** A round tag: a coloured disc with a white rim and a bold white glyph (no canvas, so it also builds in tests). */
function tagTexture(glyph: string, colour: number): THREE.DataTexture {
  const size = 32;
  const cell = 3;
  const rows = GLYPHS[glyph]!;
  const ox = (size - 5 * cell) / 2;
  const oy = (size - 7 * cell) / 2;
  const c = new THREE.Color(colour);
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const r = Math.hypot(x - size / 2 + 0.5, y - size / 2 + 0.5);
      const gx = Math.floor((x - ox) / cell);
      // DataTexture rows run bottom-up.
      const gy = Math.floor((size - 1 - y - oy) / cell);
      const ink = gx >= 0 && gx < 5 && gy >= 0 && gy < 7 && rows[gy]![gx] === '1';
      const white = ink || (r > 13 && r <= 15.5);
      const alpha = r <= 15.5 ? 255 : 0;
      data.set(white ? [255, 255, 255, alpha] : [c.r * 255, c.g * 255, c.b * 255, alpha], (y * size + x) * 4);
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** A dark rounded name tag with white text; a plain tag when there is no canvas (tests). */
function nameTexture(text: string): THREE.Texture {
  const canvas = typeof document === 'undefined' ? null : document.createElement('canvas');
  const context = canvas?.getContext('2d');
  if (!canvas || !context) {
    const texture = new THREE.DataTexture(new Uint8Array([20, 24, 40, 230]), 1, 1);
    texture.needsUpdate = true;
    return texture;
  }
  canvas.width = 256;
  canvas.height = 64;
  context.fillStyle = 'rgba(15, 23, 42, 0.92)';
  context.strokeStyle = '#ffd23f';
  context.lineWidth = 4;
  context.beginPath();
  context.roundRect(4, 4, 248, 56, 28);
  context.fill();
  context.stroke();
  context.fillStyle = '#ffffff';
  context.font = '800 34px system-ui, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(text, 128, 34, 228);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const SAMPLE_NAMES: Record<Sample, string> = {
  copper: 'Copper', aluminium: 'Aluminium', steel: 'Steel nail', plastic: 'Plastic ruler',
  rubber: 'Rubber', wood: 'Dry wood', glass: 'Glass rod',
};

/** Orient a chain of polylines so each one starts where the previous one ended. */
function chain(paths: THREE.Vector3[][]): THREE.Vector3[][] {
  const out: THREE.Vector3[][] = [];
  for (const [i, path] of paths.entries()) {
    let points = path;
    if (i === 0 && paths.length > 1) {
      const next = paths[1]!;
      const endGap = Math.min(path.at(-1)!.distanceTo(next[0]!), path.at(-1)!.distanceTo(next.at(-1)!));
      const startGap = Math.min(path[0]!.distanceTo(next[0]!), path[0]!.distanceTo(next.at(-1)!));
      if (startGap < endGap) points = [...path].reverse();
    } else if (i > 0) {
      const end = out[i - 1]!.at(-1)!;
      if (path.at(-1)!.distanceTo(end) < path[0]!.distanceTo(end)) points = [...path].reverse();
    }
    out.push(points);
  }
  return out;
}

export async function createElectricLabScene(
  scene: THREE.Scene,
  assets: GlbAssetLoader,
  { reducedMotion, onDiagnostic }: {
    reducedMotion: boolean;
    onEvent: (action: ElectricAction) => void;
    onDiagnostic?: (message: string) => void;
  },
) {
  const root = new THREE.Group();
  root.name = 'electric-lab';
  scene.add(root);
  const materials: THREE.Material[] = [];
  const own = <T extends THREE.Material>(material: T): T => {
    materials.push(material);
    return material;
  };
  let flow: ReturnType<typeof createCurrentFlow> | null = null;
  let pixi: Awaited<ReturnType<typeof createPixi>> | null = null;
  const rollback = () => {
    flow?.dispose();
    pixi?.dispose();
    for (const material of materials) {
      (material as THREE.SpriteMaterial).map?.dispose();
      material.dispose();
    }
    disposeObjectTree(root);
    scene.remove(root);
  };

  try {
    return await build();
  } catch (error) {
    rollback();
    throw error;
  }

  async function build() {
    const hemisphere = new THREE.HemisphereLight(0xfff8ee, 0x8f86a8, 1.7);
    const key = new THREE.DirectionalLight(0xfff1dc, 1.5);
    key.position.set(-3, 6, 2);
    root.add(hemisphere, key);

    const loaded = await Promise.all(
      STATIONS.map(name => assets.loadOrFallback(`${MODELS}/${name}.glb`, fallbackStation(name), onDiagnostic)),
    );
    for (const [i, group] of loaded.entries()) {
      const missing = Object.keys(NODES[STATIONS[i]!]).filter(name => !group.getObjectByName(name));
      if (missing.length > 0) throw new Error(`electric lab: ${STATIONS[i]}.glb is missing ${missing.join(', ')}`);
      root.add(group);
    }
    const unlit = new Map<THREE.Material, THREE.Material>();
    root.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const swapped = list.map(material => {
        if (material.name !== 'MAT_VC_Glow' || material instanceof THREE.MeshBasicMaterial) return material;
        if (!unlit.has(material)) {
          unlit.set(material, own(new THREE.MeshBasicMaterial({ vertexColors: true, name: 'MAT_VC_Glow' })));
          material.dispose();
        }
        return unlit.get(material)!;
      });
      mesh.material = Array.isArray(mesh.material) ? swapped : swapped[0]!;
    });
    root.updateMatrixWorld(true);

    const node = (name: string) => {
      const found = root.getObjectByName(name);
      if (!found) throw new Error(`electric lab: missing node ${name}`);
      return found;
    };
    const at = (name: string) => node(name).getWorldPosition(new THREE.Vector3());
    const centreBox = (object: THREE.Object3D) => {
      object.updateWorldMatrix(true, true);
      return new THREE.Box3().setFromObject(object);
    };
    const centreOf = (object: THREE.Object3D) => {
      object.updateWorldMatrix(true, true);
      const box = new THREE.Box3().setFromObject(object);
      return box.isEmpty() ? object.getWorldPosition(new THREE.Vector3()) : box.getCenter(new THREE.Vector3());
    };
    const pathOf = (name: string) => pathFromExtras((node(name).userData.path ?? []) as number[]);

    // ------------------------------------------------------------ shared materials
    const pickMaterial = own(new THREE.MeshBasicMaterial({ visible: false }));
    const purple = own(new THREE.MeshBasicMaterial({ color: PURPLE }));
    const ghostMaterial = own(new THREE.MeshBasicMaterial({ color: PURPLE, transparent: true, opacity: 0.5, depthWrite: false }));
    const haloMaterial = own(new THREE.SpriteMaterial({
      map: haloTexture(), color: ENERGY, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    const proxy = (name: string, geometry: THREE.BufferGeometry, position: THREE.Vector3, parent: THREE.Object3D = root) => {
      const mesh = new THREE.Mesh(geometry, pickMaterial);
      mesh.name = name;
      mesh.position.copy(position);
      parent.add(mesh);
      return mesh;
    };

    // ------------------------------------------------------------ halos and glows
    const halos = new Map<string, THREE.Sprite>();
    for (const anchor of HALO_ANCHORS) {
      const sprite = new THREE.Sprite(haloMaterial);
      sprite.name = `${anchor}-sprite`;
      sprite.scale.setScalar(anchor === 'S5_DeskLamp_LightPool' ? 0.45 : anchor === 'S5_Kettle_HeatHalo' ? 0.35 : 0.16);
      sprite.visible = false;
      node(anchor).add(sprite);
      halos.set(anchor, sprite);
    }
    const glowNodes = ['S1_Lamp_Glow', 'Bulb_Glow', 'S3_Bulb_Glow', 'S4_Torch_Glow', 'S5_DeskLamp_Glow', 'S5_Kettle_Heat'];
    const setLit = (glow: string, halo: string, lit: boolean, scale?: number) => {
      node(glow).visible = lit;
      const sprite = halos.get(halo)!;
      sprite.visible = lit;
      if (scale !== undefined) sprite.scale.setScalar(scale);
    };
    for (const name of glowNodes) node(name).visible = false;

    // ------------------------------------------------------------ station 1
    const cardMaterial = own(new THREE.MeshBasicMaterial({ color: 0xf6f1ff }));
    const inkMaterial = own(new THREE.MeshBasicMaterial({ color: 0x160a33 }));
    const pictureCard = (name: string, x: number, gap: boolean) => {
      const group = new THREE.Group();
      group.name = name;
      group.position.set(x, 1.03, -1.1);
      group.add(new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.15), cardMaterial));
      const edge = (w: number, h: number, ex: number, ey: number) => {
        const bar = new THREE.Mesh(new THREE.PlaneGeometry(w, h), inkMaterial);
        bar.position.set(ex, ey, 0.001);
        group.add(bar);
      };
      edge(0.006, 0.09, -0.07, 0);
      edge(0.006, 0.09, 0.07, 0);
      edge(0.146, 0.006, 0, -0.045);
      if (gap) {
        edge(0.045, 0.006, -0.05, 0.045);
        edge(0.045, 0.006, 0.05, 0.045);
      } else edge(0.146, 0.006, 0, 0.045);
      group.add(proxy(`${name}-pick`, new THREE.BoxGeometry(0.22, 0.15, 0.02), v(0, 0, 0), group));
      root.add(group);
      return group;
    };
    const completeA = pictureCard('S1_Picture_Closed', -0.16, false);
    const completeB = pictureCard('S1_Picture_Gap', 0.16, true);
    const bigLamp = proxy('pick-big-lamp', new THREE.SphereGeometry(0.09, 12, 8), centreOf(node('S1_Lamp_Glow')));
    const s1Marker = node('S1_Marker');
    const s1MarkerHome = s1Marker.position.clone();
    const s1LampSpot = v(bigLamp.position.x, s1MarkerHome.y, bigLamp.position.z);

    // ------------------------------------------------------------ station 2: parts, slots, tray
    const partGroups = {} as Record<Part, THREE.Group>;
    const slotPositions = {} as Record<Part, THREE.Vector3>;
    for (const part of PARTS) {
      const group = new THREE.Group();
      group.name = `part-${part}`;
      const anchor = at(PART_NODES[part][0]!);
      group.position.copy(anchor);
      root.add(group);
      group.updateMatrixWorld(true);
      for (const name of PART_NODES[part]) group.attach(node(name));
      partGroups[part] = group;
      slotPositions[part] = anchor.clone();
    }
    for (const name of ['Wire_A', 'Wire_B', 'Wire_C', 'Wire_C_Loose']) node(name).visible = false;
    const lever = node('Switch_Lever');
    const leverClosed = lever.quaternion.clone();
    const leverOpen = leverClosed.clone().multiply(new THREE.Quaternion().setFromAxisAngle(v(0, 0, -1), LEVER_OPEN_RADIANS));

    const boardCentre = PARTS.reduce((sum, part) => sum.add(slotPositions[part]), v(0, 0, 0)).multiplyScalar(1 / 3);
    const front = v(FOCI.build.position.x - boardCentre.x, 0, FOCI.build.position.z - boardCentre.z).normalize();
    const left = v(-front.z, 0, front.x);
    const trayCentre = boardCentre.clone().addScaledVector(front, 0.22).addScaledVector(left, 0.23);
    const trayPositions = {} as Record<Part, THREE.Vector3>;
    PARTS.forEach((part, i) => {
      trayPositions[part] = trayCentre.clone().addScaledVector(left, (i - 1) * 0.13).setY(slotPositions[part].y);
    });

    const slotTargets = {} as Record<Part, THREE.Group>;
    for (const part of PARTS) {
      const footprint = new THREE.Box3().setFromObject(node(PART_NODES[part][0]!)).getSize(new THREE.Vector3());
      const w = Math.max(footprint.x, 0.06) + 0.02;
      const d = Math.max(footprint.z, 0.06) + 0.02;
      const slot = new THREE.Group();
      slot.name = `slot-${part}`;
      slot.position.copy(slotPositions[part]);
      const floorY = -footprint.y / 2 + 0.002;
      for (const [sx, sz, px, pz] of [[w, 0.005, 0, -d / 2], [w, 0.005, 0, d / 2], [0.005, d, -w / 2, 0], [0.005, d, w / 2, 0]] as const) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(sx, 0.002, sz), purple);
        bar.position.set(px, floorY, pz);
        slot.add(bar);
      }
      slot.add(proxy(`slot-${part}-pick`, new THREE.BoxGeometry(w, 0.02, d), v(0, floorY, 0), slot));
      root.add(slot);
      slotTargets[part] = slot;
    }

    const terminalTargets = {} as Record<Terminal, THREE.Object3D>;
    for (const terminal of TERMINALS) {
      const post = node(TERMINAL_NODES[terminal]);
      post.add(proxy(`terminal-${terminal}-pick`, new THREE.SphereGeometry(0.02, 10, 8), v(0, 0, 0), post));
      terminalTargets[terminal] = post;
    }

    // ------------------------------------------------------------ station 2: wires
    const wirePaths = {} as Record<WireId, THREE.Vector3[]>;
    for (const wire of WIRES) wirePaths[wire] = pathOf(`Wire_${wire}_Path`);
    const handleMaterial = own(new THREE.MeshStandardMaterial({ color: 0xc8ccd4, metalness: 0.9, roughness: 0.3 }));
    const handles = {} as Record<`${WireId}${0 | 1}`, THREE.Mesh>;
    const restPositions = {} as Record<`${WireId}${0 | 1}`, THREE.Vector3>;
    WIRES.forEach((wire, k) => {
      for (const end of [0, 1] as const) {
        const handle = new THREE.Mesh(new THREE.SphereGeometry(0.008, 10, 8), handleMaterial);
        handle.name = `wire-${wire}-${end}`;
        handle.add(proxy(`wire-${wire}-${end}-pick`, new THREE.SphereGeometry(0.025, 10, 8), v(0, 0, 0), handle));
        root.add(handle);
        handles[`${wire}${end}`] = handle;
        restPositions[`${wire}${end}`] = boardCentre.clone().addScaledVector(front, 0.13)
          .addScaledVector(left, -0.24 + 0.1 * k + 0.06 * end).setY(boardCentre.y - 0.012);
      }
    });
    const tubeMaterials: Record<WireId, THREE.MeshStandardMaterial> = {
      A: own(new THREE.MeshStandardMaterial({ color: WIRE_RED, roughness: 0.55 })),
      B: own(new THREE.MeshStandardMaterial({ color: WIRE_BLUE, roughness: 0.55 })),
      C: own(new THREE.MeshStandardMaterial({ color: WIRE_BLACK, roughness: 0.55 })),
    };
    const tubes = {} as Record<WireId, THREE.Mesh>;
    for (const wire of WIRES) {
      tubes[wire] = new THREE.Mesh(new THREE.BufferGeometry(), tubeMaterials[wire]);
      tubes[wire].name = `wire-${wire}-tube`;
      root.add(tubes[wire]);
    }
    // Tags a child can read: 1 / 2 on each wire end in the wire's colour, + / − / A / B on each post.
    const tagMaterials = new Map<string, THREE.SpriteMaterial>();
    const tag = (name: string, glyph: string, colour: number) => {
      const key = `${glyph}-${colour}`;
      let material = tagMaterials.get(key);
      if (!material) {
        material = own(new THREE.SpriteMaterial({ map: tagTexture(glyph, colour), transparent: true, depthTest: false, depthWrite: false }));
        tagMaterials.set(key, material);
      }
      const sprite = new THREE.Sprite(material);
      sprite.name = name;
      sprite.scale.setScalar(0.032);
      sprite.renderOrder = 998;
      sprite.visible = false;
      root.add(sprite);
      return sprite;
    };
    const WIRE_TAG_COLOUR: Record<WireId, number> = { A: WIRE_RED, B: WIRE_BLUE, C: WIRE_BLACK };
    const endTags = {} as Record<`${WireId}${0 | 1}`, THREE.Sprite>;
    for (const wire of WIRES) {
      for (const end of [0, 1] as const) endTags[`${wire}${end}`] = tag(`label-wire-${wire}-${end}`, end === 0 ? '1' : '2', WIRE_TAG_COLOUR[wire]);
    }
    const POST_TAG: Record<Terminal, [string, number]> = {
      'battery+': ['+', WIRE_RED], 'battery-': ['−', WIRE_BLACK],
      switchA: ['A', PURPLE], switchB: ['B', PURPLE], bulbA: ['A', PURPLE], bulbB: ['B', PURPLE],
    };
    const postTags = {} as Record<Terminal, THREE.Sprite>;
    for (const terminal of TERMINALS) postTags[terminal] = tag(`label-terminal-${terminal}`, ...POST_TAG[terminal]);
    const heldRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.02, 0.0035, 8, 24),
      own(new THREE.MeshBasicMaterial({ color: 0xffd23f, depthTest: false, transparent: true })),
    );
    heldRing.name = 'held-ring';
    heldRing.rotation.x = Math.PI / 2;
    heldRing.renderOrder = 999;
    heldRing.visible = false;
    root.add(heldRing);
    let heldEnd: { wire: WireId; end: 0 | 1 } | null = null;
    const placeTags = () => {
      const build = current?.scene === 'build';
      const lift = new THREE.Vector3(0, 0.03, 0);
      for (const wire of WIRES) {
        for (const end of [0, 1] as const) {
          const sprite = endTags[`${wire}${end}`];
          sprite.visible = build;
          if (build) sprite.position.copy(handles[`${wire}${end}`].position).add(lift);
        }
      }
      for (const terminal of TERMINALS) {
        const shown = build && !!current?.build.placed.includes(TERMINAL_PART[terminal]);
        postTags[terminal].visible = shown;
        if (shown) postTags[terminal].position.copy(terminalWorld(terminal)).add(new THREE.Vector3(0, 0.045, 0));
      }
      heldRing.visible = build && heldEnd !== null;
      if (heldEnd && build) heldRing.position.copy(handles[`${heldEnd.wire}${heldEnd.end}`].position);
    };

    /** The exported route, bent so its two ends follow the handles. */
    const wirePoints = (wire: WireId): THREE.Vector3[] => {
      const path = wirePaths[wire];
      const d0 = handles[`${wire}0`].position.clone().sub(path[0]!);
      const d1 = handles[`${wire}1`].position.clone().sub(path.at(-1)!);
      const lengths = [0];
      for (let i = 1; i < path.length; i += 1) lengths.push(lengths[i - 1]! + path[i]!.distanceTo(path[i - 1]!));
      const total = lengths.at(-1)! || 1;
      return path.map((p, i) => {
        const t = lengths[i]! / total;
        return p.clone().addScaledVector(d0, 1 - t).addScaledVector(d1, t);
      });
    };

    // ------------------------------------------------------------ current flow
    flow = createCurrentFlow(root, { reducedMotion });
    const levels = new Map<string, CurrentLevel>();
    const setLevel = (id: string, level: CurrentLevel) => {
      levels.set(id, level);
      flow!.setLevel(id, level);
    };
    flow.setLoop('s1', chain([pathOf('S1_Back_Core_Path'), pathOf('S1_Front_Core_Path')]));
    flow.setLoop('s3', chain(['S3_Lead1_Path', 'S3_Lead2_Path', 'S3_Lead3_Path'].map(pathOf)));
    flow.setLoop('s5-magnet', chain(['S5_Electromagnet_LeadA_Path', 'S5_Electromagnet_LeadB_Path'].map(pathOf)));
    for (const id of ['s1', 's3', 's5-magnet']) setLevel(id, 0);
    // The torch's path in three legs, so the beads can stop at the break: cell + → filament → strip tail → cells.
    const visibleLoops = new Map<string, boolean>();
    for (const k of [1, 2, 3]) {
      flow.setLoop(`s4-${k}`, [pathOf(`S4_Torch_Path${k}_Path`)], { spacing: 0.03 });
      setLevel(`s4-${k}`, 0);
      flow.setVisible(`s4-${k}`, false);
      visibleLoops.set(`s4-${k}`, false);
    }
    const wireReversed: Record<WireId, boolean> = { A: false, B: false, C: false };
    const lastEnds = new Map<string, THREE.Vector3>();
    const rebuildWire = (wire: WireId) => {
      const points = wirePoints(wire);
      tubes[wire].geometry.dispose();
      tubes[wire].geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), Math.min(64, points.length * 2), TUBE_RADIUS, 6);
      flow!.setLoop(`build-${wire}`, [wireReversed[wire] ? [...points].reverse() : points]);
      for (const end of [0, 1] as const) lastEnds.set(`${wire}${end}`, handles[`${wire}${end}`].position.clone());
    };
    const wireMoved = (wire: WireId) => ([0, 1] as const).some(end => {
      const last = lastEnds.get(`${wire}${end}`);
      return !last || last.distanceToSquared(handles[`${wire}${end}`].position) > 1e-10;
    });
    for (const wire of WIRES) {
      for (const end of [0, 1] as const) handles[`${wire}${end}`].position.copy(restPositions[`${wire}${end}`]);
      rebuildWire(wire);
      setLevel(`build-${wire}`, 0);
    }

    // ------------------------------------------------------------ station 2: short tint, gap ring, ghost
    const batteryMaterials: { material: THREE.MeshStandardMaterial; color: THREE.Color }[] = [];
    node('Battery').traverse(object => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const cloned = list.map(material => {
        const copy = own((material as THREE.MeshStandardMaterial).clone());
        batteryMaterials.push({ material: copy, color: copy.color.clone() });
        return copy;
      });
      mesh.material = Array.isArray(mesh.material) ? cloned : cloned[0]!;
    });
    let tinted = false;
    const s2Marker = node('S2_Marker');
    const ghostDots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.004, 6, 4), ghostMaterial, 12);
    ghostDots.name = 'S2_GhostWire';
    ghostDots.count = 0;
    ghostDots.frustumCulled = false;
    root.add(ghostDots);

    // ------------------------------------------------------------ station 3
    const testerPosition = centreOf(node('S3_InTest_Copper'));
    const tester = proxy('pick-tester', new THREE.BoxGeometry(0.14, 0.04, 0.18), testerPosition);
    const sampleObjects = {} as Record<Sample, THREE.Object3D>;
    const rackPositions = {} as Record<Sample, THREE.Vector3>;
    const restTurn = {} as Record<Sample, THREE.Quaternion>;
    const restWorld = {} as Record<Sample, THREE.Quaternion>;
    /** Each sample's long side as it lies on the rack, flattened onto the table. */
    const restLong = {} as Record<Sample, THREE.Vector3>;
    for (const sample of SAMPLES) {
      const object = node(SAMPLE_NODES[sample]);
      sampleObjects[sample] = object;
      rackPositions[sample] = centreOf(object);
      restTurn[sample] = object.quaternion.clone();
      restWorld[sample] = object.getWorldQuaternion(new THREE.Quaternion());
      // The model's own long axis (a nail may be modelled standing up and tilted flat by its node).
      object.quaternion.identity();
      const size = centreBox(object).getSize(new THREE.Vector3());
      object.quaternion.copy(restTurn[sample]);
      object.updateWorldMatrix(true, true);
      const longest = Math.max(size.x, size.y, size.z);
      const axis = longest === size.x ? v(1, 0, 0) : longest === size.y ? v(0, 1, 0) : v(0, 0, 1);
      restLong[sample] = axis.applyQuaternion(restWorld[sample]).setY(0).normalize();
    }
    const clipLine = centreOf(node('S3_ClipRight')).sub(centreOf(node('S3_ClipLeft'))).setY(0).normalize();
    const rackLine = restLong.aluminium.clone();
    const yawOf = (direction: THREE.Vector3) => Math.atan2(-direction.z, direction.x);
    /** The local turn that spins a sample about the vertical (keeping its own tilt) so its long side runs along a direction. */
    const turnAlong = (sample: Sample, direction: THREE.Vector3) => {
      const spin = new THREE.Quaternion().setFromAxisAngle(v(0, 1, 0), yawOf(direction) - yawOf(restLong[sample]));
      const parent = sampleObjects[sample].parent?.getWorldQuaternion(new THREE.Quaternion()) ?? new THREE.Quaternion();
      return parent.invert().multiply(spin.multiply(restWorld[sample]));
    };
    const testerTurn = {} as Record<Sample, THREE.Quaternion>;
    for (const sample of SAMPLES) testerTurn[sample] = turnAlong(sample, clipLine);
    // Copper starts in the tester; on the rack or in a tray it lies like its neighbours.
    const copperRack = turnAlong('copper', rackLine);
    const nameTags = {} as Record<Sample, THREE.Sprite>;
    for (const sample of SAMPLES) {
      const sprite = new THREE.Sprite(own(new THREE.SpriteMaterial({ map: nameTexture(SAMPLE_NAMES[sample]), transparent: true, depthTest: false, depthWrite: false })));
      sprite.name = `label-sample-${sample}`;
      sprite.scale.set(0.1, 0.025, 1);
      sprite.renderOrder = 998;
      sprite.visible = false;
      root.add(sprite);
      nameTags[sample] = sprite;
    }
    const rackStep = rackPositions.steel.clone().sub(rackPositions.aluminium);
    rackPositions.copper = rackPositions.aluminium.clone().sub(rackStep).setY(rackPositions.aluminium.y);
    const trayCentres = { conductor: centreOf(node('S3_Tray_Conductor')), insulator: centreOf(node('S3_Tray_Insulator')) };
    const TRAY_SPOTS: readonly [number, number][] = [[-0.08, -0.09], [0.08, -0.09], [-0.08, 0.09], [0.08, 0.09]];
    const trayPosition = (sample: Sample) => {
      const conductor = ['copper', 'aluminium', 'steel'].includes(sample);
      const group = SAMPLES.filter(s => ['copper', 'aluminium', 'steel'].includes(s) === conductor);
      const [dx, dz] = TRAY_SPOTS[group.indexOf(sample)]!;
      return trayCentres[conductor ? 'conductor' : 'insulator'].clone().add(v(dx, 0.02, dz));
    };
    /** Put a sample's centre on a spot, turned to bridge the clips in the tester, otherwise lying as on the rack. */
    const placeSample = (sample: Sample, centre: THREE.Vector3, inTester: boolean, shown: boolean) => {
      const object = sampleObjects[sample];
      object.quaternion.copy(inTester ? testerTurn[sample] : sample === 'copper' ? copperRack : restTurn[sample]);
      object.position.copy(centre);
      object.position.add(centre.clone().sub(centreOf(object)));
      object.updateWorldMatrix(true, true);
      const tag = nameTags[sample];
      tag.visible = shown;
      if (shown) {
        const box = centreBox(object);
        // Neighbours on the rack alternate heights so their names never overlap.
        const lift = inTester ? 0.03 : 0.03 + (SAMPLES.indexOf(sample) % 2) * 0.03;
        tag.position.set(centre.x, box.max.y + lift, centre.z);
      }
    };

    // ------------------------------------------------------------ station 4: fix the torch
    const swapPair = (inTorch: string, spare: string) => {
      const a = node(inTorch);
      const b = node(spare);
      const homeA = a.position.clone();
      const homeB = b.position.clone();
      return (fixed: boolean) => {
        a.position.copy(fixed ? homeB : homeA);
        b.position.copy(fixed ? homeA : homeB);
      };
    };
    const placeCell = swapPair('S4_Cell_Flat', 'S4_Cell_Fresh');
    const placeBulb = swapPair('S4_Bulb_Broken', 'S4_Bulb_New');
    const stripBent = node('S4_Strip_Bent');
    const stripFixed = node('S4_Strip_Fixed');
    const beam = node('S4_Torch_Beam');
    const beamMaterial = own(new THREE.MeshBasicMaterial({
      color: 0xfff1b0, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, name: 'XRS_TorchBeam',
    }));
    beam.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh) mesh.material = beamMaterial;
    });
    // The exported beam reaches across Pixi's face; keep it a short spill of light, scaled towards the bulb.
    {
      const anchor = at('S4_Torch_Glow');
      const shrink = new THREE.Matrix4().makeTranslation(anchor.x, anchor.y, anchor.z)
        .multiply(new THREE.Matrix4().makeScale(BEAM_SCALE, BEAM_SCALE, BEAM_SCALE))
        .multiply(new THREE.Matrix4().makeTranslation(-anchor.x, -anchor.y, -anchor.z));
      beam.updateWorldMatrix(true, false);
      const world = shrink.multiply(beam.matrixWorld);
      const local = beam.parent!.matrixWorld.clone().invert().multiply(world);
      local.decompose(beam.position, beam.quaternion, beam.scale);
    }
    beam.visible = false;
    const torchMarker = node('S4_Marker');
    // The button slides 3 cm towards the head (tail of the strip → bulb) when the torch is switched on.
    const button = node('S4_Button');
    const buttonOff = button.position.clone();
    const towardsHead = at('S4_Torch_Glow').sub(at('S4_Strip_Bent')).setY(0).normalize().multiplyScalar(0.03);
    const buttonParent = button.parent!;
    const buttonOnWorld = button.getWorldPosition(new THREE.Vector3()).add(towardsHead);
    const buttonOn = buttonParent.worldToLocal(buttonOnWorld.clone());
    let buttonNow = 0;
    let buttonTarget = 0;
    const setButton = (t: number) => {
      buttonNow = t;
      const eased = t * t * (3 - 2 * t);
      button.position.lerpVectors(buttonOff, buttonOn, eased);
    };
    const boxOf = (...names: string[]) => {
      const box = new THREE.Box3();
      for (const name of names) box.union(centreBox(node(name)));
      return box.expandByScalar(0.01);
    };
    const torchBoxes: Record<TorchPart, THREE.Box3> = {
      cells: boxOf('S4_Cell_Back', 'S4_Cell_Flat'),
      strip: boxOf('S4_Strip_Bent', 'S4_Strip_Fixed'),
      button: boxOf('S4_Button'),
      bulb: boxOf('S4_Bulb_Broken'),
    };
    const torchPicks = {} as Record<TorchPart, THREE.Mesh>;
    const TORCH_NAMES: Record<TorchPart, string> = { cells: 'Cells', strip: 'Strip', button: 'Button', bulb: 'Bulb' };
    const FAULT_NAMES: Record<TorchFault, { part: TorchPart; text: string }> = {
      cell: { part: 'cells', text: 'Flat cell' }, contact: { part: 'strip', text: 'Gap' }, bulb: { part: 'bulb', text: 'Broken bulb' },
    };
    const torchTags = {} as Record<TorchPart, THREE.Sprite>;
    const torchTagMaterials = new Map<string, THREE.SpriteMaterial>();
    const torchTagMaterial = (text: string) => {
      if (!torchTagMaterials.has(text)) {
        torchTagMaterials.set(text, own(new THREE.SpriteMaterial({ map: nameTexture(text), transparent: true, depthTest: false, depthWrite: false })));
      }
      return torchTagMaterials.get(text)!;
    };
    for (const part of TORCH_PARTS) {
      const box = torchBoxes[part];
      const size = box.getSize(new THREE.Vector3());
      torchPicks[part] = proxy(`pick-torch-${part}`, new THREE.BoxGeometry(size.x, size.y, size.z), box.getCenter(new THREE.Vector3()));
      const sprite = new THREE.Sprite(torchTagMaterial(TORCH_NAMES[part]));
      sprite.name = `label-torch-${part}`;
      sprite.userData.text = TORCH_NAMES[part];
      sprite.scale.set(0.1, 0.025, 1);
      sprite.renderOrder = 998;
      sprite.visible = false;
      const centre = box.getCenter(new THREE.Vector3());
      // The cells and the strip sit on top of each other: lift alternate tags so they never overlap.
      const lift = part === 'strip' || part === 'bulb' ? 0.06 : 0.03;
      sprite.position.set(centre.x, box.max.y + lift, centre.z);
      root.add(sprite);
      torchTags[part] = sprite;
    }
    const setTag = (part: TorchPart, text: string) => {
      torchTags[part].material = torchTagMaterial(text);
      torchTags[part].userData.text = text;
    };

    // ------------------------------------------------------------ station 5
    const thinAxis = (object: THREE.Object3D) => {
      const mesh = object as THREE.Mesh;
      const geometry = mesh.isMesh ? mesh.geometry : null;
      geometry?.computeBoundingBox();
      // The exported blades are flattened by their node scale, not their (quantised) vertices.
      const size = (geometry?.boundingBox?.getSize(new THREE.Vector3()) ?? v(1, 0, 1)).multiply(object.scale);
      return size.x <= size.y && size.x <= size.z ? v(1, 0, 0) : size.y <= size.z ? v(0, 1, 0) : v(0, 0, 1);
    };
    const fan = node('S5_Fan_Blades');
    const fanBase = fan.quaternion.clone();
    const fanAxis = thinAxis(fan);
    let fanAngle = 0;
    let fanStepClock = 0;
    const ceilingFan = node('Room_CeilingFan_Blades');
    const ceilingBase = ceilingFan.quaternion.clone();
    const ceilingAxis = thinAxis(ceilingFan);
    let ceilingAngle = 0;
    const kettle = node('S5_Kettle_Heat');
    const kettleScale = kettle.scale.clone();
    // Each exhibit's pick box (and so its highlight) wraps what really stands on its pedestal: the vertices of the
    // exported, merged pedestal mesh in that pedestal's column, above the pedestal top.
    const pedestalTop = node('S5_DeskLamp_LightPool').getWorldPosition(new THREE.Vector3()).y - 0.004;
    const lampColumn = node('S5_DeskLamp_LightPool').getWorldPosition(new THREE.Vector3());
    const kettleColumn = node('S5_Kettle_HeatHalo').getWorldPosition(new THREE.Vector3());
    const pedestalStep = kettleColumn.clone().sub(lampColumn).multiplyScalar(0.5);
    const columns: Record<Exhibit, THREE.Vector3> = {
      lamp: lampColumn, fan: lampColumn.clone().add(pedestalStep), kettle: kettleColumn, magnet: kettleColumn.clone().add(pedestalStep),
    };
    const exhibitBoxes: Record<Exhibit, THREE.Box3> = {
      lamp: centreBox(node('S5_DeskLamp_Glow')), fan: centreBox(fan), kettle: new THREE.Box3(),
      magnet: centreBox(node('S5_Electromagnet_ClipsHeld')).union(centreBox(node('S5_Electromagnet_ClipsLoose'))),
    };
    const merged = root.getObjectByName('s5-appliances_static') as THREE.Mesh | undefined;
    const positions = merged?.isMesh ? merged.geometry.getAttribute('position') : undefined;
    if (merged && positions) {
      merged.updateWorldMatrix(true, false);
      const p = new THREE.Vector3();
      for (let i = 0; i < positions.count; i += 1) {
        p.fromBufferAttribute(positions, i).applyMatrix4(merged.matrixWorld);
        if (p.y <= pedestalTop + 0.002) continue;
        for (const exhibit of EXHIBITS) {
          if (Math.hypot(p.x - columns[exhibit].x, p.z - columns[exhibit].z) <= 0.23) exhibitBoxes[exhibit].expandByPoint(p);
        }
      }
    } else {
      // No merged mesh (offline fallback): a plain box standing on the pedestal.
      exhibitBoxes.kettle.setFromCenterAndSize(centreOf(kettle), v(0.36, 0.48, 0.36));
      exhibitBoxes.lamp.union(new THREE.Box3().setFromCenterAndSize(columns.lamp.clone().setY(pedestalTop + 0.2), v(0.3, 0.4, 0.3)));
    }
    const exhibitTargets = {} as Record<Exhibit, THREE.Mesh>;
    for (const exhibit of EXHIBITS) {
      const box = exhibitBoxes[exhibit].expandByVector(v(0.01, 0.005, 0.01));
      // Everything here stands on its pedestal: the box starts at the pedestal top, never below it.
      box.min.y = pedestalTop;
      exhibitTargets[exhibit] = proxy(`pick-exhibit-${exhibit}`, new THREE.BoxGeometry(...box.getSize(new THREE.Vector3()).toArray()),
        box.getCenter(new THREE.Vector3()));
    }
    const clipsHeld = node('S5_Electromagnet_ClipsHeld');
    const clipsLoose = node('S5_Electromagnet_ClipsLoose');

    // ------------------------------------------------------------ station 6
    const tickMaterial = own(new THREE.MeshBasicMaterial({ color: 0x3ee06b }));
    const safetyCards = SAFETY_CARD_NODES.map(name => node(name));
    // Numbers on the cards, so "Card 1" in the question is the card with a 1 on it.
    const cardTags = safetyCards.map((card, i) => {
      const sprite = new THREE.Sprite(own(new THREE.SpriteMaterial({ map: tagTexture(String(i + 1), PURPLE), transparent: true, depthTest: false, depthWrite: false })));
      sprite.name = `label-safety-card-${i}`;
      sprite.scale.setScalar(0.05);
      sprite.renderOrder = 998;
      sprite.visible = false;
      const box = centreBox(card);
      sprite.position.copy(box.getCenter(new THREE.Vector3())).setY(box.max.y + 0.04);
      root.add(sprite);
      return sprite;
    });
    const ticks = safetyCards.map((card, i) => {
      const tick = new THREE.Mesh(new THREE.CircleGeometry(0.018, 16), tickMaterial);
      tick.name = `S6_Tick_${i}`;
      tick.position.copy(centreOf(card)).add(v(0.075, 0.055, -0.045));
      tick.rotation.y = Math.PI;
      tick.visible = false;
      root.add(tick);
      return tick;
    });
    const stationMarkers: Partial<Record<ElectricSceneId, THREE.Object3D>> = {
      materials: node('S3_Marker'), safety: node('S6_Marker'),
    };

    // ------------------------------------------------------------ targets
    const targets: Record<ElectricTargetId, THREE.Object3D> = {
      'big-cell': node('S1_BigCell'), 'big-lamp': bigLamp, 'complete-a': completeA, 'complete-b': completeB,
      'part-battery': partGroups.battery, 'part-switch': partGroups.switch, 'part-bulb': partGroups.bulb,
      'slot-battery': slotTargets.battery, 'slot-switch': slotTargets.switch, 'slot-bulb': slotTargets.bulb,
      'wire-A-0': handles.A0, 'wire-A-1': handles.A1, 'wire-B-0': handles.B0, 'wire-B-1': handles.B1,
      'wire-C-0': handles.C0, 'wire-C-1': handles.C1,
      'terminal-battery+': terminalTargets['battery+'], 'terminal-battery-': terminalTargets['battery-'],
      'terminal-switchA': terminalTargets.switchA, 'terminal-switchB': terminalTargets.switchB,
      'terminal-bulbA': terminalTargets.bulbA, 'terminal-bulbB': terminalTargets.bulbB,
      'switch-lever': lever,
      'sample-copper': sampleObjects.copper, 'sample-aluminium': sampleObjects.aluminium, 'sample-steel': sampleObjects.steel,
      'sample-plastic': sampleObjects.plastic, 'sample-rubber': sampleObjects.rubber, 'sample-wood': sampleObjects.wood,
      'sample-glass': sampleObjects.glass,
      tester, 'tray-conductor': node('S3_Tray_Conductor'), 'tray-insulator': node('S3_Tray_Insulator'),
      'torch-button': torchPicks.button, 'torch-cells': torchPicks.cells, 'torch-strip': torchPicks.strip,
      'torch-bulb': torchPicks.bulb,
      'exhibit-lamp': exhibitTargets.lamp, 'exhibit-fan': exhibitTargets.fan, 'exhibit-kettle': exhibitTargets.kettle,
      'exhibit-magnet': exhibitTargets.magnet,
      'safety-card-0': safetyCards[0]!, 'safety-card-1': safetyCards[1]!, 'safety-card-2': safetyCards[2]!,
      'safety-card-3': safetyCards[3]!,
    };

    // ------------------------------------------------------------ guide arrow (as in the Combustion lab)
    const guideMaterial = own(new THREE.MeshBasicMaterial({ color: 0xffd23f, depthTest: false, transparent: true }));
    const guideHead = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.07, 16), guideMaterial);
    guideHead.rotation.x = Math.PI;
    guideHead.position.y = 0.035;
    const guideShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.07, 8), guideMaterial);
    guideShaft.position.y = 0.105;
    const guide = new THREE.Group();
    guide.name = 'guide-arrow';
    guide.add(guideHead, guideShaft);
    for (const part of [guideHead, guideShaft]) part.renderOrder = 999;
    guide.scale.setScalar(1.2);
    guide.visible = false;
    root.add(guide);
    let guideIds: ElectricTargetId[] | null = null;
    const guideBox = new THREE.Box3();
    const guideScratch = new THREE.Box3();

    // ------------------------------------------------------------ pixi
    pixi = await createPixi(root, assets, { reducedMotion, onDiagnostic });
    const pixiRef = pixi;

    let current: ElectricState | null = null;
    let pixiScene: ElectricSceneId | null = null;
    let gapAnchor: THREE.Vector3 | null = null;
    let fanOn = false;
    let kettleOn = false;
    let time = 0;

    const terminalWorld = (terminal: Terminal) => terminalTargets[terminal].getWorldPosition(new THREE.Vector3());

    function placeGhost(state: ElectricState, ids: readonly ElectricTargetId[] | null | undefined) {
      ghostDots.count = 0;
      if (state.scene !== 'build' || state.freeExplore || !ids) return;
      const wireId = ids.find(id => id.startsWith('wire-'));
      const terminalId = ids.find(id => id.startsWith('terminal-'));
      if (!wireId || !terminalId) return;
      const from = targets[wireId].getWorldPosition(new THREE.Vector3());
      const to = targets[terminalId].getWorldPosition(new THREE.Vector3());
      const matrix = new THREE.Matrix4();
      for (let i = 0; i < 12; i += 1) {
        const p = from.clone().lerp(to, (i + 0.5) / 12);
        p.y += Math.sin(((i + 0.5) / 12) * Math.PI) * 0.02;
        ghostDots.setMatrixAt(i, matrix.makeTranslation(p.x, p.y, p.z));
      }
      ghostDots.count = 12;
      ghostDots.instanceMatrix.needsUpdate = true;
    }

    function placeGuide() {
      if (!guideIds?.length) {
        guide.visible = false;
        return;
      }
      // One target only: an arrow between two objects points at neither.
      guideBox.makeEmpty();
      const target = targets[guideIds[0]!];
      target.updateWorldMatrix(true, true);
      guideBox.union(guideScratch.setFromObject(target));
      guideBox.expandByPoint(target.getWorldPosition(new THREE.Vector3()));
      const centre = guideBox.getCenter(new THREE.Vector3());
      const bob = reducedMotion ? 0 : 0.03 * (0.5 + 0.5 * Math.sin(time * 4));
      guide.position.set(centre.x, guideBox.max.y + 0.05 + bob, centre.z);
      guide.visible = true;
    }

    function apply(state: ElectricState, guideArrow?: readonly ElectricTargetId[] | null) {
      current = state;
      const circuit = (scene: ElectricSceneId) => stationCircuit({ ...state, scene });

      // Station 1.
      const s1 = circuit('current');
      setLit('S1_Lamp_Glow', 'S1_Lamp_Halo', s1.bulbLit);
      setLevel('s1', s1.level);
      const traced = state.current.traced;
      s1Marker.visible = state.scene === 'current' && traced < 3;
      s1Marker.position.copy(traced === 1 ? s1LampSpot : s1MarkerHome);

      // Station 2: parts, lever, wire ends and current.
      const b = state.build;
      for (const part of PARTS) {
        const placed = b.placed.includes(part);
        partGroups[part].position.copy(placed ? slotPositions[part] : trayPositions[part]);
        partGroups[part].quaternion.identity();
        slotTargets[part].visible = !placed;
      }
      root.updateMatrixWorld(true);
      lever.quaternion.copy(b.switchClosed ? leverClosed : leverOpen);
      for (const link of b.wires) {
        for (const end of [0, 1] as const) {
          const terminal = link.ends[end];
          handles[`${link.wire}${end}`].position.copy(terminal ? terminalWorld(terminal) : restPositions[`${link.wire}${end}`]);
        }
      }
      const s2 = circuit('build');
      setLit('Bulb_Glow', 'Bulb_Halo', s2.bulbLit);
      let entry: Terminal | null = 'battery+';
      for (const wire of WIRES) wireReversed[wire] = false;
      for (const wire of s2.flowingWires) {
        const link = b.wires.find(w => w.wire === wire);
        if (!link || entry === null) break;
        wireReversed[wire] = link.ends[0] !== entry;
        const exit: Terminal | null = link.ends[0] === entry ? link.ends[1] : link.ends[0];
        entry = exit ? OTHER_SIDE[exit] ?? exit : null;
      }
      for (const wire of WIRES) {
        rebuildWire(wire);
        setLevel(`build-${wire}`, s2.flowingWires.includes(wire) ? s2.level : 0);
      }
      tinted = s2.status === 'short';
      for (const { material, color } of batteryMaterials) {
        material.color.copy(color);
        if (tinted) material.color.lerp(HEAT, 0.4);
      }
      gapAnchor = null;
      if (state.scene === 'build' && s2.status === 'open' && s2.gapAt) {
        const gap = s2.gapAt;
        gapAnchor = gap === 'switch' ? lever.getWorldPosition(new THREE.Vector3())
          : (PARTS as readonly string[]).includes(gap) ? slotPositions[gap as Part].clone()
            : terminalWorld(gap as Terminal);
      }
      s2Marker.visible = gapAnchor !== null;
      if (gapAnchor) s2Marker.position.set(gapAnchor.x, gapAnchor.y - 0.012, gapAnchor.z);
      placeGhost(state, guideArrow);

      // Station 3.
      const m = state.materials;
      for (const sample of SAMPLES) {
        placeSample(sample, m.inSlot === sample ? testerPosition
          : m.sorted.includes(sample) ? trayPosition(sample) : rackPositions[sample], m.inSlot === sample, state.scene === 'materials');
      }
      const s3 = circuit('materials');
      setLit('S3_Bulb_Glow', 'S3_Bulb_Halo', s3.bulbLit);
      setLevel('s3', s3.level);

      // Station 4: the torch.
      const t = state.torch;
      const fixedBy = (round: number) => t.round > round || (t.round === round && (t.phase === 'retest' || t.phase === 'lit'));
      placeCell(fixedBy(0));
      const contactBroken = t.round === 1 && !fixedBy(1);
      stripBent.visible = contactBroken;
      stripFixed.visible = !contactBroken;
      placeBulb(t.round < 2 || fixedBy(2));
      // Before round 3 the whole bulb is in the torch; the broken one would sit in the spares tray, so hide it.
      node('S4_Bulb_Broken').visible = t.round >= 2;
      const fault = torchFault(state);
      const torchIsOn = torchOn(state);
      const s4 = evaluateTorch(torchIsOn, fault);
      setLit('S4_Torch_Glow', 'S4_Torch_Halo', s4.bulbLit, 0.18);
      beam.visible = s4.bulbLit;
      for (const k of [1, 2, 3] as const) {
        const shown = k <= s4.beadPaths;
        visibleLoops.set(`s4-${k}`, shown);
        flow!.setVisible(`s4-${k}`, shown);
        setLevel(`s4-${k}`, s4.bulbLit ? 3 : 0);
      }
      // The ring marks the break only once the child has found it, so it never gives the answer away.
      torchMarker.visible = t.phase === 'fix' && fault !== null;
      if (torchMarker.visible) {
        const breakAt = fault === 'cell' ? centreOf(node('S4_Cell_Flat'))
          : pathOf(fault === 'contact' ? 'S4_Torch_Path2_Path' : 'S4_Torch_Path1_Path').flat().at(-1)!.clone();
        torchMarker.position.copy(torchMarker.parent!.worldToLocal(breakAt));
      }
      buttonTarget = torchIsOn ? 1 : 0;
      if (reducedMotion) setButton(buttonTarget);
      for (const part of TORCH_PARTS) {
        setTag(part, TORCH_NAMES[part]);
        torchTags[part].visible = state.scene === 'torch';
      }
      if (t.phase === 'fix' && fault) setTag(FAULT_NAMES[fault].part, FAULT_NAMES[fault].text);

      // Station 5.
      const on = state.uses.on;
      setLit('S5_DeskLamp_Glow', 'S5_DeskLamp_LightPool', on.includes('lamp'));
      kettleOn = on.includes('kettle');
      setLit('S5_Kettle_Heat', 'S5_Kettle_HeatHalo', kettleOn);
      if (!kettleOn) kettle.scale.copy(kettleScale);
      fanOn = on.includes('fan');
      const magnetOn = on.includes('magnet');
      clipsHeld.visible = magnetOn;
      clipsLoose.visible = !magnetOn;
      setLevel('s5-magnet', circuit('uses').level);

      // Station 6.
      ticks.forEach((tick, i) => { tick.visible = state.safety.answered[i] === true; });
      for (const tag of cardTags) tag.visible = state.scene === 'safety';
      for (const [scene, marker] of Object.entries(stationMarkers)) marker!.visible = state.scene === scene;

      // Pixi.
      if (pixiScene !== state.scene) {
        pixiScene = state.scene;
        pixiRef.placeAt(node(PIXI_SPOT[state.scene]));
      }

      guideIds = guideArrow ? [...guideArrow] : null;
      placeGuide();
      placeTags();
    }

    function update(dt: number, viewer: THREE.Vector3) {
      time += dt;
      for (const wire of WIRES) if (wireMoved(wire)) rebuildWire(wire);
      flow!.update(dt);
      pixiRef.update(dt, viewer);
      placeGuide();
      if (heldEnd) placeTags();

      if (fanOn) {
        if (reducedMotion) {
          fanStepClock += dt;
          while (fanStepClock >= 0.5) {
            fanStepClock -= 0.5;
            fanAngle += Math.PI / 6;
          }
        } else fanAngle += FAN_RAD_PER_S * dt;
        fan.quaternion.copy(fanBase).multiply(new THREE.Quaternion().setFromAxisAngle(fanAxis, fanAngle));
      }
      if (!reducedMotion) {
        ceilingAngle += CEILING_FAN_RAD_PER_S * dt;
        ceilingFan.quaternion.copy(ceilingBase).multiply(new THREE.Quaternion().setFromAxisAngle(ceilingAxis, ceilingAngle));
      }
      if (kettleOn && !reducedMotion) kettle.scale.copy(kettleScale).multiplyScalar(1 + 0.03 * Math.sin(time * Math.PI * 2 * 1.2));
      if (!reducedMotion && buttonNow !== buttonTarget) {
        const step = dt / 0.15;
        setButton(buttonTarget > buttonNow ? Math.min(buttonTarget, buttonNow + step) : Math.max(buttonTarget, buttonNow - step));
      }
      if (s2Marker.visible) s2Marker.scale.setScalar(reducedMotion ? 1 : 1 + 0.25 * (0.5 + 0.5 * Math.sin(time * 6)));
    }

    return {
      apply,
      update,
      pixi: pixiRef,
      target: (id: ElectricTargetId): THREE.Object3D | undefined => targets[id],
      nearestSnap(kind: 'part' | 'wireEnd', world: THREE.Vector3): { id: ElectricTargetId; distance: number } | null {
        let best: { id: ElectricTargetId; distance: number } | null = null;
        const consider = (id: ElectricTargetId, position: THREE.Vector3, radius: number) => {
          const distance = position.distanceTo(world);
          if (distance <= radius && (!best || distance < best.distance)) best = { id, distance };
        };
        if (kind === 'part') {
          for (const part of PARTS) {
            if (!current?.build.placed.includes(part)) consider(`slot-${part}`, slotPositions[part], SNAP_RADIUS.part);
          }
        } else {
          for (const terminal of TERMINALS) {
            if (current?.build.placed.includes(TERMINAL_PART[terminal])) {
              consider(`terminal-${terminal}`, terminalWorld(terminal), SNAP_RADIUS.wireEnd);
            }
          }
        }
        return best;
      },
      wireEndObject: (wire: WireId, end: 0 | 1): THREE.Object3D => handles[`${wire}${end}`],
      /** Ring the wire end the child holds (null clears it). */
      setHeld(held: { wire: WireId; end: 0 | 1 } | null) {
        heldEnd = held;
        placeTags();
      },
      flowLevel: (id: string): CurrentLevel => levels.get(id) ?? 0,
      batteryTinted: () => tinted,
      flowVisible: (id: string): boolean => visibleLoops.get(id) ?? true,
      focusFor: (scene: ElectricSceneId) => ({ position: FOCI[scene].position.clone(), target: FOCI[scene].target.clone() }),
      vrSpotFor: (scene: ElectricSceneId) => vrSpot(scene),
      guideArrow: () => ({ visible: guide.visible, position: guide.position.clone() }),
      dispose() {
        rollback();
      },
    };
  }
}

export type ElectricLabScene = Awaited<ReturnType<typeof createElectricLabScene>>;
