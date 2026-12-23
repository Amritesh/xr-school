import { add, heading, hingedPictures, reflect, sub, trace, turned, unit, type Line, type P2, type Path, type Vec3 } from '../optics/bench';
import { BEAM } from './stations';

/**
 * What light does in each experiment: pure and deterministic, and used by both the picture and the lesson's checks, so they
 * can never disagree. Places are an experiment's own metres: along the light, up, towards the child.
 */
const FAR = 2;
/** The room is wider than a bench, so light is followed until it is well off the desk. */
const DESK_EDGE: readonly Line[] = ([[[-FAR, -FAR], [FAR, -FAR]], [[FAR, -FAR], [FAR, FAR]], [[FAR, FAR], [-FAR, FAR]], [[-FAR, FAR], [-FAR, -FAR]]] as const)
  .map(([a, b]) => ({ id: 'edge', kind: 'stop', a, b }));
/** The tracer's flat places are seen from above, with up the page away from the child. */
const lifted = ([x, away]: P2): Vec3 => [x, BEAM, -away];
export const lift = ({ points }: Path): Vec3[] => points.map(lifted);

// ------------------------------------------------------------------ 1. a torch, three cards with holes and a screen
export const TRAVEL = { torch: -0.6, cards: [-0.3, 0, 0.3], screen: 0.56 } as const;
export const HOLE = 0.022;
/** How far out of line a hole may be with the light still well inside it. */
export const IN_LINE = 0.018;
export type Holes = readonly [number, number, number];
/** Each number is how far that card's hole is pushed away from the child, out of the light's line. */
export function throughCards(holes: Holes): Path {
  const cards = holes.flatMap((hole, i): Line[] => [-1, 1].map(side => ({
    id: `card-${i + 1}`, kind: 'stop', a: [TRAVEL.cards[i]!, hole + side * HOLE], b: [TRAVEL.cards[i]!, hole + side * 0.135],
  })));
  return trace([TRAVEL.torch, 0], [1, 0], [...cards, { id: 'screen', kind: 'stop', a: [TRAVEL.screen, -0.18], b: [TRAVEL.screen, 0.18] }], 1.5, DESK_EDGE);
}

// ------------------------------------------------------------------ 2. three sheets in front of a toy
export const SHEETS = { torch: -0.42, toy: 0.17, screen: 0.36 } as const;
export type Sheet = 'clear' | 'frosted' | 'wood';
/** What each sheet does to light, and so what the child sees behind it. */
export const SHEET_FACTS: Record<Sheet, { readonly toy: string; readonly light: string }> = {
  clear: { toy: 'Seen clearly', light: 'Goes through' }, frosted: { toy: 'Looks blurred', light: 'Spreads out' }, wood: { toy: 'Hidden', light: 'Is blocked' },
};
const SIDES = [-0.075, 0, 0.075] as const;
/** Three thin beams from the torch: into the sheet, and whatever comes out the other side. `scattered` beams are weaker. */
export function throughSheet(sheet: Sheet | null): { readonly points: readonly Vec3[]; readonly scattered: boolean }[] {
  return SIDES.flatMap(side => {
    const end = side === 0 ? SHEETS.toy - 0.012 : SHEETS.screen;
    const from: Vec3 = [SHEETS.torch, BEAM, side * 0.3];
    const at = (x: number): Vec3 => [x, BEAM, side * (0.3 + (0.7 * (x - SHEETS.torch)) / (SHEETS.screen - SHEETS.torch))];
    if (sheet === null || sheet === 'clear') return [{ points: [from, at(end)], scattered: false }];
    const face = at(-0.008);
    const into = { points: [from, face], scattered: false };
    if (sheet === 'wood') return [into];
    return [into, ...[-38, -13, 13, 38].map(turn => {
      const [x, z] = heading(turn);
      return { points: [face, [face[0] + x * 0.12, BEAM, face[2] + z * 0.12] as Vec3], scattered: true };
    })];
  });
}

