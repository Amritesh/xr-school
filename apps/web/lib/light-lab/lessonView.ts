import { currentStep, LIGHT_STEPS, nextItem, nextSpot, seenAt, type CarryStep, type LightStage, type LightState } from '../lightLesson';
import type { Vec3 } from '../optics/bench';
import {
  alongPath, BRAILLE_ROW, cellAt, clickTo, COLOUR_SCREEN, COLOURS, dotsAcross, EYE, EYE_PARTS, FIT_AWAY, FIT_SCREEN, FIRST_FACES, flatOnDesk, goesTo, HINGE, intoEye, LAW, lawPath, lift, MIRROR, MISSION,
  MISSION_SCREEN, missionLight, offMirror, offSurface, PAPER, pictureCm, picturesAt, pictureTall, pinholeRays, PRISM, PRISM_BOX, prismSays, pupilMm, pupilRadius, SECOND_FACES, SHADOW, shadowCm, shadowEdges,
  shadowTimes, SHEET_FACTS, SHEETS, SKITTLE, SLAB_FACTS, standing, STAR, STAR_AWAY, TARGETS, throughCards, throughPrism, throughSheet, TORCH_AT, TORCH_WAY, TOY_TALL, TRAVEL, TREE_TURN, twoBounces, WHITE_LEAN,
  type Holes, type Sheet, type Slab,
} from './setups';
import { BEAM, DESK, LAYOUTS, onBench, type BenchId, type LayoutId } from './stations';

/** Props by the name they have in light-props.glb, and those the app makes itself because they are see-through, change shape or carry a picture. */
export type Model =
  | 'Torch' | 'Card' | 'Screen' | 'Horse' | 'Block' | 'Lamp' | 'Bulb' | 'Book' | 'SheetWood' | 'SheetCard' | 'SheetClear' | 'SheetFrosted' | 'Holder' | 'Tray'
  | 'PinholeBox' | 'PinholePlate' | 'PinholeScreen' | 'SidePanel' | 'PictureStand' | 'Mirror' | 'Target'
  | 'RayArm' | 'RayBox' | 'Post' | 'LawBase' | 'SurfaceStand' | 'SlabMirror' | 'SlabMetal' | 'SlabCard' | 'SlabRough' | 'WingRight' | 'WingLeft' | 'Skittle' | 'Kaleidoscope'
  | 'PrismStand' | 'Rack' | 'EyeBall' | 'Retina' | 'Nerve' | 'HabitCard' | 'BrailleBoard' | 'Slot' | 'Tile' | 'SmallMirror'
  | 'Prism' | 'PrismUp' | 'Cornea' | 'Iris' | 'Lens' | 'ColourTile' | 'Finger';
export interface Thing { readonly key: string; readonly model: Model; readonly at: Vec3; /** Degrees round, as seen from above, anticlockwise. */ readonly turn?: number;
  /** Degrees tipped up from lying along the light. */
  readonly tilt?: number; readonly tint?: string; /** A letter or a habit's picture on its front. */ readonly face?: string }
export interface Beam { readonly points: readonly Vec3[]; readonly faint?: boolean; readonly colour?: string }

/** Everything on one bench, in its experiment's own metres. */
export interface Picture {
  readonly layout: LayoutId;
  readonly things: readonly Thing[];
  readonly beams: readonly Beam[];
  /** Whether the torch is on. */
  readonly on: boolean;
  /** Little lights that run along the beams while the child follows them. */
  readonly sparks?: readonly Vec3[];
  /** Light on the white screen: a small sharp patch, a wide soft one, or the whole screen lit round a shadow. */
  readonly patch?: { readonly x: number; readonly kind: 'spot' | 'three' | 'soft' | 'dark' | 'full'; readonly z?: number; readonly turn?: number };
  readonly shadow?: { readonly torch: number; readonly screen: number };
  /** Yellow lines to fit something between, this tall. */
  readonly fit?: { readonly x: number; readonly tall: number; readonly wide: number };
  readonly tree?: { readonly away: number; /** How tall its picture is, or null while there is none. */ readonly picture: number | null; /** How brightly it is lit, 0 to 1. */ readonly bright?: number };
  /** The toy seen through a frosted sheet. */
  readonly blurred?: boolean;
  readonly mirror?: { readonly turn: number; readonly toy: Vec3 | null };
  /** Names printed on trays. */
  readonly names?: readonly { readonly text: string; readonly at: Vec3 }[];
  /** Coloured light on a screen that is turned by `turn`. */
  readonly bands?: { readonly hits: readonly { readonly at: Vec3; readonly tint: string }[]; readonly turn: number; readonly tall: number; readonly wide: number };
  /** The protractor and its dashed normal. */
  readonly protractor?: boolean;
  /** Small angle labels beside the light. */
  readonly tags?: readonly { readonly text: string; readonly at: Vec3; readonly kind: 'in' | 'out' | 'plain' }[];
  /** Two hinged mirrors and every picture of the toy inside them. */
  readonly pair?: { readonly opening: number; readonly hinge: Vec3; readonly pictures: readonly Vec3[] };
  /** How far the kaleidoscope is turned, in degrees. */
  readonly tube?: number;
  /** How wide the pupil is, in metres. */
  readonly pupil?: number;
  /** Braille letters raised on the sloping board. */
  readonly dots?: readonly string[];
  /** Targets with light on them, by key. */
  readonly lit?: readonly string[];
}

