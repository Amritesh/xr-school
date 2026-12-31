import { describe, expect, it } from 'vitest';
import { createSlowWatch, startingLook } from '../../apps/web/lib/lesson/closeUps';

const run = (watch: (dt: number) => boolean, dt: number, seconds: number) => {
  let told = 0;
  for (let t = 0; t < seconds; t += dt) if (watch(dt)) told += 1;
  return told;
};
describe('the light realistic look', () => {
  it('starts simpler on a phone or a small machine', () => {
    expect(startingLook(8, false)).toEqual({ level: 0, small: false });
    expect(startingLook(undefined, false)).toEqual({ level: 0, small: false });
    expect(startingLook(4, false)).toEqual({ level: 1, small: true });
    expect(startingLook(8, true)).toEqual({ level: 1, small: true });
  });
  it('leaves a quick device alone', () => {
    expect(run(createSlowWatch(), 1 / 60, 60)).toBe(0);
    expect(run(createSlowWatch(1 / 62), 1 / 72, 60)).toBe(0);
  });
  it('asks for a simpler look when a device stays slow, and gives each step time to help', () => {
    expect(run(createSlowWatch(), 1 / 20, 4)).toBe(0);
    expect(run(createSlowWatch(), 1 / 20, 6)).toBe(1);
    expect(run(createSlowWatch(1 / 62), 1 / 36, 11)).toBe(2);
  });
  it('does not count one long pause', () => {
    const watch = createSlowWatch();
    run(watch, 1 / 60, 10);
    expect(watch(3)).toBe(false);
    expect(run(watch, 1 / 60, 10)).toBe(0);
  });
});
