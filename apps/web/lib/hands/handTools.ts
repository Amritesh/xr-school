/**
 * Things a child can hold. A held thing sits in the hand by its handle, so turning the wrist turns the thing.
 * A controller, a mouse and a finger are all "hands": each has a place and a direction. Works near (reach out and
 * take it) and far (point at it and it comes to the hand), with either hand, by trigger or grip.
 */
import * as THREE from 'three';

export interface Pose { readonly position: THREE.Vector3; readonly quaternion: THREE.Quaternion }
export type HandKind = 'near' | 'far' | 'screen';

export interface Tool {
  readonly id: string;
  /** Moved in world space, so its parent must not be turned, moved or scaled. */
  readonly object: THREE.Object3D;
  /** Middle of the part to take hold of, from the object's own origin. */
  readonly grip: THREE.Vector3;
  /** How big that part looks, in metres. The hand may miss it by a little more. */
  readonly size: number;
  /** How large the ring round its handle is, when that must differ from its size. */
  readonly mark?: number;
  /** Set for a loose thing: how it sits in the hand, by its handle, and where it waits. */
  readonly loose?: {
    readonly inHand: Pose; home: Pose;
    /** Last word on how it sits, while held by a controller: may turn it round, or ease it onto what it is aimed at. */
    readonly adjust?: (pose: { position: THREE.Vector3; quaternion: THREE.Quaternion }) => void;
  };
  /** Set for a thing fixed in place, such as a wheel: it follows the hand in its own way. */
  readonly fixed?: { start(hand: Pose, ray: THREE.Ray, kind: HandKind): void; move(hand: Pose, ray: THREE.Ray, kind: HandKind): void };
  /** On a screen there is no wrist, so a thing may follow the pointer in its own way. */
  readonly drag?: (ray: THREE.Ray) => void;
  /** Called as it is taken. */
  readonly taken?: (kind: HandKind) => void;
  /** A short buzz each time this number changes while held. */
  readonly click?: () => number;
}

/** Reaching this much past a thing's edge still takes it, in metres; pointing may miss it by this angle. */
export const REACH_PAST = 0.08;
export const POINT_CONE = THREE.MathUtils.degToRad(5);
export const POINT_FAR = 12;
/** A thing let go farther than this from the child goes back to where it waits. */
export const KEEP_WITHIN = 0.95;
/** A thing put down behind the child or under the table for this long goes back too. */
export const LOST_SECONDS = 2;
const LOST_ANGLE = THREE.MathUtils.degToRad(75);
const LOST_BELOW = 0.18;
/** Pointing this close to a handle, in metres, means the thing itself and not a button behind it. */
const RIGHT_ON = 0.05;
/** Metres from the edge of a thing: this near, the hand is on it. */
const ON_IT = 0.02;
/** Squeezing this long before the hand gets there still takes the thing. */
const EARLY_SECONDS = 0.5;
const PULL_SECONDS = 0.18;
/** Metres a second. A hand flying faster than this is still on its way, and what it passes is not what it wants. */
const ON_ITS_WAY = 0.6;
const ARRIVED = 0.35;

type Button = 'select' | 'squeeze' | 'press';
interface Hand {
  readonly id: string;
  readonly space: THREE.XRTargetRaySpace | null;
  readonly pose: { position: THREE.Vector3; quaternion: THREE.Quaternion };
  readonly ray: THREE.Ray;
  hover: Tool | null;
  trigger: boolean;
  pad: Gamepad | null;
  /** A squeeze that found nothing yet. */
  early: { button: Button; left: number } | null;
  speed: number;
  readonly was: THREE.Vector3;
}
interface Held {
  readonly tool: Tool;
  readonly hand: Hand;
  readonly button: Button;
  readonly kind: HandKind;
  readonly offset: { position: THREE.Vector3; quaternion: THREE.Quaternion };
  readonly from: { position: THREE.Vector3; quaternion: THREE.Quaternion };
  pull: number;
  depth: number;
  click: number | undefined;
}
interface Glide { readonly tool: Tool; readonly from: Pose; readonly to: Pose; t: number; readonly seconds: number }

const AHEAD = new THREE.Vector3(0, 0, -1);
const scratch = new THREE.Vector3();
const ease = (t: number) => t * t * (3 - 2 * t);
export const gripOf = (tool: Tool, out = new THREE.Vector3()) => out.copy(tool.grip).applyQuaternion(tool.object.quaternion).add(tool.object.position);

