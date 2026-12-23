/**
 * Light on a flat board, seen from above: pure and deterministic, so the picture and the lesson always agree.
 * Points are metres across (x) and up (y) the board from its middle.
 */
export type P2 = readonly [number, number];

export const add = (a: P2, b: P2, k = 1): P2 => [a[0] + b[0] * k, a[1] + b[1] * k];
export const sub = (a: P2, b: P2): P2 => [a[0] - b[0], a[1] - b[1]];
export const dot = (a: P2, b: P2) => a[0] * b[0] + a[1] * b[1];
export const cross = (a: P2, b: P2) => a[0] * b[1] - a[1] * b[0];
export const length = (a: P2) => Math.hypot(a[0], a[1]);
export const unit = (a: P2): P2 => {
  const l = length(a);
  if (!Number.isFinite(l) || l < 1e-9) throw new RangeError('Light needs a real direction.');
  return [a[0] / l, a[1] / l];
};
/** The direction `degrees` round from pointing right, anticlockwise. */
export const heading = (degrees: number): P2 => [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)];
export const turned = (a: P2, degrees: number): P2 => {
  const [c, s] = heading(degrees);
  return [a[0] * c - a[1] * s, a[0] * s + a[1] * c];
};
export const angleBetween = (a: P2, b: P2) => (Math.acos(Math.min(1, Math.max(-1, dot(unit(a), unit(b))))) * 180) / Math.PI;

/** What light meets: it stops there, bounces off, or bends into and out of glass. */
export type Kind = 'stop' | 'mirror' | 'glass';
export interface Line { readonly id: string; readonly kind: Kind; readonly a: P2; readonly b: P2 }
/** Part of a circle: everything on it within `half` of the direction `towards` from its centre. */
export interface Arc { readonly id: string; readonly kind: Kind; readonly centre: P2; readonly radius: number; readonly towards: P2; readonly half: number }
export type Surface = Line | Arc;

interface Hit { readonly at: P2; readonly distance: number; readonly normal: P2; readonly surface: Surface }
const NEAR = 1e-6;

function meet(from: P2, way: P2, surface: Surface): Hit | null {
  if ('a' in surface) {
    const along = sub(surface.b, surface.a);
    const across = cross(way, along);
    if (Math.abs(across) < 1e-12) return null;
    const to = sub(surface.a, from);
    const distance = cross(to, along) / across;
    const share = cross(to, way) / across;
    if (distance < NEAR || share < 0 || share > 1) return null;
    return { at: add(from, way, distance), distance, normal: unit([-along[1], along[0]]), surface };
  }
  const { centre, radius, towards, half } = surface;
  const to = sub(from, centre);
  const b = dot(to, way);
  const inside = b * b - (dot(to, to) - radius * radius);
  if (inside < 0) return null;
  for (const distance of [-b - Math.sqrt(inside), -b + Math.sqrt(inside)]) {
    if (distance < NEAR) continue;
    const at = add(from, way, distance);
    const out = sub(at, centre);
    if (dot(out, towards) >= Math.cos(half) * radius - 1e-9) return { at, distance, normal: unit(out), surface };
  }
  return null;
}

export const reflect = (way: P2, normal: P2): P2 => add(way, normal, -2 * dot(way, normal));

/** Snell's law. Light that cannot get out of the glass bounces back inside it. */
export function refract(way: P2, normal: P2, ratio: number): { way: P2; out: boolean } {
  const n: P2 = dot(way, normal) > 0 ? [-normal[0], -normal[1]] : normal;
  const cosine = -dot(way, n);
  const rest = 1 - ratio * ratio * (1 - cosine * cosine);
  if (rest < 0) return { way: reflect(way, n), out: false };
  return { way: unit(add([way[0] * ratio, way[1] * ratio], n, ratio * cosine - Math.sqrt(rest))), out: true };
}

export interface Path {
  readonly points: readonly P2[];
  /** What stopped it, or null when it left the board. */
  readonly end: string | null;
  /** Everything it met on the way, in order. */
  readonly met: readonly string[];
}

/** The board's own edge, where light leaves the picture. */
export const EDGE: P2 = [0.77, 0.235];
const FRAME: readonly Line[] = ([[[-1, -1], [1, -1]], [[1, -1], [1, 1]], [[1, 1], [-1, 1]], [[-1, 1], [-1, -1]]] as const).map(([a, b]) => ({
  id: 'edge', kind: 'stop', a: [a[0] * EDGE[0], a[1] * EDGE[1]], b: [b[0] * EDGE[0], b[1] * EDGE[1]],
}));

/** Follows one ray until something stops it or it leaves the board. `index` is how strongly the glass bends light. */
export function trace(from: P2, direction: P2, surfaces: readonly Surface[], index = 1.5, frame: readonly Line[] = FRAME): Path {
  if (![...from, ...direction, index].every(Number.isFinite)) throw new RangeError('Light needs finite numbers.');
  let at = from;
  let way = unit(direction);
  let inside = false;
  const points: P2[] = [from];
  const met: string[] = [];
  for (let step = 0; step < 14; step += 1) {
    let hit: Hit | null = null;
    for (const surface of [...surfaces, ...frame]) {
      const next = meet(at, way, surface);
      if (next && (!hit || next.distance < hit.distance)) hit = next;
    }
    if (!hit) break;
    points.push(hit.at);
    if (hit.surface.id === 'edge') return { points, end: null, met };
    met.push(hit.surface.id);
    if (hit.surface.kind === 'stop') return { points, end: hit.surface.id, met };
    if (hit.surface.kind === 'mirror') way = reflect(way, hit.normal);
    else {
      const bent = refract(way, hit.normal, inside ? index : 1 / index);
      way = bent.way;
      if (bent.out) inside = !inside;
    }
    at = add(hit.at, way, 1e-5);
  }
  return { points, end: null, met };
}

