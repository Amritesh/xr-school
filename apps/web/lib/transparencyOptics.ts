/**
 * How light meets the three kinds of material in the Transparency Lab.
 *
 * This is a lookup, not light simulation: real-time light transport through glass is not reliable
 * on Quest, so the lesson logic and the meter never depend on what the renderer happens to draw.
 * The scene uses the same numbers to size and brighten the beam it shows behind each sheet.
 */

export type OpticalProperty = 'transparent' | 'translucent' | 'opaque';
export type Visibility = 'clear' | 'hazy' | 'hidden';

interface Optics {
  /** Share of the torch light that gets through, 0 to 1. */
  lightPassing: number;
  /** What you see of an object standing behind it. */
  visibility: Visibility;
  /** How far light spreads after passing through (degrees added to the beam's half-angle). */
  scatterDeg: number;
}

export const OPTICS: Record<OpticalProperty, Optics> = {
  transparent: { lightPassing: 0.9, visibility: 'clear', scatterDeg: 0 },
  translucent: { lightPassing: 0.45, visibility: 'hazy', scatterDeg: 32 },
  opaque: { lightPassing: 0, visibility: 'hidden', scatterDeg: 0 },
};

export const visibilityBehind = (property: OpticalProperty): Visibility => OPTICS[property].visibility;

/** The light meter behind a sheet, as a whole-number percentage of the torch's light. */
export function meterReading(property: OpticalProperty, torchOn: boolean): number {
  return torchOn ? Math.round(OPTICS[property].lightPassing * 100) : 0;
}

/**
 * The beam that carries on behind a sheet, or null when the sheet stops it.
 * Transparent keeps the torch's narrow beam; translucent scatters it into a wider, dimmer glow.
 */
export function beamBehind(property: OpticalProperty, torchHalfAngleDeg: number) {
  const optics = OPTICS[property];
  if (optics.lightPassing === 0) return null;
  return { halfAngleDeg: torchHalfAngleDeg + optics.scatterDeg, strength: optics.lightPassing };
}
