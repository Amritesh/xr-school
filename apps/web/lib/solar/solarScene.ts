import * as THREE from 'three';
import type { Hands, Tool } from '../hands/handTools';
import type { LookLevel } from '../lesson/closeUps';
import type { Act } from '../light-stops/parts';
import type { Vec3 } from '../optics/rays';
import { createWorldTag, type WorldTag } from '../optics/worldTag';
import { createPixi, type PixiFace } from '../pixi/pixi';
import type { BoardPlace } from '../vr/lessonBoards';
import type { GlbAssetLoader } from '../world-builder/glbAssets';
import { createGuideArrow } from '../world-builder/guideArrow';
import { createArrows, createDesk, createFlight, COLOURS, type DeskPlace } from './launch';
import type { Push } from './orbitPhysics';
import { RULES, spotIdFor, type SolarState } from './solarLesson';
import { beside, PLANETS, SPACE, SPOTS, spotYaw, worldAt, type PlanetId, type SpotId, type WorldId } from './solarSpace';
import type { Doing } from './solarView';
import { createWorlds, FEATURES, onGlobe } from './worlds/worlds';

/** Standing eye height the places were made for. */
export const EYE_HEIGHT = 1.5;
/** Pixi beside the child's view: metres to the right, from eye level, and ahead. */
const PIXI_BESIDE: Record<SpotId, Vec3> = {
  opening: [0.62, -0.14, 1.5], all: [-0.72, 0.3, 1.5], sun: [0.68, -0.3, 1.45], mercury: [0.66, -0.3, 1.45], venus: [0.66, -0.3, 1.45], earth: [0.66, -0.3, 1.45], mars: [-0.66, -0.3, 1.45],
  jupiter: [0.66, -0.34, 1.45], saturn: [-0.7, 0.28, 1.5], uranus: [-0.68, -0.32, 1.45], neptune: [-0.66, -0.3, 1.45], orbit: [-0.74, 0.02, 1.5], spin: [-0.66, -0.3, 1.45],
};
const PLAIN: BoardPlace = { left: 55, right: 57, far: 1.25, note: { up: 27, far: 1.2 } };
/** Where the two lesson boards stand in a headset: outside everything the child looks at or handles at that place. */
export const BOARDS_BESIDE = Object.fromEntries(Object.keys(SPOTS).map(id => [id, id === 'orbit' ? { ...PLAIN, note: { up: 13, far: 1.2 } } : PLAIN])) as Record<SpotId, BoardPlace>;
/** Help is offered to a child who has been trying for this long. */
export const HELP_AFTER = 30;
/** Seconds that Mercury takes to go round while the whole system is on show; the others keep their true share of it. */
const LAP = 10;

interface Feature { readonly text: string; readonly way: THREE.Vector3; /** From there, in radii: up as the child sees it. */ readonly off?: number; readonly out?: number; /** Fixed in space and not on the turning globe. */ readonly still?: boolean }
/** What is going on at each world, and where. */
const FOUND: Readonly<Record<PlanetId, readonly Feature[]>> = {
  mercury: [{ text: 'Very hot', way: new THREE.Vector3(1, 0.15, 0), off: -0.1, still: true }, { text: 'Very cold', way: new THREE.Vector3(-1.5, -0.1, 0), still: true }],
  venus: [{ text: 'Thick clouds', way: onGlobe(4, 0), off: -0.3, still: true }],
  earth: [{ text: 'Storm', way: FEATURES.storm, off: 0.27 }],
  mars: [{ text: 'Dust tornado', way: FEATURES.devil, off: -0.12 }],
  jupiter: [{ text: 'Giant storm', way: FEATURES.spot, off: 0.27 }],
  saturn: [{ text: 'Ice and rock', way: new THREE.Vector3(0, 0, 1), out: 1.85, still: true }],
  uranus: [{ text: 'On its side', way: new THREE.Vector3(0, 1, 0), out: 1.36, off: 0.1, still: true }],
  neptune: [{ text: 'Dark storm', way: FEATURES.darkSpot, off: -0.27 }, { text: 'Fast winds', way: onGlobe(38, 0), still: true }],
};
/** What each world turns towards the child when they arrive, and by how many degrees it comes later. */
const SHOWN: Readonly<Partial<Record<SpotId, readonly [way: THREE.Vector3, past: number]>>> = {
  earth: [FEATURES.storm, 14], mars: [FEATURES.devil, 16], jupiter: [FEATURES.spot, 24], neptune: [FEATURES.darkSpot, 20], spin: [FEATURES.india, 46],
};