// ------------------------------------------------------------------ things the child carries
interface Place { readonly at: Vec3; readonly turn: number }
/** Where each thing waits and where it can go, in its bench's metres. `turn` is seen from above. */
interface Carrying { readonly homes: Readonly<Record<string, Place>>; readonly spots: Readonly<Record<string, Place>>; readonly models: Readonly<Record<string, Model>>;
  /** How far a thing's middle is above its foot, and how far a place's middle is above it: where hands and pointers aim. */
  readonly middle?: number | Readonly<Record<string, number>>; readonly spotMiddle?: number;
  readonly looks?: Readonly<Record<string, Partial<Thing>>> }
const inLayout = (layout: LayoutId, at: Vec3): Place => ({ at: onBench(layout, at), turn: LAYOUTS[layout].slant });
const TRAY_Z = 0.15;
const row = (names: readonly string[], z: number, gap: number, turn = 90): Record<string, Place> =>
  Object.fromEntries(names.map((name, i) => [name, { at: [(i - (names.length - 1) / 2) * gap, DESK, z] as Vec3, turn }]));
export const CARRYING: Readonly<Record<string, Carrying>> = {
  'try-sheets': {
    homes: { clear: { at: [0.44, DESK, -0.02], turn: 28 }, frosted: { at: [0.58, DESK, -0.02], turn: 28 }, wood: { at: [0.72, DESK, -0.02], turn: 28 } },
    spots: { holder: inLayout('sheets', [0, 0.016, 0]) },
    models: { clear: 'SheetClear', frosted: 'SheetFrosted', wood: 'SheetWood' },
  },
  'sort-sheets': {
    homes: row(['clear', 'frosted', 'wood', 'card'], -0.2, 0.31), spots: row(['transparent', 'translucent', 'opaque'], TRAY_Z, 0.43, 0),
    models: { clear: 'SheetClear', frosted: 'SheetFrosted', wood: 'SheetWood', card: 'SheetCard' },
  },
  'sort-light': {
    homes: row(['lamp', 'book', 'horse'], -0.2, 0.36, 0), spots: row(['gives', 'none'], TRAY_Z, 0.5, 0), models: { lamp: 'Lamp', book: 'Book', horse: 'Horse' }, middle: { lamp: 0.11, book: 0.09, horse: 0.06 },
  },
  'build-camera': {
    homes: { plate: { at: [-0.66, DESK, -0.06], turn: 60 }, paper: { at: [-0.42, DESK, -0.2], turn: 60 } },
    spots: { front: inLayout('pinhole', [-0.009, BEAM - 0.085, 0]), inside: inLayout('pinhole', [PAPER, BEAM - 0.11, 0]) },
    models: { plate: 'PinholePlate', paper: 'PinholeScreen' }, middle: { plate: 0.085, paper: 0.11 },
  },
  'try-surfaces': {
    homes: { mirror: { at: [-0.56, DESK, 0.26], turn: 0 }, card: { at: [-0.34, DESK, 0.26], turn: 0 }, rough: { at: [-0.12, DESK, 0.26], turn: 0 } },
    spots: { stand: inLayout('upright', [0, 0.04, 0]) }, models: { mirror: 'SlabMirror', card: 'SlabCard', rough: 'SlabRough' }, middle: 0.012, spotMiddle: 0.02,
  },
  'sort-surfaces': {
    homes: row(['metal', 'card', 'mirror', 'rough'], -0.18, 0.26, 0), spots: row(['regular', 'diffused'], TRAY_Z, 0.5, 0),
    models: { metal: 'SlabMetal', card: 'SlabCard', mirror: 'SlabMirror', rough: 'SlabRough' }, middle: 0.012, spotMiddle: 0.03,
  },
  'arrange-colours': {
    homes: row(['blue', 'red', 'green', 'violet', 'yellow', 'indigo', 'orange'], -0.14, 0.15, 0),
    spots: Object.fromEntries(COLOURS.map(({ id }, i) => [`${id}-place`, { at: [(i - 3) * 0.15, DESK + 0.014, 0.08] as Vec3, turn: 0 }])),
    models: Object.fromEntries(COLOURS.map(({ id }) => [id, 'ColourTile' as Model])), middle: 0.03, spotMiddle: 0.03,
    looks: Object.fromEntries(COLOURS.map(({ id, tint }) => [id, { tint }])),
  },
  'build-eye': {
    homes: {
      lens: { at: [-0.68, DESK + 0.058, 0.27], turn: 32 }, nerve: { at: [-0.56, DESK + 0.03, 0.27], turn: 0 }, cornea: { at: [-0.3, DESK + 0.086, 0.27], turn: 32 },
      retina: { at: [-0.1, DESK + 0.142, 0.27], turn: 32 }, iris: { at: [0.16, DESK + 0.086, 0.27], turn: 32 },
    },
    spots: {
      lining: inLayout('eye', [0, EYE, 0]), behind: inLayout('eye', [EYE_PARTS.lens, EYE, 0]), ring: inLayout('eye', [EYE_PARTS.iris, EYE, 0]), window: inLayout('eye', [EYE_PARTS.cornea, EYE, 0]),
      cord: inLayout('eye', [0.146, EYE, 0]),
    },
    models: { lens: 'Lens', nerve: 'Nerve', cornea: 'Cornea', retina: 'Retina', iris: 'Iris' }, middle: 0, spotMiddle: 0,
  },
  'sort-habits': {
    homes: row(['lamp', 'close', 'sun', 'rest'], -0.2, 0.28, 0), spots: row(['good', 'bad'], TRAY_Z, 0.5, 0),
    models: { lamp: 'HabitCard', close: 'HabitCard', sun: 'HabitCard', rest: 'HabitCard' }, middle: 0.1, spotMiddle: 0.1,
    looks: { lamp: { face: 'lamp' }, close: { face: 'close' }, sun: { face: 'sun' }, rest: { face: 'rest' } },
  },
  'match-braille': {
    homes: Object.fromEntries(['A', 'B', 'C', 'D', 'E'].map((id, i) => [id, { at: [-0.6 + i * 0.17, DESK, 0.29] as Vec3, turn: 0 }])),
    spots: Object.fromEntries(BRAILLE_ROW.map((id, i) => [`${id}-dots`, { at: [cellAt(i, 5), DESK + 0.006, 0.12] as Vec3, turn: 0 }])),
    models: { A: 'Tile', B: 'Tile', C: 'Tile', D: 'Tile', E: 'Tile' }, middle: 0.03, spotMiddle: 0.03,
    looks: Object.fromEntries(['A', 'B', 'C', 'D', 'E'].map(id => [id, { face: id }])),
  },
};
export function middleOf(step: string, item: string): number {
  const middle = CARRYING[step]!.middle ?? 0.15;
  return typeof middle === 'number' ? middle : middle[item]!;
}
export const spotMiddle = (step: string) => CARRYING[step]!.spotMiddle ?? 0.15;

