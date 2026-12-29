import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Hands, Tool } from './hands/handTools';
import { currentStep, isDone, LIGHT_STEPS, stepDone, type LightState } from './lightLesson';
import {
  beside, BUS_FRONT, DISH_CENTRE, FLAG, GROUND, LEAF_TIP, PIXI_EYE, PIXI_LOW, ROAD_MIRROR, SCOOTER_MIRROR, SHAFT, SUN,
  type SpotId,
} from './lightPlaces';
import { createAmbulanceStop } from './light-stops/ambulance';
import { createBendStop } from './light-stops/bend';
import { createCookerStop } from './light-stops/cooker';
import { createDewdropStop, FAR_PIXI } from './light-stops/dewdrop';
import { createFlowerStop } from './light-stops/flower';
import { createLakeStop } from './light-stops/lake';
import { pixiIsLow } from './light-stops/lakeView';
import { createMissionStop } from './light-stops/mission';
import { actOf, type Live, type LightStop, type View } from './light-stops/parts';
import { createRainbowStop } from './light-stops/rainbow';
import { createLakeReflection, createSurroundings, createWaterMaterial } from './optics/mirrorEffects';
import { createRainbowRing } from './optics/rainbowRing';
import type { Doing } from './lightView';
import type { Vec3 } from './optics/rays';
import { createPixi, type PixiFace } from './pixi/pixi';
import { disposeObjectTree, type GlbAssetLoader } from './world-builder/glbAssets';
import type { BoardPlace } from './vr/lessonBoards';
import { createGuideArrow } from './world-builder/guideArrow';

export const WORLD_URL = '/models/light-and-mirrors/light-world.glb';
/** Standing eye height the pictures were made for. */
export const EYE_HEIGHT = 1.5;

/** Simple shapes that stand in when the model does not load, so every stop can still be played. */
function plainWorld(): THREE.Group {
  const group = new THREE.Group();
  const block = (name: string, size: Vec3, at: Vec3, colour: number) => {
    const geometry = new THREE.BoxGeometry(...size).translate(...at);
    const tint = new THREE.Color(colour);
    const count = geometry.getAttribute('position').count;
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: count }, () => tint.toArray()).flat(), 3));
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
    mesh.name = name;
    group.add(mesh);
  };
  block('World_Near', [160, 0.4, 40], [0, GROUND - 0.2, 14], 0x5fa83a);
  block('World_Far', [240, 14, 20], [0, 6, -115], 0x3e8f3a);
  block('LakeProps', [0.6, 3, 0.1], [FLAG[0], 1.5, FLAG[2]], 0xd8263a);
  block('Bus', [6, 3, 2.3], [BUS_FRONT[0] + 3.4, GROUND + 1.6, BUS_FRONT[2]], 0xf07a1c);
  block('Ambulance', [2, 2, 5], [13.7, GROUND + 1.2, 26.6], 0xf4f4f4);
  return group;
}

function skyDome(): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(620, 24, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { dusk: { value: 0 } },
      vertexShader: 'varying vec3 vAt; void main() { vAt = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      // The same above and below the horizon, so the lake reflects the sky without a second dome.
      fragmentShader: `
        varying vec3 vAt; uniform float dusk;
        void main() {
          float h = abs(normalize(vAt).y);
          vec3 low = vec3(0.521, 0.791, 0.930), mid = vec3(0.072, 0.347, 0.745), high = vec3(0.007, 0.100, 0.479);
          low = mix(low, vec3(0.86, 0.27, 0.10), dusk); mid = mix(mid, vec3(0.20, 0.07, 0.24), dusk); high = mix(high, vec3(0.012, 0.012, 0.075), dusk);
          gl_FragColor = vec4(h < 0.22 ? mix(low, mid, h / 0.22) : mix(mid, high, min(1.0, (h - 0.22) / 0.53)), 1.0);
          #include <colorspace_fragment>
        }`,
    }),
  );
  mesh.name = 'sky';
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return mesh;
}

/** Which place the child stands at. The opening view shows before the lesson starts. */
export function spotIdFor(state: LightState, started: boolean): SpotId {
  if (!started) return 'opening';
  if (state.stage === 'ambulance') return stepDone(state, 'touch-word') ? 'ambulance' : 'word';
  if (state.stage === 'rainbow') return stepDone(state, 'paint-bow') ? 'rainbow' : 'side';
  return state.stage;
}

