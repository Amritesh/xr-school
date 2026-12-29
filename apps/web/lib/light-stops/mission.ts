import * as THREE from 'three';
import type { Pose, Tool } from '../hands/handTools';
import { beside, GROUND, SHAFT, SHAFT_RADIUS, SPECTRUM, SUN } from '../lightPlaces';
import { createLightRays, type RayPath } from '../optics/lightRays';
import { reflect, type Vec3 } from '../optics/rays';
import { createSunShaft } from '../optics/sunShaft';
import { createHandMirror } from './handMirror';
import { at, centred, nameTags, COLOURS, facing, flat, frontOf, handle, inHandFor, loose, middleOf, paint, poseAt, quiet, reachable, rod, table, type LightStop, type StopTools, type View } from './parts';

const TABLE = 0.82;
export const FOCAL = 0.26;
/** The candle's wick stands in the edge of the sunbeam, within reach. */
export const WICK: Vec3 = [SHAFT[0] + SUN[0] * 0.08, SHAFT[1] + SUN[1] * 0.08, SHAFT[2] + SUN[2] * 0.08];
export const FAR_LAMP: Vec3 = beside('mission', [-1.45, 1.15, 2.7]);
const COLOUR_LAMP: Vec3 = beside('mission', [1.0, 1.1, 2.4]);
type Id = 'flat' | 'dish' | 'drop';
const IDS: readonly Id[] = ['flat', 'dish', 'drop'];

