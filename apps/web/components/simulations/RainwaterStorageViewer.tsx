"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { isAssemblySolved, type LessonSnapshot } from "@xr-school/simulation-runtime";
import SimulationExperienceShell, {
  type ExperiencePreferences,
} from "@/components/simulation-experience/SimulationExperienceShell";
import SimulationCanvasHost from "@/components/simulation-experience/SimulationCanvasHost";
import { setLessonAudioSettings } from "@/lib/lessonAudioSettings";
import { FLUSH_VALVE_ID, rainwaterGuideTarget } from "@/lib/rainwaterGuide";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  createRainwaterState,
  narrationKeyFor,
  RAINWATER_NARRATION_KEYS,
  RAINWATER_STAGES,
  rainwaterCanContinue,
  rainwaterNotice,
  rainwaterPrompt,
  rechargedLitres,
  reduceRainwater,
  savedLitres,
  savedSplit,
  spillingSockets,
  storedLitres,
  SUMMER_NEEDS,
  summerShares,
  summerShortage,
  waterIsClear,
  type AssemblyStageId,
  type DroughtOption,
  type RainwaterAction,
  type RainwaterStageId,
  type RainwaterState,
  type SummerTarget,
} from "@/lib/rainwaterLesson";
import { createRainwaterScene, type RainwaterScene } from "@/lib/rainwaterScene";
import { createRainwaterAudio, soundsFor } from "@/lib/rainwaterSounds";
import {
  STORM,
  clearBlock,
  createStorm,
  routeStorm,
  setStormPaused,
  stepStorm,
  stormResult,
  type StormState,
  type StormTarget,
} from "@/lib/rainwaterStorm";
import {
  createVrHudPanel,
  type VrHudButtonId,
  type VrHudContent,
} from "@/lib/vr/vrHudPanel";
import { createGlbAssetLoader } from "@/lib/world-builder/glbAssets";
import { watchInterruptions } from "@/lib/world-builder/sessionInterruptions";
import { createInteractionSystem } from "@/lib/world-builder/interactionSystem";
import {
  publishRenderStats,
  readRenderStats,
} from "@/lib/world-builder/renderBudget";
import {
  createSocketInput,
  type SocketInput,
} from "@/lib/world-builder/socketAssemblyInput";
import {
  playNarration,
  stopNarration,
  unlockNarration,
} from "./narrationAudio";
import { createQuestVrControls } from "./questVrControls";
import {
  useLessonAudioSettings,
  useLessonCaption,
} from "./shared/LessonNarrationControls";

const NARRATIONS = [
  "Hi, I am Pixi! Welcome to Sundargram. It is raining hard, but look at the road. Follow a raindrop and see where it goes.",
  "Off the roof, down the road and into the drain. All of this rain is being lost, and nobody is saving a single drop.",
  "Now it is summer. The pond is almost dry and the crops are wilting. All that rain fell, but nobody stored it. What should the village do next monsoon?",
  "Back to the monsoon. This roof catches a lot of rain. Pick up each gutter and snap it to the edge of the roof. If you leave a gap, the water spills onto the road.",
  "Look, the tank water is dirty! The first rain washes dust off the roof. Open the red valve to send that dirty water away. Then stack stones, sand and charcoal in the filter. Even then, this water needs proper treatment and testing before anyone can drink it.",
  "The school has a much bigger roof, so it can catch much more rain. Put the long gutter on the roof edge, the pipe down the wall and the cover on the big tank. Watch how fast it fills!",
  "Some rain should go back into the ground. Build this pit from the bottom up: large stones, small stones, then sand. Then watch the water soak down and the groundwater rise.",
  "Heavy rain alert! Turn the valves to send water wherever there is room. When a store is full, switch quickly, and clear any leaves that block the channel. Ready?",
  "It is summer again, and this time you have water saved. Share it between the garden, the animals and cleaning. Remember, this water is not for drinking.",
  "It is summer again. You saved a lot, but not quite enough for everything. Choose carefully where your water goes. Remember, this water is not for drinking.",
  "You did it! You saved all ten thousand litres. Sundargram is ready for summer. You are a true Rainwater Guardian!",
  "Well done, Guardian! Every litre you saved is real water for Sundargram. Want to save even more? Try the storm again.",
];

const narrationFor = (state: RainwaterState) =>
  NARRATIONS[RAINWATER_NARRATION_KEYS.indexOf(narrationKeyFor(state))]!;

const STAGE_TITLES: Record<RainwaterStageId, string> = {
  "rainy-day": "The Lost Raindrops",
  drought: "Journey into Summer",
  rooftop: "Rooftop Collector",
  filter: "Filter and First Flush",
  school: "Save the School's Rain",
  recharge: "Recharge the Ground",
  storm: "The Heavy Rain Challenge",
  summer: "The Return of Summer",
  finale: "Rainwater Guardian",
};

