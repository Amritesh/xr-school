'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useRouter } from 'next/navigation';
import type { LessonSnapshot } from '@xr-school/simulation-runtime';
import SimulationExperienceShell, {
  type ExperiencePreferences,
} from '@/components/simulation-experience/SimulationExperienceShell';
import SimulationCanvasHost from '@/components/simulation-experience/SimulationCanvasHost';
import type { Part, Terminal, WireId } from '@/lib/circuit/circuitDomain';
import {
  ELECTRIC_SCENES,
  QUIZ,
  SAFETY_SCENARIOS,
  createElectricState,
  narrationFor,
  reduceElectric,
  showMeScript,
  stageComplete,
  stationCircuit,
  type ElectricAction,
  type ElectricSceneId,
  type ElectricState,
} from '@/lib/electricLabLesson';
import { actionForTarget, choicesFor, dropResult, hudChoicesFor, keyboardOrder } from '@/lib/electricLabInput';
import {
  createElectricLabScene,
  targetsFor,
  vrYawFor,
  type ElectricLabScene,
  type ElectricTargetId,
} from '@/lib/electricLabScene';
import { createElectricAudio, soundsFor } from '@/lib/electricLabSounds';
import {
  ELECTRIC_CHAPTER_HREF,
  buildCoach,
  coachHint,
  sentence,
  guideFor,
  torchCoach,
  type BuildCoach,
  type ElectricGuide,
  type WireEnd,
} from '@/lib/electricLabGuide';
import type { PixiFace } from '@/lib/pixi/pixi';
import { createVrHudPanel, type VrHudButtonId, type VrHudContent } from '@/lib/vr/vrHudPanel';
import { createVrLocomotion } from '@/lib/vr/vrLocomotion';
import { createVrPlayerRig } from '@/lib/vr/vrPlayerRig';
import { createGlbAssetLoader } from '@/lib/world-builder/glbAssets';
import { createGuidedCamera } from '@/lib/world-builder/guidedCamera';
import { createInteractionSystem } from '@/lib/world-builder/interactionSystem';
import { publishRenderStats, readRenderStats } from '@/lib/world-builder/renderBudget';
import {
  createWebSimulationRuntime,
  type WebSimulationRuntime,
  type WebSimulationUpdates,
} from '@/lib/world-builder/webSimulationRuntime';
import { playNarration, stopNarration, unlockNarration } from './narrationAudio';

const SCENE_TITLES: Record<ElectricSceneId, string> = {
  current: 'What Is Electric Current?',
  build: 'Build a Simple Circuit',
  materials: 'Conductors and Insulators',
  torch: 'Fix the Torch',
  uses: 'Electricity Around Us',
  safety: 'Electrical Safety',
  quiz: 'Quick Quiz',
};

const OBJECTIVE = 'Find out what electric current is, build a working circuit, test materials and learn to stay safe.';
const SHOW_ME_SECONDS = 1.0;
const HIGHLIGHT = 0x7ce7ff;
/** Rough speaking rate used to keep Pixi "talking" while a narration line plays (words per second). */
const WORDS_PER_SECOND = 2.6;

/** The current-flow loops each station draws; the viewer reads them back for the data-flow hook. */
const FLOW_LOOPS: Record<ElectricSceneId, readonly string[]> = {
  current: ['s1'], build: ['build-A', 'build-B', 'build-C'], materials: ['s3'], torch: ['s4-1', 's4-2', 's4-3'], uses: ['s5-magnet'],
  safety: [], quiz: [],
};

const DEFAULT_PREFERENCES: ExperiencePreferences = {
  audio: true,
  subtitles: true,
  comfort: true,
  seated: false,
  reducedMotion: false,
};

const VR_HINTS: Partial<Record<ElectricSceneId, string>> = {
  current: 'Point at the big cell and pull the trigger.',
  build: 'Squeeze the grip on a part or a wire end, carry it to its place and let go.',
  materials: 'Point at a sample to put it in the tester, then at a tray to sort it.',
  torch: 'Point at the torch button, then at the part that stopped the current.',
  uses: 'Point at each exhibit to switch it on.',
  safety: 'Choose the safe thing to do.',
};

type Held = { kind: 'part'; part: Part } | { kind: 'wireEnd'; wire: WireId; end: 0 | 1 };
interface TrayButton { label: string; target?: ElectricTargetId; run: 'show-me' | 'hint' | ElectricAction | ElectricTargetId }

/** The keyboard and touch buttons for the station: every target the learner can act on now, in tab order. */
function trayButtonsFor(state: ElectricState, held: Held | null): TrayButton[] {
  const buttons: TrayButton[] = [];
  for (const id of keyboardOrder(state)) {
    // Wire ends and posts are never offered as a list of combinations: station 2's coach card names one at a time.
    if (id.startsWith('wire-') || id.startsWith('terminal-')) continue;
    const label = trayLabel(id, state, held);
    if (label) buttons.push({ label, target: id, run: id });
  }
  if (state.scene !== 'quiz') {
    buttons.push({ label: 'Hint', run: 'hint' });
    buttons.push({ label: 'Reset', run: { type: 'reset-scene' } });
    buttons.push({ label: 'Show me', run: 'show-me' });
  }
  return buttons;
}

