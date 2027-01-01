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
import { createAutoplay } from '@/lib/lesson/autoplay';
import type { LessonAction } from '@/lib/lesson/lessonRules';
import { focusOf, keepOut, reachOf } from '@/lib/solar/solarFocus';
import { evidenceWords, PAUSE, RULES, SOLAR_STAGES, SOLAR_STEPS, SOLAR_TITLES, spotIdFor, type SolarState } from '@/lib/solar/solarLesson';
import { linesAfter, linesNow } from '@/lib/solar/solarNarration';
import { beside, SPOTS, spotYaw, type SpotId } from '@/lib/solar/solarSpace';
import { createSlowWatch, startingLook } from '@/lib/lesson/closeUps';
import { BOARDS_BESIDE, createSolarScene, type SolarScene } from '@/lib/solar/solarScene';
import { MODEL_NOTE, solarView, type Doing } from '@/lib/solar/solarView';
import { DESK } from '@/lib/solar/launch';
import type { Spot } from '@/lib/lightPlaces';
import { createLessonBoards, type Asking } from '@/lib/vr/lessonBoards';
import { flatWay, roomFront, standAt, turnOnSpot } from '@/lib/vr/standBeside';
import { createGlbAssetLoader } from '@/lib/world-builder/glbAssets';
import styles from './SolarSystemViewer.module.css';
import { publishRenderStats, readRenderStats } from '@/lib/world-builder/renderBudget';
import { playNarrationLines, prepareNarration, stopNarration, unlockNarration } from './narrationAudio';
import { createQuestVrControls } from './questVrControls';
import { useLessonAudioSettings } from './shared/LessonNarrationControls';

const TITLE = 'Solar System: Gravity’s Orchestra';
const OBJECTIVE = 'Visit the Sun and every planet, see how gravity holds them in orbit, and send Earth around the Sun yourself.';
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