// ------------------------------------------------------------------ 3. a toy's shadow
/** The toy stands at 0. It is this tall, with its middle level with the torch. */
export const TOY_TALL = 0.11;
export const SHADOW = { screen: 0.4, torch: 0.45, near: 0.26, far: 0.65 } as const;
/** Light spreads out in straight lines from the torch, so the shadow is bigger than the toy by this much. */
export const shadowTimes = (torchAway: number, screenAway: number) => (torchAway + screenAway) / torchAway;
export const shadowCm = (torchAway: number, screenAway: number = SHADOW.screen) => Math.round(TOY_TALL * shadowTimes(torchAway, screenAway) * 100);
/** The light that just misses the toy's top and its feet: the shadow's two edges. */
export function shadowEdges(torchAway: number, screenAway: number): Vec3[][] {
  const tall = (TOY_TALL / 2) * shadowTimes(torchAway, screenAway);
  return [1, -1].map(side => [[-torchAway, BEAM, 0], [0, BEAM + (side * TOY_TALL) / 2, 0], [screenAway, BEAM + side * tall, 0]]);
}
export const FIT_SCREEN = 0.4;

// ------------------------------------------------------------------ 4. the pinhole camera
/** The hole is at 0 and the paper screen this far behind it. */
export const PAPER = 0.24;
export const TREE_TALL = 0.16;
/** The bright tree is turned part of the way towards the child, in degrees, so both the child and the hole can see it. */
export const TREE_TURN = -45;
export const pictureTall = (away: number) => (TREE_TALL * PAPER) / away;
export const pictureCm = (away: number) => Math.round(pictureTall(away) * 100);
/** Light from the tree's top and from its foot, each through the one tiny hole. */
export function pinholeRays(away: number): Vec3[][] {
  return [1, -1].map(side => [[-away, BEAM + (side * TREE_TALL) / 2, 0], [0, BEAM, 0], [PAPER, BEAM - (side * pictureTall(away)) / 2, 0]]);
}
export const FIT_AWAY = 0.4;

// ------------------------------------------------------------------ 5. the flat mirror
/** Seen from above, with up the page away from the child. */
export const MIRROR: P2 = [0, 0.2];
export const TORCH_AT: P2 = [-0.55, -0.12];
export const TORCH_WAY = unit(sub(MIRROR, TORCH_AT));
/** Turning the mirror by `turn` degrees; 0 faces the child. */
export const facing = (turn: number): P2 => heading(turn - 90);
/** The turn that lights each target, and how far that target is from the mirror. */
export const TARGETS = ([[0, 0.62], [-12.5, 0.55], [-25, 0.5]] as const).map(([turn, away]) => {
  const way = reflect(TORCH_WAY, facing(turn));
  return { turn, at: add(MIRROR, way, away), way };
});
export function offMirror(turn: number, targets = true): Path {
  const along = heading(turn);
  const mirror: Line = { id: 'mirror', kind: 'mirror', a: add(MIRROR, along, -0.2), b: add(MIRROR, along, 0.2) };
  const stops = targets ? TARGETS.map(({ at, way }, i): Line => ({ id: `target-${i + 1}`, kind: 'stop', a: add(at, [-way[1], way[0]], 0.03), b: add(at, [-way[1], way[0]], -0.03) })) : [];
  const path = trace(TORCH_AT, TORCH_WAY, [mirror, ...stops], 1.5, DESK_EDGE);
  if (path.end) return path;
  // Light that hits nothing is drawn to the edge of the desk.
  const [from, to] = path.points.slice(-2) as [P2, P2];
  return { ...path, points: [...path.points.slice(0, -1), add(from, unit(sub(to, from)), 0.66)] };
}
/** Where bounced light goes, in a child's words. */
export function goesTo(turn: number): string {
  const [x, away] = reflect(TORCH_WAY, facing(turn));
  const degrees = (Math.atan2(-away, x) * 180) / Math.PI;
  return degrees > 60 ? 'Comes towards you' : degrees > 20 ? 'Goes to the right' : 'Goes far to the right';
}

/** The place a share (0 to 1) of the way along a path, by distance. */
export function alongPath(points: readonly Vec3[], share: number): Vec3 {
  const gap = (a: Vec3, b: Vec3) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  let left = Math.min(1, Math.max(0, share)) * points.slice(1).reduce((sum, point, i) => sum + gap(points[i]!, point), 0);
  for (let i = 0; i + 1 < points.length; i += 1) {
    const [a, b] = [points[i]!, points[i + 1]!];
    const long = gap(a, b);
    if (left <= long && long > 0) return [0, 1, 2].map(k => a[k]! + ((b[k]! - a[k]!) * left) / long) as unknown as Vec3;
    left -= long;
  }
  return points[points.length - 1]!;
}

