/** What the child looks at or handles on a screen, for each place. No panel may cover it. World metres. */
import type { Vec3 } from '../optics/rays';
import { BALANCE, LOG, TABLE, TANK, type SpotId } from './floatPlaces';

const sheet = (x0: number, x1: number, y0: number, y1: number, z: number): Vec3[] => [[x0, y0, z], [x1, y0, z], [x0, y1, z], [x1, y1, z]];
export function focusOf(spot: SpotId): readonly Vec3[] {
  const front = TANK.z + TANK.deep / 2;
  switch (spot) {
    case 'tank': return sheet(TANK.x - 0.64, TANK.x + 0.64, TABLE + 0.02, TANK.surface + 0.13, front);
    // The tank, and everything that waits beside it.
    case 'table': return [...sheet(TANK.x - 0.62, TANK.x + 0.62, TABLE + 0.02, TANK.rim + 0.14, front), [1.36, TABLE + 0.06, -1.7], [1.3, TABLE, -1.3], [0.8, TABLE, -1.28]];
    case 'pond': return [[LOG.x - 1.2, -0.3, LOG.z], [LOG.x + 1.2, -0.3, LOG.z], [LOG.x, 0, LOG.z], [LOG.x, -0.5, LOG.z]];
    case 'balance': return [[BALANCE.x - 0.5, TABLE + 0.2, BALANCE.z], [BALANCE.x + 0.5, TABLE + 0.2, BALANCE.z], [BALANCE.x - 0.38, TABLE + 0.84, BALANCE.z], [BALANCE.x + 0.38, TABLE + 0.84, BALANCE.z], [BALANCE.x - 0.44, TABLE, BALANCE.z + 0.27], [BALANCE.x + 0.44, TABLE, BALANCE.z + 0.27]];
    default: return [];
  }
}
/** What the child may turn the view about, and how near and far they may go, in metres. */
export function reachOf(spot: SpotId): { readonly about: Vec3; readonly near: number; readonly far: number } {
  if (spot === 'opening') return { about: [TANK.x, 0.9, TANK.z - 1], near: 1, far: 6 };
  if (spot === 'pond') return { about: [LOG.x, -0.2, LOG.z], near: 1.6, far: 9 };
  return spot === 'balance' ? { about: [BALANCE.x, 1.18, BALANCE.z], near: 0.6, far: 4.2 } : { about: [TANK.x + (spot === 'table' ? 0.3 : 0), 1.02, TANK.z], near: 0.5, far: 4.2 };
}
/** Keeps the camera above the water and the ground, and out of the tables. */
export function keepOut(at: { x: number; y: number; z: number }): void {
  const least = at.z < -5 ? -0.1 : 0.35;
  if (at.y < least) at.y = least;
  const table = (x: number, z: number, wide: number) => { if (Math.abs(at.x - x) < wide / 2 + 0.15 && Math.abs(at.z - z) < 0.55 && at.y < TABLE + 0.16) at.y = TABLE + 0.16; };
  table(0.18, TANK.z, 2.9);
  table(BALANCE.x, BALANCE.z, 1.5);
  // Never inside the tank.
  if (Math.abs(at.x - TANK.x) < TANK.wide / 2 + 0.06 && Math.abs(at.z - TANK.z) < TANK.deep / 2 + 0.06 && at.y < TANK.rim + 0.06) at.y = TANK.rim + 0.06;
}
