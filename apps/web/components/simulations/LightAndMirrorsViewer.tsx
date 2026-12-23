'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { LessonSnapshot } from '@xr-school/simulation-runtime';
import SimulationCanvasHost from '@/components/simulation-experience/SimulationCanvasHost';
import SimulationExperienceShell, {
  type ExperiencePreferences,
} from '@/components/simulation-experience/SimulationExperienceShell';
import { alongTrackAt, alongTrackFromRay } from '@/lib/lightHandles';
import { dotsFelt, resultsOf } from '@/lib/light-lab/lessonView';
import { inRoom, STAND_BACK } from '@/lib/light-lab/stations';
import {
  canContinue, canShowMe, carryButtons, carryHeading, createLightState, currentStep, evidenceWords, isMastered, lessonComplete, LIGHT_GUIDES, LIGHT_STAGES, LIGHT_STEPS, LIGHT_TITLES,
  lightPrompt, phasesOf, reduceLight, type LightAction, type LightState,
} from '@/lib/lightLesson';
import { linesAfter, linesNow } from '@/lib/lightNarration';
import { setLessonAudioSettings } from '@/lib/lessonAudioSettings';
import { createLightScene, EYE_HEIGHT, spotFor, standAt, type LightScene, type SpotId } from '@/lib/lightScene';
import { createVrHudPanel, type VrHudButtonId, type VrHudContent } from '@/lib/vr/vrHudPanel';
import { createGlbAssetLoader } from '@/lib/world-builder/glbAssets';
import { createInteractionSystem } from '@/lib/world-builder/interactionSystem';
import { publishRenderStats, readRenderStats } from '@/lib/world-builder/renderBudget';
import LightStopGuide from './LightStopGuide';
import { playNarrationLines, stopNarration, unlockNarration } from './narrationAudio';
import { createQuestVrControls } from './questVrControls';
import { useLessonAudioSettings, useLessonCaption } from './shared/LessonNarrationControls';

const TITLE = 'Light';
const OBJECTIVE = 'Go round the light lab with Pixi. Do eleven activities with real equipment, then become a Light Explorer.';
const FADE_SECONDS = 0.25;
/** How fast the recorded voice speaks, so Pixi's face moves for about as long as a line lasts. */
const WORDS_PER_SECOND = 2.6;
/** A screen shows less than a headset, so it stands a little further back and higher, and looks where its panels leave room. */
const SCREEN = { back: 0.32, up: 0.2, look: [0, 1.07, 0.1] } as const;
/** The VR panel hangs above the experiment, so the child sees both without turning. */
const PANEL_AT = new THREE.Vector3(0, 1.95, -1.4);
const PANEL_SIZE = 0.8;
/** A hand this close to a handle holds it directly instead of pointing at it. */
const HOLD_REACH = 0.3;
/** A carried thing let go this close to a place goes there; otherwise it goes back. */
const PUT_REACH = 0.2;
const SNUG = 0.045;
/** After a step is finished its buttons change, so a second quick press on the same place must not count. */
const SETTLE_MS = 450;

