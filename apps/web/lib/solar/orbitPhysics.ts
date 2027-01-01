/**
 * Newton's gravity round one heavy Sun, in the flat of the orbits. The Sun's pull is 1, Earth starts 1.5 away, and the Sun is .4 in radius.
 * Nothing here is staged: whether Earth falls in, goes round or leaves comes out of the sums.
 */
export const START = 1.5;
export const SUN_EDGE = 0.4;
/** Metres in the scene for one unit. */
export const UNIT = 225;
/** Earth is gone when it is this far away, in units. */
export const AWAY = 4.4;
/** The three pushes, as shares of the speed that makes a round orbit. Below .65 Earth meets the Sun; above 1.41 it never comes back. */
export const PUSHES = { slow: 0.55, medium: 1, fast: 1.6 } as const;
export type Push = keyof typeof PUSHES;
/** Seconds for one trip round at the right speed. */
export const LAP = 9;
const RATE = (Math.PI * 2 * START ** 1.5) / LAP;
const STEP = 1 / 240;

export interface Flight {
  /** To the right and away from the child, in units. */
  x: number; y: number; vx: number; vy: number;
  gravity: boolean;
  /** Turned round the Sun since the push, in radians. */
  turned: number;
  /** `in`: it met the Sun. `away`: it has left. */
  end: 'in' | 'away' | null;
}
/** Earth at the right of the Sun, pushed straight across the line to it. */
export const launch = (share: number, gravity = true): Flight => ({ x: START, y: 0, vx: 0, vy: share / Math.sqrt(START), gravity, turned: 0, end: null });
/** Less than 0 when it can never get away. */
export const energy = ({ x, y, vx, vy }: Flight) => (vx * vx + vy * vy) / 2 - 1 / Math.hypot(x, y);

/** Moves Earth on by some seconds. */
export function fly(now: Flight, seconds: number): void {
  for (let left = seconds * RATE; left > 1e-9 && !now.end; left -= STEP) {
    const dt = Math.min(left, STEP);
    const pull = (x: number, y: number) => (now.gravity ? -1 / Math.hypot(x, y) ** 3 : 0);
    const before = Math.atan2(now.y, now.x);
    let k = pull(now.x, now.y);
    now.vx += (k * now.x * dt) / 2; now.vy += (k * now.y * dt) / 2;
    now.x += now.vx * dt; now.y += now.vy * dt;
    k = pull(now.x, now.y);
    now.vx += (k * now.x * dt) / 2; now.vy += (k * now.y * dt) / 2;
    const turn = Math.atan2(now.y, now.x) - before;
    now.turned += turn > Math.PI ? turn - Math.PI * 2 : turn < -Math.PI ? turn + Math.PI * 2 : turn;
    const far = Math.hypot(now.x, now.y);
    if (far <= SUN_EDGE) now.end = 'in';
    else if (far > AWAY) now.end = 'away';
  }
}