// ------------------------------------------------------------------ 6. the law of reflection, standing up on the desk: across and up
/** Where light meets the flat mirror, at the middle of the protractor's straight edge. */
export const LAW: P2 = [0, 0.041];
/** The light box swings on an arm this long. */
export const ARM = 0.28;
const upright = ([x, y]: P2): Vec3 => [x, y, 0];
/** Light coming in `angle` degrees from the normal, and where the mirror sends it. */
export function lawPath(angle: number, reach: number = ARM): { readonly points: readonly Vec3[]; readonly out: number } {
  const way = heading(angle - 90);
  const { points } = trace(add(LAW, way, -ARM), way, [{ id: 'mirror', kind: 'mirror', a: [-0.25, LAW[1]], b: [0.25, LAW[1]] }], 1.5, DESK_EDGE);
  const back = unit(sub(points[2]!, LAW));
  return { points: [points[0]!, points[1]!, add(LAW, back, reach)].map(upright), out: Math.round((Math.atan2(back[0], back[1]) * 180) / Math.PI) };
}
/** The last challenge: a target this many degrees from the normal, on the other side. */
export const STAR = 60;
export const STAR_AWAY = 0.318;

// ------------------------------------------------------------------ 7. smooth and rough surfaces, standing up on the desk too
export const SURFACE: P2 = [0, 0.052];
export type Slab = 'mirror' | 'metal' | 'card' | 'rough';
export const SLAB_FACTS: Record<Slab, { readonly rays: string; readonly kind: 'regular' | 'diffused' }> = {
  mirror: { rays: 'Leave together', kind: 'regular' }, metal: { rays: 'Leave together', kind: 'regular' },
  card: { rays: 'Go many ways', kind: 'diffused' }, rough: { rays: 'Go many ways', kind: 'diffused' },
};
/** Which way the tiny bumps under each ray lean, in degrees. */
const BUMPS = [[-10, 22, 50], [-3, 17, 40], [-14, 9, 34]] as const;
/** Three side-by-side rays coming down at 45 degrees. Every one obeys the law, but on a rough surface each tiny bump faces its own way. */
export function offSurface(slab: Slab | null): { readonly points: readonly Vec3[]; readonly scattered: boolean }[] {
  const way = heading(-45);
  return [-1, 0, 1].flatMap(n => {
    const at = add(SURFACE, [n * 0.028, 0]);
    const from = add(at, way, -ARM + n * 0.0198);
    const into = { points: [upright(from), upright(at)], scattered: false };
    if (!slab) return [into];
    if (SLAB_FACTS[slab].kind === 'regular') return [{ points: [upright(from), upright(at), upright(add(at, reflect(way, [0, 1]), ARM))], scattered: false }];
    return [into, ...BUMPS[n + 1]!.map(lean => ({ points: [upright(at), upright(add(at, reflect(way, turned([0, 1], lean)), 0.15))], scattered: true }))];
  });
}

// ------------------------------------------------------------------ 8. two hinged mirrors
export const HINGE: P2 = [0, 0.14];
export const SKITTLE: P2 = [0, 0];
/** The mirrors click into these openings, where whole pictures fit. */
export const OPENINGS = [120, 90, 72, 60] as const;
export const clickTo = (value: number) => OPENINGS.reduce((best, opening) => (Math.abs(opening - value) < Math.abs(best - value) ? opening : best));
export const picturesAt = (opening: number): Vec3[] => hingedPictures(SKITTLE, HINGE, opening).map(([x, away]) => [x, 0, -away]);
/** One ray from the toy that bounces off both mirrors at 90 degrees. */
export function twoBounces(): Vec3[] {
  const wing = (side: number): Line => ({ id: `wing-${side}`, kind: 'mirror', a: HINGE, b: add(HINGE, heading(side * 45 - 90), 0.3) });
  const { points } = trace(SKITTLE, heading(112), [wing(-1), wing(1)], 1.5, DESK_EDGE);
  const [from, to] = [points[points.length - 2]!, points[points.length - 1]!];
  return [...points.slice(0, -1), add(from, unit(sub(to, from)), 0.24)].map(([x, away]) => [x, 0.05, -away]);
}

