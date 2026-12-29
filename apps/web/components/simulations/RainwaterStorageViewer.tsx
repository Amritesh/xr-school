"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import type { LessonSnapshot } from "@xr-school/simulation-runtime";
import SimulationExperienceShell, {
  type ExperiencePreferences,
} from "@/components/simulation-experience/SimulationExperienceShell";
import SimulationCanvasHost from "@/components/simulation-experience/SimulationCanvasHost";
import { setLessonAudioSettings } from "@/lib/lessonAudioSettings";
import { createLessonCamera } from "@/lib/lesson-layout/lessonCamera";
import { frameFor, type Area } from "@/lib/lesson-layout/lessonLayout";
import { FLUSH_VALVE_ID, RAINDROP_ID, rainwaterGuideTarget } from "@/lib/rainwaterGuide";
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
  spillingSockets,
  storedLitres,
  waterIsClear,
  type DroughtOption,
  type RainwaterAction,
  type RainwaterStageId,
  type RainwaterState,
  type SummerTarget,
} from "@/lib/rainwaterLesson";
import { BOARDS, pixiBox, viewOf, workOf, type Place } from "@/lib/rainwaterPlaces";
import { createRainwaterScene, type RainwaterScene, type SeenFrom } from "@/lib/rainwaterScene";
import { createRainwaterAudio, soundsFor } from "@/lib/rainwaterSounds";
import { assemblyStageOf, rainwaterView, STAGE_TITLES, STORM_ROUTES } from "@/lib/rainwaterView";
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
import { createLessonBoards, type Asking } from "@/lib/vr/lessonBoards";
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

const TITLE = "Rainwater Storage";
const OBJECTIVE =
  "Join Pixi in Sundargram. Build real rainwater-harvesting systems with your own hands and see how much water you can save before summer returns.";
/** Hover colour for things you can pick up, as in the Combustion and Electric Current labs. */
const HIGHLIGHT = 0x7ce7ff;
const FOCUS_SECONDS = 0.9;
/** The usual lens, in degrees, and how far the camera may step back to show all of a step in a small window. */
const LENS = 62;
const STEP_BACK = 16;
/** How far a child on a screen may look round, in radians. */
const LOOK = { side: 0.7, up: 0.35, down: 0.3 };
/** Rough speaking rate used to keep Pixi "talking" while a narration line plays, as in Electric Current. */
const WORDS_PER_SECOND = 2.6;

/** One press of a button on the cards, the bar or a headset board. */
type Press = (id: string) => void;
/** Only a browser test has these. */
interface TestWindow { lessonTest?: object; rainwaterTest?: object }

