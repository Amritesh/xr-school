import { describe, expect, it } from 'vitest';
import { energy, fly, LAP, launch, PUSHES, START, SUN_EDGE, type Flight } from '../../apps/web/lib/solar/orbitPhysics';

const away = ({ x, y }: Flight) => Math.hypot(x, y);
const watch = (flight: Flight, seconds: number) => { let [near, far] = [Infinity, 0]; for (let t = 0; t < seconds && !flight.end; t += 1 / 60) { fly(flight, 1 / 60); near = Math.min(near, away(flight)); far = Math.max(far, away(flight)); } return { near, far }; };

describe('Earth and the pull of the Sun', () => {
  it('falls in when it is still or pushed too slowly', () => {
    for (const share of [0, PUSHES.slow]) { const flight = launch(share); watch(flight, 20); expect(flight.end, String(share)).toBe('in'); }
  });
  it('leaves for ever when it is pushed too fast', () => {
    const flight = launch(PUSHES.fast);
    expect(energy(flight)).toBeGreaterThan(0);
    watch(flight, 20);
    expect(flight.end).toBe('away');
    expect(flight.turned, 'its path still bends').toBeGreaterThan(0.3);
  });
  it('goes round at the right speed, lap after lap, in the time it should take', () => {
    const flight = launch(PUSHES.medium);
    const { near, far } = watch(flight, LAP * 5);
    expect(flight.end).toBeNull();
    expect(near).toBeGreaterThan(START * 0.995);
    expect(far).toBeLessThan(START * 1.005);
    expect(flight.turned / (Math.PI * 2)).toBeCloseTo(5, 1);
  });
  it('goes dead straight, and no faster, once gravity is off', () => {
    const flight = launch(PUSHES.medium);
    watch(flight, 2);
    const [x, y, vx, vy] = [flight.x, flight.y, flight.vx, flight.vy];
    flight.gravity = false;
    fly(flight, 1);
    expect([flight.vx, flight.vy]).toEqual([vx, vy]);
    expect((flight.x - x) * vy - (flight.y - y) * vx).toBeCloseTo(0, 6);
  });
  it('keeps its energy, and does not depend on how fast the device draws', () => {
    const [smooth, rough] = [launch(0.8), launch(0.8)];
    const start = energy(smooth);
    for (let i = 0; i < 240; i += 1) fly(smooth, 1 / 120);
    for (let i = 0; i < 20; i += 1) fly(rough, 1 / 10);
    expect(energy(smooth)).toBeCloseTo(start, 2);
    expect(Math.hypot(smooth.x - rough.x, smooth.y - rough.y)).toBeLessThan(0.02);
    expect(away(smooth)).toBeGreaterThan(SUN_EDGE);
  });
});
