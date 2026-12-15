'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { LessonSnapshot } from '@xr-school/simulation-runtime';
import SimulationExperienceShell, {
  type ExperiencePreferences,
} from '@/components/simulation-experience/SimulationExperienceShell';
import SimulationCanvasHost from '@/components/simulation-experience/SimulationCanvasHost';
import {
  ITEMS,
  MEANINGS,
  QUIZ,
  SHEETS,
  TERMS,
  VISIBILITY_WORDS,
  TRANSPARENCY_STAGES,
  createTransparencyState,
  nextUnlooked,
  nextUnnamed,
  nextUnpredicted,
  nextUnsorted,
  reduceTransparency,
  transparencyCanContinue,
  transparencyPrompt,
  type ItemId,
  type SheetId,
  type TransparencyAction,
  type TransparencyStage,
  type TransparencyState,
} from '@/lib/transparencyLesson';
import { createTransparencyLabScene, type TransparencyLabScene } from '@/lib/transparencyLabScene';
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

const NARRATIONS = [
  "Welcome to the light lab! Three sheets stand on the table, and the same red toy car waits behind each one. Before you look, guess: through each sheet, will you see the car clearly, hazy, or not at all?",
  "Great guesses. Now let's find out.",
  "Look through each sheet, one at a time. What can you see of the car behind it?",
  "Through the clear sheet the car looks sharp. Through the frosted sheet it looks hazy. Through the red sheet you cannot see it at all.",
  "The room lights are dimmed. Switch the torch on, then move it from sheet to sheet. Watch the light behind each sheet, and the meter.",
  "Almost all the light went through the clear sheet. Some light went through the frosted sheet, but it was scattered. No light went through the red sheet.",
  "Now let's learn three new words. Transparent means almost all light passes straight through, like the clear sheet. Translucent means some light passes, but it is scattered, like the frosted sheet. Opaque means no light passes, like the red sheet. Select each word to read it.",
  "Transparent, translucent and opaque. Now you know all three words.",
  "Now give each sheet its name. Transparent means almost all light passes straight through. Translucent means some light passes, but it is scattered. Opaque means no light passes.",
  "Transparent, translucent, opaque. You named them all.",
  "Look at the things on the table. Put each one in the right tray: transparent, translucent or opaque.",
  "Everything is sorted. A glass of water and a clear sheet are transparent. A frosted mug is translucent. Wooden and plastic blocks are opaque.",
  "Let's check what you learned. Choose the best answer.",
  "Well done! Transparent things let almost all light through, translucent things let some light through but scatter it, and opaque things stop light completely.",
];

type NarrationKey = `${TransparencyStage}` | `${TransparencyStage}-done`;
const narrationIndex = (key: NarrationKey) => {
  const [stage, done] = key.split('-') as [TransparencyStage, string | undefined];
  return TRANSPARENCY_STAGES.indexOf(stage) * 2 + (done ? 1 : 0);
};
const narrationKeyFor = (state: TransparencyState): NarrationKey =>
  transparencyCanContinue(state) ? `${state.stage}-done` : state.stage;

const STAGE_TITLES: Record<TransparencyStage, string> = {
  predict: 'Make a Guess',
  look: 'Look Through',
  torch: 'Torch Test',
  learn: 'Learn the Words',
  name: 'Name Them',
  sort: 'Sort the Things',
  quiz: 'Quick Quiz',
};

const OBJECTIVE = 'Find out how light passes through transparent, translucent and opaque materials.';

const DEFAULT_PREFERENCES: ExperiencePreferences = {
  audio: true,
  subtitles: true,
  comfort: true,
  seated: false,
  reducedMotion: false,
};

function snapshotOf(state: TransparencyState, reviewing = false): LessonSnapshot {
  const index = TRANSPARENCY_STAGES.indexOf(state.stage);
  return {
    experienceId: 'experience-transparency-lab',
    objective: OBJECTIVE,
    stageIndex: index,
    stageCount: TRANSPARENCY_STAGES.length,
    stageId: state.stage,
    stageTitle: STAGE_TITLES[state.stage],
    cue: transparencyPrompt(state),
    performedActionIds: [],
    recordedEvidenceIds: [],
    stageComplete: transparencyCanContinue(state),
    lessonComplete: state.quiz.complete && !reviewing,
  };
}

interface Choice {
  label: string;
  action: TransparencyAction;
}