/** Where a thing is now: waiting, or put somewhere. Two things in one tray stand side by side. */
export function placeOf(state: LightState, step: CarryStep, item: string): Place {
  const { homes, spots } = CARRYING[step.id]!;
  const home = homes[item]!;
  if (step.spots.length === 1) return state.placed[`${step.id}:${step.spots[0]!.id}`] === item ? spots[step.spots[0]!.id]! : home;
  const put = state.placed[`${step.id}:${item}`];
  if (!put) return home;
  const spot = spots[put]!;
  if (step.fill || step.id === 'build-camera') return spot;
  const sharing = step.items.filter(({ belongs }) => belongs === put);
  const n = sharing.findIndex(({ id }) => id === item);
  // Sheets stand one behind the other; toys stand side by side.
  const [dx, dz] = sharing.length < 2 ? [0, 0] : step.id === 'sort-sheets' ? [0, n ? 0.045 : -0.045] : [(n - (sharing.length - 1) / 2) * 0.17, 0];
  return { at: [spot.at[0] + dx, spot.at[1] + 0.01, spot.at[2] + dz], turn: home.turn };
}
/** Things that can be picked up now. */
export const movable = (state: LightState, step: CarryStep) => step.items.filter(({ id, belongs }) => !belongs || state.placed[`${step.id}:${id}`] === undefined).map(({ id }) => id);

const PLAIN = (at: Vec3): Vec3 => [at[0], at[1] - DESK, at[2]];
/** Carried things drawn on a bench whose picture has a slant of its own. */
function carried(state: LightState, id: string, layout: LayoutId): Thing[] {
  const { slant } = LAYOUTS[layout];
  const step = Object.values(LIGHT_STEPS).flat().find(item => item.id === id) as CarryStep;
  const { models, looks } = CARRYING[id]!;
  const zero = onBench(layout, [0, 0, 0]);
  const [c, s] = [Math.cos((slant * Math.PI) / 180), Math.sin((slant * Math.PI) / 180)];
  return step.items.flatMap((item): Thing[] => {
    const { at, turn } = placeOf(state, step, item.id);
    const [x, z] = [at[0] - zero[0], at[2] - zero[2]];
    const own: Vec3 = [x * c - z * s, at[1] - zero[1], x * s + z * c];
    const thing: Thing = { key: item.id, model: models[item.id]!, at: own, turn: turn - slant, ...looks?.[item.id] };
    return thing.model === 'Lamp' ? [thing, { ...thing, key: 'bulb', model: 'Bulb' }] : [thing];
  });
}
function sorting(state: LightState, id: string): Picture {
  const step = Object.values(LIGHT_STEPS).flat().find(item => item.id === id) as CarryStep;
  const { spots } = CARRYING[id]!;
  return {
    layout: 'plain', on: false, beams: [],
    things: [...step.spots.map((spot): Thing => ({ key: `tray-${spot.id}`, model: 'Tray', at: PLAIN(spots[spot.id]!.at) })), ...carried(state, id, 'plain')],
    names: step.spots.map(spot => ({ text: spot.label, at: PLAIN(spots[spot.id]!.at) })),
  };
}