/** Where the shared all-round picture is taken for the shiny things at each spot. */
const SHINY: Partial<Record<SpotId, Vec3>> = {
  flower: SHAFT, bend: ROAD_MIRROR, ambulance: SCOOTER_MIRROR, cooker: DISH_CENTRE, dewdrop: LEAF_TIP, mission: SHAFT,
};

/** Buttons that move the same thing a little further. */
const NUDGES = new Set(['left', 'right', 'up', 'down', 'spin']);
/** Pixi beside the child's view: metres to the right, from eye level, and ahead. */
const PIXI_BESIDE: Record<SpotId, Vec3> = {
  opening: [1.5, -0.35, 3.2], flower: [0.32, -0.3, 3.1], lake: [0, 0, 0], bend: [-0.75, 0.15, 3.4], word: [0.98, 0.25, 2.1], ambulance: [-0.5, 0.24, 2.3],
  cooker: [-0.75, 0.05, 1.9], dewdrop: [0, 0, 0], side: [1.4, 0.15, 2.0], rainbow: [1.6, 0.1, 2.0], mission: [0.2, -0.25, 3.3],
};
/** Where the two lesson boards stand in a headset: outside everything the child looks at or handles at that stop. */
export const BOARDS_BESIDE: Record<SpotId, BoardPlace> = {
  opening: { left: 52, right: 52, far: 1.25 }, flower: { left: 58, right: 62, far: 1.35, note: { up: 30, far: 0.55 } }, lake: { left: 54, right: 54, far: 1.25 },
  bend: { left: 50, right: 54, far: 1.25 }, word: { left: 50, right: 50, far: 1.25 }, ambulance: { left: 54, right: 58, far: 1.25, note: { up: 25, aside: -14, rise: 8, far: 0.55 } },
  // The rays of the dish come close to a low child, so the pop-up hangs in front of them.
  cooker: { left: 62, right: 58, far: 1.25, note: { up: 27, far: 0.55 } }, dewdrop: { left: 54, right: 54, far: 1.25 }, side: { left: 54, right: 60, far: 1.25 },
  rainbow: { left: 58, right: 58, far: 1.25 }, mission: { left: 58, right: 62, far: 1.35, note: { up: 33, far: 0.55 } },
};
/** A goal must stay true this long, so passing through it by accident does not count. */
const HOLD = 0.5;
/** What the light is doing is said only when it has been doing it for a while. */
const HINT_AFTER = 0.9;
/** Once advice is on show it must keep up with quick presses of the buttons. */
const HINT_AGAIN = 0.5;
/** Help is offered to a child who has been trying for this long. */
export const HELP_AFTER = 25;

export interface LightSceneOptions {
  readonly reducedMotion: boolean;
  readonly hands: Hands;
  readonly onDiagnostic?: (message: string) => void;
  onReach(step: string, goal: string, reading?: number): void;
  onHint(hint: string | null): void;
  onNeedHelp(): void;
  /** What the child is to do this very moment, for the short pop-up. */
  onDoing(doing: Doing | null): void;
  turn(degrees: number): void;
}