/** Evening. One sunbeam is left, and three lamps each need light treated in a different way. */
export function createMissionStop(tools: StopTools): LightStop {
  const { hands, reducedMotion, surroundings } = tools;
  const group = new THREE.Group();
  const shaft = createSunShaft({ through: SHAFT, sun: SUN, ground: GROUND, radius: SHAFT_RADIUS, glow: 0.09 });
  const bench = table('mission', [-0.52, TABLE, 0.55], 0.78, 0.3);
  const home = (i: number) => poseAt('mission', [-0.78 + i * 0.26, TABLE + 0.09, 0.55]);
  const mirror = createHandMirror(tools, home(0), FAR_LAMP, shaft, 'mission-mirror', 'mission');

  const middle = new THREE.Vector3(0, 0.22, 0);
  const dish = new THREE.Group();
  const bowl = (from: number) => new THREE.LatheGeometry(Array.from({ length: 9 }, (_, i) => new THREE.Vector2((0.13 * i) / 8, ((0.13 * i) / 8) ** 2 / (4 * FOCAL) - from)), 20).rotateX(Math.PI / 2).translate(0, 0.22, 0);
  dish.add(
    new THREE.Mesh(bowl(0), new THREE.MeshLambertMaterial({ color: 0xc3ccd8, envMap: surroundings, combine: THREE.MixOperation, reflectivity: 0.35, side: THREE.DoubleSide })),
    new THREE.Mesh(bowl(0.006), paint(COLOURS.ink, { side: THREE.DoubleSide })), new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.008, 8, 36).translate(0, 0.22, 0.017), paint(COLOURS.orange)), handle(0.1),
  );
  const drop = new THREE.Group();
  drop.add(
    new THREE.Mesh(new THREE.SphereGeometry(0.07, 28, 20).translate(0, 0.22, 0), new THREE.MeshPhongMaterial({ color: 0x9fe3ff, envMap: surroundings, transparent: true, opacity: 0.72, shininess: 160, specular: 0xffffff })),
    new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.007, 8, 36).translate(0, 0.22, 0), paint(COLOURS.orange)), handle(0.13),
  );
  /** Behind the wick, facing the sun, so the light meets on the wick. */
  const dishAt: Pose = centred(facing(at(WICK).addScaledVector(at(SUN), -FOCAL), at(SUN)), middle);
  const dropAt: Pose = centred({ position: at(SHAFT), quaternion: home(2).quaternion }, middle);
  const objects = { flat: mirror.object, dish, drop };
  const held: Record<Id, Tool> = {
    flat: mirror.tool,
    dish: loose({
      id: 'mission-dish', object: dish, home: home(1), middle, size: 0.13, inHand: inHandFor('mission', dishAt.quaternion, -16),
      sheet: () => ({ position: middle.clone().applyQuaternion(dishAt.quaternion).add(dishAt.position), quaternion: dishAt.quaternion }),
    }),
    drop: loose({ id: 'mission-drop', object: drop, home: home(2), middle, size: 0.12, sheet: () => ({ position: at(SHAFT), quaternion: dropAt.quaternion }) }),
  };

  const [ink, wood] = [paint(COLOURS.ink), paint(COLOURS.wood)];
  const lamp = (place: Vec3) => {
    const glass = flat(0x2b3350);
    const halo = new THREE.Mesh(new THREE.CircleGeometry(0.34, 40), flat(0xffd36b, { transparent: true, opacity: 0.4, depthWrite: false }));
    const own = new THREE.Group();
    own.add(
      rod(at(place).setY(GROUND), at(place).add(new THREE.Vector3(0, -0.15, 0)), 0.025, ink),
      new THREE.Mesh(new THREE.SphereGeometry(0.12, 24, 16).translate(...place), glass),
      new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.09, 8).translate(place[0], place[1] + 0.15, place[2]), ink),
      new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.04, 16).translate(place[0], place[1] - 0.12, place[2]), ink),
    );
    halo.position.set(...place);
    own.add(halo);
    return { own, glass, halo };
  };
  const [farLamp, colourLamp] = [lamp(FAR_LAMP), lamp(COLOUR_LAMP)];
  const candle = new THREE.Group();
  const wickAt = at(WICK);
  candle.add(
    rod(wickAt.clone().add(new THREE.Vector3(0, -0.13, 0)), wickAt.clone().add(new THREE.Vector3(0, -0.02, 0)), 0.02, paint(COLOURS.white)),
    rod(wickAt.clone().add(new THREE.Vector3(0, -0.02, 0)), wickAt.clone(), 0.003, ink),
    rod(wickAt.clone().setY(GROUND), wickAt.clone().add(new THREE.Vector3(0, -0.13, 0)), 0.012, wood),
  );
  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.018, 14, 12).scale(1, 2.1, 1).translate(0, 0.035, 0), flat(0xff8a1f));
  const flameCore = new THREE.Mesh(new THREE.SphereGeometry(0.009, 12, 10).scale(1, 2, 1).translate(0, 0.026, 0), flat(0xfff2a8));
  flame.add(flameCore);
  flame.position.copy(wickAt);
  const spot = new THREE.Mesh(new THREE.SphereGeometry(0.014, 14, 10), flat(0xffffff));
  const rays = createLightRays({ pieces: 26, radius: 0.007, arrows: 70, gap: 0.3 });
  const patch = new THREE.Mesh(new THREE.CircleGeometry(0.16, 28).rotateX(-Math.PI / 2), flat(0xfff2a8, { transparent: true, opacity: 0.95 }));
  patch.renderOrder = 3;
  group.add(shaft.object, bench, mirror.object, dish, drop, farLamp.own, colourLamp.own, candle, flame, spot, rays.object, patch);
  quiet(group);

  const names = nameTags({ flat: 'FLAT MIRROR', dish: 'CONCAVE MIRROR', drop: 'WATER DROP' });
  group.add(names.object);
  const setTable = reachable('mission', bench, IDS.map(id => held[id]), [0.15, -0.15, -0.14]);
  const across = new THREE.Vector3().crossVectors(at(SUN), new THREE.Vector3(0, 1, 0)).normalize();
  const above = new THREE.Vector3().crossVectors(across, at(SUN)).normalize();
  /** How far a place is from the middle of the beam, and which way. */
  const centred3 = (place: THREE.Vector3) => { const aside = place.clone().sub(at(SHAFT)); return aside.addScaledVector(at(SUN), -aside.dot(at(SUN))); };
  const middles = { flat: new THREE.Vector3(0, 0.2, 0), dish: middle, drop: middle };
  const poses = (id: Id): Pose => (id === 'flat' ? mirror.inBeam() : id === 'dish' ? dishAt : dropAt);
  const WANT: Record<string, Id> = { 'lamp-far': 'flat', 'lamp-hot': 'dish', 'lamp-colour': 'drop' };

  return {
    group,
    tools: ({ step }) => (step in WANT ? IDS.map(id => held[id]) : []),
    guide({ step, time }) {
      if (!(step in WANT)) return null;
      const want = WANT[step]!;
      // The rings show where to hold a tool, never which one to choose.
      const middle = (id: Id) => middleOf(objects[id], middles[id]);
      const now = IDS.find(id => held[id] === hands.held) ?? IDS.find(id => shaft.off(middle(id)) < 0.2);
      // The arrow goes over every tool left to try, one after another, so it never says which.
      const others = IDS.filter(id => id !== now).map(id => held[id].loose!.home.position);
      const table = others.reduce((sum, place) => sum.add(place), new THREE.Vector3()).divideScalar(Math.max(1, others.length)).add(new THREE.Vector3(0, 0.33, 0));
      const next = others[Math.floor(time / 1.1) % others.length]!.clone().add(new THREE.Vector3(0, 0.33, 0));
      const lampAt = at(step === 'lamp-far' ? FAR_LAMP : step === 'lamp-hot' ? WICK : COLOUR_LAMP);
      if (!now) return { id: 'tool', thing: null, from: next, look: table, to: at(SHAFT), size: 0.17, aim: lampAt };
      const inBeam = shaft.off(middle(now)) < 0.2;
      if (inBeam && now !== want) return { id: 'other', thing: null, from: next, look: table, aim: next };
      return { id: 'tool', thing: null, from: middle(now), at: inBeam ? at(SHAFT) : middle(now), to: at(SHAFT), size: 0.17, aim: lampAt };
    },
    enter({ screen, step, eye, done }) {
      // The last lamp stays lit through the drop, to be enjoyed.
      if (!step && done('lamp-colour')) return;
      setTable(screen, eye);
      IDS.forEach(id => hands.glide(held[id], held[id].loose!.home, 0.4));
    },
    frame(view: View) {
      const { step, time, eye, done } = view;
      const on = (id: string) => done(id) || (step === id && view.settled);
      const lit = { far: on('lamp-far'), hot: on('lamp-hot'), colour: on('lamp-colour') };
      let paths: RayPath[] = [];
      let live = {};
      patch.visible = spot.visible = false;
      const want = WANT[step] ?? (done('lamp-colour') ? 'drop' : undefined);
      shaft.hold(null);
      // Whichever tool is best placed in the beam is the one the light meets.
      const used = want ? IDS.map(id => ({ id, off: shaft.off(middleOf(objects[id], middles[id])) })).sort((a, b) => a.off - b.off)[0]! : null;
      if (used && used.off < 0.2) {
        const { id } = used;
        const place = middleOf(objects[id], middles[id]);
        if (id === 'flat') mirror.shade();
        else shaft.hold(place, id === 'dish' ? 0.13 * Math.max(0.2, Math.abs(frontOf(dish).dot(at(SUN)))) : 0.07, 0x000000);
        if (id === 'flat') {
          const light = mirror.light();
          if (light.lit) {
            paths = [{ points: light.path, width: 1.6 }];
            patch.visible = light.onGround;
            patch.position.copy(light.end);
            if (light.hit && step === 'lamp-far') live = { goal: 'lit', hold: 0.7 };
          }
          if (!('goal' in live)) live = { hint: want === 'flat' ? 'aim' : 'flat' };
        } else if (id === 'dish') {
          const front = frontOf(dish);
          const turned = THREE.MathUtils.radToDeg(front.angleTo(at(SUN)));
          const facingSun = turned < 75;
          const point = place.clone().addScaledVector(at(reflect([-SUN[0], -SUN[1], -SUN[2]], front.toArray())), FOCAL);
          const near = point.distanceTo(wickAt) < 0.075 && turned < 28;
          const end = near ? wickAt : point;
          if (facingSun) {
            paths = [[-0.09, 0], [0.09, 0], [0, 0.09], [0, -0.09], [0, 0]].map(([u, v]) => {
              const hit = place.clone().addScaledVector(across, u!).addScaledVector(above, v!);
              return { points: [hit.clone().addScaledVector(at(SUN), 0.75).toArray(), hit.toArray(), end.toArray()], width: 0.65 };
            });
            spot.visible = true;
            spot.position.copy(end);
          }
          live = near && step === 'lamp-hot' ? { goal: 'lit', hold: 0.9 } : { hint: want === 'dish' ? 'aim' : 'dish' };
        } else {
          paths = [{ points: [place.clone().addScaledVector(at(SUN), 0.8).toArray(), place.toArray()], width: 1.4 },
            // Where the light meets the drop decides where the colours go: only from the middle do they reach the lamp.
            ...SPECTRUM.map((colour, i) => ({ points: [place.toArray(), at(COLOUR_LAMP).addScaledVector(centred3(place), 5).add(new THREE.Vector3(0, (i - 3) * 0.032, 0)).toArray()] as Vec3[], colour, width: 0.75 }))];
          if (want !== 'drop') paths = paths.map(path => (path.colour ? { ...path, reach: 0.35 } : path));
          live = want !== 'drop' ? { hint: 'drop' } : used.off < 0.055 ? { goal: 'lit', hold: 1.2 } : { hint: 'aim' };
        }
      } else if (want) live = { hint: hands.held ? 'outside' : undefined };
      for (const id of IDS) {
        // A tool in use has no name over the light. The middle name stands higher, so that no two overlap.
        const waiting = objects[id].position.distanceTo(held[id].loose!.home.position) < 0.06 || shaft.off(middleOf(objects[id], middles[id])) > 0.3;
        names.show(id, step && want && !view.settled && hands.held !== held[id] && waiting ? middleOf(objects[id], middles[id]).add(new THREE.Vector3(0, id === 'dish' ? 0.24 : id === 'drop' ? 0.12 : 0.17, 0)) : null, eye);
      }
      rays.object.visible = paths.length > 0;
      rays.setPaths(paths);
      rays.update(time, reducedMotion);
      farLamp.glass.color.set(lit.far ? 0xfff2a8 : 0x2b3350);
      farLamp.halo.visible = lit.far;
      flame.visible = lit.hot;
      if (lit.hot && !reducedMotion) flame.scale.y = 1 + 0.12 * Math.sin(time * 11);
      colourLamp.glass.color.set(lit.colour ? new THREE.Color().setHSL((time * 0.12) % 1, 1, reducedMotion ? 0.6 : 0.6) : 0x2b3350);
      colourLamp.halo.visible = lit.colour;
      for (const { halo } of [farLamp, colourLamp]) halo.lookAt(eye);
      return live;
    },
    press(button) {
      if (!IDS.includes(button as Id)) return;
      IDS.forEach(id => hands.glide(held[id], id === button ? poses(id) : held[id].loose!.home, 0.4));
    },
    solve({ step }) {
      const want = WANT[step];
      if (want) hands.glide(held[want], poses(want));
    },
    dispose() { shaft.dispose(); rays.dispose(); names.dispose(); },
  };
}