// ------------------------------------------------------------------ what each activity looks like
function travel(holes: Holes, on = true): Picture {
  const path = throughCards(holes);
  return {
    layout: 'travel', on, beams: on ? [{ points: lift(path) }] : [],
    things: [
      { key: 'torch', model: 'Torch', at: [TRAVEL.torch, 0, 0] }, { key: 'screen', model: 'Screen', at: [TRAVEL.screen, 0, 0] },
      ...holes.map((hole, i): Thing => ({ key: `card-${i + 1}`, model: 'Card', at: [TRAVEL.cards[i]!, 0, -hole] })),
    ],
    patch: { x: TRAVEL.screen, kind: on && path.end === 'screen' ? 'spot' : 'dark' },
  };
}
function sheets(state: LightState, on = true, always?: Sheet): Picture {
  const sheet = always ?? (state.placed['try-sheets:holder'] as Sheet | undefined) ?? null;
  return {
    layout: 'sheets', on, beams: on ? throughSheet(sheet).map(({ points, scattered }) => ({ points, faint: scattered })) : [],
    things: [
      { key: 'torch', model: 'Torch', at: [SHEETS.torch, 0, 0] }, { key: 'holder', model: 'Holder', at: [0, 0, 0] }, { key: 'screen', model: 'Screen', at: [SHEETS.screen, 0, 0] },
      { key: 'block', model: 'Block', at: [SHEETS.toy, 0, 0] }, { key: 'toy', model: 'Horse', at: [SHEETS.toy, 0.11, 0] },
      ...carried(always ? { ...state, placed: { ...state.placed, 'try-sheets:holder': always } } : state, 'try-sheets', 'sheets'),
    ],
    patch: { x: SHEETS.screen, kind: !on || sheet === 'wood' ? 'dark' : sheet === 'frosted' ? 'soft' : 'three' },
    blurred: sheet === 'frosted',
  };
}
function shadow(torch: number, screen: number = SHADOW.screen, on = true, extra: Partial<Picture> = {}): Picture {
  return {
    layout: 'shadow', on, beams: [],
    things: [
      { key: 'torch', model: 'Torch', at: [-torch, 0, 0] }, { key: 'block', model: 'Block', at: [0, 0, 0] }, { key: 'toy', model: 'Horse', at: [0, 0.11, 0] },
      { key: 'screen', model: 'Screen', at: [screen, 0, 0] },
    ],
    patch: { x: screen, kind: on ? 'full' : 'dark' }, shadow: on ? { torch, screen } : undefined, ...extra,
  };
}
function pinhole(state: LightState, away: number, extra: Partial<Picture> = {}): Picture {
  const built = state.placed['build-camera:plate'] !== undefined && state.placed['build-camera:paper'] !== undefined;
  return {
    layout: 'pinhole', on: false, beams: [],
    things: [
      { key: 'box', model: 'PinholeBox', at: [0, 0, 0] }, { key: 'stand', model: 'PictureStand', at: [-away, 0, 0], turn: TREE_TURN },
      { key: 'side', model: 'SidePanel', at: [0.3, 0, -0.2], turn: 0 }, ...carried(state, 'build-camera', 'pinhole'),
    ],
    tree: { away, picture: built ? pictureTall(away) : null }, ...extra,
  };
}
const TORCH_TURN = (Math.atan2(TORCH_WAY[1], TORCH_WAY[0]) * 180) / Math.PI;
/** The targets stand there from the start, but only matter once the child aims at them. */
function mirror(turn: number, on = true, targets = false, extra: Partial<Picture> = {}): Picture {
  const path = offMirror(turn, targets);
  return {
    layout: 'plain', on, beams: on ? [{ points: lift(path) }] : [],
    things: [
      { key: 'torch', model: 'Torch', at: [TORCH_AT[0], 0, -TORCH_AT[1]], turn: TORCH_TURN }, { key: 'mirror', model: 'Mirror', at: [MIRROR[0], 0, -MIRROR[1]], turn },
      ...(targets ? TARGETS.map(({ at }, i): Thing => ({ key: `target-${i + 1}`, model: 'Target', at: [at[0], 0, -at[1]], turn: i === 0 ? -25 : 0 })) : []),
    ],
    mirror: { turn, toy: null }, lit: on && path.end ? [path.end] : [], ...extra,
  };
}
const TOY_X = -0.03;
function mirrorToy(away: number): Picture {
  const toy: Vec3 = [TOY_X, 0, -MIRROR[1] + away];
  const base = mirror(0, false);
  return { ...base, things: [...base.things.filter(({ key }) => key === 'mirror'), { key: 'toy', model: 'Horse', at: toy, turn: 65 }], mirror: { turn: 0, toy } };
}
/** Adds the little lights that run along every beam. */
const followed = (picture: Picture, beams: readonly (readonly Vec3[])[], share: number): Picture => ({ ...picture, sparks: beams.map(points => alongPath(points, share)) });
/** Frosted light is followed in two parts: up to the sheet, then out of it every way. */
function followScatter(picture: Picture, share: number): Picture {
  const [into, out] = [picture.beams.filter(({ faint }) => !faint), picture.beams.filter(({ faint }) => faint)];
  return share <= 0.6 ? followed(picture, into.map(({ points }) => points), share / 0.6) : followed(picture, out.map(({ points }) => points), (share - 0.6) / 0.4);
}