export interface SolarSceneOptions {
  readonly reducedMotion: boolean;
  readonly hands: Hands;
  /** Off in the unit tests, which have no graphics card. */
  readonly pictures?: boolean;
  readonly onDiagnostic?: (message: string) => void;
  onReach(step: string, goal: string): void;
  onHint(hint: string | null): void;
  onNeedHelp(): void;
  /** What the child is to do this very moment, for the short pop-up. */
  onDoing(doing: Doing | null): void;
}

export async function createSolarScene(scene: THREE.Scene, assets: GlbAssetLoader, { reducedMotion, hands, pictures = true, onDiagnostic, onReach, onHint, onNeedHelp, onDoing }: SolarSceneOptions) {
  const root = new THREE.Group();
  root.name = 'solar-system';
  scene.add(root);
  const worlds = createWorlds(root, { pictures });
  // The worlds make their own light from the Sun. These two are for the desk and the guide.
  const [fill, key] = [new THREE.HemisphereLight(0xf2f0ff, 0x8f7fd0, 2.1), new THREE.DirectionalLight(0xfff0d8, 1.9)];
  key.position.set(-2, 5, 6);
  const perch = new THREE.Group();
  const seat = new THREE.Object3D();
  root.add(fill, key, perch, seat);
  const pixi = await createPixi(perch, assets, { reducedMotion, onDiagnostic });

  // ---------------------------------------------------------------- the glass deck of a headset
  const deck = new THREE.Group();
  deck.name = 'deck';
  deck.add(
    new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.2, 0.05, 56).translate(0, -0.026, 0), new THREE.MeshLambertMaterial({ color: 0x3b2a86 })),
    new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.018, 10, 72).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffc300 })),
    new THREE.Mesh(new THREE.RingGeometry(0.34, 0.36, 48).rotateX(-Math.PI / 2).translate(0, 0.003, 0), new THREE.MeshBasicMaterial({ color: 0x8f7bff })),
  );
  deck.traverse(node => { node.raycast = () => undefined; });
  deck.visible = false;
  root.add(deck);

  // ---------------------------------------------------------------- Earth's flight and the desk
  const flight = createFlight();
  const [pulls, speed] = [createArrows(COLOURS.pull, PLANETS.length), createArrows(COLOURS.speed, 1)];
  root.add(flight.object, pulls.object, speed.object);
  const desk = createDesk(hands, {
    onTaken() { flight.wait(); onHint(null); },
    onPress() { if (stepId() === 'off') turnOff(); },
  });
  root.add(desk.object);
  const arrow = createGuideArrow({ reducedMotion, size: 0.6, lift: 0.01 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.085, 8, 44), new THREE.MeshBasicMaterial({ color: 0xffc300, depthTest: false, transparent: true }));
  ring.renderOrder = 60;
  const target = new THREE.Mesh(new THREE.TorusGeometry(1, 0.085, 8, 44), new THREE.MeshBasicMaterial({ color: 0xffc300, depthTest: false, transparent: true }));
  target.renderOrder = 61;
  const mark = new THREE.Object3D();
  for (const one of [ring, target]) { one.raycast = () => undefined; one.visible = false; }
  root.add(arrow.object, ring, target, mark);

  // ---------------------------------------------------------------- names in the sky
  const tags = new Map<string, WorldTag>();
  const wanted = new Set<string>();
  const label = (text: string, place: THREE.Vector3, size = 0.046, colour = '#FFFFFF') => {
    let tag = tags.get(text);
    if (!tag) { tag = createWorldTag(colour); tag.setText(text); tags.set(text, tag); root.add(tag.object); }
    wanted.add(text);
    tag.object.visible = true;
    tag.object.position.copy(place);
    tag.face(eye, size);
  };

  let state: SolarState | null = null;
  let [started, visits] = [false, 0];
  let spot: SpotId = 'opening';
  let entered = '';
  let time = 0;
  let trying = 0;
  let told: Doing | null = null;
  let screen = true;
  let usable: readonly Tool[] = [];
  let holding = false;
  let docked: DeskPlace | null = null;
  /** The push that is on its way, until it is known what came of it. */
  let sent: Push | null = null;
  let offFor = -1;
  let seated = '';
  const eye = new THREE.Vector3(0, 300, 720);
  const [aside, upward, scratch, way] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const stepId = () => (state && started ? RULES.current(state)?.id ?? '' : '');
  const modeOf = (id: SpotId) => (id === 'orbit' ? 'orbit' as const : worldAt(id) ? 'visit' as const : 'system' as const);

  /** How far the child has turned away from the work in a headset, in degrees. */
  let turnedBy = 0;
  function seatPixi() {
    // On a flat screen the page carries Pixi along with the view.
    const next = screen ? 'screen' : `${spot},${Math.round(turnedBy)}`;
    if (next === seated) return;
    seated = next;
    const [right, up, ahead] = PIXI_BESIDE[spot];
    const turn = (turnedBy * Math.PI) / 180;
    if (screen) seat.position.set(0, 0, 0);
    else seat.position.set(...beside(spot, [right * Math.cos(turn) + ahead * Math.sin(turn), EYE_HEIGHT + up, ahead * Math.cos(turn) - right * Math.sin(turn)]));
    const [was, size, way0] = [perch.position.clone(), perch.scale.clone(), perch.quaternion.clone()];
    perch.quaternion.identity();
    perch.position.set(0, 0, 0);
    perch.scale.setScalar(1);
    pixi.placeAt(seat);
    perch.position.copy(was);
    perch.scale.copy(size);
    perch.quaternion.copy(way0);
  }
  function turnOff() {
    if (offFor >= 0) return;
    flight.keepRound();
    flight.gravityOff();
    desk.setOff(true);
    offFor = 0;
  }
  function send(push: Push) {
    flight.send(push);
    sent = push;
  }
  /** Sets Earth out for a new step or a new part of one. */
  function enter(id: string, beat: number) {
    trying = 0;
    sent = null;
    offFor = -1;
    desk.setOff(false);
    onHint(null);
    if (spot !== 'orbit') { flight.clean(); flight.wait(); return; }
    if (id === 'paths') {
      if (beat === 0) { flight.clean(); flight.send('still', true); }
      else if (beat === 1) { flight.clean(); flight.send('straight', true); }
      else if (beat === 2) { flight.clean(); flight.send('medium'); }
      else flight.keepRound();
    } else if (id === 'plan' || id === 'send') { flight.clean(); flight.wait(); }
    else if (id === 'pull') { flight.clean(); flight.wait(); }
    else { if (id === 'off') flight.clean(); flight.keepRound(); }
  }
  function report(goal: string) {
    trying = 0;
    hands.cheer();
    onReach(stepId(), goal);
  }

  return {
    root, worlds,
    apply(next: SolarState, begun: boolean, flown = 0) {
      const back = state !== null && next.progress[next.stage] < state.progress[next.stage];
      state = next;
      started = begun;
      visits = flown;
      spot = spotIdFor(next, begun, visits);
      seatPixi();
      const step = RULES.current(next);
      const face: PixiFace = next.notice?.tone === 'error' ? 'careful' : next.notice?.tone === 'success' || !begun || !step ? 'happy' : 'curious';
      pixi.setFace(face);
      const now = `${begun},${next.stage},${step?.id ?? ''},${step?.kind === 'watch' ? next.beat : 0},${visits}`;
      if (back || now !== entered) { entered = now; enter(step?.id ?? '', next.beat); }
    },
    /** The child stands at a new place, or is on the way there. */
    arrive(at: THREE.Vector3, isScreen: boolean, flying = false) {
      eye.copy(at);
      screen = isScreen;
      deck.visible = !isScreen;
      deck.position.set(...SPOTS[spot].floor as [number, number, number]);
      deck.rotation.y = spotYaw(SPOTS[spot]);
      turnedBy = 0;
      seatPixi();
      if (!flying) worlds.settle(modeOf(spot));
      const shown = SHOWN[spot];
      const world = worldAt(spot);
      if (shown && world && world !== 'sun') worlds.face(world, shown[0], new THREE.Vector3(...beside(spot, [0, EYE_HEIGHT, 0])), reducedMotion ? 0 : shown[1]);
    },
    pixi: pixi.root, perch,
    /** Pixi stays beside a child who turns round in a headset. */
    turnHost(degrees: number) { turnedBy = screen ? 0 : degrees; seatPixi(); },
    /** How fine the worlds are drawn. */
    async refine({ level }: { level: LookLevel }) { worlds.setFine(level); await worlds.ready; return true; },
    lighten: () => worlds.setFine(Math.max(0, worlds.fine - 1) as LookLevel),
    look: () => worlds.fine,
    setLook: (level: LookLevel) => worlds.setFine(level),
    /** The desk stays in the same corner of a flat screen; null in a headset, where it stands on the deck. */
    dock(place: DeskPlace | null) { docked = place; },
    deskShown: () => desk.object.visible, deskCorners: () => desk.corners(),
    speak: (on: boolean) => pixi.setSpeaking(on),
    press(button: string) {
      if (!state || !started || state.settled) return;
      const id = stepId();
      if (id === 'send' && (button === 'slow' || button === 'medium' || button === 'fast')) { onHint(null); flight.wait(); sent = null; desk.press(button); }
      if (id === 'off' && button === 'switch') turnOff();
    },
    solve() {
      if (stepId() === 'send') { flight.clean(); flight.send('medium'); sent = null; }
      if (stepId() === 'off') turnOff();
    },
    tools: () => usable,
    ring: () => target.position.toArray(),
    ringShown: () => target.visible,
    /** The place the arrow points at, or null when it is hidden. */
    pointing: () => { const { visible, position } = arrow.state(); return visible ? position : null; },
    /** What Earth is doing, for the tests. */
    earth: () => ({ at: flight.place.toArray(), sending: flight.sending, end: flight.flight?.end ?? null, gravity: flight.flight?.gravity ?? true }),
    update(dt: number, camera: THREE.Camera, page: readonly [wide: number, high: number] = [1280, 720]) {
      time += dt;
      camera.getWorldPosition(eye);
      const towards = camera.getWorldQuaternion(new THREE.Quaternion());
      aside.set(1, 0, 0).applyQuaternion(towards);
      upward.set(0, 1, 0).applyQuaternion(towards);
      // The guide and the desk are lit the same from wherever the child looks.
      key.position.set(-2, 5, 6);
      if (screen) key.position.applyQuaternion(towards);
      // On a flat screen Pixi looks straight out of the page.
      pixi.update(dt, screen ? perch.localToWorld(pixi.root.position.clone().setZ(pixi.root.position.z + 1)) : eye);
      wanted.clear();
      const step = state && started ? RULES.current(state) : null;
      const id = step?.id ?? '';
      const beat = state?.beat ?? 0;
      const mode = modeOf(spot);
      const world: WorldId | null = worldAt(spot);

      // ---------------------------------------------------------------- Earth, sent by the child or by the lesson
      const working = id === 'plan' || id === 'send' || id === 'off';
      desk.object.visible = working;
      const floor = SPOTS[spot].floor;
      if (working) {
        if (docked) desk.place(docked, 0);
        else {
          const up = THREE.MathUtils.clamp(eye.y - floor[1] - 0.42, 0.6, 1.15);
          const place = new THREE.Vector3(...beside(spot, [0, up, 0.46]));
          desk.place({ position: place, quaternion: new THREE.Quaternion().setFromEuler(new THREE.Euler(THREE.MathUtils.degToRad(-48), spotYaw(SPOTS[spot]), 0, 'YXZ')), scale: 1 }, 0);
        }
      }
      const news = mode === 'orbit' ? flight.update(dt) : null;
      if (mode === 'orbit') worlds.put('earth', flight.place); else worlds.put('earth', null);
      const held = hands.held?.id === 'handle';
      if (id === 'send' && state && !state.settled) {
        const choice = desk.choice;
        const pressed = desk.update(dt);
        if (pressed) send(pressed);
        else if (holding && !held) { if (choice) send(choice); else onHint('more'); }
        if (sent && ((sent === 'slow' && news === 'in') || (sent === 'fast' && news === 'away') || (sent === 'medium' && news === 'round'))) { const goal = sent; sent = null; if (!state.reached.includes(goal)) report(goal); }
      } else desk.update(dt);
      holding = held;
      if (offFor >= 0) {
        const before = offFor;
        offFor += dt;
        if (before < 1.3 && offFor >= 1.3 && id === 'off' && state && !state.settled) report('straight');
        // Earth never comes back by itself: it is set out again, with the switch on.
        if (news === 'reset') { offFor = -1; desk.setOff(false); flight.clean(); flight.keepRound(); }
      } else if (news === 'reset' && id !== 'send' && id !== 'plan' && id !== 'paths') flight.keepRound();

      // ---------------------------------------------------------------- the worlds
      const showing = !started || ['hello', 'family', 'today', 'pull', 'remember', ''].includes(id);
      worlds.update(dt, {
        eye, page, lens: 1 / Math.tan(THREE.MathUtils.degToRad(((camera as THREE.PerspectiveCamera).fov || 90) / 2)) / 2, mode, at: world,
        ring: id === 'round' || id === 'remember' || id.startsWith('quiz') || (id === 'paths' && beat === 3), lap: mode === 'system' && showing && !reducedMotion ? LAP : 0,
        turning: spot === 'spin' && !reducedMotion ? 6 : 1, calm: reducedMotion,
      });
      worlds.showAxles(spot === 'spin');
      const named = (planet: PlanetId, size?: number) => label(SPACE[planet].name, scratch.copy(worlds.middleOf(planet)).addScaledVector(upward, worlds.sizeNow(planet) * 1.16).addScaledVector(upward, eye.distanceTo(scratch) * 0.022), size);
      if (mode === 'system' && started) for (const planet of PLANETS) named(planet, 0.034);
      if (world === 'sun') label('Sun', scratch.set(0, 0, 0).addScaledVector(upward, 104));
      else if (world) {
        named(world);
        const middle = worlds.middleOf(world);
        const size = worlds.sizeNow(world);
        const sunward = middle.clone().negate().normalize();
        const close = eye.distanceTo(middle) < size * 9;
        const list = spot === 'spin' ? [{ text: 'India', way: FEATURES.india, off: 0.07 }] : FOUND[world];
        if (close) for (const { text, way: on, off = 0, out = 1.02, still } of list) {
          if (world === 'mercury') {
            // Near the edges of the face, on the day side and on the night side.
            scratch.copy(middle).addScaledVector(aside, size * (Math.sign(sunward.dot(aside)) * on.x) * 0.55).addScaledVector(upward, size * (on.y - 0.2));
          } else if (world === 'saturn') scratch.copy(middle).addScaledVector(aside, size * 1.5).addScaledVector(upward, size * -0.62);
          else if (still && world !== 'uranus') scratch.copy(middle).addScaledVector(upward, size * (on.y + off)).addScaledVector(way.copy(eye).sub(middle).normalize(), size);
          else {
            scratch.copy(worlds.spotOn(world, on, out));
            if (!still && way.copy(scratch).sub(middle).normalize().dot(aside.clone().cross(upward)) < 0.2) continue;
            scratch.addScaledVector(upward, size * off);
          }
          label(text, scratch, 0.038, '#FFE27A');
        }
        if (spot === 'earth' && close) label('Moon', scratch.copy(worlds.moonAt()).addScaledVector(upward, size * 0.42), 0.032, '#FFE27A');
      }
      // ---------------------------------------------------------------- pull and speed
      const moving = mode === 'orbit' && flight.flight !== null && !flight.flight.end;
      const pull = flight.flight?.gravity !== false && !flight.flight?.end;
      const arrows = id === 'pull' || (id === 'remember' && beat < 2) || (mode === 'orbit' && (working || id === 'paths' || id.startsWith('quiz')) && pull);
      pulls.set(!arrows ? [] : (mode === 'orbit' ? ['earth'] as const : PLANETS).map(planet => {
        const from = mode === 'orbit' ? flight.place.clone() : worlds.middleOf(planet);
        const inward = from.clone().negate().normalize();
        const [size, gap] = [worlds.sizeNow(planet), from.length()];
        const long = Math.max(8, Math.min(mode === 'orbit' ? 105 : 130, gap - size * 1.2 - 96));
        return { from: from.addScaledVector(inward, size * 1.12), way: inward, long, thick: mode === 'orbit' ? 9 : 13 };
      }));
      const fast = held || desk.busy ? 0.4 + desk.pull * 1.2 : flight.motion(way);
      if (held || desk.busy) way.set(0, 0, -1);
      const pushing = mode === 'orbit' && (held || desk.busy || (moving && fast > 0.05)) && id !== 'round' && id !== 'remember';
      speed.set(pushing ? [{ from: flight.place.clone().addScaledVector(way, worlds.sizeNow('earth') * 1.1), way: way.clone(), long: Math.min(190, 110 * fast), thick: 12 }] : []);
      if (mode === 'orbit') {
        if (pulls.object.visible) label('Gravity', scratch.copy(flight.place).multiplyScalar(0.68).addScaledVector(upward, 34), 0.036, '#FF9CCB');
        if (flight.flight?.end !== 'in') label('Earth', scratch.copy(flight.place).addScaledVector(upward, 52), 0.036);
        if (id === 'paths' && beat === 3) label('Orbit', scratch.set(-SPACE.earth.far, 0, 0).addScaledVector(upward, 26), 0.042, '#FFE27A');
      }
      for (const [text, tag] of tags) if (!wanted.has(text)) tag.object.visible = false;

      // ---------------------------------------------------------------- what to do this moment
      ring.visible = target.visible = false;
      usable = step?.kind !== 'do' || state!.settled ? [] : desk.tools(id === 'send' ? 'handle' : 'switch');
      hands.setTools(usable);
      let act: Act | null = null;
      let about = '';
      if (step?.kind === 'do' && !state!.settled) {
        if (id === 'send') {
          const next = (['slow', 'fast', 'medium'] as const).find(goal => !state!.reached.includes(goal)) ?? 'medium';
          about = sent ?? next;
          act = held || desk.busy ? 'bring' : sent ? 'aim' : 'take';
          if (act === 'bring' && held) {
            target.visible = true;
            target.position.copy(desk.stop(next));
            target.scale.setScalar(0.036 * desk.object.scale.x * (reducedMotion ? 1 : 1 + 0.05 * Math.sin(time * 4)));
            target.quaternion.copy(towards);
          }
        } else { about = 'switch'; act = offFor >= 0 ? 'aim' : 'take'; }
      }
      const thing = id === 'send' ? desk.knob : desk.switch;
      if (!act) { if (told) onDoing(told = null); }
      else {
        scratch.copy(thing.position).applyMatrix4(camera.matrixWorldInverse);
        const turned = screen ? 0 : THREE.MathUtils.radToDeg(Math.atan2(scratch.x, -scratch.z));
        const side = act !== 'aim' && Math.abs(turned) > (told?.side ? 28 : 42) ? (turned < 0 ? 'left' as const : 'right' as const) : undefined;
        if (told?.step !== id || told.id !== about || told.act !== act || told.side !== side) onDoing(told = { step: id, id: about, act, side });
      }
      const scale = desk.object.scale.x;
      if (act === 'take' || act === 'bring') {
        const over = act === 'bring' ? null : usable[0];
        mark.position.copy(act === 'bring' && held ? target.position : thing.position).addScaledVector(upward, 0.04 * scale);
        arrow.point(held && act === 'bring' && desk.choice === about ? null : mark);
        if (over) { ring.visible = true; ring.position.copy(thing.position); ring.scale.setScalar(over.mark!); ring.quaternion.copy(towards); }
      } else arrow.point(null);
      arrow.update(dt);
      arrow.object.scale.setScalar(0.52 * scale);
      arrow.object.quaternion.copy(screen ? towards : arrow.object.quaternion.identity());
      if (act === 'take') { const before = trying; trying += dt; if (trying >= HELP_AFTER && before < HELP_AFTER) onNeedHelp(); }
    },
    dispose() {
      arrow.dispose();
      pixi.dispose();
      desk.dispose();
      flight.dispose();
      pulls.dispose();
      speed.dispose();
      for (const tag of tags.values()) tag.dispose();
      worlds.dispose();
      for (const thing of [ring, target, ...deck.children as THREE.Mesh[]]) { thing.geometry.dispose(); (thing.material as THREE.Material).dispose(); }
      root.removeFromParent();
    },
  };
}
export type SolarScene = Awaited<ReturnType<typeof createSolarScene>>;
