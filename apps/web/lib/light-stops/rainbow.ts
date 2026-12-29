import * as THREE from 'three';
import type { Pose, Tool } from '../hands/handTools';
import { BOW_INSIDE, BOW_OUTSIDE, beside, GROUND, SPECTRUM, SPOTS, SUNLIGHT } from '../lightPlaces';
import { createLightRays, type RayPath } from '../optics/lightRays';
import { createRainbowRing } from '../optics/rainbowRing';
import { dropPath, type Vec3 } from '../optics/rays';
import { createMist } from './mist';
import { at, between as stretch, cardAt, COLOURS, flat, loose, onSheet, paint, poseAt, put, quiet, rod, UP, type LightStop, type StopTools, type View } from './parts';

/** This many degrees from the shadow it is in view. A screen shows less to the sides than a headset. */
const FACING = (screen: boolean) => (screen ? 12 : 38);
/** Degrees clockwise from north to the point opposite the sun, where the child's own shadow falls. */
const SHADOW_HEADING = THREE.MathUtils.radToDeg(Math.atan2(SUNLIGHT[0], -SUNLIGHT[2]));
const SIDE = new THREE.Vector3().crossVectors(at(SUNLIGHT), UP).normalize();
const TOP = new THREE.Vector3().crossVectors(SIDE, at(SUNLIGHT)).normalize();
const STEPS = 72;
/** Enough of the arch to know it is a rainbow. */
const ENOUGH = 38;
const DISTANCE = 2.1;
const NOZZLE = new THREE.Vector3(0, 0.1, -0.07);
const between = (from: number, to: number) => ((to - from + 540) % 360) - 180;

/** The drawing spreads the colours about ten times wider than life. */
const drawnIndex = (colour: number) => 1.33 + (0.13 * (6 - colour)) / 6;

