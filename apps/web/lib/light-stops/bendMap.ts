import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clipToBox, createWhyCard, flatPoint, type Flat } from './whyCard';

/** The bend from above: up the road from the child, round the rock, and away to the right where the bus waits. */
export const EYE: Flat = [-0.34, -0.29];
const MIRROR: Flat = [-0.47, 0.345];
export const BUS: Flat = [0.2, 0.17];
const unit = ([x, y]: Flat): Flat => [x / Math.hypot(x, y), y / Math.hypot(x, y)];
const towards = ([x, y]: Flat) => unit([x - MIRROR[0], y - MIRROR[1]]);
/** The way the mirror faces: halfway between the child and the bus. */
const FRONT: Flat = unit([towards(EYE)[0] + towards(BUS)[0], towards(EYE)[1] + towards(BUS)[1]]);
const ALONG: Flat = [-FRONT[1], FRONT[0]];
export const HALF = 0.036;
/** The ball the bulging mirror is cut from, small enough for the bulge to be plain to see. */
export const BALL = 0.045;
/** The hidden road: left, low, right, high. */
export const HIDDEN = [-0.275, 0.105, 0.57, 0.235] as const;
type Mirror = 'flat' | 'curved';

/** A spot on the mirror, from one end (-1) to the other (1), and the way it faces. */
export function spot(mirror: Mirror, s: number): { hit: Flat; normal: Flat } {
  const across = s * HALF;
  const turn = mirror === 'flat' ? 0 : Math.asin(across / BALL);
  const rise = mirror === 'flat' ? 0 : BALL * Math.cos(turn) - Math.sqrt(BALL ** 2 - HALF ** 2);
  return {
    hit: [MIRROR[0] + ALONG[0] * across + FRONT[0] * rise, MIRROR[1] + ALONG[1] * across + FRONT[1] * rise],
    normal: [FRONT[0] * Math.cos(turn) + ALONG[0] * Math.sin(turn), FRONT[1] * Math.cos(turn) + ALONG[1] * Math.sin(turn)],
  };
}
/** The way out for the eye's line of sight, which is the way in for the light. */
export function wayOut(mirror: Mirror, s: number): { hit: Flat; way: Flat } {
  const { hit, normal } = spot(mirror, s);
  const to: Flat = [hit[0] - EYE[0], hit[1] - EYE[1]];
  const k = 2 * (to[0] * normal[0] + to[1] * normal[1]);
  const way: Flat = [to[0] - k * normal[0], to[1] - k * normal[1]];
  const long = Math.hypot(...way);
  return { hit, way: [way[0] / long, way[1] / long] };
}
/** The part of the hidden road whose light the mirror sends to the eye. */
export function seenRoad(mirror: Mirror): Flat[] {
  const [left, low, right, high] = HIDDEN;
  const corners: Flat[] = [[left, low], [right, low], [right, high], [left, high]];
  // The bulging mirror looks so far round that all of the road is in it.
  if (corners.every(corner => spotFor(mirror, corner))) return corners;
  const [a, b] = [wayOut(mirror, -1), wayOut(mirror, 1)];
  const far = ({ hit, way }: typeof a): Flat => [hit[0] + way[0] * 3, hit[1] + way[1] * 3];
  return clipToBox([a.hit, far(a), far(b), b.hit], HIDDEN);
}
/** The one spot on the mirror that joins a place on the road to the eye, or null when there is none. */
export function spotFor(mirror: Mirror, place: Flat): Flat | null {
  const miss = (s: number) => { const { hit, way } = wayOut(mirror, s); return way[0] * (place[1] - hit[1]) - way[1] * (place[0] - hit[0]); };
  let [low, high] = [-1, 1];
  if (Math.sign(miss(low)) === Math.sign(miss(high))) return null;
  const sign = Math.sign(miss(low));
  for (let i = 0; i < 40; i += 1) { const middle = (low + high) / 2; if (Math.sign(miss(middle)) === sign) low = middle; else high = middle; }
  return wayOut(mirror, low).hit;
}
export const LOOKS: Record<Mirror, readonly Flat[]> = { flat: [[0.03, 0.19], BUS], curved: [[-0.2, 0.17], BUS, [0.52, 0.17]] };

/** The close look: the same mirror, turned the same way, drawn larger in a ring. */
export const LOOK = { at: [0.4, -0.185] as Flat, ring: 0.205, larger: 4.2, spots: [-0.5, 0, 0.5] } as const;
/** One spot of the close look: where it is, the way it faces, and one ray in and out, cut off at the ring. */
export function closeLook(mirror: Mirror, s: number): { hit: Flat; normal: Flat; ray: readonly [Flat, Flat, Flat] } {
  const { hit: small, normal } = spot(mirror, s);
  const place = (axis: 0 | 1) => LOOK.at[axis] - FRONT[axis] * 0.12 + (small[axis] - MIRROR[axis]) * LOOK.larger;
  const hit: Flat = [place(0), place(1)];
  const toEye = unit([EYE[0] - small[0], EYE[1] - small[1]]);
  const until = (way: Flat): Flat => {
    const from: Flat = [hit[0] - LOOK.at[0], hit[1] - LOOK.at[1]];
    const along = from[0] * way[0] + from[1] * way[1];
    const far = Math.min(0.2, -along + Math.sqrt(Math.max(0, along ** 2 - from[0] ** 2 - from[1] ** 2 + (LOOK.ring - 0.012) ** 2)));
    return [hit[0] + way[0] * far, hit[1] + way[1] * far];
  };
  return { hit, normal, ray: [until(wayOut(mirror, s).way), hit, until(toEye)] };
}

