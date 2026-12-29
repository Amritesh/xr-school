import { describe, expect, it } from 'vitest';
import { BALL, BUS, closeLook, EYE, HALF, HIDDEN, LOOK, LOOKS, seenRoad, spot, spotFor, wayOut } from '../../apps/web/lib/light-stops/bendMap';
import { fatAt, FOCAL, IMAGE, OBJECT, SIZE, thinAt, throughLens } from '../../apps/web/lib/light-stops/lensCard';
import { swapHit } from '../../apps/web/lib/light-stops/swapCard';
import type { Flat } from '../../apps/web/lib/light-stops/whyCard';

const area = (points: readonly Flat[]) => Math.abs(points.reduce((sum, [x, y], i) => { const [a, b] = points[(i + 1) % points.length]!; return sum + x * b - a * y; }, 0)) / 2;

describe('the map of the bend', () => {
  it('bounces every drawn ray at equal angles', () => {
    for (const mirror of ['flat', 'curved'] as const) for (const place of LOOKS[mirror]) {
      const hit = spotFor(mirror, place);
      expect(hit, `${mirror} ${place}`).not.toBeNull();
      const s = Array.from({ length: 4001 }, (_, i) => i / 2000 - 1).reduce((best, t) => (Math.hypot(spot(mirror, t).hit[0] - hit![0], spot(mirror, t).hit[1] - hit![1]) < Math.hypot(spot(mirror, best).hit[0] - hit![0], spot(mirror, best).hit[1] - hit![1]) ? t : best), -1);
      const { normal } = spot(mirror, s);
      const angle = ([x, y]: Flat) => Math.acos(((x - hit![0]) * normal[0] + (y - hit![1]) * normal[1]) / Math.hypot(x - hit![0], y - hit![1]));
      expect(angle(place)).toBeCloseTo(angle(EYE), 2);
    }
  });
  it('shows a plain bulge, and much more road in it, with the bus in both', () => {
    expect(BALL - Math.sqrt(BALL ** 2 - HALF ** 2), 'depth of the bulge').toBeGreaterThan(HALF * 0.4);
    expect(area(seenRoad('curved'))).toBeGreaterThan(area(seenRoad('flat')) * 1.7);
    for (const [x, y] of [...seenRoad('flat'), ...seenRoad('curved')]) {
      expect(x).toBeGreaterThanOrEqual(HIDDEN[0] - 1e-9); expect(x).toBeLessThanOrEqual(HIDDEN[2] + 1e-9);
      expect(y).toBeGreaterThanOrEqual(HIDDEN[1] - 1e-9); expect(y).toBeLessThanOrEqual(HIDDEN[3] + 1e-9);
    }
    expect(spotFor('flat', BUS)).not.toBeNull();
    expect(wayOut('flat', 0).way[0]).toBeGreaterThan(0);
    // The straight look at the bus is through the rock.
    expect(EYE[1] + ((BUS[1] - EYE[1]) * (0.1 - EYE[0])) / (BUS[0] - EYE[0])).toBeLessThan(HIDDEN[1]);
  });
});

describe('the close look at the mirror', () => {
  const facing = (mirror: 'flat' | 'curved') => LOOK.spots.map(s => { const { normal } = closeLook(mirror, s); return (Math.atan2(normal[1], normal[0]) * 180) / Math.PI; });
  it('faces one way when flat, and fans out when it bulges', () => {
    expect(Math.max(...facing('flat')) - Math.min(...facing('flat'))).toBeCloseTo(0, 6);
    expect(Math.max(...facing('curved')) - Math.min(...facing('curved'))).toBeGreaterThan(45);
  });
  it('bounces each ray at equal angles, inside the ring', () => {
    for (const mirror of ['flat', 'curved'] as const) for (const s of LOOK.spots) {
      const { hit, normal, ray } = closeLook(mirror, s);
      const angle = ([x, y]: Flat) => Math.acos(((x - hit[0]) * normal[0] + (y - hit[1]) * normal[1]) / Math.hypot(x - hit[0], y - hit[1]));
      expect(angle(ray[0])).toBeCloseTo(angle(ray[2]), 5);
      for (const end of ray) expect(Math.hypot(end[0] - LOOK.at[0], end[1] - LOOK.at[1])).toBeLessThan(LOOK.ring);
      expect(Math.hypot(ray[0][0] - hit[0], ray[0][1] - hit[1])).toBeGreaterThan(0.05);
    }
  });
});

describe('the lens card', () => {
  it('bends each ray at both faces, the same way both times', () => {
    for (const [from, height, focal, half] of [[[OBJECT, 0.09], 0.075, FOCAL, fatAt], [[OBJECT, -0.085], -0.075, FOCAL, fatAt], [[-0.5, 0.09], 0.09, -0.3, thinAt]] as const) {
      const points = throughLens(from, height, focal, 0.36, half);
      const slopes = [0, 1, 2].map(i => (points[i + 1]![1] - points[i]![1]) / (points[i + 1]![0] - points[i]![0]));
      const bends = [slopes[1]! - slopes[0]!, slopes[2]! - slopes[1]!];
      expect(Math.sign(bends[0]!)).toBe(-Math.sign(height * focal));
      expect(Math.sign(bends[1]!)).toBe(Math.sign(bends[0]!));
    }
  });
  it('turns the picture over, at its true size and place', () => {
    const [top, bottom] = [throughLens([OBJECT, 0.09], 0.075, FOCAL, IMAGE, fatAt)[3]!, throughLens([OBJECT, -0.085], -0.075, FOCAL, IMAGE, fatAt)[3]!];
    expect(top[1]).toBeCloseTo(-0.09 * SIZE, 6);
    expect(bottom[1]).toBeCloseTo(0.085 * SIZE, 6);
    expect(fatAt(0)).toBeGreaterThan(fatAt(0.15) * 3);
    expect(thinAt(0.15)).toBeGreaterThan(thinAt(0) * 3);
  });
});

it('keeps red on the left and blue on the right in the mirror, at equal angles', () => {
  const [red, blue] = [swapHit(-0.36), swapHit(0.36)];
  expect(red[0]).toBeLessThan(0);
  expect(blue[0]).toBeCloseTo(-red[0]);
  expect(Math.abs((-0.36 - red[0]) / (red[1] + 0.17))).toBeCloseTo(Math.abs(red[0] / (red[1] - 0.03)), 6);
});