export default function RainwaterStorageViewer() {
  const rootRef = useRef<HTMLDivElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const stateRef = useRef<RainwaterState>(createRainwaterState());
  const worldRef = useRef<RainwaterScene | null>(null);
  const startedRef = useRef(false);
  const clearRef = useRef<Area | null>(null);
  const lostRef = useRef(0);
  const lineRef = useRef<string | null>(null);
  const pressRef = useRef<Press>(() => undefined);
  const stormRef = useRef<StormState | null>(null);
  const audioRef = useRef<ReturnType<typeof createRainwaterAudio> | null>(null);
  const [state, setState] = useState<RainwaterState>(stateRef.current);
  const [started, setStarted] = useState(false);
  const [ready, setReady] = useState(false);
  const [vrSupported, setVrSupported] = useState(false);
  const [storm, setStorm] = useState<StormState | null>(null);
  const [lostLitres, setLostLitres] = useState(0);
  const [inVr, setInVr] = useState(false);
  const [lying, setLying] = useState(false);
  const [problem, setProblem] = useState<string>();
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
  const saying = useSentence(captionText);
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
    worldRef.current?.apply(next);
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
    stormRef.current = null;
    setStorm(null);
    audioRef.current?.setRain(0);
    worldRef.current?.reset();
    worldRef.current?.applyStorm(null);
    lostRef.current = 0;
    setLostLitres(0);
    dispatch({ type: "restart" });
  }, [dispatch]);
  restartRef.current = restartLesson;

  /** Every button of the lesson, wherever it is pressed. */
  const press = useCallback<Press>(
    (id) => {
      const [what, which = ""] = id.split(":");
      const playing = stormRef.current;
      switch (what) {
        case "observe":
          return dispatch({ type: "observe" });
        case "choose":
          return dispatch({ type: "choose", option: which as DroughtOption });
        case "valve":
          return dispatch({ type: "open-first-flush" });
        case "pick":
          return dispatch({ type: "assembly", action: { kind: "pick", pieceId: which } });
        case "place":
          return dispatch({ type: "assembly", action: { kind: "place", socketId: which } });
        case "remove":
          return dispatch({ type: "assembly", action: { kind: "remove", socketId: which } });
        case "storm":
          return startStorm(which === "0.5" ? 0.5 : 1);
        case "storm-again":
          return startStorm(playing?.pace ?? 1);
        case "route":
          return routeTo(which as StormTarget);
        case "leaves":
          return clearLeaves();
        case "pause":
          return playing ? publishStorm(setStormPaused(playing, !playing.paused)) : undefined;
        case "allocate":
          return dispatch({ type: "allocate", target: which as SummerTarget });
        case "drink":
          return dispatch({ type: "try-drinking" });
        case "restart":
          return restartRef.current();
        case "retry":
          return dispatch({ type: "retry-storm" });
      }
    },
    [clearLeaves, dispatch, publishStorm, routeTo, startStorm],
  );
  pressRef.current = press;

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
      LENS,
      mount.clientWidth / mount.clientHeight,
      0.05,
      200,
    );
    camera.position.set(0.1, 2.1, 8.9);
    const view = createLessonCamera(camera, mount, { reducedMotion });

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

    const boards = createLessonBoards(scene);
    let asking: Asking = null;

    const carryPoint = new THREE.Vector3();
    const carryDirection = new THREE.Vector3();
    const pointer = new THREE.Vector2();
    const carryPointer = new THREE.Vector2();
    const pointerCaster = new THREE.Raycaster();
    const onPointerMove = (event: PointerEvent) => {
      const bounds = renderer.domElement.getBoundingClientRect();
      pointer.set(
        ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
        -((event.clientY - bounds.top) / bounds.height) * 2 + 1,
      );
    };
    renderer.domElement.addEventListener("pointermove", onPointerMove);

    // Dragging the scene looks round a little; the view comes back with the next step.
    const look = { yaw: 0, pitch: 0 };
    let looking: { id: number; x: number; y: number } | null = null;
    const onLookStart = (event: PointerEvent) => {
      onPointerMove(event);
      if (!looking && event.button === 0) looking = { id: event.pointerId, x: event.clientX, y: event.clientY };
    };
    const onLook = (event: PointerEvent) => {
      if (looking?.id !== event.pointerId) return;
      look.yaw = THREE.MathUtils.clamp(look.yaw + (event.clientX - looking.x) * 0.0025, -LOOK.side, LOOK.side);
      look.pitch = THREE.MathUtils.clamp(look.pitch + (event.clientY - looking.y) * 0.0025, -LOOK.down, LOOK.up);
      looking = { id: event.pointerId, x: event.clientX, y: event.clientY };
    };
    const onLookEnd = (event: PointerEvent) => {
      if (looking?.id === event.pointerId) looking = null;
    };
    renderer.domElement.addEventListener("pointerdown", onLookStart);
    window.addEventListener("pointermove", onLook);
    window.addEventListener("pointerup", onLookEnd);
    window.addEventListener("pointercancel", onLookEnd);

    /** The part of the lesson no panel covers, in pixels. */
    const clearArea = (): Area | null =>
      clearRef.current ?? (startedRef.current ? frameFor(mount.clientWidth, mount.clientHeight).clear : null);
    /** How far the camera has stepped back from where the stage puts it. */
    let steppedBack = 0;
    const getCarryPoint = () => {
      if (renderer.xr.isPresenting) {
        activeController.updateMatrixWorld(true);
        carryPoint.setFromMatrixPosition(activeController.matrixWorld);
        carryDirection
          .set(0, 0, -1)
          .transformDirection(activeController.matrixWorld);
        return carryPoint.addScaledVector(carryDirection, 2);
      }
      // Keep the piece in the clear part and out of the ground.
      const [w, h] = [mount.clientWidth, mount.clientHeight];
      const area = clearArea() ?? { left: 0, right: w, top: 0, bottom: h };
      carryPointer.set(
        THREE.MathUtils.clamp(pointer.x, (area.left / w) * 2 - 1, (area.right / w) * 2 - 1),
        THREE.MathUtils.clamp(pointer.y, 1 - (area.bottom / h) * 2, 1 - ((area.top + h * 0.08) / h) * 2),
      );
      pointerCaster.setFromCamera(carryPointer, camera);
      carryPoint
        .copy(pointerCaster.ray.origin)
        .addScaledVector(pointerCaster.ray.direction, (worldRef.current?.carryDistance() ?? 4) + steppedBack);
      carryPoint.y = Math.max(0.3, carryPoint.y);
      return carryPoint;
    };

    let socketInput: SocketInput | null = null;
    /** A storm that runs is not thrown away by one press; a paused one may be left. */
    const stormRuns = () => stormRef.current !== null && !stormResult(stormRef.current).finished;
    const goOn = () => {
      if (!stormRuns()) dispatch({ type: "continue" });
    };
    const goBack = () => {
      if (!stormRuns() || stormRef.current!.paused) dispatch({ type: "back" });
    };
    /** While a question waits for its answer, so does the storm. */
    let heldByQuestion = false;
    const ask = (what: Asking) => {
      if (what && stormRuns() && !stormRef.current!.paused) {
        heldByQuestion = true;
        publishStorm(setStormPaused(stormRef.current!, true));
      } else if (!what && heldByQuestion) {
        heldByQuestion = false;
        if (stormRef.current) publishStorm(setStormPaused(stormRef.current, false));
      }
      asking = what;
    };

    const pressBoard = (button: string) => {
      if (button === "nav:restart") ask("restart");
      else if (button === "nav:exit") ask("exit");
      else if (button === "yes" || button === "no") {
        const what = asking;
        // On the way out of VR the storm stays paused.
        if (button === "yes") heldByQuestion = false;
        ask(null);
        if (button === "yes" && what === "restart") restartRef.current();
        if (button === "yes" && what === "exit") void renderer.xr.getSession()?.end();
      } else if (button === "nav:next") goOn();
      else if (button === "nav:back") goBack();
      else if (button.startsWith("answer:")) pressRef.current(button.slice(7));
    };
    const controllerRay = new THREE.Ray();
    const rayOf = (controller: THREE.Object3D) => {
      controller.updateWorldMatrix(true, false);
      controllerRay.origin.setFromMatrixPosition(controller.matrixWorld);
      controllerRay.direction.set(0, 0, -1).transformDirection(controller.matrixWorld);
      return controllerRay;
    };

    const interaction = createInteractionSystem({
      camera,
      domElement: renderer.domElement,
      xrControllers: controllers,
      cursor: { hover: "pointer", idle: "grab" },
      onSelect: (id) => {
        // The nearest thing wins the trigger, so a piece in front of a board is taken first.
        if (id.startsWith("board:")) {
          const button = boards.hit(rayOf(activeController))?.button;
          if (button) pressBoard(button);
          return;
        }
        if (asking) return;
        if (id === RAINDROP_ID) {
          dispatch({ type: "observe" });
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
    boards.meshes.forEach((mesh, index) => interaction.register(`board:${index}`, mesh));

    const questVr = createQuestVrControls({
      renderer,
      scene,
      camera,
      controllers,
      onPrimary: () => {
        if (!asking) goOn();
      },
      onBack: () => {
        if (!asking) goBack();
      },
      onNarrate: () =>
        playNarration(narrationFor(stateRef.current)),
      startPosition: new THREE.Vector3(0, 0, 2.6),
      movementBounds: new THREE.Box2(
        new THREE.Vector2(-18, -1),
        new THREE.Vector2(18, 13),
      ),
      gripExits: false,
      // Leaving VR is a button on the board, which asks first.
      buttonsExit: false,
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
      interaction.register(RAINDROP_ID, world.raindrop, { highlightColor: HIGHLIGHT });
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
    let lastLostUiAt = 0;
    // ---------------------------------------------------------------- the camera of a flat screen
    type Focus = { position: THREE.Vector3; target: THREE.Vector3 };
    interface Shown { focus: Focus; work: readonly Place[] }
    const standing: Focus = { position: camera.position.clone(), target: new THREE.Vector3(1.15, 1.5, 1.2) };
    let shown: Shown | null = null;
    /** The work the camera is fitted to now; on the way to a new step it slides from the old places to the new. */
    let fittedTo: readonly Place[] = [];
    let glide: { from: Focus; work: readonly Place[]; look: { yaw: number; pitch: number }; t: number } | null = null;
    const works = new Map<string, readonly Place[]>();
    /** What must stay clear: the work, and Pixi too where the window has the room. */
    const workNow = (world: RainwaterScene, { stage, observedRunoff }: RainwaterState): readonly Place[] => {
      const roomy = frameFor(mount.clientWidth, mount.clientHeight).kind === "cards";
      const key = `${stage} ${observedRunoff} ${roomy}`;
      const known = works.get(key);
      if (known) return known;
      const work = viewOf(stage, observedRunoff);
      const all = roomy ? [...work, ...pixiBox(world.pixiSpot(stage).position.toArray())] : work;
      works.set(key, all);
      return all;
    };
    const mixed = (from: readonly Place[], to: readonly Place[], t: number): readonly Place[] =>
      t >= 1 || from.length === 0
        ? to
        : Array.from({ length: Math.max(from.length, to.length) }, (_, i): Place => {
            const [a, b] = [from[i % from.length]!, to[i % to.length]!];
            return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
          });
    const onPage = new THREE.Vector3();
    const toPage = (place: THREE.Vector3): [number, number] => {
      onPage.copy(place).project(camera);
      return [((onPage.x + 1) / 2) * mount.clientWidth, ((1 - onPage.y) / 2) * mount.clientHeight];
    };
    const corner = new THREE.Vector3();
    let seenFrom: SeenFrom = "wide";
    const frameScene = (world: RainwaterScene, delta: number, jump: boolean) => {
      const now = stateRef.current;
      const tall = mount.clientHeight > mount.clientWidth * 0.9;
      const focus = world.focusFor(now.stage, now.observedRunoff, tall);
      const from = tall ? "tall" : "wide";
      if (from !== seenFrom) world.seenFrom((seenFrom = from));
      const work = workNow(world, now);
      if (!shown || shown.focus !== focus || shown.work !== work) {
        const newStep = shown?.focus !== focus || shown.work.length === work.length;
        if (shown && newStep && !jump && !reducedMotion) {
          glide = {
            from: { position: standing.position.clone(), target: standing.target.clone() },
            work: fittedTo,
            look: { ...look },
            t: 0,
          };
        } else {
          glide = null;
          jump = true;
          if (newStep) look.yaw = look.pitch = 0;
        }
        shown = { focus, work };
      }
      let t = 1;
      if (glide) {
        glide.t = Math.min(1, glide.t + delta / FOCUS_SECONDS);
        t = THREE.MathUtils.smoothstep(glide.t, 0, 1);
        look.yaw = glide.look.yaw * (1 - t);
        look.pitch = glide.look.pitch * (1 - t);
        standing.position.lerpVectors(glide.from.position, focus.position, t);
        standing.target.lerpVectors(glide.from.target, focus.target, t);
        fittedTo = mixed(glide.work, work, t);
      } else {
        standing.position.copy(focus.position);
        standing.target.copy(focus.target);
        fittedTo = work;
      }
      if (glide || jump) view.stand(standing.position.toArray(), standing.target.toArray());
      view.setClear(clearArea());
      view.frame({ step: "lesson", work: fittedTo, wide: LENS, back: STEP_BACK }, glide !== null || jump);
      if (glide && glide.t >= 1) glide = null;
      camera.rotation.set(view.base.x + look.pitch, view.base.y + look.yaw, 0, "YXZ");
      camera.updateMatrixWorld();
      steppedBack = camera.position.distanceTo(standing.position);
      // On a small screen Pixi may find no clear room, and is better out of view than half behind a panel.
      const area = clearArea();
      if (!glide && look.yaw === 0 && look.pitch === 0) {
        world.showPixi(!area || pixiBox(world.pixiSpot(now.stage).position.toArray()).every((place) => {
          const [x, y] = toPage(corner.set(...place));
          return x > area.left && x < area.right && y > area.top && y < area.bottom;
        }));
      }
    };

    // ---------------------------------------------------------------- the boards of a headset
    const eye = new THREE.Vector3();
    const gaze = new THREE.Vector3();
    /** Where the boards were stood, and which way the child faced. */
    const stoodAt = new THREE.Vector3();
    let stoodFacing = 0;
    let boardsDue = false;
    let waited = 0;
    let lostFor = 0;
    let told = "";
    let boardsDrawnAt = -1;
    let drawnFrom: readonly unknown[] = [];
    const headingNow = () => {
      camera.getWorldDirection(gaze);
      return THREE.MathUtils.radToDeg(Math.atan2(gaze.x, -gaze.z));
    };
    const apart = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);
    const placeBoards = (facing: number) => {
      camera.getWorldPosition(eye);
      boards.place(eye, facing, BOARDS[stateRef.current.stage]);
      stoodAt.copy(eye);
      stoodFacing = facing;
      boardsDue = false;
      waited = 0;
      lostFor = 0;
    };
    const updateBoards = (delta: number, elapsed: number) => {
      // The headset tells where the child is a few frames after VR starts.
      if (boardsDue && (camera.position.y > 0.3 || (waited += 1) > 40)) placeBoards(0);
      camera.getWorldPosition(eye);
      camera.getWorldDirection(gaze);
      const read = boards.meshes.find((mesh) => mesh.position.clone().sub(eye).angleTo(gaze) < THREE.MathUtils.degToRad(25));
      const reading = read !== undefined;
      /** A board that hangs clear of the work may be read in peace; one in front of the work moves away. */
      const clear = read !== undefined && read.position.clone().sub(eye).angleTo(gaze) < THREE.MathUtils.degToRad(15) && apart(0, THREE.MathUtils.radToDeg(Math.atan2(read.position.x - eye.x, eye.z - read.position.z))) > 30;
      // Boards the child has walked or turned away from come along, once they have stood there for a moment.
      // The work is straight ahead, so once the child faces it again the boards go back to its sides.
      const back = stoodFacing !== 0 && apart(0, headingNow()) < 45 && !clear;
      const left = back || eye.distanceTo(stoodAt) > 0.9 || Math.abs(eye.y - stoodAt.y) > 0.2 || (apart(stoodFacing, headingNow()) > 78 && !reading);
      lostFor = left && !boardsDue ? lostFor + delta : 0;
      if (lostFor > (back ? 0.4 : 0.9)) placeBoards(back ? 0 : apart(stoodFacing, headingNow()) > 78 ? headingNow() : stoodFacing);
      // What the child does shows at once. The storm and the lost rain change all the time; twice a second is enough to read.
      const from = [stateRef.current, asking, lineRef.current, stormRef.current?.active, stormRef.current?.blocked, stormRef.current?.paused, stormRef.current, lostRef.current];
      const changed = from.findIndex((value, i) => value !== drawnFrom[i]);
      if (changed >= 0 && (changed < 6 || elapsed - boardsDrawnAt >= 0.5)) {
        boardsDrawnAt = elapsed;
        drawnFrom = from;
        const layout = rainwaterView({ state: stateRef.current, storm: stormRef.current, lost: lostRef.current, line: lineRef.current, vr: true });
        boards.setContent(layout, asking);
        if (layout.host.said && layout.host.words !== told) {
          for (const { gamepad } of renderer.xr.getSession()?.inputSources ?? []) void gamepad?.hapticActuators?.[0]?.pulse?.(0.3, 60)?.catch?.(() => undefined);
        }
        told = layout.host.words;
      }
      boards.hover(controllers.map((controller) => boards.hit(rayOf(controller))?.button).find(Boolean) ?? null);
    };

    let vrSpotStage: RainwaterStageId | null = null;
    let wasPresenting = false;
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
        } else if (elapsed - lastStormUiAt >= 0.25) {
          lastStormUiAt = elapsed;
          setStorm(stepped);
        }
      }
      if (stateRef.current.stage === "rainy-day" && worldRef.current) {
        const lost = worldRef.current.lostLitres();
        // Told four times a second, so that the page and the boards are not drawn anew every frame.
        const counted = lost >= 10_000 ? lost : Math.floor(lost / 100) * 100;
        if (counted !== lostRef.current && (lost === 0 || lost >= 10_000 || elapsed - lastLostUiAt >= 0.25)) {
          lastLostUiAt = elapsed;
          lostRef.current = counted;
          setLostLitres(counted);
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
        boardsDue = true;
      } else if (!presenting) {
        vrSpotStage = null;
      }
      if (presenting) {
        updateBoards(delta, elapsed);
        interaction.updateXrHover();
      } else if (worldRef.current) {
        frameScene(worldRef.current, delta, wasPresenting);
      }
      wasPresenting = presenting;
      boards.show(presenting && startedRef.current && !boardsDue);
      renderer.render(scene, camera);
      if (rootRef.current && elapsed - lastStatsAt >= 1) {
        lastStatsAt = elapsed;
        publishRenderStats(rootRef.current, readRenderStats(renderer.info));
      }
    });

    // Watch the lesson's own box: the window tells of a change before the page has made it.
    const resize = () => {
      if (!renderer.xr.isPresenting) renderer.setSize(mount.clientWidth, mount.clientHeight);
    };
    const sized = new ResizeObserver(resize);
    sized.observe(mount);
    const onVrStart = () => {
      asking = null;
      vrSpotStage = null;
      told = "";
      drawnFrom = [];
      look.yaw = look.pitch = 0;
      view.release();
      worldRef.current?.showPixi(true);
      worldRef.current?.seenFrom((seenFrom = "headset"));
      setInVr(true);
    };
    let leavingVr = false;
    const onVrEnd = () => {
      // The storm has been paused by the end of VR; the child starts it again.
      heldByQuestion = false;
      asking = null;
      leavingVr = true;
      setInVr(false);
      window.setTimeout(() => {
        leavingVr = false;
        if (!disposed) resize();
      }, 0);
    };
    renderer.xr.addEventListener("sessionstart", onVrStart);
    renderer.xr.addEventListener("sessionend", onVrEnd);

    if (navigator.webdriver) {
      // Lets a browser test look at any moment of the lesson. Never there for a real visitor.
      const pageBox = (box: THREE.Box3): number[] | null => {
        const { min, max } = box;
        const at = pixiCorners(min, max).map((place) => ({ page: toPage(place), z: place.clone().project(camera).z }));
        if (at.some(({ z }) => z > 1)) return null;
        const [xs, ys] = [at.map(({ page }) => page[0]), at.map(({ page }) => page[1])];
        return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
      };
      const visible = (object: THREE.Object3D | null): boolean => !object || (object.visible && visible(object.parent));
      const test = {
        /** Shows the lesson as it is after these actions, played by the real rules. */
        play(actions: readonly RainwaterAction[], playing: StormState | null = null) {
          const next = actions.reduce(reduceRainwater, createRainwaterState());
          stateRef.current = next;
          worldRef.current?.apply(next);
          setState(next);
          publishStorm(playing);
          stopNarration();
        },
        work: () => [
          ...workOf(stateRef.current.stage, stateRef.current.observedRunoff).map((place) => toPage(corner.set(...place))),
          // What can really be used now, as measured from the scene.
          ...[...(worldRef.current?.targets ?? []), ...(worldRef.current?.stormTargets ?? [])]
            .filter(([id, object]) => {
              const build = assemblyStageOf(stateRef.current.stage);
              const now = build ? stateRef.current.assemblies[build] : null;
              return visible(object) && (now ? id in now.pieces || now.sockets.some((socket) => socket.id === id) : stateRef.current.stage === "storm" && /^(valve-|leaf)/.test(id));
            })
            .map(([, object]) => object)
            .map((object) => toPage(new THREE.Box3().setFromObject(object).getCenter(new THREE.Vector3()))),
        ],
        pixi: () => (worldRef.current && visible(worldRef.current.pixi) ? pageBox(new THREE.Box3().setFromObject(worldRef.current.pixi)) : null),
        arrow: () => {
          const arrow = worldRef.current?.guideArrow();
          return arrow?.visible ? toPage(arrow.position) : null;
        },
        settled: () => !glide && !view.moving,
        /** The middle of anything that can be used, in pixels. */
        at: (id: string) => {
          const world = worldRef.current;
          const object = id === FLUSH_VALVE_ID ? world?.valve : id === RAINDROP_ID ? world?.raindrop : world?.targets.get(id) ?? world?.stormTargets.get(id);
          return object && visible(object) ? toPage(solidMiddle(object)) : null;
        },
        place: (id: string) => {
          const world = worldRef.current;
          const object = id === FLUSH_VALVE_ID ? world?.valve : id === RAINDROP_ID ? world?.raindrop : world?.targets.get(id) ?? world?.stormTargets.get(id);
          return object && visible(object) ? solidMiddle(object).toArray() : null;
        },
        button: (id: string) => boards.buttonAt(id)?.toArray() ?? null,
        boards: () => [...boards.meshes, boards.note].map((mesh) => {
          mesh.updateWorldMatrix(true, false);
          mesh.geometry.computeBoundingBox();
          const { max } = mesh.geometry.boundingBox!;
          return { visible: mesh.visible, matrix: mesh.matrixWorld.toArray(), half: [max.x, max.y] };
        }),
        eye: () => camera.getWorldPosition(new THREE.Vector3()).toArray(),
        rig: () => ({ at: questVr.rig.position.toArray(), turn: questVr.rig.rotation.y }),
        workInWorld: () => workOf(stateRef.current.stage, stateRef.current.observedRunoff),
        arrowInWorld: () => {
          const arrow = worldRef.current?.guideArrow();
          return arrow?.visible ? arrow.position.toArray() : null;
        },
        info: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }),
      };
      Object.assign(window as TestWindow, { lessonTest: test, rainwaterTest: test });
    }

    // An interrupted storm waits: no water lost and no time jump on return.
    // It goes on by itself only when a browser tab comes back, and never when the child had paused it: putting a
    // headset on or closing its menu takes a moment, so there the child presses Carry on.
    let pausedForTab = false;
    const pauseStorm = (paused: boolean) => {
      if (!stormRef.current) return;
      if (paused) {
        pausedForTab = !leavingVr && !renderer.xr.isPresenting && document.hidden && !stormRef.current.paused;
        publishStorm(setStormPaused(stormRef.current, true));
        audio.setRain(0);
      } else if (pausedForTab && !renderer.xr.isPresenting) {
        pausedForTab = false;
        publishStorm(setStormPaused(stormRef.current, false));
      } else publishStorm(setStormPaused(stormRef.current, true));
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
      sized.disconnect();
      renderer.xr.removeEventListener("sessionstart", onVrStart);
      renderer.xr.removeEventListener("sessionend", onVrEnd);
      renderer.domElement.removeEventListener("pointerdown", onLookStart);
      window.removeEventListener("pointermove", onLook);
      window.removeEventListener("pointerup", onLookEnd);
      window.removeEventListener("pointercancel", onLookEnd);
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      controllers.forEach((controller) =>
        controller.removeEventListener("selectstart", onControllerSelect),
      );
      socketInput?.dispose();
      interaction.dispose();
      boards.dispose();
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
      setProblem(undefined);
      setStarted(true);
      window.setTimeout(
        () =>
          playNarration(narrationFor(stateRef.current)),
        900,
      );
    } catch {
      setProblem("VR did not start. Check the headset is awake, then try again.");
    }
  }, []);

  const saved = savedLitres(state);
  const stored = storedLitres(state);
  const recharged = rechargedLitres(state);
  const notice = rainwaterNotice(state);
  const finale = state.stage === "finale";
  const guideTarget = rainwaterGuideTarget(state, storm);
  // The cards have no captions switch, so Pixi's words always show: a child who hid them before could not bring them back.
  const line = narrationFor(state);
  startedRef.current = started;
  lineRef.current = line;
  const layout = rainwaterView({
    state,
    storm,
    lost: lostLitres,
    line,
    saying,
  });
  const onClearArea = useCallback((area: Area, width: number, height: number) => {
    clearRef.current = area;
    setLying(frameFor(width, height).kind === "low");
  }, []);

  const snapshot: LessonSnapshot = {
    experienceId: "experience-rainwater-storage",
    objective: OBJECTIVE,
    stageIndex: RAINWATER_STAGES.indexOf(state.stage),
    stageCount: RAINWATER_STAGES.length,
    stageId: state.stage,
    stageTitle: STAGE_TITLES[state.stage],
    cue: rainwaterPrompt(state),
    performedActionIds: [],
    recordedEvidenceIds: [],
    stageComplete: rainwaterCanContinue(state),
    lessonComplete: finale,
  };
  const goOn = () => dispatch({ type: "continue" });
  const goBack = () => dispatch({ type: "back" });
  const repeat = () => playNarration(narrationFor(stateRef.current));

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
        repeat();
      }}
      onEnterVr={vrSupported ? enterVR : undefined}
      onPrevious={goBack}
      onNext={goOn}
      evidence={layout.stops.flatMap(({ found }) => found)}
      completed={finale}
      glass={{
        layout,
        onChoice: press,
        onBack: goBack,
        onNext: goOn,
        // The More row of a lying phone has room for Repeat and Sound; both of these are on the start page too.
        onRestart: lying ? undefined : restartLesson,
        confirmRestart: "Start again from Step 1?",
        onRepeat: repeat,
        sound: true,
        onEnterVr: vrSupported && !inVr && !lying ? () => void enterVR() : undefined,
        alert: problem,
        onAlertRead: () => setProblem(undefined),
        onClearArea,
      }}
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
    </SimulationExperienceShell>
  );
}

