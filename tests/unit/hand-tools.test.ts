import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { createHands, type Tool } from '../../apps/web/lib/hands/handTools';

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const pose = (position: THREE.Vector3, quaternion = new THREE.Quaternion()) => ({ position, quaternion });
function setup(button: number | null = null) {
  const camera = new THREE.PerspectiveCamera(60, 1, 0.01, 50);
  camera.position.set(0, 1.5, 0);
  camera.updateMatrixWorld(true);
  const [left, right] = [new THREE.Group(), new THREE.Group()] as unknown as THREE.XRTargetRaySpace[];
  const tool = (id: string, at: THREE.Vector3): Tool => {
    const object = new THREE.Group();
    object.position.copy(at);
    return { id, object, grip: v(0, 0, 0), size: 0.05, loose: { inHand: pose(v(0, 0, -0.1)), home: pose(at.clone()) } };
  };
  const [mirror, umbrella] = [tool('mirror', v(0, 1.2, -0.5)), tool('umbrella', v(0.4, 1.2, -0.5))];
  const onLetGo = vi.fn();
  const hands = createHands({ camera, controllers: [left!, right!], reducedMotion: true, onLetGo, button: () => button });
  hands.setTools([mirror, umbrella]);
  left!.position.set(5, 5, 5);
  const send = (space: THREE.Object3D, type: string, data?: object) => space.dispatchEvent({ type, data } as never);
  const step = () => hands.update(0.02, true);
  return { left: left!, right: right!, mirror, umbrella, hands, send, step, onLetGo };
}

