'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { LessonSnapshot } from '@xr-school/simulation-runtime';
import SimulationCanvasHost from '@/components/simulation-experience/SimulationCanvasHost';
import SimulationExperienceShell, { type ExperiencePreferences } from '@/components/simulation-experience/SimulationExperienceShell';
import { createHands } from '@/lib/hands/handTools';
import { createLessonCamera } from '@/lib/lesson-layout/lessonCamera';
import { frameFor, type Area } from '@/lib/lesson-layout/lessonLayout';
import { focusOf } from '@/lib/lightFocus';
import {
  canContinue, canShowMe, createLightState, currentStep, evidenceWords, lessonComplete, LIGHT_STAGES, LIGHT_STEPS,
  LIGHT_TITLES, reduceLight, watchButton, type LightAction, type LightState,
} from '@/lib/lightLesson';
import { beside, GROUND, SPOTS, spotYaw, type Spot, type SpotId } from '@/lib/lightPlaces';
import { BOARDS_BESIDE, createLightScene, spotIdFor, type LightScene } from '@/lib/lightScene';
import { linesAfter, linesNow } from '@/lib/lightNarration';
import { isAutomatedBrowser, setLessonAudioSettings } from '@/lib/lessonAudioSettings';
import { lightView, type Doing } from '@/lib/lightView';
import { createLessonBoards, type Asking } from '@/lib/vr/lessonBoards';
import { flatWay, roomFront, standAt, turnOnSpot } from '@/lib/vr/standBeside';
import { createGlbAssetLoader } from '@/lib/world-builder/glbAssets';
import { publishRenderStats, readRenderStats } from '@/lib/world-builder/renderBudget';
import { playNarrationLines, stopNarration, unlockNarration } from './narrationAudio';
import { createQuestVrControls } from './questVrControls';
import { useLessonAudioSettings } from './shared/LessonNarrationControls';

const TITLE = 'Light and Mirrors';
const OBJECTIVE = 'Walk round the hill lake with Pixi. Block, bounce, gather, bend and split light with your own hands, and find out why it does what it does.';
const FADE_SECONDS = 0.25;
/** After a step is finished its buttons change, so a second quick press on the same place must not count. */
const SETTLE_MS = 450;
const ARROWS: Readonly<Record<string, string>> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };

/** Everything a child can do, by page button, key, board or controller. */
export type Command = { do: 'answer' | 'press'; id: string } | { do: 'on' | 'back' | 'help' | 'again' };

