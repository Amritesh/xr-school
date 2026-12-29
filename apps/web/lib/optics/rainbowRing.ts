import * as THREE from 'three';
import { BOW_INSIDE, BOW_OUTSIDE, SPECTRUM, SUN } from '../lightPlaces';

/** Part of the ring round the point opposite the sun, red outside. Centre it on the viewer: every eye has its own rainbow. */
export function createRainbowRing({ distance, opacity, arc = [0, 180], clearBelow }: {
  distance: number;
  opacity: number;
  /** Degrees round the ring: 0 is right, 90 is the top. */
  arc?: readonly [number, number];
  /** Fade out near eye level, for a bow in the far sky: its light comes from rain above the hills, not in front of the lake. */
  clearBelow?: boolean;
}): THREE.Mesh {
  const band = (BOW_OUTSIDE - BOW_INSIDE) / 6;
  const stops: [number, string, number][] = [
    [BOW_INSIDE - 0.4, SPECTRUM[0], 0], ...SPECTRUM.map((tint, i) => [BOW_INSIDE + band * i, tint, opacity] as [number, string, number]),
    [BOW_OUTSIDE + 0.5, SPECTRUM[6], 0],
  ];
  const axis = new THREE.Vector3(...SUN).negate();
  const side = new THREE.Vector3().crossVectors(axis, new THREE.Vector3(0, 1, 0)).normalize();
  const top = new THREE.Vector3().crossVectors(side, axis).normalize();
  const [position, colour, index]: [number[], number[], number[]] = [[], [], []];
  const steps = 72;
  for (const [degrees, tint, alpha] of stops) {
    const angle = THREE.MathUtils.degToRad(degrees);
    for (let i = 0; i <= steps; i += 1) {
      const a = THREE.MathUtils.degToRad(arc[0] + ((arc[1] - arc[0]) * i) / steps);
      const at = axis.clone().multiplyScalar(Math.cos(angle))
        .addScaledVector(side, Math.cos(a) * Math.sin(angle)).addScaledVector(top, Math.sin(a) * Math.sin(angle)).multiplyScalar(distance);
      const soft = clearBelow ? THREE.MathUtils.smoothstep(at.y, distance * 0.022, distance * 0.12) : Math.sin((Math.PI * i) / steps) ** 0.7;
      position.push(...at.toArray());
      colour.push(...new THREE.Color(tint).toArray(), alpha * soft);
    }
  }
  for (let j = 0; j < stops.length - 1; j += 1) {
    for (let i = 0; i < steps; i += 1) {
      const k = j * (steps + 1) + i;
      index.push(k, k + 1, k + steps + 2, k, k + steps + 2, k + steps + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colour, 4));
  geometry.setIndex(index);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  mesh.name = 'rainbow';
  mesh.frustumCulled = false;
  mesh.raycast = () => undefined;
  return mesh;
}