function trayLabel(id: ElectricTargetId, state: ElectricState, _held: Held | null): string | null {
  const [kind] = id.split('-');
  if (kind === 'slot') return null;
  const action = actionForTarget(id, state);
  if (!action) return null;
  switch (action.type) {
    case 'toggle-big-cell': return state.current.on ? 'Switch the big cell off' : 'Switch the big cell on';
    case 'trace': return action.target === 'cell' ? 'Trace from the cell' : action.target === 'lamp' ? 'Trace through the lamp' : 'Trace back to the cell';
    case 'place': return `Place the ${action.part}`;
    case 'toggle-switch': return 'Flip the switch';
    case 'test-sample':
      if (id === 'tester') return 'Empty the tester';
      if (action.sample === null) return `Take the ${state.materials.inSlot} out`;
      return `Test the ${action.sample}`;
    case 'sort-sample': return action.tray === 'conductor' ? 'Sort into conductors' : 'Sort into insulators';
    case 'toggle-exhibit': return `Switch the ${action.exhibit} ${state.uses.on.includes(action.exhibit) ? 'off' : 'on'}`;
    case 'open-card': return `Open card ${action.scenario + 1}`;
    default: return null;
  }
}

const heldWire = (held: Held | null): WireEnd | null => (held?.kind === 'wireEnd' ? { wire: held.wire, end: held.end } : null);

/** Station 2's coach for this moment (null elsewhere, or once the station is done). */
function coachFor(state: ElectricState, held: Held | null): BuildCoach | null {
  return state.scene === 'build' ? buildCoach(state, heldWire(held)) : null;
}

/** The one step and its reason the coach card shows now (stations 2 and 4), for the hint and the VR panel. */
function coachLine(state: ElectricState, held: Held | null): { say: string; why: string } | null {
  return coachFor(state, held) ?? torchCoach(state);
}

/**
 * What the yellow arrow points at: a tray button the learner is hovering wins; on station 2 the coach's one object
 * (first) plus where it goes (second, for the dotted path); elsewhere the guide's next target.
 */
function arrowFor(state: ElectricState, held: Held | null, spot: ElectricTargetId | null): ElectricTargetId[] | undefined {
  if (spot) return [spot];
  const coach = coachFor(state, held);
  if (coach) {
    const ids: ElectricTargetId[] = [coach.target];
    const holding = heldWire(held);
    if (coach.pick) {
      const then = buildCoach(state, coach.pick);
      if (then) ids.push(then.target);
    } else if (holding && coach.target.startsWith('terminal-')) ids.push(`wire-${holding.wire}-${holding.end}`);
    return ids;
  }
  const arrow = guideFor(state).arrow;
  return arrow ? [...arrow] : undefined;
}

function faceFor(state: ElectricState): PixiFace {
  if (state.scene === 'safety' || stationCircuit(state).status === 'short') return 'careful';
  if (state.offerShowMe || (state.feedback !== null && !stageComplete(state) && state.wrongTries > 0)) return 'curious';
  return 'happy';
}

function snapshotOf(state: ElectricState, guide: ElectricGuide): LessonSnapshot {
  return {
    experienceId: 'experience-electric-current-lab',
    objective: OBJECTIVE,
    stageIndex: ELECTRIC_SCENES.indexOf(state.scene),
    stageCount: ELECTRIC_SCENES.length,
    stageId: state.scene,
    stageTitle: SCENE_TITLES[state.scene],
    cue: guide.next.label,
    performedActionIds: [],
    recordedEvidenceIds: [...state.evidence],
    stageComplete: stageComplete(state),
    lessonComplete: state.quiz.complete,
  };
}