const PIECE_LABELS: Record<string, string> = {
  "gutter-1": "gutter 1",
  "gutter-2": "gutter 2",
  "gutter-3": "gutter 3",
  "gutter-4": "gutter 4",
  stones: "stones",
  sand: "sand",
  charcoal: "charcoal",
  "school-gutter": "school gutter",
  "school-pipe": "school pipe",
  "school-tank": "tank cover",
  "large-stones": "large stones",
  "small-stones": "small stones",
  "pit-sand": "sand",
};

const SOCKET_LABELS: Record<string, string> = {
  "gutter-socket-1": "roof edge 1",
  "gutter-socket-2": "roof edge 2",
  "gutter-socket-3": "roof edge 3",
  "gutter-socket-4": "roof edge 4",
  "filter-top": "top of filter",
  "filter-middle": "middle of filter",
  "filter-bottom": "bottom of filter",
  "school-gutter-socket": "school roof edge",
  "school-pipe-socket": "pipe run",
  "school-tank-socket": "big tank",
  "pit-bottom": "bottom of pit",
  "pit-middle": "middle of pit",
  "pit-top": "top of pit",
};

const DROUGHT_CHOICES: { option: DroughtOption; label: string }[] = [
  { option: "drain", label: "Let it enter the drains" },
  { option: "road", label: "Leave it on the roads" },
  { option: "collect", label: "Collect and store it" },
];

const SUMMER_CHOICES: { target: SummerTarget; label: string }[] = [
  { target: "garden", label: "Water the garden" },
  { target: "animals", label: "Water the animals" },
  { target: "cleaning", label: "Use for cleaning" },
];

const STORM_ROUTES: { target: StormTarget; label: string; key: string }[] = [
  { target: "houseTank", label: "House tank", key: "1" },
  { target: "schoolTank", label: "School tank", key: "2" },
  { target: "rechargePit", label: "Recharge pit", key: "3" },
  { target: "pond", label: "Village pond", key: "4" },
];

const TITLE = "Rainwater Storage";
const OBJECTIVE =
  "Join Pixi in Sundargram. Build real rainwater-harvesting systems with your own hands and see how much water you can save before summer returns.";
/** Hover colour for things you can pick up, as in the Combustion and Electric Current labs. */
const HIGHLIGHT = 0x7ce7ff;
const FOCUS_SECONDS = 0.9;
/** Rough speaking rate used to keep Pixi "talking" while a narration line plays, as in Electric Current. */
const WORDS_PER_SECOND = 2.6;

function assemblyStageOf(stage: RainwaterStageId): AssemblyStageId | null {
  return stage === "rooftop" ||
    stage === "filter" ||
    stage === "school" ||
    stage === "recharge"
    ? stage
    : null;
}

