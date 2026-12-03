'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useRouter } from 'next/navigation';
import type { LessonSnapshot } from '@xr-school/simulation-runtime';
import SimulationExperienceShell, {
  type ExperiencePreferences,
} from '@/components/simulation-experience/SimulationExperienceShell';
import SimulationCanvasHost from '@/components/simulation-experience/SimulationCanvasHost';
import {
  COMBUSTION_SCENES,
  QUIZ,
  SAFETY_SCENARIOS,
  USE_PURPOSES,
  combustionCanContinue,
  combustionPrompt,
  createCombustionState,
  flameBurning,
  narrationFor,
  reduceCombustion,
  showMeScript,
  type CombustionAction,
  type CombustionSceneId,
  type CombustionState,
  type Token,
} from '@/lib/combustionLabLesson';
import {
  actionForTarget,
  choicesFor,
  endsGrab,
  hudChoicesFor,
  startsGrab,
  suggestedTarget,
  tokenReleaseResult,
  trayButtonsFor,
} from '@/lib/combustionLabInput';
import {
  GRAB_TARGETS,
  REMOVE_DISTANCE,
  createCombustionLabScene,
  vrYawFor,
  type CombustionLabScene,
  type CombustionTargetId,
} from '@/lib/combustionLabScene';
import { createCombustionAudio, loopsFor, soundsFor } from '@/lib/combustionLabSounds';
import { COMBUSTION_CHAPTER_HREF, guideFor, type CombustionGuide } from '@/lib/combustionLabGuide';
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

const SCENE_TITLES: Record<CombustionSceneId, string> = {
  intro: 'The Mystery of Combustion',
  triangle: 'The Fire Triangle',
  zones: 'Inside a Candle Flame',
  types: 'Complete or Incomplete?',
  uses: 'Combustion in Everyday Life',
  safety: 'Fire Safety Challenge',
  quiz: 'Quick Quiz',
};

const OBJECTIVE = 'Find out what combustion needs, how a candle flame is built, and how to stay safe around fire.';
const SHOW_ME_SECONDS = 1.2;
const HIGHLIGHT = 0x7ce7ff;

const DEFAULT_PREFERENCES: ExperiencePreferences = {
  audio: true,
  subtitles: true,
  comfort: true,
  seated: false,
  reducedMotion: false,
};

function snapshotOf(state: CombustionState): LessonSnapshot {
  const index = COMBUSTION_SCENES.indexOf(state.scene);
  return {
    experienceId: 'experience-combustion-lab',
    objective: OBJECTIVE,
    stageIndex: index,
    stageCount: COMBUSTION_SCENES.length,
    stageId: state.scene,
    stageTitle: SCENE_TITLES[state.scene],
    cue: combustionPrompt(state),
    performedActionIds: [],
    recordedEvidenceIds: [],
    stageComplete: combustionCanContinue(state),
    lessonComplete: state.quiz.complete,
  };
}

const VR_HINTS: Partial<Record<CombustionSceneId, string>> = {
  intro: 'Point at the wax, the air vents and the flame, and pull the trigger.',
  triangle: 'Squeeze the grip on a token and pull it out of the triangle, or point and pull the trigger.',
  zones: 'Point at each zone of the big flame and pull the trigger.',
  types: 'Point at the display you think shows more complete combustion.',
  uses: 'Point at an exhibit to see where fuel burns.',
  safety: 'Choose the safest thing to do.',
};

type Grab = { token: Token; source: THREE.Object3D | null; plane: THREE.Plane; removed: boolean };

