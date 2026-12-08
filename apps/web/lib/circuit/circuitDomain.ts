/**
 * Pure circuit rules for the Electric Current lab. No three.js, no timers: given what is on the bench,
 * say whether current flows, how fast the beads move and where the first gap is.
 */

export type Terminal = 'battery+' | 'battery-' | 'switchA' | 'switchB' | 'bulbA' | 'bulbB';
export type Part = 'battery' | 'switch' | 'bulb';
export type WireId = 'A' | 'B' | 'C';
export interface WireLink { readonly wire: WireId; readonly ends: readonly [Terminal | null, Terminal | null] }
export interface BuildInput { readonly placed: readonly Part[]; readonly wires: readonly WireLink[]; readonly switchClosed: boolean }
export type CurrentLevel = 0 | 1 | 2 | 3;
export interface CircuitResult {
  readonly status: 'closed' | 'open' | 'short';
  /** Bead speed: 0 still … 3 fast. */
  readonly level: CurrentLevel;
  readonly bulbLit: boolean;
  /** Wires whose beads move. */
  readonly flowingWires: readonly WireId[];
  /** The first problem, for Pixi and the pulse. */
  readonly gapAt: Terminal | 'switch' | Part | null;
}

export class CircuitInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CircuitInputError';
  }
}

const PARTS: readonly Part[] = ['battery', 'switch', 'bulb'];
const WIRE_IDS: readonly WireId[] = ['A', 'B', 'C'];
/** Also the order in which an empty terminal is reported as the gap. */
const TERMINAL_ORDER: readonly Terminal[] = ['battery+', 'switchA', 'switchB', 'bulbA', 'bulbB', 'battery-'];

const OPEN = (gapAt: CircuitResult['gapAt']): CircuitResult =>
  ({ status: 'open', level: 0, bulbLit: false, flowingWires: [], gapAt });

interface Edge { readonly a: Terminal; readonly b: Terminal; readonly wire: WireId | null; readonly load: boolean }

function validate(input: BuildInput): void {
  for (const part of input.placed) {
    if (!PARTS.includes(part)) throw new CircuitInputError(`unknown part: ${String(part)}`);
  }
  const seen = new Set<WireId>();
  for (const link of input.wires) {
    if (!WIRE_IDS.includes(link.wire)) throw new CircuitInputError(`unknown wire: ${String(link.wire)}`);
    if (seen.has(link.wire)) throw new CircuitInputError(`duplicate wire: ${link.wire}`);
    seen.add(link.wire);
    for (const end of link.ends) {
      if (end !== null && !TERMINAL_ORDER.includes(end)) throw new CircuitInputError(`unknown terminal: ${String(end)}`);
    }
    if (link.ends[0] !== null && link.ends[0] === link.ends[1]) {
      throw new CircuitInputError(`wire ${link.wire} has both ends on ${link.ends[0]}`);
    }
  }
}

function edgesOf(input: BuildInput, switchClosed: boolean): Edge[] {
  const edges: Edge[] = [];
  for (const { wire, ends: [a, b] } of input.wires) {
    if (a !== null && b !== null) edges.push({ a, b, wire, load: false });
  }
  if (input.placed.includes('switch') && switchClosed) edges.push({ a: 'switchA', b: 'switchB', wire: null, load: false });
  if (input.placed.includes('bulb')) edges.push({ a: 'bulbA', b: 'bulbB', wire: null, load: true });
  return edges;
}

/** Breadth-first path from battery+ to battery-, as the list of edges walked, or null. */
function path(edges: readonly Edge[]): Edge[] | null {
  const via = new Map<Terminal, Edge | null>([['battery+', null]]);
  const queue: Terminal[] = ['battery+'];
  while (queue.length > 0) {
    const at = queue.shift()!;
    if (at === 'battery-') break;
    for (const edge of edges) {
      const next = edge.a === at ? edge.b : edge.b === at ? edge.a : null;
      if (next === null || via.has(next)) continue;
      via.set(next, edge);
      queue.push(next);
    }
  }
  if (!via.has('battery-')) return null;
  const walked: Edge[] = [];
  for (let at: Terminal = 'battery-'; via.get(at); ) {
    const edge: Edge = via.get(at)!;
    walked.unshift(edge);
    at = edge.a === at ? edge.b : edge.a;
  }
  return walked;
}