export default function RainwaterStorageViewer() {
  const rootRef = useRef<HTMLDivElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const stateRef = useRef<RainwaterState>(createRainwaterState());
  const worldRef = useRef<RainwaterScene | null>(null);
  const hudNeedsDrawRef = useRef(true);
  const stormRef = useRef<StormState | null>(null);
  const audioRef = useRef<ReturnType<typeof createRainwaterAudio> | null>(null);
  const [state, setState] = useState<RainwaterState>(stateRef.current);
  const [started, setStarted] = useState(false);
  const [ready, setReady] = useState(false);
  const [vrSupported, setVrSupported] = useState(false);
  const [storm, setStorm] = useState<StormState | null>(null);
  const [lostLitres, setLostLitres] = useState(0);
  const [reviewing, setReviewing] = useState(false);
  const [preferenceState, setPreferenceState] = useState<ExperiencePreferences>({
    audio: true,
    subtitles: true,
    comfort: true,
    seated: false,
    reducedMotion: false,
  });
  const audioSettings = useLessonAudioSettings();
  const caption = useLessonCaption();
  const captionText = caption?.text ?? null;
  useEffect(() => {
    if (!captionText) return;
    worldRef.current?.pixiSpeak(captionText.split(/\s+/).length / WORDS_PER_SECOND);
  }, [captionText]);
  // Audio and subtitles are the shared lesson sound settings, so the launch
  // checkboxes and the top bar's mute and CC buttons always agree.
  const preferences: ExperiencePreferences = {
    ...preferenceState,
    audio: !audioSettings.muted,
    subtitles: audioSettings.captions,
  };
  const setPreferences = useCallback((next: ExperiencePreferences) => {
    setPreferenceState(next);
    setLessonAudioSettings({ muted: !next.audio, captions: next.subtitles });
  }, []);
  const restartRef = useRef<() => void>(() => undefined);

  const publishStorm = useCallback((next: StormState | null) => {
    stormRef.current = next;
    worldRef.current?.applyStorm(next);
    setStorm(next);
    hudNeedsDrawRef.current = true;
  }, []);

  const startStorm = useCallback(
    (pace: 1 | 0.5) => {
      publishStorm(createStorm({ seed: Date.now() % 100_000, pace }));
    },
    [publishStorm],
  );

  const routeTo = useCallback(
    (target: StormTarget) => {
      if (stormRef.current) publishStorm(routeStorm(stormRef.current, target));
    },
    [publishStorm],
  );

  const clearLeaves = useCallback(() => {
    if (stormRef.current) publishStorm(clearBlock(stormRef.current));
  }, [publishStorm]);

  const dispatch = useCallback((action: RainwaterAction) => {
    const before = stateRef.current;
    const next = reduceRainwater(before, action);
    if (next === before) return;
    stateRef.current = next;
    if (next.stage !== before.stage) setReviewing(false);
    worldRef.current?.apply(next);
    hudNeedsDrawRef.current = true;
    setState(next);
    for (const sound of soundsFor(before, next)) audioRef.current?.play(sound);
    if (next.stage !== "storm" && stormRef.current) {
      stormRef.current = null;
      worldRef.current?.applyStorm(null);
      setStorm(null);
      audioRef.current?.setRain(0);
    }
    if (narrationKeyFor(next) !== narrationKeyFor(before)) {
      playNarration(narrationFor(next));
    }
  }, []);

  /** A full restart: Step 1, empty tanks, no storm, nothing built. */
  const restartLesson = useCallback(() => {
    setReviewing(false);
    stormRef.current = null;
    setStorm(null);
    audioRef.current?.setRain(0);
    worldRef.current?.reset();
    worldRef.current?.applyStorm(null);
    setLostLitres(0);
    dispatch({ type: "restart" });
  }, [dispatch]);
  restartRef.current = restartLesson;

  useEffect(() => {
    (navigator as Navigator & {
      xr?: { isSessionSupported?: (mode: string) => Promise<boolean> };
    }).xr
      ?.isSessionSupported?.("immersive-vr")
      .then(setVrSupported)
      .catch(() => setVrSupported(false));
  }, []);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const audio = createRainwaterAudio();
    audioRef.current = audio;

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.xr.enabled = true;
    renderer.xr.setReferenceSpaceType("local-floor");
    mount.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      62,
      mount.clientWidth / mount.clientHeight,
      0.05,
      200,
    );
    camera.position.set(0.1, 2.1, 8.9);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(1.15, 1.5, 1.2);
    controls.enableDamping = true;
    controls.minDistance = 2.5;
    controls.maxDistance = 22;
    controls.maxPolarAngle = Math.PI / 2 - 0.03;

    const controllers = [
      renderer.xr.getController(0),
      renderer.xr.getController(1),
    ];
    let activeController = controllers[0]!;
    const onControllerSelect = (event: { target: unknown }) => {
      activeController = event.target as THREE.XRTargetRaySpace;
    };
    controllers.forEach((controller) => {
      const ray = new THREE.Mesh(
        new THREE.CylinderGeometry(0.002, 0.002, 2.2, 4),
        new THREE.MeshBasicMaterial({ color: 0x67e8f9 }),
      );
      ray.rotation.x = Math.PI / 2;
      ray.position.z = -1.1;
      controller.add(ray);
      controller.addEventListener("selectstart", onControllerSelect);
    });

    const hud = createVrHudPanel({ scene });

    const carryPoint = new THREE.Vector3();
    const carryDirection = new THREE.Vector3();
    const pointer = new THREE.Vector2();
    const pointerCaster = new THREE.Raycaster();
    const onPointerMove = (event: PointerEvent) => {
      const bounds = renderer.domElement.getBoundingClientRect();
      pointer.set(
        ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
        -((event.clientY - bounds.top) / bounds.height) * 2 + 1,
      );
    };
    renderer.domElement.addEventListener("pointermove", onPointerMove);
    const getCarryPoint = () => {
      if (renderer.xr.isPresenting) {
        activeController.updateMatrixWorld(true);
        carryPoint.setFromMatrixPosition(activeController.matrixWorld);
        carryDirection
          .set(0, 0, -1)
          .transformDirection(activeController.matrixWorld);
        return carryPoint.addScaledVector(carryDirection, 2);
      }
      pointerCaster.setFromCamera(pointer, camera);
      return carryPoint
        .copy(pointerCaster.ray.origin)
        .addScaledVector(pointerCaster.ray.direction, 4);
    };

    let socketInput: SocketInput | null = null;
    const continueOrComplain = () => dispatch({ type: "continue" });

    const hudActions: Partial<Record<VrHudButtonId, () => void>> = {
      previous: () => dispatch({ type: "back" }),
      next: continueOrComplain,
      replay: () =>
        playNarration(narrationFor(stateRef.current)),
      exit: () => void renderer.xr.getSession()?.end(),
      restart: () => restartRef.current(),
      help: () => dispatch({ type: "try-drinking" }),
      "choice-a": () => hudChoice(stateRef.current, 0, dispatch, startStorm),
      "choice-b": () => hudChoice(stateRef.current, 1, dispatch, startStorm),
      "choice-c": () => hudChoice(stateRef.current, 2, dispatch, startStorm),
    };

    const interaction = createInteractionSystem({
      camera,
      domElement: renderer.domElement,
      xrControllers: controllers,
      cursor: { hover: "pointer", idle: "grab" },
      onSelect: (id) => {
        if (id.startsWith("hud:")) {
          hudActions[id.slice(4) as VrHudButtonId]?.();
          return;
        }
        if (id === FLUSH_VALVE_ID) {
          dispatch({ type: "open-first-flush" });
          return;
        }
        if (id === "leaf-block") {
          clearLeaves();
          return;
        }
        if (id.startsWith("valve-")) {
          routeTo(id.slice(6) as StormTarget);
          return;
        }
        socketInput?.handleSelect(id);
      },
    });
    (Object.keys(hud.buttons) as VrHudButtonId[]).forEach((id) =>
      interaction.register(`hud:${id}`, hud.buttons[id]),
    );

    const questVr = createQuestVrControls({
      renderer,
      scene,
      camera,
      controllers,
      onPrimary: continueOrComplain,
      onBack: () => dispatch({ type: "back" }),
      onNarrate: () =>
        playNarration(narrationFor(stateRef.current)),
      startPosition: new THREE.Vector3(0, 0, 2.6),
      movementBounds: new THREE.Box2(
        new THREE.Vector2(-18, -1),
        new THREE.Vector2(18, 13),
      ),
      gripExits: false,
    });

    const assets = createGlbAssetLoader(renderer);
    let disposed = false;
    void createRainwaterScene(scene, assets, {
      reducedMotion,
      onDiagnostic: (message) => console.warn(message),
    }).then((world) => {
      if (disposed) {
        world.dispose();
        return;
      }
      worldRef.current = world;
      world.apply(stateRef.current);
      for (const [id, object] of world.socketTargets) {
        interaction.register(id, object);
      }
      for (const [id, object] of world.pieceTargets) {
        interaction.register(id, object, { highlightColor: HIGHLIGHT });
      }
      interaction.register(FLUSH_VALVE_ID, world.valve, {
        highlightColor: HIGHLIGHT,
      });
      for (const [id, object] of world.stormTargets) {
        interaction.register(id, object, { highlightColor: HIGHLIGHT });
      }
      socketInput = createSocketInput({
        pieces: world.pieceTargets,
        sockets: world.socketTargets,
        getSocketOf: (pieceId) => {
          const stage = assemblyStageOf(stateRef.current.stage);
          if (!stage) return null;
          const { placed } = stateRef.current.assemblies[stage];
          return (
            Object.keys(placed).find((socket) => placed[socket] === pieceId) ??
            null
          );
        },
        getPicked: () => {
          const stage = assemblyStageOf(stateRef.current.stage);
          return stage ? stateRef.current.assemblies[stage].picked : null;
        },
        dispatch: (action) => dispatch({ type: "assembly", action }),
        getCarryPoint,
      });
      setReady(true);
    });

    const clock = new THREE.Clock();
    let lastStatsAt = 0;
    let lastStormUiAt = 0;
    let lastLost = 0;
    type Focus = { position: THREE.Vector3; target: THREE.Vector3 };
    let focusedStage: RainwaterStageId = stateRef.current.stage;
    let focusFrom: Focus | null = null;
    let focusTo: Focus | null = null;
    let focusTime = 0;
    let vrSpotStage: RainwaterStageId | null = null;
    let guided: string | null = null;
    const viewer = new THREE.Vector3();
    renderer.setAnimationLoop(() => {
      const delta = clock.getDelta();
      const elapsed = clock.elapsedTime;
      questVr.update();
      (renderer.xr.isPresenting ? renderer.xr.getCamera() : camera).getWorldPosition(viewer);
      worldRef.current?.update(delta, viewer);
      socketInput?.update(delta);
      const playing = stormRef.current;
      if (playing && !stormResult(playing).finished) {
        const stepped = stepStorm(playing, delta);
        stormRef.current = stepped;
        worldRef.current?.applyStorm(stepped);
        const result = stormResult(stepped);
        audio.setRain(stepped.paused ? 0 : 0.35 + (stepped.elapsed / STORM.durationSeconds) * 0.65);
        if (result.finished) {
          audio.setRain(0);
          setStorm(stepped);
          dispatch({ type: "storm-finished", routedLitres: result.routed });
          hudNeedsDrawRef.current = true;
        } else if (elapsed - lastStormUiAt >= 0.25) {
          lastStormUiAt = elapsed;
          setStorm(stepped);
          hudNeedsDrawRef.current = true;
        }
      }
      if (stateRef.current.stage === "rainy-day" && worldRef.current) {
        const lost = worldRef.current.lostLitres();
        if (lost !== lastLost) {
          lastLost = lost;
          setLostLitres(lost);
        }
      }
      const current = stateRef.current;
      // The yellow arrow and the suggested-target pulse mark the same next thing.
      const nextTarget = worldRef.current ? rainwaterGuideTarget(current, stormRef.current) : null;
      if (nextTarget !== guided) {
        guided = nextTarget;
        worldRef.current?.pointAt(nextTarget);
        interaction.setSuggested(nextTarget ?? undefined);
      }
      interaction.update(elapsed);
      const presenting = renderer.xr.isPresenting;
      if (presenting && worldRef.current && vrSpotStage !== current.stage) {
        vrSpotStage = current.stage;
        questVr.rig.position.copy(worldRef.current.vrSpotFor(current.stage));
        questVr.rig.rotation.set(0, 0, 0);
      } else if (!presenting) {
        vrSpotStage = null;
      }
      if (focusedStage !== current.stage && worldRef.current && !presenting) {
        const next = worldRef.current.focusFor(current.stage);
        const previous = worldRef.current.focusFor(focusedStage);
        focusedStage = current.stage;
        if (!next.position.equals(previous.position)) {
          focusFrom = {
            position: camera.position.clone(),
            target: controls.target.clone(),
          };
          focusTo = next;
          focusTime = reducedMotion ? FOCUS_SECONDS : 0;
        }
      }
      if (focusFrom && focusTo) {
        focusTime = Math.min(FOCUS_SECONDS, focusTime + delta);
        const t = THREE.MathUtils.smoothstep(focusTime / FOCUS_SECONDS, 0, 1);
        camera.position.lerpVectors(focusFrom.position, focusTo.position, t);
        controls.target.lerpVectors(focusFrom.target, focusTo.target, t);
        if (focusTime >= FOCUS_SECONDS) focusFrom = focusTo = null;
      }
      if (presenting) {
        interaction.updateXrHover();
        if (hudNeedsDrawRef.current) {
          hudNeedsDrawRef.current = false;
          hud.setContent(hudContent(stateRef.current, stormRef.current));
        }
        hud.update(renderer.xr.getCamera(), delta);
      } else {
        controls.update();
      }
      hud.setVisible(presenting);
      renderer.render(scene, camera);
      if (rootRef.current && elapsed - lastStatsAt >= 1) {
        lastStatsAt = elapsed;
        publishRenderStats(rootRef.current, readRenderStats(renderer.info));
      }
    });

    const resize = () => {
      camera.aspect = mount.clientWidth / mount.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(mount.clientWidth, mount.clientHeight);
    };
    window.addEventListener("resize", resize);

    // An interrupted storm waits: no water lost and no time jump on return.
    const pauseStorm = (paused: boolean) => {
      if (!stormRef.current) return;
      publishStorm(setStormPaused(stormRef.current, paused));
      if (paused) audio.setRain(0);
    };
    const stopWatchingInterruptions = watchInterruptions({
      document,
      xr: renderer.xr as never,
      onPausedChange: pauseStorm,
    });

    const onKey = (event: KeyboardEvent) => {
      if (!stormRef.current) return;
      const route = STORM_ROUTES.find(({ key }) => key === event.key);
      if (route) routeTo(route.target);
      else if (event.key.toLowerCase() === "b") clearLeaves();
    };
    window.addEventListener("keydown", onKey);

    return () => {
      disposed = true;
      stopWatchingInterruptions();
      window.removeEventListener("keydown", onKey);
      audio.dispose();
      audioRef.current = null;
      renderer.setAnimationLoop(null);
      window.removeEventListener("resize", resize);
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      controllers.forEach((controller) =>
        controller.removeEventListener("selectstart", onControllerSelect),
      );
      socketInput?.dispose();
      interaction.dispose();
      hud.dispose();
      controls.dispose();
      questVr.dispose();
      worldRef.current?.dispose();
      worldRef.current = null;
      assets.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      rendererRef.current = null;
      stopNarration();
    };
  }, [dispatch, clearLeaves, publishStorm, routeTo, startStorm]);

  const enterVR = useCallback(async () => {
    const xr = (
      navigator as Navigator & {
        xr?: {
          requestSession?: (
            mode: string,
            options: object,
          ) => Promise<XRSession>;
        };
      }
    ).xr;
    if (!rendererRef.current || !xr?.requestSession) return;
    try {
      unlockNarration();
      const session = await xr.requestSession("immersive-vr", {
        requiredFeatures: ["local-floor"],
        optionalFeatures: ["bounded-floor", "hand-tracking"],
      });
      await rendererRef.current.xr.setSession(session);
      setStarted(true);
      hudNeedsDrawRef.current = true;
      window.setTimeout(
        () =>
          playNarration(narrationFor(stateRef.current)),
        900,
      );
    } catch {
      setVrSupported(false);
    }
  }, []);

  const saved = savedLitres(state);
  const stored = storedLitres(state);
  const recharged = rechargedLitres(state);
  const notice = rainwaterNotice(state);
  const stageIndex = RAINWATER_STAGES.indexOf(state.stage);
  const assemblyStage = assemblyStageOf(state.stage);
  const assembly = assemblyStage ? state.assemblies[assemblyStage] : null;
  const placedPieces = new Set(Object.values(assembly?.placed ?? {}));
  const canContinue = rainwaterCanContinue(state);
  const stormFinished = storm ? stormResult(storm).finished : false;
  const finale = state.stage === "finale";
  const guideTarget = rainwaterGuideTarget(state, storm);
  const litres = (value: number) => value.toLocaleString("en-US");

  const snapshot: LessonSnapshot = {
    experienceId: "experience-rainwater-storage",
    objective: OBJECTIVE,
    stageIndex,
    stageCount: RAINWATER_STAGES.length,
    stageId: state.stage,
    stageTitle: STAGE_TITLES[state.stage],
    cue: rainwaterPrompt(state),
    performedActionIds: [],
    recordedEvidenceIds: [],
    // While the finished village is on view, Continue brings the results back.
    stageComplete: canContinue || (finale && reviewing),
    lessonComplete: finale && !reviewing,
  };

  return (
    <SimulationExperienceShell
      title={TITLE}
      classContext="Class 5 Science · Every Drop Counts"
      objective={OBJECTIVE}
      snapshot={snapshot}
      started={started}
      preferences={preferences}
      onPreferencesChange={setPreferences}
      onStartBrowser={() => {
        unlockNarration();
        setStarted(true);
        playNarration(narrationFor(stateRef.current));
      }}
      onEnterVr={vrSupported ? enterVR : undefined}
      onPrevious={() => {
        // The completion box's button shows the finished village; it never steps back.
        if (finale && !reviewing) setReviewing(true);
        else dispatch({ type: "back" });
      }}
      onNext={() => {
        if (finale && reviewing) setReviewing(false);
        else dispatch({ type: "continue" });
      }}
      evidence={evidenceFor(state)}
      completed={finale && !reviewing}
      completionEyebrow="Lesson complete"
      completionHeadline="You are a Rainwater Guardian!"
      completionBody={`${savedSplit(state)} A village that lets its rain run away saves nothing.${
        summerShortage(state) > 0
          ? ` This summer you were ${litres(summerShortage(state))} litres short: try the storm again to save more.`
          : ""
      }`}
      completionActionLabel="Look at your village"
      caption={preferences.subtitles && caption ? caption.text : undefined}
      feedback={notice?.text}
      feedbackTone={notice?.tone}
      helpText={guideTarget ? "Look for the yellow arrow, or use the buttons on the right." : undefined}
      onReplayNarration={() => playNarration(narrationFor(stateRef.current))}
      soundControls
      onRestart={restartLesson}
      confirmRestart="Start again from Step 1?"
      steadyActions
    >
      <div
        ref={rootRef}
        data-testid="rainwater-mission"
        data-ready={ready}
        data-stage={state.stage}
        data-saved-litres={saved}
        data-stored-litres={stored}
        data-recharged-litres={recharged}
        data-feedback-tone={notice?.tone ?? ""}
        data-guide={guideTarget ?? ""}
        data-spilling={state.stage === "rooftop" ? spillingSockets(state).length : 0}
        data-first-flush={state.firstFlushOpen}
        data-water-clear={waterIsClear(state)}
        data-lost-litres={lostLitres}
        data-storm-active={storm?.active ?? ""}
        data-storm-elapsed={storm ? storm.elapsed.toFixed(2) : ""}
        data-storm-paused={storm?.paused ?? false}
        data-storm-blocked={storm?.blocked ?? false}
        style={{ position: "absolute", inset: 0 }}
      >
        <SimulationCanvasHost ref={mountRef} className="rainwater-world-mount" ariaLabel="Sundargram village in the rain" />
      </div>

      {started && (
        <aside className="rainwater-meter" aria-label="Water saved">
          <div className="rainwater-meter__row">
            <span>💧 Water saved</span>
            <span data-testid="saved-total">{litres(saved)} / 10,000 L</span>
          </div>
          <div
            className="rainwater-meter__bar"
            role="img"
            aria-label={
              recharged > 0
                ? `${litres(stored)} litres in tanks and pond, ${litres(recharged)} litres into the ground`
                : `${litres(saved)} litres saved`
            }
          >
            <i className="rainwater-meter__stored" style={{ width: `${Math.min(100, stored / 100)}%` }} />
            <i className="rainwater-meter__ground" style={{ width: `${Math.min(100, recharged / 100)}%` }} />
          </div>
          {recharged > 0 && (
            <div className="rainwater-meter__key" data-testid="saved-split">
              <span>
                <i className="rainwater-meter__dot rainwater-meter__stored" />
                {litres(stored)} L in tanks and pond
              </span>
              <span>
                <i className="rainwater-meter__dot rainwater-meter__ground" />
                {litres(recharged)} L into the ground
              </span>
            </div>
          )}
          {state.stage === "rainy-day" && state.observedRunoff && (
            <div className="rainwater-meter__row rainwater-meter__lost">
              <span>🚰 Lost to the drain</span>
              <span>{litres(lostLitres)} L</span>
            </div>
          )}
        </aside>
      )}

      {started && ready && (
        <section className="rainwater-action-tray" aria-label="Rainwater actions">
          <span>Or use a button</span>
          {state.stage === "rainy-day" && (
            <div>
              <button
                type="button"
                className="secondary"
                disabled={state.observedRunoff}
                onClick={() => dispatch({ type: "observe" })}
              >
                {state.observedRunoff ? "✓ Raindrop followed" : "Follow the raindrop"}
              </button>
            </div>
          )}
          {state.stage === "drought" && (
            <div>
              {DROUGHT_CHOICES.map(({ option, label }) => (
                <button
                  key={option}
                  type="button"
                  className="secondary"
                  onClick={() => dispatch({ type: "choose", option })}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {state.stage === "filter" && (
            <div>
              <button
                type="button"
                className="secondary"
                disabled={state.firstFlushOpen}
                onClick={() => dispatch({ type: "open-first-flush" })}
              >
                {state.firstFlushOpen ? "✓ First-flush valve is open" : "Open the first-flush valve"}
              </button>
            </div>
          )}
          {assembly && (
            <div className="rainwater-build">
              <div role="group" aria-label="Pieces">
                <small>Pieces</small>
                {Object.keys(assembly.pieces).map((id) => {
                  const placed = placedPieces.has(id);
                  const holding = assembly.picked === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      className="secondary"
                      aria-pressed={holding}
                      disabled={placed}
                      onClick={() => dispatch({ type: "assembly", action: { kind: "pick", pieceId: id } })}
                    >
                      {placed
                        ? `✓ ${PIECE_LABELS[id]} placed`
                        : holding
                          ? `Holding ${PIECE_LABELS[id]}`
                          : `Pick up ${PIECE_LABELS[id]}`}
                    </button>
                  );
                })}
              </div>
              <div role="group" aria-label="Places">
                <small>Places</small>
                {assembly.sockets.map(({ id }) =>
                  assembly.placed[id] ? (
                    <button
                      key={id}
                      type="button"
                      className="secondary"
                      onClick={() => dispatch({ type: "assembly", action: { kind: "remove", socketId: id } })}
                    >
                      Remove from {SOCKET_LABELS[id]}
                    </button>
                  ) : (
                    <button
                      key={id}
                      type="button"
                      className="secondary"
                      disabled={assembly.picked === null}
                      onClick={() => dispatch({ type: "assembly", action: { kind: "place", socketId: id } })}
                    >
                      Place on {SOCKET_LABELS[id]}
                    </button>
                  ),
                )}
              </div>
            </div>
          )}
          {state.stage === "storm" && !storm && (
            <div>
              <button type="button" onClick={() => startStorm(1)}>
                ⛈️ Start the storm
              </button>
              <button type="button" className="secondary" onClick={() => startStorm(0.5)}>
                Start at a slower pace
              </button>
            </div>
          )}
          {state.stage === "storm" && storm && (
            <>
              <div>
                {STORM_ROUTES.map(({ target, label, key }) => {
                  const level = storm.levels[target];
                  const capacity = STORM.capacities[target];
                  const full = level >= capacity - 1;
                  return (
                    <button
                      key={target}
                      type="button"
                      className="secondary rainwater-route"
                      data-full={full}
                      aria-pressed={storm.active === target}
                      disabled={stormFinished}
                      onClick={() => routeTo(target)}
                    >
                      <i aria-hidden style={{ width: `${Math.min(100, (level / capacity) * 100)}%` }} />
                      <span>
                        {key}: {label} {full ? "(full)" : ""}
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="rainwater-pair">
                <button
                  type="button"
                  className="secondary rainwater-alert"
                  disabled={!storm.blocked || stormFinished}
                  onClick={clearLeaves}
                >
                  🍂 Clear the leaves (B)
                </button>
                {stormFinished ? (
                  <button type="button" onClick={() => startStorm(storm.pace)}>
                    Play the storm again
                  </button>
                ) : (
                  <button
                    type="button"
                    className={storm.paused ? undefined : "secondary"}
                    onClick={() => publishStorm(setStormPaused(storm, !storm.paused))}
                  >
                    {storm.paused ? "▶ Resume the storm" : "⏸ Pause the storm"}
                  </button>
                )}
              </div>
              <p>
                Routed {litres(Math.round(storm.routed))} L • Flooded {litres(Math.round(storm.flooded))} L
                {stormFinished ? " • Finished" : ` • ${Math.ceil(STORM.durationSeconds - storm.elapsed)} s left`}
              </p>
            </>
          )}
          {state.stage === "summer" && (
            <div>
              {SUMMER_CHOICES.map(({ target, label }) => (
                <button
                  key={target}
                  type="button"
                  className="secondary"
                  onClick={() => dispatch({ type: "allocate", target })}
                >
                  {label} ({litres(state.allocated[target])} / {litres(SUMMER_NEEDS[target])} L)
                </button>
              ))}
              <button type="button" className="secondary" onClick={() => dispatch({ type: "try-drinking" })}>
                Drink it
              </button>
            </div>
          )}
          {finale && (
            <div>
              <button type="button" onClick={restartLesson}>
                ↻ Play again from Step 1
              </button>
              <button type="button" className="secondary" onClick={() => dispatch({ type: "retry-storm" })}>
                Replay the storm (Step 7)
              </button>
            </div>
          )}
        </section>
      )}
    </SimulationExperienceShell>
  );
}

/** What the learner has done and found so far, for the Evidence drawer. */
function evidenceFor(state: RainwaterState): string[] {
  const found: string[] = [];
  const litres = (value: number) => value.toLocaleString("en-US");
  if (state.observedRunoff) found.push("Rain that is not caught runs off the roof, down the road and into the drain");
  if (state.choseCollect) found.push("Collecting and storing rain keeps water for summer");
  if (isAssemblySolved(state.assemblies.rooftop)) found.push("Gutters on every roof edge send rain to the tank");
  if (waterIsClear(state)) found.push("First flush and a charcoal, sand and stones filter make the tank water clear");
  if (isAssemblySolved(state.assemblies.school)) found.push("A bigger roof catches much more rain");
  if (isAssemblySolved(state.assemblies.recharge)) found.push("A recharge pit sends rain into the ground to refill wells");
  if (state.stormBestLitres !== null) found.push(`In the storm you saved ${litres(state.stormBestLitres)} litres`);
  if (savedLitres(state) > 0) found.push(`Saved so far: ${litres(savedLitres(state))} litres`);
  return found;
}


function hudChoiceLabels(state: RainwaterState): string[] {
  if (state.stage === "rainy-day") return ["Follow the raindrop"];
  if (state.stage === "drought") return DROUGHT_CHOICES.map((c) => c.label);
  if (state.stage === "filter" && !state.firstFlushOpen) return ["Open valve"];
  if (state.stage === "storm") return ["Start storm", "Slower pace"];
  if (state.stage === "summer") return SUMMER_CHOICES.map((c) => c.label);
  if (state.stage === "finale") return ["Replay the storm"];
  return [];
}

function hudChoice(
  state: RainwaterState,
  index: number,
  dispatch: (action: RainwaterAction) => void,
  startStorm: (pace: 1 | 0.5) => void,
) {
  if (state.stage === "rainy-day") dispatch({ type: "observe" });
  else if (state.stage === "drought")
    dispatch({ type: "choose", option: DROUGHT_CHOICES[index]!.option });
  else if (state.stage === "filter") dispatch({ type: "open-first-flush" });
  else if (state.stage === "storm") startStorm(index === 0 ? 1 : 0.5);
  else if (state.stage === "summer")
    dispatch({ type: "allocate", target: SUMMER_CHOICES[index]!.target });
  else if (state.stage === "finale") dispatch({ type: "retry-storm" });
}

function hudContent(
  state: RainwaterState,
  storm: StormState | null,
): VrHudContent {
  const index = RAINWATER_STAGES.indexOf(state.stage);
  if (state.stage === "storm" && storm && !stormResult(storm).finished) {
    return {
      eyebrow: `${Math.ceil(STORM.durationSeconds - storm.elapsed)} s left`,
      title: storm.blocked ? "Leaves! Clear the channel" : "Turn the valves",
      body: STORM_ROUTES.map(
        ({ target, label }) =>
          `${label}: ${Math.round(storm.levels[target])} / ${STORM.capacities[target]} L`,
      ).join("  •  "),
      hint: `Routed ${Math.round(storm.routed)} L, flooded ${Math.round(storm.flooded)} L`,
      buttons: ["exit"],
    };
  }
  return {
    eyebrow: `Step ${index + 1} of ${RAINWATER_STAGES.length} • ${savedLitres(state).toLocaleString("en-US")} L saved`,
    title: STAGE_TITLES[state.stage],
    body: rainwaterNotice(state)?.text ?? rainwaterPrompt(state),
    bodyTone: rainwaterNotice(state)?.tone === "error" ? "error" : undefined,
    hint: rainwaterCanContinue(state)
      ? "Ready: press A to continue"
      : state.stage === "summer"
        ? summerShares(state)
        : undefined,
    choices: (storm && state.stage === "storm"
      ? ["Play again", "Slower pace"]
      : hudChoiceLabels(state)
    ).map((label) => ({ label })),
    buttons:
      state.stage === "finale"
        ? ["previous", "restart", "replay", "exit"]
        : state.stage === "summer"
          ? ["previous", "next", "help", "exit"]
          : ["previous", "next", "replay", "exit"],
  };
}