// ------------------------------------------------------------------ activities 6 to 11 and the mission
function law(angle: number, on = true, tags = true, target = false): Picture {
  const { points, out } = lawPath(angle, target ? STAR_AWAY : undefined);
  const beside = (degrees: number, text: string, kind: 'in' | 'out'): { text: string; at: Vec3; kind: 'in' | 'out' } => {
    const lean = ((degrees * 0.5) * Math.PI) / 180;
    return { text, kind, at: [Math.sin(lean) * 0.18, LAW[1] + Math.cos(lean) * 0.18, 0.02] };
  };
  const [x, y] = points[0]!;
  return {
    layout: 'upright', on, beams: on ? [{ points }] : [], protractor: true,
    things: [
      { key: 'base', model: 'LawBase', at: [0, 0, 0] }, { key: 'arm', model: 'RayArm', at: [x, y, 0], tilt: angle - 90 },
      ...(target ? [{ key: 'star', model: 'Target', at: [Math.sin((STAR * Math.PI) / 180) * STAR_AWAY, 0.04, 0] } as Thing] : []),
    ],
    tags: tags ? [beside(-Math.max(angle, 28), `${Math.round(angle)}°`, 'in'), ...(on ? [beside(Math.max(out, 28), `${out}°`, 'out')] : [])] : [],
    lit: on && Math.abs(angle - STAR) <= 2 ? ['star'] : [],
  };
}
function surface(state: LightState, on = true, always?: Slab): Picture {
  const slab = always ?? (state.placed['try-surfaces:stand'] as Slab | undefined) ?? null;
  const [x, y] = offSurface(null)[1]!.points[0]!;
  return {
    layout: 'upright', on, beams: on ? offSurface(slab).map(({ points, scattered }) => ({ points, faint: scattered })) : [],
    things: [
      { key: 'stand', model: 'SurfaceStand', at: [0, 0, 0] }, { key: 'arm', model: 'RayArm', at: [x, y, 0], tilt: -45 },
      ...carried(always ? { ...state, placed: { ...state.placed, 'try-surfaces:stand': always } } : state, 'try-surfaces', 'upright'),
    ],
  };
}
function mirrors(value: number, extra: Partial<Picture> = {}): Picture {
  const opening = clickTo(value);
  const hinge: Vec3 = [HINGE[0], 0, -HINGE[1]];
  const turn = 90 - opening / 2;
  return {
    layout: 'plain', on: false, beams: [],
    things: [{ key: 'right', model: 'WingRight', at: hinge, turn: -turn }, { key: 'left', model: 'WingLeft', at: hinge, turn }, { key: 'toy', model: 'Skittle', at: [SKITTLE[0], 0, -SKITTLE[1]] }],
    pair: { opening, hinge, pictures: picturesAt(opening) }, tags: [{ text: `${opening}°`, at: [0, 0.03, 0.12], kind: 'plain' }], ...extra,
  };
}
const kaleidoscope = (turn: number): Picture => ({ layout: 'plain', on: false, beams: [], things: [{ key: 'tube', model: 'Kaleidoscope', at: [0, 0, 0] }], tube: turn });
function prism(turn: number, on = true): Picture {
  const light = throughPrism(turn);
  const [x, y] = PRISM_BOX;
  return {
    layout: 'colours', on, beams: on ? [{ points: standing(light.white) }, ...light.colours.map(({ points, tint }) => ({ points: standing(points), colour: tint }))] : [],
    things: [
      { key: 'box', model: 'RayBox', at: [x, y, 0], tilt: WHITE_LEAN }, { key: 'post', model: 'Post', at: [x - 0.058, 0, 0] }, { key: 'holder', model: 'PrismStand', at: [0, 0, 0] },
      { key: 'prism', model: 'Prism', at: [PRISM[0], PRISM[1], 0], tilt: 90 + turn }, { key: 'screen', model: 'Screen', at: [COLOUR_SCREEN, 0, 0] },
    ],
    patch: { x: COLOUR_SCREEN, kind: 'dark' },
    bands: { hits: on ? light.colours.filter(({ end }) => end === 'screen').map(({ points, tint }) => ({ at: standing(points.slice(-1))[0]!, tint })) : [], turn: 0, tall: 0.0135, wide: 0.24 },
  };
}
/** White light first, then every colour at once. */
function followColours(share: number): Picture {
  const [light, picture] = [throughPrism(0), prism(0)];
  return share <= 0.5 ? followed(picture, [standing(light.white)], share / 0.5) : followed(picture, light.colours.map(({ points }) => standing(points)), (share - 0.5) / 0.5);
}
const rack = (state: LightState): Picture => ({ layout: 'plain', on: false, beams: [], things: [{ key: 'rack', model: 'Rack', at: [0, 0, 0.08] }, ...carried(state, 'arrange-colours', 'plain')] });
/** The finished eye looking at the tree, or the eye being built. */
function eye(state: LightState, bright: number | null, treeLight = 1): Picture {
  const ball: Thing = { key: 'ball', model: 'EyeBall', at: [0, EYE, 0] };
  if (bright === null) return { layout: 'eye', on: false, beams: [], things: [ball, ...carried(state, 'build-eye', 'eye')], pupil: pupilRadius(50) };
  const parts = ([['cornea', 'Cornea', EYE_PARTS.cornea], ['iris', 'Iris', EYE_PARTS.iris], ['lens', 'Lens', EYE_PARTS.lens], ['retina', 'Retina', 0], ['nerve', 'Nerve', 0.146]] as const)
    .map(([key, model, x]): Thing => ({ key, model, at: [x, EYE, 0] }));
  return {
    layout: 'eye', on: false, beams: intoEye(bright).map(points => ({ points, faint: treeLight < 0.5 })), pupil: pupilRadius(bright),
    things: [ball, ...parts, { key: 'tree', model: 'PictureStand', at: [-EYE_PARTS.tree, 0, 0], turn: TREE_TURN }], tree: { away: EYE_PARTS.tree, picture: null, bright: treeLight },
  };
}
const BOARD: Thing = { key: 'board', model: 'BrailleBoard', at: [0, 0, -0.06] };
const FINGER = 0.46;
/** Where a finger is across the raised dots. */
export const fingerAt = (share: number) => FINGER * (share / 50 - 1);
/** How many columns of dots a finger has gone over: each one is a small buzz in the hand. */
export const dotsFelt = (share: number) => dotsAcross(BRAILLE_ROW).filter(x => x <= fingerAt(share)).length;
const braille = (dots: readonly string[], extra: Partial<Picture> = {}, more: readonly Thing[] = []): Picture => ({ layout: 'plain', on: false, beams: [], things: [BOARD, ...more], dots, ...extra });
const matching = (state: LightState) => braille(BRAILLE_ROW, {}, [...BRAILLE_ROW.map((id, i): Thing => ({ key: `slot-${id}`, model: 'Slot', at: [cellAt(i, 5), 0, 0.12] })), ...carried(state, 'match-braille', 'plain')]);
function mission(state: LightState): Picture {
  const on = state.performed.includes('mission-light');
  const { 'mission-hole': hole, 'mission-first': first, 'mission-second': second, 'mission-prism': turn } = state.settings as Record<string, number>;
  const light = missionLight({ hole: hole!, first: first!, second: second!, prism: turn! });
  const at = ([x, away]: readonly [number, number], y = 0): Vec3 => [x, y, -away];
  return {
    layout: 'plain', on, beams: on ? [{ points: flatOnDesk(light.white) }, ...light.colours.map(({ points, tint }) => ({ points: flatOnDesk(points), colour: tint }))] : [],
    things: [
      { key: 'torch', model: 'Torch', at: at(MISSION.torch) }, { key: 'card', model: 'Card', at: at([MISSION.card, MISSION.torch[1] + hole!]) },
      { key: 'first', model: 'SmallMirror', at: at(MISSION.first), turn: FIRST_FACES + first! - 270 }, { key: 'second', model: 'SmallMirror', at: at(MISSION.second), turn: SECOND_FACES + second! - 270 },
      { key: 'prism', model: 'PrismUp', at: at(MISSION.prism), turn: 270 + turn! }, { key: 'screen', model: 'Screen', at: at(MISSION_SCREEN.at), turn: MISSION_SCREEN.turn },
    ],
    patch: { x: MISSION_SCREEN.at[0], z: -MISSION_SCREEN.at[1], turn: MISSION_SCREEN.turn, kind: 'dark' },
    bands: { hits: on ? light.colours.filter(({ end }) => end === 'screen').map(({ points, tint }) => ({ at: flatOnDesk(points.slice(-1))[0]!, tint })) : [], turn: MISSION_SCREEN.turn, tall: 0.2, wide: 0.0092 },
  };
}

