import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { EASE_SECONDS, SPEED_BY_LEVEL, createCurrentFlow, pathFromExtras } from '../../apps/web/lib/circuit/currentFlow';

const line = (length: number, z = 0) => [new THREE.Vector3(0, 1, z), new THREE.Vector3(length, 1, z)];

function positions(mesh: THREE.Object3D): THREE.Vector3[] {
  const instanced = mesh as THREE.InstancedMesh;
  const matrix = new THREE.Matrix4();
  return Array.from({ length: instanced.count }, (_, i) => {
    instanced.getMatrixAt(i, matrix);
    return new THREE.Vector3().setFromMatrixPosition(matrix);
  });
}

function setup(reducedMotion = false) {
  const parent = new THREE.Group();
  const flow = createCurrentFlow(parent, { reducedMotion });
  const run = (seconds: number) => {
    for (let t = 0; t < seconds - 1e-9; t += 1 / 60) flow.update(1 / 60);
  };
  const [beads, arrows, glow] = flow.drawObjects as [THREE.Object3D, THREE.Object3D, THREE.Object3D];
  return { parent, flow, run, beads: beads!, arrows: arrows!, glow: glow! };
}

/** Distance each bead moved; beads that wrapped to the start of the line are left out. */
const moved = (before: THREE.Vector3[], after: THREE.Vector3[]) =>
  before.map((p, i) => after[i]!.x - p.x).filter(d => d >= 0);

describe('current flow', () => {
  it('pathFromExtras converts Y-up and rejects bad lengths', () => {
    expect(pathFromExtras([0, 1, 2, 3, 4, 5])).toEqual([new THREE.Vector3(0, 1, 2), new THREE.Vector3(3, 4, 5)]);
    expect(() => pathFromExtras([0, 1, 2])).toThrow();
    expect(() => pathFromExtras([0, 1, 2, 3, 4, 5, 6])).toThrow();
    expect(() => pathFromExtras([0, 1, 2, 3, Number.NaN, 5])).toThrow();
  });

  it('speeds are fixed by level', () => {
    expect(SPEED_BY_LEVEL).toEqual({ 0: 0, 1: 0.05, 2: 0.1, 3: 0.18 });
    expect(EASE_SECONDS).toBe(0.25);
  });

  it('beads all stop within EASE_SECONDS of setLevel 0 and all restart together', () => {
    const { flow, run, beads } = setup();
    flow.setLoop('wire', [line(10)]);
    flow.setLevel('wire', 2);
    run(1);
    flow.setLevel('wire', 0);
    run(EASE_SECONDS + 1 / 60);
    const stopped = positions(beads);
    run(1);
    expect(positions(beads)).toEqual(stopped);

    flow.setLevel('wire', 2);
    run(0.5);
    const distances = moved(stopped, positions(beads));
    expect(distances.length).toBeGreaterThan(80); // 142 markers, a third of them arrows
    expect(distances[0]).toBeGreaterThan(0.01);
    for (const d of distances) expect(d).toBeCloseTo(distances[0]!, 5); // instance matrices are float32
  });

  it('level 3 moves beads faster than level 1 over the same time', () => {
    const slow = setup();
    const fast = setup();
    for (const [{ flow }, level] of [[slow, 1], [fast, 3]] as const) {
      flow.setLoop('wire', [line(10)]);
      flow.setLevel('wire', level);
      flow.update(0);
    }
    const before = [positions(slow.beads), positions(fast.beads)];
    slow.run(1);
    fast.run(1);
    expect(moved(before[1]!, positions(fast.beads))[0]).toBeGreaterThan(moved(before[0]!, positions(slow.beads))[0]! * 2);
  });

  it('a resume after 10 s hidden advances beads by at most one frame', () => {
    const { flow, run, beads } = setup();
    flow.setLoop('wire', [line(10)]);
    flow.setLevel('wire', 3);
    run(1);
    const before = positions(beads);
    flow.update(10);
    const step = moved(before, positions(beads))[0]!;
    expect(step).toBeGreaterThan(0);
    expect(step).toBeLessThanOrEqual(SPEED_BY_LEVEL[3] / 30 + 1e-5);
  });

  it('all loops share two instanced meshes regardless of loop count', () => {
    const { parent, flow, beads, arrows } = setup();
    for (let i = 0; i < 6; i += 1) {
      flow.setLoop(`wire-${i}`, [line(1, i)]);
      flow.setLevel(`wire-${i}`, 2);
    }
    flow.update(1 / 60);
    expect(flow.drawObjects).toHaveLength(3);
    expect(beads).toBeInstanceOf(THREE.InstancedMesh);
    expect(arrows).toBeInstanceOf(THREE.InstancedMesh);
    expect(parent.children).toHaveLength(3);
    // 1 m at 0.07 m spacing is 14 markers per loop, every third an arrow.
    expect((beads as THREE.InstancedMesh).count + (arrows as THREE.InstancedMesh).count).toBe(6 * 14);
    expect((arrows as THREE.InstancedMesh).count).toBe(6 * 4);
  });

  it('a hidden loop draws nothing', () => {
    const { flow, beads, glow } = setup();
    flow.setLoop('wire', [line(1)]);
    flow.setLevel('wire', 2);
    flow.setVisible('wire', false);
    flow.update(1 / 60);
    expect((beads as THREE.InstancedMesh).count).toBe(0);
    expect(glow.visible).toBe(false);
  });

  it('reduced motion: positions never change, glow line shows when level > 0', () => {
    const { flow, run, beads, glow } = setup(true);
    flow.setLoop('wire', [line(10)]);
    flow.update(1 / 60);
    expect(glow.visible).toBe(false);
    const still = positions(beads);
    flow.setLevel('wire', 3);
    run(2);
    expect(positions(beads)).toEqual(still);
    expect(glow.visible).toBe(true);
    flow.setLevel('wire', 0);
    flow.update(1 / 60);
    expect(glow.visible).toBe(false);
  });

  it('segments join in order and a jump between them has no length', () => {
    const { flow, beads, arrows } = setup();
    flow.setLoop('wire', [line(0.7), [new THREE.Vector3(5, 1, 0), new THREE.Vector3(5.7, 1, 0)]]);
    flow.update(1 / 60);
    const all = [...positions(beads), ...positions(arrows)];
    expect(all).toHaveLength(20);
    for (const p of all) expect(p.x < 0.7 + 1e-9 || p.x > 5 - 1e-9).toBe(true);
  });

  it('arrows point along the path tangent (dot product > 0.99)', () => {
    const { flow, arrows } = setup();
    const tangent = new THREE.Vector3(1, 0, 1).normalize();
    flow.setLoop('wire', [[new THREE.Vector3(0, 1, 0), new THREE.Vector3(2, 1, 2)]]);
    flow.setLevel('wire', 1);
    flow.update(1 / 60);
    const instanced = arrows as THREE.InstancedMesh;
    expect(instanced.count).toBeGreaterThan(0);
    const matrix = new THREE.Matrix4();
    for (let i = 0; i < instanced.count; i += 1) {
      instanced.getMatrixAt(i, matrix);
      const up = new THREE.Vector3(0, 1, 0).transformDirection(matrix);
      expect(up.dot(tangent)).toBeGreaterThan(0.99);
    }
  });
});
