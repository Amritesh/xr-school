/**
 * Where a mirror or a lens puts the image of a thing. For a thin mirror or lens this is one matrix, so a copy of the
 * thing drawn with it, inside the glass only, is a true live image for each eye and costs only the copy.
 */
import type { Vec3 } from './rays';

export interface Optic {
  readonly kind: 'mirror' | 'lens';
  readonly centre: Vec3;
  /** Unit vector towards the thing being seen: out of a mirror's face, or out of the far side of a lens. */
  readonly towards: Vec3;
  /** One over the focal length, in metres. Flat: 0. Gathers light (curves in, or thick in the middle): more than 0. */
  readonly power: number;
}

/** More than 0: the image is upright. Less than 0: the thing is beyond the focus, so its image is upside down. */
export const imageScale = (power: number, distance: number) => 1 / (1 - power * distance);

/**
 * Sixteen numbers, row by row. `distance` is how far away the middle of the thing is, to know which side of the focus
 * it is on; a thing must not lie across the focus itself.
 */
export function imageMatrix({ kind, centre, towards: n, power }: Optic, distance: number): number[] {
  const flip = kind === 'mirror' ? 2 : 0;
  const sign = 1 - power * distance < 0 ? -1 : 1;
  const [cx, cy, cz] = centre;
  const along = n[0] * cx + n[1] * cy + n[2] * cz;
  // p -> centre + A(p - centre) / w, with w = 1 - power * n.(p - centre).
  const last = [-power * n[0], -power * n[1], -power * n[2], 1 + power * along];
  const rows = [0, 1, 2].map(i => {
    const row = [0, 1, 2].map(j => (i === j ? 1 : 0) - flip * n[i]! * n[j]!);
    const shift = -(row[0]! * cx + row[1]! * cy + row[2]! * cz);
    return [...row, shift].map((value, j) => value + centre[i]! * last[j]!);
  });
  return [...rows.flat(), ...last].map(value => value * sign);
}

export function imageOf(optic: Optic, thing: Vec3): Vec3 {
  const distance = [0, 1, 2].reduce((sum, i) => sum + (thing[i]! - optic.centre[i]!) * optic.towards[i]!, 0);
  const m = imageMatrix(optic, distance);
  const at = (row: number) => m[row * 4]! * thing[0] + m[row * 4 + 1]! * thing[1] + m[row * 4 + 2]! * thing[2] + m[row * 4 + 3]!;
  return [at(0) / at(3), at(1) / at(3), at(2) / at(3)];
}
