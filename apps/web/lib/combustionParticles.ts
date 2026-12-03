import * as THREE from 'three';

/** One pooled THREE.Points for every particle effect in the combustion lab (one draw call). */
export type EmitterKind = 'soot' | 'steam' | 'wisp' | 'air' | 'ember';

export interface EmitterConfig {
  kind: EmitterKind;
  origin: THREE.Vector3;
  /** Particles per second while active. */
  rate: number;
  /** Particles are kept inside this box and die when they reach its top. */
  bounds?: THREE.Box3;
  /** Travel direction for 'air' (normalised internally). */
  direction?: THREE.Vector3;
}

export interface ParticleSystem {
  object: THREE.Points;
  addEmitter(id: string, config: EmitterConfig): void;
  setActive(id: string, active: boolean): void;
  isActive(id: string): boolean;
  burst(id: string, count: number): void;
  update(dt: number): void;
  liveCount(): number;
  dispose(): void;
}

export const PARTICLE_POOL = 600;

const KINDS: Record<EmitterKind, { speed: number; life: number; size: number; grow: number; colour: number; jitter: number; maxRate: number }> = {
  soot: { speed: 0.15, life: 1.6, size: 0.012, grow: 1.5, colour: 0x1d1a17, jitter: 0.01, maxRate: 40 },
  steam: { speed: 0.25, life: 2.5, size: 0.03, grow: 3, colour: 0xf4f6f8, jitter: 0.02, maxRate: 40 },
  wisp: { speed: 0.12, life: 1.2, size: 0.015, grow: 2.5, colour: 0x9a9a9a, jitter: 0.006, maxRate: 40 },
  air: { speed: 0.2, life: 1.5, size: 0.01, grow: 1, colour: 0xa8ecff, jitter: 0.04, maxRate: 40 },
  ember: { speed: 0.3, life: 0.8, size: 0.006, grow: 0.5, colour: 0xff8a2a, jitter: 0.004, maxRate: 0.5 },
};

interface Emitter {
  config: EmitterConfig;
  direction: THREE.Vector3;
  active: boolean;
  carry: number;
  pending: number;
}

const VERTEX = /* glsl */ `
attribute float aSize;
attribute float aAlpha;
attribute vec3 aColour;
varying float vAlpha;
varying vec3 vColour;
void main() {
  vAlpha = aAlpha;
  vColour = aColour;
  vec4 view = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aAlpha > 0.0 ? aSize * 900.0 / max(0.1, -view.z) : 0.0;
  gl_Position = projectionMatrix * view;
}`;
const FRAGMENT = /* glsl */ `
varying float vAlpha;
varying vec3 vColour;
void main() {
  float d = length(gl_PointCoord - 0.5);
  if (d > 0.5) discard;
  gl_FragColor = vec4(vColour, vAlpha * smoothstep(0.5, 0.15, d));
}`;

export function createParticleSystem({ reducedMotion }: { reducedMotion: boolean }): ParticleSystem {
  const positions = new Float32Array(PARTICLE_POOL * 3);
  const sizes = new Float32Array(PARTICLE_POOL);
  const alphas = new Float32Array(PARTICLE_POOL);
  const colours = new Float32Array(PARTICLE_POOL * 3);
  const velocity = new Float32Array(PARTICLE_POOL * 3);
  const age = new Float32Array(PARTICLE_POOL);
  const life = new Float32Array(PARTICLE_POOL);
  const owner: (Emitter | null)[] = new Array(PARTICLE_POOL).fill(null);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
  geometry.setAttribute('aColour', new THREE.BufferAttribute(colours, 3));
  const material = new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false });
  const object = new THREE.Points(geometry, material);
  object.name = 'combustion-particles';
  object.frustumCulled = false;
  const emitters = new Map<string, Emitter>();
  let live = 0;
  const colour = new THREE.Color();
  const point = new THREE.Vector3();

  function spawn(emitter: Emitter) {
    const slot = owner.indexOf(null);
    if (slot === -1) return false;
    const kind = KINDS[emitter.config.kind];
    point.copy(emitter.config.origin).add(new THREE.Vector3(
      (Math.random() - 0.5) * 2 * kind.jitter, 0, (Math.random() - 0.5) * 2 * kind.jitter));
    if (emitter.config.bounds) emitter.config.bounds.clampPoint(point, point);
    positions.set([point.x, point.y, point.z], slot * 3);
    const dir = emitter.direction;
    velocity.set([dir.x * kind.speed, dir.y * kind.speed, dir.z * kind.speed], slot * 3);
    colour.set(kind.colour);
    colours.set([colour.r, colour.g, colour.b], slot * 3);
    age[slot] = 0;
    life[slot] = kind.life * (0.8 + Math.random() * 0.4);
    sizes[slot] = kind.size;
    alphas[slot] = 0.001;
    owner[slot] = emitter;
    live += 1;
    return true;
  }

  function kill(slot: number) {
    owner[slot] = null;
    alphas[slot] = 0;
    live -= 1;
  }

  return {
    object,
    addEmitter(id, config) {
      const direction = config.kind === 'air' && config.direction ? config.direction.clone().normalize() : new THREE.Vector3(0, 1, 0);
      emitters.set(id, { config, direction, active: true, carry: 0, pending: 0 });
    },
    setActive(id, active) {
      const emitter = emitters.get(id);
      if (emitter) emitter.active = active;
    },
    isActive: id => emitters.get(id)?.active ?? false,
    burst(id, count) {
      const emitter = emitters.get(id);
      if (emitter && !reducedMotion) emitter.pending += count;
    },
    update(dt) {
      for (let slot = 0; slot < PARTICLE_POOL; slot += 1) {
        const emitter = owner[slot];
        if (!emitter) continue;
        age[slot] = age[slot]! + dt;
        const kind = KINDS[emitter.config.kind];
        const k = age[slot]! / life[slot]!;
        if (k >= 1) { kill(slot); continue; }
        const i = slot * 3;
        positions[i] = positions[i]! + velocity[i]! * dt + (Math.random() - 0.5) * kind.jitter * dt;
        positions[i + 1] = positions[i + 1]! + velocity[i + 1]! * dt;
        positions[i + 2] = positions[i + 2]! + velocity[i + 2]! * dt + (Math.random() - 0.5) * kind.jitter * dt;
        const bounds = emitter.config.bounds;
        if (bounds) {
          if (positions[i + 1]! >= bounds.max.y) { kill(slot); continue; }
          point.set(positions[i]!, positions[i + 1]!, positions[i + 2]!);
          bounds.clampPoint(point, point);
          positions.set([point.x, point.y, point.z], i);
        }
        sizes[slot] = kind.size * (1 + (kind.grow - 1) * k);
        alphas[slot] = Math.max(0.001, Math.sin(Math.PI * k) * 0.85);
      }
      if (!reducedMotion) {
        for (const emitter of emitters.values()) {
          if (emitter.active) {
            emitter.carry += Math.min(emitter.config.rate, KINDS[emitter.config.kind].maxRate) * dt;
          }
          while (emitter.pending > 0 && spawn(emitter)) emitter.pending -= 1;
          emitter.pending = 0;
          while (emitter.carry >= 1) {
            emitter.carry -= 1;
            if (!spawn(emitter)) { emitter.carry = 0; break; }
          }
        }
      }
      for (const name of ['position', 'aSize', 'aAlpha', 'aColour']) geometry.getAttribute(name).needsUpdate = true;
    },
    liveCount: () => live,
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