// ------------------------------------------------------------------ 9. a prism, standing up on the desk
export const COLOURS = [
  { id: 'red', label: 'Red', tint: '#FF3B30', index: 1.46 }, { id: 'orange', label: 'Orange', tint: '#FF8A1A', index: 1.48 }, { id: 'yellow', label: 'Yellow', tint: '#FFE11A', index: 1.5 },
  { id: 'green', label: 'Green', tint: '#2ED15A', index: 1.52 }, { id: 'blue', label: 'Blue', tint: '#1E9BFF', index: 1.54 }, { id: 'indigo', label: 'Indigo', tint: '#3F4DFF', index: 1.56 },
  { id: 'violet', label: 'Violet', tint: '#A044FF', index: 1.58 },
] as const;
/** Real glass spreads colours far less; the indexes above are pulled apart so that a child can see seven of them. The lesson says so. */
export const PRISM: P2 = [0, 0.24];
export const PRISM_SIDE = 0.13;
const LEAN = 19.5;
export const PRISM_BOX = add(PRISM, heading(LEAN), -0.3);
export const WHITE_LEAN = LEAN;
export const COLOUR_SCREEN = 0.4;
/** The three edges of a prism with its middle at `at`, one corner pointing `towards`. */
function prismEdges(at: P2, towards: number): Line[] {
  const corners = [0, 120, 240].map(turn => add(at, heading(towards + turn), PRISM_SIDE / Math.sqrt(3)));
  return corners.map((a, i) => ({ id: 'prism', kind: 'glass', a, b: corners[(i + 1) % 3]! }));
}
/** `glass` tells whether light met the prism at all. Without seven colours it came out white again, or missed. */
export interface Fan { readonly glass: boolean; readonly white: readonly P2[]; readonly colours: readonly { readonly id: string; readonly tint: string; readonly points: readonly P2[]; readonly end: string | null }[] }
/** White light goes in as one ray; each colour bends by its own amount on the way through. */
function fan(from: P2, way: P2, edges: readonly Line[], stops: readonly Line[], reach: number): Fan {
  const traced = COLOURS.map(({ id, tint, index }) => ({ id, tint, path: trace(from, way, [...edges, ...stops], index, DESK_EDGE) }));
  const first = traced.findIndex(({ path }) => path.met.includes('prism'));
  if (first < 0) return { glass: false, white: traced[0]!.path.points, colours: [] };
  const inside = traced[0]!.path.met.indexOf('prism') + 1;
  const drawn = ({ points, end }: Path): readonly P2[] => {
    const [a, b] = points.slice(-2) as [P2, P2];
    return end ? points : [...points.slice(0, -1), add(a, unit(sub(b, a)), reach)];
  };
  const [red, violet] = [drawn(traced[0]!.path), drawn(traced[6]!.path)];
  // Light that bounces inside and leaves through the matching face joins up into white again.
  if (red.length === violet.length && red.length > inside + 2 && Math.hypot(...sub(red[red.length - 1]!, violet[violet.length - 1]!)) < 0.012) return { glass: true, white: red, colours: [] };
  return { glass: true, white: red.slice(0, inside + 1), colours: traced.map(({ id, tint, path }) => ({ id, tint, end: path.end, points: drawn(path).slice(inside) })) };
}
/** Turning the prism by `turn` degrees; 0 puts the colours on the screen. */
export const throughPrism = (turn: number): Fan => fan(PRISM_BOX, heading(LEAN), prismEdges(PRISM, 90 + turn), [
  { id: 'screen', kind: 'stop', a: [COLOUR_SCREEN, 0.02], b: [COLOUR_SCREEN, 0.32] }, { id: 'desk', kind: 'stop', a: [-1, 0], b: [1, 0] },
], 0.3);
export const onScreen = (light: Fan) => light.colours.length === 7 && light.colours.every(({ end }) => end === 'screen');