export default function ElectricLabViewer() {
  const mountRef = useRef<HTMLDivElement>(null);
  const statsRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const worldRef = useRef<ElectricLabScene | null>(null);
  const stateRef = useRef<ElectricState>(createElectricState());
  const heldRef = useRef<Held | null>(null);
  const audioRef = useRef(true);
  const soundRef = useRef<ReturnType<typeof createElectricAudio> | null>(null);
  const hudDirtyRef = useRef(true);
  const showMeRef = useRef<{ queue: ElectricAction[]; wait: number } | null>(null);
  const speakingRef = useRef(0);
  const hintRef = useRef<string | null>(null);
  /** Lets a held VR grab be dropped (put back) when the board is reset or the station changes. */
  const cancelGrabRef = useRef<() => void>(() => {});
  const reducedMotionRef = useRef(false);
  /** The object of the tray button under the pointer or keyboard focus: the arrow moves onto it. */
  const spotRef = useRef<ElectricTargetId | null>(null);

  const [state, setState] = useState(stateRef.current);
  const [held, setHeldState] = useState<Held | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [preferences, setPreferences] = useState(DEFAULT_PREFERENCES);
  const [started, setStarted] = useState(false);
  const [vrSupported, setVrSupported] = useState(false);
  const [runtimeError, setRuntimeError] = useState('');
  const [ready, setReady] = useState(false);
  const router = useRouter();

  audioRef.current = preferences.audio;
  const narrate = useCallback((current: ElectricState) => {
    if (!audioRef.current) return;
    const text = narrationFor(current);
    playNarration(text);
    speakingRef.current = text.split(/\s+/).length / WORDS_PER_SECOND;
  }, []);

  const applyWorld = useCallback((current: ElectricState) => {
    const world = worldRef.current;
    if (!world) return;
    world.setHeld(heldWire(heldRef.current));
    world.apply(current, arrowFor(current, heldRef.current, spotRef.current));
    world.pixi.setFace(faceFor(current));
  }, []);

  const setHeld = useCallback((next: Held | null) => {
    heldRef.current = next;
    setHeldState(next);
    hudDirtyRef.current = true;
    applyWorld(stateRef.current);
  }, [applyWorld]);

  /** Hovering or focusing a tray button points the arrow at its object; leaving it gives the arrow back. */
  const spotlight = useCallback((id: ElectricTargetId | null) => {
    if (spotRef.current === id) return;
    spotRef.current = id;
    applyWorld(stateRef.current);
  }, [applyWorld]);

  const dispatch = useCallback((action: ElectricAction) => {
    const before = stateRef.current;
    const next = reduceElectric(before, action);
    if (next === before) return;
    stateRef.current = next;
    applyWorld(next);
    hudDirtyRef.current = true;
    setState(next);
    setHint(null);
    hintRef.current = null;
    if (next.scene !== before.scene || action.type === 'reset-scene') {
      cancelGrabRef.current();
      setHeld(null);
    }
    if (audioRef.current && soundRef.current) for (const sound of soundsFor(before, next)) soundRef.current.play(sound);
    if (narrationFor(next) !== narrationFor(before)) narrate(next);
  }, [applyWorld, narrate, setHeld]);

  /** Learner input always wins over a running "Show me". */
  const learnerDispatch = useCallback((action: ElectricAction) => {
    showMeRef.current = null;
    dispatch(action);
  }, [dispatch]);

  const startShowMe = useCallback(() => {
    const queue = showMeScript(stateRef.current);
    cancelGrabRef.current();
    setHeld(null);
    if (queue.length === 0) return;
    showMeRef.current = { queue, wait: 0 };
    if (reducedMotionRef.current) {
      for (const action of queue) dispatch(action);
      showMeRef.current = null;
    }
  }, [dispatch, setHeld]);

  const giveHint = useCallback(() => {
    const coach = coachLine(stateRef.current, heldRef.current);
    const guide = guideFor(stateRef.current);
    const text = coach ? `${coach.say}. ${coach.why} Look for the yellow arrow.`
      : `${sentence(guide.next.label)}${guide.arrow ? ' Look for the yellow arrow.' : ''}`;
    hintRef.current = text;
    hudDirtyRef.current = true;
    setHint(text);
  }, []);

  /** Desktop click, keyboard Enter and the VR trigger all land here: click a part or wire end, then its place. */
  const selectTarget = useCallback((id: ElectricTargetId) => {
    showMeRef.current = null;
    const current = stateRef.current;
    if (!targetsFor(current.scene).includes(id)) return;
    const holding = heldRef.current;
    if (id.startsWith('wire-')) {
      const [, wire, end] = id.split('-') as [string, WireId, string];
      const same = holding?.kind === 'wireEnd' && holding.wire === wire && holding.end === Number(end);
      setHeld(same ? null : { kind: 'wireEnd', wire, end: Number(end) as 0 | 1 });
      return;
    }
    if (id.startsWith('terminal-')) {
      if (holding?.kind !== 'wireEnd') return;
      const result = dropResult('wireEnd', { id, distance: 0 }, { wire: holding.wire, end: holding.end });
      setHeld(null);
      if (result !== 'return') dispatch(result);
      return;
    }
    const action = actionForTarget(id, current);
    if (action) dispatch(action);
  }, [dispatch, setHeld]);

  /** Back to station 1 with everything cleared. */
  const restart = useCallback(() => {
    showMeRef.current = null;
    cancelGrabRef.current();
    setHeld(null);
    setHint(null);
    const fresh = createElectricState();
    stateRef.current = fresh;
    applyWorld(fresh);
    hudDirtyRef.current = true;
    setState(fresh);
    narrate(fresh);
  }, [applyWorld, narrate, setHeld]);

  useEffect(() => {
    if ('xr' in navigator) {
      void (navigator as Navigator & {
        xr: { isSessionSupported(mode: string): Promise<boolean> };
      }).xr.isSessionSupported('immersive-vr').then(setVrSupported).catch(() => setVrSupported(false));
    }
  }, []);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const mountElement = mount;
    let cancelled = false;
    let host: WebSimulationRuntime | undefined;
    let renderUpdate: WebSimulationUpdates['renderUpdate'];
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    reducedMotionRef.current = reducedMotion;

    async function initialize() {
      const scene = new THREE.Scene();
      scene.background = new THREE.Color('#d8e6ea');
      // Ambient occlusion redraws every object; skip it to stay inside the Quest draw-call budget.
      scene.userData.postProcessing = { ambientOcclusion: false };
      const camera = new THREE.PerspectiveCamera(55, 1, 0.03, 60);
      host = createWebSimulationRuntime({
        mount: mountElement,
        scene,
        camera,
        updates: {
          fixedUpdate() {},
          renderUpdate(context) { renderUpdate?.(context); },
        },
      });
      const renderer = host.renderer;
      rendererRef.current = renderer;
      // Every pass of the presentation pipeline counts towards the budget.
      renderer.info.autoReset = false;

      const assets = createGlbAssetLoader(renderer);
      host.resources.register('electric-lab-assets', () => assets.dispose());
      const world = await createElectricLabScene(scene, assets, {
        reducedMotion,
        onEvent: event => dispatch(event),
        onDiagnostic: message => console.warn(message),
      });
      if (cancelled) {
        world.dispose();
        return;
      }
      worldRef.current = world;
      applyWorld(stateRef.current);
      host.resources.register('electric-lab-scene', () => {
        world.dispose();
        if (worldRef.current === world) worldRef.current = null;
      });
      const audio = createElectricAudio();
      soundRef.current = audio;
      host.resources.register('electric-lab-audio', () => {
        audio.dispose();
        if (soundRef.current === audio) soundRef.current = null;
      });

      const vrRig = createVrPlayerRig({
        renderer,
        scene,
        camera,
        spawn: { position: world.vrSpotFor(stateRef.current.scene), lookAt: world.focusFor(stateRef.current.scene).target },
      });
      host.resources.register('electric-lab-rig', () => vrRig.dispose());

      const guidedCamera = createGuidedCamera(camera, renderer.domElement, { transitionSeconds: 0.8 });
      guidedCamera.focusOn(world.focusFor(stateRef.current.scene), { animate: false });
      host.resources.register('electric-lab-camera', () => guidedCamera.dispose());
      let framed: ElectricSceneId | null = stateRef.current.scene;
      const placeRig = (at: ElectricSceneId) => {
        vrRig.rig.position.copy(world.vrSpotFor(at));
        vrRig.rig.rotation.set(0, vrYawFor(at), 0);
        vrRig.rig.updateMatrixWorld(true);
      };

      const hud = createVrHudPanel({ scene });
      host.resources.register('electric-lab-hud', () => hud.dispose());
      const goStation = (step: 1 | -1) => {
        const current = stateRef.current;
        if (current.finished) {
          const index = ELECTRIC_SCENES.indexOf(current.scene) + step;
          const scene = ELECTRIC_SCENES[index];
          if (scene) learnerDispatch({ type: 'goto', scene });
        } else learnerDispatch(step === 1 ? { type: 'continue' } : { type: 'back' });
      };
      const hudAction = (id: VrHudButtonId) => {
        const current = stateRef.current;
        if (id === 'previous') goStation(-1);
        else if (id === 'next') goStation(1);
        else if (id === 'replay') narrate(current);
        else if (id === 'restart') restart();
        else if (id === 'help') startShowMe();
        else if (id === 'exit') void renderer.xr.getSession()?.end();
        else if (id.startsWith('choice-')) {
          const choice = hudChoicesFor(current)[id.endsWith('a') ? 0 : id.endsWith('b') ? 1 : 2];
          if (choice === 'show-me') startShowMe();
          else if (choice === 'hint') giveHint();
          else if (choice) learnerDispatch(choice.action);
        }
      };

      const allTargets = [...new Set(ELECTRIC_SCENES.flatMap(id => targetsFor(id)))];
      const isTarget = (id: string): id is ElectricTargetId => (allTargets as string[]).includes(id);
      const interaction = createInteractionSystem({
        camera,
        domElement: renderer.domElement,
        xrControllers: vrRig.controllers,
        onSelect: id => {
          const button = hud.buttonIdFor(id);
          if (button) {
            hudAction(button);
            return;
          }
          if (isTarget(id)) selectTarget(id);
        },
      });
      for (const mesh of Object.values(hud.buttons)) interaction.register(mesh.name, mesh);
      for (const id of allTargets) {
        const object = world.target(id);
        if (object) interaction.register(id, object, { highlightColor: HIGHLIGHT });
      }
      host.resources.register('electric-lab-interaction', () => interaction.dispose());

      const locomotion = createVrLocomotion({
        renderer,
        rig: vrRig.rig,
        locomotion: 'boundedTeleport',
        movementBounds: new THREE.Box3(new THREE.Vector3(-5.4, -1, -2.4), new THREE.Vector3(5.4, 3, 4.8)),
        onPrimary: () => goStation(1),
        onBack: () => goStation(-1),
        onNarrate: () => narrate(stateRef.current),
      });
      host.resources.register('electric-lab-locomotion', () => locomotion.dispose());

      // ------------------------------------------------------------ one-hand grab (controller squeeze), station 2
      const raycaster = new THREE.Raycaster();
      const origin = new THREE.Vector3();
      const direction = new THREE.Vector3();
      const carried = new THREE.Vector3();
      type Grab = { held: Held; object: THREE.Object3D; source: THREE.Object3D; distance: number };
      let grab: Grab | null = null;

      const grabbables = (): { held: Held; object: THREE.Object3D }[] => {
        const current = stateRef.current;
        if (current.scene !== 'build') return [];
        const out: { held: Held; object: THREE.Object3D }[] = [];
        for (const part of ['battery', 'switch', 'bulb'] as const) {
          const object = world.target(`part-${part}`);
          if (object && !current.build.placed.includes(part)) out.push({ held: { kind: 'part', part }, object });
        }
        for (const wire of ['A', 'B', 'C'] as const) {
          for (const end of [0, 1] as const) out.push({ held: { kind: 'wireEnd', wire, end }, object: world.wireEndObject(wire, end) });
        }
        return out;
      };
      const setRay = (source: THREE.Object3D) => {
        source.updateMatrixWorld(true);
        origin.setFromMatrixPosition(source.matrixWorld);
        direction.set(0, 0, -1).transformDirection(source.matrixWorld);
        raycaster.ray.set(origin, direction);
      };
      const onSqueezeStart = (event: { target: unknown }) => {
        if (grab) return; // one hand at a time
        const source = event.target as THREE.Object3D;
        setRay(source);
        let best: { held: Held; object: THREE.Object3D; distance: number } | null = null;
        for (const candidate of grabbables()) {
          const hit = raycaster.intersectObject(candidate.object, true)[0];
          if (hit && (!best || hit.distance < best.distance)) best = { ...candidate, distance: hit.distance };
        }
        if (!best) return;
        showMeRef.current = null;
        grab = { held: best.held, object: best.object, source, distance: best.distance };
        setHeld(best.held);
      };
      const moveGrab = () => {
        if (!grab) return;
        setRay(grab.source);
        carried.copy(origin).addScaledVector(direction, grab.distance);
        const parent = grab.object.parent;
        if (parent) parent.worldToLocal(carried);
        grab.object.position.copy(carried);
      };
      const endGrab = (cancelled: boolean) => {
        if (!grab) return;
        const { held: carriedItem, object } = grab;
        grab = null;
        setHeld(null);
        if (!cancelled) {
          const at = object.getWorldPosition(new THREE.Vector3());
          const kind = carriedItem.kind === 'part' ? 'part' : 'wireEnd';
          const result = dropResult(
            kind,
            world.nearestSnap(kind, at),
            carriedItem.kind === 'part' ? carriedItem.part : { wire: carriedItem.wire, end: carriedItem.end },
          );
          if (result !== 'return') dispatch(result);
        }
        // A rejected drop goes back to its tray or post; an accepted one snaps into place.
        applyWorld(stateRef.current);
      };
      cancelGrabRef.current = () => endGrab(true);
      const onSqueezeEnd = (event: { target: unknown }) => {
        if (grab && grab.source === event.target) endGrab(false);
      };
      const onSessionStart = () => {
        placeRig(stateRef.current.scene);
        framed = stateRef.current.scene;
      };
      const onSessionEnd = () => {
        endGrab(true);
        framed = null; // refocus the desktop camera on the current station
      };
      for (const controller of vrRig.controllers) {
        controller.addEventListener('squeezestart', onSqueezeStart);
        controller.addEventListener('squeezeend', onSqueezeEnd);
      }
      renderer.xr.addEventListener('sessionstart', onSessionStart);
      renderer.xr.addEventListener('sessionend', onSessionEnd);
      host.resources.register('electric-lab-input', () => {
        for (const controller of vrRig.controllers) {
          controller.removeEventListener('squeezestart', onSqueezeStart);
          controller.removeEventListener('squeezeend', onSqueezeEnd);
        }
        renderer.xr.removeEventListener('sessionstart', onSessionStart);
        renderer.xr.removeEventListener('sessionend', onSessionEnd);
        cancelGrabRef.current = () => {};
      });

      let lastStatsAt = 0;
      let flowShown = '';
      const viewer = new THREE.Vector3();
      renderUpdate = context => {
        const w = worldRef.current;
        if (!w) return;
        const dt = context.frameDeltaSeconds;
        const current = stateRef.current;
        if (grab) moveGrab();

        const showMe = showMeRef.current;
        if (showMe) {
          showMe.wait -= dt;
          if (showMe.wait <= 0) {
            const next = showMe.queue.shift();
            if (next) dispatch(next);
            showMe.wait = SHOW_ME_SECONDS;
            if (showMe.queue.length === 0) showMeRef.current = null;
          }
        }
        speakingRef.current = Math.max(0, speakingRef.current - dt);
        w.pixi.setSpeaking(speakingRef.current > 0);
        (renderer.xr.isPresenting ? renderer.xr.getCamera() : camera).getWorldPosition(viewer);
        w.update(dt, viewer);

        if (current.scene !== framed) {
          framed = current.scene;
          if (renderer.xr.isPresenting) placeRig(current.scene);
          else guidedCamera.focusOn(w.focusFor(current.scene), { animate: !reducedMotion });
        }
        interaction.setSuggested(arrowFor(current, heldRef.current, spotRef.current)?.[0]);

        if (renderer.xr.isPresenting) {
          locomotion.update(dt);
          interaction.updateXrHover();
          if (hudDirtyRef.current) {
            hudDirtyRef.current = false;
            hud.setContent(hudContent(current, hintRef.current, heldRef.current));
          }
          hud.setVisible(true);
          hud.update(renderer.xr.getCamera(), dt);
        } else {
          hud.setVisible(false);
          guidedCamera.update(dt);
        }
        interaction.update(context.elapsedSeconds);

        const stats = statsRef.current;
        if (stats) {
          // Read back from the scene, not the lesson state: are the beads on this station moving?
          const flow = FLOW_LOOPS[current.scene].some(id => w.flowLevel(id) > 0) ? 'moving' : 'stopped';
          if (flow !== flowShown) {
            flowShown = flow;
            stats.setAttribute('data-flow', flow);
          }
          if (context.elapsedSeconds - lastStatsAt >= 1) {
            lastStatsAt = context.elapsedSeconds;
            publishRenderStats(stats, readRenderStats(renderer.info));
          }
        }
        renderer.info.reset();
      };
      await host.initialize();
      setReady(true);
    }

    void initialize().catch(error => {
      if (!cancelled) setRuntimeError(error instanceof Error ? error.message : String(error));
      void host?.dispose();
    });
    return () => {
      cancelled = true;
      stopNarration();
      worldRef.current = null;
      rendererRef.current = null;
      void host?.dispose();
    };
  }, [applyWorld, dispatch, giveHint, learnerDispatch, narrate, restart, selectTarget, setHeld, startShowMe]);

  const enterVr = useCallback(async () => {
    const xr = (navigator as Navigator & {
      xr?: { requestSession(mode: string, options: object): Promise<XRSession> };
    }).xr;
    if (!rendererRef.current || !xr) return;
    try {
      unlockNarration();
      const session = await xr.requestSession('immersive-vr', {
        requiredFeatures: ['local-floor'],
        optionalFeatures: ['bounded-floor', 'hand-tracking'],
      });
      await rendererRef.current.xr.setSession(session);
      hudDirtyRef.current = true;
      setStarted(true);
      narrate(stateRef.current);
    } catch (error) {
      setRuntimeError(error instanceof Error ? error.message : 'The headset could not start immersive mode.');
    }
  }, [narrate]);

  const guide = useMemo(() => guideFor(state), [state]);
  const snapshot = useMemo(() => snapshotOf(state, guide), [state, guide]);
  const circuit = useMemo(() => stationCircuit(state), [state]);
  const torch = torchCoach(state);
  // Station 4's choices live on its coach card (below), not in a second list.
  const choices = (torch ? [] : choicesFor(state)).map(choice => ({
    id: choice.id,
    label: choice.label,
    onActivate: () => learnerDispatch(choice.action),
  }));
  const coach = coachFor(state, held);
  const tray = trayButtonsFor(state, held);
  const nextTarget = arrowFor(state, held, null)?.[0];
  const runCoach = (step: BuildCoach) => {
    spotlight(null);
    showMeRef.current = null;
    if (step.pick) setHeld({ kind: 'wireEnd', ...step.pick });
    else if (step.action) {
      if (step.action.type === 'connect') setHeld(null);
      learnerDispatch(step.action);
    }
  };
  /** Point the arrow at a tray button's object while the pointer or focus is on it. */
  const spotProps = (target: ElectricTargetId | undefined) => (target ? {
    onMouseEnter: () => spotlight(target),
    onMouseLeave: () => spotlight(null),
    onFocus: () => spotlight(target),
    onBlur: () => spotlight(null),
  } : {});
  const finishChapter = useCallback(() => {
    stopNarration();
    void rendererRef.current?.xr.getSession()?.end();
    router.push(ELECTRIC_CHAPTER_HREF);
  }, [router]);
  const runTray = (button: TrayButton) => {
    if (button.run === 'show-me') startShowMe();
    else if (button.run === 'hint') giveHint();
    else if (typeof button.run === 'string') selectTarget(button.run);
    else learnerDispatch(button.run);
  };

  return (
    <SimulationExperienceShell
      title="Electric Current"
      classContext="Grades 6–7 Science · The Mystery of the Missing Current"
      objective={OBJECTIVE}
      snapshot={snapshot}
      started={started}
      preferences={preferences}
      onPreferencesChange={setPreferences}
      onStartBrowser={() => {
        unlockNarration();
        setStarted(true);
        narrate(stateRef.current);
      }}
      onEnterVr={vrSupported ? enterVr : undefined}
      onPrevious={() => (state.quiz.complete ? finishChapter() : learnerDispatch({ type: 'back' }))}
      onRestart={restart}
      onNext={() => learnerDispatch({ type: 'continue' })}
      evidence={evidenceFor(state)}
      completed={state.quiz.complete}
      completionEyebrow="Chapter complete"
      completionActionLabel="Finish chapter"
      completionHeadline="You found the missing current"
      completionBody="Current flows only around a complete path. Conductors let it through and insulators do not. A torch lights only with a cell that can push and a path with no gaps. Current gives us light, heat, movement and magnetism, and it must be used safely."
      choices={choices}
      caption={preferences.subtitles ? narrationFor(state) : undefined}
      feedback={hint ?? state.feedback ?? undefined}
      onReplayNarration={() => narrate(stateRef.current)}
      error={runtimeError || undefined}
    >
      <div
        ref={statsRef}
        data-testid="electric-lab"
        data-ready={ready}
        data-scene={state.scene}
        data-circuit={circuit.status}
        data-bulb-lit={circuit.bulbLit ? 'on' : 'off'}
        data-held={held ? (held.kind === 'part' ? held.part : `${held.wire}${held.end}`) : ''}
        data-guide-next={guide.next.kind}
        data-guide-station={guide.station}
        data-guide-step={guide.stepIndex}
        style={{ position: 'absolute', inset: 0 }}
      >
        <SimulationCanvasHost ref={mountRef} className="combustion-lab-world-mount" ariaLabel="Electricity science lab" />
      </div>
      {started && ready && (
        <GuidePanel guide={guide} finished={state.finished} onGoto={scene => learnerDispatch({ type: 'goto', scene })} />
      )}
      {started && ready && guide.next.kind === 'continue' && (
        <button
          type="button"
          className="combustion-lab-next-station"
          data-testid="next-station"
          onClick={() => learnerDispatch({ type: 'continue' })}
        >
          <span aria-hidden="true">✓</span> {guide.next.label} <span aria-hidden="true">→</span>
        </button>
      )}
      {started && ready && coach && (
        <section className="combustion-lab-action-tray electric-lab-coach" aria-label="Electric lab actions" data-testid="build-coach">
          <span>{held ? 'You are holding a wire end' : 'Next step'}</span>
          <strong>{coach.say}</strong>
          <small className="electric-lab-coach__why">{coach.why}</small>
          <div>
            <button
              type="button"
              className="secondary is-next"
              data-testid="coach-step"
              onClick={() => runCoach(coach)}
              {...spotProps(coach.target)}
            >
              {coach.say}
            </button>
            {held?.kind === 'wireEnd' && (
              <button type="button" className="secondary" onClick={() => setHeld(null)}>Put it back</button>
            )}
            {tray.filter(button => !button.target).map(button => (
              <button key={button.label} type="button" className="secondary" onClick={() => runTray(button)}>
                {button.label}
              </button>
            ))}
          </div>
        </section>
      )}
      {started && ready && torch && (
        <section className="combustion-lab-action-tray electric-lab-coach" aria-label="Electric lab actions" data-testid="torch-coach">
          <span>Next step</span>
          <strong>{torch.say}</strong>
          <small className="electric-lab-coach__why">{torch.why}</small>
          <div>
            {torch.action && (
              <button
                type="button"
                className="secondary is-next"
                data-testid="coach-step"
                onClick={() => {
                  spotlight(null);
                  showMeRef.current = null;
                  learnerDispatch(torch.action!);
                }}
                {...spotProps(torch.target ?? undefined)}
              >
                {torch.say}
              </button>
            )}
            {state.torch.phase === 'find' && choicesFor(state).map(choice => (
              <button
                key={choice.id}
                type="button"
                className={torch.target && choice.id === `look-${torch.target.slice('torch-'.length)}` ? 'secondary is-next' : 'secondary'}
                data-testid={choice.id}
                onClick={() => {
                  spotlight(null);
                  showMeRef.current = null;
                  learnerDispatch(choice.action);
                }}
                {...spotProps(`torch-${choice.id.slice('look-'.length)}` as ElectricTargetId)}
              >
                {choice.label}
              </button>
            ))}
            {tray.filter(button => !button.target).map(button => (
              <button key={button.label} type="button" className="secondary" onClick={() => runTray(button)}>
                {button.label}
              </button>
            ))}
          </div>
        </section>
      )}
      {started && ready && !coach && !torch && tray.length > 0 && (
        <section className="combustion-lab-action-tray" aria-label="Electric lab actions">
          <span>{held ? 'Now choose where it goes' : 'Or use a button'}</span>
          <div>
            {tray.map(button => (
              <button
                key={button.target ?? button.label}
                type="button"
                className={button.target && button.target === nextTarget ? 'secondary is-next' : 'secondary'}
                aria-describedby={button.target && button.target === nextTarget ? 'electric-guide-now' : undefined}
                onClick={() => runTray(button)}
                {...spotProps(button.target)}
              >
                {button.label}
              </button>
            ))}
          </div>
        </section>
      )}
    </SimulationExperienceShell>
  );
}