type Shown = (value: number, state: LightState) => Picture;
/** What stands on the bench at each step. A step that is not listed keeps the picture before it, so a success stays in view. */
const SHOWN: Record<string, Shown> = {
  'guess-travel': () => travel([0, 0.08, 0], false), 'slide-card': v => travel([0, v, 0]), 'notice-line': () => travel([0, 0, 0]),
  'follow-travel': v => followed(travel([0, 0, 0]), [lift(throughCards([0, 0, 0]))], v / 100),
  'card-1': v => travel([v, -0.08, 0.08]), 'card-2': v => travel([0, v, 0.08]), 'card-3': v => travel([0, 0, v]), 'sort-light': (_, state) => sorting(state, 'sort-light'),
  'guess-sheets': (_, state) => sheets(state, false), 'try-sheets': (_, state) => sheets(state), 'notice-sheets': (_, state) => sheets(state, true, 'frosted'),
  'follow-sheets': (v, state) => followScatter(sheets(state, true, 'frosted'), v / 100), 'sort-sheets': (_, state) => sorting(state, 'sort-sheets'),
  'guess-shadow': () => shadow(SHADOW.torch, SHADOW.screen, false), 'move-torch': v => shadow(v), 'notice-shadow': () => shadow(0.3),
  'follow-shadow': v => { const edges = shadowEdges(0.4, SHADOW.screen); return followed(shadow(0.4, SHADOW.screen, true, { beams: edges.map(points => ({ points })) }), edges, v / 100); },
  'big-shadow': v => shadow(v), 'small-shadow': v => shadow(v),
  'fit-shadow': v => shadow(SHADOW.torch, v, true, { fit: { x: v, tall: TOY_TALL * shadowTimes(SHADOW.torch, FIT_SCREEN), wide: 0.3 } }),
  'guess-pinhole': (_, state) => pinhole(state, 0.48), 'build-camera': (_, state) => pinhole(state, 0.48),
  'follow-pinhole': (v, state) => { const rays = pinholeRays(0.48); return followed(pinhole(state, 0.48, { beams: rays.map(points => ({ points })) }), rays, v / 100); },
  'move-tree': (v, state) => pinhole(state, v), 'fit-picture': (v, state) => pinhole(state, v, { fit: { x: PAPER, tall: pictureTall(FIT_AWAY), wide: 0.17 } }),
  'guess-reflect': () => mirror(0, false), 'turn-mirror': v => mirror(v), 'follow-bounce': v => followed(mirror(-12.5), [lift(offMirror(-12.5, false))], v / 100),
  'target-1': v => mirror(v, true, true), 'target-2': v => mirror(v, true, true), 'target-3': v => mirror(v, true, true), 'slide-toy': v => mirrorToy(v),
  'guess-law': () => law(20, false, false), 'swing-box': v => law(v), 'follow-law': v => followed(law(40), [lawPath(40).points], v / 100), 'set-30': v => law(v, true, false),
  'predict-45': () => law(45, false, false), 'set-45': v => law(v, true, false), 'hit-star': v => law(v, true, false, true),
  'guess-surface': (_, state) => surface(state, false), 'try-surfaces': (_, state) => surface(state), 'notice-surface': (_, state) => surface(state), 'sort-surfaces': (_, state) => sorting(state, 'sort-surfaces'),
  'follow-rough': (v, state) => followScatter(surface(state, true, 'rough'), v / 100),
  'guess-many': () => mirrors(120), 'close-mirrors': v => mirrors(v), 'follow-many': v => { const points = twoBounces(); return followed(mirrors(90, { beams: [{ points }] }), [points], v / 100); }, 'turn-tube': v => kaleidoscope(v),
  'guess-colours': () => prism(0, false), 'turn-prism': v => prism(v), 'notice-colours': () => prism(0), 'follow-colours': v => followColours(v / 100), 'arrange-colours': (_, state) => rack(state), 'explain-colours': () => prism(0),
  'guess-eye': (_, state) => eye(state, null), 'build-eye': (_, state) => eye(state, null), 'change-light': (v, state) => eye(state, v, 0.25 + 0.75 * (v / 100)), 'notice-pupil': (_, state) => eye(state, 100),
  'follow-eye': (v, state) => followed(eye(state, 50), intoEye(50), v / 100), 'dark-room': (v, state) => eye(state, v, 0.2), 'explain-retina': (_, state) => eye(state, 50),
  'guess-care': (_, state) => sorting(state, 'sort-habits'), 'sort-habits': (_, state) => sorting(state, 'sort-habits'),
  'feel-dots': v => braille(BRAILLE_ROW, {}, [{ key: 'finger', model: 'Finger', at: [fingerAt(v), 0.064, -0.052] }]), 'match-braille': (_, state) => matching(state), 'read-word': () => braille(['B', 'E', 'D']),
  ...Object.fromEntries(['mission-light', 'mission-hole', 'mission-first', 'mission-second', 'mission-prism'].map(id => [id, ((_, state) => mission(state)) as Shown])),
};