function choicesFor(state: TransparencyState): Choice[] {
  switch (state.stage) {
    case 'predict': {
      const sheet = nextUnpredicted(state);
      return sheet
        ? [
            { label: 'Clearly', action: { type: 'predict', sheet: sheet.id, choice: 'clear' } },
            { label: 'Hazy', action: { type: 'predict', sheet: sheet.id, choice: 'hazy' } },
            { label: 'Not at all', action: { type: 'predict', sheet: sheet.id, choice: 'hidden' } },
          ]
        : [];
    }
    case 'learn':
      return (['transparent', 'translucent', 'opaque'] as const).map(term => ({
        label: state.learned[term] ? `${TERMS[term]} ✓` : TERMS[term],
        action: { type: 'learn', term },
      }));
    case 'name': {
      const sheet = nextUnnamed(state);
      return sheet
        ? (['transparent', 'translucent', 'opaque'] as const).map(term => ({
            label: TERMS[term],
            action: { type: 'name', sheet: sheet.id, term },
          }))
        : [];
    }
    case 'sort': {
      const item = nextUnsorted(state);
      return item
        ? (['transparent', 'translucent', 'opaque'] as const).map(tray => ({
            label: `${TERMS[tray]} tray`,
            action: { type: 'sort', item: item.id, tray },
          }))
        : [];
    }
    case 'quiz':
      if (state.quiz.complete) return [];
      return QUIZ[state.quiz.current]!.options.map((label, option) => ({ label, action: { type: 'answer', option } }));
    default:
      return [];
  }
}

const sheetLabel = (id: SheetId) => SHEETS.find(sheet => sheet.id === id)!.label;

function markedSheetFor(state: TransparencyState, lastLearned: SheetId | null): SheetId | null {
  switch (state.stage) {
    case 'predict': return nextUnpredicted(state)?.id ?? null;
    case 'look': return nextUnlooked(state)?.id ?? null;
    case 'learn': return lastLearned;
    case 'name': return nextUnnamed(state)?.id ?? null;
    default: return null;
  }
}

