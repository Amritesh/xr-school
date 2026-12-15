import * as THREE from 'three';

/**
 * Runtime flame matching the reusable Blender flame (scripts/blender/build_combustion_lab.py):
 * the same teardrop profile, one shader, one InstancedMesh per (variant, zone).
 * Y is up; a flame's origin is the wick tip / burner mouth.
 */
export type FlameVariant = 'candle' | 'gas' | 'sooty' | 'green' | 'yellow';

/** Teardrop radius factor for t in [0,1]: round base, widest near `peak`, tapering tip. */
export function flameProfile(t: number, peak = 0.38, sharp = 0.55): number {
  if (t <= 0 || t >= 1) return 0;
  const a = peak > 0 && peak < 1 ? Math.log(0.5) / Math.log(peak) : 1;
  const base = Math.sin(Math.PI * t ** a);
  return Math.max(0, base ** sharp * (1 - t) ** 0.35);
}

function profileMax(peak: number, sharp: number) {
  let best = 0;
  for (let i = 0; i <= 200; i += 1) best = Math.max(best, flameProfile(i / 200, peak, sharp));
  return best;
}

export function createFlameGeometry(
  height: number, radius: number, z0: number, peak: number, sharp: number, segments = 24, rings = 26,
): THREE.BufferGeometry {
  const norm = profileMax(peak, sharp);
  const positions: number[] = [];
  const along: number[] = [];
  const indices: number[] = [];
  for (let j = 0; j <= rings; j += 1) {
    const t = j / rings;
    const r = (radius * flameProfile(t, peak, sharp)) / norm;
    for (let i = 0; i < segments; i += 1) {
      const a = (i / segments) * Math.PI * 2;
      positions.push(r * Math.cos(a), z0 + t * height, r * Math.sin(a));
      along.push(t);
    }
  }
  for (let j = 0; j < rings; j += 1) {
    for (let i = 0; i < segments; i += 1) {
      const a = j * segments + i;
      const b = j * segments + ((i + 1) % segments);
      const c = a + segments;
      const d = b + segments;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('aT', new THREE.Float32BufferAttribute(along, 1));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

interface ZoneSpec {
  height: number; radius: number; z0: number; peak: number; sharp: number;
  colours: [number, number, number]; alpha: number; rim: number; additive: boolean; order: number;
}

const H = 0.034;
const HG = 0.07;
const HS = 0.12;
const GAS_OUTER: [number, number, number] = [0x1e3cff, 0x3d55ff, 0x7a5cff];
const GAS_INNER: [number, number, number] = [0x6fe8ff, 0x2fa0ff, 0x2b6dff];
const LUMINOUS: [number, number, number] = [0xff7a00, 0xffc21a, 0xffe7a0];

/** Zone values copied from the library_flame / flame_material calls in the Blender build script. */
export const FLAME_VARIANTS: Record<FlameVariant, ZoneSpec[]> = {
  candle: [
    { height: H * 0.34, radius: 0.0036, z0: -0.004, peak: 0.45, sharp: 0.7, colours: [0x1a2a6a, 0x2b2230, 0x3a2418], alpha: 0.9, rim: 0, additive: false, order: 0 },
    { height: H * 0.95, radius: 0.0072, z0: -0.001, peak: 0.36, sharp: 0.6, colours: LUMINOUS, alpha: 0.95, rim: 0, additive: true, order: 1 },
    { height: H * 1.08, radius: 0.0085, z0: -0.006, peak: 0.3, sharp: 0.55, colours: [0x1f55ff, 0x5a6cff, 0xff9a40], alpha: 0.08, rim: 0.5, additive: true, order: 2 },
  ],
  gas: [
    { height: HG * 0.45, radius: 0.0075, z0: 0, peak: 0.18, sharp: 0.45, colours: GAS_INNER, alpha: 0.9, rim: 0.2, additive: true, order: 1 },
    { height: HG, radius: 0.012, z0: 0, peak: 0.32, sharp: 0.5, colours: GAS_OUTER, alpha: 0.35, rim: 0.6, additive: true, order: 2 },
  ],
  sooty: [
    { height: HS, radius: 0.022, z0: 0, peak: 0.34, sharp: 0.75, colours: [0xff8a00, 0xffc41a, 0xff9a20], alpha: 0.95, rim: 0, additive: true, order: 1 },
    { height: HS * 0.3, radius: 0.019, z0: 0, peak: 0.4, sharp: 0.6, colours: [0x2a48ff, 0xff8a1a, 0xffa41a], alpha: 0.5, rim: 0.2, additive: true, order: 2 },
  ],
  green: [
    { height: HG * 0.4, radius: 0.007, z0: 0, peak: 0.18, sharp: 0.45, colours: GAS_INNER, alpha: 0.9, rim: 0.2, additive: true, order: 1 },
    { height: HG, radius: 0.011, z0: 0, peak: 0.34, sharp: 0.55, colours: [0x10e060, 0x2bff7a, 0x9affc0], alpha: 0.8, rim: 0.3, additive: true, order: 2 },
  ],
  yellow: [
    { height: HG, radius: 0.0115, z0: 0, peak: 0.36, sharp: 0.6, colours: LUMINOUS, alpha: 0.92, rim: 0, additive: true, order: 1 },
    { height: HG * 0.3, radius: 0.009, z0: 0, peak: 0.35, sharp: 0.6, colours: GAS_OUTER, alpha: 0.35, rim: 0.6, additive: true, order: 2 },
  ],
};

const SWAY = 1;
const REDUCED_SWAY_FACTOR = 0.3;
const CAPACITY = 32;

const VERTEX = /* glsl */ `
attribute float aT;
attribute float aIntensity;
uniform float uTime;
uniform float uSway;
uniform float uHeight;
varying float vT;
varying float vIntensity;
varying vec3 vNormal;
varying vec3 vView;
void main() {
  vT = aT;
  vIntensity = aIntensity;
  vec3 p = position * step(0.001, aIntensity);
  float seed = instanceMatrix[3][0] * 37.0 + instanceMatrix[3][2] * 53.0;
  float bend = uSway * uHeight * aT * aT;
  p.x += bend * (0.12 * sin(uTime * 7.0 + seed) + 0.05 * sin(uTime * 13.0 + seed * 1.7));
  p.z += bend * 0.09 * sin(uTime * 5.3 + seed * 0.6);
  p.y *= 1.0 + uSway * 0.05 * sin(uTime * 9.0 + seed);
  vec4 world = modelMatrix * instanceMatrix * vec4(p, 1.0);
  vNormal = normalize(mat3(modelMatrix * instanceMatrix) * normal);
  vView = normalize(cameraPosition - world.xyz);
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const FRAGMENT = /* glsl */ `
uniform vec3 uBase;
uniform vec3 uMid;
uniform vec3 uTip;
uniform float uAlpha;
uniform float uRim;
uniform float uSoft;
varying float vT;
varying float vIntensity;
varying vec3 vNormal;
varying vec3 vView;
void main() {
  vec3 colour = vT < 0.45 ? mix(uBase, uMid, vT / 0.45) : mix(uMid, uTip, (vT - 0.45) / 0.55);
  float facing = 1.0 - abs(dot(normalize(vNormal), normalize(vView)));
  float opacity = clamp(uAlpha + facing * (uRim - uAlpha * uSoft), 0.0, 1.0);
  opacity *= smoothstep(0.98, 0.7, vT) * vIntensity;
  gl_FragColor = vec4(colour * (0.6 + 0.4 * vIntensity), opacity);
}`;

function zoneMaterial(spec: ZoneSpec, sway: number) {
  return new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      uTime: { value: 0 },
      uSway: { value: sway },
      uHeight: { value: spec.height },
      uBase: { value: new THREE.Color(spec.colours[0]) },
      uMid: { value: new THREE.Color(spec.colours[1]) },
      uTip: { value: new THREE.Color(spec.colours[2]) },
      uAlpha: { value: spec.alpha },
      uRim: { value: spec.rim },
      uSoft: { value: 0.75 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: spec.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
}

export interface FlameHandle {
  id: number;
  setIntensity(target: number, seconds?: number): void;
  intensity(): number;
}

export interface FlameField {
  object: THREE.Group;
  add(variant: FlameVariant, position: THREE.Vector3, scale?: number): FlameHandle;
  update(dt: number): void;
  setReducedMotion(on: boolean): void;
  dispose(): void;
}

interface Entry {
  variant: FlameVariant;
  slot: number;
  value: number;
  from: number;
  target: number;
  duration: number;
  elapsed: number;
}

export function createFlameField(options: { reducedMotion?: boolean } = {}): FlameField {
  const object = new THREE.Group();
  object.name = 'flame-field';
  let sway = options.reducedMotion ? SWAY * REDUCED_SWAY_FACTOR : SWAY;
  let time = 0;
  const meshes = new Map<FlameVariant, THREE.InstancedMesh[]>();
  const entries: Entry[] = [];

  function meshesFor(variant: FlameVariant) {
    let list = meshes.get(variant);
    if (!list) {
      list = FLAME_VARIANTS[variant].map((spec, zone) => {
        const geometry = createFlameGeometry(spec.height, spec.radius, spec.z0, spec.peak, spec.sharp);
        geometry.setAttribute('aIntensity', new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY), 1));
        const mesh = new THREE.InstancedMesh(geometry, zoneMaterial(spec, sway), CAPACITY);
        mesh.name = `flame-${variant}-${zone}`;
        mesh.count = 0;
        mesh.renderOrder = 10 + spec.order;
        mesh.frustumCulled = false;
        object.add(mesh);
        return mesh;
      });
      meshes.set(variant, list);
    }
    return list;
  }

  function write(entry: Entry) {
    for (const mesh of meshes.get(entry.variant) ?? []) {
      const attribute = mesh.geometry.getAttribute('aIntensity') as THREE.InstancedBufferAttribute;
      attribute.setX(entry.slot, entry.value);
      attribute.needsUpdate = true;
    }
  }

  return {
    object,
    add(variant, position, scale = 1) {
      const list = meshesFor(variant);
      const slot = list[0]!.count;
      if (slot >= CAPACITY) throw new Error(`flame field: more than ${CAPACITY} ${variant} flames`);
      const matrix = new THREE.Matrix4().compose(position, new THREE.Quaternion(), new THREE.Vector3(scale, scale, scale));
      for (const mesh of list) {
        mesh.setMatrixAt(slot, matrix);
        mesh.count = slot + 1;
        mesh.instanceMatrix.needsUpdate = true;
      }
      const entry: Entry = { variant, slot, value: 1, from: 1, target: 1, duration: 0, elapsed: 0 };
      entries.push(entry);
      write(entry);
      return {
        id: entries.length - 1,
        setIntensity(target, seconds = 0.6) {
          entry.from = entry.value;
          entry.target = THREE.MathUtils.clamp(target, 0, 1);
          entry.duration = Math.max(0, seconds);
          entry.elapsed = 0;
          if (entry.duration === 0) {
            entry.value = entry.target;
            write(entry);
          }
        },
        intensity: () => entry.value,
      };
    },
    update(dt) {
      time += dt;
      for (const list of meshes.values()) {
        for (const mesh of list) (mesh.material as THREE.ShaderMaterial).uniforms.uTime!.value = time;
      }
      for (const entry of entries) {
        if (entry.value === entry.target) continue;
        entry.elapsed += dt;
        const k = entry.duration === 0 ? 1 : Math.min(1, entry.elapsed / entry.duration);
        entry.value = k >= 1 ? entry.target : entry.from + (entry.target - entry.from) * k;
        write(entry);
      }
    },
    setReducedMotion(on) {
      sway = on ? SWAY * REDUCED_SWAY_FACTOR : SWAY;
      for (const list of meshes.values()) {
        for (const mesh of list) (mesh.material as THREE.ShaderMaterial).uniforms.uSway!.value = sway;
      }
    },
    dispose() {
      for (const list of meshes.values()) {
        for (const mesh of list) {
          mesh.geometry.dispose();
          (mesh.material as THREE.Material).dispose();
        }
      }
      object.clear();
    },
  };
}
