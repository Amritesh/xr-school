import * as THREE from 'three';
import { createApparatus, createShared, type Apparatus } from './light-lab/apparatus';
import {
  benchOf, CARRYING, chalked, knobAt, middleOf, movable, OPENING, OPENING_CHALK, pictureAt, placeOf, pointedAt, pointedPlace, railOf, spotMiddle,
} from './light-lab/lessonView';
import { loadProps } from './light-lab/props';
import { BENCHES, EYE_HEIGHT, inRoom, standAt, type BenchId } from './light-lab/stations';
import { currentStep, nextSpot, type CarryStep, type LightState } from './lightLesson';
import type { Vec3 } from './optics/bench';
import { createPixi, type PixiFace } from './pixi/pixi';
import { disposeObjectTree, type GlbAssetLoader } from './world-builder/glbAssets';
import { createGuideArrow } from './world-builder/guideArrow';

export const ROOM_URL = '/models/light-and-mirrors/light-room.glb';
const BENCH_IDS = [1, 2, 3, 4, 5, 6] as const;

/** Where the child is. The opening view shows before the lesson starts. */
export type SpotId = 'opening' | BenchId;
export const spotFor = (state: LightState, started: boolean): SpotId => (started ? benchOf(state) : 'opening');

/** Simple shapes that stand in when the room does not load, so every bench can still be used. */
function plainRoom(): THREE.Group {
  const group = new THREE.Group();
  const block = (size: Vec3, at: Vec3, turn: number, colour: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), new THREE.MeshBasicMaterial({ color: colour }));
    mesh.position.set(...at);
    mesh.rotation.y = turn;
    group.add(mesh);
  };
  block([12, 0.1, 9], [0, -0.05, 0], 0, 0xb98a5c);
  block([12, 3.4, 0.1], [0, 1.7, -4.5], 0, 0xefebe1);
  for (const id of BENCH_IDS) {
    const { floor, turn } = BENCHES[id];
    block([1.8, 0.92, 0.8], [floor[0], 0.46, floor[2]], turn, 0xd9d2c3);
  }
  return group;
}

/** The knob in use: what a pointer can hit, where a hand can hold it, and the line it runs along. */
export interface SceneHandle { readonly grip: THREE.Object3D; readonly area: THREE.Object3D; readonly from: Vec3; readonly to: Vec3 }
/** Things that can be picked up now, and the places they can go, all in the room. */
export interface SceneCarry {
  readonly items: readonly { readonly id: string; readonly middle: Vec3; readonly area: THREE.Object3D }[];
  readonly spots: readonly { readonly id: string; readonly middle: Vec3 }[];
}

