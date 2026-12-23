import type * as THREE from 'three';
import type { Vec3 } from './optics/bench';

/** A straight run in the room that a hand or pointer drags along. Its ends stand for the ends of a setting. */
export interface Track { readonly from: Vec3; readonly to: Vec3 }
/** How far along the track (0 to 1, and beyond either end) a pointing ray comes closest, or null if it cannot tell. */
export function alongTrackFromRay({ origin, direction }: THREE.Ray, { from, to }: Track): number | null {
  const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]] as const;
  const w = [from[0] - origin.x, from[1] - origin.y, from[2] - origin.z] as const;
  const dd = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
  const dr = d[0] * direction.x + d[1] * direction.y + d[2] * direction.z;
  const below = dd - dr * dr;
  if (below < dd * 0.01) return null; // looking straight along the track
  const wd = w[0] * d[0] + w[1] * d[1] + w[2] * d[2];
  const wr = w[0] * direction.x + w[1] * direction.y + w[2] * direction.z;
  const along = (dr * wr - wd) / below;
  return wr + along * dr > 0 ? along : null; // null when that place is behind the hand
}

/** The same for a hand holding the handle itself. */
export function alongTrackAt({ x, y, z }: { x: number; y: number; z: number }, { from, to }: Track): number {
  const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]] as const;
  return ((x - from[0]) * d[0] + (y - from[1]) * d[1] + (z - from[2]) * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2);
}