/** The way a path is going when it finishes. */
export const lastWay = ({ points }: Path): P2 => unit(sub(points[points.length - 1]!, points[points.length - 2]!));

/** Where two lines cross, or null if they run side by side. */
export function crossing(a: P2, along: P2, b: P2, beside: P2): P2 | null {
  const across = cross(along, beside);
  if (Math.abs(across) < 1e-6) return null;
  return add(a, along, cross(sub(b, a), beside) / across);
}

/**
 * A mirror whose middle is at `middle` and faces `facing`. `bend` is one over its radius: more than 0 curves in,
 * less than 0 bulges out, 0 is flat. `reach` is how far it goes either side of its middle.
 */
export function bentMirror(id: string, middle: P2, facing: P2, bend: number, reach: number): Surface {
  const n = unit(facing);
  if (Math.abs(bend) < 0.05) return { id, kind: 'mirror', a: add(middle, [-n[1], n[0]], reach), b: add(middle, [-n[1], n[0]], -reach) };
  const radius = Math.abs(1 / bend);
  const side = Math.sign(bend);
  return { id, kind: 'mirror', centre: add(middle, n, 1 / bend), radius, towards: [-n[0] * side, -n[1] * side], half: Math.asin(Math.min(1, reach / radius)) };
}

/** A lens at `middle` with light going right: `bend` more than 0 is thick in the middle, less than 0 is thin there. */
export function lens(id: string, middle: P2, bend: number, reach: number): { readonly surfaces: readonly Surface[]; readonly half: number } {
  const radius = Math.abs(bend) < 0.05 ? Infinity : Math.abs(1 / bend);
  const sag = radius === Infinity ? 0 : radius - Math.sqrt(radius * radius - reach * reach);
  const half = bend > 0 ? 0.004 + sag : 0.006;
  const face = (side: 1 | -1): Surface => {
    const apex: P2 = add(middle, [side * half, 0]);
    if (radius === Infinity) return { id, kind: 'glass', a: add(apex, [0, reach]), b: add(apex, [0, -reach]) };
    // Thick in the middle: each face bulges away from the glass. Thin: each face curves into it.
    const outwards = bend > 0 ? side : -side;
    return { id, kind: 'glass', centre: add(apex, [-outwards * radius, 0]), radius, towards: [outwards, 0], half: Math.asin(reach / radius) };
  };
  return { surfaces: [face(-1), face(1)], half };
}

/** Points along a surface, for drawing it. */
export function outline(surface: Surface, pieces = 20): P2[] {
  if ('a' in surface) return [surface.a, surface.b];
  const middle = Math.atan2(surface.towards[1], surface.towards[0]);
  return Array.from({ length: pieces + 1 }, (_, i) => {
    const angle = middle + surface.half * ((2 * i) / pieces - 1);
    return add(surface.centre, [Math.cos(angle), Math.sin(angle)], surface.radius);
  });
}

/** A place in the room, in metres: across, up, towards. */
export type Vec3 = readonly [number, number, number];

/** The place a share (0 to 1) of the way along a path, by distance. */
export function along(points: readonly P2[], share: number): P2 {
  const lengths = points.slice(1).map((point, i) => length(sub(point, points[i]!)));
  let left = Math.min(1, Math.max(0, share)) * lengths.reduce((sum, l) => sum + l, 0);
  for (const [i, l] of lengths.entries()) {
    if (left <= l && l > 0) return add(points[i]!, sub(points[i + 1]!, points[i]!), left / l);
    left -= l;
  }
  return points[points.length - 1]!;
}

/** How far a point is from the line a ray finishes on. */
export const missBy = (path: Path, point: P2): number => {
  const from = path.points[path.points.length - 2]!;
  return Math.abs(cross(lastWay(path), sub(point, from)));
};

/**
 * Every picture of `point` in two mirrors that meet at the hinge `at`, with `opening` degrees between them and the
 * real thing in front, towards the child. Each picture is made by bouncing in one mirror, then the other, in turn.
 */
export function hingedPictures(point: P2, at: P2, opening: number): P2[] {
  const half = opening / 2;
  const from = sub(point, at);
  const r = length(from);
  const start = (Math.atan2(from[0], -from[1]) * 180) / Math.PI; // degrees from straight towards the child
  const wrap = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180;
  const angles: number[] = [];
  for (const first of [1, -1]) {
    let [angle, side] = [start, first];
    for (let bounce = 0; bounce < 12; bounce += 1) {
      // A mirror only makes a picture of what is in front of it.
      const before = wrap(angle - side * half);
      if (side > 0 ? before > 1e-6 : before < -1e-6) break;
      angle = 2 * side * half - angle;
      const seen = wrap(angle);
      if (!angles.some(other => Math.abs(wrap(other - seen)) < 0.5)) angles.push(seen);
      side = -side;
    }
  }
  return angles.map(a => add(at, [Math.sin((a * Math.PI) / 180) * r, -Math.cos((a * Math.PI) / 180) * r]));
}