export async function createLightScene(
  scene: THREE.Scene,
  assets: GlbAssetLoader,
  { reducedMotion, onDiagnostic }: { reducedMotion: boolean; onDiagnostic?: (message: string) => void },
) {
  const root = new THREE.Group();
  root.name = 'light-lab';
  scene.add(root);

  const [room, props] = await Promise.all([assets.loadOrFallback(ROOM_URL, plainRoom, onDiagnostic), loadProps(assets, onDiagnostic)]);
  room.traverse(node => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.raycast = () => undefined;
    const before = mesh.material as THREE.MeshStandardMaterial;
    if (!before.map) return;
    // The room's light is already in its pictures.
    mesh.material = new THREE.MeshBasicMaterial({ map: before.map, side: THREE.DoubleSide });
    before.map.anisotropy = 4;
    before.dispose();
  });
  const key = new THREE.DirectionalLight(0xfff6e4, 2);
  key.position.set(1, 6, 3);
  root.add(room, new THREE.HemisphereLight(0xffffff, 0xc4b8a4, 2.1), key);

  const shared = createShared(props);
  const benches = {} as Record<BenchId, Apparatus>;
  for (const id of BENCH_IDS) {
    benches[id] = createApparatus(shared, reducedMotion);
    benches[id].group.position.set(...(BENCHES[id].floor as Vec3));
    benches[id].group.rotation.y = BENCHES[id].turn;
    root.add(benches[id].group);
  }

  const pixi = await createPixi(root, assets, { reducedMotion, onDiagnostic });
  const seat = new THREE.Object3D();
  const above = new THREE.Object3D(); // what the arrow points at when a thing is waiting
  root.add(seat, above);
  const arrow = createGuideArrow({ reducedMotion, size: 0.55, lift: 0.004 });
  root.add(arrow.object);
  const areaShape = new THREE.SphereGeometry(0.085, 12, 8);
  const areaPaint = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  const areas = [0, 1, 2, 3, 4, 5, 6].map(() => {
    const area = new THREE.Mesh(areaShape, areaPaint);
    area.name = 'carry-area';
    root.add(area);
    return area;
  });

  let where: SpotId | null = null;
  let speakingFor = 0;
  let face: PixiFace | null = null;
  let handle: SceneHandle | null = null;
  let carry: SceneCarry | null = null;
  let now: { state: LightState; bench: BenchId } | null = null;
  const local = new THREE.Vector3();

  const middle = (bench: BenchId, [x, y, z]: Vec3, above: number): Vec3 => inRoom(bench, [x, y + above, z]);
  function carryFor(state: LightState, step: CarryStep, bench: BenchId): SceneCarry {
    const items = movable(state, step).map((id, i) => {
      const at = middle(bench, placeOf(state, step, id).at, middleOf(step.id, id));
      areas[i]!.position.set(...at);
      areas[i]!.updateMatrixWorld();
      return { id, middle: at, area: areas[i]! };
    });
    const { spots } = CARRYING[step.id]!;
    return { items, spots: step.spots.map(({ id }) => ({ id, middle: middle(bench, spots[id]!.at, spotMiddle(step.id)) })) };
  }

  return {
    root,
    benches,
    handle: () => handle,
    carry: () => carry,
    apply(state: LightState, started: boolean) {
      const spot = spotFor(state, started);
      const step = started ? currentStep(state) : null;
      for (const id of BENCH_IDS) {
        const bench = benches[id];
        const here = spot === id;
        // Only the bench in use is set out, so nothing far away gives an answer away or costs drawing time.
        const picture = started ? (here ? pictureAt(state, state.stage) : null) : id === 6 ? null : OPENING[id](state);
        bench.stage.visible = picture !== null;
        if (picture) bench.draw(picture);
        bench.chalk(!started ? OPENING_CHALK[id] ?? null : here && chalked(state, state.stage) ? state.stage : null);
        const live = here && step?.kind === 'handle' ? step : null;
        bench.setKnob(live && railOf(live.id), live ? knobAt(live.id, state.settings[live.id]!) : [0, 0, 0]);
        // Rings lie flat on trays and stands. In a box or an eye the arrow shows the place instead.
        const flat = here && step?.kind === 'carry' && step.id !== 'build-camera' && step.id !== 'build-eye' ? step : null;
        const open = flat?.fill ? [nextSpot(state, flat)].flatMap(place => place ?? []) : flat?.spots ?? [];
        bench.setRings(open.map(place => CARRYING[flat!.id]!.spots[place.id]!.at), flat?.fill ? 0.045 : 0.075);
      }
      const bench = spot === 'opening' ? null : spot;
      now = bench ? { state, bench } : null;
      handle = step?.kind === 'handle' && bench
        ? { grip: benches[bench].grip, area: benches[bench].area, from: inRoom(bench, railOf(step.id).from), to: inRoom(bench, railOf(step.id).to) } : null;
      carry = step?.kind === 'carry' && bench ? carryFor(state, step, bench) : null;

      const next: PixiFace = state.notice?.tone === 'error' ? 'careful' : !started || (state.notice && !step) ? 'happy' : 'curious';
      if (spot !== where) {
        where = spot;
        seat.position.set(...(spot === 'opening' ? [-1.25, 1.55, 0.1] as const : inRoom(spot, [-1.1, 1.12, -0.3])));
        pixi.root.scale.setScalar(spot === 'opening' ? 1 : 0.8);
        pixi.placeAt(seat, next);
      } else if (next !== face) pixi.setFace(next);
      face = next;
      // Once the child has moved the knob the arrow has done its work, and would only cover the light.
      const waiting = pointedAt(state);
      const thing = carry?.items.find(({ id }) => id === waiting);
      const place = carry?.spots.find(({ id }) => id === pointedPlace(state));
      if (thing) above.position.set(thing.middle[0], thing.middle[1] + Math.max(0.02, middleOf(step!.id, thing.id) * 0.9), thing.middle[2]);
      else if (place) above.position.set(place.middle[0], place.middle[1] + 0.03, place.middle[2]);
      arrow.point(thing || place ? above : step?.kind === 'handle' && state.settings[step.id] === step.start ? handle?.grip ?? null : null);
    },
    /** Shows a thing in the hand, its middle at a place in the room; its real place does not change until it is let go. */
    hold(item: string, at: THREE.Vector3) {
      const step = now && currentStep(now.state);
      if (!now || step?.kind !== 'carry') return;
      const { bench } = now;
      arrow.point(null);
      for (const name of item === 'lamp' ? [item, 'bulb'] : [item]) {
        const object = benches[bench].thing(name);
        if (!object?.parent) continue;
        object.position.copy(object.parent.worldToLocal(local.copy(at))).setY(object.parent.worldToLocal(local.copy(at)).y - middleOf(step.id, item));
      }
    },
    /** Pixi's face moves while a line is said. */
    speak(seconds: number) { speakingFor = seconds; },
    update(dt: number, viewer: THREE.Vector3) {
      speakingFor = Math.max(0, speakingFor - dt);
      pixi.setSpeaking(speakingFor > 0);
      for (const id of BENCH_IDS) benches[id].update(dt);
      pixi.update(dt, viewer);
      arrow.update(dt);
    },
    dispose() {
      arrow.dispose();
      pixi.dispose();
      for (const id of BENCH_IDS) benches[id].dispose();
      shared.dispose();
      disposeObjectTree(root);
      root.removeFromParent();
    },
  };
}
export type LightScene = Awaited<ReturnType<typeof createLightScene>>;
export { EYE_HEIGHT, standAt };