export function createRainbowStop({ reducedMotion, hands, turn }: StopTools): LightStop {
  const group = new THREE.Group();
  const [blue, white, orange, ink] = [paint(0x2fb6c8), paint(COLOURS.white), paint(COLOURS.orange), paint(COLOURS.ink)];
  const bottle = new THREE.Group();
  bottle.add(
    new THREE.Mesh(new THREE.LatheGeometry([[0, -0.16], [0.042, -0.16], [0.045, -0.14], [0.045, -0.06], [0.022, -0.02], [0.018, 0.05]].map(([r, h]) => new THREE.Vector2(r, h)), 18), blue),
    new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.035, 0.11).translate(0, 0.085, -0.015), white),
    new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.03, 10).rotateX(Math.PI / 2).translate(0, 0.095, -0.075), orange),
    new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.055, 0.012).rotateX(0.35).translate(0, 0.045, -0.05), orange),
  );
  const mist = createMist();
  // The child's own shadow on the grass: it always points straight away from the sun.
  const shape = new THREE.Shape();
  // One arm is up, holding the bottle.
  const arm = new THREE.Shape([[0.2, 2.25], [0.62, 2.72], [0.58, 2.98], [0.6, 3.2], [0.74, 3.2], [0.76, 2.98], [0.78, 2.66], [0.3, 1.95]].map(([x, y]) => new THREE.Vector2(x!, y!)));
  const other = new THREE.Shape([[-0.2, 2.3], [-0.5, 1.75], [-0.42, 1.3], [-0.3, 1.34], [-0.34, 1.72], [-0.16, 2.0]].map(([x, y]) => new THREE.Vector2(x!, y!)));
  shape.moveTo(-0.1, 0);
  shape.bezierCurveTo(-0.2, 1, -0.34, 1.7, -0.28, 2.3);
  shape.bezierCurveTo(-0.24, 2.55, -0.08, 2.5, -0.07, 2.62);
  shape.bezierCurveTo(-0.26, 2.75, -0.24, 3.2, 0, 3.22);
  shape.bezierCurveTo(0.24, 3.2, 0.26, 2.75, 0.07, 2.62);
  shape.bezierCurveTo(0.08, 2.5, 0.24, 2.55, 0.28, 2.3);
  shape.bezierCurveTo(0.34, 1.7, 0.2, 1, 0.1, 0);
  const shadow = new THREE.Mesh(new THREE.ShapeGeometry([shape, arm, other], 12).rotateX(-Math.PI / 2), flat(0x0b1430, { transparent: true, opacity: 0.62, depthWrite: false }));
  shadow.renderOrder = 2;
  // On the grass, while the shadow is out of sight: which way to turn for it.
  const pointer = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape([[-0.09, -0.4], [0.09, -0.4], [0.09, 0.05], [0.26, 0.05], [0, 0.42], [-0.26, 0.05], [-0.09, 0.05]].map(([x, y]) => new THREE.Vector2(x!, y!)))).rotateX(-Math.PI / 2), flat(0xffc300));
  const rim = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape([[-0.13, -0.44], [0.13, -0.44], [0.13, 0.01], [0.345, 0.01], [0, 0.5], [-0.345, 0.01], [-0.13, 0.01]].map(([x, y]) => new THREE.Vector2(x!, y!)))).rotateX(-Math.PI / 2).translate(0, -0.006, 0), flat(0x160a33));
  const turnMark = new THREE.Group();
  turnMark.add(rim, pointer);

  const bow = createRainbowRing({ distance: DISTANCE, opacity: 1, arc: [0, 180] });
  bow.renderOrder = 9;
  const shades = bow.geometry.getAttribute('color') as THREE.BufferAttribute;
  const full = Float32Array.from({ length: shades.count }, (_, i) => shades.getW(i));
  const painted = new Float32Array(STEPS + 1);
  const colourBow = () => {
    for (let i = 0; i < shades.count; i += 1) {
      const k = i % (STEPS + 1);
      const soft = (painted[Math.max(0, k - 1)]! + painted[k]! * 2 + painted[Math.min(STEPS, k + 1)]!) / 4;
      shades.setW(i, Math.min(1, full[i]! * 1.3) * soft);
    }
    shades.needsUpdate = true;
  };

  // One drop, cut open, on a dark card. Flat: x to the right, y up, sunlight coming down from the left.
  const card = new THREE.Group();
  put(card, poseAt('rainbow', [0, 1.4, 1.6]));
  const solid = { depthTest: false, transparent: true } as const;
  const stack = (mesh: THREE.Object3D, order: number, parent: THREE.Object3D = card) => { mesh.traverse(node => { node.renderOrder = order; }); parent.add(mesh); return mesh; };
  stack(new THREE.Mesh(new THREE.CircleGeometry(0.68, 60).scale(1.1, 0.88, 1), flat(0x0b1b3a, solid)), 40);
  const one = new THREE.Group();
  const many = new THREE.Group();
  card.add(one, many);
  const SCALE = 0.33;
  one.position.set(0.12, 0.05, 0);
  const slant: Vec3 = [Math.cos(0.4538), -Math.sin(0.4538), 0];
  const paths = SPECTRUM.map((_colour, i) => dropPath(slant, 0.86, drawnIndex(i)));
  const small = (v: Vec3): Vec3 => [v[0] * SCALE, v[1] * SCALE, 0];
  const entry = paths[3]!.points[0]!;
  stack(new THREE.Mesh(new THREE.CircleGeometry(SCALE, 64), flat(0x2c7fb8, solid)), 41, one);
  stack(new THREE.Mesh(new THREE.TorusGeometry(SCALE, 0.007, 8, 72), flat(0xdff4ff, solid)), 42, one);
  const overlay = (pieces: number, radius: number, gap: number) => {
    const rays = createLightRays({ pieces, radius, arrows: 60, gap });
    rays.object.traverse(node => {
      node.renderOrder += 43;
      const { material } = node as THREE.Mesh;
      if (material) Object.assign(material, solid);
    });
    return rays;
  };
  const rays = overlay(28, 0.006, 0.17);
  one.add(rays.object);
  // Three drops at three heights send three colours to one eye.
  const fan = overlay(8, 0.006, 0.2);
  many.add(fan.object);
  const drops = [[0.36, 0.34, 6], [0.4, 0.06, 3], [0.36, -0.2, 0]] as const;
  for (const [x, y] of drops) stack(new THREE.Mesh(new THREE.CircleGeometry(0.06, 30), flat(0x2c7fb8, solid)), 41, many).position.set(x, y, 0);
  const eye = new THREE.Group();
  eye.add(new THREE.Mesh(new THREE.CircleGeometry(0.075, 30).scale(1, 0.62, 1), flat(0xffffff, solid)), new THREE.Mesh(new THREE.CircleGeometry(0.034, 24).translate(0.016, 0, 0), flat(0x160a33, solid)));
  stack(eye, 47, many).position.set(-0.46, -0.3, 0);

  // Seven colours on a wheel with a handle.
  const spinner = new THREE.Group();
  const [spinAt] = [beside('rainbow', [0, 1.2, 0.62])];
  put(spinner, poseAt('rainbow', [0, 1.2, 0.62], 0, -14));
  const disc = new THREE.CircleGeometry(0.17, 84).toNonIndexed();
  const wedges = disc.getAttribute('position').count / 3;
  const tints = SPECTRUM.map(colour => new THREE.Color(colour));
  const pale = new THREE.Color(0.87, 0.87, 0.84);
  const wheelShades = new THREE.Float32BufferAttribute(new Float32Array(wedges * 9), 3);
  disc.setAttribute('color', wheelShades);
  let shown = -1;
  const mix = (blur: number) => {
    if (Math.abs(blur - shown) < 0.004) return;
    shown = blur;
    const tint = new THREE.Color();
    for (let i = 0; i < wedges * 3; i += 1) {
      tint.copy(tints[Math.floor((Math.floor(i / 3) / wedges) * 7)]!).lerp(pale, blur);
      wheelShades.setXYZ(i, tint.r, tint.g, tint.b);
    }
    wheelShades.needsUpdate = true;
  };
  mix(0);
  const face = new THREE.Group();
  const knob = new THREE.Mesh(new THREE.CapsuleGeometry(0.017, 0.05, 4, 10).rotateX(Math.PI / 2).translate(0, 0.13, 0.035), orange);
  face.add(new THREE.Mesh(disc, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })), knob);
  spinner.add(face, new THREE.Mesh(new THREE.TorusGeometry(0.176, 0.01, 8, 48), ink), new THREE.Mesh(new THREE.CircleGeometry(0.175, 40).rotateY(Math.PI).translate(0, 0, -0.006), ink));
  const pole = rod(at(spinAt).setY(GROUND), at(spinAt).add(new THREE.Vector3(0, -0.17, 0)), 0.02, ink);
  const holderPole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.84, 14).translate(0, 0.42, 0), ink);
  group.add(bottle, mist.object, shadow, turnMark, bow, card, spinner, pole, holderPole);

  let speed = 0;
  let angle = 0;
  let handAngle: number | null = null;
  let since = 0;
  const round = (place: THREE.Vector3) => {
    const local = place.clone().sub(spinner.position).applyQuaternion(spinner.quaternion.clone().invert());
    return Math.atan2(local.y, local.x);
  };
  const wheelAngle = (hand: { position: THREE.Vector3 }, ray: THREE.Ray, near: boolean) => {
    if (near) return round(hand.position);
    const place = ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1).applyQuaternion(spinner.quaternion), spinner.position), new THREE.Vector3());
    return place && round(place);
  };
  const spinTool: Tool = {
    id: 'colour-wheel', object: spinner, grip: new THREE.Vector3(0, 0, 0.03), size: 0.18, click: () => Math.floor(angle / 0.8),
    fixed: {
      start(hand, ray, kind) { handAngle = wheelAngle(hand, ray, kind === 'near'); since = 0; },
      move(hand, ray, kind) {
        const now = wheelAngle(hand, ray, kind === 'near');
        if (now === null || handAngle === null) { handAngle = now; return; }
        const step = Math.atan2(Math.sin(now - handAngle), Math.cos(now - handAngle));
        handAngle = now;
        angle += step;
        since += step;
      },
    },
  };
  /** The bottle's stand comes round with a child who turns, so the bottle is always at hand. */
  let stoodAt: { x: number; z: number; heading: number } | null = null;
  let turnedFor = 0;
  let onScreen = false;
  const home = (): Pose => {
    if (!stoodAt) return poseAt('side', [0.34, 1.02, 0.46]);
    // A screen does not see what stands close below the eyes, so there the bottle is farther ahead.
    const [aside, ahead, up] = onScreen ? [0.27, 1.3, 1.15] : [0.34, 0.46, 1.02];
    const way = THREE.MathUtils.degToRad(stoodAt.heading);
    const [s, c] = [Math.sin(way), Math.cos(way)];
    return { position: new THREE.Vector3(stoodAt.x + aside * c + ahead * s, GROUND + up, stoodAt.z + aside * s - ahead * c), quaternion: new THREE.Quaternion().setFromAxisAngle(UP, -way) };
  };
  const spraying = { left: 0, sweep: false, time: 0 };
  let plain = 0;
  const bottleTool = loose({
    id: 'spray-bottle', object: bottle, home: home(), size: 0.1, grip: new THREE.Vector3(0, -0.02, 0), inHand: { position: new THREE.Vector3(0, -0.02, 0), quaternion: new THREE.Quaternion() },
    // On a screen the bottle sits at the bottom of the view and points at the pointer.
    drag: ray => {
      const right = new THREE.Vector3().crossVectors(ray.direction, UP).normalize();
      bottle.position.copy(ray.origin).addScaledVector(new THREE.Vector3(ray.direction.x, 0, ray.direction.z).normalize(), 0.62).addScaledVector(right, 0.1).add(new THREE.Vector3(0, -0.24, 0));
      const place = onSheet(ray, ray.origin.clone().addScaledVector(ray.direction, 1.9)) ?? ray.at(1.9, new THREE.Vector3());
      bottle.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(bottle.position, place, UP));
    },
  });
  quiet(group);

  const count = () => painted.reduce((sum, value) => sum + (value > 0.5 ? 1 : 0), 0);
  /** What is out of the picture cannot be painted: an upright phone shows only about 45 of the 180 degrees. */
  const enough = ({ screen, inView, eye }: View) => {
    if (!screen || !inView) return ENOUGH;
    const ring = THREE.MathUtils.degToRad((BOW_INSIDE + BOW_OUTSIDE) / 2);
    let seen = 0;
    for (let i = 0; i <= STEPS; i += 1) {
      const along = (i / STEPS) * Math.PI;
      if (inView(eye.clone().addScaledVector(at(SUNLIGHT), Math.cos(ring)).addScaledVector(SIDE, Math.cos(along) * Math.sin(ring)).addScaledVector(TOP, Math.sin(along) * Math.sin(ring)))) seen += 1;
    }
    return THREE.MathUtils.clamp(Math.round(seen * 0.8), 8, ENOUGH);
  };
  const fill = () => { for (let i = 8; i <= STEPS - 8; i += 1) painted[i] = 1; colourBow(); };

  return {
    group,
    tools: ({ step }) => (step === 'spray-side' || step === 'paint-bow' ? [bottleTool] : step === 'mix-colours' ? [spinTool] : []),
    guide({ step, heading, screen }) {
      // First the turn, which has an arrow of its own on the grass; then the bottle.
      if (step === 'paint-bow' && Math.abs(between(heading, SHADOW_HEADING)) > FACING(screen)) return { id: 'turn', thing: null };
      if (step === 'spray-side' || step === 'paint-bow') return { id: 'bottle', thing: bottle };
      return step === 'mix-colours' ? { id: 'wheel', thing: knob } : null;
    },
    enter({ step, done, eye: viewer, screen }, arrived) {
      cardAt(card, 'rainbow', [0, 1.4, 1.6], viewer, screen);
      const wheelAt = at(spinAt).add(new THREE.Vector3(0, screen ? 0 : THREE.MathUtils.clamp((viewer.y - GROUND - 1.5) * 0.7, -0.35, 0.1), 0));
      spinner.position.copy(wheelAt);
      stretch(pole, wheelAt.clone().setY(GROUND), wheelAt.clone().add(new THREE.Vector3(0, -0.17, 0)));
      const made = done('paint-bow');
      if (arrived) {
        stoodAt = null;
        bottleTool.loose!.home = home();
        put(bottle, home());
        mist.clear();
        painted.fill(0);
        colourBow();
        plain = 0;
        speed = 0;
      }
      if (made) fill();
      const wet = !done('why-colours');
      bottle.visible = holderPole.visible = wet && !made;
      holderPole.position.copy(home().position).setY(GROUND);
      spinner.visible = pole.visible = done('why-colours');
      spraying.left = 0;
    },
    frame(view: View) {
      const { step, eye: viewer, heading, dt, time, beat, done, screen } = view;
      const active = step === 'spray-side' || step === 'paint-bow';
      shadow.visible = !done('why-colours') && step !== 'why-colours';
      const from180 = THREE.MathUtils.degToRad(SHADOW_HEADING);
      // A screen cannot look down at the feet, so there the shadow starts a little ahead.
      const ahead = screen ? 1.9 : 0;
      shadow.position.set(viewer.x + Math.sin(from180) * ahead, GROUND + 0.02, viewer.z - Math.cos(from180) * ahead);
      const toShadow = between(heading, SHADOW_HEADING);
      turnMark.visible = step === 'paint-bow' && !view.settled && Math.abs(toShadow) > FACING(screen);
      if (turnMark.visible) {
        const facing = THREE.MathUtils.degToRad(heading);
        turnMark.position.set(viewer.x + Math.sin(facing) * 2.7, GROUND + 0.05, viewer.z - Math.cos(facing) * 2.7);
        turnMark.rotation.y = -facing - Math.sign(toShadow) * (Math.PI / 2);
      }
      shadow.rotation.y = -THREE.MathUtils.degToRad(SHADOW_HEADING);
      shadow.scale.z = Math.max(0.5, (viewer.y - GROUND) / 1.5);
      bow.position.copy(viewer);
      bow.visible = step !== 'why-colours';
      let live = {};
      const front = stoodAt?.heading ?? SPOTS.side.facing;
      const follows = screen ? step === 'paint-bow' && spraying.left <= 0 && Math.abs(between(front, heading)) > 6 : Math.abs(between(front, heading)) > 55;
      turnedFor = active && hands.held !== bottleTool && follows ? turnedFor + dt : 0;
      if (turnedFor > (screen ? 0.3 : 0.7)) {
        turnedFor = 0;
        onScreen = screen;
        stoodAt = { x: viewer.x, z: viewer.z, heading };
        bottleTool.loose!.home = home();
        holderPole.position.copy(home().position).setY(GROUND);
        hands.glide(bottleTool, home());
      }
      spraying.time += dt;
      const auto = spraying.left > 0;
      if (auto) {
        spraying.left = Math.max(0, spraying.left - dt);
        // The buttons sweep the bottle along the arch, or straight ahead when the sun is at the side.
        const along = THREE.MathUtils.degToRad(20 + 140 * (1 - spraying.left / 3));
        const ring = THREE.MathUtils.degToRad((BOW_INSIDE + BOW_OUTSIDE) / 2);
        const way = spraying.sweep ? at(SUNLIGHT).multiplyScalar(Math.cos(ring)).addScaledVector(SIDE, Math.cos(along) * Math.sin(ring)).addScaledVector(TOP, Math.sin(along) * Math.sin(ring))
          : new THREE.Vector3(Math.sin(THREE.MathUtils.degToRad(heading)), 0.05, -Math.cos(THREE.MathUtils.degToRad(heading)));
        bottle.position.copy(viewer).addScaledVector(new THREE.Vector3(way.x, 0, way.z).normalize(), 0.5).add(new THREE.Vector3(0, -0.3, 0));
        bottle.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(bottle.position, viewer.clone().addScaledVector(way, 1.9), UP));
      }
      const pressing = active && (auto || (hands.held === bottleTool && hands.working));
      const [from, way] = [NOZZLE.clone().applyQuaternion(bottle.quaternion).add(bottle.position), new THREE.Vector3(0, 0, -1).applyQuaternion(bottle.quaternion)];
      if (pressing) mist.spray(from, way, dt);
      mist.update(dt, typeof window === 'undefined' ? 900 : window.innerHeight * Math.min(2, window.devicePixelRatio));
      if (active) {
        const seen = from.clone().addScaledVector(way, 1.8).sub(viewer).normalize();
        const opened = THREE.MathUtils.radToDeg(seen.angleTo(at(SUNLIGHT)));
        const behind = Math.abs(between(heading, SHADOW_HEADING)) < 40;
        const coloured = opened > BOW_INSIDE - 9 && opened < BOW_OUTSIDE + 9 && seen.y > -0.02;
        if (pressing && coloured) {
          // The spray is wide, so it wets a stretch of the arch at once.
          const place = (THREE.MathUtils.radToDeg(Math.atan2(seen.dot(TOP), seen.dot(SIDE))) / 180) * STEPS;
          let fresh = false;
          for (let i = 0; i <= STEPS; i += 1) if (Math.abs(i - place) < 4.5 && painted[i]! < 1) { painted[i] = Math.min(1, painted[i]! + dt * 5); fresh = true; }
          if (fresh) colourBow();
        }
        if (pressing && !coloured) plain += dt;
        if (step === 'spray-side') live = plain > 0.9 ? { goal: 'mist', hold: 0.5 } : { hint: hands.held && !pressing ? 'squeeze' : undefined };
        // Finished only while the bow is in front of the child to be seen.
        else if (count() >= enough(view) && !auto && Math.abs(between(heading, SHADOW_HEADING)) < 55) live = { goal: 'bow', hold: 0.5 };
        else live = { hint: !behind ? 'turn' : pressing && coloured ? 'more' : pressing ? (opened < BOW_INSIDE ? 'higher' : 'lower') : 'spray' };
      }
      card.visible = step === 'why-colours';
      if (card.visible) {
        one.visible = beat < 4;
        many.visible = beat >= 4;
        const inwards: RayPath = { points: [small([entry[0] - slant[0] * 1.55, entry[1] - slant[1] * 1.55, 0]), small(entry)], width: 1.5 };
        const legs = [0, 1, 2, 3.2, 3.2][beat]!;
        rays.setPaths([inwards, ...(beat === 0 ? [] : paths.map(({ points, out }, i): RayPath => {
          const last = points[2]!;
          return { points: [...points, [last[0] + out[0] * 1.15, last[1] + out[1] * 1.15, 0] as Vec3].map(small), reach: legs, colour: SPECTRUM[i], width: 0.5 };
        }))]);
        fan.setPaths(drops.flatMap(([x, y, colour]): RayPath[] => [
          { points: [[x - 0.42, y + 0.205, 0], [x - 0.04, y + 0.02, 0]], width: 0.7 }, { points: [[x, y - 0.02, 0], [-0.4, -0.29, 0]], colour: SPECTRUM[colour] },
        ]));
        rays.update(time, reducedMotion);
        fan.update(time, reducedMotion);
      }
      if (spinner.visible) {
        const spin = hands.held === spinTool;
        if (spin && dt > 0) {
          const now = since / dt;
          since = 0;
          // The wheel keeps its fastest speed for a while, as a heavy wheel does.
          if (Math.abs(now) > Math.abs(speed) || Math.sign(now) !== Math.sign(speed)) speed += (THREE.MathUtils.clamp(now, -24, 24) - speed) * Math.min(1, dt * 8);
        } else angle += speed * dt;
        // Once mixed, it keeps going, so the pale disc stays to be looked at.
        speed = done('mix-colours') ? Math.max(12, Math.abs(speed)) : speed * Math.exp(-dt * 0.35);
        const fast = Math.abs(speed);
        face.rotation.z = fast > 9 ? (face.rotation.z + Math.sign(speed) * dt * 2) : angle;
        if (fast <= 9) face.rotation.z = angle;
        mix(THREE.MathUtils.smoothstep(fast, 3, 8.5));
        if (step === 'mix-colours') live = fast > 7 ? { goal: 'mixed', hold: 0.8 } : { hint: spin ? 'slow' : undefined };
      }
      return live;
    },
    press(button, { step, heading }) {
      if (button === 'left' || button === 'right') {
        const by = button === 'right' ? 30 : -30;
        // The last press goes all the way, so the shadow stands in the middle even on a narrow screen.
        const left = between(heading + by, SHADOW_HEADING);
        turn(step === 'paint-bow' && Math.abs(left) < 45 && Math.abs(left) < Math.abs(between(heading, SHADOW_HEADING)) ? by + left : by);
      }
      if (button === 'spray') {
        spraying.left = 3;
        spraying.sweep = step === 'paint-bow' && Math.abs(between(heading, SHADOW_HEADING)) < 40;
      }
      if (button === 'spin') speed = Math.min(16, Math.abs(speed) + 5);
    },
    solve({ step }) {
      if (step === 'paint-bow') fill();
      if (step === 'mix-colours') speed = 14;
    },
    dispose() { mist.dispose(); rays.dispose(); fan.dispose(); },
  };
}
