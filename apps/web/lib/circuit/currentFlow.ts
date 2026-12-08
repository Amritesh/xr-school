/**
 * Moving current markers for the Electric Current lab: warm beads and arrow cones that travel along wire
 * paths (conventional current, + to −), all drawn with two instanced meshes, plus one faint glow line.
 * Every marker in a loop shares one eased speed, so a loop starts and stops all at once.
 */
import * as THREE from 'three';
import type { CurrentLevel } from './circuitDomain';

/** A `_Path` node's extras (glTF Y-up, metres, a flat x,y,z list) as points. */
export function pathFromExtras(path: readonly number[]): THREE.Vector3[] {
  if (path.length % 3 !== 0 || path.length < 6) throw new Error(`wire path needs at least two x,y,z points, got ${path.length} numbers`);
  if (!path.every(Number.isFinite)) throw new Error('wire path has a non-finite number');
  const points: THREE.Vector3[] = [];
  for (let i = 0; i < path.length; i += 3) points.push(new THREE.Vector3(path[i], path[i + 1], path[i + 2]));
  return points;
}

/** Bead speed in m/s for each current level. */
export const SPEED_BY_LEVEL: Record<CurrentLevel, number> = { 0: 0, 1: 0.05, 2: 0.1, 3: 0.18 };
/** Start and stop ease, matching the look-test clip. */
export const EASE_SECONDS = 0.25;

export interface CurrentFlow {
  /** Segments are joined in order; the jump from one segment's end to the next one's start has no length. */
  setLoop(id: string, segments: THREE.Vector3[][], options?: { spacing?: number; arrowsEvery?: number }): void;
  setLevel(id: string, level: CurrentLevel): void;
  setVisible(id: string, visible: boolean): void;
  /** dt is clamped to 1/30 s, so a tab coming back from the background does not jump. */
  update(dt: number): void;
  /** Exactly 2 instanced meshes (beads, arrows) and 1 merged glow line. */
  readonly drawObjects: readonly THREE.Object3D[];
  dispose(): void;
}

const ENERGY = 0xffc300;
const DEFAULT_SPACING = 0.07;
const DEFAULT_ARROWS_EVERY = 3;
const MAX_DT = 1 / 30;
const UP = new THREE.Vector3(0, 1, 0);

interface Piece { readonly a: THREE.Vector3; readonly b: THREE.Vector3; readonly start: number; readonly length: number }
interface Loop {
  readonly pieces: readonly Piece[];
  readonly total: number;
  readonly spacing: number;
  readonly arrowsEvery: number;
  level: CurrentLevel;
  visible: boolean;
  offset: number;
  speed: number;
  easeFrom: number;
  easeT: number;
}

const smooth = (t: number) => t * t * (3 - 2 * t);