export function createBendMap() {
  const card = createWhyCard(1.24, 0.84);
  const { add, polygon } = card;
  const ROAD = 0x4a4f63;
  card.bake([
    ...card.ground,
    add(polygon([[-0.405, -0.42], [-0.275, -0.42], [-0.275, 0.105], [0.62, 0.105], [0.62, 0.235], [-0.405, 0.235]]), ROAD, 41),
    // The rock fills the inside of the bend, so nobody can look straight across it.
    add(polygon([[-0.25, 0.08], [-0.262, -0.02], [-0.24, -0.16], [-0.17, -0.27], [-0.06, -0.31], [0.06, -0.3], [0.15, -0.22], [0.2, -0.08], [0.2, 0.06], [0.1, 0.085], [0, 0.08]]), 0x9a9aa8, 41),
    add(polygon([[-0.19, 0.03], [-0.2, -0.1], [-0.12, -0.19], [0.02, -0.12], [0.0, 0.01]]), 0xb9b9c6, 42),
    add(polygon([[0.05, 0.03], [0.04, -0.12], [0.11, -0.18], [0.17, -0.08], [0.15, 0.03]]), 0xb9b9c6, 42),
  ], 41);
  const dashes = add(mergeGeometries([
    ...Array.from({ length: 5 }, (_, i) => new THREE.PlaneGeometry(0.009, 0.05).translate(-0.34, -0.2 + i * 0.09 - 0.17 + 0.17, 0)),
    ...Array.from({ length: 7 }, (_, i) => new THREE.PlaneGeometry(0.055, 0.009).translate(-0.2 + i * 0.115, 0.17, 0)),
  ])!, 0xffffff, 43);
  const yellow = { flat: add(polygon(seenRoad('flat')), 0xffc300, 42), curved: add(polygon(seenRoad('curved')), 0xffc300, 42) };
  const bus = card.group();
  card.bake([
    add(new THREE.PlaneGeometry(0.17, 0.072), 0x160a33, 49, bus), add(new THREE.PlaneGeometry(0.158, 0.06), 0xf07a1c, 50, bus),
    add(new THREE.PlaneGeometry(0.018, 0.048).translate(-0.062, 0, 0), 0xbfe9ff, 51, bus),
  ], 50, bus);
  bus.position.set(BUS[0] + 0.079, BUS[1], 0);
  const eye = card.eye(1.1);
  eye.position.set(...EYE, 0);
  eye.rotation.z = Math.PI / 2 + 0.14;
  const shape = (mirror: Mirror) => {
    const front = Array.from({ length: 25 }, (_, i) => spot(mirror, i / 12 - 1).hit);
    const back = ([1, -1] as const).map((s): Flat => [MIRROR[0] + ALONG[0] * HALF * s - FRONT[0] * 0.02, MIRROR[1] + ALONG[1] * HALF * s - FRONT[1] * 0.02]);
    return polygon([...front, ...back]);
  };
  const glass = { flat: add(shape('flat'), 0xbfe9ff, 48), curved: add(shape('curved'), 0xff8a3a, 48) };
  // The same white ring round the small mirror and round the close look.
  card.bake([
    dashes, add(new THREE.RingGeometry(0.056, 0.063, 40).translate(MIRROR[0], MIRROR[1], 0), 0xffffff, 47),
    add(new THREE.CircleGeometry(LOOK.ring + 0.009, 56).translate(LOOK.at[0], LOOK.at[1], 0), 0xffffff, 43), add(new THREE.CircleGeometry(LOOK.ring, 56).translate(LOOK.at[0], LOOK.at[1], 0), 0x20366e, 44),
  ], 45);
  const near = (mirror: Mirror) => {
    const own = card.group();
    const front = Array.from({ length: 25 }, (_, i) => closeLook(mirror, i / 12 - 1).hit);
    const depth = mirror === 'flat' ? 0.03 : 0.028;
    const back = front.map(([x, y]): Flat => [x - FRONT[0] * depth, y - FRONT[1] * depth]).reverse();
    add(polygon([...front, ...back]), mirror === 'flat' ? 0xbfe9ff : 0xff8a3a, 48, own);
    // Dotted: the way each spot faces.
    add(mergeGeometries(LOOK.spots.flatMap(s => {
      const { hit, normal } = closeLook(mirror, s);
      return Array.from({ length: 6 }, (_, i) => new THREE.PlaneGeometry(0.018, 0.008).rotateZ(Math.atan2(normal[1], normal[0]))
        .translate(hit[0] + normal[0] * (0.022 + i * 0.03), hit[1] + normal[1] * (0.022 + i * 0.03), 0));
    }))!, 0x7df0ff, 51, own);
    return own;
  };
  const big = { flat: near('flat'), curved: near('curved') };
  const rays = card.rays(14, 0.0055, 0.14);
  return {
    object: card.object,
    show(mirror: Mirror, time: number, still: boolean) {
      for (const id of ['flat', 'curved'] as const) yellow[id].visible = glass[id].visible = big[id].visible = id === mirror;
      rays.setPaths([
        ...LOOKS[mirror].flatMap(place => { const hit = spotFor(mirror, place); return hit ? [{ points: [place, hit, EYE].map(flatPoint) }] : []; }),
        ...LOOK.spots.map(s => ({ points: closeLook(mirror, s).ray.map(flatPoint), width: 0.55 })),
      ]);
      rays.update(time, still);
    },
    dispose() { rays.dispose(); card.dispose(); },
  };
}