const wiresOn = (walked: readonly Edge[]): WireId[] =>
  walked.flatMap(edge => (edge.wire === null ? [] : [edge.wire]));

function loopStatus(input: BuildInput, switchClosed: boolean): CircuitResult | null {
  const edges = edgesOf(input, switchClosed);
  const bypass = path(edges.filter(edge => !edge.load));
  if (bypass) return { status: 'short', level: 3, bulbLit: false, flowingWires: wiresOn(bypass), gapAt: null };
  const loop = path(edges);
  if (loop) return { status: 'closed', level: 2, bulbLit: true, flowingWires: wiresOn(loop), gapAt: null };
  return null;
}

export function evaluateBuild(input: BuildInput): CircuitResult {
  validate(input);
  const missing = PARTS.find(part => !input.placed.includes(part));
  if (missing === 'battery') return OPEN('battery');
  const result = loopStatus(input, input.switchClosed);
  if (result) return result;
  if (missing) return OPEN(missing);
  if (!input.switchClosed && loopStatus(input, true)?.status === 'closed') return OPEN('switch');
  const used = new Set(input.wires.flatMap(link => link.ends.filter((end): end is Terminal => end !== null)));
  return OPEN(TERMINAL_ORDER.find(terminal => !used.has(terminal)) ?? null);
}

/** Station 3 and the other fixed rigs light the bulb through all three leads. */
const LIT = (level: CurrentLevel): CircuitResult =>
  ({ status: 'closed', level, bulbLit: true, flowingWires: WIRE_IDS, gapAt: null });

export type Sample = 'copper' | 'aluminium' | 'steel' | 'plastic' | 'rubber' | 'wood' | 'glass';
export const SAMPLES: readonly Sample[] = ['copper', 'aluminium', 'steel', 'plastic', 'rubber', 'wood', 'glass'];
const CONDUCTORS: ReadonlySet<Sample> = new Set(['copper', 'aluminium', 'steel']);

export function isConductor(sample: Sample): boolean {
  return CONDUCTORS.has(sample);
}

export function evaluateTester(sample: Sample | null): CircuitResult {
  return sample !== null && isConductor(sample) ? LIT(2) : OPEN(null);
}

export type TorchPart = 'cells' | 'strip' | 'button' | 'bulb';
export type TorchFault = 'cell' | 'contact' | 'bulb';
export const TORCH_PARTS: readonly TorchPart[] = ['cells', 'strip', 'button', 'bulb'];
/** Station 4's three torches, one fault each, in this order. */
export const TORCH_ROUNDS: readonly TorchFault[] = ['cell', 'contact', 'bulb'];
export const FAULT_PART: Record<TorchFault, TorchPart> = { cell: 'cells', contact: 'strip', bulb: 'bulb' };
/**
 * How many of the torch's three bead paths show beads, counted from the cell's + end (the wiring of a real torch:
 * cell + → bulb → strip → switch → strip → spring → cells). A flat cell pushes nothing; a broken bulb stops them at
 * the bulb (path 1); a loose strip stops them at its gap (paths 1–2).
 */
const TORCH_BEADS: Record<TorchFault, 0 | 1 | 2> = { cell: 0, bulb: 1, contact: 2 };

/** Station 4: the see-through torch, switched on or off, with at most one fault. */
export function evaluateTorch(on: boolean, fault: TorchFault | null): CircuitResult & { readonly beadPaths: 0 | 1 | 2 | 3 } {
  if (!on) return { ...OPEN(null), beadPaths: 0 };
  if (fault !== null) return { ...OPEN(null), beadPaths: TORCH_BEADS[fault] };
  return { ...LIT(3), beadPaths: 3 };
}

/** Station 1's big loop and the station 5 electromagnet: on or off at the switch. */
export function evaluateBigLoop(on: boolean): CircuitResult {
  return on ? LIT(2) : OPEN('switch');
}