export function createCurrentFlow(parent: THREE.Object3D, options: { reducedMotion: boolean; maxBeads?: number }): CurrentFlow {
  const capacity = options.maxBeads ?? 400;
  const material = new THREE.MeshBasicMaterial({ color: ENERGY, name: 'MAT_CurrentMarker' });
  const beads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0075, 10, 8), material, capacity);
  const arrows = new THREE.InstancedMesh(new THREE.ConeGeometry(0.012, 0.024, 10), material, capacity);
  beads.name = 'CurrentBeads';
  arrows.name = 'CurrentArrows';
  const glowMaterial = new THREE.LineBasicMaterial({
    color: ENERGY, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const glow = new THREE.LineSegments(new THREE.BufferGeometry(), glowMaterial);
  glow.name = 'CurrentGlow';
  for (const mesh of [beads, arrows]) {
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  }
  glow.frustumCulled = false;
  glow.visible = false;
  parent.add(beads, arrows, glow);

  const loops = new Map<string, Loop>();
  let glowDirty = true;

  const rebuildGlow = () => {
    glowDirty = false;
    const coords: number[] = [];
    for (const loop of loops.values()) {
      if (!loop.visible || loop.level === 0) continue;
      for (const { a, b, length } of loop.pieces) if (length > 0) coords.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
    glow.geometry.dispose();
    glow.geometry = new THREE.BufferGeometry();
    glow.geometry.setAttribute('position', new THREE.Float32BufferAttribute(coords, 3));
    glow.visible = coords.length > 0;
  };

  const point = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3(1, 1, 1);
  const matrix = new THREE.Matrix4();

  /** Position and tangent at arc length s along the loop. */
  const sample = (loop: Loop, s: number) => {
    let piece = loop.pieces[0]!;
    for (const candidate of loop.pieces) {
      if (candidate.length === 0) continue;
      piece = candidate;
      if (s < candidate.start + candidate.length) break;
    }
    const t = piece.length > 0 ? Math.min(1, Math.max(0, (s - piece.start) / piece.length)) : 0;
    point.lerpVectors(piece.a, piece.b, t);
    direction.subVectors(piece.b, piece.a).normalize();
  };

  const layout = () => {
    let bead = 0;
    let arrow = 0;
    for (const loop of loops.values()) {
      if (!loop.visible || loop.total <= 0) continue;
      const markers = Math.floor(loop.total / loop.spacing + 1e-6);
      for (let i = 0; i < markers; i += 1) {
        const s = (((loop.offset + i * loop.spacing) % loop.total) + loop.total) % loop.total;
        sample(loop, s);
        const isArrow = i % loop.arrowsEvery === loop.arrowsEvery - 1;
        if (isArrow ? arrow >= capacity : bead >= capacity) continue;
        quaternion.setFromUnitVectors(UP, direction);
        matrix.compose(point, isArrow ? quaternion : quaternion.identity(), scale);
        if (isArrow) arrows.setMatrixAt(arrow++, matrix);
        else beads.setMatrixAt(bead++, matrix);
      }
    }
    beads.count = bead;
    arrows.count = arrow;
    beads.instanceMatrix.needsUpdate = true;
    arrows.instanceMatrix.needsUpdate = true;
  };

  const loopOf = (id: string) => {
    const loop = loops.get(id);
    if (!loop) throw new Error(`current flow: unknown loop ${id}`);
    return loop;
  };

  return {
    drawObjects: [beads, arrows, glow],
    setLoop(id, segments, loopOptions) {
      const pieces: Piece[] = [];
      let total = 0;
      for (const segment of segments) {
        for (let i = 1; i < segment.length; i += 1) {
          const a = segment[i - 1]!.clone();
          const b = segment[i]!.clone();
          const length = a.distanceTo(b);
          pieces.push({ a, b, start: total, length });
          total += length;
        }
      }
      if (pieces.length === 0) throw new Error(`current flow: loop ${id} has no path`);
      const previous = loops.get(id);
      loops.set(id, {
        pieces, total,
        spacing: loopOptions?.spacing ?? DEFAULT_SPACING,
        arrowsEvery: Math.max(1, loopOptions?.arrowsEvery ?? DEFAULT_ARROWS_EVERY),
        level: previous?.level ?? 0,
        visible: previous?.visible ?? true,
        offset: 0,
        speed: previous?.speed ?? 0,
        easeFrom: previous?.easeFrom ?? 0,
        easeT: previous?.easeT ?? EASE_SECONDS,
      });
      glowDirty = true;
    },
    setLevel(id, level) {
      const loop = loopOf(id);
      if (loop.level === level) return;
      loop.level = level;
      loop.easeFrom = loop.speed;
      loop.easeT = 0;
      glowDirty = true;
    },
    setVisible(id, visible) {
      const loop = loopOf(id);
      if (loop.visible === visible) return;
      loop.visible = visible;
      glowDirty = true;
    },
    update(rawDt) {
      const dt = Math.min(MAX_DT, Math.max(0, rawDt));
      for (const loop of loops.values()) {
        loop.easeT = Math.min(EASE_SECONDS, loop.easeT + dt);
        const target = SPEED_BY_LEVEL[loop.level];
        loop.speed = loop.easeFrom + (target - loop.easeFrom) * smooth(loop.easeT / EASE_SECONDS);
        if (!options.reducedMotion && loop.total > 0) loop.offset = (loop.offset + loop.speed * dt) % loop.total;
      }
      if (glowDirty) rebuildGlow();
      layout();
    },
    dispose() {
      parent.remove(beads, arrows, glow);
      beads.geometry.dispose();
      arrows.geometry.dispose();
      glow.geometry.dispose();
      material.dispose();
      glowMaterial.dispose();
      beads.dispose();
      arrows.dispose();
      loops.clear();
    },
  };
}
