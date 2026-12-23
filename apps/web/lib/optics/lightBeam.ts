import * as THREE from 'three';
import type { Vec3 } from './bench';

/** `sci-light`: near-white light, not the yellow used for electricity. */
export const LIGHT_CORE = '#FFF4D6';
export const LIGHT_HALO = '#FFD36B';

/** Beams along paths of straight pieces: a bright core and a soft sleeve, two draw calls in all, never in a pointer's way. */
export function createLightBeam({ pieces = 32, radius = 0.0032, halo = 0.0105 } = {}) {
  const object = new THREE.Group();
  object.name = 'light-beam';
  const geometry = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true);
  const core = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const sleeve = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.42, depthWrite: false });
  const layers = ([[core, radius, 5], [sleeve, halo, 6]] as const).map(([material, width, order]) => {
    const mesh = new THREE.InstancedMesh(geometry, material, pieces);
    mesh.frustumCulled = false;
    mesh.raycast = () => undefined;
    mesh.renderOrder = order;
    object.add(mesh);
    return { mesh, width, plain: material === core ? LIGHT_CORE : LIGHT_HALO };
  });
  const [from, to, middle, size] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const up = new THREE.Vector3(0, 1, 0);
  const turn = new THREE.Quaternion();
  const matrix = new THREE.Matrix4();
  const tint = new THREE.Color();

  return {
    object,
    setPaths(paths: readonly { readonly points: readonly Vec3[]; readonly colour?: string }[]) {
      let used = 0;
      for (const { points, colour } of paths) {
        for (let i = 0; i + 1 < points.length && used < pieces; i += 1) {
          from.set(...points[i]!);
          to.set(...points[i + 1]!);
          const length = from.distanceTo(to);
          if (length < 1e-4) continue;
          middle.lerpVectors(from, to, 0.5);
          turn.setFromUnitVectors(up, to.sub(from).divideScalar(length));
          for (const { mesh, width, plain } of layers) {
            mesh.setMatrixAt(used, matrix.compose(middle, turn, size.set(width, length, width)));
            mesh.setColorAt(used, tint.set(colour ?? plain));
          }
          used += 1;
        }
      }
      for (const { mesh } of layers) {
        mesh.count = used;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    },
    dispose() {
      object.removeFromParent();
      for (const { mesh } of layers) mesh.dispose();
      geometry.dispose();
      core.dispose();
      sleeve.dispose();
    },
  };
}
export type LightBeam = ReturnType<typeof createLightBeam>;