// ------------------------------------------------------------------ 10. the eye, side on: light comes in along x at the height of its middle
export const EYE = 0.18;
/** Places along the light, from the eye's middle. */
export const EYE_PARTS = { cornea: -0.108, iris: -0.106, lens: -0.066, retina: 0.134, tree: 0.46 } as const;
/** `bright` goes from 0 (a dark room) to 100 (bright light). The iris closes the pupil in bright light. */
export const pupilRadius = (bright: number) => 0.05 - 0.036 * (bright / 100);
export const pupilMm = (bright: number) => Math.round(8 - 6 * (bright / 100));
/** Light from one point of the tree: it spreads out, just fits through the pupil, and is brought together on the retina. */
export function intoEye(bright: number): Vec3[][] {
  const wide = pupilRadius(bright) * 0.86;
  return [1, 0, -1].map(side => [[-EYE_PARTS.tree, EYE, 0], [-0.152, EYE + side * wide * 1.06, 0], [EYE_PARTS.lens, EYE + side * wide * 0.92, 0], [EYE_PARTS.retina, EYE, 0]]);
}

// ------------------------------------------------------------------ 11. raised dots
/** Dots 1, 2, 3 go down the left side of a cell and 4, 5, 6 down the right. */
export const BRAILLE: Record<string, readonly number[]> = { A: [1], B: [1, 2], C: [1, 4], D: [1, 4, 5], E: [1, 5] };
export const BRAILLE_ROW = ['D', 'B', 'E', 'A', 'C'] as const;
export const DOT_GAP = 0.028;
export const cellAt = (n: number, of: number) => (n - (of - 1) / 2) * 0.19;
/** How far across a row each raised dot is, so that a finger or a buzzing controller can meet it. */
export const dotsAcross = (letters: readonly string[]) => letters.flatMap((letter, n) => [...new Set(BRAILLE[letter]!.map(dot => cellAt(n, letters.length) + (dot > 3 ? 0.5 : -0.5) * DOT_GAP))]).sort((a, b) => a - b);

// ------------------------------------------------------------------ 12. the final mission: opening, two mirrors, prism, screen; from above, with up the page away from the child
export const MISSION = { torch: [-0.62, 0.2], card: -0.4, first: [-0.08, 0.2], second: [-0.08, -0.17], prism: [0.16, -0.17] } as const satisfies Record<string, P2 | number>;
const MISSION_WAY = 38.6;
export const MISSION_SCREEN = { at: add(add(MISSION.prism, [0.02, 0.01]), heading(MISSION_WAY), 0.36), turn: MISSION_WAY };
export interface MissionSet { readonly hole: number; readonly first: number; readonly second: number; readonly prism: number }
const smallMirror = (id: string, at: P2, faces: number): Line => ({ id, kind: 'mirror', a: add(at, heading(faces + 90), 0.069), b: add(at, heading(faces - 90), 0.069) });
/** The way each mirror faces when it is set right, seen from above. */
export const FIRST_FACES = 225;
export const SECOND_FACES = 45;
export function missionLight({ hole, first, second, prism }: MissionSet): Fan & { readonly end: string } {
  const across = heading(MISSION_WAY + 90);
  const stops: Line[] = [
    ...[-1, 1].map((side): Line => ({ id: 'card', kind: 'stop', a: [MISSION.card, 0.2 + hole + side * HOLE], b: [MISSION.card, 0.2 + hole + side * 0.135] })),
    smallMirror('first', MISSION.first, FIRST_FACES + first), smallMirror('second', MISSION.second, SECOND_FACES + second),
    { id: 'screen', kind: 'stop', a: add(MISSION_SCREEN.at, across, -0.18), b: add(MISSION_SCREEN.at, across, 0.18) },
  ];
  const light = fan(MISSION.torch, [1, 0], prismEdges(MISSION.prism, 270 + prism), stops, 0.3);
  if (light.glass) return { ...light, end: onScreen(light) ? 'screen' : 'prism' };
  const { met, points, end } = trace(MISSION.torch, [1, 0], stops, 1.5, DESK_EDGE);
  if (end) return { ...light, white: points, end };
  const [a, b] = points.slice(-2) as [P2, P2];
  return { ...light, white: [...points.slice(0, -1), add(a, unit(sub(b, a)), 0.4)], end: met[met.length - 1] ?? 'none' };
}
export const flatOnDesk = (points: readonly P2[]): Vec3[] => points.map(lifted);
export const standing = (points: readonly P2[]): Vec3[] => points.map(upright);
/** How a child reads what the prism did. */
export function prismSays(turn: number): string {
  const light = throughPrism(turn);
  return onScreen(light) ? 'Seven colours' : light.colours.length ? 'Colours miss it' : 'No colours';
}