function vrContent(state: LightState, fps: number): VrHudContent {
  const step = currentStep(state);
  const finished = lessonComplete(state);
  const wrong = state.notice?.tone === 'error';
  const buttons: VrHudButtonId[] = [];
  if (state.stage !== LIGHT_STAGES[0]) buttons.push('previous');
  if (canContinue(state)) buttons.push('next');
  if (canShowMe(state)) buttons.push('help');
  buttons.push('replay', 'restart', 'exit');
  const guide = LIGHT_GUIDES[state.stage];
  const phases = phasesOf(state.stage);
  const phase = phases.findIndex(({ id }) => id === step?.phase);
  const part = !step ? 'Finished' : state.stage === 'mission' ? `Task ${state.progress.mission + 1} of ${LIGHT_STEPS.mission.length}` : `Part ${phase + 1} of ${phases.length}: ${phases[phase]!.label}`;
  const results = resultsOf(state);
  const rows = results?.rows.filter(({ cells }) => cells[0] !== null).map(({ label, cells }) => `${label}: ${cells.join(', ').toLowerCase()}.`) ?? [];
  // Answers take the place of the results on this panel, so a question about the results says them itself.
  const spoken = step?.kind === 'choice' && step.phase === 'compare' ? ` ${rows.join(' ')}` : '';
  const next = step?.kind === 'carry' && step.spots.length > 1 ? ` ${carryHeading(state, step)}` : '';
  const prompt = finished ? 'You are a Light Explorer! Press Restart to play again.' : `${lightPrompt(state, 'Next')}${next}`;
  return {
    eyebrow: `Activity ${LIGHT_STAGES.indexOf(state.stage) + 1} of ${LIGHT_STAGES.length}  ·  ${part}  ·  ${fps > 0 ? `${fps} frames a second` : 'measuring speed'}`,
    title: guide.question,
    // What to do now is the main text; a mistake takes its place until the next try.
    body: wrong ? state.notice!.text : step ? `${prompt}${spoken}` : `${prompt} ${guide.next}`,
    bodyTone: wrong ? 'error' : undefined,
    hint: canShowMe(state) ? 'Stuck? Press Help and Pixi will show you.' : wrong ? prompt : state.notice?.text,
    choices: step?.kind === 'choice' ? step.options.map(({ label }) => ({ label })) : step?.kind === 'carry' ? carryButtons(state, step).map(({ label }) => ({ label })) : undefined,
    bullets: rows,
    buttons,
  };
}

const guideProgress = (state: LightState) => {
  const [steps, done] = [LIGHT_STEPS[state.stage].length, state.progress[state.stage]];
  return done < steps ? `Step ${done + 1} of ${steps}` : 'All steps finished. Press Continue to go on.';
};

