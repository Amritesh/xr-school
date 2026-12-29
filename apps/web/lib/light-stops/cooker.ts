import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Pose, Tool } from '../hands/handTools';
import { beside, DISH_CENTRE, DISH_FOCAL, DISH_RADIUS, FOCUS, GROUND, SUN } from '../lightPlaces';
import type { Optic } from '../optics/images';
import { createLightRays, type RayPath } from '../optics/lightRays';
import { createOpticWindow, seenAt } from '../optics/opticWindow';
import { dishBounce, mirrorBetween, missDistance, turnAbout, type Dish, type Vec3 } from '../optics/rays';
import { approach, at, centred, COLOURS, facing, flat, frontOf, handle, inRelaxedHand, loose, middleOf, off, paint, poseAt, put, quiet, reachable, rod, table, UP, type LightStop, type StopTools, type View } from './parts';

/** The dish swings on a level bar, square to the sun. */
const HINGE = at([-SUN[2], 0, SUN[0]]).normalize();
const upTurn = Math.sign(at(turnAbout(SUN, HINGE.toArray(), 0.1)).y - SUN[1]);
/** The way the dish faces; more than 0 is higher than the sun. */
const axisAt = (degrees: number) => at(turnAbout(SUN, HINGE.toArray(), upTurn * THREE.MathUtils.degToRad(degrees)));
const dishAt = (degrees: number): Dish => ({ centre: DISH_CENTRE, axis: axisAt(degrees).toArray(), focal: DISH_FOCAL });
const FAR_SIDE = HINGE.dot(at(beside('cooker', [0, 1, 0])).sub(at(DISH_CENTRE))) > 0 ? -1 : 1;
const RANGE = [-22, 42] as const;
const depth = (r: number) => (r * r) / (4 * DISH_FOCAL);
/** Seven rays in one upright sheet and one beside it, across and along the dish. One on the child's side would pass their face. */
const RAYS: readonly (readonly [number, number])[] = [[0, -0.88], [0, -0.6], [0, -0.3], [0, 0.02], [0, 0.32], [0, 0.6], [0, 0.88], [0.6 * FAR_SIDE, 0]];
const TABLE = 0.88;
/** Degrees of wrist: enough to roll the ladle over, and near enough to be helped. */
const TWIST = 34;
/** Or turned like a key, by this many degrees. */
const KEY = 48;
const LADLE_EASE = 16;
export const LADLE_FOCAL = 0.2;

