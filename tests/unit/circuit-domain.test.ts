import { describe, expect, it } from 'vitest';
import {
  CircuitInputError,
  SAMPLES,
  evaluateBigLoop,
  evaluateBuild,
  evaluateTester,
  evaluateTorch,
  isConductor,
  type BuildInput,
  type Terminal,
  type WireLink,
} from '../../apps/web/lib/circuit/circuitDomain';

const ALL_PARTS = ['battery', 'switch', 'bulb'] as const;

function wire(id: WireLink['wire'], a: Terminal | null, b: Terminal | null): WireLink {
  return { wire: id, ends: [a, b] };
}

const LOOP: BuildInput = {
  placed: ALL_PARTS,
  wires: [wire('A', 'battery+', 'switchA'), wire('B', 'switchB', 'bulbA'), wire('C', 'bulbB', 'battery-')],
  switchClosed: true,
};

describe('evaluateBuild', () => {
  it('closes for every valid loop orientation', () => {
    const orientations: WireLink[][] = [
      LOOP.wires as WireLink[],
      [wire('A', 'switchB', 'battery+'), wire('B', 'bulbB', 'switchA'), wire('C', 'battery-', 'bulbA')],
      [wire('A', 'battery-', 'switchA'), wire('B', 'switchB', 'bulbB'), wire('C', 'bulbA', 'battery+')],
      [wire('A', 'battery+', 'bulbA'), wire('B', 'bulbB', 'switchA'), wire('C', 'switchB', 'battery-')],
    ];
    for (const wires of orientations) {
      const result = evaluateBuild({ ...LOOP, wires });
      expect(result).toMatchObject({ status: 'closed', level: 2, bulbLit: true, gapAt: null });
      expect([...result.flowingWires].sort()).toEqual(['A', 'B', 'C']);
    }
  });

  it('each missing wire opens the loop and names the gap', () => {
    const gaps: Record<string, Terminal> = { A: 'battery+', B: 'switchB', C: 'bulbB' };
    for (const [missing, gap] of Object.entries(gaps)) {
      const wires = LOOP.wires.filter(link => link.wire !== missing);
      expect(evaluateBuild({ ...LOOP, wires }), missing).toEqual({
        status: 'open', level: 0, bulbLit: false, flowingWires: [], gapAt: gap,
      });
    }
    // A wire picked up but only one end placed still leaves its far terminal empty.
    const half = evaluateBuild({ ...LOOP, wires: [LOOP.wires[0], LOOP.wires[1], wire('C', 'bulbB', null)] });
    expect(half).toMatchObject({ status: 'open', gapAt: 'battery-' });
  });

  it("open switch gives gapAt 'switch'", () => {
    expect(evaluateBuild({ ...LOOP, switchClosed: false })).toEqual({
      status: 'open', level: 0, bulbLit: false, flowingWires: [], gapAt: 'switch',
    });
  });

  it('missing part gives gapAt that part', () => {
    expect(evaluateBuild({ ...LOOP, placed: ['switch', 'bulb'] }).gapAt).toBe('battery');
    expect(evaluateBuild({ ...LOOP, placed: ['battery', 'bulb'] }).gapAt).toBe('switch');
    expect(evaluateBuild({ ...LOOP, placed: ['battery', 'switch'] }).gapAt).toBe('bulb');
    expect(evaluateBuild({ ...LOOP, placed: [] }).gapAt).toBe('battery');
    expect(evaluateBuild({ ...LOOP, placed: ['battery', 'switch'] }).status).toBe('open');
  });

  it('wire from battery+ to battery- is a short, bulb off, level 3, only that wire flows', () => {
    const result = evaluateBuild({
      ...LOOP,
      wires: [wire('A', 'battery+', 'battery-'), wire('B', 'switchB', 'bulbA'), wire('C', 'bulbB', 'switchA')],
    });
    expect(result).toEqual({ status: 'short', level: 3, bulbLit: false, flowingWires: ['A'], gapAt: null });
  });

  it('a wire across the bulb shorts the battery through the switch', () => {
    const result = evaluateBuild({
      ...LOOP,
      wires: [wire('A', 'battery+', 'switchA'), wire('B', 'switchB', 'battery-'), wire('C', 'bulbA', 'bulbB')],
    });
    expect(result).toMatchObject({ status: 'short', level: 3, bulbLit: false });
    expect([...result.flowingWires].sort()).toEqual(['A', 'B']);
  });

  it('two wire ends on one terminal still conduct', () => {
    const result = evaluateBuild({
      ...LOOP,
      wires: [wire('A', 'battery+', 'switchA'), wire('B', 'switchA', 'bulbB'), wire('C', 'bulbA', 'battery-')],
    });
    expect(result).toMatchObject({ status: 'closed', level: 2, bulbLit: true });
    expect([...result.flowingWires].sort()).toEqual(['A', 'B', 'C']);
  });

  it('rejects unknown terminal and self-looped wire with CircuitInputError', () => {
    expect(() => evaluateBuild({ ...LOOP, wires: [wire('A', 'battery+', 'lamp' as Terminal)] }))
      .toThrow(CircuitInputError);
    expect(() => evaluateBuild({ ...LOOP, wires: [wire('A', 'bulbA', 'bulbA')] })).toThrow(CircuitInputError);
    expect(() => evaluateBuild({ ...LOOP, wires: [LOOP.wires[0], LOOP.wires[0]] })).toThrow(CircuitInputError);
    expect(() => evaluateBuild({ ...LOOP, placed: ['battery', 'motor' as 'bulb'] })).toThrow(CircuitInputError);
  });

  it('same input gives the same result', () => {
    expect(evaluateBuild(LOOP)).toEqual(evaluateBuild(LOOP));
    const open = { ...LOOP, switchClosed: false };
    expect(evaluateBuild(open)).toEqual(evaluateBuild(open));
  });
});