/** The place on a thing nearest to its middle: the middle of a bent pipe is empty air. For browser tests. */
function solidMiddle(object: THREE.Object3D): THREE.Vector3 {
  const middle = new THREE.Box3().setFromObject(object).getCenter(new THREE.Vector3());
  const best = middle.clone();
  let near = Infinity;
  const [corner, centre] = [new THREE.Vector3(), new THREE.Vector3()];
  object.traverseVisible((part) => {
    if (!(part instanceof THREE.Mesh)) return;
    const position = part.geometry.getAttribute("position");
    const index = part.geometry.getIndex();
    for (let i = 0; i < (index?.count ?? position.count); i += 3) {
      centre.set(0, 0, 0);
      for (let j = 0; j < 3; j += 1) centre.add(corner.fromBufferAttribute(position, index ? index.getX(i + j) : i + j));
      centre.divideScalar(3).applyMatrix4(part.matrixWorld);
      const away = centre.distanceTo(middle);
      if (away < near) {
        near = away;
        best.copy(centre);
      }
    }
  });
  return best;
}

function pixiCorners(min: THREE.Vector3, max: THREE.Vector3): THREE.Vector3[] {
  return Array.from({ length: 8 }, (_, i) => new THREE.Vector3(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z));
}

/** The sentence of a spoken line that is being said about now, for the bar, which has room for one. */
function useSentence(line: string | null): string | null {
  const [at, setAt] = useState<{ line: string; index: number } | null>(null);
  const sentences = line?.match(/[^.!?]+[.!?]+/g)?.map((sentence) => sentence.trim()) ?? [];
  const index = at && at.line === line ? at.index : 0;
  const current = sentences[index];
  useEffect(() => {
    if (!line || !current) return;
    const timer = window.setTimeout(
      () => setAt({ line, index: index + 1 }),
      (current.split(/\s+/).length / WORDS_PER_SECOND) * 1000 + 300,
    );
    return () => window.clearTimeout(timer);
  }, [line, current, index]);
  return line === null ? null : current ?? null;
}