describe('holding things', () => {
  it('comes into the hand by its handle, and turns with the wrist', () => {
    const { right, mirror, hands, send, step } = setup();
    right.position.set(0.05, 1.2, -0.45);
    send(right, 'selectstart');
    expect(hands.held).toBe(mirror);
    step();
    expect(mirror.object.position.distanceTo(v(0.05, 1.2, -0.55))).toBeLessThan(1e-6);
    right.position.x += 0.1;
    right.rotation.y = Math.PI / 2;
    step();
    expect(mirror.object.rotation.y).toBeCloseTo(Math.PI / 2, 5);
    // 10 cm ahead of the hand, which now points left.
    expect(mirror.object.position.distanceTo(v(0.05, 1.2, -0.45))).toBeLessThan(1e-6);
  });
  it('brings a far thing to the hand by pointing, by trigger or by grip', () => {
    for (const button of ['select', 'squeeze']) {
      const { right, mirror, hands, send, step } = setup();
      right.position.set(0, 1.2, 1);
      send(right, `${button}start`);
      step();
      expect(hands.held).toBe(mirror);
      expect(mirror.object.position.distanceTo(v(0, 1.2, 0.9))).toBeLessThan(1e-6);
    }
  });
  it('lets go only when the button that took it is released', () => {
    const { right, mirror, hands, send } = setup();
    right.position.set(0, 1.2, -0.5);
    send(right, 'selectstart');
    send(right, 'squeezestart');
    send(right, 'squeezeend');
    expect(hands.held).toBe(mirror);
    send(right, 'selectend');
    expect(hands.held).toBeNull();
  });
  it('lets the other hand take over, and the first hand cannot drop it any more', () => {
    const { left, right, mirror, hands, send } = setup();
    right.position.set(0, 1.2, -0.5);
    left.position.set(0, 1.2, -0.5);
    send(right, 'selectstart');
    send(left, 'selectstart');
    send(right, 'selectend');
    expect(hands.held).toBe(mirror);
    send(left, 'selectend');
    expect(hands.held).toBeNull();
  });
  it('drops the thing when a controller goes to sleep, and stays still while it cannot be seen', () => {
    const { right, mirror, hands, send, step } = setup();
    right.position.set(0, 1.2, -0.5);
    send(right, 'selectstart');
    right.visible = false;
    right.position.set(3, 3, 3);
    step();
    expect(mirror.object.position.x).toBeCloseTo(0, 6);
    send(right, 'disconnected');
    expect(hands.held).toBeNull();
    right.visible = true;
    step();
    expect(mirror.object.position.x).toBeCloseTo(0, 6);
  });
  it('sends a thing home when it is thrown away, and leaves it in the air when it is close', () => {
    const { right, mirror, send, step } = setup();
    right.position.set(0, 1.2, -0.5);
    send(right, 'selectstart');
    right.position.set(0.2, 1.3, -0.4);
    step();
    send(right, 'selectend');
    expect(mirror.object.position.x).toBeCloseTo(0.2, 6);
    send(right, 'selectstart');
    right.position.set(0, 1.2, -4);
    step();
    send(right, 'selectend');
    expect(mirror.object.position.distanceTo(v(0, 1.2, -0.5))).toBeLessThan(1e-6);
  });
  it('prefers the thing within reach to the thing pointed at', () => {
    const { right, umbrella, hands, send } = setup();
    right.position.set(0.4, 1.2, -0.42);
    right.lookAt(v(-0.4, 1.2, -0.34)); // points at the mirror's side of the world
    send(right, 'selectstart');
    expect(hands.held).toBe(umbrella);
  });
  it('gives the trigger to the nearer of a thing and a button, and the grip always to things', () => {
    for (const [button, taken] of [[0.4, false], [3, true]] as const) {
      const { right, mirror, hands, send } = setup(button);
      right.position.set(0, 1.2, 0.5);
      send(right, 'selectstart');
      expect(hands.held).toBe(taken ? mirror : null);
      expect(hands.busy(right)).toBe(taken);
      send(right, 'selectend');
      send(right, 'squeezestart');
      expect(hands.held).toBe(mirror);
    }
    const first = setup(0);
    first.right.position.set(0, 1.2, -0.45);
    first.send(first.right, 'selectstart');
    expect(first.hands.held, 'a button that comes first').toBeNull();
    // Only near the line to the mirror, and right on a button behind it.
    const { right, hands, send } = setup(3);
    right.position.set(0.07, 1.2, 0.5);
    send(right, 'selectstart');
    expect(hands.held).toBeNull();
    expect(hands.busy(right)).toBe(false);
  });
  it('never takes from the other hand by pointing', () => {
    const { left, right, mirror, hands, send, step } = setup();
    right.position.set(0, 1.2, -0.5);
    send(right, 'selectstart');
    step();
    left.position.set(0, 1.2, 1);
    send(left, 'selectstart');
    send(left, 'selectend');
    expect(hands.held).toBe(mirror);
  });
  it('takes a thing even when the squeeze comes a moment early', () => {
    const { right, mirror, hands, send, step } = setup();
    right.position.set(0, 1.9, -0.5);
    send(right, 'selectstart');
    expect(hands.held).toBeNull();
    step();
    right.position.y = 1.22;
    for (let i = 0; i < 12; i += 1) step();
    expect(hands.held).toBe(mirror);
  });
  it('does not take what a fast hand only passes on its way', () => {
    const { right, umbrella, hands, send, step } = setup();
    // From the left, past the mirror, to the umbrella: 1 m a second, squeezing just as it passes the mirror.
    for (let i = 0; i <= 30; i += 1) {
      right.position.set(-0.2 + i * 0.02, 1.2, -0.5);
      step();
      if (i === 10) send(right, 'squeezestart');
      if (i < 30) expect(hands.held).toBeNull();
    }
    for (let i = 0; i < 6; i += 1) step();
    expect(hands.held).toBe(umbrella);
  });
  it('brings back what was put down behind the child or too low, but not what is in view', () => {
    for (const [x, y, z, back] of [[0, 1.3, 0.4, true], [0, 0.75, -0.4, true], [0.1, 1.3, -0.6, false]] as const) {
      const { right, mirror, hands, send } = setup();
      right.position.set(0, 1.2, -0.5);
      send(right, 'selectstart');
      right.position.set(x, y, z + 0.1);
      hands.update(0.02, true);
      send(right, 'selectend');
      for (let i = 0; i < 25; i += 1) hands.update(0.1, true);
      expect(mirror.object.position.distanceTo(v(0, 1.2, -0.5)) < 0.01, `${x} ${y} ${z}`).toBe(back);
    }
  });
});
