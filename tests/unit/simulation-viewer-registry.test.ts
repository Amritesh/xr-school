import { isValidElement } from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import {
  GUIDED_SIMULATION_DEFINITIONS,
  IMPLEMENTED_SIMULATIONS,
} from "@xr-school/simulation-content";
import GuidedSimulationViewer from "../../apps/web/components/simulations/shared/GuidedSimulationViewer";
import InteractiveInvestigationViewer from "../../apps/web/components/simulations/shared/InteractiveInvestigationViewer";
import {
  INTERACTIVE_VIEWER_REGISTRATIONS,
} from "../../apps/web/lib/simulations/interactive/registrations";
import {
  SIMULATION_VIEWER_KEYS,
  assertSimulationViewerCoverage,
  findSimulationViewer,
  getSimulationViewer,
} from "../../apps/web/lib/simulations/viewerRegistry";
import { EXPECTED_RELEASED_SIMULATION_COUNT } from "../../scripts/lib/simulation-quality-data";

const EXPECTED_VIEWERS = {
  "acid-base": {
    fileName: "AcidBaseViewer.tsx",
    load: () => import("../../apps/web/components/simulations/AcidBaseViewer"),
  },
  "breathing-process": {
    fileName: "BreathingProcessViewer.tsx",
    load: () => import("../../apps/web/components/simulations/BreathingProcessViewer"),
  },
  circuit: {
    fileName: "CircuitViewer.tsx",
    load: () => import("../../apps/web/components/simulations/CircuitViewer"),
  },
  "colour-adventure": {
    fileName: "ColourAdventureViewer.tsx",
    load: () => import("../../apps/web/components/simulations/ColourAdventureViewer"),
  },
  "digestive-system": {
    fileName: "DigestiveSystemViewer.tsx",
    load: () => import("../../apps/web/components/simulations/DigestiveSystemViewer"),
  },
  "combustion-lab": {
    fileName: "CombustionLabViewer.tsx",
    load: () => import("../../apps/web/components/simulations/CombustionLabViewer"),
  },
  "electric-current-lab": {
    fileName: "ElectricLabViewer.tsx",
    load: () => import("../../apps/web/components/simulations/ElectricLabViewer"),
  },
  "interactive-float-or-sink": {
    fileName: "FloatOrSinkViewer.tsx",
    load: () => import("../../apps/web/components/simulations/FloatOrSinkViewer"),
  },
  "force-motion": {
    fileName: "ForceMotionViewer.tsx",
    load: () => import("../../apps/web/components/simulations/ForceMotionViewer"),
  },
  "fungi-development": {
    fileName: "FungiDevelopmentViewer.tsx",
    load: () => import("../../apps/web/components/simulations/FungiDevelopmentViewer"),
  },
  "money-town": {
    fileName: "MoneyTownViewer.tsx",
    load: () => import("../../apps/web/components/simulations/MoneyTownViewer"),
  },
  pollination: {
    fileName: "PlantPollinationViewer.tsx",
    load: () => import("../../apps/web/components/simulations/PlantPollinationViewer"),
  },
  "preposition-adventure": {
    fileName: "PrepositionAdventureViewer.tsx",
    load: () => import("../../apps/web/components/simulations/PrepositionAdventureViewer"),
  },
  "solar-system-mission": {
    fileName: "SolarSystemViewer.tsx",
    load: () => import("../../apps/web/components/simulations/SolarSystemViewer"),
  },
  "sources-of-food": {
    fileName: "FoodSourcesSortingViewer.tsx",
    load: () => import("../../apps/web/components/simulations/FoodSourcesSortingViewer"),
  },
  "states-of-matter": {
    fileName: "StatesOfMatterViewer.tsx",
    load: () => import("../../apps/web/components/simulations/StatesOfMatterViewer"),
  },
} as const;

// This integration check cold-loads every released viewer module. Its focused
// runtime is already close to Vitest's 5 s unit-test default and full-suite
// transform contention can legitimately push it past that boundary.
const VIEWER_LOAD_TIMEOUT_MS = 15_000;

function expectedViewer(viewerKey: string) {
  return EXPECTED_VIEWERS[viewerKey as keyof typeof EXPECTED_VIEWERS];
}

