import * as THREE from 'three';
import type { RayPath } from '../optics/lightRays';
import { createWhyCard, flatPoint, type Flat } from './whyCard';

/** Half the drop's height, and half its width at the middle. */
const [TALL, FAT] = [0.16, 0.062];
const CURVE = (TALL ** 2 + FAT ** 2) / (2 * FAT);
/** Half the width of the drop at this height. */
export const fatAt = (y: number) => FAT - (CURVE - Math.sqrt(CURVE ** 2 - y ** 2));
const [RIM, WAIST] = [0.058, 0.012];
const HOLLOW = (TALL ** 2 + (RIM - WAIST) ** 2) / (2 * (RIM - WAIST));
export const thinAt = (y: number) => WAIST + (HOLLOW - Math.sqrt(HOLLOW ** 2 - y ** 2));

export const FOCAL = 0.194;
export const OBJECT = -0.42;
export const IMAGE = 1 / (1 / FOCAL + 1 / OBJECT);
export const SIZE = IMAGE / -OBJECT;

/** A ray through one point of the lens, bent a little at each face, that ends where a lens of this focus sends it. */
export function throughLens(from: Flat, height: number, focal: number, end: number, half: (y: number) => number): Flat[] {
  const slopeIn = (height - from[1]) / -from[0];
  const slopeOut = slopeIn - height / focal;
  const inside = (slopeIn + slopeOut) / 2;
  const [near, far] = [-half(height), half(height)];
  const first: Flat = [near, height + slopeIn * near];
  const second: Flat = [far, first[1] + inside * (far - near)];
  const finish: Flat = [end, height + slopeOut * end];
  return [from, first, second, finish];
}

export function createLensCard() {
  const card = createWhyCard(1.26, 0.74);
  const { add, polygon } = card;
  card.bake(card.ground, 40);
  const side = (half: (y: number) => number) => {
    const ys = Array.from({ length: 31 }, (_, i) => TALL * (i / 15 - 1) * 0.999);
    return polygon([...ys.map(y => [half(y), y]), ...ys.map(y => [-half(-y), -y])]);
  };
  const glass = { fat: add(side(fatAt), 0x4fb4e6, 41), thin: add(side(thinAt), 0x4fb4e6, 41) };
  const figure = (size: number) => {
    const small = card.group();
    // Pixi with the flag: top at 0.09, bottom at -0.085.
    card.bake([
      add(new THREE.PlaneGeometry(0.008, 0.12).translate(-0.03, 0.045, 0), 0xffffff, 42, small),
      add(polygon([[-0.026, 0.105], [0.05, 0.08], [-0.026, 0.055]]), 0xff2a2a, 43, small),
      add(new THREE.PlaneGeometry(0.006, 0.03).translate(0.014, 0.015, 0), 0xb07aff, 42, small),
      add(new THREE.CircleGeometry(0.01, 16).translate(0.014, 0.032, 0), 0xff5a7a, 43, small),
      add(new THREE.CircleGeometry(0.048, 30).translate(0, -0.039, 0), 0x9a5cff, 43, small),
      add(new THREE.CircleGeometry(0.036, 28).scale(1, 0.72, 1).translate(0, -0.039, 0), 0x160a33, 44, small),
      ...[-0.015, 0.015].map(x => add(new THREE.CircleGeometry(0.0085, 16).translate(x, -0.036, 0), 0xffc300, 45, small)),
    ], 43, small);
    small.scale.setScalar(size);
    return small;
  };
  const [real, image] = [figure(1), figure(SIZE)];
  real.position.x = OBJECT - 0.03;
  image.position.x = IMAGE + 0.03;
  image.rotation.z = Math.PI;
  const eye = card.eye(1.1);
  eye.rotation.z = Math.PI;
  eye.position.x = 0.555;
  const flashes = [0, 1].map(() => add(new THREE.RingGeometry(0.014, 0.021, 24), 0xffffff, 52));
  const focus = add(new THREE.CircleGeometry(0.013, 24), 0xffffff, 52);
  const rays = card.rays(12, 0.005, 0.13);
  const path = (from: Flat, height: number, focal: number, end: number, half: typeof fatAt, colour?: string, reach?: number): RayPath =>
    ({ points: throughLens(from, height, focal, end, half).map(flatPoint), colour, reach });
  return {
    object: card.object,
    show(beat: number, time: number, still: boolean) {
      glass.fat.visible = beat < 4;
      glass.thin.visible = beat >= 4;
      const looking = beat === 1 || beat === 2;
      real.visible = looking;
      image.visible = beat === 2;
      eye.visible = beat === 2;
      const one = path([OBJECT - 0.08, 0.02], 0.1, FOCAL, 0.46, fatAt);
      flashes.forEach((ring, i) => { ring.visible = beat === 0; ring.position.set(one.points[i + 1]![0], one.points[i + 1]![1], 0); ring.scale.setScalar(still ? 1 : 1 + 0.18 * Math.sin(time * 5 + i)); });
      focus.visible = beat === 3;
      focus.position.x = FOCAL;
      rays.setPaths(beat === 0 ? [one]
        : looking ? [path([OBJECT, 0.09], 0.075, FOCAL, IMAGE, fatAt, '#FF2A2A', beat === 1 ? 1 : 9), path([OBJECT, -0.085], -0.075, FOCAL, IMAGE, fatAt, '#3FA9FF', beat === 1 ? 1 : 9)]
          : [0.09, 0, -0.09].map(y => path([-0.5, y], y, beat === 3 ? FOCAL : -0.3, beat === 3 ? 0.42 : 0.5, beat === 3 ? fatAt : thinAt)));
      rays.update(time, still);
    },
    dispose() { rays.dispose(); card.dispose(); },
  };
}