export default function TransparencyLabViewer() {
  const mountRef = useRef<HTMLDivElement>(null);
  const statsRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const worldRef = useRef<TransparencyLabScene | null>(null);
  const stateRef = useRef<TransparencyState>(createTransparencyState());
  const lookingRef = useRef<SheetId | null>(null);
  const learnedSheetRef = useRef<SheetId | null>(null);
  const hudDirtyRef = useRef(true);
  const audioRef = useRef(true);

  const [state, setState] = useState(stateRef.current);
  const [preferences, setPreferences] = useState(DEFAULT_PREFERENCES);
  const [started, setStarted] = useState(false);
  const [vrSupported, setVrSupported] = useState(false);
  const [runtimeError, setRuntimeError] = useState('');
  const [ready, setReady] = useState(false);
  const [reviewing, setReviewing] = useState(false);

  audioRef.current = preferences.audio;
  const narrate = useCallback((current: TransparencyState) => {
    if (audioRef.current) playNarration(NARRATIONS[narrationIndex(narrationKeyFor(current))]!);
  }, []);

  const dispatch = useCallback((action: TransparencyAction) => {
    const before = stateRef.current;
    const next = reduceTransparency(before, action);
    if (next === before) return;
    if (action.type === 'look') lookingRef.current = action.sheet;
    if (action.type === 'learn') learnedSheetRef.current = SHEETS.find(sheet => sheet.property === action.term)!.id;
    if (next.stage !== before.stage) {
      lookingRef.current = null;
      learnedSheetRef.current = null;
    }
    stateRef.current = next;
    worldRef.current?.apply(next);
    worldRef.current?.highlight(markedSheetFor(next, learnedSheetRef.current));
    hudDirtyRef.current = true;
    setState(next);
    if (narrationKeyFor(next) !== narrationKeyFor(before)) narrate(next);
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

    async function initialize() {
      const scene = new THREE.Scene();
      scene.background = new THREE.Color('#bfe0f2');
      // Ambient occlusion re-draws every object a second time on desktop. Keep bloom (it suits the
      // torch glow) and anti-aliasing, but skip AO so the browser stays inside the Quest draw-call budget.
      scene.userData.postProcessing = { ambientOcclusion: false };
      const camera = new THREE.PerspectiveCamera(50, 1, 0.03, 60);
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
      renderer.shadowMap.enabled = true;
      // The presentation pipeline renders several passes per frame (and transmission adds one): count them all.
      renderer.info.autoReset = false;

      const assets = createGlbAssetLoader(renderer);
      host.resources.register('transparency-lab-assets', () => assets.dispose());
      const textureLoader = new THREE.TextureLoader();
      const world = await createTransparencyLabScene(scene, assets, {
        reducedMotion,
        onEvent: event => dispatch(event),
        onDiagnostic: message => console.warn(message),
        loadTexture: url => textureLoader.loadAsync(url),
      });
      if (cancelled) {
        world.dispose();
        return;
      }
      worldRef.current = world;
      world.apply(stateRef.current);
      world.highlight(markedSheetFor(stateRef.current, null));
      host.resources.register('transparency-lab-scene', () => {
        world.dispose();
        if (worldRef.current === world) worldRef.current = null;
      });

      const vrRig = createVrPlayerRig({
        renderer,
        scene,
        camera,
        spawn: { position: world.vrSpotFor('predict'), lookAt: new THREE.Vector3(0.05, 0.9, -0.5) },
      });
      host.resources.register('transparency-lab-rig', () => vrRig.dispose());

      const guidedCamera = createGuidedCamera(camera, renderer.domElement, { transitionSeconds: 0.8 });
      guidedCamera.focusOn(world.focusFor(stateRef.current.stage), { animate: false });
      host.resources.register('transparency-lab-camera', () => guidedCamera.dispose());
      let framed = `${stateRef.current.stage}:`;

      const hud = createVrHudPanel({ scene });
      host.resources.register('transparency-lab-hud', () => hud.dispose());
      const hudAction = (id: VrHudButtonId) => {
        const current = stateRef.current;
        if (id === 'previous') dispatch({ type: 'back' });
        else if (id === 'next') dispatch({ type: 'continue' });
        else if (id === 'replay') narrate(current);
        else if (id === 'exit') void renderer.xr.getSession()?.end();
        else if (id.startsWith('choice-')) {
          const choice = choicesFor(current)[id.endsWith('a') ? 0 : id.endsWith('b') ? 1 : 2];
          if (choice) dispatch(choice.action);
        }
      };
      const interaction = createInteractionSystem({
        camera,
        domElement: renderer.domElement,
        xrControllers: vrRig.controllers,
        onSelect: id => {
          const button = hud.buttonIdFor(id);
          if (button) hudAction(button);
        },
      });
      for (const mesh of Object.values(hud.buttons)) interaction.register(mesh.name, mesh);
      host.resources.register('transparency-lab-interaction', () => interaction.dispose());

      const locomotion = createVrLocomotion({
        renderer,
        rig: vrRig.rig,
        locomotion: 'boundedTeleport',
        movementBounds: new THREE.Box3(new THREE.Vector3(-2.3, -1, -0.4), new THREE.Vector3(2.3, 3, 2.2)),
        onPrimary: () => dispatch({ type: 'continue' }),
        onBack: () => dispatch({ type: 'back' }),
        onNarrate: () => narrate(stateRef.current),
      });
      host.resources.register('transparency-lab-locomotion', () => locomotion.dispose());

      // ------------------------------------------------------------ hands-on input (mouse, touch, controllers)
      const raycaster = new THREE.Raycaster();
      const pointer = new THREE.Vector2();
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.8);
      const hit = new THREE.Vector3();
      let dragging: ItemId | null = null;
      let activeController: THREE.Object3D | null = null;
      let pressedAt = new THREE.Vector2();

      const setRay = (source: THREE.Object3D | null) => {
        if (source) {
          source.updateMatrixWorld(true);
          raycaster.ray.origin.setFromMatrixPosition(source.matrixWorld);
          raycaster.ray.direction.set(0, 0, -1).transformDirection(source.matrixWorld);
        } else {
          raycaster.setFromCamera(pointer, camera);
        }
      };
      const begin = (source: THREE.Object3D | null) => {
        const w = worldRef.current;
        if (!w) return;
        setRay(source);
        const picked = w.pick(raycaster);
        if (picked?.kind === 'item' && w.startDrag(picked.id)) {
          dragging = picked.id;
          return;
        }
        w.select(picked);
      };
      const move = (source: THREE.Object3D | null) => {
        const w = worldRef.current;
        if (!dragging || !w) return;
        setRay(source);
        if (raycaster.ray.intersectPlane(plane, hit)) w.dragTo(hit);
      };
      const end = (source: THREE.Object3D | null) => {
        const w = worldRef.current;
        if (!dragging || !w) return;
        move(source);
        dragging = null;
        w.drop();
      };
      const onPointerMove = (event: PointerEvent) => {
        const bounds = renderer.domElement.getBoundingClientRect();
        pointer.set(((event.clientX - bounds.left) / bounds.width) * 2 - 1, -((event.clientY - bounds.top) / bounds.height) * 2 + 1);
        move(null);
      };
      const onPointerDown = (event: PointerEvent) => {
        onPointerMove(event);
        pressedAt = new THREE.Vector2(event.clientX, event.clientY);
        const w = worldRef.current;
        if (!w) return;
        setRay(null);
        const picked = w.pick(raycaster);
        if (picked?.kind === 'item' && w.startDrag(picked.id)) {
          dragging = picked.id;
          guidedCamera.controls.enabled = false;
        }
      };
      const onPointerUp = (event: PointerEvent) => {
        onPointerMove(event);
        if (dragging) {
          end(null);
        } else if (pressedAt.distanceTo(new THREE.Vector2(event.clientX, event.clientY)) < 6) {
          // A click, not a camera drag: select what is under the pointer.
          setRay(null);
          worldRef.current?.select(worldRef.current.pick(raycaster));
        }
        guidedCamera.controls.enabled = true;
      };
      renderer.domElement.addEventListener('pointermove', onPointerMove);
      renderer.domElement.addEventListener('pointerdown', onPointerDown);
      window.addEventListener('pointerup', onPointerUp);
      const onSelectStart = (event: { target: unknown }) => {
        const hovered = interaction.hoveredId;
        if (hovered && hud.buttonIdFor(hovered)) return;
        activeController = event.target as THREE.Object3D;
        begin(activeController);
      };
      const onSelectEnd = (event: { target: unknown }) => {
        end(event.target as THREE.Object3D);
        activeController = null;
      };
      for (const controller of vrRig.controllers) {
        controller.addEventListener('selectstart', onSelectStart);
        controller.addEventListener('selectend', onSelectEnd);
      }
      host.resources.register('transparency-lab-input', () => {
        renderer.domElement.removeEventListener('pointermove', onPointerMove);
        renderer.domElement.removeEventListener('pointerdown', onPointerDown);
        window.removeEventListener('pointerup', onPointerUp);
        for (const controller of vrRig.controllers) {
          controller.removeEventListener('selectstart', onSelectStart);
          controller.removeEventListener('selectend', onSelectEnd);
        }
      });

      let lastStatsAt = 0;
      renderUpdate = context => {
        const w = worldRef.current;
        if (!w) return;
        const dt = context.frameDeltaSeconds;
        const current = stateRef.current;
        if (activeController) move(activeController);
        w.update(dt);

        const view = `${current.stage}:${current.stage === 'look' ? lookingRef.current ?? '' : ''}`;
        if (view !== framed) {
          const stageChanged = view.split(':')[0] !== framed.split(':')[0];
          framed = view;
          if (renderer.xr.isPresenting) {
            if (stageChanged) {
              vrRig.rig.position.copy(w.vrSpotFor(current.stage));
              vrRig.rig.rotation.set(0, 0, 0);
            }
          } else {
            guidedCamera.focusOn(w.focusFor(current.stage, lookingRef.current));
          }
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
  }, [dispatch, narrate]);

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

  const snapshot = useMemo(() => snapshotOf(state, reviewing), [state, reviewing]);
  const choices = choicesFor(state).map((choice, index) => ({
    id: `choice-${index}`,
    label: choice.label,
    onActivate: () => dispatch(choice.action),
  }));
  const showTray = started && ready && (state.stage === 'look' || state.stage === 'torch');

  return (
    <SimulationExperienceShell
      title="Light Through Materials"
      classContext="Grade 6 Science · Transparency, Translucency and Opacity"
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
      onPrevious={() => {
        // The completion box's "Review final observation" button calls this too: show the lab, don't step back.
        if (state.quiz.complete && !reviewing) setReviewing(true);
        else dispatch({ type: 'back' });
      }}
      onNext={() => {
        // While reviewing the finished lab, the panel's button brings the results back.
        if (reviewing) setReviewing(false);
        else dispatch({ type: 'continue' });
      }}
      evidence={evidenceFor(state)}
      completed={state.quiz.complete && !reviewing}
      completionEyebrow="Lesson complete"
      completionHeadline="You know how light passes through materials"
      completionBody="Transparent materials let almost all light through, translucent materials let some through but scatter it, and opaque materials stop it."
      choices={choices}
      caption={preferences.subtitles ? transparencyPrompt(state, { continueLabel: 'Continue' }) : undefined}
      feedback={state.feedback ?? undefined}
      onReplayNarration={() => narrate(stateRef.current)}
      error={runtimeError || undefined}
    >
      <div
        ref={statsRef}
        data-testid="transparency-lab"
        data-ready={ready}
        data-stage={state.stage}
        data-torch={state.torch.on ? 'on' : 'off'}
        data-torch-at={state.torch.at}
        style={{ position: 'absolute', inset: 0 }}
      >
        <SimulationCanvasHost ref={mountRef} className="transparency-lab-world-mount" ariaLabel="Light lab classroom" />
      </div>
      {showTray && (
        <section className="transparency-lab-action-tray" aria-label="Light lab actions">
          <span>Or use a button</span>
          <div>
            {state.stage === 'look' && SHEETS.map(sheet => (
              <button key={sheet.id} type="button" className="secondary" onClick={() => dispatch({ type: 'look', sheet: sheet.id })}>
                Look through the {sheet.label}
              </button>
            ))}
            {state.stage === 'torch' && (
              <>
                <button type="button" className="secondary" aria-pressed={state.torch.on}
                  onClick={() => dispatch({ type: 'torch-switch', on: !state.torch.on })}>
                  {state.torch.on ? 'Switch the torch off' : 'Switch the torch on'}
                </button>
                {SHEETS.map(sheet => (
                  <button key={sheet.id} type="button" className="secondary" disabled={state.torch.at === sheet.id}
                    onClick={() => dispatch({ type: 'torch-move', sheet: sheet.id })}>
                    Move the torch to the {sheet.label}
                  </button>
                ))}
              </>
            )}
          </div>
        </section>
      )}
    </SimulationExperienceShell>
  );
}

/** What the child has found out so far, shown in the lesson panel. */
function evidenceFor(state: TransparencyState): string[] {
  const found: string[] = [];
  for (const sheet of SHEETS) {
    const guess = state.predictions[sheet.id];
    if (guess) found.push(`Your guess for the ${sheet.label}: ${VISIBILITY_WORDS[guess]}`);
  }
  for (const sheet of SHEETS) {
    if (state.looked[sheet.id]) {
      const seen = sheet.property === 'transparent' ? 'clearly' : sheet.property === 'translucent' ? 'hazy' : 'not at all';
      found.push(`Through the ${sheet.label} the car looked ${seen}`);
    }
  }
  for (const sheet of SHEETS) {
    const reading = state.torch.readings[sheet.id];
    if (reading !== null) found.push(`Light meter behind the ${sheet.label}: ${reading}%`);
  }
  for (const term of ['transparent', 'translucent', 'opaque'] as const) {
    if (state.learned[term] && !Object.values(state.names).includes(term)) found.push(MEANINGS[term].split('.')[0]!);
  }
  for (const sheet of SHEETS) {
    const name = state.names[sheet.id];
    if (name) found.push(`The ${sheetLabel(sheet.id)} is ${TERMS[name].toLowerCase()}`);
  }
  const sorted = ITEMS.filter(item => state.sorted[item.id]);
  if (sorted.length) found.push(`Sorted ${sorted.length} of ${ITEMS.length} things into trays`);
  return found;
}

function hudContent(state: TransparencyState): VrHudContent {
  const index = TRANSPARENCY_STAGES.indexOf(state.stage);
  const canGoOn = transparencyCanContinue(state);
  const vrHint = state.stage === 'look'
    ? 'Point at a sheet and pull the trigger.'
    : state.stage === 'torch'
      ? 'Trigger on the torch: on or off. Trigger on a sheet: move the torch there.'
      : state.stage === 'sort'
        ? 'Hold the trigger on a thing, carry it to a tray, let go.'
        : state.stage === 'learn'
          ? 'Select each word to read what it means.'
          : undefined;
  return {
    eyebrow: `Stage ${index + 1} of ${TRANSPARENCY_STAGES.length}`,
    title: STAGE_TITLES[state.stage],
    body: state.feedback ?? transparencyPrompt(state, { continueLabel: 'Next' }),
    hint: canGoOn ? 'Done! Press Next.' : vrHint,
    choices: choicesFor(state).map(choice => ({ label: choice.label })),
    buttons: [
      ...(index > 0 ? (['previous'] as const) : []),
      ...(canGoOn ? (['next'] as const) : []),
      'replay',
      'exit',
    ],
  };
}
