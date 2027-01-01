'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { LessonSnapshot } from '@xr-school/simulation-runtime';
import SimulationCanvasHost from '@/components/simulation-experience/SimulationCanvasHost';
import SimulationExperienceShell, { type ExperiencePreferences } from '@/components/simulation-experience/SimulationExperienceShell';
import { createHands } from '@/lib/hands/handTools';
import { createLessonCamera } from '@/lib/lesson-layout/lessonCamera';
import { frameFor, type Area } from '@/lib/lesson-layout/lessonLayout';
import { isAutomatedBrowser, setLessonAudioSettings } from '@/lib/lessonAudioSettings';
import { createFreeCamera } from '@/lib/pollen/freeCamera';
import { angleOf, type Angle } from '@/lib/pollen/pollenAngles';
import { focusOf } from '@/lib/pollen/pollenFocus';
import { createAutoplay } from '@/lib/lesson/autoplay';
import type { LessonAction } from '@/lib/lesson/lessonRules';
import { createBeeHum } from '@/lib/pollen/beeHum';
import { evidenceWords, POLLEN_STAGES, POLLEN_STEPS, POLLEN_TITLES, RULES, type PollenState } from '@/lib/pollen/pollenLesson';
import { linesAfter, linesNow } from '@/lib/pollen/pollenNarration';
import { beside, GROUND, EYES, SPOTS, spotYaw, type SpotId } from '@/lib/pollen/pollenPlaces';
import { createSlowWatch, startingLook } from '@/lib/lesson/closeUps';
import { BOARDS_BESIDE, createPollenScene, spotIdFor, type PollenScene } from '@/lib/pollen/pollenScene';
import { pollenView, type Doing } from '@/lib/pollen/pollenView';
import type { Spot } from '@/lib/lightPlaces';
import { createLessonBoards, type Asking } from '@/lib/vr/lessonBoards';
import { flatWay, roomFront, standAt, turnOnSpot } from '@/lib/vr/standBeside';
import { createGlbAssetLoader } from '@/lib/world-builder/glbAssets';
import styles from './PlantPollinationViewer.module.css';
import { publishRenderStats, readRenderStats } from '@/lib/world-builder/renderBudget';
import { playNarrationLines, stopNarration, unlockNarration } from './narrationAudio';
import { createQuestVrControls } from './questVrControls';
import { useLessonAudioSettings } from './shared/LessonNarrationControls';

const TITLE = 'Plant Pollination & Growth Cycle';
const OBJECTIVE = 'Learn how pollen moves, how a flower becomes a fruit with seeds, and how a seed grows into a new plant.';
const FADE_SECONDS = 0.25;
/** After a step is finished its buttons change, so a second quick press on the same place must not count. */
const SETTLE_MS = 450;

/** The corners of the smallest shape without dents round these places. */
function outline(places: readonly (readonly [number, number])[]): readonly (readonly [number, number])[] {
  const sorted = [...places].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (all: typeof sorted) => {
    const line: (readonly [number, number])[] = [];
    for (const p of all) {
      while (line.length > 1) {
        const [a, b] = [line.at(-2)!, line.at(-1)!];
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        line.pop();
      }
      line.push(p);
    }
    return line.slice(0, -1);
  };
  return [...half(sorted), ...half([...sorted].reverse())];
}

/** Everything a child can do, by page button, key, board or controller. */
export type Command = { do: 'answer' | 'press'; id: string } | { do: 'on' | 'back' | 'help' | 'again' };

