import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PARTICLE_POOL, createParticleSystem } from '../../apps/web/lib/combustionParticles';

const run = (system: ReturnType<typeof createParticleSystem>, seconds: number, step = 1 / 60) => {
  for (let t = 0; t < seconds; t += step) system.update(step);
};
function livePositions(system: ReturnType<typeof createParticleSystem>) {
  const position = system.object.geometry.getAttribute('position');
  const alpha = system.object.geometry.getAttribute('aAlpha');
  const out: THREE.Vector3[] = [];
  for (let i = 0; i < position.count; i += 1) {
    if (alpha.getX(i) > 0) out.push(new THREE.Vector3(position.getX(i), position.getY(i), position.getZ(i)));
  }
  return out;
}

describe('combustion particles', () => {
  it('pool never exceeds 600', () => {
    const system = createParticleSystem({ reducedMotion: false });
    (['soot', 'steam', 'wisp', 'air', 'ember'] as const).forEach((kind, i) =>
      system.addEmitter(kind, { kind, origin: new THREE.Vector3(i, 0, 0), rate: 100 }));
    for (let t = 0; t < 20; t += 0.05) {
      system.update(0.05);
      expect(system.liveCount()).toBeLessThanOrEqual(PARTICLE_POOL);
    }
    expect(PARTICLE_POOL).toBe(600);
    expect(system.liveCount()).toBeGreaterThan(100);
  });

  it('soot stays inside its bounds', () => {
    const system = createParticleSystem({ reducedMotion: false });
    const bounds = new THREE.Box3(new THREE.Vector3(-0.1, 1.2, -0.1), new THREE.Vector3(0.1, 1.4, 0.1));
    system.addEmitter('soot', { kind: 'soot', origin: new THREE.Vector3(0, 1.25, 0), rate: 30, bounds });
    for (let t = 0; t < 10; t += 0.05) {
      system.update(0.05);
      for (const p of livePositions(system)) expect(bounds.containsPoint(p)).toBe(true);
    }
    expect(system.liveCount()).toBeGreaterThan(0);
  });

  it('inactive emitters drain to zero', () => {
    const system = createParticleSystem({ reducedMotion: false });
    system.addEmitter('steam', { kind: 'steam', origin: new THREE.Vector3(), rate: 20 });
    run(system, 2);
    expect(system.liveCount()).toBeGreaterThan(0);
    system.setActive('steam', false);
    run(system, 4);
    expect(system.liveCount()).toBe(0);
  });

  it('a burst emits a one-off puff even from an inactive emitter', () => {
    const system = createParticleSystem({ reducedMotion: false });
    system.addEmitter('wisp', { kind: 'wisp', origin: new THREE.Vector3(), rate: 0 });
    system.setActive('wisp', false);
    system.burst('wisp', 12);
    system.update(0.01);
    expect(system.liveCount()).toBe(12);
    run(system, 2);
    expect(system.liveCount()).toBe(0);
  });

  it('reduced motion spawns nothing', () => {
    const system = createParticleSystem({ reducedMotion: true });
    system.addEmitter('steam', { kind: 'steam', origin: new THREE.Vector3(), rate: 50 });
    system.burst('steam', 10);
    run(system, 2);
    expect(system.liveCount()).toBe(0);
  });
});