/** The journey: every station in order, the current station's steps, and what to do right now. */
function GuidePanel({ guide, finished, onGoto }: { guide: ElectricGuide; finished: boolean; onGoto: (scene: ElectricSceneId) => void }) {
  return (
    <nav className="combustion-lab-guide" data-next={guide.next.kind} aria-label="Chapter steps">
      <span className="combustion-lab-guide__eyebrow">Your path · station {guide.station} of {guide.stations.length}</span>
      <ol>
        {guide.stations.map((station, index) => (
          <li key={station.id} data-status={station.status} aria-current={station.status === 'current' ? 'step' : undefined}>
            <span className="combustion-lab-guide__dot" aria-hidden="true">{station.status === 'done' ? '✓' : index + 1}</span>
            {finished
              ? <button type="button" className="secondary" onClick={() => onGoto(station.id)}>{station.name}</button>
              : <span>{station.name}</span>}
            {station.status === 'current' && guide.next.kind !== 'finish' && (
              <ul>
                {guide.steps.map((step, stepIndex) => (
                  <li key={step.label} data-done={step.done} data-now={stepIndex === guide.stepIndex}>
                    <span aria-hidden="true">{step.done ? '✓' : stepIndex === guide.stepIndex ? '▶' : '○'}</span>
                    {step.label}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ol>
      <p id="electric-guide-now" className="combustion-lab-guide__now" role="status">
        <strong>{guide.next.kind === 'continue' || guide.next.kind === 'finish' ? 'Next' : 'Now'}</strong>
        {guide.next.label}
        {guide.next.kind === 'act' && guide.arrow && ' (look for the yellow arrow)'}
        {guide.next.kind === 'choose' && ' (buttons at the bottom)'}
      </p>
    </nav>
  );
}

const EVIDENCE_WORDS: Record<string, string> = {
  'current-observed': 'With the path complete, the lamp glowed',
  'path-traced': 'Current goes from the cell, through the lamp and back',
  'complete-path-identified': 'A lamp needs a closed loop with no gap',
  'components-placed': 'Placed the battery, switch and bulb',
  'circuit-closed-lit': 'Closing the switch lit the bulb',
  'circuit-opened-stopped': 'Opening the switch stopped the current',
  'copper-tested': 'Copper conducts',
  'insulator-tested': 'Rubber does not conduct',
  'all-sorted-correctly': 'Sorted every sample into conductors and insulators',
  'torch-cell-fixed': 'A flat cell cannot push charge',
  'torch-contact-fixed': 'A gap breaks the path',
  'torch-bulb-fixed': 'A broken bulb breaks the path inside it',
  'all-exhibits-on': 'Switched on the lamp, fan, kettle and electromagnet',
  'effects-matched': 'Current gives light, movement, heat and magnetism',
};

/** What the child has found out so far, shown in the lesson panel. */
function evidenceFor(state: ElectricState): string[] {
  const found = state.evidence.flatMap(id => (EVIDENCE_WORDS[id] ? [EVIDENCE_WORDS[id]!] : []));
  const safe = state.safety.answered.filter(Boolean).length;
  if (safe) found.push(`Chose the safe action in ${safe} of ${SAFETY_SCENARIOS.length} situations`);
  if (state.quiz.complete) found.push(`Answered all ${QUIZ.length} quiz questions`);
  return found;
}

function hudContent(state: ElectricState, hintText: string | null, held: Held | null): VrHudContent {
  const index = ELECTRIC_SCENES.indexOf(state.scene);
  const canGoOn = stageComplete(state);
  const guide = guideFor(state);
  const step = guide.stepIndex < guide.steps.length ? ` · step ${guide.stepIndex + 1} of ${guide.steps.length}` : '';
  const coach = coachLine(state, held);
  const hint = coach ? coachHint(coach) : guide.next.kind === 'finish'
    ? 'Chapter complete! Use Previous and Next to visit any station, or Exit to finish.'
    : canGoOn
      ? `${sentence(guide.next.label)} Press Next.`
      : `Now: ${sentence(guide.next.label)} ${guide.arrow ? 'Follow the yellow arrow. ' : ''}${VR_HINTS[state.scene] ?? ''}`;
  const free = state.finished;
  return {
    eyebrow: `Station ${index + 1} of ${ELECTRIC_SCENES.length}${step}`,
    title: SCENE_TITLES[state.scene],
    body: hintText ?? state.feedback ?? narrationFor(state),
    hint,
    choices: hudChoicesFor(state).map(choice => ({
      label: choice === 'show-me' ? 'Show me' : choice === 'hint' ? 'Hint' : choice.label,
    })),
    buttons: [
      ...(index > 0 ? (['previous'] as const) : []),
      ...(canGoOn && (!free || index < ELECTRIC_SCENES.length - 1) ? (['next'] as const) : []),
      // Answer slots are full: Show me moves to the Help button.
      ...(!canGoOn && state.scene !== 'quiz' && choicesFor(state).length > 0 ? (['help'] as const) : []),
      'replay',
      'restart',
      'exit',
    ],
  };
}