export function createCookerStop({ surroundings, hands, reducedMotion, pixi }: StopTools): LightStop {
  const group = new THREE.Group();
  const [orange, ink, steel] = [paint(COLOURS.orange), paint(COLOURS.ink), paint(0x9aa4b2)];
  const dish = new THREE.Group();
  dish.position.set(...DISH_CENTRE);
  const profile = (from: number) => Array.from({ length: 13 }, (_, i) => new THREE.Vector2((DISH_RADIUS * i) / 12, depth((DISH_RADIUS * i) / 12) - from));
  const inside = new THREE.LatheGeometry(profile(0), 24).rotateX(Math.PI / 2).toNonIndexed();
  inside.computeVertexNormals(); // flat silver facets, like the mirror tiles on a real cooker
  const holdAt = new THREE.Vector3(0, DISH_RADIUS + 0.05, depth(DISH_RADIUS));
  dish.add(
    new THREE.Mesh(inside, new THREE.MeshLambertMaterial({ color: 0xc3ccd8, envMap: surroundings, combine: THREE.MixOperation, reflectivity: 0.28, side: THREE.DoubleSide })),
    new THREE.Mesh(new THREE.LatheGeometry(profile(0.012), 24).rotateX(Math.PI / 2), paint(0x5b6b86, { side: THREE.DoubleSide })),
    new THREE.Mesh(new THREE.TorusGeometry(DISH_RADIUS, 0.014, 8, 48).translate(0, 0, depth(DISH_RADIUS)), ink),
  );
  const grip = new THREE.Mesh(new THREE.SphereGeometry(0.038, 16, 12).translate(...holdAt.toArray()), orange);
  dish.add(grip);
  const foot = at(DISH_CENTRE).addScaledVector(at(SUN).setY(0).normalize(), -0.06);
  const stand = rod(foot.clone().setY(GROUND), foot.clone().add(new THREE.Vector3(0, -0.03, 0)), 0.028, ink);
  const basis = (degrees: number) => {
    const z = axisAt(degrees);
    const y = new THREE.Vector3().crossVectors(z, HINGE);
    const x = y.y < 0 ? HINGE.clone().negate() : HINGE.clone();
    return new THREE.Matrix4().makeBasis(x, new THREE.Vector3().crossVectors(z, x), z);
  };

  const rays = createLightRays({ pieces: 20, radius: 0.0055, arrows: 60, gap: 0.24 });
  const spot = new THREE.Mesh(new THREE.CircleGeometry(1, 36), flat(0xfffbea, { transparent: true, opacity: 0.95, depthWrite: false }));
  spot.renderOrder = 9;
  const meet = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), flat(0xfffbea, { transparent: true, opacity: 0.8, depthWrite: false }));
  meet.position.set(...FOCUS);
  meet.renderOrder = 9;
  const puffs = (small: number) => new THREE.Mesh(
    mergeGeometries(Array.from({ length: 7 }, (_, j) => new THREE.SphereGeometry(small + j * small * 0.55, 10, 8).translate(small * Math.sin(j * 1.7), j * small * 2.6, small * Math.cos(j * 2.1))))!,
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false }),
  );
  const smoke = puffs(0.009);
  const steam = puffs(0.014);
  const bench = table('cooker', [-0.76, TABLE, 0.3], 0.5, 0.26);

  const card = new THREE.Group();
  const cardMiddle = new THREE.Vector3(0, 0.17, 0);
  card.add(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.006).translate(0, 0.17, 0), paint(0x3a3f5c)), handle(0.07));
  const cardHome = poseAt('cooker', [-0.9, TABLE + 0.09, 0.32], 12);
  // Held a little sideways, so the light lands on the side the child can see.
  const cardTurn = 38;
  const cardAt = (s: number): Pose => centred({ position: at(FOCUS).addScaledVector(at(SUN), s), quaternion: poseAt('cooker', [0, 0, 0], cardTurn).quaternion }, cardMiddle);
  const cardTool = loose({
    id: 'card', object: card, home: cardHome, middle: cardMiddle, size: 0.13, sheet: () => cardAt(0),
    inHand: inRelaxedHand(cardTurn),
  });

  const kettle = new THREE.Group();
  const body = paint(COLOURS.red);
  const heat = flat(0xff6b00);
  kettle.add(
    new THREE.Mesh(new THREE.SphereGeometry(0.062, 20, 14).scale(1, 0.85, 1).translate(0, -0.12, 0), body),
    new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.075, 10).rotateZ(-0.9).translate(0.072, -0.105, 0), body),
    new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.008, 8, 24, Math.PI).translate(0, -0.075, 0), ink),
    new THREE.Mesh(new THREE.SphereGeometry(0.012, 10, 8).translate(0, -0.06, 0), ink),
    new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.009, 8, 28).rotateX(Math.PI / 2).translate(0, -0.158, 0), heat),
  );
  const kettleMiddle = new THREE.Vector3(0, -0.12, 0);
  const kettleHome = poseAt('cooker', [-0.66, TABLE + 0.165, 0.28]);
  const atFocus = centred({ position: at(FOCUS), quaternion: kettleHome.quaternion }, kettleMiddle);
  // On the dish itself, or behind it, there is little light.
  const alongSun = (s: number) => centred({ position: at(FOCUS).addScaledVector(at(SUN), s), quaternion: kettleHome.quaternion }, kettleMiddle);
  const PLACES: Record<string, Pose> = { place: atFocus, dish: alongSun(0.17 - DISH_FOCAL), behind: alongSun(-DISH_FOCAL - 0.32) };
  const kettleTool = loose({ id: 'kettle', object: kettle, home: kettleHome, middle: kettleMiddle, grip: new THREE.Vector3(0, -0.05, 0), size: 0.08, sheet: () => ({ position: at(FOCUS), quaternion: kettleHome.quaternion }) });

  const LADLE = 0.1;
  const ladle = new THREE.Group();
  const ladleMiddle = new THREE.Vector3(0, 0.24, 0);
  const bowl = new THREE.SphereGeometry(LADLE_FOCAL * 2, 32, 12, 0, Math.PI * 2, 0, Math.asin(LADLE / (LADLE_FOCAL * 2))).rotateX(-Math.PI / 2).translate(0, 0, LADLE_FOCAL * 2);
  const glass = createOpticWindow({ surroundings, shape: bowl, rim: LADLE });
  glass.glass.position.copy(ladleMiddle);
  ladle.add(glass.glass, new THREE.Mesh(new THREE.TorusGeometry(LADLE + 0.004, 0.007, 8, 40).translate(0, 0.24, 0.012), steel), rod(new THREE.Vector3(0, -0.05, 0), new THREE.Vector3(0, 0.14, 0.004), 0.012, steel));
  const ladleHome = poseAt('cooker', [-0.78, TABLE + 0.08, 0.26]);
  let screen = false;
  const ladleShow = (outside: boolean, eye: THREE.Vector3): Pose => {
    // Before the child's face; a screen looks down a little, so there it is held lower.
    const place = at(poseAt('cooker', screen ? [-0.02, eye.y - GROUND - 0.21, -0.32] : [0, eye.y - GROUND - 0.06, 0.42]).position.toArray());
    const normal = at(mirrorBetween(eye.clone().sub(place).toArray(), pixi.position.clone().sub(place).toArray()));
    return centred(facing(place, outside ? normal.negate() : normal), ladleMiddle);
  };
  let looking = new THREE.Vector3();
  let outsideNext = false;
  /** No wrist turns half way round, so a twist of the wrist rolls the ladle over in the hand. */
  let flipped = false;
  let twisted = false;
  /** One side has been looked at, so there is another to turn to. */
  let sawOne = false;
  let restingRoll = 0;
  const HOLD_BACK = inRelaxedHand().quaternion.invert();
  const ladleTool = loose({
    id: 'ladle', object: ladle, home: ladleHome, middle: ladleMiddle, size: 0.15,
    adjust: ({ position, quaternion }) => {
      const front = new THREE.Vector3(0, 0, 1).applyQuaternion(quaternion);
      const centre = ladleMiddle.clone().applyQuaternion(quaternion).add(position);
      const best = at(mirrorBetween(looking.clone().sub(centre).toArray(), pixi.position.clone().sub(centre).toArray()));
      const round = Math.abs(off(best, front).right);
      // How far the hand is rolled about the way it points, from how this child held it when the first side was seen.
      const hand = quaternion.clone().multiply(HOLD_BACK);
      const roll = THREE.MathUtils.radToDeg(Math.atan2(new THREE.Vector3(1, 0, 0).applyQuaternion(hand).y, UP.clone().applyQuaternion(hand).y));
      if (!sawOne) restingRoll = roll;
      const rolled = Math.abs(((roll - restingRoll + 540) % 360) - 180);
      const twist = Math.max(round / TWIST, rolled / KEY);
      // A hand that is already turned when the first side is seen has to come back before it can turn the ladle.
      if (!sawOne) twisted = twist > 0.55;
      else if (!twisted && twist > 1) { twisted = true; flipped = !flipped; } else if (twist < 0.55) twisted = false;
      // Nearly right is eased to quite right, so that a shaky hand still finds Pixi.
      const wrong = THREE.MathUtils.radToDeg(front.angleTo(best));
      const ease = THREE.MathUtils.smoothstep(LADLE_EASE - wrong, 0, LADLE_EASE * 0.6);
      quaternion.premultiply(new THREE.Quaternion().slerp(new THREE.Quaternion().setFromUnitVectors(front, best), ease));
      if (flipped) quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(UP, Math.PI));
    },
    sheet: () => { const { position, quaternion } = ladleShow(outsideNext, looking); return { quaternion, position: ladleMiddle.clone().applyQuaternion(quaternion).add(position) }; },
  });
  group.add(dish, stand, rays.object, spot, meet, smoke, steam, bench, card, kettle, ladle, glass.copies);
  glass.look([{ thing: pixi }]);

  const setTable = reachable('cooker', bench, [cardTool, kettleTool, ladleTool], [0.22, 0, 0.02]);
  let turn: number = RANGE[1];
  let goal: number = RANGE[1];
  let warm = 0;
  let from: number | null = null;
  /** The angle of a place round the hinge. */
  const angleOf = (place: THREE.Vector3) => {
    const v = place.clone().sub(dish.position);
    return THREE.MathUtils.radToDeg(Math.atan2(v.dot(axisAt(90)), v.dot(axisAt(0))));
  };
  const round = (hand: { position: THREE.Vector3 }, ray: THREE.Ray, near: boolean) => {
    if (near) return angleOf(hand.position);
    const place = ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(HINGE, dish.position), new THREE.Vector3());
    return place && angleOf(place);
  };
  const dishTool: Tool = {
    id: 'dish', object: dish, grip: holdAt, size: 0.06, click: () => Math.floor(goal / 4),
    fixed: {
      start(hand, ray, kind) { from = round(hand, ray, kind === 'near'); },
      move(hand, ray, kind) {
        const now = round(hand, ray, kind === 'near');
        if (now !== null && from !== null) goal = THREE.MathUtils.clamp(goal + ((now - from + 540) % 360) - 180, ...RANGE);
        from = now ?? from;
      },
    },
  };
  quiet(group);

  function light(stop: number | null): { paths: RayPath[]; spread: number } {
    const exact = dishAt(turn);
    const across = HINGE.toArray();
    let spread = 0;
    const paths = RAYS.map(([u, v]): RayPath => {
      const { hit, out } = dishBounce(exact, across, u * DISH_RADIUS, v * DISH_RADIUS, SUN);
      spread = Math.max(spread, missDistance(hit, out, FOCUS));
      const reach = at(FOCUS).sub(at(hit)).dot(at(out));
      const far = stop === null ? Math.max(0.2, reach + (spread < 0.03 ? 0 : 0.3)) : Math.max(0.02, reach + stop);
      return { points: [at(hit).addScaledVector(at(SUN), 0.8).toArray(), hit, at(hit).addScaledVector(at(out), far).toArray()] };
    });
    return { paths, spread };
  }

  return {
    group,
    tools: ({ step }) => (step === 'aim-dish' ? [dishTool] : step === 'find-focus' ? [cardTool] : step === 'boil-kettle' ? [kettleTool] : step === 'both-sides' ? [ladleTool] : []),
    guide({ step, eye, reached }) {
      if (step === 'aim-dish') return { id: 'dish', thing: grip };
      if (step === 'find-focus') {
        // Anywhere in the light will do to begin with; the smallest spot is for the child to find.
        const [middle, start] = [middleOf(card, cardMiddle), at(FOCUS).addScaledVector(at(SUN), 0.2)];
        const s = middle.clone().sub(at(FOCUS)).dot(at(SUN));
        const inLight = middle.clone().sub(at(FOCUS)).addScaledVector(at(SUN), -s).length() < 0.09 && s > -DISH_FOCAL * 0.85 && s < 0.4;
        return { id: 'card', thing: card, at: inLight ? start : middle, to: start, size: 0.14, near: 0.05 };
      }
      if (step === 'boil-kettle') return { id: 'kettle', thing: kettle };
      if (step !== 'both-sides') return null;
      const show = ladleShow(reached.includes('inside'), eye);
      return { id: reached.length > 0 ? 'other-side' : 'ladle', thing: ladle, at: middleOf(ladle, ladleMiddle), to: ladleMiddle.clone().applyQuaternion(show.quaternion).add(show.position), size: 0.13, near: 0.16 };
    },
    enter({ step, done, eye, screen: flatScreen }, arrived) {
      screen = flatScreen;
      setTable(screen, eye);
      flipped = false;
      looking = eye.clone();
      if (arrived) turn = goal = done('aim-dish') ? 0 : RANGE[1];
      if (done('aim-dish')) goal = 0;
      card.visible = !done('why-focus');
      ladle.visible = done('boil-kettle');
      hands.glide(cardTool, cardTool.loose!.home, arrived ? 0 : 0.35);
      if (step === 'boil-kettle') { put(kettle, kettleTool.loose!.home); warm = 0; } else if (done('boil-kettle')) { put(kettle, atFocus); warm = 1; } else { put(kettle, kettleTool.loose!.home); warm = 0; }
      if (step === 'both-sides') put(ladle, ladleTool.loose!.home);
      outsideNext = false;
    },
    frame(view: View) {
      const { step, dt, time, reached, eye, beat } = view;
      looking = eye.clone();
      sawOne = step === 'both-sides' && reached.length > 0;
      const eased = step === 'aim-dish' && Math.abs(goal) < 4 ? goal * THREE.MathUtils.smoothstep(Math.abs(goal), 2, 4) : goal;
      turn = reducedMotion ? eased : approach(turn, eased, dt * 90);
      dish.quaternion.setFromRotationMatrix(basis(turn));
      let live = {};
      let stop: number | null = null;
      smoke.visible = spot.visible = false;
      if (step === 'find-focus') {
        // Once found, the card rests at the hot spot, so that a late press cannot slide it away from the result.
        if (view.settled && hands.held !== cardTool && !hands.gliding() && middleOf(card, cardMiddle).distanceTo(at(FOCUS)) > 0.01) hands.glide(cardTool, cardAt(0), 0.25);
        const centre = middleOf(card, cardMiddle).sub(at(FOCUS));
        const s = centre.dot(at(SUN));
        const side = centre.addScaledVector(at(SUN), -s).length();
        const wide = Math.max(0.012, (DISH_RADIUS * Math.abs(s)) / DISH_FOCAL);
        const facingLight = Math.abs(frontOf(card).dot(at(SUN)));
        if (side < 0.09 && s > -DISH_FOCAL * 0.85 && s < 0.4 && facingLight > 0.2) {
          stop = s;
          spot.visible = true;
          const n = frontOf(card);
          // The spot lies where the middle of the light meets the card.
          const along = middleOf(card, cardMiddle).sub(at(FOCUS)).dot(n) / at(SUN).dot(n);
          const towardsChild = n.dot(eye.clone().sub(card.position)) > 0 ? 1 : -1;
          put(spot, facing(at(FOCUS).addScaledVector(at(SUN), along).addScaledVector(n, 0.006 * towardsChild), n));
          spot.scale.setScalar(Math.min(0.1, wide));
          const found = Math.abs(s) < 0.05;
          smoke.visible = found;
          smoke.position.copy(spot.position);
          live = found ? { goal: 'smallest', hold: 0.8 } : { hint: s < 0 ? 'near' : 'far' };
        } else live = { hint: hands.held ? 'outside' : undefined };
      }
      const { paths, spread } = light(stop);
      const gathered = spread < 0.03;
      // In the reason, first the side-by-side rays, then where the dish sends them.
      rays.object.visible = step !== 'both-sides' && step !== '';
      rays.setPaths(step === 'why-focus' && beat === 0 ? paths.map(path => ({ ...path, reach: 1 })) : paths);
      rays.update(time, reducedMotion);
      meet.visible = rays.object.visible && stop === null && !(step === 'why-focus' && beat === 0) && step !== 'boil-kettle';
      meet.scale.setScalar(gathered ? 0.026 : Math.min(0.2, spread));
      (meet.material as THREE.MeshBasicMaterial).opacity = gathered ? 1 : 0.16;
      if (step === 'aim-dish') live = gathered ? { goal: 'gathered', hold: 0.6 } : { hint: goal > 0 ? 'high' : 'low' };
      if (step === 'boil-kettle') {
        const near = middleOf(kettle, kettleMiddle).distanceTo(at(FOCUS)) < (hands.held === kettleTool ? 0.09 : 0.16);
        if (near && hands.held !== kettleTool && !hands.gliding()) hands.glide(kettleTool, atFocus, 0.15);
        warm = THREE.MathUtils.clamp(warm + (near ? dt / 2.6 : -dt / 2), 0, 1);
        live = warm >= 1 ? { goal: 'boiled', hold: 0.3 } : { hint: near ? 'heating' : hands.held || kettle.position.distanceTo(kettleTool.loose!.home.position) > 0.05 ? 'cold' : undefined };
      }
      heat.color.set(0x4a2b22).lerp(new THREE.Color(0xff6b00), warm);
      steam.visible = warm > 0.55 && kettle.visible;
      steam.position.copy(middleOf(kettle, new THREE.Vector3(0.1, -0.05, 0)));
      steam.scale.setScalar((warm - 0.4) * (reducedMotion ? 1.5 : 1.5 + 0.2 * Math.sin(time * 9)));
      if (warm > 0.7 && !reducedMotion) kettle.rotation.z = 0.02 * Math.sin(time * 34) * (warm - 0.6);
      if (ladle.visible) {
        const normal = frontOf(ladle);
        const centre = middleOf(ladle, ladleMiddle);
        const outside = eye.clone().sub(centre).dot(normal) < 0;
        const optic: Optic = { kind: 'mirror', centre: centre.toArray(), towards: (outside ? normal.negate() : normal).toArray(), power: (outside ? -1 : 1) / LADLE_FOCAL };
        glass.update(optic);
        glass.copies.visible = true;
        if (step === 'both-sides') {
          const away = seenAt(optic, eye.toArray(), pixi.position.toArray());
          const which = outside ? 'outside' : 'inside';
          outsideNext = reached.includes('inside');
          const good = away !== null && away < LADLE * 0.8 && centre.distanceTo(eye) < 0.95 && centre.distanceTo(eye) > 0.24;
          live = good && !reached.includes(which) ? { goal: which, hold: 1 } : { hint: hands.held && good ? 'turn' : hands.held ? 'show' : undefined };
        }
      } else glass.copies.visible = false;
      return live;
    },
    press(button, { step, eye }) {
      if (step === 'aim-dish') goal = THREE.MathUtils.clamp(goal + (button === 'up' ? 6 : -6), ...RANGE);
      if (step === 'find-focus') {
        const s = middleOf(card, cardMiddle).sub(at(FOCUS)).dot(at(SUN));
        const inLight = middleOf(card, cardMiddle).sub(at(FOCUS)).addScaledVector(at(SUN), -s).length() < 0.09;
        hands.glide(cardTool, cardAt(inLight ? THREE.MathUtils.clamp(s + (button === 'left' ? -0.06 : 0.06), -0.26, 0.24) : -0.18), 0.2);
      }
      if (step === 'boil-kettle') hands.glide(kettleTool, PLACES[button] ?? atFocus);
      if (step === 'both-sides') hands.glide(ladleTool, ladleShow(button === 'outside', eye));
    },
    solve({ step, eye }) {
      if (step === 'aim-dish') goal = 0;
      if (step === 'find-focus') hands.glide(cardTool, cardAt(0));
      if (step === 'boil-kettle') { hands.glide(kettleTool, atFocus); warm = 1; }
      if (step === 'both-sides') hands.glide(ladleTool, ladleShow(true, eye));
    },
    dispose() { rays.dispose(); glass.dispose(); },
  };
}
