import * as THREE from 'three';
import type { Vec3 } from '../optics/bench';
import type { GlbAssetLoader } from '../world-builder/glbAssets';

export const PROPS_URL = '/models/light-and-mirrors/light-props.glb';
export const SHEET = { thick: 0.007, tall: 0.27, wide: 0.25, middle: 0.15 } as const;

/** Rough sizes, used when the models do not load, so every activity can still be done. Two numbers are its lowest and highest point. */
const PLAIN: Record<string, { readonly size: readonly [number, number]; readonly up: readonly [number, number]; readonly colour: number; readonly shift?: number }> = {
  Torch: { size: [0.2, 0.07], up: [0.12, 0.2], colour: 0x23252e, shift: -0.1 }, Card: { size: [0.012, 0.24], up: [0, 0.13], colour: 0xe0a05a }, Screen: { size: [0.02, 0.38], up: [0, 0.33], colour: 0xb06a35, shift: 0.012 },
  Horse: { size: [0.03, 0.08], up: [0, 0.11], colour: 0xff7a1a }, Block: { size: [0.085, 0.13], up: [0, 0.11], colour: 0xe0a05a }, Lamp: { size: [0.06, 0.06], up: [0, 0.21], colour: 0x3d57c8 },
  Bulb: { size: [0.04, 0.09], up: [0.15, 0.19], colour: 0xffc300 }, Book: { size: [0.13, 0.04], up: [0, 0.17], colour: 0xd8342b }, SheetFoot: { size: [0.05, 0.26], up: [0, 0.018], colour: 0xb06a35 },
  SheetWood: { size: [0.014, 0.25], up: [0, 0.285], colour: 0xe0a05a }, SheetCard: { size: [0.006, 0.25], up: [0, 0.285], colour: 0xc99a62 }, Holder: { size: [0.1, 0.33], up: [0, 0.016], colour: 0x1e2a4a },
  Tray: { size: [0.38, 0.2], up: [0, 0.01], colour: 0xe0a05a }, PinholeBox: { size: [0.42, 0.28], up: [0, 0.03], colour: 0x23252e, shift: 0.21 }, PinholePlate: { size: [0.006, 0.18], up: [0, 0.17], colour: 0x3d57c8 },
  PinholeScreen: { size: [0.012, 0.22], up: [0, 0.22], colour: 0xfbf8f0 }, SidePanel: { size: [0.4, 0.006], up: [0, 0.26], colour: 0x23252e }, PictureStand: { size: [0.08, 0.16], up: [0, 0.05], colour: 0x23252e },
  RayArm: { size: [0.12, 0.056], up: [-0.028, 0.028], colour: 0x1e2a4a, shift: -0.06 }, RayBox: { size: [0.12, 0.056], up: [-0.028, 0.028], colour: 0x1e2a4a, shift: -0.06 }, Post: { size: [0.05, 0.05], up: [0, 0.09], colour: 0x23252e },
  LawBase: { size: [0.62, 0.13], up: [0, 0.04], colour: 0xc4cbd8 }, SurfaceStand: { size: [0.3, 0.2], up: [0, 0.04], colour: 0xb06a35 }, SlabMirror: { size: [0.16, 0.16], up: [0, 0.012], colour: 0xcfe4f5 },
  SlabMetal: { size: [0.16, 0.16], up: [0, 0.012], colour: 0x9aa3b2 }, SlabCard: { size: [0.16, 0.16], up: [0, 0.012], colour: 0xfbf8f0 }, SlabRough: { size: [0.16, 0.16], up: [0, 0.012], colour: 0xe0a05a },
  WingRight: { size: [0.3, 0.008], up: [0, 0.28], colour: 0xc98a4b, shift: 0.155 }, WingLeft: { size: [0.3, 0.008], up: [0, 0.28], colour: 0xc98a4b, shift: -0.155 }, Skittle: { size: [0.04, 0.04], up: [0, 0.09], colour: 0xd8342b },
  Kaleidoscope: { size: [0.24, 0.1], up: [0, 0.38], colour: 0x7a2cff }, PrismStand: { size: [0.1, 0.02], up: [0, 0.03], colour: 0x1e2a4a }, Rack: { size: [1.08, 0.11], up: [0, 0.014], colour: 0xb06a35 },
  EyeBall: { size: [0.1, 0.1], up: [-0.18, -0.15], colour: 0x1e2a4a }, Retina: { size: [0.02, 0.1], up: [-0.08, 0.08], colour: 0xff9a4d, shift: 0.13 }, Nerve: { size: [0.11, 0.03], up: [-0.015, 0.015], colour: 0xffd166, shift: 0.055 },
  HabitCard: { size: [0.16, 0.008], up: [0, 0.18], colour: 0xfbf8f0 }, BrailleBoard: { size: [1, 0.14], up: [0, 0.05], colour: 0xf3e7c9 }, Slot: { size: [0.1, 0.09], up: [0, 0.006], colour: 0x1e2a4a },
  Tile: { size: [0.07, 0.05], up: [0, 0.03], colour: 0xfbf8f0 }, SmallMirror: { size: [0.14, 0.006], up: [0, 0.26], colour: 0xcfe4f5 },
  Mirror: { size: [0.4, 0.02], up: [0, 0.33], colour: 0xc4cbd8 }, Target: { size: [0.08, 0.01], up: [0, 0.2], colour: 0xfbf8f0 },
};
export const PROP_NAMES = Object.keys(PLAIN);

