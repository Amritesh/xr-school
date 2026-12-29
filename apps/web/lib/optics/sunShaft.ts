import * as THREE from 'three';
import type { Vec3 } from './rays';

const SHARED = `
  uniform vec3 middle; uniform vec3 radii; uniform vec3 tint; uniform vec3 sun; uniform float brim;
  /* How much sunlight is left at this place: all of it, unless something round stands between here and the sun. */
  vec3 lightAt(vec3 at) {
    vec3 to = middle - at;
    float before = dot(to, sun);
    float off = length(to - sun * before);
    float under = 1.0 - smoothstep(radii.x - 0.012, radii.x + 0.012, off);
    return mix(vec3(1.0), tint, under * step(0.0, before));
  }`;
const VERTEX = 'varying vec3 vAt; varying vec2 vFlat; void main() { vFlat = uv; vec4 w = modelMatrix * vec4(position, 1.0); vAt = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';

/** A shaft of sunlight through a gap in the leaves, its bright patch on the ground, and the true shadow of one thing held in it. */
export function createSunShaft({ through, sun, ground, radius, board, glow = 0.17 }: {
  through: Vec3; sun: Vec3; ground: number; radius: number;
  /** An upright board that catches the light before it reaches the ground. */
  /** How strongly the beam shows in the air. */
  glow?: number;
  board?: { readonly position: THREE.Vector3; readonly quaternion: THREE.Quaternion; readonly size: number };
}) {
  const object = new THREE.Group();
  object.name = 'sun-shaft';
  const uniforms = {
    middle: { value: new THREE.Vector3(0, -100, 0) }, radii: { value: new THREE.Vector3() }, tint: { value: new THREE.Color(1, 1, 1) },
    sun: { value: new THREE.Vector3(...sun) }, brim: { value: radius },
  };
  const way = new THREE.Vector3(...sun);
  const landing = new THREE.Vector3(...through).addScaledVector(way, -(through[1] - ground) / sun[1]);
  if (board) {
    const face = new THREE.Vector3(0, 0, 1).applyQuaternion(board.quaternion);
    landing.set(...through).addScaledVector(way, -face.dot(new THREE.Vector3(...through).sub(board.position)) / face.dot(way));
  }
  const LONG = 9;
  const tube = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, LONG, 28, 24, true),
    new THREE.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: VERTEX,
      fragmentShader: `varying vec3 vAt; varying vec2 vFlat; ${SHARED}
        void main() {
          vec3 light = lightAt(vAt);
          float left = max(light.r, max(light.g, light.b));
          gl_FragColor = vec4(vec3(1.0, 0.88, 0.45) * light / max(left, 0.01), ${glow.toFixed(2)} * left * (1.0 - smoothstep(0.55, 1.0, vFlat.y)));
          #include <colorspace_fragment>
        }`,
    }),
  );
  tube.position.copy(landing).addScaledVector(way, LONG / 2);
  tube.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), way);
  tube.renderOrder = 8;
  // Tree shade all round, so sunlight and shadow both show clearly.
  const pool = new THREE.Mesh(
    new THREE.CircleGeometry(4.2, 40).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      uniforms: { ...uniforms, shaft: { value: landing } }, transparent: true, depthWrite: false, vertexShader: VERTEX,
      fragmentShader: `varying vec3 vAt; varying vec2 vFlat; uniform vec3 shaft; ${SHARED}
        void main() {
          vec3 to = vAt - shaft;
          float off = length(to - sun * dot(to, sun));
          float lit = ${board ? '0.0 * off' : '1.0 - smoothstep(brim - 0.015, brim + 0.015, off)'};
          float edge = length(vFlat - 0.5) * 2.0;
          float shade = 0.62 * (1.0 - smoothstep(0.62, 1.0, edge));
          vec3 light = lightAt(vAt);
          float left = max(light.r, max(light.g, light.b));
          vec4 patchy = vec4(vec3(1.0, 0.93, 0.5) * light / max(left, 0.01), 0.9 * left);
          vec4 dark = vec4(0.012, 0.022, 0.06, shade);
          vec4 inLight = mix(vec4(0.01, 0.01, 0.04, 0.86), patchy, left);
          gl_FragColor = mix(dark, inLight, lit);
          #include <colorspace_fragment>
        }`,
    }),
  );
  pool.position.set(through[0], ground + 0.012, through[2]);
  pool.renderOrder = 2;
  const catcher = board && new THREE.Mesh(
    new THREE.PlaneGeometry(board.size, board.size),
    new THREE.ShaderMaterial({
      uniforms: { ...uniforms, shaft: { value: landing } }, vertexShader: VERTEX,
      fragmentShader: `varying vec3 vAt; varying vec2 vFlat; uniform vec3 shaft; ${SHARED}
        void main() {
          vec3 to = vAt - shaft;
          float off = length(to - sun * dot(to, sun));
          float lit = 1.0 - smoothstep(brim - 0.008, brim + 0.008, off);
          vec3 shade = vec3(0.20, 0.21, 0.30);
          vec3 dark = vec3(0.022, 0.022, 0.055);
          vec3 light = lightAt(vAt);
          gl_FragColor = vec4(mix(shade, mix(dark, vec3(1.0, 0.93, 0.62), light), lit), 1.0);
          #include <colorspace_fragment>
        }`,
    }),
  );
  if (catcher && board) { catcher.position.copy(board.position); catcher.quaternion.copy(board.quaternion); object.add(catcher); }
  const meshes = [tube, pool, ...(catcher ? [catcher] : [])];
  for (const mesh of meshes) { mesh.raycast = () => undefined; mesh.frustumCulled = false; }
  object.add(tube, pool);
  return {
    object, landing, tube,
    /** One round thing in the light: its middle, its size across the light, and the light it lets through. */
    hold(middle: THREE.Vector3 | null, size = 0, tint: THREE.ColorRepresentation = 0) {
      uniforms.middle.value.copy(middle ?? uniforms.middle.value.set(0, -100, 0));
      uniforms.radii.value.set(middle ? size : 0, 0, 0);
      uniforms.tint.value.set(tint);
    },
    /** How far a place is from the middle of the shaft. */
    off(at: THREE.Vector3) {
      const to = at.clone().sub(landing);
      return to.addScaledVector(way, -to.dot(way)).length();
    },
    dispose() {
      for (const mesh of meshes) { mesh.geometry.dispose(); mesh.material.dispose(); }
      object.removeFromParent();
    },
  };
}
export type SunShaft = ReturnType<typeof createSunShaft>;
