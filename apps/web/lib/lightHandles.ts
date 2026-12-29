import type * as THREE from 'three';
import type { Vec3 } from './optics/rays';

/** The wheel leans back towards the child like a steering wheel, so a hand at any height can aim at it. */
export const WHEEL_TILT = (45 * Math.PI) / 180;

/** Angle round the leaning wheel, turning the same way as its own rotation.y, or null when too far off to mean anything. */
export function wheelAngleAt({ x, y, z }: { x: number; y: number; z: number }, centre: Vec3): number | null {
  const across = x - centre[0];
  const down = (z - centre[2]) * Math.cos(WHEEL_TILT) - (y - centre[1]) * Math.sin(WHEEL_TILT);
  const reach = Math.hypot(across, down);
  return reach < 0.03 || reach > 1.5 ? null : Math.atan2(across, down);
}

/**
 * The same for pointing from afar: which way the pointer is off the wheel's middle, as the one pointing sees it. The
 * wheel's own flat face is no use for this, since a small child points almost along it.
 */
export function wheelAngleFromRay({ origin, direction }: THREE.Ray, centre: Vec3): number | null {
  const to = [centre[0] - origin.x, centre[1] - origin.y, centre[2] - origin.z] as const;
  const [far, level] = [Math.hypot(...to), Math.hypot(to[0], to[2])];
  const ahead = (direction.x * to[0] + direction.y * to[1] + direction.z * to[2]) / far;
  if (level < 0.01 || ahead < 0.3) return null;
  const right = (-direction.x * to[2] + direction.z * to[0]) / level;
  const up = (direction.y * level * level - to[1] * (direction.x * to[0] + direction.z * to[2])) / (level * far);
  return Math.hypot(right, up) * far < 0.03 * ahead ? null : Math.atan2(right, -up);
}

/** The shorter way round between two angles. */
export function turnBetween(from: number, to: number): number {
  const turn = (to - from) % (Math.PI * 2);
  if (turn > Math.PI) return turn - Math.PI * 2;
  return turn < -Math.PI ? turn + Math.PI * 2 : turn;
}
