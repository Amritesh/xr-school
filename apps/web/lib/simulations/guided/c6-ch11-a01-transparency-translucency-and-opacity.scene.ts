import type { SimulationSceneContext } from "@xr-school/simulation-web";
import {
  TRANSPARENCY_LAB_GUIDANCE,
  TRANSPARENCY_LAB_SCENE_METADATA,
} from "@xr-school/simulation-content";
import { createGuidedSceneAdapter } from "./createGuidedSceneAdapter";
import { createDeclarativeGuidedSceneWorld } from "./createDeclarativeGuidedSceneWorld";

export function createTransparencyLabSceneWorld(
  context: SimulationSceneContext,
) {
  return createDeclarativeGuidedSceneWorld(context, {
    definition: TRANSPARENCY_LAB_GUIDANCE,
    metadata: TRANSPARENCY_LAB_SCENE_METADATA,
  });
}

export const TRANSPARENCY_LAB_SCENE_ADAPTER = createGuidedSceneAdapter(
  TRANSPARENCY_LAB_GUIDANCE,
  createTransparencyLabSceneWorld,
);

export const TRANSPARENCY_LAB_SCENE_ENTRY = Object.freeze({
  moduleId: TRANSPARENCY_LAB_GUIDANCE.moduleId,
  createWorld: createTransparencyLabSceneWorld,
  adapter: TRANSPARENCY_LAB_SCENE_ADAPTER,
});

export default TRANSPARENCY_LAB_SCENE_ADAPTER;
