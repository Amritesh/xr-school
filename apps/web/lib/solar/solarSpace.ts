/**
 * Where everything stands in the giant solar system. Metres, y up (north), the Sun at the middle. Pure numbers, so the picture and the lesson never disagree.
 * Sizes and distances are squeezed, and the lesson says so; their order, the tilts and the directions of spin are the real ones.
 */
import type { Spot } from '../lightPlaces';
import type { Vec3 } from '../optics/rays';

export const PLANETS = ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'] as const;
export type PlanetId = (typeof PLANETS)[number];
export const WORLDS = ['sun', ...PLANETS] as const;
export type WorldId = (typeof WORLDS)[number];
export interface Planet {
  readonly name: string;
  /** Radius when the child visits it, and when the whole system is on show, where small ones would be lost. */
  readonly size: number; readonly shown: number;
  readonly far: number;
  /** Degrees anticlockwise from the right, seen from the north. */
  readonly angle: number;
  /** Degrees the axis leans. */
  readonly tilt: number;
  /** Seconds for one spin here, less than 0 for backwards. Only the order is right: Jupiter is quickest and Venus slowest. */
  readonly spin: number;
  /** Earth days for one trip round the Sun. */
  readonly year: number;
}
export const SUN = { name: 'Sun', size: 90 } as const;
export const SPACE: Readonly<Record<PlanetId, Planet>> = {
  mercury: { name: 'Mercury', size: 5, shown: 17, far: 170, angle: 215, tilt: 0, spin: 420, year: 88 },
  venus: { name: 'Venus', size: 11, shown: 27, far: 245, angle: 290, tilt: 3, spin: -600, year: 224.7 },
  earth: { name: 'Earth', size: 12, shown: 30, far: 337.5, angle: 0, tilt: 23.4, spin: 90, year: 365.25 },
  mars: { name: 'Mars', size: 7, shown: 22, far: 415, angle: 40, tilt: 25.2, spin: 95, year: 687 },
  jupiter: { name: 'Jupiter', size: 40, shown: 74, far: 580, angle: 318, tilt: 3.1, spin: 60, year: 4331 },
  saturn: { name: 'Saturn', size: 34, shown: 58, far: 740, angle: 212, tilt: 26.7, spin: 64, year: 10747 },
  uranus: { name: 'Uranus', size: 21, shown: 42, far: 880, angle: 135, tilt: 97.8, spin: -76, year: 30589 },
  neptune: { name: 'Neptune', size: 20, shown: 42, far: 1000, angle: 52, tilt: 28.3, spin: 74, year: 59800 },
};
/** Rocks between Mars and Jupiter. */
export const BELT = { from: 470, to: 505 } as const;
/** The bright rings of Saturn, in radii of Saturn. */
export const RINGS = { from: 1.24, to: 2.27 } as const;

const radians = (degrees: number) => (degrees * Math.PI) / 180;
/** A place on the flat of the orbits: anticlockwise from the right, seen from the north. */
export const onOrbit = (far: number, degrees: number, up = 0): Vec3 => [far * Math.cos(radians(degrees)), up, -far * Math.sin(radians(degrees))];
export const placeOf = (id: WorldId): Vec3 => (id === 'sun' ? [0, 0, 0] : onOrbit(SPACE[id].far, SPACE[id].angle));
export const sizeOf = (id: WorldId): number => (id === 'sun' ? SUN.size : SPACE[id].size);

// ---------------------------------------------------------------------------------------------- where the child stands
/** Eyes above the floor of the glass deck. */
const EYE = 1.5;
/** A deck at `from`, with the child's eyes there, looking over at `to`. A flat screen looks straight at it. */
function spot(from: Vec3, to: Vec3, wide = 50, back = 0): Spot {
  const [dx, dy, dz] = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  return { floor: [from[0], from[1] - EYE, from[2]], facing: (Math.atan2(dx, -dz) * 180) / Math.PI, screen: { from: [0, EYE, 0], to: [0, EYE + dy, Math.hypot(dx, dz)], wide, back } };
}
/** In front of a planet: `aside` degrees round from where the Sun shines, so that its day and its night are both seen. */
function visit(id: PlanetId, radii: number, aside: number, high = 0.1, wide = 50): Spot {
  const [x, y, z] = placeOf(id);
  const far = sizeOf(id) * radii;
  const towards = radians(SPACE[id].angle + 180 + aside);
  return spot([x + far * Math.cos(towards) * Math.cos(high), y + far * Math.sin(high), z - far * Math.sin(towards) * Math.cos(high)], [x, y, z], wide, far * 0.9);
}
export const SPOTS = {
  opening: spot([-620, 150, 1010], [0, 20, 0], 50, 500),
  all: spot([60, 560, 1260], [0, -60, 0], 52, 700),
  sun: spot(onOrbit(232, 252, 24), [0, 0, 0], 52, 90),
  mercury: visit('mercury', 3, 48), venus: visit('venus', 2.9, 46), earth: visit('earth', 2.9, 52, 0.16), mars: visit('mars', 2.9, -46),
  jupiter: visit('jupiter', 2.75, 44, -0.16), saturn: visit('saturn', 4.5, 40, 0.3), uranus: visit('uranus', 3.5, 46, 0.14), neptune: visit('neptune', 2.9, -42),
  /** Over the Sun and the whole of Earth's orbit. */
  orbit: spot([0, 300, 720], [0, -10, 0], 52, 500),
  /** Nearer to Earth, for its spin. */
  spin: visit('earth', 3.1, 62, 0.2),
} as const satisfies Record<string, Spot>;
export type SpotId = keyof typeof SPOTS;
/** Rotation about y that turns the default view (towards -z) to this spot's view. */
export const spotYaw = ({ facing }: Spot) => -radians(facing);
/** A place by the child: metres to the right, up from the floor, and ahead. */
export function beside(id: SpotId, [right, up, ahead]: Vec3): Vec3 {
  const { floor, facing } = SPOTS[id];
  const [s, c] = [Math.sin(radians(facing)), Math.cos(radians(facing))];
  return [floor[0] + right * c + ahead * s, floor[1] + up, floor[2] + right * s - ahead * c];
}
/** Which world is looked at from a place; null where it is the whole system. */
export const worldAt = (id: SpotId): WorldId | null => (id === 'spin' ? 'earth' : (WORLDS as readonly string[]).includes(id) ? (id as WorldId) : null);