export default function LightAndMirrorsViewer() {
  const rootRef = useRef<HTMLDivElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const stateRef = useRef(createLightState());
  const worldRef = useRef<LightScene | null>(null);
  const [state, setState] = useState(stateRef.current);
  const startedRef = useRef(false);
  const changedAt = useRef(0);
  const [started, setStarted] = useState(false);
  const [ready, setReady] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [vrSupported, setVrSupported] = useState(false);
  const [ownPreferences, setOwnPreferences] = useState<ExperiencePreferences>({
    audio: true, subtitles: true, comfort: true, seated: false, reducedMotion: false,
  });
  // The sound settings are shared by every lesson, so the opening checkbox and the mute button always agree.
  const sound = useLessonAudioSettings();
  const preferences: ExperiencePreferences = { ...ownPreferences, audio: !sound.muted, subtitles: sound.captions };
  const setPreferences = useCallback((next: ExperiencePreferences) => {
    setOwnPreferences(next);
    setLessonAudioSettings({ muted: !next.audio, captions: next.subtitles });
  }, []);
  const line = useLessonCaption();
  useEffect(() => { worldRef.current?.speak(line ? line.text.split(/\s+/).length / WORDS_PER_SECOND : 0); }, [line]);

  /** While a handle is moving, only the world follows it; the page updates when the child lets go. */
  const dispatch = useCallback((action: LightAction, moving = false) => {
    const before = stateRef.current;
    const next = reduceLight(before, action);
    if (next === before) return;
    if (currentStep(next) !== currentStep(stateRef.current)) changedAt.current = performance.now();
    stateRef.current = next;
    worldRef.current?.apply(next, startedRef.current);
    if (startedRef.current) playNarrationLines(linesAfter(before, next));
    // The results board fills in while the knob is still moving.
    if (!moving || next.seen !== before.seen) setState(next);
  }, []);

  const replay = useCallback(() => { if (startedRef.current) playNarrationLines(linesNow(stateRef.current)); }, []);
  const begin = useCallback(() => {
    unlockNarration();
    startedRef.current = true;
    setStarted(true);
    worldRef.current?.apply(stateRef.current, true);
    replay();
  }, [replay]);

  const justChanged = () => performance.now() - changedAt.current < SETTLE_MS;
  const choose = useCallback((index: number) => {
    const step = currentStep(stateRef.current);
    if (justChanged()) return;
    if (step?.kind === 'carry') {
      const button = carryButtons(stateRef.current, step)[index];
      if (button) dispatch({ type: 'put', item: button.item, spot: button.spot });
      return;
    }
    const option = step?.kind === 'choice' ? step.options[index] : undefined;
    if (option) dispatch({ type: 'choose', option: option.id });
  }, [dispatch]);

  const nudge = useCallback((direction: 1 | -1) => {
    const step = currentStep(stateRef.current);
    if (step?.kind !== 'handle' || !startedRef.current || justChanged()) return;
    dispatch({ type: 'move', value: stateRef.current.settings[step.id]! + direction * step.nudge });
    dispatch({ type: 'let-go' });
  }, [dispatch]);

  /** Continue in the browser, Next on the VR panel. */
  const goOn = useCallback(() => dispatch({ type: 'continue' }), [dispatch]);
  const goBack = useCallback(() => dispatch({ type: 'back' }), [dispatch]);

  useEffect(() => {
    (navigator as Navigator & { xr?: { isSessionSupported?: (mode: string) => Promise<boolean> } }).xr
      ?.isSessionSupported?.('immersive-vr').then(setVrSupported).catch(() => setVrSupported(false));
  }, []);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const renderer = new THREE.WebGLRenderer({ antialias: true, stencil: true }) /* stencil: the mirror draws only inside its glass */;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.xr.enabled = true;
    renderer.xr.setReferenceSpaceType('local-floor');
    renderer.xr.setFoveation(1);
    mount.appendChild(renderer.domElement);
    renderer.domElement.style.touchAction = 'none';
    rendererRef.current = renderer;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(56, mount.clientWidth / mount.clientHeight, 0.05, 40);
    scene.add(camera);
    const curtain = new THREE.Mesh(
      new THREE.SphereGeometry(0.4, 12, 8),
      new THREE.MeshBasicMaterial({ color: 0x160a33, side: THREE.BackSide, transparent: true, opacity: 0, depthTest: false, depthWrite: false }),
    );
    curtain.renderOrder = 1000;
    curtain.visible = false;
    curtain.raycast = () => undefined;
    camera.add(curtain);

    const controllers = [renderer.xr.getController(0), renderer.xr.getController(1)];
    const rayGeometry = new THREE.CylinderGeometry(0.0022, 0.0022, 3, 5).rotateX(Math.PI / 2).translate(0, 0, -1.5);
    const rayMaterial = new THREE.MeshBasicMaterial({ color: 0x7ce7ff });
    const handGeometry = new THREE.CapsuleGeometry(0.022, 0.08, 4, 10).rotateX(Math.PI / 2);
    const handMaterial = new THREE.MeshLambertMaterial({ color: 0xfff3dc });
    for (const controller of controllers) {
      controller.add(new THREE.Mesh(rayGeometry, rayMaterial), new THREE.Mesh(handGeometry, handMaterial));
    }

    const hud = createVrHudPanel({ scene });
    hud.group.scale.setScalar(PANEL_SIZE);
    const viewer = new THREE.Vector3();
    const lookFrom = () => camera.getWorldPosition(viewer);
    const hudActions: Partial<Record<VrHudButtonId, () => void>> = {
      previous: goBack,
      next: goOn,
      help: () => dispatch({ type: 'show-me' }),
      replay,
      restart: () => dispatch({ type: 'restart' }),
      exit: () => void renderer.xr.getSession()?.end(),
      'choice-a': () => choose(0),
      'choice-b': () => choose(1),
      'choice-c': () => choose(2),
    };
    const interaction = createInteractionSystem({
      camera, domElement: renderer.domElement, xrControllers: controllers,
      onSelect: id => { if (id.startsWith('hud:')) hudActions[id.slice(4) as VrHudButtonId]?.(); },
    });
    for (const id of Object.keys(hud.buttons) as VrHudButtonId[]) interaction.register(`hud:${id}`, hud.buttons[id]);

    const bounds = new THREE.Box2();
    const questVr = createQuestVrControls({
      renderer, scene, camera, controllers, movementBounds: bounds, gripExits: false,
      onPrimary: goOn,
      onBack: goBack,
      onNarrate: replay,
    });

    // ---------------------------------------------------------------- moving the one handle in use
    type Holder = THREE.XRTargetRaySpace | 'pointer';
    const caster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const gripAt = new THREE.Vector3();
    let held: { step: string; by: Holder; near: boolean; from: number | null; value: number } | null = null;
    /** The thing in the hand: straight in the hand when it was picked up from close by, otherwise at the end of the pointing line. */
    let carried: { step: string; by: Holder; near: boolean; item: string; at: THREE.Vector3 } | null = null;
    const anchor = new THREE.Vector3();
    let looking: { x: number; y: number } | null = null;
    const look = { yaw: 0, pitch: 0 };

    const aim = (by: Holder) => {
      if (by === 'pointer') caster.setFromCamera(pointer, camera);
      else {
        by.updateMatrixWorld(true);
        caster.ray.origin.setFromMatrixPosition(by.matrixWorld);
        caster.ray.direction.set(0, 0, -1).transformDirection(by.matrixWorld);
      }
      return caster.ray;
    };
    /** Where the hand is along the knob's line. */
    const reading = (ray: THREE.Ray, near: boolean) => {
      const line = worldRef.current?.handle();
      return !line ? null : near ? alongTrackAt(ray.origin, line) : alongTrackFromRay(ray, line);
    };
    const inUse = () => {
      const step = startedRef.current ? currentStep(stateRef.current) : null;
      return step?.kind === 'handle' ? step : null;
    };
    const pickUp = (by: Holder) => {
      const step = startedRef.current ? currentStep(stateRef.current) : null;
      const carry = worldRef.current?.carry();
      if (step?.kind !== 'carry' || !carry || carried) return false;
      const ray = aim(by);
      const away = (at: readonly [number, number, number]) => ray.origin.distanceTo(anchor.set(...at));
      const nearest = by === 'pointer' ? undefined : [...carry.items].sort((a, b) => away(a.middle) - away(b.middle))[0];
      const near = nearest !== undefined && away(nearest.middle) < HOLD_REACH;
      const hit = near ? null : caster.intersectObjects(carry.items.map(({ area }) => area))[0]?.object;
      const item = near ? nearest : carry.items.find(({ area }) => area === hit);
      if (!item) return false;
      carried = { step: step.id, by, near, item: item.id, at: new THREE.Vector3(...item.middle) };
      return true;
    };
    /** The place a carried thing would go if it were let go now. */
    const over = () => {
      const spots = worldRef.current?.carry()?.spots ?? [];
      const gap = (at: readonly [number, number, number]) => (carried!.near ? carried!.at.distanceTo(anchor.set(...at)) : caster.ray.distanceToPoint(anchor.set(...at)));
      const best = [...spots].sort((a, b) => gap(a.middle) - gap(b.middle))[0];
      // The parts of the eye sit almost inside each other, so a part let go close to its own place goes there.
      const step = currentStep(stateRef.current);
      const own = step?.kind === 'carry' ? spots.find(({ id }) => id === step.items.find(item => item.id === carried!.item)?.belongs) : undefined;
      if (own && best && gap(own.middle) < Math.min(PUT_REACH, gap(best.middle) + SNUG)) return own;
      return best && gap(best.middle) < PUT_REACH ? best : null;
    };
    const carryAlong = (delta: number) => {
      if (!carried) return;
      if (currentStep(stateRef.current)?.id !== carried.step) { carried = null; return; }
      const ray = aim(carried.by);
      if (carried.near) carried.at.copy(ray.origin);
      else {
        // On a pointing line the thing keeps the depth of whatever it is nearest to: a place to put it, or where it waits.
        const world = worldRef.current?.carry();
        const home = world?.items.find(({ id }) => id === carried!.item)?.middle;
        const places = [...(world?.spots.map(({ middle }) => middle) ?? []), ...(home ? [home] : [])];
        const nearest = places.sort((a, b) => ray.distanceToPoint(anchor.set(...a)) - ray.distanceToPoint(anchor.set(...b)))[0];
        if (nearest) ray.closestPointToPoint(anchor.set(...nearest), anchor);
        carried.at.lerp(anchor, 1 - Math.exp(-delta * 16));
      }
      worldRef.current?.hold(carried.item, carried.at);
    };
    const putDown = (by: Holder) => {
      if (carried?.by !== by) return;
      aim(by);
      if (carried.near) carried.at.copy(caster.ray.origin);
      const [spot, item] = [over(), carried.item];
      carried = null;
      if (spot && !justChanged()) dispatch({ type: 'put', item, spot: spot.id });
      worldRef.current?.apply(stateRef.current, startedRef.current); // wherever it went, it stands there properly
    };
    const take = (by: Holder) => {
      if (pickUp(by)) return true;
      const handle = worldRef.current?.handle();
      const step = inUse();
      if (!handle || !step || held) return false;
      const ray = aim(by);
      const near = by !== 'pointer' && ray.origin.distanceTo(handle.grip.getWorldPosition(gripAt)) < HOLD_REACH;
      if (!near && caster.intersectObject(handle.area).length === 0) return false;
      held = { step: step.id, by, near, from: reading(ray, near), value: stateRef.current.settings[step.id]! };
      return true;
    };
    const pads = new Map<Holder, Gamepad>();
    const buzz = (by: Holder) => {
      const actuator = pads.get(by)?.hapticActuators?.[0] as unknown as { pulse?: (strength: number, ms: number) => Promise<unknown> } | undefined;
      void actuator?.pulse?.(0.7, 45);
    };
    const follow = () => {
      if (!held) return;
      const step = inUse();
      if (step?.id !== held.step) { held = null; return; }
      const now = reading(aim(held.by), held.near);
      if (now === null) return;
      if (held.from !== null) {
        held.value += (now - held.from) * (step.range[1] - step.range[0]);
        const before = stateRef.current.settings[step.id]!;
        dispatch({ type: 'move', value: held.value }, true);
        // Raised dots are felt: a small buzz in the hand for each column of dots.
        if (step.id === 'feel-dots' && held.by !== 'pointer' && dotsFelt(before) !== dotsFelt(stateRef.current.settings[step.id]!)) buzz(held.by);
      }
      held.from = now;
    };
    const letGo = (by: Holder) => {
      putDown(by);
      if (held?.by !== by) return;
      held = null;
      dispatch({ type: 'let-go' });
      setState(stateRef.current);
    };
    const grabbers = controllers.map(controller => {
      const start = () => { take(controller); };
      const connected = ({ data }: { data: XRInputSource }) => { if (data.gamepad) pads.set(controller, data.gamepad); };
      controller.addEventListener('connected', connected);
      const end = () => letGo(controller);
      controller.addEventListener('selectstart', start);
      controller.addEventListener('squeezestart', start);
      controller.addEventListener('selectend', end);
      controller.addEventListener('squeezeend', end);
      return () => {
        controller.removeEventListener('connected', connected);
        controller.removeEventListener('selectstart', start);
        controller.removeEventListener('squeezestart', start);
        controller.removeEventListener('selectend', end);
        controller.removeEventListener('squeezeend', end);
      };
    });
    // Leaving VR in the middle of a move lets the handle go where it is.
    const onSessionEnd = () => { held = carried = null; worldRef.current?.apply(stateRef.current, startedRef.current); setState(stateRef.current); };
    renderer.xr.addEventListener('sessionend', onSessionEnd);

    const setPointer = (event: PointerEvent) => {
      const box = renderer.domElement.getBoundingClientRect();
      pointer.set(((event.clientX - box.left) / box.width) * 2 - 1, -((event.clientY - box.top) / box.height) * 2 + 1);
    };
    const onDown = (event: PointerEvent) => {
      setPointer(event);
      renderer.domElement.setPointerCapture(event.pointerId);
      if (!take('pointer')) looking = { x: event.clientX, y: event.clientY };
    };
    const onMove = (event: PointerEvent) => {
      setPointer(event);
      if (!looking) return;
      look.yaw = THREE.MathUtils.clamp(look.yaw + (event.clientX - looking.x) * 0.0025, -0.7, 0.7);
      look.pitch = THREE.MathUtils.clamp(look.pitch + (event.clientY - looking.y) * 0.0025, -0.35, 0.35);
      looking = { x: event.clientX, y: event.clientY };
    };
    const onUp = () => { looking = null; letGo('pointer'); };
    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointermove', onMove);
    renderer.domElement.addEventListener('pointerup', onUp);
    renderer.domElement.addEventListener('pointercancel', onUp);
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLElement && event.target.closest('input, textarea, select')) return;
      if (event.key === 'ArrowLeft') nudge(-1);
      else if (event.key === 'ArrowRight') nudge(1);
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKey);

    // ---------------------------------------------------------------- world and loop
    const assets = createGlbAssetLoader(renderer);
    let disposed = false;
    void createLightScene(scene, assets, {
      reducedMotion,
      onDiagnostic: message => {
        console.warn(message);
        if (!disposed) setProblem('The classroom did not load, so simple shapes are shown. Reload the page to try again.');
      },
    }).then(world => {
      if (disposed) {
        world.dispose();
        return;
      }
      worldRef.current = world;
      world.apply(stateRef.current, startedRef.current);
      setReady(true);
    });

    const clock = new THREE.Clock();
    let shown: SpotId | null = null;
    let wasPresenting = false;
    let fade = 0;
    let frames = 0;
    let countedFor = 0;
    let fps = 0;
    const turn = new THREE.Vector3(0, 1, 0);
    const stand = (id: SpotId, presenting: boolean) => {
      // Before the lesson the child sees the whole room from the back; at a bench they stand in front of its board.
      const opening = id === 'opening';
      const floor = opening ? ([0, 0, 2.3] as const) : standAt(id);
      const ahead = opening ? ([0, 1.25, -1.45] as const) : inRoom(id, SCREEN.look);
      const yaw = Math.atan2(floor[0] - ahead[0], floor[2] - ahead[2]);
      if (presenting) {
        questVr.rig.position.set(...floor);
        questVr.rig.rotation.set(0, yaw, 0);
        bounds.min.set(floor[0] - 0.6, floor[2] - 0.6);
        bounds.max.set(floor[0] + 0.6, floor[2] + 0.6);
        hud.group.position.copy(PANEL_AT).applyAxisAngle(turn, yaw).add(questVr.rig.position);
        hud.group.lookAt(floor[0], PANEL_AT.y, floor[2]);
        questVr.rig.updateMatrixWorld(true);
      } else {
        look.yaw = look.pitch = 0;
        camera.fov = 56; // VR leaves its own lens behind
        camera.aspect = mount.clientWidth / mount.clientHeight;
        camera.updateProjectionMatrix();
        if (opening) camera.position.set(floor[0], EYE_HEIGHT + 0.25, floor[2]);
        else camera.position.set(...inRoom(id, [0, EYE_HEIGHT + SCREEN.up, STAND_BACK + SCREEN.back]));
        camera.lookAt(...ahead);
        camera.userData.facing = camera.rotation.clone().reorder('YXZ');
      }
    };
    renderer.setAnimationLoop(() => {
      const raw = clock.getDelta();
      const delta = Math.min(raw, 0.1);
      const presenting = renderer.xr.isPresenting;
      const world = worldRef.current;
      const spot = spotFor(stateRef.current, startedRef.current);
      questVr.update();
      if (world && (shown !== spot || wasPresenting !== presenting)) {
        fade = shown === null ? 0 : FADE_SECONDS;
        shown = spot;
        wasPresenting = presenting;
        stand(spot, presenting);
      }
      fade = Math.max(0, fade - delta);
      curtain.visible = fade > 0;
      (curtain.material as THREE.MeshBasicMaterial).opacity = fade / FADE_SECONDS;
      const facing = camera.userData.facing as THREE.Euler | undefined;
      if (!presenting && facing) camera.rotation.set(facing.x + look.pitch, facing.y + look.yaw, 0, 'YXZ');
      follow();
      carryAlong(delta);
      world?.update(delta, lookFrom());
      frames += 1;
      countedFor += raw;
      if (countedFor >= 1) {
        fps = Math.round(frames / countedFor);
        frames = countedFor = 0;
        if (rootRef.current) {
          publishRenderStats(rootRef.current, readRenderStats(renderer.info));
          rootRef.current.dataset.fps = String(fps);
          // Where the knob and its line are on screen (0 to 1), so a browser test can drag it like a child would.
          const handle = world?.handle();
          const onScreen = (at: THREE.Vector3) => { at.project(camera); return `${((at.x + 1) / 2).toFixed(4)},${((1 - at.y) / 2).toFixed(4)}`; };
          rootRef.current.dataset.handleAt = handle ? [handle.grip.getWorldPosition(new THREE.Vector3()), new THREE.Vector3(...handle.from), new THREE.Vector3(...handle.to)].map(onScreen).join(' ') : '';
          const carry = world?.carry();
          const list = (things: readonly { id: string; middle: readonly [number, number, number] }[] = []) => things.map(({ id, middle }) => `${id}:${onScreen(new THREE.Vector3(...middle))}`).join(' ');
          rootRef.current.dataset.itemsAt = list(carry?.items);
          rootRef.current.dataset.spotsAt = list(carry?.spots);
        }
      }
      if (presenting) {
        interaction.updateXrHover();
        hud.setContent(vrContent(stateRef.current, fps));
      }
      hud.setVisible(presenting);
      renderer.render(scene, camera);
    });

    const resize = () => {
      camera.aspect = mount.clientWidth / mount.clientHeight;
      camera.updateProjectionMatrix();
      if (!renderer.xr.isPresenting) renderer.setSize(mount.clientWidth, mount.clientHeight);
    };
    window.addEventListener('resize', resize);

    return () => {
      disposed = true;
      stopNarration();
      renderer.setAnimationLoop(null);
      window.removeEventListener('resize', resize);
      window.removeEventListener('keydown', onKey);
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointermove', onMove);
      renderer.domElement.removeEventListener('pointerup', onUp);
      renderer.domElement.removeEventListener('pointercancel', onUp);
      renderer.xr.removeEventListener('sessionend', onSessionEnd);
      for (const release of grabbers) release();
      interaction.dispose();
      hud.dispose();
      questVr.dispose();
      worldRef.current?.dispose();
      worldRef.current = null;
      assets.dispose();
      for (const resource of [rayGeometry, rayMaterial, handGeometry, handMaterial, curtain.geometry, curtain.material as THREE.Material]) resource.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      rendererRef.current = null;
    };
  }, [choose, dispatch, goBack, goOn, nudge, replay]);

  const enterVR = useCallback(async () => {
    const xr = (navigator as Navigator & {
      xr?: { requestSession?: (mode: string, options: object) => Promise<XRSession> };
    }).xr;
    if (!rendererRef.current || !xr?.requestSession) return;
    try {
      unlockNarration(); // sound may start only while the press that began VR is being handled
      const session = await xr.requestSession('immersive-vr', { requiredFeatures: ['local-floor'] });
      await rendererRef.current.xr.setSession(session);
      begin();
    } catch {
      setProblem('VR did not start. Check the headset is awake, then try again.');
    }
  }, [begin]);

  const step = currentStep(state);
  const guide = LIGHT_GUIDES[state.stage];
  const complete = lessonComplete(state);
  const snapshot: LessonSnapshot = {
    experienceId: 'light-and-mirrors',
    objective: OBJECTIVE,
    stageIndex: LIGHT_STAGES.indexOf(state.stage),
    stageCount: LIGHT_STAGES.length,
    stageId: state.stage,
    stageTitle: LIGHT_TITLES[state.stage],
    cue: guideProgress(state),
    performedActionIds: [...state.performed],
    recordedEvidenceIds: [...state.evidence],
    stageComplete: canContinue(state),
    lessonComplete: complete,
  };
  const actions = !step ? []
    : step.kind === 'choice'
      ? step.options.map(({ id, label }, index) => ({ id, label, pressed: state.answers[step.id] === id, run: () => choose(index) }))
      : step.kind === 'carry'
        ? carryButtons(state, step).map(({ label, item, spot }, index) => ({ id: `${item}-${spot}`, label, pressed: false, run: () => choose(index) }))
        : [{ id: 'up', label: step.buttons[0], pressed: false, run: () => nudge(1) }, { id: 'down', label: step.buttons[1], pressed: false, run: () => nudge(-1) }];

  return (
    <SimulationExperienceShell
      title={TITLE}
      classContext="Classes 7 and 8 Science · Light"
      objective={OBJECTIVE}
      snapshot={snapshot}
      started={started}
      preferences={preferences}
      onPreferencesChange={setPreferences}
      onStartBrowser={begin}
      onEnterVr={vrSupported ? enterVR : undefined}
      onPrevious={() => { if (complete) dispatch({ type: 'restart' }); else goBack(); }}
      onNext={goOn}
      evidence={evidenceWords(state)}
      completed={complete}
      completionEyebrow="Lesson complete"
      completionHeadline="You are a Light Explorer!"
      completionBody={isMastered(state)
        ? 'You finished every activity and the mission without help. Light travels straight, bounces at equal angles, and is made of seven colours.'
        : `You finished every activity. Pixi helped in ${state.helped.length === 1 ? 'one activity' : `${state.helped.length} activities`}. Try again to do them all yourself.`}
      completionActionLabel="Play again"
      feedback={problem}
      feedbackTone={problem ? 'error' : undefined}
      helpText={state.notice ? undefined : step?.kind === 'handle' ? 'Drag the yellow knob, use the arrow keys, or use the buttons on the right.' : step?.kind === 'carry' ? 'Pick things up and drag them, or use the buttons on the right.' : undefined}
      onRestart={() => dispatch({ type: 'restart' })}
      confirmRestart="Start again from Activity 1?"
      onReplayNarration={replay}
      soundControls="no-captions"
      steadyActions
    >
      <div
        ref={rootRef}
        data-testid="light-lesson"
        data-ready={ready}
        data-stage={state.stage}
        data-step={step?.id ?? ''}
        data-tone={state.notice?.tone ?? ''}
        data-evidence={state.evidence.join(' ')}
        data-placed={Object.keys(state.placed).join(' ')}
        data-setting={step?.kind === 'handle' ? state.settings[step.id]!.toFixed(3) : ''}
        style={{ position: 'absolute', inset: 0 }}
      >
        <SimulationCanvasHost ref={mountRef} className="rainwater-world-mount" ariaLabel="A bright classroom with benches. Each has real things to try with light: a torch, cards, a toy, a camera and a mirror" busy={!ready} />
      </div>
      {started && ready && <LightStopGuide state={state} />}
      {started && ready && step && (
        /* Always the same size, so buttons never move under a finger. */
        <section className="rainwater-action-tray" aria-label="Light actions" style={{ minHeight: 226, alignContent: 'start' }}>
          <span>{step.kind === 'handle' ? 'Or use a button' : step.kind === 'carry' ? carryHeading(state, step) : 'Choose one'}</span>
          <div role="group" aria-label={step.ask}>
            {actions.map(({ id, label, pressed, run }) => (
              <button key={`${step.id}-${id}`} type="button" className="secondary" aria-pressed={pressed} onClick={run}>{label}</button>
            ))}
          </div>
          <div>
            <button type="button" className="secondary" disabled={!canShowMe(state)} onClick={() => dispatch({ type: 'show-me' })}>Show me</button>
          </div>
        </section>
      )}
    </SimulationExperienceShell>
  );
}
