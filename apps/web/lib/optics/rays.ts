/**
 * Where light goes, with nothing drawn: pure and deterministic, so the picture and the lesson rules always agree.
 * World axes are three.js ones: y is up, and still water lies at y = 0.
 */
export type Vec3 = readonly [number, number, number];

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function finite(...values: (Vec3 | number)[]) {
  for (const value of values.flat()) {
    if (!Number.isFinite(value)) throw new RangeError('Light needs finite numbers.');
  }
}

export function normalise(a: Vec3): Vec3 {
  finite(a);
  const length = Math.hypot(...a);
  if (length < 1e-9) throw new RangeError('A direction cannot have no length.');
  return scale(a, 1 / length);
}

/** The mirror law. `direction` travels towards the surface; the answer travels away from it. */
export function reflect(direction: Vec3, normal: Vec3): Vec3 {
  finite(direction);
  const n = normalise(normal);
  return sub(direction, scale(n, 2 * dot(direction, n)));
}

export interface Bounce {
  /** Where the light meets the water. */
  hit: Vec3;
  /** Where the bounced light is when it is level with the eye along the ground. */
  end: Vec3;
  /** Height of the bounced light above (+) or below (-) the eye there. */
  miss: number;
  /** Angles from the upright line at the water, in radians. */
  angleIn: number;
  angleOut: number;
}

/** Light from `source` meets still water at share `t` (0 to 1) of the way along the ground to `eye`. */
export function bounce(source: Vec3, eye: Vec3, t: number): Bounce {
  finite(source, eye, t);
  if (t <= 0 || t >= 1) throw new RangeError('The bounce point must lie between the source and the eye.');
  if (source[1] <= 0 || eye[1] <= 0) throw new RangeError('The source and the eye must be above the water.');
  const hit: Vec3 = [source[0] + (eye[0] - source[0]) * t, 0, source[2] + (eye[2] - source[2]) * t];
  const incoming = sub(hit, source);
  const out = reflect(incoming, [0, 1, 0]);
  const end = add(hit, scale(out, (1 - t) / t));
  const upright = (v: Vec3) => Math.atan2(Math.hypot(v[0], v[2]), Math.abs(v[1]));
  return { hit, end, miss: end[1] - eye[1], angleIn: upright(incoming), angleOut: upright(out) };
}

/** The one share where the bounced light reaches the eye. */
export function bouncePoint(source: Vec3, eye: Vec3): number {
  finite(source, eye);
  return source[1] / (source[1] + eye[1]);
}

export interface ConvexCap {
  /** Radius of the sphere the mirror is cut from, in metres. */
  curvature: number;
  /** Radius of the mirror's rim. */
  radius: number;
  /** Fixed downward tilt, in radians. */
  tilt: number;
}

/** The way a mirror faces: yaw 0 faces +z. */
export function mirrorNormal(yaw: number, tilt: number): Vec3 {
  finite(yaw, tilt);
  return [Math.sin(yaw) * Math.cos(tilt), -Math.sin(tilt), Math.cos(yaw) * Math.cos(tilt)];
}

/** The direction halfway between the eye and the target, which is where a mirror must face to join them. */
function halfway(eye: Vec3, mirror: Vec3, target: Vec3): Vec3 {
  return normalise(add(normalise(sub(eye, mirror)), normalise(sub(target, mirror))));
}

/** Can this eye see the target in a mirror that bulges out? Leaves a rim, so the target is clearly inside. */
export function convexShows(eye: Vec3, mirror: Vec3, yaw: number, target: Vec3, cap: ConvexCap): boolean {
  const cosine = dot(mirrorNormal(yaw, cap.tilt), halfway(eye, mirror, target));
  return Math.acos(Math.min(1, Math.max(-1, cosine))) <= Math.asin(cap.radius / cap.curvature) * 0.8;
}

/** The yaw that puts the target in the middle of the mirror for this eye. */
export function mirrorYawFor(eye: Vec3, mirror: Vec3, target: Vec3): number {
  const n = halfway(eye, mirror, target);
  return Math.atan2(n[0], n[2]);
}