export async function createLightScene(scene: THREE.Scene, assets: GlbAssetLoader, { reducedMotion, hands, onDiagnostic, onReach, onHint, onNeedHelp, onDoing, turn }: LightSceneOptions) {
  const root = new THREE.Group();
  root.name = 'light-and-mirrors';
  scene.add(root);

  const loaded = await assets.loadOrFallback(WORLD_URL, plainWorld, onDiagnostic);
  const baked = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, name: 'MAT_VC_Baked' });
  loaded.traverse(node => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    (mesh.material as THREE.Material).dispose();
    mesh.material = baked;
    mesh.raycast = () => undefined;
  });
  root.add(loaded);
  const part = (name: string) => {
    const node = loaded.getObjectByName(name);
    if (!node) onDiagnostic?.(`light-world: missing node ${name}`);
    return node;
  };
  const road = part('Road');

  const reflection = createLakeReflection([part('World_Far'), part('LakeProps')].filter(node => node !== undefined));
  const waterMaterial = createWaterMaterial();
  const water = new THREE.Mesh(new THREE.PlaneGeometry(150, 104).rotateX(-Math.PI / 2).translate(0, 0, -52), waterMaterial);
  water.raycast = () => undefined;
  water.renderOrder = 1;
  const fill = new THREE.HemisphereLight(0xe6f2ff, 0x7b8a5a, 2.1);
  const sun = new THREE.DirectionalLight(0xffedcc, 2.2);
  sun.position.set(...SUN).multiplyScalar(20);
  const sky = skyDome();
  root.add(sky, reflection.object, water, fill, sun);
  /** Everything that belongs in a mirror's all-round picture; whatever is added later is left out of it. */
  const place = new Set<THREE.Object3D>(root.children);

  // The rainbow the child makes stays in the sky afterwards.
  const bow = createRainbowRing({ distance: 185, opacity: 0.6, clearBelow: true });
  bow.renderOrder = 2;
  root.add(bow);

  const pixi = await createPixi(root, assets, { reducedMotion, onDiagnostic });
  const surroundings = createSurroundings();
  const tools = { surroundings: surroundings.texture, reducedMotion, part, hands, pixi: pixi.root, turn };
  const stops: Record<LightState['stage'], LightStop> = {
    flower: createFlowerStop(tools), lake: createLakeStop(tools), bend: createBendStop(tools), ambulance: createAmbulanceStop(tools),
    cooker: createCookerStop(tools), dewdrop: createDewdropStop(tools), rainbow: createRainbowStop(tools), mission: createMissionStop(tools),
  };
  for (const stop of Object.values(stops)) root.add(stop.group);

  const seat = new THREE.Object3D();
  root.add(seat);
  const arrow = createGuideArrow({ reducedMotion, size: 0.6, lift: 0.01 });
  root.add(arrow.object);
  // Round the thing under the pointer or within reach, so the child knows it can be taken.
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.055, 8, 44), new THREE.MeshBasicMaterial({ color: 0xffc300, depthTest: false, transparent: true }));
  ring.renderOrder = 60;
  ring.raycast = () => undefined;
  ring.visible = false;
  // Where to bring what is in the hand: a dashed ring, so it is never taken for a thing.
  const target = new THREE.Mesh(
    mergeGeometries(Array.from({ length: 10 }, (_, i) => new THREE.TorusGeometry(1, 0.05, 6, 6, Math.PI / 8).rotateZ((i * Math.PI) / 5)))!,
    new THREE.MeshBasicMaterial({ color: 0xffc300, depthTest: false, transparent: true }),
  );
  target.renderOrder = 61;
  target.raycast = () => undefined;
  target.visible = false;
  /** What the arrow stands over when it points at a place and not at a thing. */
  const mark = new THREE.Object3D();
  root.add(ring, target, mark);

  let state: LightState | null = null;
  let started = false;
  let seated = '';
  let entered = '';
  let time = 0;
  let trying = 0;
  /** Hints wait until the child has handled something in this step. */
  let handled = false;
  let advised = false;
  let steady = { goal: '', for: 0, hint: '', hinted: 0 };
  let usable: readonly Tool[] = [];
  let holding: Tool | null = null;
  let told: Doing | null = null;
  let heading = 0;
  let screen = true;
  const eye = new THREE.Vector3(0.6, GROUND + EYE_HEIGHT, 13);
  const facing = new THREE.Vector3();

  let lens: THREE.Camera | null = null;
  const inView = (place: THREE.Vector3) => {
    const { x, y, z } = place.clone().project(lens!);
    return Math.abs(x) < 1 && Math.abs(y) < 1 && z < 1;
  };
  const viewNow = (dt: number): View => {
    const now = state!;
    const step = currentStep(now)?.id ?? '';
    return { step, reached: now.reached, beat: now.beat, settled: now.settled, answers: now.answers, done: id => stepDone(now, id), eye, heading, screen, inView, dt, time };
  };

  function seatPixi(spot: SpotId, step: string, now: LightState) {
    const low = pixiIsLow(step, id => stepDone(now, id));
    // Behind the child, to be looked for in the ladle.
    const behind = spot === 'cooker' && (step === 'both-sides' || step === '');
    const key = `${spot},${low},${behind},${screen}`;
    if (key === seated) return;
    seated = key;
    const jetty = spot === 'lake';
    const [right, up, ahead] = behind ? [-0.42, 0.18, screen ? -1.62 : -0.62] as Vec3 : PIXI_BESIDE[spot];
    seat.position.set(...(jetty ? (low ? PIXI_LOW : PIXI_EYE) : spot === 'dewdrop' ? FAR_PIXI : beside(spot, [right, EYE_HEIGHT + up, ahead])));
    if (behind) seat.position.y = eye.y + up;
    pixi.root.scale.setScalar(jetty ? 2.7 : 1);
    pixi.placeAt(seat);
  }

  /** Goes to the step in hand, and sets its things out. */
  function enter(arrived: boolean) {
    if (!state || !started) return;
    const view = viewNow(0);
    const stop = stops[state.stage];
    // A thing that is no longer needed must not stay in the light.
    if (hands.held && !stop.tools(view).includes(hands.held)) hands.drop();
    stop.enter(view, arrived);
    steady = { goal: '', for: 0, hint: '', hinted: 0 };
    trying = 0;
    handled = advised = false;
  }

  return {
    root,
    apply(next: LightState, begun: boolean) {
      const before = state;
      state = next;
      const arrived = started !== begun || before?.stage !== next.stage || (before !== null && next.progress[next.stage] < before.progress[next.stage]);
      started = begun;
      const step = currentStep(next)?.id ?? '';
      const spot = spotIdFor(next, begun);
      for (const [id, stop] of Object.entries(stops)) stop.group.visible = begun && id === next.stage;
      const dusk = begun && next.stage === 'mission' ? 1 : 0;
      baked.color.setRGB(1 - 0.62 * dusk, 1 - 0.7 * dusk, 1 - 0.46 * dusk);
      (sky.material as THREE.ShaderMaterial).uniforms.dusk!.value = dusk;
      waterMaterial.uniforms.colour!.value.set(dusk ? 0x1a1a4a : 0x0f5f80);
      fill.intensity = dusk ? 1.1 : 2.1;
      sun.intensity = dusk ? 1.3 : 2.2;
      sun.color.set(dusk ? 0xffa860 : 0xffedcc);
      bow.visible = isDone(next, 'rainbow') && next.stage !== 'rainbow';
      seatPixi(spot, step, next);
      const face: PixiFace = next.notice?.tone === 'error' ? 'careful' : next.notice?.tone === 'success' || !begun || !step ? 'happy' : 'curious';
      pixi.setFace(face);
      const key = `${begun},${next.stage},${step}`;
      if (arrived || key !== entered) {
        entered = key;
        enter(arrived);
      }
    },
    /** Sets the stop out again for the child's own height, once they stand there. */
    arrive(at: THREE.Vector3, isScreen: boolean) {
      eye.copy(at);
      screen = isScreen;
      seated = '';
      if (state) seatPixi(spotIdFor(state, started), currentStep(state)?.id ?? '', state);
      enter(true);
    },
    pixi: pixi.root,
    speak: (seconds: number) => pixi.setSpeaking(seconds > 0),
    press(button: string) {
      handled = true;
      if (!state || !started) return;
      stops[state.stage].press(button, viewNow(0));
      // Another thing is on its way, so advice about the last one goes.
      if (!NUDGES.has(button)) { onHint(null); steady = { goal: '', for: 0, hint: '', hinted: 0 }; }
    },
    solve() { if (state && started) stops[state.stage].solve(viewNow(0)); },
    tools: () => usable,
    /** Where the dashed ring is, for tests. */
    ring: () => target.position.toArray(),
    /** The place the arrow points at, or null when it is hidden. */
    pointing: () => { const { visible, position } = arrow.state(); return visible ? position : null; },
    /** Takes the all-round picture for the shiny things at this spot. Once per arrival, never while anything moves. */
    captureFor(renderer: THREE.WebGLRenderer, spot: SpotId) {
      const from = SHINY[spot];
      if (!from) return;
      const hide = [...root.children.filter(child => !place.has(child)), ...scene.children.filter(child => child !== root), ...(spot === 'bend' && road ? [road] : [])];
      surroundings.capture(renderer, scene, new THREE.Vector3(...from), hide);
    },
    /** Moves everything on, then reports what light really did. */
    update(dt: number, camera: THREE.Camera) {
      time += dt;
      lens = camera;
      camera.getWorldPosition(eye);
      camera.getWorldDirection(facing);
      heading = THREE.MathUtils.radToDeg(Math.atan2(facing.x, -facing.z));
      bow.position.copy(eye);
      pixi.update(dt, eye);
      ring.visible = false;
      if (!state || !started) { target.visible = false; if (told) onDoing(told = null); arrow.point(null); arrow.update(dt); hands.setTools([]); usable = []; return; }
      const view = viewNow(dt);
      const stop = stops[state.stage];
      usable = stop.tools(view);
      hands.setTools(usable);
      const live: Live = stop.frame(view);
      const held = hands.held;
      if (held) handled = true;
      if (held && held !== holding) { if (holding) onHint(null); holding = held; }
      const busy = hands.gliding() || Boolean(live.goal && !state.reached.includes(live.goal));
      const guide = state.settled || !view.step ? null : stop.guide(view);
      const act = guide && actOf(guide, held !== null, screen, told?.step === view.step && told.id === guide.id ? told.act : undefined);
      // Something always points the way: first at the thing, then at where it goes, then at what to aim for.
      const goal = act === 'aim' ? guide!.aim : act === 'bring' ? guide!.to : act === 'take' && !guide!.thing ? guide!.from ?? guide!.to : undefined;
      // What waits beside the child is out of a headset's view, so the words say which way to look.
      const spotted = guide?.look ?? goal ?? (act === 'take' ? guide!.thing?.getWorldPosition(new THREE.Vector3()) : undefined);
      const turned = spotted && !screen ? ((THREE.MathUtils.radToDeg(Math.atan2(spotted.x - eye.x, -(spotted.z - eye.z))) - heading + 900) % 360) - 180 : 0;
      const side = Math.abs(turned) > (told?.side ? 28 : 42) ? (turned < 0 ? 'left' as const : 'right' as const) : undefined;
      // Words follow what the child does, but not every flicker of it.
      if (!guide) { if (told) onDoing(told = null); }
      else if (!busy && (told?.step !== view.step || told.id !== guide.id || told.act !== act || told.side !== side)) {
        // Advice about the part before would now say something else than the pop-up.
        if (told?.step === view.step && (told.id !== guide.id || told.act !== act)) { onHint(null); advised = false; steady = { ...steady, hint: '', hinted: 0 }; }
        onDoing(told = { step: view.step, id: guide.id, act: act!, side });
      }
      const size = act === 'aim' ? 0 : guide?.size ?? 0;
      if (goal) mark.position.copy(goal).y += act === 'aim' ? 0.16 : size;
      arrow.point(!guide || busy ? null : goal ? mark : act === 'take' ? guide.thing : null);
      arrow.update(dt);
      // Larger when it is far away, so that it looks the same size everywhere.
      const away = arrow.object.position.distanceTo(eye) + (screen ? 0.8 : 0);
      arrow.object.scale.setScalar(THREE.MathUtils.clamp(away * 0.5, 0.65, 5));
      const towards = camera.getWorldQuaternion(new THREE.Quaternion());
      target.visible = !busy && size > 0 && Boolean(guide?.to) && act !== null && act !== 'aim';
      if (target.visible) {
        target.position.copy(guide!.to!);
        target.scale.setScalar(size * (reducedMotion ? 1 : 1 + 0.05 * Math.sin(time * 4)));
        target.quaternion.copy(towards);
      }
      // Round what can be taken: the thing under the pointer, or else the one the arrow points at.
      const over = busy || state.settled || (held && act !== 'take') ? null : hands.hovers()[0] ?? (act === 'take' && guide?.thing ? usable.find(({ object }) => object === guide.thing) ?? (usable.length === 1 ? usable[0] : undefined) : undefined);
      ring.visible = Boolean(over);
      if (over) {
        ring.position.copy(over.grip).applyQuaternion(over.object.quaternion).add(over.object.position);
        ring.scale.setScalar(over.mark ?? (over.loose ? Math.min(0.055, over.size) : over.size * 1.1));
        ring.quaternion.copy(towards);
      }
      const step = currentStep(state);
      if (step?.kind !== 'do' || state.settled) return;
      if (live.goal && !state.reached.includes(live.goal)) {
        steady = steady.goal === live.goal ? { ...steady, for: steady.for + dt } : { goal: live.goal, for: 0, hint: '', hinted: 0 };
        if (steady.for >= (live.hold ?? HOLD)) {
          const { goal } = live;
          steady = { goal: '', for: 0, hint: '', hinted: 0 };
          // The next part has its own things to handle first.
          handled = advised = false;
          hands.cheer();
          onReach(step.id, goal, live.reading);
          return;
        }
      } else if (live.hint && !hands.gliding()) {
        steady = steady.hint === live.hint ? { ...steady, goal: '', for: 0, hinted: steady.hinted + dt } : { goal: '', for: 0, hint: live.hint, hinted: 0 };
        const wait = advised ? HINT_AGAIN : HINT_AFTER;
        if (steady.hinted >= wait && steady.hinted - dt < wait && handled) { advised = true; onHint(live.hint); }
      } else if (!live.hint || live.goal) steady = { goal: '', for: 0, hint: '', hinted: 0 };
      const before = trying;
      trying += dt;
      if (trying >= HELP_AFTER && before < HELP_AFTER) onNeedHelp();
    },
    dispose() {
      arrow.dispose();
      pixi.dispose();
      surroundings.dispose();
      reflection.dispose();
      for (const stop of Object.values(stops)) stop.dispose?.();
      disposeObjectTree(root);
      root.removeFromParent();
    },
  };
}
export type LightScene = Awaited<ReturnType<typeof createLightScene>>;
