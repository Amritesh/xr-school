import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { angleBetween, hingedPictures, reflect, refract, sub, trace, unit, type P2 } from '../../apps/web/lib/optics/bench';
import { shadowMatrix } from '../../apps/web/lib/light-lab/props';
import {
  alongPath, facing, goesTo, IN_LINE, intoEye, lawPath, missionLight, offSurface, picturesAt, prismSays, pupilRadius, throughPrism, MIRROR, offMirror, PAPER, pictureTall, pinholeRays, SHADOW, shadowCm, shadowEdges, shadowTimes, TARGETS, throughCards, throughSheet, TORCH_WAY, TOY_TALL, TREE_TALL,
} from '../../apps/web/lib/light-lab/setups';

describe('light on a bench', () => {
  it('goes straight, bounces at equal angles, bends by Snell\'s law, and refuses broken numbers', () => {
    const n = unit([1, 2]);
    const way = unit([1, -0.3]);
    expect(angleBetween(reflect(way, n), n)).toBeCloseTo(180 - angleBetween(way, n), 6);
    const { way: bent } = refract(unit([1, -1]), [0, 1], 1 / 1.5);
    expect(Math.sin(Math.atan2(bent[0], -bent[1]))).toBeCloseTo(Math.SQRT1_2 / 1.5, 9);
    expect(() => trace([0, 0], [0, 0], [])).toThrow(RangeError);
    expect(() => trace([Number.NaN, 0], [1, 0], [])).toThrow(RangeError);
    expect(hingedPictures([0.05, -0.1], [0, 0], 60)).toHaveLength(5);
  });

  it('gets through three cards only when every hole is in line', () => {
    expect(throughCards([0, 0, 0]).end).toBe('screen');
    for (const hole of [IN_LINE, -IN_LINE]) expect(throughCards([0, hole, 0]).end).toBe('screen');
    expect(throughCards([0.05, 0, 0]).end).toBe('card-1');
    expect(throughCards([0, -0.05, 0.08]).end).toBe('card-2');
    expect(throughCards([0, 0, 0.05]).end).toBe('card-3');
    for (const [, away] of throughCards([0, 0, 0]).points) expect(away).toBe(0);
  });

  it('goes through a clear sheet, spreads out of a frosted one, and stops at wood', () => {
    expect(throughSheet('clear')).toEqual(throughSheet(null));
    expect(throughSheet('wood')).toHaveLength(3);
    for (const { points } of throughSheet('wood')) expect(points.at(-1)![0]).toBeLessThan(0);
    const spread = throughSheet('frosted').filter(({ scattered }) => scattered);
    expect(spread).toHaveLength(12);
    expect(new Set(spread.slice(0, 4).map(({ points }) => points[1]![2].toFixed(3))).size).toBe(4);
  });

  it('makes a bigger shadow with a closer torch or a farther screen, always fitting the screen', () => {
    expect(shadowTimes(0.4, 0.4)).toBe(2);
    expect(shadowCm(SHADOW.near)).toBeGreaterThan(shadowCm(SHADOW.torch));
    expect(shadowCm(SHADOW.torch)).toBeGreaterThan(shadowCm(SHADOW.far));
    expect(shadowCm(SHADOW.torch, 0.5)).toBeGreaterThan(shadowCm(SHADOW.torch, 0.16));
    expect(TOY_TALL * shadowTimes(SHADOW.near, SHADOW.screen)).toBeLessThan(0.3);
  });

  it('casts the drawn shadow exactly where the light that misses the toy lands', () => {
    const matrix = shadowMatrix([-0.4, 0.16, 0], 0.4);
    for (const edge of shadowEdges(0.4, 0.4)) {
      const fallen = new THREE.Vector3(...edge[1]!).applyMatrix4(matrix);
      expect(fallen.distanceTo(new THREE.Vector3(...edge[2]!))).toBeLessThan(1e-6);
    }
    expect(new THREE.Vector3(0.05, 0.2, 0.03).applyMatrix4(matrix).x).toBeCloseTo(0.4, 9);
  });

  it('turns a pinhole picture upside down, and shrinks it as the tree moves away', () => {
    const [top, foot] = pinholeRays(0.48);
    for (const ray of [top!, foot!]) {
      const [a, hole, b] = ray;
      expect((hole![1] - a![1]) / (hole![0] - a![0])).toBeCloseTo((b![1] - hole![1]) / (b![0] - hole![0]), 9); // one straight line
    }
    expect(top![0]![1]).toBeGreaterThan(foot![0]![1]);
    expect(top![2]![1]).toBeLessThan(foot![2]![1]);
    expect(pictureTall(0.24)).toBeCloseTo((TREE_TALL * PAPER) / 0.24, 9);
    expect(pictureTall(0.3)).toBeGreaterThan(pictureTall(0.6));
    expect(pictureTall(0.3)).toBeLessThan(0.19); // it stays on the paper
  });

  it('bounces off the mirror at equal angles, turns twice as far as the mirror, and lights each target at its own turn only', () => {
    for (const turn of [-30, -12.5, 0, 10]) {
      const [, , end] = offMirror(turn, false).points as [P2, P2, P2];
      const out = unit(sub(end, MIRROR));
      expect(angleBetween(out, facing(turn))).toBeCloseTo(180 - angleBetween(TORCH_WAY, facing(turn)), 6);
    }
    const [a, b] = [0, -10].map(turn => unit(sub(offMirror(turn, false).points[2]!, MIRROR)));
    expect(angleBetween(a!, b!)).toBeCloseTo(20, 6);
    TARGETS.forEach(({ turn }, i) => {
      expect(offMirror(turn).end).toBe(`target-${i + 1}`);
      expect(offMirror(turn + 5).end).toBeNull();
      expect(offMirror(turn - 5).end).toBeNull();
    });
    expect(new Set([10, -5, -25].map(goesTo)).size).toBe(3);
  });

  it('finds any place along a path of light', () => {
    const path = [[0, 0, 0], [1, 0, 0], [1, 0, 3]] as const;
    expect(alongPath(path, 0)).toEqual([0, 0, 0]);
    expect(alongPath(path, 0.5)).toEqual([1, 0, 1]);
    expect(alongPath(path, 9)).toEqual([1, 0, 3]);
  });

  it('sends light out of the mirror at the angle it came in', () => {
    for (const angle of [10, 30, 45, 60, 70]) expect(lawPath(angle).out).toBe(angle);
  });

  it('keeps rays side by side off smooth things and scatters them off rough ones', () => {
    for (const [slab, scattered] of [['mirror', false], ['metal', false], ['card', true], ['rough', true]] as const) {
      expect(offSurface(slab).some(ray => ray.scattered), slab).toBe(scattered);
      for (const { points, scattered: spread } of offSurface(slab)) if (spread) expect(points.at(-1)![1], `${slab}: light never goes into the stand`).toBeGreaterThan(points.at(-2)![1]);
    }
  });

  it('shows more pictures as two mirrors close', () => {
    expect([120, 90, 72, 60].map(opening => picturesAt(opening).length)).toEqual([2, 3, 4, 5]);
  });

  it('spreads white light into seven colours in order, only when the prism is turned well', () => {
    const { colours } = throughPrism(0);
    expect(colours.map(({ id }) => id)).toEqual(['red', 'orange', 'yellow', 'green', 'blue', 'indigo', 'violet']);
    const heights = colours.map(({ points }) => points.at(-1)![1]);
    expect(heights).toEqual([...heights].sort((a, b) => b - a));
    expect([-25, 0, 30].map(prismSays)).toEqual(['Colours miss it', 'Seven colours', 'No colours']);
  });

  it('opens the pupil in the dark, and brings light together on the retina', () => {
    expect(pupilRadius(0)).toBeGreaterThan(pupilRadius(50));
    expect(pupilRadius(50)).toBeGreaterThan(pupilRadius(100));
    const ends = intoEye(50).map(points => points.at(-1)!);
    for (const end of ends) for (const other of ends) if (Math.sign(end[1]) === Math.sign(other[1])) expect(end[0]).toBeCloseTo(other[0], 1);
  });

  it('takes the mission light one thing further each time a part is set right', () => {
    const at = (hole: number, first: number, second: number, prism: number) => missionLight({ hole, first, second, prism }).end;
    expect([at(0.08, 12, -20, -20), at(0, 12, -20, -20), at(0, 0, 0, -20), at(0, 0, 0, 15)]).toEqual(['card', 'first', 'prism', 'screen']);
  });
});
