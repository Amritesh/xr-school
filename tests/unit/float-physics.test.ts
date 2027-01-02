import { describe, expect, it } from 'vitest';
import { TESTED } from '../../apps/web/lib/float/floatLesson';
import { body, calmed, floats, FOR_ITS_SIZE, move, type Stuff } from '../../apps/web/lib/float/floatPhysics';
import { overTank, TANK } from '../../apps/web/lib/float/floatPlaces';

function drop(stuff: Stuff, step = 1 / 60) {
  const one = body(stuff, TANK.rim + 0.15, floats(stuff) ? TANK.surface - 0.04 : TANK.floor + 0.05);
  const news: string[] = [];
  let [time, deepest, landed] = [0, 9, 0];
  while (time < 8 && !(calmed(one) && one.since > 1)) { const now = move(one, step); if (now) news.push(now); if (now === 'landed' && !landed) landed = time; deepest = Math.min(deepest, one.y); time += step; }
  return { one, news, time, deepest, landed };
}

describe('what the water does', () => {
  it('follows the lesson: lighter than the same size of water floats, heavier sinks', () => {
    for (const [name, end] of Object.entries(TESTED)) expect(floats(name as Stuff), name).toBe(end === 'float');
    expect([floats('wood'), floats('iron'), floats('clayBall'), floats('clayBoat'), floats('bowl'), floats('fullBowl'), floats('key'), floats('log')]).toEqual([true, false, false, true, true, false, false, true]);
  });
  it.each(Object.keys(FOR_ITS_SIZE) as Stuff[])('%s splashes once and comes to rest in the right place, soon', stuff => {
    const { one, news, time, deepest } = drop(stuff);
    expect(news.filter(now => now === 'splash')).toHaveLength(1);
    expect(Math.abs(one.y - one.rest)).toBeLessThan(0.01);
    expect(time).toBeLessThan(4.5);
    expect(deepest, 'never through the bottom').toBeGreaterThanOrEqual(TANK.floor + 0.0499);
  });
  it('is the same on a slow device', () => {
    for (const stuff of ['melon', 'brick'] as const) expect(Math.abs(drop(stuff, 0.1).one.y - drop(stuff, 1 / 120).one.y)).toBeLessThan(0.01);
  });
  it('lets heavier things go down faster', () => { expect(drop('iron', 1 / 240).landed).toBeLessThan(drop('clayBall', 1 / 240).landed); });
  it('knows what is over the tank', () => { expect([overTank(TANK.x, TANK.z), overTank(0.9, TANK.z)]).toEqual([true, false]); });
});