export default function PlantPollinationViewer() {
  const rootRef = useRef<HTMLDivElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const worldRef = useRef<PollenScene | null>(null);
  const stateRef = useRef(RULES.create());
  const startedRef = useRef(false);
  const changedAt = useRef(0);
  /** The part of the page no panel covers, or null before the lesson starts. */
  const clearRef = useRef<Area | null>(null);
  const [clearArea, setClearArea] = useState<Area | null>(null);
  /** The buttons that move the camera of a flat screen. */
  const viewRef = useRef<{ zoom(by: number): void; home(): void } | null>(null);
  const movedRef = useRef(false);
  const [moved, setMoved] = useState(false);
  const [knows, setKnows] = useState(false);
  useEffect(() => { if (moved) setKnows(true); }, [moved]);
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
  /** Pixi's explanation plays by itself until the child stops it. A browser test turns the pages itself, unless it asks for this. */
  const pausedRef = useRef(false);
  const [paused, setPaused] = useState(false);
  const playsRef = useRef(!isAutomatedBrowser());
  const mutedRef = useRef(false);
  mutedRef.current = sound.muted;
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

  const dispatch = useCallback((action: LessonAction) => {
    const before = stateRef.current;
    const next = RULES.reduce(before, action);
    if (next === before) return;
    if (RULES.current(next) !== RULES.current(before) || next.beat !== before.beat || next.stage !== before.stage) changedAt.current = performance.now();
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

  const pause = useCallback((on: boolean) => {
    if (pausedRef.current === on) return;
    pausedRef.current = on;
    setPaused(on);
    if (on) { stopNarration(); talking.current = false; worldRef.current?.speak(false); } else repeat();
  }, [repeat]);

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
    // Going on or back by hand also ends a pause.
    if ((what.do === 'on' || what.do === 'back') && pausedRef.current) { pausedRef.current = false; setPaused(false); }
    if (what.do === 'answer' && what.id === 'pause') pause(!pausedRef.current);
    else if (what.do === 'answer') dispatch({ type: 'choose', option: what.id });
    else if (what.do === 'press') worldRef.current?.press(what.id);
    else if (what.do === 'on') dispatch({ type: 'next-beat' });
    else if (what.do === 'back') dispatch({ type: 'back' });
    else if (what.do === 'again') dispatch({ type: 'play-again' });
    else if (RULES.canShowMe(now)) {
      worldRef.current?.solve();
      dispatch({ type: 'show-me' });
    }
  }, [dispatch, pause]);

  useEffect(() => {
    (navigator as Navigator & { xr?: { isSessionSupported?: (mode: string) => Promise<boolean> } }).xr
      ?.isSessionSupported?.('immersive-vr').then(setVrSupported).catch(() => setVrSupported(false));
  }, []);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const renderer = new THREE.WebGLRenderer({ antialias: true});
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
    const view = createLessonCamera(camera, mount, { reducedMotion });
    const freeView = createFreeCamera(camera, view.base, { reducedMotion });
    viewRef.current = { zoom: by => freeView.zoom(by), home: () => freeView.home() };
    /** Fingers and buttons that are down now, and where. */
    const down = new Map<number, { x: number; y: number }>();
    let finger: number | null = null;
    let way: 'thing' | 'round' | 'slide' | null = null;
    const canvas = renderer.domElement;
    const aimAt = (event: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      hands.aim(((event.clientX - box.left) / box.width) * 2 - 1, -((event.clientY - box.top) / box.height) * 2 + 1);
    };
    const onDown = (event: PointerEvent) => {
      if (event.button > 2) return;
      down.set(event.pointerId, { x: event.clientX, y: event.clientY });
      canvas.setPointerCapture(event.pointerId);
      // A second finger zooms and slides, but never takes a thing out of the first one's hold.
      if (finger !== null) return;
      finger = event.pointerId;
      aimAt(event);
      way = event.button !== 0 || event.shiftKey ? 'slide' : hands.press() ? 'thing' : 'round';
    };
    const onMove = (event: PointerEvent) => {
      const was = down.get(event.pointerId);
      if (finger === null || event.pointerId === finger) aimAt(event);
      if (!was) return;
      const [x, y] = [event.clientX - was.x, event.clientY - was.y];
      const other = [...down].find(([id]) => id !== event.pointerId)?.[1];
      down.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (way === 'thing') return;
      if (other) {
        const [before, after] = [Math.hypot(was.x - other.x, was.y - other.y), Math.hypot(event.clientX - other.x, event.clientY - other.y)];
        if (before > 10 && after > 10) freeView.zoom(before / after);
        freeView.slide(x / 2, y / 2, mount.clientHeight);
      } else if (way === 'slide') freeView.slide(x, y, mount.clientHeight);
      else if (x || y) freeView.orbit(x * 0.0055, y * 0.0045);
    };
    const onUp = (event: PointerEvent) => {
      down.delete(event.pointerId);
      if (event.pointerId !== finger) return;
      if (way === 'thing') hands.release();
      // The finger that is left goes on turning the view.
      finger = down.keys().next().value ?? null;
      way = finger === null ? null : 'round';
    };
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      freeView.zoom(Math.exp(THREE.MathUtils.clamp(event.deltaY * (event.deltaMode === 1 ? 30 : 1), -240, 240) * 0.0014));
    };
    const noMenu = (event: Event) => event.preventDefault();
    const keys = new Set<string>();
    const WALKS: Readonly<Record<string, readonly [right: number, ahead: number]>> = { ArrowUp: [0, 1], KeyW: [0, 1], ArrowDown: [0, -1], KeyS: [0, -1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0] };
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || !startedRef.current || renderer.xr.isPresenting) return;
      if (event.target instanceof Element && event.target.closest('input, textarea, select, [role=dialog], [contenteditable]')) return;
      if (event.code in WALKS) { keys.add(event.code); event.preventDefault(); }
      else if (event.key === '+' || event.key === '=') freeView.zoom(0.8);
      else if (event.key === '-') freeView.zoom(1.25);
      else if (event.key === 'Home') freeView.home();
    };
    const offKey = (event: KeyboardEvent) => { keys.delete(event.code); };
    const noKeys = () => keys.clear();
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('contextmenu', noMenu);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', offKey);
    window.addEventListener('blur', noKeys);
    // ---------------------------------------------------------------- world
    const assets = createGlbAssetLoader(renderer);
    let disposed = false;
    void createPollenScene(scene, assets, {
      reducedMotion, hands, renderer,
      onReach: (step, goal) => dispatch({ type: 'reach', step, goal }),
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
      void world.refine(startingLook((navigator as { deviceMemory?: number }).deviceMemory, /Android|iPhone|iPad/.test(navigator.userAgent) && !/OculusBrowser/.test(navigator.userAgent)), camera);
    });

    // ---------------------------------------------------------------- every frame
    const clock = new THREE.Clock();
    const autoplay = createAutoplay();
    const hum = createBeeHum();
    // A hidden page draws no frames, so nothing else would stop the sound.
    const hush = () => { if (document.hidden) hum.set(false, false); };
    document.addEventListener('visibilitychange', hush);
    const eye = new THREE.Vector3();
    let shown: SpotId | null = null;
    let wasPresenting = false;
    let waiting = 0;
    let fade = 0;
    let sinceStats = 0;
    let lostFor = 0;
    /** The way the child faced when the boards were stood round them. */
    let boardsFrom = 0;
    /** How high the eyes were when the boards were stood, and for how long they have been elsewhere. */
    let eyeThen = 0;
    let otherHeight = 0;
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
    // ---------------------------------------------------------------- the camera of a flat screen
    /** The activity's own view, if it has one, and which one is on show. */
    let angle: Angle | null = null;
    let shownView = '';
    /** The part of a step in hand; it stays while the lesson works out what comes next. */
    let part = { step: '', id: '' };
    const partNow = () => {
      const step = RULES.current(stateRef.current)?.id ?? '';
      const id = doingRef.current?.id;
      if (part.step !== step) part = { step, id: '' };
      // While Pixi explains, each part of it has its own view.
      const explains = RULES.current(stateRef.current)?.kind === 'watch' ? String(stateRef.current.beat) : undefined;
      part.id = explains ?? id ?? part.id;
      return part;
    };
    const workNow = (id: SpotId) => angle?.work ?? focusOf(id, RULES.current(stateRef.current)?.id ?? '');
    const frameWork = (id: SpotId, jump: boolean) => {
      const { screen }: Spot = SPOTS[id];
      const work = workNow(id);
      view.setClear(clearRef.current ?? (startedRef.current ? frameFor(mount.clientWidth, mount.clientHeight, true).clear : null));
      view.frame({ step: `${id} ${RULES.current(stateRef.current)?.id ?? ''} ${angle?.id ?? ''}`, work, wide: angle?.wide ?? (work.length === 0 && mount.clientWidth < mount.clientHeight ? 74 : screen.wide), back: angle?.back ?? screen.back }, jump);
    };
    /** Goes to the view for what is to be done now. The camera flies there, unless nothing was on show yet. */
    const goTo = (id: SpotId, fly: boolean) => {
      const { step, id: doing } = partNow();
      const before = fly ? freeView.shot() : null;
      angle = angleOf(id, step, doing);
      shownView = `${id} ${step} ${angle?.id ?? ''}`;
      const [from, to] = angle ? [angle.from, angle.to] : [beside(id, SPOTS[id].screen.from), beside(id, SPOTS[id].screen.to)];
      view.stand(from, to);
      frameWork(id, true);
      const work = workNow(id);
      const middle = new THREE.Vector3(...to);
      if (work.length) middle.set(0, 0, 0).add(work.reduce((sum, place) => sum.add(new THREE.Vector3(...place)), new THREE.Vector3())).divideScalar(work.length);
      freeView.travel(before, middle);
      camera.rotation.copy(view.base);
      camera.updateMatrixWorld(true);
      worldRef.current?.host(angle ? new THREE.Vector3(angle.pixi[0], angle.pixi[1], -angle.pixi[2]).applyEuler(view.base).add(new THREE.Vector3(...from)) : null);
    };
    /** The part of the page Pixi takes up: left, top, right, bottom. `home` is where they would be without moving aside. */
    const pixiOnPage = (home = false) => {
      const { pixi, perch } = worldRef.current!;
      const [was, size] = [perch.position.clone(), perch.scale.x];
      if (home) { perch.position.set(0, 0, 0); perch.scale.setScalar(1); }
      pixi.updateWorldMatrix(true, true);
      const box = new THREE.Box3().setFromObject(pixi);
      if (home) { perch.position.copy(was); perch.scale.setScalar(size); pixi.updateWorldMatrix(true, true); }
      const { min, max } = box;
      const at = [0, 1, 2, 3, 4, 5, 6, 7].map(i => new THREE.Vector3(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z).project(camera));
      const [x, y] = [at.map(p => ((p.x + 1) / 2) * mount.clientWidth), at.map(p => ((1 - p.y) / 2) * mount.clientHeight)];
      return at.some(p => p.z > 1) ? null : [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)] as const;
    };
    const onPage = (place: THREE.Vector3) => { const on = place.project(camera); return [((on.x + 1) / 2) * mount.clientWidth, ((1 - on.y) / 2) * mount.clientHeight] as const; };
    /** Everything the child looks at, takes or brings something to now, in pixels on the page. */
    const placesNow = () => {
      const world = worldRef.current;
      const tools = world?.tools().map(({ grip, object }) => grip.clone().applyQuaternion(object.quaternion).add(object.position)) ?? [];
      const ring = world?.ringShown() ? world.ring() : null;
      return [...workNow(shown ?? 'opening').map(place => new THREE.Vector3(...place)), ...tools, ...(ring ? [new THREE.Vector3(...ring as [number, number, number])] : [])].map(onPage);
    };
    /** How far Pixi floats aside, in pixels, and how large they are; null when the work leaves no room for them. */
    let pixiShift: readonly [x: number, y: number, size: number] | null = [0, 0, 1];
    /** The nearest place where no card covers Pixi, and Pixi covers neither the work nor the arrow. */
    const pixiPlace = (full: readonly [number, number, number, number], clear: Area, size = 1): typeof pixiShift => {
      const [cx, cy] = [(full[0] + full[2]) / 2, (full[1] + full[3]) / 2];
      const [left, top, right, bottom] = [cx + (full[0] - cx) * size, cy + (full[1] - cy) * size, cx + (full[2] - cx) * size, cy + (full[3] - cy) * size];
      // Where there is no room for all of Pixi, a smaller one may still fit.
      const smaller = () => (size > 0.5 ? pixiPlace(full, clear, size - 0.2) : null);
      const high = mount.clientHeight;
      const [wide, tall, pad] = [right - left, bottom - top, high * 0.035];
      const taken = placesNow().map(([x, y]) => [x - pad, y - pad, x + pad, y + pad] as const);
      const tip = worldRef.current?.pointing();
      if (tip) { const [x, y] = onPage(tip.clone()); taken.push([x - high * 0.045, y - high * 0.24, x + high * 0.045, y + pad]); }
      const clearOf = (x: number, y: number) => !taken.some(([a, b, c, d]) => x < c && x + wide > a && y < d && y + tall > b);
      // The whole shape between the places counts, such as the middle of a flower whose edges are named.
      const shape = outline([...workNow(shown ?? 'opening'), ...(angle?.whole ?? [])].map(place => onPage(new THREE.Vector3(...place))));
      const outside = (x: number, y: number) => shape.length < 3 || shape.some(([ax, ay], i) => {
        const [bx, by] = shape[(i + 1) % shape.length]!;
        return [[x, y], [x + wide, y], [x, y + tall], [x + wide, y + tall]].every(([px, py]) => (bx - ax) * (py! - ay) - (by - ay) * (px! - ax) < 0);
      });
      const free = (x: number, y: number) => clearOf(x, y) && outside(x, y);
      const [x0, x1, y0, y1] = [clear.left + 8, clear.right - 8 - wide, clear.top + 4, clear.bottom - 4 - tall];
      if (x1 < x0 || y1 < y0) return smaller();
      const home = [THREE.MathUtils.clamp(left, x0, x1), THREE.MathUtils.clamp(top, y0, y1)] as const;
      if (free(...home)) return [home[0] - left, home[1] - top, size];
      // Where they are now is good enough, so that they do not wander about.
      if (pixiShift?.[2] === size) { const [x, y] = [left + pixiShift[0], top + pixiShift[1]]; if (x >= x0 && x <= x1 && y >= y0 && y <= y1 && free(x, y)) return pixiShift; }
      let best: typeof pixiShift = null;
      let nearest = Infinity;
      for (let i = 0; i <= 24; i += 1) for (let j = 0; j <= 12; j += 1) {
        const [x, y] = [x0 + ((x1 - x0) * i) / 24, y0 + ((y1 - y0) * j) / 12];
        const far = Math.hypot(x - left, y - top);
        if (far < nearest && free(x, y)) { nearest = far; best = [x - left, y - top, size]; }
      }
      return best ?? smaller();
    };
    /** Cards grow and shrink with their words, so Pixi floats aside just enough to stay in the part no card covers. */
    const keepPixiClear = (dt: number, presenting: boolean) => {
      const world = worldRef.current;
      camera.updateMatrixWorld(true);
      if (world) world.perch.visible = true;
      if (!world) return;
      // While the camera is on its way or the child moves it, Pixi is where they belong in the garden.
      const roaming = !presenting && (freeView.travelling || freeView.moved || freeView.busy);
      const { perch } = world;
      const clear = clearRef.current;
      const flat = !presenting && !roaming && clear !== null && startedRef.current;
      const now = flat ? pixiOnPage(true) : null;
      const aside = new THREE.Vector3();
      let size = 1;
      if (flat && !now) perch.visible = false;
      if (now && clear) {
        // While something is in the hand Pixi keeps still.
        if (!hands.held) pixiShift = pixiPlace(now, clear);
        if (!pixiShift) perch.visible = false;
        else {
          // The middle of Pixi where they belong: they grow smaller about it, and not about the garden's.
          const [was, before] = [perch.position.clone(), perch.scale.x];
          perch.position.set(0, 0, 0);
          perch.scale.setScalar(1);
          world.pixi.updateWorldMatrix(true, true);
          const middle = new THREE.Box3().setFromObject(world.pixi).getCenter(new THREE.Vector3());
          const depth = middle.clone().sub(camera.position).dot(camera.getWorldDirection(new THREE.Vector3()));
          const metres = (2 * depth * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / mount.clientHeight;
          const world3 = (x: number, y: number) => new THREE.Vector3(x, -y, 0).multiplyScalar(metres).applyQuaternion(camera.quaternion);
          const [x, y] = pixiShift;
          [, , size] = pixiShift;
          perch.scale.setScalar(size);
          aside.copy(middle).multiplyScalar(1 - size).add(world3(x, y));
          // Close to the camera Pixi looks a little larger from another side, so the place is tried and put right.
          for (let i = 0; i < 4 && aside.lengthSq() > 0; i += 1) {
            perch.position.copy(aside);
            const here = pixiOnPage();
            if (here) aside.add(world3((now[0] + now[2] - here[0] - here[2]) / 2 + x, (now[1] + now[3] - here[1] - here[3]) / 2 + y));
          }
          // Out from behind the leaves: nearer to the camera and as much smaller, which looks the same but for what was in front.
          if (x || y || size < 1) {
            const nearer = Math.min(1, 0.6 / depth);
            aside.sub(camera.position).multiplyScalar(nearer).add(camera.position);
            size *= nearer;
            perch.scale.setScalar(size);
            for (let i = 0; i < 3; i += 1) {
              perch.position.copy(aside);
              const here = pixiOnPage();
              if (here) aside.add(world3((now[0] + now[2] - here[0] - here[2]) / 2 + x, (now[1] + now[3] - here[1] - here[3]) / 2 + y).multiplyScalar(nearer));
            }
          }
          // Seen from another side Pixi may still reach over something: then the view is better without them.
          perch.position.copy(aside);
          const at = pixiOnPage();
          if (!at || at[0] < clear.left || at[2] > clear.right || at[1] < clear.top - 6 || at[3] > clear.bottom || placesNow().some(([px, py]) => px > at[0] && px < at[2] && py > at[1] && py < at[3])) perch.visible = hands.held !== null && perch.visible;
          perch.position.copy(was);
          perch.scale.setScalar(before);
        }
      }
      const share = reducedMotion || presenting ? 1 : 1 - Math.exp(-dt * 7);
      perch.position.lerp(aside, share);
      perch.scale.setScalar(THREE.MathUtils.lerp(perch.scale.x, size, share));
    };
    /** Where the work is high up, smaller children stand on a wooden step, so that everybody sees it from above. */
    const stepFor = (id: SpotId) => THREE.MathUtils.clamp((EYES[id] ?? 0) - camera.position.y, 0, 0.6);
    const raise = (id: SpotId) => {
      const { floor } = SPOTS[id];
      const high = stepFor(id);
      questVr.rig.position.y = floor[1] + high;
      questVr.rig.updateMatrixWorld(true);
      worldRef.current?.raise(floor, high);
    };
    const stand = (id: SpotId, presenting: boolean, fly: boolean) => {
      const spot = SPOTS[id];
      if (presenting) {
        worldRef.current?.host(null);
        // Eyes on a board say where the board is, not where the body faces: that is where the boards were stood from.
        const bodyFrom = stoodAt === null ? boardsFrom : SPOTS[stoodAt].facing;
        const onBoard = boards.headings().some(heading => apart(heading, headingNow()) < 30);
        front = roomFront(front !== null && onBoard ? -THREE.MathUtils.degToRad(bodyFrom) - questVr.rig.rotation.y : flatWay(camera), front);
        standAt(questVr.rig, camera, new THREE.Vector3(...spot.floor), spotYaw(spot), front);
        raise(id);
        keepNear(true);
        placeBoards(id, spot.facing);
        stoodAt = id;
      } else {
        worldRef.current?.raise(spot.floor, 0);
        goTo(id, fly); // VR leaves its own lens behind
      }
      worldRef.current?.arrive(camera.getWorldPosition(eye), !presenting);
    };
    const [slowScreen, slowHeadset] = [createSlowWatch(), createSlowWatch(1 / 62)];
    const tooSlow = (dt: number, inHeadset: boolean) => (inHeadset ? slowHeadset : slowScreen)(dt);
    renderer.setAnimationLoop(() => {
      const delta = Math.min(clock.getDelta(), 0.1);
      const presenting = renderer.xr.isPresenting;
      const world = worldRef.current;
      const spot = spotIdFor(stateRef.current, startedRef.current);

      if (!presenting && shown && !wasPresenting) freeView.lift();
      const facingBefore = questVr.rig.rotation.y;
      questVr.update();
      const turned = questVr.rig.rotation.y - facingBefore;
      if (turned) { questVr.rig.rotation.y = facingBefore; turnOnSpot(questVr.rig, camera, turned); keepNear(); }

      if (world && (shown !== spot || wasPresenting !== presenting)) {
        // The headset tells where the child is a few frames after VR starts; until then, wait behind the curtain.
        if (presenting && camera.position.y < 0.3 && waiting < 40) { waiting += 1; fade = FADE_SECONDS; }
        else {
          // On a flat screen the camera flies to the next stop. In a headset that makes people feel ill, so there it fades.
          const fly = shown !== null && !presenting && !wasPresenting && !reducedMotion;
          fade = shown === null || fly ? 0 : FADE_SECONDS;
          waiting = 0;
          shown = spot;
          wasPresenting = presenting;
          stand(spot, presenting, fly);
        }
      }
      fade = Math.max(0, fade - delta);
      curtain.visible = fade > 0;
      (curtain.material as THREE.MeshBasicMaterial).opacity = fade / FADE_SECONDS;
      if (!presenting && shown) {
        const { step, id } = partNow();
        // Never while something is in the hand.
        if (!hands.held && shownView !== `${shown} ${step} ${angleOf(shown, step, id)?.id ?? ''}`) goTo(shown, true);
        else frameWork(shown, false);
        view.update(delta);
        const [right, ahead] = [...keys].reduce(([x, z], key) => [x + WALKS[key]![0], z + WALKS[key]![1]], [0, 0]);
        if (right || ahead) freeView.walk(right, ahead, delta);
        freeView.update(delta);
        if (freeView.moved !== movedRef.current) { movedRef.current = freeView.moved; setMoved(freeView.moved); }
      }

      world?.update(delta, camera);
      hum.set(Boolean(world?.humming()) && !pausedRef.current && !document.hidden, talking.current);
      // The first minute, and the parts of each explanation, follow by themselves.
      const part = world && playsRef.current && startedRef.current && !pausedRef.current && !asking && !fade ? RULES.playing(stateRef.current) : null;
      if (autoplay.update(delta, part && { ...part, talking: talking.current, silent: mutedRef.current || isAutomatedBrowser() })) dispatch({ type: 'next-beat' });
      keepPixiClear(delta, presenting);
      hands.update(delta, presenting);
      boards.show(presenting && startedRef.current);
      if (presenting) {
        // Boards left behind when the child turns round come back into view.
        // A board being read is never lost, however far the child has leaned towards it.
        const gaze = camera.getWorldDirection(new THREE.Vector3());
        const { facing } = SPOTS[spot];
        const reading = boards.meshes.some(mesh => mesh.position.clone().sub(camera.getWorldPosition(new THREE.Vector3())).angleTo(gaze) < THREE.MathUtils.degToRad(25));
        // A child who sits down or stands up part way has the boards at their own height again.
        const wrongStep = Math.abs(stepFor(spot) - (questVr.rig.position.y - SPOTS[spot].floor[1])) > 0.12;
        otherHeight = (wrongStep || Math.abs(camera.getWorldPosition(eye).y - eyeThen) > 0.2) && !hands.held ? otherHeight + delta : 0;
        if (otherHeight > 0.8) { otherHeight = 0; if (EYES[spot]) fade = FADE_SECONDS; raise(spot); placeBoards(spot, boardsFrom); }
        lostFor = apart(boardsFrom, headingNow()) > 78 && !reading && !hands.held ? lostFor + delta : 0;
        // After a glance aside they go back beside the work, so that none is left standing over it.
        if (apart(boardsFrom, facing) > 1 && apart(facing, headingNow()) < 40 && !reading && !hands.held) placeBoards(spot, facing);
        if (lostFor > 0.9) { lostFor = 0; placeBoards(spot, headingNow()); }
        const layout = pollenView(stateRef.current, true, doingRef.current, pausedRef.current);
        boards.setContent(layout, asking, reducedMotion);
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
      // A device that cannot keep up gets a simpler look. A test must always see the same one.
      if (world && document.visibilityState === 'visible' && !navigator.webdriver && tooSlow(delta, presenting)) world.lighten();

      sinceStats += delta;
      if (sinceStats >= 0.25 && rootRef.current) {
        sinceStats = 0;
        publishRenderStats(rootRef.current, readRenderStats(renderer.info));
      }
    });
    if (navigator.webdriver) {
      // Lets a browser test reach for things as a child would. Never there for a real visitor.
      const pollenTest = {
        world: () => worldRef.current, steps: POLLEN_STEPS, hands, camera, rig: questVr.rig, state: () => stateRef.current, said: () => saidRef.current, info: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }),
        /** Starts at a stop, as if everything before it were done. */
        jump: (stage: PollenState['stage']) => {
          const before = POLLEN_STAGES.slice(0, POLLEN_STAGES.indexOf(stage));
          const steps = before.flatMap(id => POLLEN_STEPS[id]);
          const fresh = RULES.create();
          stateRef.current = {
            ...fresh, stage, performed: steps.map(({ id }) => id), evidence: steps.flatMap(({ evidence }) => evidence ?? []),
            progress: { ...fresh.progress, ...Object.fromEntries(before.map(id => [id, POLLEN_STEPS[id].length])) },
          };
          worldRef.current?.apply(stateRef.current, startedRef.current);
          setState(stateRef.current);
        },
        /** Shows any moment of the lesson, as the rules made it. */
        put: (next: PollenState) => { stateRef.current = next; changedAt.current = 0; worldRef.current?.apply(next, startedRef.current); setState(next); },
        /** Lets the explanation play by itself, as it does for a real visitor. */
        plays: (on: boolean) => { playsRef.current = on; },
        button: (id: string) => boards.buttonAt(id)?.toArray() ?? null, boards: () => boards.meshes.map(mesh => mesh.position.toArray()),
        /** Where the work is on the page, in pixels: everything the camera must keep clear, and everything that can be taken now. */
        work: () => placesNow(),
        pixi: () => (worldRef.current!.perch.visible ? pixiOnPage() : null),
        /** Where the arrow is on the page, or null when there is none. */
        arrow: () => {
          const on = worldRef.current?.pointing()?.project(camera);
          return on ? [((on.x + 1) / 2) * mount.clientWidth, ((1 - on.y) / 2) * mount.clientHeight] : null;
        },
        note: () => boards.note.position.toArray(), lead: () => boards.lead(), doing: () => doingRef.current,
        settled: () => !view.moving && !freeView.busy && fade === 0, freeView,
        tool: (id: string) => {
          const tool = worldRef.current?.tools().find(one => one.id === id);
          const at = tool && tool.grip.clone().applyQuaternion(tool.object.quaternion).add(tool.object.position);
          if (!at) return null;
          const on = at.clone().project(camera);
          return { at: at.toArray(), screen: [(on.x + 1) / 2, (1 - on.y) / 2] };
        },
      };
      // `lessonTest` is what the shared layout checks ask of every chapter: work, pixi and settled.
      Object.assign(window, { pollenTest, lessonTest: pollenTest });
    }

    const onStart = () => {
      setInVr(true);
      asking = null;
      front = null;
      stoodAt = null;
      told = '';
      view.release();
      freeView.forget();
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
      viewRef.current = null;
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('contextmenu', noMenu);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', offKey);
      window.removeEventListener('blur', noKeys);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      renderer.xr.removeEventListener('sessionstart', onStart);
      renderer.xr.removeEventListener('sessionend', onEnd);
      for (const release of listeners) release();
      hands.dispose();
      boards.dispose();
      hum.dispose();
      document.removeEventListener('visibilitychange', hush);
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

  const touch = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
  const step = RULES.current(state);
  const ended = RULES.complete(state);
  const onClearArea = useCallback((area: Area) => { clearRef.current = area; setClearArea(area); }, []);
  const [count, finished] = [POLLEN_STEPS[state.stage].length, state.progress[state.stage]];
  const snapshot: LessonSnapshot = {
    experienceId: 'plant-pollination',
    objective: OBJECTIVE,
    stageIndex: POLLEN_STAGES.indexOf(state.stage),
    stageCount: POLLEN_STAGES.length,
    stageId: state.stage,
    stageTitle: POLLEN_TITLES[state.stage],
    cue: state.settled ? `Step ${finished + 1} of ${count} done. Press Go on.` : finished < count ? `Step ${finished + 1} of ${count}` : 'All steps finished.',
    performedActionIds: [...state.performed],
    recordedEvidenceIds: [...state.evidence],
    stageComplete: ended,
    lessonComplete: ended,
  };

  return (
    <SimulationExperienceShell
      title={TITLE}
      classContext="Classes 8 and 9 Science · Plants"
      objective={OBJECTIVE}
      snapshot={snapshot}
      started={started}
      preferences={preferences}
      onPreferencesChange={setPreferences}
      onStartBrowser={begin}
      onEnterVr={vrSupported ? enterVR : undefined}
      onPrevious={() => command({ do: 'back' })}
      onNext={() => command({ do: 'on' })}
      evidence={evidenceWords(state.evidence)}
      completed={ended}
      glass={{
        layout: pollenView(state, false, doing, paused),
        onChoice: id => command(id === 'pause' ? { do: 'answer', id } : id === 'again' && !step ? { do: 'again' } : { do: step?.kind === 'choice' ? 'answer' : 'press', id }),
        onBack: () => command({ do: 'back' }), onNext: () => command({ do: 'on' }), onHelp: () => command({ do: 'help' }),
        onRepeat: repeat, sound: true, onRestart: () => dispatch({ type: 'restart' }), confirmRestart: 'Start again from Part 1?',
        onEnterVr: vrSupported && !inVr ? () => void enterVR() : undefined,
        alert: problem, onAlertRead: () => setProblem(undefined), onClearArea,
      }}
    >
      <div
        ref={rootRef}
        data-testid="pollen-lesson"
        data-ready={ready}
        data-stage={state.stage}
        data-step={step?.id ?? ''}
        data-reached={state.reached.join(' ')}
        data-settled={state.settled}
        data-tone={state.notice?.tone ?? ''}
        data-evidence={state.evidence.join(' ')}
        style={{ position: 'absolute', inset: 0 }}
      >
        <SimulationCanvasHost ref={mountRef} className="rainwater-world-mount" ariaLabel="A school kitchen garden with pumpkin vines, flowers and maize" busy={!ready} />
        {started && !inVr && clearArea && (
          <div className={styles.view} role="group" aria-label="Move the view" style={{ left: clearArea.left + 8, top: clearArea.bottom - 48, maxWidth: clearArea.right - clearArea.left - 16 }}>
            <button type="button" aria-label="Zoom in" onClick={() => viewRef.current?.zoom(0.75)}>+</button>
            <button type="button" aria-label="Zoom out" onClick={() => viewRef.current?.zoom(1.33)}>−</button>
            {moved && <button type="button" className={styles.back} onClick={() => viewRef.current?.home()}>Reset view</button>}
            {!knows && <span className={styles.tip}>{touch ? 'Drag to look. Pinch to zoom.' : 'Drag to look. Scroll to zoom. Arrow keys to walk.'}</span>}
          </div>
        )}
      </div>
    </SimulationExperienceShell>
  );
}
