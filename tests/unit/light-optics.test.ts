import { describe, expect, it } from 'vitest';
import {
  beside, BUS_FRONT, DISH_CENTRE, DISH_FOCAL, DISH_RADIUS, dropIndex, FLAG, FLOWER, FOCUS, PIXI_EYE, ROAD_MIRROR, SCOOTER_MIRROR, SHAFT, sprayShowsColour, SPOTS,
  SUN, SUNLIGHT, WORD,
} from '../../apps/web/lib/lightPlaces';
import {
  angleBetween, bounce, bouncePoint, dishBounce, dropPath, mirrorBetween, mirrorNormal, mirrorYawFor, missDistance, normalise, reflect, refract, turnAbout, type Vec3,
} from '../../apps/web/lib/optics/rays';

const degrees = (angle: number) => (angle * 180) / Math.PI;
const from = (a: Vec3, b: Vec3): Vec3 => [b[0] - a[0], b[1] - a[1], b[2] - a[2]];

describe('light rays', () => {
  it('bounces at equal angles wherever the float is', () => {
    for (let t = 0.1; t < 0.95; t += 0.1) {
      const result = bounce(FLAG, PIXI_EYE, t);
      expect(result.angleOut).toBeCloseTo(result.angleIn, 9);
      expect(result.hit[1]).toBe(0);
    }
    expect(bounce(FLAG, PIXI_EYE, bouncePoint(FLAG, PIXI_EYE)).miss).toBeCloseTo(0, 9);
  });

  it('bends towards the upright line going into water, and back again coming out', () => {
    const slanting = normalise([1, -1, 0]);
    const inside = refract(slanting, [0, 1, 0], 1 / 1.33)!;
    expect(Math.sin(angleBetween(inside, [0, -1, 0]))).toBeCloseTo(Math.SQRT1_2 / 1.33, 9);
    expect(angleBetween(refract(inside, [0, 1, 0], 1.33)!, slanting)).toBeCloseTo(0, 6);
    expect(refract(normalise([1, -0.2, 0]), [0, 1, 0], 1.33)).toBeNull();
  });

  it('refuses numbers that cannot be light', () => {
    expect(() => bounce(FLAG, PIXI_EYE, Number.NaN)).toThrow(RangeError);
    expect(() => bounce(FLAG, PIXI_EYE, 1)).toThrow(RangeError);
    expect(() => bounce([0, 0, 0], PIXI_EYE, 0.5)).toThrow(RangeError);
    expect(() => reflect([0, Infinity, 0], [0, 1, 0])).toThrow(RangeError);
    expect(() => reflect([0, 1, 0], [0, 0, 0])).toThrow(RangeError);
    expect(() => dropPath([1, 0, 0], 1.2, 1.33)).toThrow(RangeError);
  });
});

describe('light at the hill lake', () => {
  it('goes from the sun to the hand mirror to the flower when the mirror faces halfway between', () => {
    const way = reflect(SUNLIGHT, mirrorBetween(SUN, from(SHAFT, FLOWER)));
    expect(missDistance(SHAFT, way, FLOWER)).toBeCloseTo(0, 9);
  });

  it('shows the bus and the backwards word from any height', () => {
    for (const height of [1, 1.15, 1.55, 1.75]) {
      const roadside = beside('bend', [0, height, 0]);
      const seen = reflect(from(roadside, ROAD_MIRROR), mirrorNormal(mirrorYawFor(roadside, ROAD_MIRROR, BUS_FRONT), 0));
      expect(degrees(angleBetween([seen[0], 0, seen[2]], [BUS_FRONT[0] - ROAD_MIRROR[0], 0, BUS_FRONT[2] - ROAD_MIRROR[2]])), 'turned to the bus, near enough for it to be in the glass').toBeLessThan(2);
      const seat = beside('ambulance', [0, height, 0]);
      const word = reflect(from(seat, SCOOTER_MIRROR), mirrorBetween(from(SCOOTER_MIRROR, seat), from(SCOOTER_MIRROR, WORD)));
      expect(missDistance(SCOOTER_MIRROR, word, WORD)).toBeCloseTo(0, 9);
    }
  });

  it('meets at the focus only when the dish faces the sun', () => {
    const across = normalise([-SUN[2], 0, SUN[0]]);
    const worst = (tilt: number) => Math.max(...[-0.88, -0.3, 0.3, 0.88].map(v => {
      const { hit, out } = dishBounce({ centre: DISH_CENTRE, axis: turnAbout(SUN, across, (tilt * Math.PI) / 180), focal: DISH_FOCAL }, across, 0, v * DISH_RADIUS, SUN);
      return missDistance(hit, out, FOCUS);
    }));
    expect(worst(0)).toBeLessThan(1e-9);
    for (const tilt of [-20, -8, 8, 40]) expect(worst(tilt), `${tilt}`).toBeGreaterThan(0.03);
  });

  it('gives no colours when the sun is at the side, and a bow when it is behind', () => {
    const coloured = ({ facing }: { facing: number }) => {
      let count = 0;
      for (let side = -30; side <= 30; side += 0.5) for (let up = -5; up <= 35; up += 0.5) {
        const turn = ((facing + side) * Math.PI) / 180;
        if (sprayShowsColour([Math.sin(turn), Math.tan((up * Math.PI) / 180), -Math.cos(turn)])) count += 1;
      }
      return count;
    };
    expect(coloured(SPOTS.side)).toBe(0);
    expect(coloured(SPOTS.rainbow)).toBeGreaterThan(50);
  });

  it('sends red out of a drop at a wider angle than violet, near the real 42 degrees', () => {
    const [violet, green, red] = [0, 3, 6].map(colour => degrees(dropPath([1, 0, 0], 0.86, dropIndex(colour)).bow));
    expect(red).toBeGreaterThan(green!);
    expect(green).toBeGreaterThan(violet!);
    expect(red).toBeCloseTo(42.4, 0);
  });
});