/** The best thing for this hand to take: the nearest within reach, or else the one it points at most exactly. */
export function pick(tools: readonly Tool[], hand: Pose, ray: THREE.Ray, kind: 'controller' | 'screen'): { tool: Tool; kind: HandKind } | null {
  let best: { tool: Tool; kind: HandKind; score: number } | null = null;
  for (const tool of tools) {
    const at = gripOf(tool, scratch);
    if (kind === 'controller') {
      const gap = at.distanceTo(hand.position) - tool.size;
      if (gap < REACH_PAST && (!best || best.kind !== 'near' || gap < best.score)) best = { tool, kind: 'near', score: gap };
    }
    if (best?.kind === 'near') continue;
    const far = at.distanceTo(ray.origin);
    if (far > POINT_FAR) continue;
    const off = at.sub(ray.origin).angleTo(ray.direction) - Math.atan(tool.size / Math.max(far, 0.05));
    if (off < (kind === 'screen' ? POINT_CONE / 3 : POINT_CONE) && (!best || off < best.score)) best = { tool, kind: kind === 'screen' ? 'screen' : 'far', score: off };
  }
  return best && { tool: best.tool, kind: best.kind };
}

export interface HandsOptions {
  readonly camera: THREE.Camera;
  readonly controllers: readonly THREE.XRTargetRaySpace[];
  readonly reducedMotion: boolean;
  /** How far along this ray a panel stands in the way, or null. Things beyond it cannot be pointed at. */
  panel?(ray: THREE.Ray): number | null;
  /**
   * How far along this ray a live button is, or null. The trigger is for whichever is nearer, the button or a thing right
   * in front of it. Zero puts the button first, even with a thing at hand. The grip always takes things.
   */
  button?(ray: THREE.Ray): number | null;
  /** On a screen: false for a place that is off the page or behind a panel. A thing left there goes back to where it waits. */
  seen?(place: THREE.Vector3): boolean;
  onTake?(tool: Tool): void;
  onLetGo?(tool: Tool): void;
}

