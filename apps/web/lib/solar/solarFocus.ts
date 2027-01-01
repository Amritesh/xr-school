/** What the child looks at on a screen, for each place. No panel may cover it. World metres. */
import type { Vec3 } from '../optics/rays';
import { onOrbit, PLANETS, placeOf, RINGS, SPACE, SPOTS, sizeOf, worldAt, type SpotId } from './solarSpace';

const middle = (id: SpotId): Vec3 => { const world = worldAt(id); return world ? placeOf(world) : [0, 0, 0]; };
/** Round a ball as it is seen from a place: `wide` radii to each side. */
export function outlineOf(id: SpotId, wide = 1.16): readonly Vec3[] {
  const world = worldAt(id)!;
  const [x, y, z] = middle(id);
  const r = sizeOf(world);
  const turn = (SPOTS[id].facing * Math.PI) / 180;
  const [rx, rz] = [Math.cos(turn) * r * wide, Math.sin(turn) * r * wide];
  return [[x - rx, y, z - rz], [x + rx, y, z + rz], [x, y - r * 1.2, z], [x, y + r * 1.34, z]];
}
export function focusOf(id: SpotId): readonly Vec3[] {
  if (id === 'opening') return [];
  if (id === 'all') return [...PLANETS.flatMap((planet): Vec3[] => { const [x, y, z] = placeOf(planet); const wide = SPACE[planet].shown * (planet === 'saturn' ? RINGS.to : 1.1); return [[x - wide, y, z], [x + wide, y, z]]; }), ...[20, 160, 200, 340].map(angle => onOrbit(SPACE.saturn.far, angle))];
  if (id === 'orbit') return [0, 45, 90, 135, 180, 225, 270, 315].map(angle => onOrbit(SPACE.earth.far + 42, angle));
  return outlineOf(id, id === 'saturn' ? RINGS.to : 1.16);
}
/** What the child may turn the view about, and how near and far they may go, in metres. */
export function reachOf(id: SpotId): { readonly about: Vec3; readonly near: number; readonly far: number } {
  const world = worldAt(id);
  if (!world) return { about: [0, 0, 0], near: 130, far: 2600 };
  const size = sizeOf(world);
  return { about: middle(id), near: size * 1.22, far: Math.max(size * 9, 160) };
}
/** Keeps the camera outside every world: pushes a place out of whatever it is in. */
export function keepOut(at: { x: number; y: number; z: number }): void {
  for (const id of ['sun', ...PLANETS] as const) {
    const [x, y, z] = placeOf(id);
    const [dx, dy, dz] = [at.x - x, at.y - y, at.z - z];
    const [far, least] = [Math.hypot(dx, dy, dz), sizeOf(id) * 1.2];
    if (far >= least) continue;
    const out = far < 0.01 ? null : least / far;
    if (out === null) at.y = y + least; else { at.x = x + dx * out; at.y = y + dy * out; at.z = z + dz * out; }
  }
}
