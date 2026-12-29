import * as THREE from 'three';
import { BOW_INSIDE, BOW_OUTSIDE, SPECTRUM, SUNLIGHT } from '../lightPlaces';

const COUNT = 4800;
const LIFE = 4.5;
/** The same spray every time: an even spread, with no random numbers. */
const spread = (i: number, step: number) => (i * step) % 1;

/**
 * Water drops from the bottle. A drop shows colour only when it stands at the rainbow angle from the point opposite the
 * sun, as seen by each eye, so a rainbow appears only where a real one would.
 */
export function createMist() {
  const geometry = new THREE.BufferGeometry();
  const place = new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const age = new THREE.BufferAttribute(new Float32Array(COUNT).fill(1), 1).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', place);
  geometry.setAttribute('age', age);
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { away: { value: new THREE.Vector3(...SUNLIGHT) }, colours: { value: SPECTRUM.map(colour => new THREE.Color(colour)) }, tall: { value: 900 } },
    vertexShader: `
      attribute float age; uniform float tall; varying float vAge; varying vec3 vWay; varying float vLit; varying float vPuff;
      uniform vec3 away;
      void main() {
        vAge = age;
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWay = world.xyz - cameraPosition;
        float angle = degrees(acos(clamp(dot(normalize(vWay), away), -1.0, 1.0)));
        vLit = step(${BOW_INSIDE.toFixed(1)}, angle) * step(angle, ${BOW_OUTSIDE.toFixed(1)});
        vec4 eye = viewMatrix * world;
        gl_Position = projectionMatrix * eye;
        // One drop in nine is a soft puff, so that plain mist is seen as a white cloud.
        vPuff = gl_VertexID % 9 == 0 && vLit < 0.5 ? 1.0 : 0.0;
        gl_PointSize = age >= 1.0 ? 0.0 : tall * projectionMatrix[1][1] * (vLit > 0.5 ? 0.0125 : vPuff > 0.5 ? 0.2 : 0.0105) * (0.7 + 0.5 * age) / max(0.2, -eye.z) * 0.5;
      }`,
    fragmentShader: `
      uniform vec3 away; uniform vec3 colours[7]; varying float vAge; varying vec3 vWay; varying float vLit; varying float vPuff;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        if (r > 1.0) discard;
        float angle = degrees(acos(clamp(dot(normalize(vWay), away), -1.0, 1.0)));
        int band = int(clamp((angle - ${BOW_INSIDE.toFixed(1)}) / ${(BOW_OUTSIDE - BOW_INSIDE).toFixed(1)} * 7.0, 0.0, 6.0));
        vec3 colour = vec3(0.93, 0.97, 1.0);
        for (int i = 0; i < 7; i++) if (i == band && vLit > 0.5) colour = colours[i];
        float fade = smoothstep(0.0, 0.03, vAge) * (1.0 - smoothstep(0.6, 1.0, vAge));
        gl_FragColor = vec4(colour, fade * (vLit > 0.5 ? 1.0 : vPuff > 0.5 ? 0.2 : 0.7) * (1.0 - r * r));
        #include <colorspace_fragment>
      }`,
  });
  const object = new THREE.Points(geometry, material);
  object.frustumCulled = false;
  object.renderOrder = 10;
  object.raycast = () => undefined;
  const [speed, home] = [new Float32Array(COUNT * 3), new Float32Array(COUNT)];
  let next = 0;
  let owed = 0;
  return {
    object,
    spray(from: THREE.Vector3, way: THREE.Vector3, dt: number) {
      const side = new THREE.Vector3().crossVectors(way, new THREE.Vector3(0, 1, 0)).normalize();
      const top = new THREE.Vector3().crossVectors(side, way);
      owed += dt * 1040;
      for (; owed >= 1; owed -= 1) {
        const i = next;
        next = (next + 1) % COUNT;
        const [a, b, c] = [spread(i, 0.754877666) * Math.PI * 2, Math.sqrt(spread(i, 0.569840291)) * 0.24, 1.15 + 1.15 * spread(i, 0.618033989)];
        home[i] = c;
        for (let axis = 0; axis < 3; axis += 1) {
          speed[i * 3 + axis] = way.getComponent(axis) + side.getComponent(axis) * Math.cos(a) * b + top.getComponent(axis) * Math.sin(a) * b;
          place.array[i * 3 + axis] = from.getComponent(axis);
        }
        age.array[i] = 0;
      }
    },
    update(dt: number, screenHeight: number) {
      material.uniforms.tall!.value = screenHeight;
      let any = false;
      for (let i = 0; i < COUNT; i += 1) {
        if (age.array[i]! >= 1) continue;
        any = true;
        const before = age.array[i]!;
        const now = Math.min(1, before + dt / LIFE);
        // Drops shoot out, slow down in the air, and then sink gently.
        const far = (t: number) => home[i]! * (1 - Math.exp(-t * LIFE * 4));
        const go = far(now) - far(before);
        for (let axis = 0; axis < 3; axis += 1) place.array[i * 3 + axis]! += speed[i * 3 + axis]! * go;
        place.array[i * 3 + 1]! -= dt * 0.05;
        age.array[i] = now;
      }
      object.visible = any;
      if (any) place.needsUpdate = age.needsUpdate = true;
    },
    clear() { age.array.fill(1); age.needsUpdate = true; },
    dispose() { geometry.dispose(); material.dispose(); },
  };
}