export function createHands({ camera, controllers, reducedMotion, panel, button: onButton, seen, onTake, onLetGo }: HandsOptions) {
  let tools: readonly Tool[] = [];
  let held: Held | null = null;
  const glides = new Map<Tool, Glide>();
  /** How long each thing has been out of the child's sight. */
  const adrift = new Map<Tool, number>();
  const hand = (id: string, space: THREE.XRTargetRaySpace | null): Hand => ({
    id, space, pose: { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() }, ray: new THREE.Ray(), hover: null, trigger: false, pad: null, early: null, speed: 0, was: new THREE.Vector3(Infinity, 0, 0),
  });
  const sides = controllers.map((space, i) => hand(`controller-${i}`, space));
  const screen = hand('screen', null);
  const pointer = new THREE.Vector2();
  const caster = new THREE.Raycaster();

  const buzz = (who: Hand, strength: number, ms: number) => {
    const actuator = who.pad?.hapticActuators?.[0] as unknown as { pulse?: (strength: number, ms: number) => Promise<unknown> } | undefined;
    void actuator?.pulse?.(strength, ms)?.catch?.(() => undefined);
  };
  /** False while the controller cannot be seen, when nothing may move. */
  function locate(who: Hand): boolean {
    if (!who.space) {
      caster.setFromCamera(pointer, camera);
      who.ray.copy(caster.ray);
      who.pose.position.copy(who.ray.origin).addScaledVector(who.ray.direction, held?.hand === who ? held.depth : 0.01);
      who.pose.quaternion.setFromUnitVectors(AHEAD, who.ray.direction);
      return true;
    }
    if (!who.space.visible) return false;
    who.space.updateWorldMatrix(true, false);
    who.space.matrixWorld.decompose(who.pose.position, who.pose.quaternion, scratch);
    who.ray.origin.copy(who.pose.position);
    who.ray.direction.copy(AHEAD).applyQuaternion(who.pose.quaternion);
    return true;
  }

  function goHome(tool: Tool) {
    if (tool.loose) glide(tool, tool.loose.home, 0.4);
  }
  function glide(tool: Tool, to: Pose, seconds = 0.35) {
    if (held?.tool === tool) return;
    if (reducedMotion || seconds === 0) {
      glides.delete(tool);
      tool.object.position.copy(to.position);
      tool.object.quaternion.copy(to.quaternion);
      return;
    }
    glides.set(tool, {
      tool, t: 0, seconds, to: { position: to.position.clone(), quaternion: to.quaternion.clone() },
      from: { position: tool.object.position.clone(), quaternion: tool.object.quaternion.clone() },
    });
  }

  /** What this hand would take now. A thing within reach always can be; one beyond the panel cannot. */
  function choice(who: Hand, by: Button = 'select') {
    // What the other hand holds can be taken over by touching it, never by pointing.
    const other = held && held.hand !== who ? held.tool : null;
    const touched = pick(tools, who.pose, who.ray, who.space ? 'controller' : 'screen');
    const found = other && touched?.tool === other && touched.kind !== 'near'
      ? pick(tools.filter(tool => tool !== other), who.pose, who.ray, who.space ? 'controller' : 'screen') : touched;
    const on = who.space && by === 'select' ? onButton?.(who.ray) ?? null : null;
    if (on === 0) return null;
    // A thing beside the hand wins over a button only when the hand is really on it.
    if (!found || (found.kind === 'near' && (on === null || gripOf(found.tool).distanceTo(who.pose.position) - found.tool.size < ON_IT))) return found;
    // Close to the line is good enough to take a thing, but not when the line is on a button.
    if (on !== null && (who.ray.distanceToPoint(gripOf(found.tool)) > RIGHT_ON || on < gripOf(found.tool).distanceTo(who.ray.origin))) return null;
    const wall = panel?.(who.ray) ?? null;
    return wall !== null && wall < gripOf(found.tool).distanceTo(who.ray.origin) ? null : found;
  }

  function take(who: Hand, button: Button, now = false): boolean {
    if (held?.hand === who || !locate(who)) return false;
    const found = choice(who, button);
    if (!found || (who.space && !now && who.speed > ON_ITS_WAY)) { who.early = who.space && (found || !(button === 'select' && (onButton?.(who.ray) ?? null) !== null)) ? { button, left: EARLY_SECONDS } : null; return false; }
    who.early = null;
    adrift.delete(found.tool);
    const { tool, kind } = found;
    // Another hand may take the thing over. One thing is held at a time, so anything else goes back.
    if (held && held.tool !== tool) { const other = held.tool; buzz(held.hand, 0.6, 90); held = null; goHome(other); onLetGo?.(other); }
    // Things put down elsewhere go back, so nothing left hanging about gets in the way of this one.
    for (const other of tools) if (other !== tool && other.loose && other.object.position.distanceTo(other.loose.home.position) > 0.02) goHome(other);
    glides.delete(tool);
    const { position, quaternion } = tool.object;
    const depth = kind === 'screen' ? gripOf(tool).sub(who.ray.origin).dot(who.ray.direction) : 0;
    if (kind === 'screen') who.pose.position.copy(who.ray.origin).addScaledVector(who.ray.direction, depth);
    const back = who.pose.quaternion.clone().invert();
    const pulled = kind !== 'screen' && tool.loose;
    held = {
      tool, hand: who, button, kind, depth, pull: pulled ? 0 : 1, click: tool.click?.(),
      from: { position: position.clone(), quaternion: quaternion.clone() },
      offset: pulled ? { position: tool.loose!.inHand.position.clone(), quaternion: tool.loose!.inHand.quaternion.clone() }
        : { position: position.clone().sub(who.pose.position).applyQuaternion(back), quaternion: back.multiply(quaternion) },
    };
    tool.taken?.(kind);
    tool.fixed?.start(who.pose, who.ray, kind);
    buzz(who, 0.5, 40);
    onTake?.(tool);
    return true;
  }

  function letGo(who?: Hand, button?: Button) {
    if (!held || (who && held.hand !== who) || (button && held.button !== button)) return;
    const { tool } = held;
    buzz(held.hand, 0.25, 25);
    held = null;
    if (tool.loose && gripOf(tool).distanceTo(camera.getWorldPosition(scratch).clone()) > KEEP_WITHIN + (who === screen ? 1 : 0)) goHome(tool);
    onLetGo?.(tool);
  }

  /** Nothing may be lost: what lies behind the child or under the table comes back by itself. */
  function fetchLost(dt: number, presenting: boolean) {
    if (!presenting && !seen) return;
    const head = camera.getWorldPosition(new THREE.Vector3());
    const ahead = camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
    for (const tool of tools) {
      const home = tool.loose?.home;
      if (!home || held?.tool === tool || glides.has(tool) || tool.object.position.distanceTo(home.position) < 0.02) { adrift.delete(tool); continue; }
      const at = gripOf(tool);
      const covered = !presenting && !seen!(at);
      const low = at.y < Math.min(tool.grip.clone().applyQuaternion(home.quaternion).add(home.position).y - LOST_BELOW, head.y - 0.5);
      const behind = at.sub(head).setY(0).angleTo(ahead) > LOST_ANGLE;
      const gone = (presenting ? low || behind : covered) ? (adrift.get(tool) ?? 0) + dt : 0;
      adrift.set(tool, gone);
      if (gone >= (presenting ? LOST_SECONDS : 0.4)) { adrift.delete(tool); goHome(tool); }
    }
  }

  const forget = sides.map(side => {
    const space = side.space!;
    const on = {
      connected: (event: { data?: XRInputSource }) => { side.pad = event.data?.gamepad ?? null; },
      // A controller that goes to sleep must never keep hold of anything.
      disconnected: () => { side.trigger = false; side.pad = null; side.early = null; letGo(side); },
      selectstart: () => { side.trigger = true; take(side, 'select'); },
      selectend: () => { side.trigger = false; side.early = null; letGo(side, 'select'); },
      squeezestart: () => { take(side, 'squeeze'); },
      squeezeend: () => { side.early = null; letGo(side, 'squeeze'); },
    };
    for (const [name, listener] of Object.entries(on)) space.addEventListener(name as 'selectstart', listener as never);
    return () => { for (const [name, listener] of Object.entries(on)) space.removeEventListener(name as 'selectstart', listener as never); };
  });

  return {
    /** The things in use now. Anything held that is no longer among them is let go quietly. */
    setTools(next: readonly Tool[]) {
      if (held && !next.includes(held.tool)) held = null;
      tools = next;
      for (const who of [...sides, screen]) if (who.hover && !next.includes(who.hover)) who.hover = null;
    },
    glide,
    gliding: () => glides.size > 0,
    get held() { return held?.tool ?? null; },
    get heldKind() { return held?.kind ?? null; },
    /** Squeezing the trigger while holding: always so on a screen, or when the trigger is what holds the thing. */
    get working() { return held !== null && (held.hand === screen || held.hand.trigger); },
    hovers: () => [...sides, screen].flatMap(({ hover }) => hover ?? []),
    /** Buzzes the hand that holds something, or both. */
    cheer() {
      const who = held ? [held.hand] : sides;
      for (const one of who) { buzz(one, 0.8, 60); setTimeout(() => buzz(one, 0.8, 60), 115); }
    },
    aim(x: number, y: number) { pointer.set(x, y); },
    press: () => { screen.trigger = true; return take(screen, 'press'); },
    release: () => { screen.trigger = false; letGo(screen, 'press'); },
    drop: () => letGo(),
    /** Is this controller holding something? */
    holds: (space: THREE.XRTargetRaySpace) => held?.hand.space === space,
    /** Is it holding something, or on its way to? Then its trigger is not for a button. */
    busy: (space: THREE.XRTargetRaySpace) => held?.hand.space === space || sides.some(side => side.space === space && side.early !== null),
    /** Where each controller points and how far to the thing under it, for drawing its line. */
    lines: () => sides.map(side => ({ side, holding: held?.hand === side, far: side.hover ? gripOf(side.hover).distanceTo(side.pose.position) : null })),
    update(dt: number, presenting: boolean) {
      for (const [tool, glideNow] of glides) {
        glideNow.t = Math.min(1, glideNow.t + dt / glideNow.seconds);
        const share = ease(glideNow.t);
        tool.object.position.lerpVectors(glideNow.from.position, glideNow.to.position, share);
        tool.object.quaternion.slerpQuaternions(glideNow.from.quaternion, glideNow.to.quaternion, share);
        if (glideNow.t === 1) glides.delete(tool);
      }
      fetchLost(dt, presenting);
      for (const who of presenting ? sides : [screen]) {
        const seen = locate(who);
        if (seen && who.space && dt > 0) {
          const speed = who.pose.position.distanceTo(who.was) / dt;
          who.speed = Number.isFinite(speed) ? (who.speed + speed) / 2 : 0;
          who.was.copy(who.pose.position);
        }
        if (who.early) {
          const { button } = who.early;
          who.early.left -= dt;
          // The squeeze waits for the hand to arrive; at the end of the wait it takes what is there.
          if (seen && (who.speed < ARRIVED || who.early.left <= 0) && choice(who, button)) take(who, button, true);
          else if (who.early.left <= 0) who.early = null;
        }
        const next = seen && held?.hand !== who ? choice(who)?.tool ?? null : null;
        if (next && next !== who.hover) buzz(who, 0.15, 15);
        who.hover = next;
        if (!held || held.hand !== who || !seen) continue;
        const { tool, kind, offset, from } = held;
        if (tool.fixed) tool.fixed.move(who.pose, who.ray, kind);
        else if (kind === 'screen' && tool.drag) tool.drag(who.ray);
        else {
          held.pull = reducedMotion ? 1 : Math.min(1, held.pull + dt / PULL_SECONDS);
          const share = ease(held.pull);
          const place = offset.position.clone().applyQuaternion(who.pose.quaternion).add(who.pose.position);
          const turn = who.pose.quaternion.clone().multiply(offset.quaternion);
          if (kind !== 'screen') tool.loose?.adjust?.({ position: place, quaternion: turn });
          tool.object.position.lerpVectors(from.position, place, share);
          tool.object.quaternion.slerpQuaternions(from.quaternion, turn, share);
        }
        const click = tool.click?.();
        if (click !== held.click) { held.click = click; buzz(who, 0.15, 10); }
      }
    },
    dispose() { for (const stop of forget) stop(); held = null; glides.clear(); adrift.clear(); },
  };
}
export type Hands = ReturnType<typeof createHands>;