export default function SolarSystemViewer() {
  const rootRef = useRef<HTMLDivElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const worldRef = useRef<SolarScene | null>(null);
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
  /** How often the child has flown on to another world after the end. */
  const visitsRef = useRef(0);
  const [visits, setVisits] = useState(0);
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
    // The next line is fetched while this one is said, so that every pause is the same.
    if (RULES.playing(stateRef.current)) prepareNarration(linesNow(RULES.reduce(stateRef.current, { type: 'next-beat' })));
  }, []);
  const repeat = useCallback(() => say(linesNow(stateRef.current)), [say]);

  const dispatch = useCallback((action: LessonAction) => {
    const before = stateRef.current;
    const next = RULES.reduce(before, action);
    if (next === before) return;
    if (RULES.current(next) !== RULES.current(before) || next.beat !== before.beat || next.stage !== before.stage) changedAt.current = performance.now();
    stateRef.current = next;
    if (!RULES.complete(next) && visitsRef.current) { visitsRef.current = 0; setVisits(0); }
    worldRef.current?.apply(next, startedRef.current, visitsRef.current);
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
    else if (what.do === 'answer' && what.id === 'fly') {
      changedAt.current = performance.now();
      visitsRef.current += 1;
      setVisits(visitsRef.current);
      worldRef.current?.apply(now, true, visitsRef.current);
    } else if (what.do === 'answer') dispatch({ type: 'choose', option: what.id });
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
    const camera = new THREE.PerspectiveCamera(56, mount.clientWidth / mount.clientHeight, 0.05, 6000);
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

    let shown: SpotId | null = null;
    // ---------------------------------------------------------------- mouse, finger and keys
    const view = createLessonCamera(camera, mount, { reducedMotion });
    const freeView = createFreeCamera(camera, view.base, {
      reducedMotion,
      limits: () => {
        const { near, far } = reachOf(shown ?? 'opening');
        return {
          room: { x: [-1900, 1900], y: [-500, 1500], z: [-1900, 2400] }, nearest: near, farthest: far, walk: near * 0.5, keepOut,
          // Up and over, never through the Sun.
          trip: metres => ({ high: metres * 0.2, seconds: THREE.MathUtils.clamp(1.4 + metres * 0.0022, 1.4, 3.2) }),
        };
      },
    });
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
    void createSolarScene(scene, assets, {
      reducedMotion, hands,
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
      world.apply(stateRef.current, startedRef.current, visitsRef.current);
      setReady(true);
      void world.refine(/OculusBrowser/.test(navigator.userAgent) ? { level: 1 } : startingLook((navigator as { deviceMemory?: number }).deviceMemory, /Android|iPhone|iPad/.test(navigator.userAgent)));
    });

    // ---------------------------------------------------------------- every frame
    const clock = new THREE.Clock();
    const autoplay = createAutoplay(PAUSE);
    const eye = new THREE.Vector3();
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
      const low = THREE.MathUtils.clamp((1.35 - (eye.y - SPOTS[spot].floor[1])) * 0.9, 0, 0.32);
      const place = BOARDS_BESIDE[spot];
      const note = place.note && { ...place.note, up: place.note.up + ((place.note.rise ?? 0) * low) / 0.32 };
      boards.place(eye, facing, { ...place, note, up: low - 0.08 });
      eyeThen = eye.y;
      // Pixi goes with the boards when the child turns round.
      worldRef.current?.turnHost(facing - SPOTS[spot].facing);
    };
    // ---------------------------------------------------------------- the camera of a flat screen
    const workNow = (id: SpotId) => focusOf(id);
    /** The part of the page no card covers, less the strip where the desk is. */
    const clearNow = (): Area | null => {
      const clear = clearRef.current;
      const box = clear && deskBox(clear);
      // Earth must not pass behind the pop-up either.
      if (!box) return clear;
      if (box.aside) return { ...clear, top: clear.top + 44, left: box.x + box.wide / 2 + 14, bottom: clear.bottom - 40 };
      return { ...clear, top: Math.min(clear.top + 64, box.top - 90), bottom: box.top - 6 };
    };
    /** Where the desk is on the page: in the middle, above the zoom buttons. On a wide and very short page it stands to the left, so that the Sun stays large. */
    const deskBox = (clear: Area) => {
      if (!worldRef.current?.deskShown()) return null;
      const [across, down] = [clear.right - clear.left, clear.bottom - clear.top];
      const aside = down < 480 && across > down * 1.8;
      const wide = aside ? Math.min(across * 0.4, 430) : Math.min(across * 0.94, 430, down * 0.95);
      const high = (wide * DESK.high) / DESK.wide;
      const bottom = clear.bottom - 58;
      if (aside) { const y = Math.max(clear.top + 52 + high / 2, (clear.top + bottom) / 2); return { aside, wide, high, x: clear.left + wide * 0.66, y, top: y - high * 0.8 }; }
      return { aside, wide, high, x: (clear.left + clear.right) / 2, y: bottom - high / 2, top: bottom - high * 1.3 };
    };
    const dockDesk = () => {
      const clear = clearRef.current;
      const box = clear && deskBox(clear);
      if (!box) { worldRef.current?.dock(null); return; }
      camera.updateMatrixWorld(true);
      const far = 1;
      const at = new THREE.Vector3((box.x / mount.clientWidth) * 2 - 1, 1 - (box.y / mount.clientHeight) * 2, 0.5).unproject(camera).sub(camera.position);
      at.multiplyScalar(far / at.dot(camera.getWorldDirection(new THREE.Vector3())));
      const metres = (2 * far * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / mount.clientHeight;
      worldRef.current!.dock({ position: at.add(camera.position), quaternion: camera.quaternion.clone(), scale: (box.wide * metres) / (DESK.wide * 2) });
    };
    const frameWork = (id: SpotId, jump: boolean) => {
      const { screen }: Spot = SPOTS[id];
      const work = workNow(id);
      view.setClear(clearNow() ?? (startedRef.current ? frameFor(mount.clientWidth, mount.clientHeight, true).clear : null));
      view.frame({ step: `${id} ${RULES.current(stateRef.current)?.id ?? ''}`, work, wide: work.length === 0 && mount.clientWidth < mount.clientHeight ? 74 : screen.wide, back: screen.back }, jump);
    };
    /** Goes to the view for what is to be done now. The camera flies there, unless nothing was on show yet. */
    const goTo = (id: SpotId, fly: boolean) => {
      const before = fly ? freeView.shot() : null;
      view.stand(beside(id, SPOTS[id].screen.from), beside(id, SPOTS[id].screen.to));
      frameWork(id, true);
      freeView.travel(before, new THREE.Vector3(...reachOf(id).about));
      camera.rotation.copy(view.base);
      camera.updateMatrixWorld(true);
    };
    /** Pixi's own shape, measured once. */
    const pixiShape = { wide: 0, high: 0, middle: new THREE.Vector3(), box: new THREE.Box3() };
    /** The part of the page Pixi takes up: left, top, right, bottom. */
    const pixiOnPage = () => {
      const { pixi } = worldRef.current!;
      pixi.updateWorldMatrix(true, true);
      const { min, max } = renderer.xr.isPresenting || !pixiShape.high ? new THREE.Box3().setFromObject(pixi) : pixiShape.box;
      const at = [0, 1, 2, 3, 4, 5, 6, 7].map(i => new THREE.Vector3(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z));
      if (pixiShape.high && !renderer.xr.isPresenting) for (const p of at) pixi.localToWorld(p);
      for (const p of at) p.project(camera);
      const [x, y] = [at.map(p => ((p.x + 1) / 2) * mount.clientWidth), at.map(p => ((1 - p.y) / 2) * mount.clientHeight)];
      return at.some(p => p.z > 1) ? null : [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)] as const;
    };
    const onPage = (place: THREE.Vector3) => { const on = place.project(camera); return [((on.x + 1) / 2) * mount.clientWidth, ((1 - on.y) / 2) * mount.clientHeight] as const; };
    /** Everything the child looks at, takes or brings something to now, in pixels on the page. */
    const placesNow = () => {
      const world = worldRef.current;
      const tools = world?.tools().map(({ grip, object }) => grip.clone().applyQuaternion(object.quaternion).add(object.position)) ?? [];
      const ring = world?.ringShown() ? world.ring() : null;
      return [...workNow(shown ?? 'opening').map(place => new THREE.Vector3(...place)), ...(world?.deskShown() ? world.deskCorners() : []), ...tools, ...(ring ? [new THREE.Vector3(...ring as [number, number, number])] : [])].map(onPage);
    };
    /**
     * Pixi belongs to the child's view and not to a place in space: they keep their corner of the page while the child looks round, zooms or flies on.
     * The corner is chosen once for each moment, where Pixi covers least, and Pixi glides there.
     */
    let corner: { readonly key: string; readonly x: number; readonly y: number; readonly high: number } | null = null;
    let pixiNow: { x: number; y: number; high: number } | null = null;
    const cornerFor = (clear: Area, key: string): NonNullable<typeof corner> => {
      const [across, down] = [clear.right - clear.left, clear.bottom - clear.top];
      const places = placesNow();
      const shape = outline(workNow(shown ?? 'opening').map(place => onPage(new THREE.Vector3(...place))));
      const inShape = (x: number, y: number) => shape.length > 2 && shape.every(([ax, ay], n) => { const [bx, by] = shape[(n + 1) % shape.length]!; return (bx - ax) * (y - ay) - (by - ay) * (x - ax) >= 0; });
      // The pop-up, the zoom buttons, the desk and the arrow over what is to be taken.
      const middle = (clear.left + clear.right) / 2;
      const taken: (readonly [number, number, number, number])[] = [[clear.left, clear.bottom - 54, clear.left + Math.min(330, across), clear.bottom]];
      if (RULES.current(stateRef.current)?.kind === 'do') taken.push([middle - 180, clear.top, middle + 180, clear.top + 66]);
      const desk = deskBox(clear);
      if (desk) taken.push([desk.x - desk.wide * 0.6, desk.y - desk.high / 2 - 46, desk.x + desk.wide * 0.55, desk.y + desk.high / 2]);
      const before = corner;
      let best = { key, x: clear.left, y: clear.bottom, high: 64 };
      let least = Infinity;
      for (const size of [1, 0.8, 0.6]) {
        const high = THREE.MathUtils.clamp(Math.min(across * 0.24, down * 0.25), 62, 150) * size;
        const wide = (high * pixiShape.wide) / pixiShape.high;
        for (let a = 0; a <= 16; a += 1) for (let b = 0; b <= 10; b += 1) {
          const [x, y] = [clear.left + 8 + ((across - 16 - wide) * a) / 16, clear.top + 6 + ((down - 12 - high) * b) / 10];
          let cost = (1 - size) * 8;
          for (const [l, t, r, d] of taken) cost += (Math.max(0, Math.min(x + wide, r) - Math.max(x, l)) * Math.max(0, Math.min(y + high, d) - Math.max(y, t)) * 40) / (wide * high);
          for (const [px, py] of places) if (px > x - 14 && px < x + wide + 14 && py > y - 14 && py < y + high + 14) cost += 20;
          for (let u = 0; u <= 4; u += 1) for (let v = 0; v <= 4; v += 1) if (inShape(x + (wide * u) / 4, y + (high * v) / 4)) cost += 2;
          // They stay where they were if that is still good; at first they stand low and near the words.
          const [nearX, nearY] = before ? [before.x - wide / 2, before.y - high / 2] : [clear.left + across * 0.06, clear.bottom - 60 - high];
          cost += (Math.hypot(x - nearX, y - nearY) / Math.hypot(across, down)) * 3;
          if (cost < least) { least = cost; best = { key, x: x + wide / 2, y: y + high / 2, high }; }
        }
      }
      return best;
    };
    const followPixi = (dt: number, presenting: boolean) => {
      const world = worldRef.current;
      if (!world) return;
      const { perch } = world;
      if (presenting) { perch.position.set(0, 0, 0); perch.quaternion.identity(); perch.scale.setScalar(1); pixiNow = null; return; }
      camera.updateMatrixWorld(true);
      if (!pixiShape.high) {
        perch.position.set(0, 0, 0); perch.quaternion.identity(); perch.scale.setScalar(1);
        world.pixi.rotation.set(0, 0, 0);
        perch.updateWorldMatrix(true, true);
        const box = new THREE.Box3().setFromObject(world.pixi).translate(world.pixi.getWorldPosition(new THREE.Vector3()).negate());
        const size = box.getSize(new THREE.Vector3());
        Object.assign(pixiShape, { wide: size.x, high: size.y, middle: box.getCenter(new THREE.Vector3()), box });
      }
      const clear = clearRef.current ?? { left: 0, top: 0, right: mount.clientWidth, bottom: mount.clientHeight };
      const now = stateRef.current;
      const key = [shown, now.stage, now.progress[now.stage], now.settled, startedRef.current, world.deskShown(), ...[clear.left, clear.top, clear.right, clear.bottom].map(Math.round)].join();
      // On the way, while the child looks round, and with something in the hand, Pixi keeps the corner they have.
      const still = !freeView.travelling && !freeView.moved && !freeView.busy && !hands.held;
      if (!corner || (corner.key !== key && still)) corner = cornerFor(clear, key);
      const x = THREE.MathUtils.clamp(corner.x, clear.left + corner.high * 0.5, Math.max(clear.left + corner.high * 0.5, clear.right - corner.high * 0.5));
      const y = THREE.MathUtils.clamp(corner.y, clear.top + corner.high * 0.5, Math.max(clear.top + corner.high * 0.5, clear.bottom - corner.high * 0.5));
      pixiNow ??= { x, y, high: corner.high };
      const share = reducedMotion ? 1 : 1 - Math.exp(-dt * 4.5);
      pixiNow.x += (x - pixiNow.x) * share;
      pixiNow.y += (y - pixiNow.y) * share;
      pixiNow.high += (corner.high - pixiNow.high) * share;
      // Close to the eye, so that no planet ever comes between.
      const far = 0.5;
      const metres = (2 * far * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / mount.clientHeight;
      const scale = (pixiNow.high * metres) / pixiShape.high;
      const at = new THREE.Vector3((pixiNow.x / mount.clientWidth) * 2 - 1, 1 - (pixiNow.y / mount.clientHeight) * 2, 0.5).unproject(camera).sub(camera.position);
      at.multiplyScalar(far / at.dot(camera.getWorldDirection(new THREE.Vector3())));
      perch.quaternion.copy(camera.quaternion);
      // Almost flat to the page: a wide lens would pull a deep shape out of form near the edge.
      perch.scale.set(scale, scale, scale * 0.2);
      perch.position.copy(at).add(camera.position).sub(pixiShape.middle.clone().multiply(perch.scale).applyQuaternion(camera.quaternion));
      perch.updateMatrixWorld(true);
    };
    const stand = (id: SpotId, presenting: boolean, fly: boolean) => {
      const spot = SPOTS[id];
      if (presenting) {
        // Eyes on a board say where the board is, not where the body faces: that is where the boards were stood from.
        const bodyFrom = stoodAt === null ? boardsFrom : SPOTS[stoodAt].facing;
        const onBoard = boards.headings().some(heading => apart(heading, headingNow()) < 30);
        front = roomFront(front !== null && onBoard ? -THREE.MathUtils.degToRad(bodyFrom) - questVr.rig.rotation.y : flatWay(camera), front);
        standAt(questVr.rig, camera, new THREE.Vector3(...spot.floor), spotYaw(spot), front);
        questVr.rig.position.y = spot.floor[1];
        questVr.rig.updateMatrixWorld(true);
        keepNear(true);
        placeBoards(id, spot.facing);
        stoodAt = id;
      } else {
        goTo(id, fly); // VR leaves its own lens behind
      }
      worldRef.current?.arrive(camera.getWorldPosition(eye), !presenting, fly);
    };
    const [slowScreen, slowHeadset] = [createSlowWatch(), createSlowWatch(1 / 62)];
    const tooSlow = (dt: number, inHeadset: boolean) => (inHeadset ? slowHeadset : slowScreen)(dt);
    renderer.setAnimationLoop(() => {
      const delta = Math.min(clock.getDelta(), 0.1);
      const presenting = renderer.xr.isPresenting;
      const world = worldRef.current;
      const spot = spotIdFor(stateRef.current, startedRef.current, visitsRef.current);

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
        frameWork(shown, false);
        view.update(delta);
        const [right, ahead] = [...keys].reduce(([x, z], key) => [x + WALKS[key]![0], z + WALKS[key]![1]], [0, 0]);
        if (right || ahead) freeView.walk(right, ahead, delta);
        freeView.update(delta);
        if (freeView.moved !== movedRef.current) { movedRef.current = freeView.moved; setMoved(freeView.moved); }
      }

      if (!presenting) dockDesk(); else world?.dock(null);
      followPixi(delta, presenting);
      world?.update(delta, camera, [mount.clientWidth, mount.clientHeight]);
      // The first minute, and the parts of each explanation, follow by themselves.
      const part = world && playsRef.current && startedRef.current && !pausedRef.current && !asking && !fade ? RULES.playing(stateRef.current) : null;
      if (autoplay.update(delta, part && { ...part, talking: talking.current, silent: mutedRef.current || isAutomatedBrowser() })) dispatch({ type: 'next-beat' });
      hands.update(delta, presenting);
      boards.show(presenting && startedRef.current);
      if (presenting) {
        // Boards left behind when the child turns round come back into view.
        // A board being read is never lost, however far the child has leaned towards it.
        const gaze = camera.getWorldDirection(new THREE.Vector3());
        const { facing } = SPOTS[spot];
        const reading = boards.meshes.some(mesh => mesh.position.clone().sub(camera.getWorldPosition(new THREE.Vector3())).angleTo(gaze) < THREE.MathUtils.degToRad(25));
        // A child who sits down or stands up part way has the boards at their own height again.
        otherHeight = Math.abs(camera.getWorldPosition(eye).y - eyeThen) > 0.2 && !hands.held ? otherHeight + delta : 0;
        if (otherHeight > 0.8) { otherHeight = 0; placeBoards(spot, boardsFrom); }
        lostFor = apart(boardsFrom, headingNow()) > 78 && !reading && !hands.held ? lostFor + delta : 0;
        // After a glance aside they go back beside the work, so that none is left standing over it.
        if (apart(boardsFrom, facing) > 1 && apart(facing, headingNow()) < 40 && !reading && !hands.held) placeBoards(spot, facing);
        if (lostFor > 0.9) { lostFor = 0; placeBoards(spot, headingNow()); }
        const layout = solarView(stateRef.current, true, doingRef.current, pausedRef.current, visitsRef.current);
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
      const solarTest = {
        world: () => worldRef.current, steps: SOLAR_STEPS, hands, camera, rig: questVr.rig, state: () => stateRef.current, said: () => saidRef.current, info: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }),
        /** Starts at a stop, as if everything before it were done. */
        jump: (stage: SolarState['stage']) => {
          const before = SOLAR_STAGES.slice(0, SOLAR_STAGES.indexOf(stage));
          const steps = before.flatMap(id => SOLAR_STEPS[id]);
          const fresh = RULES.create();
          stateRef.current = {
            ...fresh, stage, performed: steps.map(({ id }) => id), evidence: steps.flatMap(({ evidence }) => evidence ?? []),
            progress: { ...fresh.progress, ...Object.fromEntries(before.map(id => [id, SOLAR_STEPS[id].length])) },
          };
          worldRef.current?.apply(stateRef.current, startedRef.current);
          setState(stateRef.current);
        },
        /** Shows any moment of the lesson, as the rules made it. */
        put: (next: SolarState) => { stateRef.current = next; changedAt.current = 0; worldRef.current?.apply(next, startedRef.current); setState(next); },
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
      Object.assign(window, { solarTest, lessonTest: solarTest });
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
  const [count, finished] = [SOLAR_STEPS[state.stage].length, state.progress[state.stage]];
  const snapshot: LessonSnapshot = {
    experienceId: 'solar-system',
    objective: OBJECTIVE,
    stageIndex: SOLAR_STAGES.indexOf(state.stage),
    stageCount: SOLAR_STAGES.length,
    stageId: state.stage,
    stageTitle: SOLAR_TITLES[state.stage],
    cue: state.settled ? `Step ${finished + 1} of ${count} done. Press Go on.` : finished < count ? `Step ${finished + 1} of ${count}` : 'All steps finished.',
    performedActionIds: [...state.performed],
    recordedEvidenceIds: [...state.evidence],
    stageComplete: ended,
    lessonComplete: ended,
  };

  return (
    <SimulationExperienceShell
      title={TITLE}
      classContext="Classes 8 to 10 Science · Stars and the Solar System"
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
        layout: solarView(state, false, doing, paused, visits),
        onChoice: id => command(id === 'pause' ? { do: 'answer', id } : !step ? (id === 'again' ? { do: 'again' } : { do: 'answer', id }) : { do: step?.kind === 'choice' ? 'answer' : 'press', id }),
        onBack: () => command({ do: 'back' }), onNext: () => command({ do: 'on' }), onHelp: () => command({ do: 'help' }),
        onRepeat: repeat, sound: true, onRestart: () => dispatch({ type: 'restart' }), confirmRestart: 'Start again from Part 1?',
        onEnterVr: vrSupported && !inVr ? () => void enterVR() : undefined,
        alert: problem, onAlertRead: () => setProblem(undefined), onClearArea,
      }}
    >
      <div
        ref={rootRef}
        data-testid="solar-lesson"
        data-ready={ready}
        data-stage={state.stage}
        data-step={step?.id ?? ''}
        data-reached={state.reached.join(' ')}
        data-settled={state.settled}
        data-tone={state.notice?.tone ?? ''}
        data-evidence={state.evidence.join(' ')}
        style={{ position: 'absolute', inset: 0 }}
      >
        <SimulationCanvasHost ref={mountRef} className="rainwater-world-mount" ariaLabel="A giant model of the solar system, with a burning Sun and eight turning planets" busy={!ready} />
        {started && !inVr && clearArea && (
          <div className={styles.view} role="group" aria-label="Move the view" style={{ left: clearArea.left + 8, top: clearArea.bottom - 48, maxWidth: clearArea.right - clearArea.left - 16 }}>
            <button type="button" aria-label="Zoom in" onClick={() => viewRef.current?.zoom(0.75)}>+</button>
            <button type="button" aria-label="Zoom out" onClick={() => viewRef.current?.zoom(1.33)}>−</button>
            {moved && <button type="button" className={styles.back} onClick={() => viewRef.current?.home()}>Reset view</button>}
            {!knows && state.stage === 'intro' && <span className={styles.tip}>{touch ? 'Drag to look. Pinch to zoom.' : 'Drag to look around. Scroll to zoom in.'}</span>}
            {(knows || state.stage !== 'intro') && <span className={styles.tip}>{MODEL_NOTE}</span>}
          </div>
        )}
      </div>
    </SimulationExperienceShell>
  );
}