export default function CombustionLabViewer() {
  const mountRef = useRef<HTMLDivElement>(null);
  const statsRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const worldRef = useRef<CombustionLabScene | null>(null);
  const stateRef = useRef<CombustionState>(createCombustionState());
  const audioRef = useRef(true);
  const soundRef = useRef<ReturnType<typeof createCombustionAudio> | null>(null);
  const hudDirtyRef = useRef(true);
  const showMeRef = useRef<{ queue: CombustionAction[]; wait: number } | null>(null);
  const reducedMotionRef = useRef(false);

  const [state, setState] = useState(stateRef.current);
  const [preferences, setPreferences] = useState(DEFAULT_PREFERENCES);
  const [started, setStarted] = useState(false);
  const [vrSupported, setVrSupported] = useState(false);
  const [runtimeError, setRuntimeError] = useState('');
  const [ready, setReady] = useState(false);
  const router = useRouter();

  audioRef.current = preferences.audio;
  const narrate = useCallback((current: CombustionState) => {
    if (audioRef.current) playNarration(narrationFor(current));
  }, []);

  const dispatch = useCallback((action: CombustionAction) => {
    const before = stateRef.current;
    const next = reduceCombustion(before, action);
    if (next === before) return;
    stateRef.current = next;
    worldRef.current?.apply(next);
    hudDirtyRef.current = true;
    setState(next);
    if (audioRef.current && soundRef.current) {
      for (const sound of soundsFor(before, next)) soundRef.current.play(sound);
      soundRef.current.setLoops(loopsFor(next));
    }
    if (narrationFor(next) !== narrationFor(before)) narrate(next);
  }, [narrate]);

  /** Learner input always wins over a running "Show me". */
  const learnerDispatch = useCallback((action: CombustionAction) => {
    showMeRef.current = null;
    dispatch(action);
  }, [dispatch]);

  const startShowMe = useCallback(() => {
    const queue = showMeScript(stateRef.current);
    if (queue.length === 0) return;
    showMeRef.current = { queue, wait: 0 };
    if (reducedMotionRef.current) {
      for (const action of queue) dispatch(action);
      showMeRef.current = null;
    }
  }, [dispatch]);

  /** Back to station 1 with everything cleared. */
  const restart = useCallback(() => {
    showMeRef.current = null;
    const fresh = createCombustionState();
    stateRef.current = fresh;
    worldRef.current?.apply(fresh);
    hudDirtyRef.current = true;
    setState(fresh);
    if (audioRef.current) soundRef.current?.setLoops(loopsFor(fresh));
    narrate(fresh);
  }, [narrate]);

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
      host.resources.register('combustion-lab-assets', () => assets.dispose());
      const world = await createCombustionLabScene(scene, assets, {
        reducedMotion,
        onEvent: event => dispatch(event),
        onDiagnostic: message => console.warn(message),
      });
      if (cancelled) {
        world.dispose();
        return;
      }
      worldRef.current = world;
      world.apply(stateRef.current);
      host.resources.register('combustion-lab-scene', () => {
        world.dispose();
        if (worldRef.current === world) worldRef.current = null;
      });
      const audio = createCombustionAudio();
      soundRef.current = audio;
      host.resources.register('combustion-lab-audio', () => {
        audio.dispose();
        if (soundRef.current === audio) soundRef.current = null;
      });

      const vrRig = createVrPlayerRig({
        renderer,
        scene,
        camera,
        spawn: { position: world.vrSpotFor(stateRef.current.scene), lookAt: world.focusFor(stateRef.current.scene).target },
      });
      host.resources.register('combustion-lab-rig', () => vrRig.dispose());

      const guidedCamera = createGuidedCamera(camera, renderer.domElement, { transitionSeconds: 0.8 });
      guidedCamera.focusOn(world.focusFor(stateRef.current.scene), { animate: false });
      host.resources.register('combustion-lab-camera', () => guidedCamera.dispose());
      let framed: CombustionSceneId | null = stateRef.current.scene;
      const placeRig = (scene: CombustionSceneId) => {
        vrRig.rig.position.copy(world.vrSpotFor(scene));
        vrRig.rig.rotation.set(0, vrYawFor(scene), 0);
        vrRig.rig.updateMatrixWorld(true);
      };

      const hud = createVrHudPanel({ scene });
      host.resources.register('combustion-lab-hud', () => hud.dispose());
      const hudAction = (id: VrHudButtonId) => {
        const current = stateRef.current;
        if (id === 'previous') learnerDispatch({ type: 'back' });
        else if (id === 'next') learnerDispatch({ type: 'continue' });
        else if (id === 'replay') narrate(current);
        else if (id === 'exit') void renderer.xr.getSession()?.end();
        else if (id.startsWith('choice-')) {
          const choice = hudChoicesFor(current)[id.endsWith('a') ? 0 : id.endsWith('b') ? 1 : 2];
          if (choice) {
            if (choice.action === 'show-me') startShowMe();
            else learnerDispatch(choice.action);
          }
        }
      };

      const isTarget = (id: string): id is CombustionTargetId => id in world.targets;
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
          if (!isTarget(id)) return;
          const action = actionForTarget(id, stateRef.current);
          if (action) learnerDispatch(action);
        },
      });
      for (const mesh of Object.values(hud.buttons)) interaction.register(mesh.name, mesh);
      for (const [id, object] of Object.entries(world.targets)) interaction.register(id, object, { highlightColor: HIGHLIGHT });
      host.resources.register('combustion-lab-interaction', () => interaction.dispose());

      const locomotion = createVrLocomotion({
        renderer,
        rig: vrRig.rig,
        locomotion: 'boundedTeleport',
        movementBounds: new THREE.Box3(new THREE.Vector3(-5.6, -1, -4.2), new THREE.Vector3(5.6, 3, 4.2)),
        onPrimary: () => learnerDispatch({ type: 'continue' }),
        onBack: () => learnerDispatch({ type: 'back' }),
        onNarrate: () => narrate(stateRef.current),
      });
      host.resources.register('combustion-lab-locomotion', () => locomotion.dispose());

      // ------------------------------------------------------------ token grab (pointer drag, controller squeeze)
      const raycaster = new THREE.Raycaster();
      const pointer = new THREE.Vector2();
      const hit = new THREE.Vector3();
      let grab: Grab | null = null;

      const setRay = (source: THREE.Object3D | null) => {
        if (source) {
          source.updateMatrixWorld(true);
          raycaster.ray.origin.setFromMatrixPosition(source.matrixWorld);
          raycaster.ray.direction.set(0, 0, -1).transformDirection(source.matrixWorld);
        } else {
          raycaster.setFromCamera(pointer, camera);
        }
      };
      const pickToken = (): Token | null => {
        if (stateRef.current.scene !== 'triangle') return null;
        for (const id of GRAB_TARGETS) {
          const token = id.slice('token-'.length) as Token;
          if (stateRef.current.triangle.removed.includes(token)) continue;
          if (raycaster.intersectObject(world.targets[id], true).length > 0) return token;
        }
        return null;
      };
      const beginGrab = (source: THREE.Object3D | null) => {
        setRay(source);
        const token = pickToken();
        if (!token) return false;
        showMeRef.current = null;
        const slot = world.tokenSlot(token);
        const facing = (source ? raycaster.ray.direction.clone() : camera.getWorldDirection(new THREE.Vector3())).negate();
        grab = { token, source, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(facing, slot), removed: false };
        return true;
      };
      const moveGrab = () => {
        if (!grab) return;
        setRay(grab.source);
        if (!raycaster.ray.intersectPlane(grab.plane, hit)) return;
        const slot = world.tokenSlot(grab.token);
        if (grab.removed) return;
        world.targets[`token-${grab.token}`].position.copy(hit);
        if (hit.distanceTo(slot) > REMOVE_DISTANCE) {
          grab.removed = true;
          dispatch({ type: 'remove-token', token: grab.token });
        }
      };
      const endGrab = (cancelled: boolean) => {
        if (!grab) return;
        const token = grab.token;
        const distance = world.targets[`token-${token}`].position.distanceTo(world.tokenSlot(token));
        const result = grab.removed ? 'tray' : tokenReleaseResult(distance, cancelled);
        if (result === 'tray' && !grab.removed) dispatch({ type: 'remove-token', token });
        grab = null;
        world.apply(stateRef.current); // snaps the token to its slot or tray
        guidedCamera.controls.enabled = true;
      };

      const onPointerMove = (event: PointerEvent) => {
        const bounds = renderer.domElement.getBoundingClientRect();
        pointer.set(((event.clientX - bounds.left) / bounds.width) * 2 - 1, -((event.clientY - bounds.top) / bounds.height) * 2 + 1);
        moveGrab();
      };
      const onPointerDown = (event: PointerEvent) => {
        onPointerMove(event);
        showMeRef.current = null;
        if (beginGrab(null)) guidedCamera.controls.enabled = false;
      };
      const onPointerUp = (event: PointerEvent) => {
        onPointerMove(event);
        endGrab(false);
      };
      renderer.domElement.addEventListener('pointermove', onPointerMove);
      renderer.domElement.addEventListener('pointerdown', onPointerDown);
      window.addEventListener('pointerup', onPointerUp);
      const onSqueezeStart = (event: { target: unknown }) => {
        if (startsGrab(grab?.source ?? null)) beginGrab(event.target as THREE.Object3D);
      };
      const onSqueezeEnd = (event: { target: unknown }) => {
        if (endsGrab(grab?.source ?? null, event.target as object)) endGrab(false);
      };
      // Registered after the rig's own listeners: put the learner at the current station, facing it.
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
      host.resources.register('combustion-lab-input', () => {
        renderer.domElement.removeEventListener('pointermove', onPointerMove);
        renderer.domElement.removeEventListener('pointerdown', onPointerDown);
        window.removeEventListener('pointerup', onPointerUp);
        for (const controller of vrRig.controllers) {
          controller.removeEventListener('squeezestart', onSqueezeStart);
          controller.removeEventListener('squeezeend', onSqueezeEnd);
        }
        renderer.xr.removeEventListener('sessionstart', onSessionStart);
        renderer.xr.removeEventListener('sessionend', onSessionEnd);
      });

      let lastStatsAt = 0;
      let guided: CombustionState | null = null;
      renderUpdate = context => {
        const w = worldRef.current;
        if (!w) return;
        const dt = context.frameDeltaSeconds;
        const current = stateRef.current;
        if (grab?.source) moveGrab();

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
        w.update(dt);

        if (current.scene !== framed) {
          framed = current.scene;
          if (renderer.xr.isPresenting) {
            placeRig(current.scene);
          } else {
            guidedCamera.focusOn(w.focusFor(current.scene), { animate: !reducedMotion });
          }
        }
        interaction.setSuggested(suggestedTarget(current));
        if (current !== guided) {
          guided = current;
          w.setGuideArrow(guideFor(current).arrow);
        }

        if (renderer.xr.isPresenting) {
          locomotion.update(dt);
          interaction.updateXrHover();
          if (hudDirtyRef.current) {
            hudDirtyRef.current = false;
            hud.setContent(hudContent(current));
          }
          hud.setVisible(true);
          hud.update(renderer.xr.getCamera(), dt);
        } else {
          hud.setVisible(false);
          guidedCamera.update(dt);
        }
        interaction.update(context.elapsedSeconds);

        if (statsRef.current && context.elapsedSeconds - lastStatsAt >= 1) {
          lastStatsAt = context.elapsedSeconds;
          publishRenderStats(statsRef.current, readRenderStats(renderer.info));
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
  }, [dispatch, learnerDispatch, narrate, startShowMe]);

  useEffect(() => {
    if (!preferences.audio) soundRef.current?.setLoops([]);
    else if (started) soundRef.current?.setLoops(loopsFor(stateRef.current));
  }, [preferences.audio, started]);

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

  const snapshot = useMemo(() => snapshotOf(state), [state]);
  const choices = choicesFor(state).map((choice, index) => ({
    id: `choice-${index}`,
    label: choice.label,
    onActivate: () => learnerDispatch(choice.action),
  }));
  const tray = trayButtonsFor(state);
  const guide = useMemo(() => guideFor(state), [state]);
  const finishChapter = useCallback(() => {
    stopNarration();
    void rendererRef.current?.xr.getSession()?.end();
    router.push(COMBUSTION_CHAPTER_HREF);
  }, [router]);

  return (
    <SimulationExperienceShell
      title="Combustion and Flame"
      classContext="Grades 6–7 Science · The Mystery of the Dancing Flame"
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
      completionHeadline="You solved the mystery of the dancing flame"
      completionBody="Combustion needs fuel, oxygen and heat. A candle flame has three zones. With too little oxygen, burning can make poisonous carbon monoxide. If you see a fire, move away and get an adult."
      choices={choices}
      caption={preferences.subtitles ? combustionPrompt(state) : undefined}
      feedback={state.feedback ?? undefined}
      onReplayNarration={() => narrate(stateRef.current)}
      error={runtimeError || undefined}
    >
      <div
        ref={statsRef}
        data-testid="combustion-lab"
        data-ready={ready}
        data-scene={state.scene}
        data-triangle-flame={flameBurning(state) ? 'on' : 'off'}
        data-guide-next={guide.next.kind}
        data-guide-station={guide.station}
        data-guide-step={guide.stepIndex}
        style={{ position: 'absolute', inset: 0 }}
      >
        <SimulationCanvasHost ref={mountRef} className="combustion-lab-world-mount" ariaLabel="Combustion science lab" />
      </div>
      {started && ready && <GuidePanel guide={guide} />}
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
      {started && ready && tray.length > 0 && (
        <section className="combustion-lab-action-tray" aria-label="Combustion lab actions">
          <span>Or use a button</span>
          <div>
            {tray.map(button => (
              <button
                key={button.label}
                type="button"
                className={button.label === guide.trayLabel ? 'secondary is-next' : 'secondary'}
                aria-describedby={button.label === guide.trayLabel ? 'combustion-guide-now' : undefined}
                onClick={() => (button.action === 'show-me' ? startShowMe() : learnerDispatch(button.action))}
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
function GuidePanel({ guide }: { guide: CombustionGuide }) {
  return (
    <nav className="combustion-lab-guide" data-next={guide.next.kind} aria-label="Chapter steps">
      <span className="combustion-lab-guide__eyebrow">Your path · station {guide.station} of {guide.stations.length}</span>
      <ol>
        {guide.stations.map((station, index) => (
          <li key={station.id} data-status={station.status} aria-current={station.status === 'current' ? 'step' : undefined}>
            <span className="combustion-lab-guide__dot" aria-hidden="true">{station.status === 'done' ? '✓' : index + 1}</span>
            <span>{station.name}</span>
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
      <p id="combustion-guide-now" className="combustion-lab-guide__now" role="status">
        <strong>{guide.next.kind === 'continue' || guide.next.kind === 'finish' ? 'Next' : 'Now'}</strong>
        {guide.next.label}
        {guide.next.kind === 'act' && guide.arrow && ' (look for the yellow arrow)'}
        {guide.next.kind === 'choose' && ' (buttons at the bottom)'}
      </p>
    </nav>
  );
}

/** What the child has found out so far, shown in the lesson panel. */
function evidenceFor(state: CombustionState): string[] {
  const found: string[] = [];
  if (state.intro.found.includes('wax')) found.push('The wax is the fuel');
  if (state.intro.found.includes('air')) found.push('Oxygen comes from the air');
  if (state.intro.found.includes('flame')) found.push('The flame gives the heat');
  for (const token of state.triangle.everRemoved) found.push(`Without ${token}, the flame went out`);
  if (state.zones.hottest) found.push('The outer zone is generally the hottest');
  if (state.zones.luminous) found.push('The middle zone glows yellow with soot');
  if (state.types.revealed) found.push('Complete: carbon dioxide and water. Incomplete: carbon monoxide and/or soot');
  for (const use of state.uses.matched) found.push(`${use[0]!.toUpperCase()}${use.slice(1)}: ${USE_PURPOSES[use].toLowerCase()}`);
  const safe = state.safety.answered.filter(Boolean).length;
  if (safe) found.push(`Chose the safe action in ${safe} of ${SAFETY_SCENARIOS.length} situations`);
  if (state.quiz.complete) found.push(`Answered all ${QUIZ.length} quiz questions`);
  return found;
}

function hudContent(state: CombustionState): VrHudContent {
  const index = COMBUSTION_SCENES.indexOf(state.scene);
  const canGoOn = combustionCanContinue(state);
  const guide = guideFor(state);
  const step = guide.stepIndex < guide.steps.length ? ` · step ${guide.stepIndex + 1} of ${guide.steps.length}` : '';
  const hint = guide.next.kind === 'finish'
    ? 'Chapter complete! Press Exit to finish.'
    : canGoOn
      ? `${guide.next.label}. Press Next.`
      : `Now: ${guide.next.label}. ${guide.arrow ? 'Follow the yellow arrow. ' : ''}${VR_HINTS[state.scene] ?? ''}`;
  return {
    eyebrow: `Station ${index + 1} of ${COMBUSTION_SCENES.length}${step}`,
    title: SCENE_TITLES[state.scene],
    body: state.feedback ?? combustionPrompt(state),
    hint,
    choices: hudChoicesFor(state).map(choice => ({ label: choice.label })),
    buttons: [
      ...(index > 0 ? (['previous'] as const) : []),
      ...(canGoOn ? (['next'] as const) : []),
      'replay',
      'exit',
    ],
  };
}