/** The step whose picture is on this activity's bench now. */
export function shownStep(state: LightState, stage: LightStage): string {
  const steps = LIGHT_STEPS[stage];
  for (let i = Math.min(state.progress[stage], steps.length - 1); i > 0; i -= 1) if (SHOWN[steps[i]!.id]) return steps[i]!.id;
  return steps[0]!.id;
}
export function pictureAt(state: LightState, stage: LightStage): Picture {
  const id = shownStep(state, stage);
  return SHOWN[id]!(state.settings[id] ?? 0, state);
}
/** What the benches show before the lesson starts, so the opening view is alive. */
export const OPENING: Record<Exclude<BenchId, 6>, (state: LightState) => Picture> = {
  1: () => travel([0, 0, 0]), 2: state => sheets(state, true, 'clear'), 3: () => shadow(0.35), 4: state => pinhole(state, 0.48), 5: () => mirror(-12.5, true, true),
};

/** The child walks round the benches twice, so every activity starts at a fresh one. */
const STAGE_BENCH: Record<LightStage, BenchId> = { travel: 1, sheets: 2, shadow: 3, pinhole: 4, reflect: 5, law: 6, surfaces: 1, many: 2, colours: 3, eye: 4, care: 5, mission: 6 };
export const benchOf = (state: LightState): BenchId => STAGE_BENCH[state.stage];
/** The chalk drawings behind the benches before the lesson starts. */
export const OPENING_CHALK: Partial<Record<BenchId, LightStage>> = { 1: 'travel', 2: 'sheets', 3: 'shadow', 4: 'pinhole', 5: 'reflect' };
/** The rule drawn in chalk behind an activity, once the child has found it. */
export const chalked = (state: LightState, stage: LightStage) => LIGHT_STEPS[stage].some(({ phase, id }) => phase === 'compare' && state.performed.includes(id));

