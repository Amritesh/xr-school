import * as THREE from 'three';
import type { Vec3 } from './rays';

export const LIGHT_CORE = 0xfffbea;
export const LIGHT_SLEEVE = 0xffc300;
export const INK = 0x160a33;

export interface RayPath {
  readonly points: readonly Vec3[];
  /** How much of the path is drawn, in pieces: 1.5 is the first piece and half of the second. All of it when left out. */
  readonly reach?: number;
  /** For light of one colour. */
  readonly colour?: string;
  /** Thinner than the rest: 1 is full. */
  readonly width?: number;
}
export interface RayOptions { readonly pieces: number; readonly radius?: number; readonly arrows?: number; readonly gap?: number }

/**
 * Rays that read against any background: a white core in a gold sleeve with a dark edge, and dark arrowheads that run
 * the way the light travels. Four draw calls for any number of rays.
 */
export function createLightRays({ pieces, radius = 0.008, arrows = 24, gap = 0.45 }: RayOptions) {
  const object = new THREE.Group();
  object.name = 'light-rays';
  const tube = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true);
  const layer = (material: THREE.Material, width: number, order: number) => {
    const mesh = new THREE.InstancedMesh(tube, material, pieces);
    mesh.renderOrder = order;
    return { mesh, width };
  };
  const layers = [
    layer(new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide }), radius * 2.7, 3),
    layer(new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.BackSide }), radius * 2, 4),
    layer(new THREE.MeshBasicMaterial({ color: 0xffffff }), radius, 5),
  ];
  const headLong = radius * 11;
  const head = new THREE.ConeGeometry(radius * 3.6, headLong, 8);
  const marks = new THREE.InstancedMesh(head, new THREE.MeshBasicMaterial({ color: INK }), arrows);
  marks.renderOrder = 6;
  for (const mesh of [...layers.map(({ mesh: own }) => own), marks]) {
    mesh.frustumCulled = false;
    mesh.raycast = () => undefined;
    object.add(mesh);
  }
  const [a, b, along, size] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const turn = new THREE.Quaternion();
  const matrix = new THREE.Matrix4();
  const up = new THREE.Vector3(0, 1, 0);
  const tint = new THREE.Color();
  let runs: { from: THREE.Vector3; way: THREE.Vector3; length: number; start: number; path: number; width: number }[] = [];
  let lengths: number[] = [];

  function setPaths(paths: readonly RayPath[]) {
    runs = [];
    lengths = [];
    paths.forEach(({ points, reach = Infinity, colour, width = 1 }, path) => {
      let start = 0;
      for (let i = 0; i + 1 < points.length && i < reach && runs.length < pieces; i += 1) {
        a.set(...points[i]!);
        b.set(...points[i + 1]!);
        if (reach - i < 1) b.lerpVectors(a, b, reach - i);
        const length = a.distanceTo(b);
        if (!(length > 1e-4)) continue;
        along.copy(b).sub(a).divideScalar(length);
        turn.setFromUnitVectors(up, along);
        layers.forEach(({ mesh, width: own }, n) => {
          mesh.setMatrixAt(runs.length, matrix.compose(b.clone().add(a).multiplyScalar(0.5), turn, size.set(own * width, length, own * width)));
          if (n > 0) mesh.setColorAt(runs.length, tint.set(colour ?? (n === 1 ? LIGHT_SLEEVE : LIGHT_CORE)));
        });
        runs.push({ from: a.clone(), way: along.clone(), length, start, path, width });
        start += length;
      }
      lengths[path] = start;
    });
    for (const { mesh } of layers) {
      mesh.count = runs.length;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  return {
    object,
    setPaths,
    update(time: number, still: boolean) {
      let used = 0;
      const shift = still ? 0.5 : (time * 0.55 / gap) % 1;
      for (const { from, way, length, start, path, width } of runs) {
        // Every ray shows at least one arrow, however short it is.
        const spread = Math.min(gap, Math.max(lengths[path]! / 1.5, 0.05));
        for (let at = (Math.ceil(start / spread - shift) + shift) * spread; at < start + length && used < arrows; at += spread) {
          // No arrowhead pokes out past a bend or an end, as if light went through the mirror.
          const [along, half] = [at - start, (headLong * width) / 2];
          if (length > half * 2.5 && (along < half || along > length - half)) continue;
          turn.setFromUnitVectors(up, way);
          size.setScalar(width);
          marks.setMatrixAt(used, matrix.compose(a.copy(from).addScaledVector(way, at - start), turn, size));
          used += 1;
        }
      }
      marks.count = used;
      marks.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      object.removeFromParent();
      for (const { mesh } of layers) { mesh.dispose(); (mesh.material as THREE.Material).dispose(); }
      marks.dispose();
      (marks.material as THREE.Material).dispose();
      tube.dispose();
      head.dispose();
    },
  };
}
export type LightRays = ReturnType<typeof createLightRays>;
