import { describe, expect, it } from 'vitest';
import { imageOf, type Optic } from '../../apps/web/lib/optics/images';
import type { Vec3 } from '../../apps/web/lib/optics/rays';

const close = (a: Vec3, b: Vec3) => a.forEach((value, i) => expect(value).toBeCloseTo(b[i]!, 6));
const optic = (kind: Optic['kind'], power: number, centre: Vec3 = [0, 0, 0]): Optic => ({ kind, centre, towards: [0, 0, 1], power });

describe('images in mirrors and lenses', () => {
  it('puts a flat mirror image as far behind as the thing is in front, the same size', () => {
    close(imageOf(optic('mirror', 0), [0.3, 0.5, 2]), [0.3, 0.5, -2]);
    close(imageOf(optic('mirror', 0, [1, 1, 1]), [1.3, 1.5, 3]), [1.3, 1.5, -1]);
  });
  it('shows a small upright image in a mirror that bulges out', () => {
    // f = 1 m, thing 3 m away: 1/d' = -1 - 1/3, so 0.75 m behind and a quarter of the size.
    close(imageOf(optic('mirror', -1), [0, 1, 3]), [0, 0.25, -0.75]);
  });
  it('gathers far light at the focus of a mirror that curves in, upside down', () => {
    const [, up, z] = imageOf(optic('mirror', 1 / 0.62), [0, 100, 1e6]);
    expect(z).toBeCloseTo(0.62, 4);
    expect(up).toBeLessThan(0);
  });
  it('enlarges a near thing and turns a far thing over in a thick lens', () => {
    // f = 0.1 m. At 5 cm: twice the size, upright, on the same side. At 1 m: upside down, on the other side.
    close(imageOf(optic('lens', 10), [0, 0.01, 0.05]), [0, 0.02, 0.1]);
    const [, up, z] = imageOf(optic('lens', 10), [0, 1, 1]);
    expect(up).toBeCloseTo(-1 / 9, 6);
    expect(z).toBeCloseTo(-1 / 9, 6);
  });
  it('always shrinks and never turns over in a lens thin in the middle', () => {
    for (const far of [0.02, 0.3, 5]) {
      const [, up] = imageOf(optic('lens', -8), [0, 1, far]);
      expect(up).toBeGreaterThan(0);
      expect(up).toBeLessThan(1);
    }
  });
});
