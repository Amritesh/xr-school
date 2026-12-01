import { describe, expect, it } from 'vitest';
import {
  OPTICS,
  beamBehind,
  meterReading,
  visibilityBehind,
  type OpticalProperty,
} from '../../apps/web/lib/transparencyOptics';

const ALL: OpticalProperty[] = ['transparent', 'translucent', 'opaque'];

describe('transparency optics lookup', () => {
  it('lets most light through transparent things, some through translucent, none through opaque', () => {
    expect(OPTICS.transparent.lightPassing).toBeGreaterThan(0.8);
    expect(OPTICS.translucent.lightPassing).toBeGreaterThan(0.2);
    expect(OPTICS.translucent.lightPassing).toBeLessThan(0.7);
    expect(OPTICS.opaque.lightPassing).toBe(0);
  });

  it('describes what you see behind each kind of material', () => {
    expect(ALL.map(visibilityBehind)).toEqual(['clear', 'hazy', 'hidden']);
  });

  it('reads the light meter as a whole-number percentage only while the torch is on', () => {
    expect(meterReading('transparent', true)).toBe(90);
    expect(meterReading('translucent', true)).toBe(45);
    expect(meterReading('opaque', true)).toBe(0);
    for (const property of ALL) expect(meterReading(property, false)).toBe(0);
  });

  it('keeps a straight beam behind transparent, scatters it wide and dim behind translucent, and stops it at opaque', () => {
    const torchCone = 14;
    const clear = beamBehind('transparent', torchCone)!;
    const frosted = beamBehind('translucent', torchCone)!;
    expect(clear.halfAngleDeg).toBe(torchCone);
    expect(frosted.halfAngleDeg).toBeGreaterThan(clear.halfAngleDeg * 2);
    expect(frosted.strength).toBeLessThan(clear.strength);
    expect(beamBehind('opaque', torchCone)).toBeNull();
  });
});