describe("released simulation viewer registry", () => {
  it("has exactly one lazy viewer factory for every released definition", () => {
    const released = IMPLEMENTED_SIMULATIONS.filter(
      ({ module }) => module.publicationStatus === "released",
    );
    const releasedKeys = released.map(({ module }) => module.viewerKey).sort();

    expect(released).toHaveLength(EXPECTED_RELEASED_SIMULATION_COUNT);
    expect([...SIMULATION_VIEWER_KEYS].sort()).toEqual(releasedKeys);
    expect(SIMULATION_VIEWER_KEYS).toHaveLength(EXPECTED_RELEASED_SIMULATION_COUNT);
    expect(SIMULATION_VIEWER_KEYS).toEqual(expect.arrayContaining([
      ...Object.keys(EXPECTED_VIEWERS),
      ...GUIDED_SIMULATION_DEFINITIONS.map(definition => definition.viewerKey),
    ]));

    for (const definition of released) {
      const registration = getSimulationViewer(definition.module.viewerKey);
      expect(registration.viewerKey).toBe(definition.module.viewerKey);
      expect(registration.load).toEqual(expect.any(Function));
      expect(registration.Viewer).toBeDefined();
    }
  });

  it("loads the exact canonical viewer module bound to every viewer key", async () => {
    for (const definition of IMPLEMENTED_SIMULATIONS) {
      if (definition.module.publicationStatus !== "released") continue;
      const viewerKey = definition.module.viewerKey;
      const expected = expectedViewer(viewerKey);
      const registeredModule = await getSimulationViewer(viewerKey).load();
      if (expected) {
        const expectedModule = await expected.load();
        expect(registeredModule.default, viewerKey).toBe(expectedModule.default);
        continue;
      }

      const guidedDefinition = GUIDED_SIMULATION_DEFINITIONS.find(
        definition => definition.viewerKey === viewerKey,
      );
      const interactiveRegistration = INTERACTIVE_VIEWER_REGISTRATIONS[
        viewerKey as keyof typeof INTERACTIVE_VIEWER_REGISTRATIONS
      ];
      if (interactiveRegistration) {
        const element = (registeredModule.default as () => unknown)();
        expect(isValidElement(element), viewerKey).toBe(true);
        if (!isValidElement(element)) continue;
        expect(element.type, viewerKey).toBe(InteractiveInvestigationViewer);
        expect(element.props).toMatchObject({
          registration: interactiveRegistration,
        });
        continue;
      }
      expect(guidedDefinition, viewerKey).toBeDefined();
      const element = (registeredModule.default as () => unknown)();
      expect(isValidElement(element), viewerKey).toBe(true);
      if (!isValidElement(element)) continue;
      expect(element.type, viewerKey).toBe(GuidedSimulationViewer);
      expect(element.props).toMatchObject({ definition: guidedDefinition });
      expect(element.props.sceneAdapter.id).toBe(`guided:${definition.module.id}`);
      if (viewerKey === "guided-super-senses-smell") {
        const expectedViewer = await import(
          "../../apps/web/components/simulations/SuperSensesSmellViewer",
        );
        expect(element.props.experienceComponent).toBe(expectedViewer.default);
      }
    }
  }, VIEWER_LOAD_TIMEOUT_MS);

  it("preserves diagnostic source-path metadata for every viewer", () => {
    for (const [viewerKey, expected] of Object.entries(EXPECTED_VIEWERS)) {
      const registration = getSimulationViewer(viewerKey);
      expect(registration.sourcePath).toBe(
        `apps/web/components/simulations/${expected.fileName}`,
      );
    }
    for (const definition of GUIDED_SIMULATION_DEFINITIONS) {
      const registration = getSimulationViewer(definition.viewerKey);
      expect(registration.sourcePath).toMatch(
        /^apps\/web\/lib\/simulations\/guided\/.+\.scene\.ts$/,
      );
    }
    for (const [viewerKey] of Object.entries(INTERACTIVE_VIEWER_REGISTRATIONS)) {
      const registration = getSimulationViewer(viewerKey);
      expect(registration.sourcePath).toMatch(
        /^apps\/web\/lib\/simulations\/interactive\/.+\.scene\.ts$/,
      );
    }
  });

  it("routes every released simulation through a tested orbit-and-pan camera layer", () => {
    const hostSource = readFileSync(
      resolve(process.cwd(), "packages/simulation-web/src/host/createSimulationHost.ts"),
      "utf8",
    );
    const guidedCameraSource = readFileSync(
      resolve(process.cwd(), "apps/web/lib/world-builder/guidedCamera.ts"),
      "utf8",
    );
    const sharedOrbitSource = readFileSync(
      resolve(
        process.cwd(),
        "packages/simulation-web/src/input/createOrbitCameraControls.ts",
      ),
      "utf8",
    );
    const freeCameraSource = readFileSync(resolve(process.cwd(), "apps/web/lib/pollen/freeCamera.ts"), "utf8");
    expect(hostSource).toContain("createOrbitControls: createOrbitCameraControls");
    expect(hostSource).toContain("resolvedDependencies.createOrbitControls");
    expect(sharedOrbitSource).toContain("mode: 'orbit' | 'pan'");
    expect(sharedOrbitSource).toContain("event.button === 2");
    expect(sharedOrbitSource).toContain("event.shiftKey");
    expect(sharedOrbitSource).toContain("targetWorld.add(panOffset)");
    expect(guidedCameraSource).toContain("new OrbitControls(camera, domElement)");
    expect(guidedCameraSource).toContain("controls.enablePan = true");

    for (const viewerKey of SIMULATION_VIEWER_KEYS) {
      const registration = getSimulationViewer(viewerKey);
      if (registration.sourcePath.includes("/simulations/guided/")
        || registration.sourcePath.includes("/simulations/interactive/")) {
        continue;
      }
      const source = readFileSync(resolve(process.cwd(), registration.sourcePath), "utf8");
      if (viewerKey === "fungi-development") {
        expect(source, viewerKey).toContain("createFungiViewerController");
        continue;
      }
      if (["solar-system-mission", "pollination", "interactive-float-or-sink"].includes(viewerKey)) {
        // Chapters on the shared lesson layout look round, zoom and move sideways with the free camera.
        expect(source, viewerKey).toContain("createFreeCamera");
        expect(freeCameraSource).toContain("walk(right: number, ahead: number");
        continue;
      }
      expect(source, viewerKey).toContain("createGuidedCamera");
    }
  });

  it("keeps the two additional PR #9 routes on explicit OrbitControls", () => {
    for (const path of [
      "apps/web/components/simulations/SecretGardenKitchenViewer.tsx",
      "apps/web/components/simulations/SpaceShuttleLaunchViewer.tsx",
    ]) {
      const source = readFileSync(resolve(process.cwd(), path), "utf8");
      expect(source, path).toContain(
        'from "three/addons/controls/OrbitControls.js"',
      );
      expect(source, path).toContain("controls.enablePan = true");
      expect(source, path).toContain("controls.screenSpacePanning = true");
    }
  });

  it("binds exactly 26 guided viewer keys without exposing legacy slugs as keys", () => {
    const guidedKeys = GUIDED_SIMULATION_DEFINITIONS.map(item => item.viewerKey);
    expect(guidedKeys).toHaveLength(26);
    expect(new Set(guidedKeys).size).toBe(26);
    for (const definition of IMPLEMENTED_SIMULATIONS.filter(
      item => item.kind === "guided",
    )) {
      expect(SIMULATION_VIEWER_KEYS).toContain(definition.module.viewerKey);
      for (const alias of definition.module.legacyAliases ?? []) {
        expect(SIMULATION_VIEWER_KEYS).not.toContain(alias);
      }
    }
  });

  it("rejects missing, duplicate, and unregistered viewer keys", () => {
    const released = IMPLEMENTED_SIMULATIONS.filter(
      ({ module }) => module.publicationStatus === "released",
    );
    const keys = released.map(({ module }) => module.viewerKey);

    expect(() => assertSimulationViewerCoverage(released, keys.slice(1))).toThrow(
      /missing viewer key/i,
    );
    expect(() => assertSimulationViewerCoverage(released, [...keys, keys[0]])).toThrow(
      /duplicate viewer key/i,
    );
    expect(() => assertSimulationViewerCoverage(released, [...keys, "unlisted-viewer"])).toThrow(
      /viewer key outside content registry/i,
    );
  });

  it("has no default viewer for an unknown key", () => {
    expect(findSimulationViewer("unknown-viewer")).toBeUndefined();
    expect(() => getSimulationViewer("unknown-viewer")).toThrow(
      'Unknown simulation viewer key "unknown-viewer"',
    );
  });
});
