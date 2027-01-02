/**
 * Why a thing floats or sinks, and how it moves: its weight against the weight of the same size of water. Pure sums, so the scene cannot show anything else
 * than what the lesson says.
 */
import { TANK } from './floatPlaces';

/** How heavy each thing is compared with the same size of water. Water is 1. For the two bowls it is the thing with the air it holds. */
export const FOR_ITS_SIZE = {
  marigold: 0.3, nail: 7.8, wood: 0.6, iron: 7.8, bowl: 0.4, fullBowl: 7.8, melon: 0.95, bangle: 2.5, pencil: 0.7, brick: 1.6, clayBall: 1.8, clayBoat: 0.75, key: 7.8, log: 0.6,
} as const;
export type Stuff = keyof typeof FOR_ITS_SIZE;
export const floats = (stuff: Stuff) => FOR_ITS_SIZE[stuff] < 1;

export interface Body {
  y: number;
  speed: number;
  /** Where it comes to rest: on the water, or on the sand. */
  readonly rest: number;
  readonly stuff: Stuff;
  /** Has it touched the water yet? */
  wet: boolean;
  /** Seconds since then. */
  since: number;
}
const G = 9.8;
/** Slower than in real life, so that a child can follow it, but never waiting. */
const SLOW = 0.55;
/** `low`: how far its lowest point is under its middle. */
export const body = (stuff: Stuff, y: number, rest: number): Body => ({ stuff, y, rest, speed: 0, wet: false, since: 0 });

/** Moves it on. Says what happened in this moment: it met the water, or the sand. */
export function move(one: Body, dt: number, low = 0.05): 'splash' | 'landed' | null {
  let news: 'splash' | 'landed' | null = null;
  const ratio = FOR_ITS_SIZE[one.stuff];
  // Small steps keep a spring calm on a slow device.
  const steps = Math.max(1, Math.ceil(dt / 0.008));
  const h = dt / steps;
  for (let i = 0; i < steps; i += 1) {
    const inWater = one.y - low < TANK.surface;
    if (inWater && !one.wet) { one.wet = true; news = 'splash'; one.speed *= ratio < 1 ? 0.45 : 0.6; }
    if (one.wet) one.since += h;
    if (!inWater) one.speed -= G * SLOW * h;
    else if (ratio < 1) {
      // The deeper it goes, the more the water pushes, until push and weight are the same.
      one.speed += ((one.rest - one.y) * 46 - one.speed * 4.6) * h;
    } else {
      // The push is there too, but the weight is more.
      const down = G * SLOW * (1 - 1 / ratio);
      one.speed += (-down - one.speed * (down / (0.34 + 0.16 * (1 - 1 / ratio)))) * h;
    }
    one.y += one.speed * h;
    if (ratio >= 1 && one.y <= one.rest) { if (one.speed < -0.05) news = 'landed'; one.y = one.rest; one.speed = one.speed < -0.12 ? -one.speed * 0.18 : 0; }
  }
  return news;
}
/** It lies still, or only rocks a little. */
export const calmed = (one: Body) => one.wet && Math.abs(one.y - one.rest) < 0.006 && Math.abs(one.speed) < 0.03;