// ------------------------------------------------------------------ knobs
/** Where a knob runs, from the low end of its range to the high end, in its bench's metres. */
export interface Rail { readonly from: Vec3; readonly to: Vec3 }
const FRONT: Rail = { from: [-0.25, DESK, 0.37], to: [0.3, DESK, 0.37] };
const beside = (layout: LayoutId, from: Vec3, to: Vec3): Rail => ({ from: onBench(layout, from), to: onBench(layout, to) });
const cardRail = (card: 0 | 1 | 2) => beside('travel', [TRAVEL.cards[card], 0, 0.295], [TRAVEL.cards[card], 0, 0.135]);
const torchRail = beside('shadow', [-SHADOW.near - 0.1, 0, 0.1], [-SHADOW.far - 0.1, 0, 0.1]);
const treeRail = beside('pinhole', [-0.3, 0, 0.135], [-0.64, 0, 0.135]);
const mirrorRail: Rail = { from: [-0.48, DESK, 0.36], to: [-0.04, DESK, 0.36] };
const RAILS: Record<string, Rail> = {
  'slide-card': cardRail(1), 'card-1': cardRail(0), 'card-2': cardRail(1), 'card-3': cardRail(2),
  'move-torch': torchRail, 'big-shadow': torchRail, 'small-shadow': torchRail, 'fit-shadow': beside('shadow', [0.17, 0, 0.24], [0.51, 0, 0.24]),
  'move-tree': treeRail, 'fit-picture': treeRail,
  'turn-mirror': mirrorRail, 'target-1': mirrorRail, 'target-2': mirrorRail, 'target-3': mirrorRail,
  'swing-box': { from: [-0.12, DESK, 0.24], to: [-0.52, DESK, 0.24] }, 'set-30': { from: [-0.12, DESK, 0.24], to: [-0.52, DESK, 0.24] }, 'set-45': { from: [-0.12, DESK, 0.24], to: [-0.52, DESK, 0.24] },
  'hit-star': { from: [-0.12, DESK, 0.24], to: [-0.52, DESK, 0.24] }, 'close-mirrors': { from: [-0.3, DESK, 0.33], to: [0.2, DESK, 0.33] },
  'feel-dots': { from: [-FINGER, DESK, 0.09], to: [FINGER, DESK, 0.09] }, 'mission-hole': { from: [MISSION.card, DESK, 0.18], to: [MISSION.card, DESK, 0.02] },
  'mission-first': { from: [0.12, DESK, 0.34], to: [-0.38, DESK, 0.34] }, 'mission-second': { from: [0.12, DESK, 0.34], to: [-0.38, DESK, 0.34] }, 'mission-prism': { from: [0.2, DESK, 0.34], to: [-0.3, DESK, 0.34] },
  'turn-prism': { from: [0.12, DESK, 0.34], to: [-0.38, DESK, 0.34] },
  'slide-toy': { from: [0.12, DESK, -MIRROR[1] + 0.08], to: [0.12, DESK, -MIRROR[1] + 0.3] },
};
export const railOf = (id: string): Rail => RAILS[id] ?? FRONT;
export function knobAt(id: string, value: number): Vec3 {
  const step = Object.values(LIGHT_STEPS).flat().find(item => item.id === id);
  const { from, to } = railOf(id);
  if (step?.kind !== 'handle') return from;
  const share = (value - step.range[0]) / (step.range[1] - step.range[0]);
  return [0, 1, 2].map(k => from[k]! + (to[k]! - from[k]!) * share) as unknown as Vec3;
}
/** The thing the arrow points at in a carrying step. */
export const pointedAt = (state: LightState): string | null => {
  const step = currentStep(state);
  return step?.kind === 'carry' && !step.fill ? nextItem(state, step)?.id ?? null : null;
};
/** Where places are filled in order, the arrow points at the next place, so that it never gives the answer away. */
export const pointedPlace = (state: LightState): string | null => {
  const step = currentStep(state);
  return step?.kind === 'carry' && step.fill ? nextSpot(state, step)?.id ?? null : null;
};

// ------------------------------------------------------------------ the results board
export interface Results { readonly heads: readonly string[]; readonly rows: readonly { readonly label: string; readonly cells: readonly (string | null)[]; readonly good: boolean }[] }
interface Reader { readonly step: string; readonly heads: readonly string[]; /** What light did there, and whether it is the row that matters. */ read(value: number, id: string): readonly [readonly string[], boolean] }
const READERS: Partial<Record<LightStage, Reader>> = {
  travel: { step: 'slide-card', heads: ['Card', 'The light'], read: v => (throughCards([0, v, 0]).end === 'screen' ? [['Reaches the screen'], true] : [['Stops at the card'], false]) },
  sheets: { step: 'try-sheets', heads: ['Sheet', 'The toy', 'The light'], read: (_, id) => { const { toy, light } = SHEET_FACTS[id as Sheet]; return [[toy, light], false]; } },
  shadow: { step: 'move-torch', heads: ['Torch', 'Shadow'], read: v => [[`${shadowCm(v)} cm tall`], false] },
  pinhole: { step: 'move-tree', heads: ['Tree', 'Its picture'], read: v => [[`${pictureCm(v)} cm tall`], false] },
  law: { step: 'swing-box', heads: ['Angle', 'Comes in', 'Goes out'], read: v => [[`${Math.round(v)}°`, `${lawPath(v).out}°`], false] },
  surfaces: { step: 'try-surfaces', heads: ['Surface', 'The rays'], read: (_, id) => [[SLAB_FACTS[id as Slab].rays], false] },
  many: { step: 'close-mirrors', heads: ['Mirrors', 'Toys in the mirrors'], read: v => [[`${picturesAt(clickTo(v)).length}`], false] },
  colours: { step: 'turn-prism', heads: ['Prism', 'On the screen'], read: v => [[prismSays(v)], prismSays(v) === 'Seven colours'] },
  eye: { step: 'change-light', heads: ['Light', 'A real pupil'], read: v => [[`${pupilMm(v)} mm wide`], false] },
  reflect: { step: 'turn-mirror', heads: ['Mirror', 'The light'], read: v => [[goesTo(v)], false] },
};
export function resultsOf(state: LightState): Results | null {
  const reader = READERS[state.stage];
  const steps = LIGHT_STEPS[state.stage];
  const index = reader ? steps.findIndex(({ id }) => id === reader.step) : -1;
  if (!reader || index < 0 || state.progress[state.stage] < index) return null;
  const step = steps[index]!;
  const places = step.kind === 'carry' ? step.items : step.kind === 'handle' ? step.visit! : [];
  return {
    heads: reader.heads,
    rows: places.map(({ id, label }) => {
      const value = seenAt(state, step.id, id);
      const [cells, good] = value === undefined ? [reader.heads.slice(1).map(() => null), false] : reader.read(value, id);
      return { label, cells, good };
    }),
  };
}