function plainProps(): THREE.Group {
  const group = new THREE.Group();
  for (const [name, { size, up, colour, shift = 0 }] of Object.entries(PLAIN)) {
    const geometry = new THREE.BoxGeometry(size[0], up[1] - up[0], size[1]).translate(shift, (up[0] + up[1]) / 2, name === 'Mirror' ? -0.012 : 0);
    const tint = new THREE.Color(colour);
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: 24 }, () => tint.toArray()).flat(), 3));
    const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true }));
    mesh.name = name;
    group.add(mesh);
  }
  return group;
}

/** The model's shape in plain metres: compressed models keep their real size on the node, which would be lost when a shape is reused. */
function inMetres(mesh: THREE.Mesh): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(mesh.geometry.attributes)) {
    const size = attribute.itemSize;
    const numbers = new Float32Array(attribute.count * size);
    for (let i = 0; i < attribute.count; i += 1) for (let k = 0; k < size; k += 1) numbers[i * size + k] = attribute.getComponent(i, k);
    geometry.setAttribute(name, new THREE.BufferAttribute(numbers, size));
  }
  geometry.setIndex(mesh.geometry.index?.clone() ?? null);
  return geometry.applyMatrix4(mesh.matrixWorld);
}

export interface Props { readonly shapes: Readonly<Record<string, THREE.BufferGeometry>>; readonly paint: THREE.Material; dispose(): void }

/** Every prop as one shape, all painted from one picture. */
export async function loadProps(assets: GlbAssetLoader, onDiagnostic?: (message: string) => void): Promise<Props> {
  const group = await assets.loadOrFallback(PROPS_URL, plainProps, onDiagnostic);
  group.updateMatrixWorld(true);
  const shapes: Record<string, THREE.BufferGeometry> = {};
  let map: THREE.Texture | null = null;
  group.traverse(node => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    // The exporter may hold a prop's shape in a child of the node that has its name.
    const name = PLAIN[mesh.name] ? mesh.name : mesh.parent?.name ?? '';
    if (!PLAIN[name]) return;
    shapes[name] = inMetres(mesh);
    map ??= (mesh.material as THREE.MeshStandardMaterial).map ?? null;
  });
  const missing = PROP_NAMES.filter(name => !shapes[name]);
  if (missing.length > 0) {
    onDiagnostic?.(`${PROPS_URL} has no ${missing.join(', ')}`);
    const plain = plainProps();
    for (const name of missing) shapes[name] = (plain.getObjectByName(name) as THREE.Mesh).geometry;
  }
  const paint = map
    ? new THREE.MeshPhongMaterial({ map, specular: 0x2a2a2a, shininess: 34 })
    : new THREE.MeshLambertMaterial({ vertexColors: true });
  return { shapes, paint, dispose() { for (const shape of Object.values(shapes)) shape.dispose(); map?.dispose(); paint.dispose(); } };
}

/** The bright tree on the picture stand, one unit tall round its middle, with a red kite on one side so left and right differ too. */
export function treeShape(): THREE.BufferGeometry {
  const [places, colours]: [number[], number[]] = [[], []];
  const tint = new THREE.Color();
  const triangle = (points: readonly (readonly [number, number])[], colour: string) => {
    tint.set(colour);
    for (const [x, y] of points) { places.push(0, y, x); colours.push(tint.r, tint.g, tint.b); }
  };
  const quad = ([a, b, c, d]: readonly [readonly [number, number], readonly [number, number], readonly [number, number], readonly [number, number]], colour: string) => { triangle([a, b, c], colour); triangle([a, c, d], colour); };
  quad([[-0.07, -0.5], [0.07, -0.5], [0.07, -0.22], [-0.07, -0.22]], '#B5652B');
  triangle([[-0.36, -0.24], [0.36, -0.24], [0, 0.14]], '#1FA84A');
  triangle([[-0.29, -0.02], [0.29, -0.02], [0, 0.34]], '#35C25F');
  triangle([[-0.2, 0.18], [0.2, 0.18], [0, 0.5]], '#5BDD7E');
  quad([[0.32, 0.3], [0.41, 0.18], [0.32, 0.06], [0.23, 0.18]], '#FF4B3A');
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(places, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  return geometry;
}

/** Turns every point into where its shadow falls on the plane x = `screen`, for light from one point. */
export function shadowMatrix([lx, ly, lz]: Vec3, screen: number, into = new THREE.Matrix4()): THREE.Matrix4 {
  const k = screen - lx;
  return into.set(
    screen, 0, 0, -screen * lx,
    ly, k, 0, -ly * lx - ly * k,
    lz, 0, k, -lz * lx - lz * k,
    1, 0, 0, -lx,
  );
}