export default function LightAndMirrorsViewer() {
  const rootRef = useRef<HTMLDivElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const worldRef = useRef<LightScene | null>(null);
  const stateRef = useRef(createLightState());
  const startedRef = useRef(false);
  const changedAt = useRef(0);
  /** The part of the page no panel covers, or null before the lesson starts. */
  const clearRef = useRef<Area | null>(null);
  const [state, setState] = useState(stateRef.current);
  /** What the child is doing this moment, as the scene sees it. */
  const doingRef = useRef<Doing | null>(null);
  const [doing, setDoing] = useState<Doing | null>(null);
  const [started, setStarted] = useState(false);
  const [ready, setReady] = useState(false);
  const [inVr, setInVr] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [vrSupported, setVrSupported] = useState(false);
  const [ownPreferences, setOwnPreferences] = useState<ExperiencePreferences>({
    audio: true, subtitles: true, comfort: true, seated: false, reducedMotion: false,
  });
  // Every lesson shares the sound settings, so the opening checkbox and the Sound button always agree.
  const sound = useLessonAudioSettings();
  const preferences: ExperiencePreferences = { ...ownPreferences, audio: !sound.muted, subtitles: sound.captions };
  const setPreferences = useCallback((next: ExperiencePreferences) => {
    setOwnPreferences(next);
    setLessonAudioSettings({ muted: !next.audio, captions: next.subtitles });
  }, []);
  const talking = useRef(false);
  /** Advice already said in this step, which is then only shown. */
  const advised = useRef(new Set<string>());
  /** What Pixi has said, for the browser tests, which make no sound. */
  const saidRef = useRef<string[]>([]);
  const say = useCallback((lines: readonly string[]) => {
    if (!startedRef.current || lines.length === 0) return;
    saidRef.current.push(...lines);
    if (!isAutomatedBrowser()) { talking.current = true; worldRef.current?.speak(true); }
    playNarrationLines(lines, () => { talking.current = false; worldRef.current?.speak(false); });
  }, []);
  const repeat = useCallback(() => say(linesNow(stateRef.current)), [say]);

  const dispatch = useCallback((action: LightAction) => {
    const before = stateRef.current;
    const next = reduceLight(before, action);
    if (next === before) return;
    if (currentStep(next) !== currentStep(before) || next.beat !== before.beat || next.stage !== before.stage) changedAt.current = performance.now();
    stateRef.current = next;
    worldRef.current?.apply(next, startedRef.current);
    setState(next);
    const lines = linesAfter(before, next);
    if (next.progress !== before.progress || next.stage !== before.stage) advised.current.clear();
    // Advice comes while a hand is moving: it never cuts Pixi short, and is said once.
    if (next.notice?.tone === 'info' && next.notice !== before.notice) {
      if (talking.current || advised.current.has(next.notice.text)) return;
      advised.current.add(next.notice.text);
    }
    say(lines);
  }, [say]);

  const begin = useCallback(() => {
    unlockNarration();
    startedRef.current = true;
    setStarted(true);
    worldRef.current?.apply(stateRef.current, true);
    repeat();
  }, [repeat]);

  /** One way in for every button, key and controller, so a quick double press can never do two things. */
  const command = useCallback((what: Command) => {
    const now = stateRef.current;
    if (!startedRef.current || performance.now() - changedAt.current < SETTLE_MS) return;
    if (what.do === 'answer') dispatch({ type: 'choose', option: what.id });
    else if (what.do === 'press') worldRef.current?.press(what.id);
    else if (what.do === 'on') dispatch({ type: watchButton(now) ? 'next-beat' : 'continue' });
    else if (what.do === 'back') dispatch({ type: 'back' });
    else if (what.do === 'again') dispatch({ type: 'play-again' });
    else if (canShowMe(now)) {
      worldRef.current?.solve();
      dispatch({ type: 'show-me' });
    }
  }, [dispatch]);

  useEffect(() => {
    (navigator as Navigator & { xr?: { isSessionSupported?: (mode: string) => Promise<boolean> } }).xr
      ?.isSessionSupported?.('immersive-vr').then(setVrSupported).catch(() => setVrSupported(false));
  }, []);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const renderer = new THREE.WebGLRenderer({ antialias: true, stencil: true }); // stencil: mirrors and lenses draw only inside their glass
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.xr.enabled = true;
    renderer.xr.setReferenceSpaceType('local-floor');
    renderer.xr.setFoveation(1);
    mount.appendChild(renderer.domElement);
    renderer.domElement.style.touchAction = 'none';
    rendererRef.current = renderer;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(56, mount.clientWidth / mount.clientHeight, 0.05, 900);
    scene.add(camera);
    const curtain = new THREE.Mesh(
      new THREE.SphereGeometry(0.4, 12, 8),
      new THREE.MeshBasicMaterial({ color: 0x160a33, side: THREE.BackSide, transparent: true, opacity: 0, depthTest: false, depthWrite: false }),
    );
    curtain.renderOrder = 1001;
    curtain.visible = false;
    curtain.raycast = () => undefined;
    camera.add(curtain);

    // ---------------------------------------------------------------- hands, the boards and the sticks
    const controllers = [renderer.xr.getController(0), renderer.xr.getController(1)];
    const beamGeometry = new THREE.CylinderGeometry(0.0022, 0.0022, 1, 5).rotateX(Math.PI / 2).translate(0, 0, -0.5);
    const dotGeometry = new THREE.SphereGeometry(0.009, 10, 8);
    const beamMaterial = new THREE.MeshBasicMaterial({ color: 0x7ce7ff });
    const hotMaterial = new THREE.MeshBasicMaterial({ color: 0xffc300, depthTest: false, transparent: true });
    const handGeometry = new THREE.CapsuleGeometry(0.02, 0.07, 4, 10).rotateX(Math.PI / 2).translate(0, 0, 0.05);
    const handMaterial = new THREE.MeshLambertMaterial({ color: 0xfff3dc });
    const pointers = controllers.map(controller => {
      const beam = new THREE.Mesh(beamGeometry, beamMaterial);
      const dot = new THREE.Mesh(dotGeometry, hotMaterial);
      dot.renderOrder = 80;
      controller.add(beam, dot, new THREE.Mesh(handGeometry, handMaterial));
      return { beam, dot };
    });

    const boards = createLessonBoards(scene);
    let asking: Asking = null;
    // Once a step is done its things have been used, and may still hang by the hand: then buttons come first.
    const seen = (place: THREE.Vector3) => {
      const { x, y, z } = place.clone().project(camera);
      const [left, top, clear] = [((x + 1) / 2) * mount.clientWidth, ((1 - y) / 2) * mount.clientHeight, clearRef.current];
      return z < 1 && (!clear || (left > clear.left && left < clear.right && top > clear.top - 40 && top < clear.bottom));
    };
    const hands = createHands({ seen, camera, controllers, reducedMotion, panel: ray => boards.hit(ray)?.distance ?? null, button: ray => { const on = boards.hit(ray); return !on?.button ? null : stateRef.current.settled || asking ? 0 : on.distance; } });
    const rayOf = (controller: THREE.Object3D) => {
      controller.updateWorldMatrix(true, false);
      return new THREE.Ray(new THREE.Vector3().setFromMatrixPosition(controller.matrixWorld), new THREE.Vector3(0, 0, -1).transformDirection(controller.matrixWorld));
    };
    const buzz = (controller: THREE.Object3D, strength: number, ms: number) => {
      const pad = (controller.userData.pad ?? null) as Gamepad | null;
      void pad?.hapticActuators?.[0]?.pulse?.(strength, ms)?.catch?.(() => undefined);
    };
    let askedAt = 0;
    const pressBoard = (button: string) => {
      const now = performance.now();
      if (now - askedAt < SETTLE_MS) return;
      if (button === 'nav:restart' || button === 'nav:exit') { asking = button === 'nav:exit' ? 'exit' : 'restart'; askedAt = now; }
      else if (button === 'yes' || button === 'no') {
        const what = asking;
        asking = null;
        askedAt = now;
        if (button === 'yes' && what === 'restart') { hands.drop(); dispatch({ type: 'restart' }); }
        if (button === 'yes' && what === 'exit') void renderer.xr.getSession()?.end();
      } else if (button === 'nav:next') command({ do: 'on' });
      else if (button === 'nav:back') command({ do: 'back' });
      else if (button === 'nav:help') command({ do: 'help' });
      else if (button === 'again') command({ do: 'again' });
      else if (button.startsWith('answer:')) command({ do: 'answer', id: button.slice(7) });
    };
    // The hands listen first, so a thing within reach is taken before the board behind it is pressed.
    const listeners = controllers.map(controller => {
      const press = () => {
        if (hands.busy(controller) || !controller.visible) return;
        const button = boards.hit(rayOf(controller))?.button;
        if (!button) return;
        buzz(controller, 0.5, 40);
        pressBoard(button);
      };
      const plug = (event: { data?: XRInputSource }) => { controller.userData.pad = event.data?.gamepad ?? null; };
      const unplug = () => { controller.userData.pad = null; };
      controller.addEventListener('selectstart', press);
      controller.addEventListener('connected', plug);
      controller.addEventListener('disconnected', unplug);
      return () => {
        controller.removeEventListener('selectstart', press);
        controller.removeEventListener('connected', plug);
        controller.removeEventListener('disconnected', unplug);
      };
    });

    const bounds = new THREE.Box2();
    const free = (what: Command) => { if (!hands.held && !asking) command(what); };
    const questVr = createQuestVrControls({
      renderer, scene, camera, controllers, movementBounds: bounds, gripExits: false, buttonsExit: false, still: () => (hands.held === null ? false : hands.held.loose ? 'walk' : true),
      onPrimary: () => free({ do: 'on' }), onBack: () => free({ do: 'back' }), onNarrate: () => undefined,
    });
    /** Where the child was put down. Sticks may carry them this far from it, however often they turn. */
    const anchor = new THREE.Vector3();
    const keepNear = (here = false) => {
      const head = camera.getWorldPosition(new THREE.Vector3());
      if (here) anchor.copy(head);
      const middle = questVr.rig.position.clone().add(anchor).sub(head);
      bounds.min.set(middle.x - 0.6, middle.z - 0.6);
      bounds.max.set(middle.x + 0.6, middle.z + 0.6);
    };

    // ---------------------------------------------------------------- mouse, finger and keys
    const look = { yaw: 0, pitch: 0 };
    let finger: number | null = null;
    let looking: { x: number; y: number } | null = null;
    const canvas = renderer.domElement;
    const aimAt = (event: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      hands.aim(((event.clientX - box.left) / box.width) * 2 - 1, -((event.clientY - box.top) / box.height) * 2 + 1);
    };
    /** The rainbow is all about turning round; elsewhere the view stays near the work. */
    const turnRoom = () => (stateRef.current.stage === 'rainbow' && startedRef.current ? Infinity : 0.7);
    const onDown = (event: PointerEvent) => {
      if (finger !== null || event.button !== 0) return;
      finger = event.pointerId;
      aimAt(event);
      canvas.setPointerCapture(event.pointerId);
      if (!hands.press()) looking = { x: event.clientX, y: event.clientY };
    };
    const onMove = (event: PointerEvent) => {
      if (finger !== null && event.pointerId !== finger) return;
      aimAt(event);
      if (!looking) return;
      look.yaw = THREE.MathUtils.clamp(look.yaw + (event.clientX - looking.x) * 0.0025, -turnRoom(), turnRoom());
      look.pitch = THREE.MathUtils.clamp(look.pitch + (event.clientY - looking.y) * 0.0025, -0.35, 0.45);
      looking = { x: event.clientX, y: event.clientY };
    };
    const onUp = (event: PointerEvent) => {
      if (event.pointerId !== finger) return;
      finger = null;
      looking = null;
      hands.release();
    };
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLElement && event.target.closest('input, textarea, select')) return;
      const id = ARROWS[event.key];
      const step = currentStep(stateRef.current);
      if (!id || !startedRef.current || step?.kind !== 'do' || !step.buttons.some(button => button.id === id)) return;
      event.preventDefault();
      command({ do: 'press', id });
    };
    window.addEventListener('keydown', onKey);

    // ---------------------------------------------------------------- world
    const turn = (degrees: number) => {
      const radians = THREE.MathUtils.degToRad(degrees);
      if (renderer.xr.isPresenting) { turnOnSpot(questVr.rig, camera, -radians); keepNear(); }
      else look.yaw -= radians;
    };
    const assets = createGlbAssetLoader(renderer);
    let disposed = false;
    void createLightScene(scene, assets, {
      reducedMotion, hands, turn,
      onReach: (step, goal, reading) => dispatch({ type: 'reach', step, goal, reading }),
      onHint: hint => dispatch({ type: 'hint', hint }),
      onDoing: now => { doingRef.current = now; setDoing(now); },
      onNeedHelp: () => dispatch({ type: 'offer-help' }),
      onDiagnostic: message => {
        console.warn(message);
        if (!disposed) setProblem('Some of the scenery did not load, so simple shapes are shown. Reload the page to try again.');
      },
    }).then(world => {
      if (disposed) { world.dispose(); return; }
      worldRef.current = world;
      world.apply(stateRef.current, startedRef.current);
      setReady(true);
    });

    // ---------------------------------------------------------------- every frame
    const clock = new THREE.Clock();
    const eye = new THREE.Vector3();
    let shown: SpotId | null = null;
    let wasPresenting = false;
    let waiting = 0;
    let fade = 0;
    let sinceStats = 0;
    let lostFor = 0;
    /** The way the child faced when the boards were stood round them. */
    let boardsFrom = 0;
    let workNow = 0;
    /** How high the eyes were when the boards were stood, and for how long they have been elsewhere. */
    let eyeThen = 0;
    let otherHeight = 0;
    /** Has the child really turned to the bow? With Show me they need not. */
    let sawBow = false;
    /** The stop the child was last stood at in VR. */
    let stoodAt: SpotId | null = null;
    let told = '';
    /** The front of the child's room; forgotten when they re-centre or leave VR. */
    let front: number | null = null;
    const headingNow = () => {
      const way = camera.getWorldDirection(new THREE.Vector3());
      return THREE.MathUtils.radToDeg(Math.atan2(way.x, -way.z));
    };
    const apart = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);
    const placeBoards = (spot: SpotId, facing: number) => {
      boardsFrom = facing;
      camera.getWorldPosition(eye);
      // A low eye meets the table, so there the boards stand higher and leave it free.
      const low = THREE.MathUtils.clamp((1.35 - (eye.y - GROUND)) * 0.9, 0, 0.32);
      const place = BOARDS_BESIDE[spot];
      const note = place.note && { ...place.note, up: place.note.up + ((place.note.rise ?? 0) * low) / 0.32 };
      boards.place(eye, facing, { ...place, note, up: low - 0.08 });
      eyeThen = eye.y;
    };
    /** Where the work of this moment is. The rainbow is made facing the shadow, away from where the stop began. */
    const workWay = (spot: SpotId) => SPOTS[spot === 'side' && currentStep(stateRef.current)?.id === 'paint-bow' ? 'rainbow' : spot].facing;

    // ---------------------------------------------------------------- the camera of a flat screen
    const view = createLessonCamera(camera, mount, { reducedMotion });
    const frameWork = (id: SpotId, jump: boolean) => {
      const { screen }: Spot = SPOTS[id];
      const step = currentStep(stateRef.current)?.id ?? '';
      const work = focusOf(id, step);
      view.setClear(clearRef.current ?? (startedRef.current ? frameFor(mount.clientWidth, mount.clientHeight).clear : null));
      view.frame({ step: `${id} ${step}`, work, wide: work.length === 0 && mount.clientWidth < mount.clientHeight ? 74 : screen.wide, back: screen.back }, jump);
    };
    const stand = (id: SpotId, presenting: boolean) => {
      const spot = SPOTS[id];
      if (presenting) {
        // Eyes on a board say where the board is, not where the body faces: that is where the boards were stood from.
        // Only the rainbow asks the child to turn round. Elsewhere boards that followed a glance say nothing about the body.
        const bodyFrom = stoodAt === 'side' && !sawBow ? SPOTS.side.facing : stoodAt === null || stoodAt === 'side' || stoodAt === 'rainbow' ? boardsFrom : SPOTS[stoodAt].facing;
        const onBoard = boards.headings().some(heading => apart(heading, headingNow()) < 30);
        front = roomFront(front !== null && onBoard ? -THREE.MathUtils.degToRad(bodyFrom) - questVr.rig.rotation.y : flatWay(camera), front);
        standAt(questVr.rig, camera, new THREE.Vector3(...spot.floor), spotYaw(spot), front);
        keepNear(true);
        placeBoards(id, workWay(id));
        stoodAt = id;
        sawBow = false;
      } else {
        look.yaw = look.pitch = 0;
        view.stand(beside(id, spot.screen.from), beside(id, spot.screen.to));
        frameWork(id, true); // VR leaves its own lens behind
      }
      worldRef.current?.arrive(camera.getWorldPosition(eye), !presenting);
    };
    renderer.setAnimationLoop(() => {
      const delta = Math.min(clock.getDelta(), 0.1);
      const presenting = renderer.xr.isPresenting;
      const world = worldRef.current;
      const spot = spotIdFor(stateRef.current, startedRef.current);

      const facingBefore = questVr.rig.rotation.y;
      questVr.update();
      const turned = questVr.rig.rotation.y - facingBefore;
      if (turned) { questVr.rig.rotation.y = facingBefore; turnOnSpot(questVr.rig, camera, turned); keepNear(); }

      if (world && (shown !== spot || wasPresenting !== presenting)) {
        // The headset tells where the child is a few frames after VR starts; until then, wait behind the curtain.
        if (presenting && camera.position.y < 0.3 && waiting < 40) { waiting += 1; fade = FADE_SECONDS; }
        else {
          fade = shown === null ? 0 : FADE_SECONDS;
          waiting = 0;
          shown = spot;
          wasPresenting = presenting;
          stand(spot, presenting);
          world.captureFor(renderer, spot);
        }
      }
      fade = Math.max(0, fade - delta);
      curtain.visible = fade > 0;
      (curtain.material as THREE.MeshBasicMaterial).opacity = fade / FADE_SECONDS;
      if (!presenting && shown) {
        frameWork(shown, false);
        view.update(delta);
      }
      if (!presenting) camera.rotation.set(view.base.x + look.pitch, view.base.y + look.yaw, 0, 'YXZ');

      world?.update(delta, camera);
      hands.update(delta, presenting);
      boards.show(presenting && startedRef.current);
      if (presenting) {
        // Boards left behind when the child turns round come back into view.
        // A board being read is never lost, however far the child has leaned towards it.
        const gaze = camera.getWorldDirection(new THREE.Vector3());
        const facing = workWay(spot);
        // Stood round the bow before the child turns to it, and the pop-up comes along while they turn.
        if (facing !== workNow) { workNow = facing; if (facing !== SPOTS[spot].facing) placeBoards(spot, facing); }
        if (facing !== SPOTS[spot].facing && apart(boards.noteHeading(), headingNow()) > 30) boards.placeNote(camera.getWorldPosition(eye), headingNow(), BOARDS_BESIDE[spot].note?.up ?? 24);
        const reading = boards.meshes.some(mesh => mesh.position.clone().sub(camera.getWorldPosition(new THREE.Vector3())).angleTo(gaze) < THREE.MathUtils.degToRad(25));
        const bow = facing !== SPOTS[spot].facing;
        if (bow && apart(facing, headingNow()) < 38) sawBow = true;
        // A child who sits down or stands up part way has the boards at their own height again.
        otherHeight = Math.abs(camera.getWorldPosition(eye).y - eyeThen) > 0.2 && !hands.held ? otherHeight + delta : 0;
        if (otherHeight > 0.8) { otherHeight = 0; placeBoards(spot, boardsFrom); }
        lostFor = !bow && apart(boardsFrom, headingNow()) > 78 && !reading && !hands.held ? lostFor + delta : 0;
        // After a glance aside they go back beside the work, so that none is left standing over it.
        if (apart(boardsFrom, facing) > 1 && apart(facing, headingNow()) < 40 && !reading && !hands.held) placeBoards(spot, facing);
        if (lostFor > 0.9) { lostFor = 0; placeBoards(spot, headingNow()); }
        const layout = lightView(stateRef.current, true, doingRef.current);
        boards.setContent(layout, asking);
        // Nothing is written over the work, so a tap in the hand says there is something new to read.
        if (layout.host.said && layout.host.words !== told) for (const controller of controllers) if (hands.holds(controller)) buzz(controller, 0.3, 60);
        told = layout.host.words;
        let over: string | null = null;
        hands.lines().forEach(({ holding, far }, i) => {
          const { beam, dot } = pointers[i]!;
          const board = boards.hit(rayOf(controllers[i]!));
          const onBoard = !holding && far === null && board !== null;
          const reach = onBoard ? board.distance : far ?? 2.5;
          beam.visible = !holding;
          beam.scale.z = reach;
          dot.visible = !holding && (onBoard || far !== null);
          dot.position.z = -reach;
          if (onBoard && controllers[i]!.visible && board.button && !over) over = board.button;
        });
        if (boards.hover(over)) controllers.forEach(controller => { if (boards.hit(rayOf(controller))?.button === over) buzz(controller, 0.15, 12); });
      }
      if (!presenting) canvas.style.cursor = hands.held ? 'grabbing' : hands.hovers().length > 0 ? 'grab' : '';
      renderer.render(scene, camera);

      sinceStats += delta;
      if (sinceStats >= 0.25 && rootRef.current) {
        sinceStats = 0;
        publishRenderStats(rootRef.current, readRenderStats(renderer.info));
      }
    });
    if (navigator.webdriver) {
      // Lets a browser test reach for things as a child would. Never there for a real visitor.
      const lightTest = {
        world: () => worldRef.current, hands, camera, rig: questVr.rig, state: () => stateRef.current, said: () => saidRef.current, info: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }),
        /** Starts at a stop, as if everything before it were done. */
        jump: (stage: LightState['stage']) => {
          const before = LIGHT_STAGES.slice(0, LIGHT_STAGES.indexOf(stage));
          const steps = before.flatMap(id => LIGHT_STEPS[id]);
          const fresh = createLightState();
          stateRef.current = {
            ...fresh, stage, performed: steps.map(({ id }) => id), evidence: steps.flatMap(({ evidence }) => evidence ?? []),
            progress: { ...fresh.progress, ...Object.fromEntries(before.map(id => [id, LIGHT_STEPS[id].length])) },
          };
          worldRef.current?.apply(stateRef.current, startedRef.current);
          setState(stateRef.current);
        },
        /** Shows any moment of the lesson, as the rules made it. */
        put: (next: LightState) => { stateRef.current = next; changedAt.current = 0; worldRef.current?.apply(next, startedRef.current); setState(next); },
        button: (id: string) => boards.buttonAt(id)?.toArray() ?? null, boards: () => boards.meshes.map(mesh => mesh.position.toArray()),
        /** Where the work is on the page, in pixels: everything the camera must keep clear, and everything that can be taken now. */
        work: () => {
          const places = [...focusOf(shown ?? 'opening', currentStep(stateRef.current)?.id ?? '').map(place => new THREE.Vector3(...place)),
            ...(worldRef.current?.tools().map(({ grip, object }) => grip.clone().applyQuaternion(object.quaternion).add(object.position)) ?? [])];
          return places.map(place => { const on = place.project(camera); return [((on.x + 1) / 2) * mount.clientWidth, ((1 - on.y) / 2) * mount.clientHeight]; });
        },
        /** The part of the page Pixi takes up: left, top, right, bottom. */
        pixi: () => {
          const { min, max } = new THREE.Box3().setFromObject(worldRef.current!.pixi);
          const at = [0, 1, 2, 3, 4, 5, 6, 7].map(i => new THREE.Vector3(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z).project(camera));
          const [x, y] = [at.map(p => ((p.x + 1) / 2) * mount.clientWidth), at.map(p => ((1 - p.y) / 2) * mount.clientHeight)];
          return at.some(p => p.z > 1) ? null : [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)];
        },
        /** Where the arrow is on the page, or null when there is none. */
        arrow: () => {
          const on = worldRef.current?.pointing()?.project(camera);
          return on ? [((on.x + 1) / 2) * mount.clientWidth, ((1 - on.y) / 2) * mount.clientHeight] : null;
        },
        note: () => boards.note.position.toArray(), doing: () => doingRef.current,
        settled: () => !view.moving && fade === 0,
        tool: (id: string) => {
          const tool = worldRef.current?.tools().find(one => one.id === id);
          const at = tool && tool.grip.clone().applyQuaternion(tool.object.quaternion).add(tool.object.position);
          if (!at) return null;
          const on = at.clone().project(camera);
          return { at: at.toArray(), screen: [(on.x + 1) / 2, (1 - on.y) / 2] };
        },
      };
      // `lessonTest` is what the shared layout checks ask of every chapter: work, pixi and settled.
      Object.assign(window, { lightTest, lessonTest: lightTest });
    }

    const onStart = () => {
      setInVr(true);
      asking = null;
      front = null;
      stoodAt = null;
      told = '';
      view.release();
      renderer.xr.getReferenceSpace()?.addEventListener('reset', () => { shown = null; front = null; });
    };
    // The window may have changed size while the headset was on.
    const onEnd = () => { hands.drop(); asking = null; setInVr(false); setTimeout(() => { if (!disposed) resize(); }, 0); };
    renderer.xr.addEventListener('sessionstart', onStart);
    renderer.xr.addEventListener('sessionend', onEnd);
    const resize = () => {
      if (renderer.xr.isPresenting) return;
      renderer.setSize(mount.clientWidth, mount.clientHeight);
      if (shown) frameWork(shown, true);
    };
    // The lesson's own box, not the window: the window tells of a change before the page has made it.
    const sized = new ResizeObserver(resize);
    sized.observe(mount);

    return () => {
      disposed = true;
      stopNarration();
      renderer.setAnimationLoop(null);
      sized.disconnect();
      window.removeEventListener('keydown', onKey);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      renderer.xr.removeEventListener('sessionstart', onStart);
      renderer.xr.removeEventListener('sessionend', onEnd);
      for (const release of listeners) release();
      hands.dispose();
      boards.dispose();
      questVr.dispose();
      worldRef.current?.dispose();
      worldRef.current = null;
      assets.dispose();
      for (const thing of [beamGeometry, dotGeometry, beamMaterial, hotMaterial, handGeometry, handMaterial, curtain.geometry, curtain.material as THREE.Material]) thing.dispose();
      renderer.dispose();
      canvas.remove();
      rendererRef.current = null;
    };
  }, [command, dispatch]);

  const enterVR = useCallback(async () => {
    const xr = (navigator as Navigator & { xr?: { requestSession?: (mode: string, options: object) => Promise<XRSession> } }).xr;
    if (!rendererRef.current || !xr?.requestSession) return;
    unlockNarration(); // sound may start only while the press that began VR is being handled
    try {
      const session = await xr.requestSession('immersive-vr', { requiredFeatures: ['local-floor'] });
      await rendererRef.current.xr.setSession(session);
      setProblem(undefined);
      begin();
    } catch {
      setProblem('VR did not start. Check the headset is awake, then try again.');
    }
  }, [begin]);

  const step = currentStep(state);
  const ended = lessonComplete(state) && state.stage === 'mission';
  const onClearArea = useCallback((area: Area) => { clearRef.current = area; }, []);
  const [count, finished] = [LIGHT_STEPS[state.stage].length, state.progress[state.stage]];
  const snapshot: LessonSnapshot = {
    experienceId: 'light-and-mirrors',
    objective: OBJECTIVE,
    stageIndex: LIGHT_STAGES.indexOf(state.stage),
    stageCount: LIGHT_STAGES.length,
    stageId: state.stage,
    stageTitle: LIGHT_TITLES[state.stage],
    cue: state.settled ? `Step ${finished + 1} of ${count} done. Press Go on.` : finished < count ? `Step ${finished + 1} of ${count}` : canContinue(state) ? 'All steps finished. Press Go on.' : 'All steps finished.',
    performedActionIds: [...state.performed],
    recordedEvidenceIds: [...state.evidence],
    stageComplete: canContinue(state),
    lessonComplete: ended,
  };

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
      onPrevious={() => command({ do: 'back' })}
      onNext={() => command({ do: 'on' })}
      evidence={evidenceWords(state)}
      completed={ended}
      glass={{
        layout: lightView(state, false, doing),
        onChoice: id => command(id === 'again' && !step ? { do: 'again' } : { do: step?.kind === 'choice' ? 'answer' : 'press', id }),
        onBack: () => command({ do: 'back' }), onNext: () => command({ do: 'on' }), onHelp: () => command({ do: 'help' }),
        onRepeat: repeat, sound: true, onRestart: () => dispatch({ type: 'restart' }), confirmRestart: 'Start again from Stop 1?',
        onEnterVr: vrSupported && !inVr ? () => void enterVR() : undefined,
        alert: problem, onAlertRead: () => setProblem(undefined), onClearArea,
      }}
    >
      <div
        ref={rootRef}
        data-testid="light-lesson"
        data-ready={ready}
        data-stage={state.stage}
        data-step={step?.id ?? ''}
        data-reached={state.reached.join(' ')}
        data-settled={state.settled}
        data-tone={state.notice?.tone ?? ''}
        data-evidence={state.evidence.join(' ')}
        style={{ position: 'absolute', inset: 0 }}
      >
        <SimulationCanvasHost ref={mountRef} className="rainwater-world-mount" ariaLabel="A hill lake with a boat, a village, a road and gardens" busy={!ready} />
      </div>
    </SimulationExperienceShell>
  );
}
