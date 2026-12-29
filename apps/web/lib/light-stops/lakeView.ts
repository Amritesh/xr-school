/** What the lake stop has measured. Pure, so the picture, the results board and the VR panel always agree. */
import { currentStep, stepDone, type LightState } from '../lightLesson';
import { FLAG, PIXI_EYE, PIXI_LOW } from '../lightPlaces';
import { bounce, bouncePoint, type Vec3 } from '../optics/rays';

/** The three places to try, from the flag (0) to Pixi (1). */
export const PLACES = { near: 0.3, middle: 0.5, far: 0.8 } as const;
export const PLACE_WORDS = { near: 'Near the boat', middle: 'Halfway', far: 'Nearer Pixi' } as const;
export type PlaceId = keyof typeof PLACES;

export const pixiIsLow = (step: string, done: (id: string) => boolean) => step === 'reach-low-pixi' || done('reach-low-pixi');
export const wholeDegrees = (radians: number) => Math.round((radians * 180) / Math.PI);

export interface Reading { readonly label: string; readonly angleIn?: number; readonly angleOut?: number; readonly result?: string }
const at = (state: LightState, step: string, goal: string, usual: number) =>
  state.readings[`${step}:${goal}`] ?? (stepDone(state, step) || (state.settled && currentStep(state)?.id === step) ? usual : undefined);
const read = (label: string, eye: Vec3, share: number | undefined): Reading => {
  if (share === undefined) return { label };
  const { angleIn, angleOut, miss } = bounce(FLAG, eye, share);
  return { label, angleIn: wholeDegrees(angleIn), angleOut: wholeDegrees(angleOut), result: Math.abs(miss) <= 0.2 ? 'Reaches Pixi' : miss > 0 ? 'Goes over Pixi' : 'Goes below Pixi' };
};

/** Rows still to come are there but empty, so the child can see what is left. */
export function lakeReadings(state: LightState): readonly Reading[] {
  if (state.stage !== 'lake') return [];
  const rows = (Object.keys(PLACES) as PlaceId[]).map(id => read(PLACE_WORDS[id], PIXI_EYE, at(state, 'explore-float', id, PLACES[id])));
  if (!stepDone(state, 'follow-light')) return rows;
  return [read('Pixi high', PIXI_EYE, at(state, 'reach-pixi', 'reached', bouncePoint(FLAG, PIXI_EYE))), read('Pixi low', PIXI_LOW, at(state, 'reach-low-pixi', 'reached', bouncePoint(FLAG, PIXI_LOW)))];
}