/** The downward tilt that puts the target at the middle height of the mirror for this eye. */
export function mirrorTiltFor(eye: Vec3, mirror: Vec3, target: Vec3): number {
  return Math.asin(-halfway(eye, mirror, target)[1]);
}

/** Turns `v` by `angle` radians round `axis` (right-hand rule). */
export function turnAbout(v: Vec3, axis: Vec3, angle: number): Vec3 {
  finite(v, angle);
  const k = normalise(axis);
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const cross: Vec3 = [k[1] * v[2] - k[2] * v[1], k[2] * v[0] - k[0] * v[2], k[0] * v[1] - k[1] * v[0]];
  const along = dot(k, v) * (1 - c);
  return [v[0] * c + cross[0] * s + k[0] * along, v[1] * c + cross[1] * s + k[1] * along, v[2] * c + cross[2] * s + k[2] * along];
}

/** Angle between two directions, in radians. */
export function angleBetween(a: Vec3, b: Vec3): number {
  return Math.acos(Math.min(1, Math.max(-1, dot(normalise(a), normalise(b)))));
}

/** The way a flat mirror must face to send light from `source` to `target`, where both are directions from the mirror. */
export function mirrorBetween(source: Vec3, target: Vec3): Vec3 {
  return normalise(add(normalise(source), normalise(target)));
}

/** The nearest that light starting at `from` and travelling along `direction` comes to `point`. */
export function missDistance(from: Vec3, direction: Vec3, point: Vec3): number {
  const d = normalise(direction);
  const to = sub(point, from);
  const nearest = sub(to, scale(d, Math.max(0, dot(to, d))));
  return Math.hypot(...nearest);
}

/** Snell's law. `ratio` is the index light leaves divided by the one it enters; null means it all reflects back. */
export function refract(direction: Vec3, normal: Vec3, ratio: number): Vec3 | null {
  const d = normalise(direction);
  let n = normalise(normal);
  if (dot(d, n) > 0) n = scale(n, -1);
  finite(ratio);
  const cosine = -dot(d, n);
  const rest = 1 - ratio * ratio * (1 - cosine * cosine);
  if (rest < 0) return null;
  return normalise(add(scale(d, ratio), scale(n, ratio * cosine - Math.sqrt(rest))));
}

/** A dish shaped so that light along its axis meets at one point, `focal` metres above its middle. */
export interface Dish { centre: Vec3; axis: Vec3; focal: number }

/** Where sunlight meets the dish at (u, v) metres from its axis, and where it goes next. */
export function dishBounce(dish: Dish, across: Vec3, u: number, v: number, sun: Vec3): { hit: Vec3; out: Vec3 } {
  const z = normalise(dish.axis);
  const x = normalise(across);
  const y: Vec3 = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
  const place = (a: number, b: number, c: number) => add(add(scale(x, a), scale(y, b)), scale(z, c));
  const hit = add(dish.centre, place(u, v, (u * u + v * v) / (4 * dish.focal)));
  const out = reflect(scale(normalise(sun), -1), place(-u / (2 * dish.focal), -v / (2 * dish.focal), 1));
  return { hit, out };
}

/** One colour's way through a round drop of radius 1, in a flat picture: in, off the back, and out again. */
export function dropPath(direction: Vec3, offset: number, index: number): { points: Vec3[]; out: Vec3; bow: number } {
  finite(offset, index);
  if (Math.abs(offset) >= 1) throw new RangeError('This light misses the drop.');
  const d = normalise(direction);
  const side: Vec3 = [-d[1], d[0], 0];
  const first = sub(scale(side, offset), scale(d, Math.sqrt(1 - offset * offset)));
  const across = (from: Vec3, way: Vec3) => add(from, scale(way, -2 * dot(from, way)));
  const inside = refract(d, first, 1 / index)!;
  const back = across(first, inside);
  const returned = reflect(inside, back);
  const last = across(back, returned);
  const out = refract(returned, last, index)!;
  return { points: [first, back, last], out, bow: angleBetween(scale(d, -1), out) };
}