describe('station circuits', () => {
  it('samples', () => {
    expect([...SAMPLES].sort()).toEqual(['aluminium', 'copper', 'glass', 'plastic', 'rubber', 'steel', 'wood']);
    for (const sample of ['copper', 'aluminium', 'steel'] as const) {
      expect(isConductor(sample)).toBe(true);
      expect(evaluateTester(sample)).toMatchObject({ status: 'closed', level: 2, bulbLit: true });
    }
    for (const sample of ['plastic', 'rubber', 'wood', 'glass'] as const) {
      expect(isConductor(sample)).toBe(false);
      expect(evaluateTester(sample)).toMatchObject({ status: 'open', level: 0, bulbLit: false, flowingWires: [] });
    }
    expect(evaluateTester(null)).toMatchObject({ status: 'open', level: 0, bulbLit: false });
  });

  it('big loop', () => {
    expect(evaluateBigLoop(true)).toMatchObject({ status: 'closed', level: 2, bulbLit: true });
    expect(evaluateBigLoop(false)).toMatchObject({ status: 'open', level: 0, bulbLit: false, flowingWires: [] });
  });
});

describe('evaluateTorch', () => {
  it('off: dark, no beads', () => {
    expect(evaluateTorch(false, null)).toMatchObject({ status: 'open', bulbLit: false, level: 0, beadPaths: 0 });
    expect(evaluateTorch(false, 'contact')).toMatchObject({ status: 'open', bulbLit: false, level: 0, beadPaths: 0 });
  });

  it('on with a flat cell: no beads anywhere', () => {
    expect(evaluateTorch(true, 'cell')).toMatchObject({ status: 'open', bulbLit: false, level: 0, beadPaths: 0 });
  });

  it('on with a loose contact: beads up to the strip gap (paths 1–2)', () => {
    expect(evaluateTorch(true, 'contact')).toMatchObject({ status: 'open', bulbLit: false, level: 0, beadPaths: 2 });
  });

  it('on with a broken bulb: beads up to the bulb (path 1)', () => {
    expect(evaluateTorch(true, 'bulb')).toMatchObject({ status: 'open', bulbLit: false, level: 0, beadPaths: 1 });
  });

  it('on with nothing wrong: lit, beads all round', () => {
    expect(evaluateTorch(true, null)).toMatchObject({ status: 'closed', bulbLit: true, level: 3, beadPaths: 3, gapAt: null });
  });
});
